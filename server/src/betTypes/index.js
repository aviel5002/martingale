import * as over95Corners from './over95Corners.js';
import {
  SCORING_MARK_BET_TYPES,
  LEGACY_GOAL_TOTAL_ALIAS_IDS,
} from './scoringMarks.js';
import { CORNER_BAND_BET_TYPES } from './cornerBands.js';
import {
  FIRST_HALF_CORNER_BAND_IDS,
  FIRST_HALF_CORNER_BAND_TYPES,
} from './cornerBandsFirstHalf.js';
import { NBA_POINT_BAND_TYPES } from './nbaPointBands.js';
import { normalizeSportId } from '../config/sports.js';

const footballRegistry = new Map([[over95Corners.id, over95Corners]]);

for (const bt of SCORING_MARK_BET_TYPES) {
  footballRegistry.set(bt.id, bt);
}
for (const bt of CORNER_BAND_BET_TYPES) {
  footballRegistry.set(bt.id, bt);
}
for (const bt of FIRST_HALF_CORNER_BAND_TYPES) {
  footballRegistry.set(bt.id, bt);
}

const basketballRegistry = new Map();
for (const bt of NBA_POINT_BAND_TYPES) {
  basketballRegistry.set(bt.id, bt);
}

/**
 * @param {'football' | 'basketball' | string | undefined} sport
 */
export function listBetTypes(sport = 'football') {
  const reg = normalizeSportId(sport) === 'basketball' ? basketballRegistry : footballRegistry;
  return [...reg.values()].map((m) => ({ id: m.id, label: m.label }));
}

/**
 * @param {'football' | 'basketball' | string | undefined} sport
 */
export function getBetType(betTypeId, sport = 'football') {
  const sid = normalizeSportId(sport);
  if (sid === 'basketball') {
    return basketballRegistry.get(betTypeId) ?? null;
  }
  return footballRegistry.get(betTypeId) ?? LEGACY_GOAL_TOTAL_ALIAS_IDS.get(betTypeId) ?? null;
}

/** Resolve bet module using the chain's stored sport. */
export function getBetTypeForChain(chain) {
  return getBetType(chain?.betTypeId, chain?.sport);
}

/**
 * @param {'football' | 'basketball' | string | undefined} sport
 */
export function evaluateBet(betTypeId, fixturePayload, statisticsResponse, rawMatch = null, sport = 'football') {
  const mod = getBetType(betTypeId, sport);
  if (!mod) return 'unknown';
  return mod.evaluate(fixturePayload, statisticsResponse, rawMatch);
}

export function betTypeNeedsStatistics(betTypeId, sport = 'football') {
  return getBetType(betTypeId, sport)?.needsStatistics === true;
}

export function betTypeNeedsRawMatch(betTypeId, sport = 'football') {
  return getBetType(betTypeId, sport)?.needsRawMatch === true;
}

export function betTypeCannotResolveUnknownAfterFinished(betTypeId, sport = 'football') {
  if (normalizeSportId(sport) !== 'football') return false;
  return FIRST_HALF_CORNER_BAND_IDS.has(betTypeId);
}
