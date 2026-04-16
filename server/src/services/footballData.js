import axios from 'axios';
import { hebrewTeamName } from '../config/teamNamesHe.js';

const BASE = 'https://v3.football.api-sports.io';

/** API-Football v3 fixture status short → runner short codes. */
export function mapFdStatusToShort(status) {
  const s = String(status || '').toUpperCase();
  if (!s) return 'NS';
  if (['FT', 'AET', 'PEN', 'AWD', 'WO'].includes(s)) return 'FT';
  if (['CANC'].includes(s)) return 'CANC';
  if (['PST'].includes(s)) return 'PST';
  if (['SUSP', 'ABD', 'INT'].includes(s)) return 'SUSP';
  if (['1H', 'HT', '2H', 'ET', 'P', 'LIVE'].includes(s)) return 'LIVE';
  return 'NS';
}

const FINISHED = new Set(['FT']);
const VOID = new Set(['CANC', 'PST', 'SUSP']);

export function isFinishedStatus(short) {
  return FINISHED.has(short);
}

export function isVoidStatus(short) {
  return VOID.has(short);
}

let fdClient = null;

export function getFdToken() {
  return String(process.env.API_FOOTBALL_KEY || process.env.FOOTBALL_DATA_TOKEN || '').trim();
}

export function getFootballHttp() {
  return getFdHttp();
}

