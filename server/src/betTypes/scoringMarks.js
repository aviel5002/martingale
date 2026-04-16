import { readFullTimeGoals } from './goalsHelper.js';

/**
 * Full-time total-goals bands only (home + away). No exact scorelines.
 */

export const totalGoals4Plus = {
  id: 'total_goals_4_plus',
  label: '4+ שערים',
  needsStatistics: false,
  evaluate(fixturePayload, _stats) {
    const g = readFullTimeGoals(fixturePayload);
    if (!g) return 'unknown';
    return g.home + g.away >= 4 ? 'win' : 'loss';
  },
};

/** Total full-time goals are 0 or 1 (e.g. 0-0, 1-0, 0-1). */
export const totalGoals0to1 = {
  id: 'total_goals_0_1',
  label: '0–1 שערים',
  needsStatistics: false,
  evaluate(fixturePayload, _stats) {
    const g = readFullTimeGoals(fixturePayload);
    if (!g) return 'unknown';
    const t = g.home + g.away;
    return t <= 1 ? 'win' : 'loss';
  },
};

/** Total full-time goals are 2 or 3 (e.g. 2-0, 1-1, 3-0, 2-1). */
export const totalGoals2to3 = {
  id: 'total_goals_2_3',
  label: '2–3 שערים',
  needsStatistics: false,
  evaluate(fixturePayload, _stats) {
    const g = readFullTimeGoals(fixturePayload);
    if (!g) return 'unknown';
    const t = g.home + g.away;
    return t >= 2 && t <= 3 ? 'win' : 'loss';
  },
};

/** Full-time result is a draw. */
export const drawResult = {
  id: 'draw_result',
  label: 'תיקו',
  needsStatistics: false,
  evaluate(fixturePayload, _stats) {
    const g = readFullTimeGoals(fixturePayload);
    if (!g) return 'unknown';
    return g.home === g.away ? 'win' : 'loss';
  },
};

/**
 * Old chain records used these IDs with misleading names; evaluate as the matching band.
 * Not listed in the UI (see listBetTypes).
 */
export const LEGACY_GOAL_TOTAL_ALIAS_IDS = new Map([
  ['exact_score_1_0', totalGoals0to1],
  ['exact_score_3_2', totalGoals2to3],
]);

export const SCORING_MARK_BET_TYPES = [totalGoals0to1, totalGoals2to3, totalGoals4Plus, drawResult];
