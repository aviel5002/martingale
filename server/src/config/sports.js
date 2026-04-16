import { LEAGUES } from './leagues.js';

/** @typedef {'football' | 'basketball'} SportId */

export const SPORT_TABS = [
  { id: 'football', label: 'Football' },
  { id: 'basketball', label: 'Basketball (NBA)' },
];

const NBA_LEAGUES = [{ id: 'NBA', name: 'NBA' }];

/**
 * @param {SportId | string | undefined} sport
 * @returns {SportId}
 */
export function normalizeSportId(sport) {
  return sport === 'basketball' ? 'basketball' : 'football';
}

/**
 * @param {SportId | string | undefined} sport
 */
export function listLeaguesForSport(sport) {
  return normalizeSportId(sport) === 'basketball' ? NBA_LEAGUES : LEAGUES;
}

/**
 * @param {SportId | string | undefined} sport
 * @param {string} leagueId
 */
export function getLeagueForSport(sport, leagueId) {
  const sid = normalizeSportId(sport);
  const list = listLeaguesForSport(sid);
  const s = leagueId == null ? '' : String(leagueId);
  return list.find((l) => String(l.id) === s) ?? null;
}
