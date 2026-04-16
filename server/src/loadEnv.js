import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { existsSync } from 'fs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * Try every common location. Later files override earlier (repo root wins last).
 * CWD is often `server/` when using `npm run dev --prefix server`, so we include
 * `../.env` from cwd as well as paths derived from this file's location.
 */
const candidatePaths = [
  path.resolve(__dirname, '../.env'),
  path.resolve(process.cwd(), '.env'),
  path.resolve(process.cwd(), '..', '.env'),
  path.resolve(__dirname, '../../.env'),
];

const loadedFrom = [];

for (const envPath of candidatePaths) {
  if (existsSync(envPath)) {
    dotenv.config({ path: envPath, override: true });
    loadedFrom.push(envPath);
  }
}

function hasFootballToken() {
  return Boolean(
    String(process.env.API_FOOTBALL_KEY || process.env.FOOTBALL_DATA_TOKEN || '').trim()
  );
}

export function getEnvLoadReport() {
  return {
    cwd: process.cwd(),
    loadedFiles: loadedFrom,
    apiKeySet: hasFootballToken(),
  };
}

if (!hasFootballToken()) {
  console.warn('[env] API_FOOTBALL_KEY is empty or missing after loading .env files.');
  console.warn('[env] (Legacy alias FOOTBALL_DATA_TOKEN is also accepted.)');
  console.warn('[env] Checked paths (in order, all that exist were merged; last wins):');
  for (const p of candidatePaths) {
    console.warn(`[env]   ${existsSync(p) ? 'OK ' : '—  '} ${p}`);
  }
  console.warn(
    '[env] Register at https://www.api-football.com/ then set API_FOOTBALL_KEY=...'
  );
}
