import axios from 'axios';

const BASE = 'https://api.balldontlie.io/v1';

let bdlClient = null;

export function getBdlApiKey() {
  return String(process.env.BALLDONTLIE_API_KEY || '').trim();
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function getBdlHttp() {
  const key = getBdlApiKey();
  if (!key) {
    throw new Error(
      'BALLDONTLIE_API_KEY is not set. Get a key at https://docs.balldontlie.io/#nba-api'
    );
  }
  if (bdlClient) return bdlClient;
  bdlClient = axios.create({
    baseURL: BASE,
    timeout: 30000,
    headers: { Authorization: key },
  });
  bdlClient.interceptors.response.use(
    (r) => r,
    (err) => {
      const status = err.response?.status;
      const msg = err.response?.data?.message || err.response?.data?.error;
      const e = msg
        ? new Error(`balldontlie HTTP ${status}: ${msg}`)
        : status
          ? new Error(`balldontlie HTTP ${status}: ${err.message}`)
          : new Error(err.message || String(err));
      e.bdlStatus = status ?? null;
      e.bdlCode = err.code ?? null;
      const ra = err.response?.headers?.['retry-after'];
      if (ra != null) e.bdlRetryAfter = ra;
      return Promise.reject(e);
    }
  );
  return bdlClient;
}

export function isBdlRequestRetryable(err) {
  const s = err?.bdlStatus;
  if (s === 429) return true;
  if (typeof s === 'number' && s >= 500 && s <= 599) return true;
  const code = err?.bdlCode;
  if (code && ['ECONNABORTED', 'ECONNRESET', 'ETIMEDOUT', 'ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED'].includes(code)) {
    return true;
  }
  return false;
}

async function bdlGetWithRetry(path, config = {}) {
  const client = getBdlHttp();
  const delaysMs = [0, 1500, 4000, 10000, 20000];
  let lastErr;
  for (let i = 0; i < delaysMs.length; i++) {
    if (delaysMs[i] > 0) await sleep(delaysMs[i]);
    try {
      return await client.get(path, config);
    } catch (err) {
      lastErr = err;
      if (!isBdlRequestRetryable(err)) throw err;
      if (err.bdlStatus === 429 && err.bdlRetryAfter != null) {
        const sec = parseInt(String(err.bdlRetryAfter), 10);
        if (Number.isFinite(sec) && sec > 0 && sec <= 120) await sleep(sec * 1000);
      }
      console.warn(`[balldontlie] ${path} attempt ${i + 1}/${delaysMs.length} failed — retrying…`);
    }
  }
  throw lastErr;
}

/** NBA API season year (e.g. 2025 for 2025–26). */
export function inferNbaSeasonYear(d = new Date()) {
  const y = d.getFullYear();
  const m = d.getMonth();
  return m >= 9 ? y : y - 1;
}

function ymdUTC(d) {
  return d.toISOString().slice(0, 10);
}

function addDays(isoDate, days) {
  const x = new Date(`${isoDate}T12:00:00.000Z`);
  x.setUTCDate(x.getUTCDate() + days);
  return ymdUTC(x);
}

/** Map BDL game → short codes aligned with football runner (FT / NS / LIVE / PST void). */
export function mapNbaStatusToShort(game) {
  if (game?.postponed) return 'PST';
  const s = game?.status || '';
  if (s === 'Final') return 'FT';
  if (game?.period === 0 || /\d{1,2}:\d{2}\s*(am|pm)/i.test(s) || /\b(am|pm)\b/i.test(s)) {
    return 'NS';
  }
  return 'LIVE';
}

/**
 * Normalized shape for bet evaluators (goals = home/visitor points).
 * @param {object} game - BDL game object
 */
export function normalizeNbaGame(game) {
  if (!game) return null;
  const short = mapNbaStatusToShort(game);
  const hs = game.home_team_score;
  const vs = game.visitor_team_score;
  const goals =
    hs != null && vs != null && Number.isFinite(Number(hs)) && Number.isFinite(Number(vs))
      ? { home: Number(hs), away: Number(vs) }
      : null;
  const when = game.datetime || `${game.date}T12:00:00.000Z`;
  return {
    fixture: {
      id: game.id,
      date: when,
      status: { short },
    },
    goals,
    teams: {
      home: { name: game.home_team?.full_name },
      away: { name: game.visitor_team?.full_name },
    },
    homeTeam: game.home_team,
    awayTeam: game.visitor_team,
    score: { fullTime: goals },
  };
}

async function fetchAllGamesInWindow(season, startDate, endDate) {
  const out = [];
  let cursor = null;
  for (;;) {
    const sp = new URLSearchParams();
    sp.append('seasons[]', String(season));
    sp.append('start_date', startDate);
    sp.append('end_date', endDate);
    sp.append('per_page', '100');
    if (cursor != null) sp.append('cursor', String(cursor));
    const { data } = await bdlGetWithRetry(`/games?${sp.toString()}`);
    const rows = data?.data || [];
    out.push(...rows);
    const next = data?.meta?.next_cursor;
    if (next == null || next === cursor || rows.length === 0) break;
    cursor = next;
  }
  return out;
}

function isUpcomingNbaGame(g) {
  if (!g || g.postponed) return false;
  if (g.status === 'Final') return false;
  return true;
}

/**
 * Same idea as football “matchday”: all NBA games on the calendar date of the earliest upcoming game.
 * @returns {{ roundLabel: string, season: number, fixtures: object[] }}
 */
export async function buildNbaSlateFixtureChain(season) {
  const today = ymdUTC(new Date());
  const end = addDays(today, 21);
  const all = await fetchAllGamesInWindow(season, today, end);
  const upcoming = all.filter(isUpcomingNbaGame);
  upcoming.sort((a, b) => {
    const ta = new Date(a.datetime || a.date).getTime();
    const tb = new Date(b.datetime || b.date).getTime();
    return ta - tb;
  });
  if (!upcoming.length) {
    throw new Error(
      `No upcoming NBA games between ${today} and ${end} for season ${season}. Try again when the schedule has future games.`
    );
  }
  const slateDate = upcoming[0].date;
  const slate = upcoming.filter((g) => g.date === slateDate);
  slate.sort((a, b) => {
    const ta = new Date(a.datetime || a.date).getTime();
    const tb = new Date(b.datetime || b.date).getTime();
    return ta - tb;
  });

  const fixtures = slate.map((g) => ({
    id: g.id,
    home: g.home_team?.full_name || g.home_team?.name || 'Home',
    away: g.visitor_team?.full_name || g.visitor_team?.name || 'Away',
    homeTeamId: g.home_team?.id ?? null,
    awayTeamId: g.visitor_team?.id ?? null,
    date: g.datetime || `${g.date}T12:00:00.000Z`,
    statusShort: mapNbaStatusToShort(g),
    round: `NBA ${slateDate}`,
  }));

  return {
    roundLabel: `NBA slate ${slateDate}`,
    season,
    fixtures,
  };
}

export async function fetchNbaGameRaw(gameId) {
  const { data } = await bdlGetWithRetry(`/games/${encodeURIComponent(gameId)}`);
  const g = data?.data ?? data;
  return g;
}

export async function fetchNbaGameNormalized(gameId) {
  const raw = await fetchNbaGameRaw(gameId);
  return normalizeNbaGame(raw);
}
