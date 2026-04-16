import { readFullTimeGoals } from './goalsHelper.js';

/**
 * Placeholder NBA total-point bands (home + visitor). Replace labels/thresholds when you finalize markets.
 */
export const nbaPts0to199 = {
  id: 'nba_pts_0_199',
  label: 'NBA — 0–199 נק\' (זמני)',
  needsStatistics: false,
  needsRawMatch: false,
  evaluate(fixturePayload, _stats) {
    const g = readFullTimeGoals(fixturePayload);
    if (!g) return 'unknown';
    const t = g.home + g.away;
    return t <= 199 ? 'win' : 'loss';
  },
};

export const nbaPts200to229 = {
  id: 'nba_pts_200_229',
  label: 'NBA — 200–229 נק\' (זמני)',
  needsStatistics: false,
  needsRawMatch: false,
  evaluate(fixturePayload, _stats) {
    const g = readFullTimeGoals(fixturePayload);
    if (!g) return 'unknown';
    const t = g.home + g.away;
    return t >= 200 && t <= 229 ? 'win' : 'loss';
  },
};

export const nbaPts230Plus = {
  id: 'nba_pts_230_plus',
  label: 'NBA — 230+ נק\' (זמני)',
  needsStatistics: false,
  needsRawMatch: false,
  evaluate(fixturePayload, _stats) {
    const g = readFullTimeGoals(fixturePayload);
    if (!g) return 'unknown';
    return g.home + g.away >= 230 ? 'win' : 'loss';
  },
};

export const NBA_POINT_BAND_TYPES = [nbaPts0to199, nbaPts200to229, nbaPts230Plus];
