import { randomUUID } from 'crypto';
import {
  db,
  defaultChain,
  appendChain,
  readChainsSnapshot,
  removeChainById,
  updateChainById,
  clearAllChains as dbClearAllChains,
} from '../db.js';
import {
  buildRoundFixtureChain,
  fetchFixtureById,
  fetchFixtureStatistics,
  fetchLeagueSeason,
  fetchMatchRaw,
  isFdRequestRetryable,
  isFinishedStatus,
  isVoidStatus,
  normalizeFdMatch,
} from './footballData.js';
import {
  buildNbaSlateFixtureChain,
  fetchNbaGameRaw,
  inferNbaSeasonYear,
  isBdlRequestRetryable,
  normalizeNbaGame,
} from './nbaData.js';
import {
  evaluateBet,
  betTypeCannotResolveUnknownAfterFinished,
  betTypeNeedsRawMatch,
  betTypeNeedsStatistics,
  getBetType,
} from '../betTypes/index.js';
import { getLeagueForSport, normalizeSportId } from '../config/sports.js';
import {
  sendWhatsappMessage,
  sendWhatsappMessageToLinkedSelf,
} from './whatsappService.js';
import { hebrewTeamName } from '../config/teamNamesHe.js';
import { formatKickoffIsraelHour, getWhatsappSendWindowStatus } from '../utils/time.js';

/** @type {Map<string, ReturnType<typeof setTimeout>>} */
const chainTimers = new Map();

function chainSport(chain) {
  return normalizeSportId(chain?.sport);
}

function pollIntervalMs() {
  const n = Number(process.env.FIXTURE_POLL_INTERVAL_MS);
  return Number.isFinite(n) && n >= 5000 ? n : 60000;
}

function clearRunnerTimer(chainId) {
  const t = chainTimers.get(chainId);
  if (t) {
    clearTimeout(t);
    chainTimers.delete(chainId);
  }
}

function scheduleChainStep(chainId, delayMs) {
  clearRunnerTimer(chainId);
  chainTimers.set(
    chainId,
    setTimeout(() => runStep(chainId).catch(console.error), delayMs)
  );
}

async function readChain(chainId) {
  await db.read();
  return db.data.chains.find((c) => c.id === chainId) ?? null;
}

function messagePrefix(chain) {
  const n = chain?.name && String(chain.name).trim();
  return n ? `[${n}] ` : '';
}

function formatLeagueDisplayName(name) {
  if (!name) return '—';
  return String(name).replace(/\s*\([^)]*\)\s*$/u, '').trim() || '—';
}

function scheduleDeferredTargetMessage(text, delayMs) {
  setTimeout(() => {
    sendWhatsappMessage(text).catch((e) => {
      console.error('[Runner][WhatsApp deferred send]', e?.message || e);
    });
  }, delayMs);
}

async function sendTargetWhatsappMessageWhenAllowed(text) {
  const window = getWhatsappSendWindowStatus();
  if (!window.allowed) {
    scheduleDeferredTargetMessage(text, window.delayMs);
    return { sent: true, deferred: true, delayMs: window.delayMs };
  }
  return { sent: await sendWhatsappMessage(text), deferred: false, delayMs: 0 };
}

function localizedFixtureTeams(fx) {
  const home = hebrewTeamName(fx?.homeTeamId, fx?.home) || fx?.home || 'Home';
  const away = hebrewTeamName(fx?.awayTeamId, fx?.away) || fx?.away || 'Away';
  return { home, away };
}

async function resolveDisplayTeams(chain, fx) {
  if (!fx) return { home: 'Home', away: 'Away' };
  if (chainSport(chain) !== 'football') return localizedFixtureTeams(fx);
  try {
    const raw = await fetchMatchRaw(fx.id);
    if (!raw) return localizedFixtureTeams(fx);
    const row = normalizeFdMatch(raw);
    return localizedFixtureTeams({
      ...fx,
      home: row?.teams?.home?.name ?? fx?.home,
      away: row?.teams?.away?.name ?? fx?.away,
      homeTeamId: raw?.teams?.home?.id ?? fx?.homeTeamId,
      awayTeamId: raw?.teams?.away?.id ?? fx?.awayTeamId,
    });
  } catch {
    return localizedFixtureTeams(fx);
  }
}

async function notifyCurrentMatch(chain) {
  const fx = chain.fixtures[chain.currentIndex];
  if (!fx) return false;
  const teams = await resolveDisplayTeams(chain, fx);
  const p = messagePrefix(chain);
  const leagueName = formatLeagueDisplayName(chain?.leagueName);
  const kickoffHour = formatKickoffIsraelHour(fx?.date);
  const msg = [
    `${p}${leagueName}`,
    kickoffHour,
    `${teams.home} - ${teams.away}`,
    chain.betTypeLabel,
    String(chain.currentStake),
  ].join('\n');
  const sent = await sendWhatsappMessage(msg);
  if (!sent) return false;
  await updateChainById(chain.id, {
    lastNotifiedIndex: chain.currentIndex,
    lastMessageAt: new Date().toISOString(),
  });
  return true;
}

