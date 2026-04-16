import { Router } from 'express';
import { db, readChainsSnapshot } from '../db.js';
import { SPORT_TABS, listLeaguesForSport, normalizeSportId } from '../config/sports.js';
import { listBetTypes } from '../betTypes/index.js';
import { startChain, stopChain, cancelChain, cancelAllChains } from '../services/runner.js';
import {
  getWhatsappClient,
  getTargetChatId,
  getWhatsappDiagnostics,
  getWebQrPayload,
  logoutWhatsappClient,
  sendWhatsappTestMessage,
} from '../services/whatsappService.js';
import { fetchApiStatus, getFdToken, getFootballApiHost } from '../services/footballData.js';
import { getEnvLoadReport } from '../loadEnv.js';

const router = Router();

router.get('/health', (_req, res) => {
  res.json({ ok: true });
});

/**
 * Verifies API-Football token and shows basic quota headers.
 * Open: /api/debug/football-data (kept for backwards compatibility)
 */
async function handleDebugFootballData(_req, res) {
  const host = getFootballApiHost();
  const envReport = getEnvLoadReport();
  const tokenConfigured = Boolean(getFdToken());
  const base = { provider: 'api-football', host, tokenConfigured, env: envReport };

  if (!tokenConfigured) {
    return res.json({
      ok: false,
      ...base,
      error: 'API_FOOTBALL_KEY is not set in .env (legacy alias: FOOTBALL_DATA_TOKEN)',
    });
  }

  try {
    const status = await fetchApiStatus();
    return res.json({
      ok: true,
      ...base,
      message: 'Token accepted. API-Football status endpoint loaded.',
      status,
    });
  } catch (e) {
    return res.json({
      ok: false,
      ...base,
      error: e.message || String(e),
      hint: 'Create a token at https://www.api-football.com/documentation-v3 and set API_FOOTBALL_KEY in .env.',
    });
  }
}

router.get('/debug/football-data', handleDebugFootballData);
router.get('/debug/api-football', handleDebugFootballData);

router.get('/meta/sports', (_req, res) => {
  res.json(SPORT_TABS);
});

router.get('/meta/leagues', (req, res) => {
  const sport = normalizeSportId(req.query.sport);
  res.json(listLeaguesForSport(sport));
});

router.get('/meta/bet-types', (req, res) => {
  const sport = normalizeSportId(req.query.sport);
  res.json(listBetTypes(sport));
});

/** PNG data URL for linking WhatsApp Web (while state is `qr`). */
router.get('/whatsapp/qr', (_req, res) => {
  const p = getWebQrPayload();
  res.json({
    dataUrl: p?.dataUrl ?? null,
    updatedAt: p?.updatedAt ?? null,
  });
});

router.get('/whatsapp/status', async (_req, res) => {
  await db.read();
  const c = getWhatsappClient();
  let clientState = 'not_initialized';
  if (c?.info) clientState = 'ready';
  else if (c) clientState = 'initializing';
  let diagnostics = null;
  try {
    diagnostics = await getWhatsappDiagnostics();
  } catch (e) {
    diagnostics = { error: e.message };
  }
  res.json({
    ready: db.data.whatsappReady,
    state: db.data.whatsappState,
    lastError: db.data.whatsappLastError,
    clientState,
    targetConfigured: Boolean(getTargetChatId()),
    diagnostics,
  });
});

/** Send a one-line test message to WHATSAPP_TARGET (after QR + ready). */
router.post('/whatsapp/test', async (_req, res) => {
  try {
    const ok = await sendWhatsappTestMessage();
    if (!ok) {
      return res.status(400).json({
        ok: false,
        error:
          'Send failed — check server terminal logs, WHATSAPP_TARGET (country code + number, no leading 0), and that the number has WhatsApp.',
      });
    }
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ ok: false, error: e.message || String(e) });
  }
});

router.post('/whatsapp/logout', async (_req, res) => {
  try {
    await logoutWhatsappClient();
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ ok: false, error: e.message || String(e) });
  }
});

router.get('/chains', async (_req, res) => {
  const chains = await readChainsSnapshot();
  res.json(chains);
});

/** @deprecated Use GET /chains — returns the same array for older clients. */
router.get('/chain', async (_req, res) => {
  const chains = await readChainsSnapshot();
  res.json(chains);
});

router.post('/chains/start', async (req, res) => {
  try {
    const { leagueId, betTypeId, startingStake, name, sport } = req.body || {};
    const chain = await startChain({
      leagueId,
      betTypeId,
      startingStake,
      name,
      sport: normalizeSportId(sport),
    });
    res.json(chain);
  } catch (e) {
    res.status(400).json({ error: e.message || String(e) });
  }
});

router.post('/chains/:id/stop', async (req, res) => {
  try {
    await stopChain(req.params.id);
    const chains = await readChainsSnapshot();
    res.json(chains);
  } catch (e) {
    res.status(400).json({ error: e.message || String(e) });
  }
});

router.post('/chains/:id/cancel', async (req, res) => {
  try {
    await cancelChain(req.params.id);
    const chains = await readChainsSnapshot();
    res.json(chains);
  } catch (e) {
    res.status(400).json({ error: e.message || String(e) });
  }
});

router.post('/chains/clear-all', async (_req, res) => {
  try {
    await cancelAllChains();
    const chains = await readChainsSnapshot();
    res.json(chains);
  } catch (e) {
    res.status(400).json({ error: e.message || String(e) });
  }
});

/** @deprecated Use POST /chains/start */
router.post('/chain/start', async (req, res) => {
  try {
    const { leagueId, betTypeId, startingStake, name, sport } = req.body || {};
    const chain = await startChain({
      leagueId,
      betTypeId,
      startingStake,
      name,
      sport: normalizeSportId(sport),
    });
    res.json(chain);
  } catch (e) {
    res.status(400).json({ error: e.message || String(e) });
  }
});

/** @deprecated Stops the first running chain only, if any. */
router.post('/chain/stop', async (_req, res) => {
  const chains = await readChainsSnapshot();
  const running = chains.find((c) => c.status === 'running');
  if (running) await stopChain(running.id);
  res.json(await readChainsSnapshot());
});

/** @deprecated Cancels the first non-idle chain in the list, if any. */
router.post('/chain/cancel', async (_req, res) => {
  const chains = await readChainsSnapshot();
  const target = chains.find(
    (c) =>
      c.status === 'running' ||
      c.status === 'paused' ||
      c.status === 'completed' ||
      c.status === 'failed' ||
      (c.fixtures && c.fixtures.length > 0)
  );
  if (target) await cancelChain(target.id);
  res.json(await readChainsSnapshot());
});

export default router;
