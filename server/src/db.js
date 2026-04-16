import { Low } from 'lowdb';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { mkdirSync } from 'fs';
import { DirectJSONFile } from './adapters/directJsonFile.js';
import { hebrewTeamName } from './config/teamNamesHe.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

/** Override with absolute path if OneDrive blocks writes under the project (see server .env). */
const file =
  String(process.env.DB_JSON_PATH || process.env.DATABASE_PATH || '').trim() ||
  join(__dirname, '../data/db.json');

mkdirSync(dirname(file), { recursive: true });

export function defaultChain() {
  return {
    id: null,
    /** 'football' | 'basketball' */
    sport: 'football',
    status: 'idle',
    /** Optional label for WhatsApp / UI (user-defined). */
    name: null,
    leagueId: null,
    leagueName: null,
    betTypeId: null,
    betTypeLabel: null,
    baseStake: null,
    currentStake: null,
    roundLabel: null,
    season: null,
    fixtures: [],
    currentIndex: 0,
    lastNotifiedIndex: null,
    lastResult: null,
    lastMessageAt: null,
    error: null,
    updatedAt: null,
  };
}

const defaultData = {
  chains: [],
  whatsappReady: false,
  whatsappState: 'disconnected',
  whatsappLastError: null,
};

const adapter = new DirectJSONFile(file);
export const db = new Low(adapter, defaultData);

if (String(process.env.DB_LOG_PATH || '').toLowerCase() === '1') {
  console.log('[db] JSON store:', file);
}

/** Serialize mutations so concurrent chain runners do not clobber each other. */
let writeQueue = Promise.resolve();

function enqueueMutation(fn) {
  const next = writeQueue.then(() => fn());
  writeQueue = next.catch((e) => {
    console.error('[db]', e);
  });
  return next;
}

export async function initDb() {
  await db.read();
  if (!db.data) {
    db.data = structuredClone(defaultData);
    await db.write();
    return;
  }

  if (!Array.isArray(db.data.chains)) {
    const legacy = db.data.chain;
    if (legacy && legacy.id) {
      db.data.chains = [legacy];
    } else {
      db.data.chains = [];
    }
    delete db.data.chain;
  }

  for (const c of db.data.chains) {
    if (c && c.name === undefined) c.name = null;
    if (c && c.sport === undefined) c.sport = 'football';
  }

  if (typeof db.data.whatsappReady !== 'boolean') db.data.whatsappReady = false;
  if (!db.data.whatsappState) db.data.whatsappState = 'disconnected';
  await db.write();
}

export async function readChainsSnapshot() {
  await db.read();
  return (db.data.chains ?? []).map((chain) => ({
    ...chain,
    fixtures: Array.isArray(chain?.fixtures)
      ? chain.fixtures.map((fixture) => ({
          ...fixture,
          home: hebrewTeamName(fixture?.homeTeamId, fixture?.home),
          away: hebrewTeamName(fixture?.awayTeamId, fixture?.away),
        }))
      : [],
  }));
}

/**
 * @param {string} chainId
 * @param {Record<string, unknown>} partial
 */
export async function updateChainById(chainId, partial) {
  return enqueueMutation(async () => {
    await db.read();
    const idx = db.data.chains.findIndex((c) => c.id === chainId);
    if (idx === -1) return null;
    db.data.chains[idx] = {
      ...db.data.chains[idx],
      ...partial,
      updatedAt: new Date().toISOString(),
    };
    await db.write();
    return db.data.chains[idx];
  });
}

export async function appendChain(chain) {
  return enqueueMutation(async () => {
    await db.read();
    db.data.chains.push(chain);
    await db.write();
    return chain;
  });
}

export async function removeChainById(chainId) {
  return enqueueMutation(async () => {
    await db.read();
    const before = db.data.chains.length;
    db.data.chains = db.data.chains.filter((c) => c.id !== chainId);
    await db.write();
    return before !== db.data.chains.length;
  });
}

export async function clearAllChains() {
  return enqueueMutation(async () => {
    await db.read();
    db.data.chains = [];
    await db.write();
  });
}

export async function setWhatsappMeta({ ready, state, lastError } = {}) {
  return enqueueMutation(async () => {
    await db.read();
    if (typeof ready === 'boolean') db.data.whatsappReady = ready;
    if (state !== undefined) db.data.whatsappState = state;
    if (lastError !== undefined) db.data.whatsappLastError = lastError;
    await db.write();
  });
}