async function notifyWin(chain) {
  const fx = chain.fixtures[chain.currentIndex];
  const teams = fx ? await resolveDisplayTeams(chain, fx) : null;
  const line1 = teams ? `${teams.home} - ${teams.away}` : 'WIN';
  const p = messagePrefix(chain);
  const msg = ['WIN', `${p}${line1}`, chain.betTypeLabel, String(chain.currentStake)].join('\n');
  await sendWhatsappMessageToLinkedSelf(msg);
}

async function notifyFailed(chain, reason) {
  const short = reason.length > 120 ? `${reason.slice(0, 117)}…` : reason;
  const p = messagePrefix(chain);
  await sendTargetWhatsappMessageWhenAllowed(`${p}END\n${short}`);
}

async function notifyVoidNext(chain, fx) {
  const teams = await resolveDisplayTeams(chain, fx);
  const p = messagePrefix(chain);
  await sendTargetWhatsappMessageWhenAllowed(
    [`${p}${teams.home} - ${teams.away}`, 'Void — same stake, next match'].join('\n')
  );
}

async function settleCurrentFixture(chain) {
  const fx = chain.fixtures[chain.currentIndex];
  const sport = chainSport(chain);
  const needStats = betTypeNeedsStatistics(chain.betTypeId, sport);
  const needRaw = betTypeNeedsRawMatch(chain.betTypeId, sport);

  let row;
  let stats = null;
  let raw = null;

  try {
    if (sport === 'basketball') {
      raw = await fetchNbaGameRaw(fx.id);
      if (!raw) return { pending: true };
      row = normalizeNbaGame(raw);
    } else if (needStats || needRaw) {
      raw = await fetchMatchRaw(fx.id);
      if (!raw) return { pending: true };
      row = normalizeFdMatch(raw);
      if (needStats) stats = await fetchFixtureStatistics(fx.id);
    } else {
      row = await fetchFixtureById(fx.id);
      if (!row) return { pending: true };
    }
  } catch (e) {
    if (sport === 'basketball' && isBdlRequestRetryable(e)) {
      console.warn('[Runner] balldontlie request failed (will poll again):', e.message || e);
      return { pending: true };
    }
    if (sport === 'football' && isFdRequestRetryable(e)) {
      console.warn('[Runner] football-data request failed (will poll again):', e.message || e);
      return { pending: true };
    }
    throw e;
  }

  const short = row.fixture?.status?.short;
  if (!isFinishedStatus(short) && !isVoidStatus(short)) {
    return { pending: true };
  }

  if (isVoidStatus(short)) {
    return { void: true, row };
  }

  const outcome = evaluateBet(chain.betTypeId, row, stats, raw, sport);
  if (outcome === 'unknown') {
    if (
      isFinishedStatus(short) &&
      betTypeCannotResolveUnknownAfterFinished(chain.betTypeId, sport)
    ) {
      return {
        paused: true,
        error:
          'אין נתוני קרנות למחצית הראשונה מה־API עבור משחק זה. בחר סוג הימור אחר או סיים ידנית.',
      };
    }
    return { pending: true, needsStats: true };
  }

  return { outcome, row };
}