export function getFdHttp() {
  if (fdClient) return fdClient;
  const token = getFdToken();
  if (!token) {
    throw new Error(
      'API_FOOTBALL_KEY is not set (legacy alias: FOOTBALL_DATA_TOKEN). Register at https://www.api-football.com/'
    );
  }
  const host = String(process.env.API_FOOTBALL_HOST || 'v3.football.api-sports.io').trim();
  fdClient = axios.create({
    baseURL: BASE,
    headers: {
      'x-apisports-key': token,
      'x-apisports-host': host,
    },
    timeout: 30000,
  });
  fdClient.interceptors.response.use(
    (r) => r,
    (err) => {
      const status = err.response?.status;
      const msg = err.response?.data?.errors
        ? JSON.stringify(err.response?.data?.errors)
        : err.response?.data?.message;
      const e = msg
        ? new Error(`api-football HTTP ${status}: ${msg}`)
        : status
          ? new Error(`api-football HTTP ${status}: ${err.message}`)
          : new Error(err.message || String(err));
      e.fdStatus = status ?? null;
      e.fdCode = err.code ?? null;
      const ra = err.response?.headers?.['retry-after'];
      if (ra != null) e.fdRetryAfter = ra;
      return Promise.reject(e);
    }
  );
  return fdClient;
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

/** True when another attempt may succeed (server/rate/network blip). */
export function isFdRequestRetryable(err) {
  const s = err?.fdStatus;
  if (s === 429) return true;
  if (typeof s === 'number' && s >= 500 && s <= 599) return true;
  const code = err?.fdCode;
  if (code && ['ECONNABORTED', 'ECONNRESET', 'ETIMEDOUT', 'ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED'].includes(code)) {
    return true;
  }
  return false;
}

/**
 * GET with retries for transient API-football failures (500, 429, timeouts).
 * Does not retry 4xx except 429.
 */
export async function fdGetWithRetry(url, config = {}) {
  const client = getFdHttp();
  const delaysMs = [0, 1500, 4000, 10000, 20000];
  let lastErr;
  for (let i = 0; i < delaysMs.length; i++) {
    if (delaysMs[i] > 0) await sleep(delaysMs[i]);
    try {
      return await client.get(url, config);
    } catch (err) {
      lastErr = err;
      if (!isFdRequestRetryable(err)) throw err;
      if (err.fdStatus === 429 && err.fdRetryAfter != null) {
        const sec = parseInt(String(err.fdRetryAfter), 10);
        if (Number.isFinite(sec) && sec > 0 && sec <= 120) {
          await sleep(sec * 1000);
        }
      }
      console.warn(
        `[api-football] ${url} attempt ${i + 1}/${delaysMs.length} failed (${err.fdStatus ?? err.fdCode ?? '?'}) — retrying…`
      );
    }
  }
  throw lastErr;
}

export function getFootballApiHost() {
  return String(process.env.API_FOOTBALL_HOST || 'v3.football.api-sports.io').trim();
}

export function inferSeasonYear(d = new Date()) {
  const m = d.getMonth();
  const y = d.getFullYear();
  return m >= 7 ? y : y - 1;
}

export async function fetchLeagueSeason(competitionCode) {
  const { data } = await fdGetWithRetry('/leagues', {
    params: { id: competitionCode, current: true },
  });
  const row = data?.response?.[0];
  const current = row?.seasons?.find((s) => s?.current === true);
  const y = Number(current?.year);
  return Number.isFinite(y) ? y : inferSeasonYear();
}

function roundKey(fx) {
  return String(fx?.league?.round || '').trim() || `date:${String(fx?.fixture?.date || '').slice(0, 10)}`;
}

function formatRoundLabel(sampleFixture) {
  return String(sampleFixture?.league?.round || '').trim() || `Date ${String(sampleFixture?.fixture?.date || '').slice(0, 10)}`;
}

export async function buildRoundFixtureChain(competitionCode, season) {
  const from = new Date();
  const to = new Date(from.getTime() + 28 * 24 * 60 * 60 * 1000);
  const fromIso = from.toISOString().slice(0, 10);
  const toIso = to.toISOString().slice(0, 10);
  const { data } = await fdGetWithRetry(
    '/fixtures',
    {
      params: {
        league: competitionCode,
        season,
        from: fromIso,
        to: toIso,
      },
    }
  );
  const rows = data?.response || [];
  if (!rows.length) {
    const err = new Error(
      `No fixtures returned for league ${competitionCode}, season ${season} in the next 28 days.`
    );
    err.code = 'FOOTBALL_EMPTY_FIXTURES';
    err.details = { competitionCode, season };
    throw err;
  }

  const upcoming = rows.filter((m) => {
    const short = mapFdStatusToShort(m?.fixture?.status?.short);
    return short === 'NS' || short === 'LIVE';
  });
  if (!upcoming.length) {
    const err = new Error(
      `All ${rows.length} loaded fixtures for league ${competitionCode} (${season}) are finished/void. ` +
        `Pick another league or wait for new fixtures.`
    );
    err.code = 'FOOTBALL_ALL_FINISHED';
    err.details = { competitionCode, season, rowCount: rows.length };
    throw err;
  }

  upcoming.sort(
    (a, b) => new Date(a?.fixture?.date || 0).getTime() - new Date(b?.fixture?.date || 0).getTime()
  );
  const key = roundKey(upcoming[0]);
  const sameRound = upcoming.filter((m) => roundKey(m) === key);
  sameRound.sort(
    (a, b) => new Date(a?.fixture?.date || 0).getTime() - new Date(b?.fixture?.date || 0).getTime()
  );

  const roundLabel = formatRoundLabel(upcoming[0]);
  const fixtures = sameRound
    .map((m) => ({
      id: m.fixture?.id,
      home:
        hebrewTeamName(m.teams?.home?.id, m.teams?.home?.name) || m.teams?.home?.name || 'Home',
      away:
        hebrewTeamName(m.teams?.away?.id, m.teams?.away?.name) || m.teams?.away?.name || 'Away',
      homeTeamId: m.teams?.home?.id ?? null,
      awayTeamId: m.teams?.away?.id ?? null,
      date: m.fixture?.date,
      statusShort: mapFdStatusToShort(m.fixture?.status?.short),
      round: roundLabel,
    }))
    .filter((m) => m.id != null)
    .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

  return { roundLabel, season, fixtures };
}

export function normalizeFdMatch(data) {
  const ft = data?.score?.fulltime || data?.score?.fullTime;
  const goals =
    ft && ft.home != null && ft.away != null
      ? { home: Number(ft.home), away: Number(ft.away) }
      : null;
  return {
    fixture: {
      id: data?.fixture?.id,
      date: data?.fixture?.date,
      status: { short: mapFdStatusToShort(data?.fixture?.status?.short) },
    },
    goals,
    teams: {
      home: { name: data?.teams?.home?.name },
      away: { name: data?.teams?.away?.name },
    },
    homeTeam: data?.teams?.home,
    awayTeam: data?.teams?.away,
    score: data?.score,
  };
}

export async function fetchMatchRaw(matchId) {
  const { data } = await fdGetWithRetry('/fixtures', { params: { id: matchId } });
  return data?.response?.[0] ?? null;
}

export async function fetchFixtureById(matchId) {
  const data = await fetchMatchRaw(matchId);
  return normalizeFdMatch(data);
}

export function matchStatisticsFromApiBody(data) {
  const arr = Array.isArray(data?.response) ? data.response : Array.isArray(data) ? data : [];
  return arr;
}

export async function fetchFixtureStatistics(matchId) {
  const { data } = await fdGetWithRetry('/fixtures/statistics', { params: { fixture: matchId } });
  return matchStatisticsFromApiBody(data);
}

export async function fetchApiStatus() {
  const res = await fdGetWithRetry('/status');
  return {
    account: res.data?.response?.account,
    plan: res.data?.response?.subscription?.plan,
    headers: {
      requestsLimitDay:
        res.headers['x-ratelimit-requests-limit-day'] ?? res.headers['x-ratelimit-requests-limit'],
      requestsRemainingDay:
        res.headers['x-ratelimit-requests-remaining-day'] ??
        res.headers['x-ratelimit-requests-remaining'],
    },
  };
}