async function runStep(chainId) {
  const chain = await readChain(chainId);
  if (!chain || chain.status !== 'running') {
    clearRunnerTimer(chainId);
    return;
  }

  try {
    if (!chain.fixtures?.length) {
      await updateChainById(chainId, { status: 'failed', error: 'No fixtures in chain' });
      await notifyFailed(chain, 'No fixtures');
      clearRunnerTimer(chainId);
      return;
    }

    if (chain.lastNotifiedIndex !== chain.currentIndex) {
      const window = getWhatsappSendWindowStatus();
      if (!window.allowed) {
        scheduleChainStep(chainId, window.delayMs);
        return;
      }
      const sent = await notifyCurrentMatch(chain);
      if (!sent) {
        // WhatsApp can be briefly unavailable (session reconnect / lock).
        // Retry quickly so a newly created chain still notifies in near real-time.
        scheduleChainStep(chainId, 15000);
        return;
      }
    }

    const fresh = await readChain(chainId);
    if (!fresh || fresh.status !== 'running') {
      clearRunnerTimer(chainId);
      return;
    }

    const settled = await settleCurrentFixture(fresh);
    if (settled.pending) {
      scheduleChainStep(chainId, pollIntervalMs());
      return;
    }

    if (settled.paused) {
      await updateChainById(chainId, {
        status: 'paused',
        error: settled.error || 'Settlement paused',
      });
      clearRunnerTimer(chainId);
      return;
    }

    if (settled.void) {
      const c = await readChain(chainId);
      if (!c) {
        clearRunnerTimer(chainId);
        return;
      }
      const voidFx = c.fixtures[c.currentIndex];
      await notifyVoidNext(c, voidFx);
      const nextIndex = c.currentIndex + 1;
      if (nextIndex >= c.fixtures.length) {
        await updateChainById(chainId, {
          status: 'failed',
          error: 'No more fixtures after void',
          lastResult: 'void',
        });
        const end = await readChain(chainId);
        if (end) await notifyFailed(end, 'No more fixtures after void/cancel');
        clearRunnerTimer(chainId);
        return;
      }
      await updateChainById(chainId, {
        currentIndex: nextIndex,
        lastNotifiedIndex: null,
        lastResult: null,
      });
      scheduleChainStep(chainId, 2000);
      return;
    }

    if (settled.outcome === 'win') {
      await updateChainById(chainId, { status: 'completed', lastResult: 'win' });
      const won = await readChain(chainId);
      if (won) await notifyWin(won);
      clearRunnerTimer(chainId);
      return;
    }

    if (settled.outcome === 'loss') {
      const c = await readChain(chainId);
      if (!c) {
        clearRunnerTimer(chainId);
        return;
      }
      const nextIndex = c.currentIndex + 1;
      if (nextIndex >= c.fixtures.length) {
        await updateChainById(chainId, {
          status: 'failed',
          lastResult: 'loss',
          error: 'Chain exhausted after loss',
        });
        await notifyFailed(c, 'No more matches; last bet lost.');
        clearRunnerTimer(chainId);
        return;
      }
      const newStake = Number(c.currentStake) * 2;
      await updateChainById(chainId, {
        currentIndex: nextIndex,
        currentStake: newStake,
        lastNotifiedIndex: null,
        lastResult: 'loss',
      });
      scheduleChainStep(chainId, 2000);
      return;
    }
  } catch (e) {
    console.error('[Runner]', chainId, e);
    await updateChainById(chainId, { status: 'paused', error: e.message || String(e) });
    clearRunnerTimer(chainId);
  }
}

export function startRunnerLoop(chainId) {
  clearRunnerTimer(chainId);
  runStep(chainId).catch(console.error);
}

/**
 * @param {{ leagueId: string, betTypeId: string, startingStake: number, name?: string|null, sport?: string }} opts
 */
export async function startChain({ leagueId, betTypeId, startingStake, name, sport = 'football' }) {
  const sid = normalizeSportId(sport);
  const league = getLeagueForSport(sid, leagueId);
  if (!league) throw new Error('Invalid league');

  const bet = getBetType(betTypeId, sid);
  if (!bet) throw new Error('Invalid bet type');

  const stake = Number(startingStake);
  if (!Number.isFinite(stake) || stake <= 0) throw new Error('Invalid starting stake');

  let roundLabel;
  let fixtures;
  let season;

  if (sid === 'basketball') {
    season = inferNbaSeasonYear();
    const built = await buildNbaSlateFixtureChain(season);
    roundLabel = built.roundLabel;
    fixtures = built.fixtures;
    season = built.season;
  } else {
    season = await fetchLeagueSeason(league.id);
    const built = await buildRoundFixtureChain(String(league.id), season);
    roundLabel = built.roundLabel;
    fixtures = built.fixtures;
    season = built.season;
  }

  const id = randomUUID();
  const trimmedName = name != null && String(name).trim() ? String(name).trim().slice(0, 80) : null;

  const chain = {
    ...defaultChain(),
    id,
    sport: sid,
    name: trimmedName,
    status: 'running',
    leagueId: league.id,
    leagueName: league.name,
    betTypeId: bet.id,
    betTypeLabel: bet.label,
    baseStake: stake,
    currentStake: stake,
    roundLabel,
    season,
    fixtures,
    currentIndex: 0,
    lastNotifiedIndex: null,
    lastResult: null,
    lastMessageAt: null,
    error: null,
    updatedAt: new Date().toISOString(),
  };

  await appendChain(chain);
  startRunnerLoop(id);
  return chain;
}

export async function stopChain(chainId) {
  clearRunnerTimer(chainId);
  await updateChainById(chainId, {
    status: 'paused',
    error: null,
    updatedAt: new Date().toISOString(),
  });
}

export async function cancelChain(chainId) {
  clearRunnerTimer(chainId);
  await removeChainById(chainId);
}

/** Stop timers for every chain and remove all chains from storage. */
export async function cancelAllChains() {
  for (const id of [...chainTimers.keys()]) {
    clearRunnerTimer(id);
  }
  await dbClearAllChains();
}

export async function resumeIfRunning() {
  const chains = await readChainsSnapshot();
  for (const c of chains) {
    if (c.status === 'running') {
      startRunnerLoop(c.id);
    }
  }
}

