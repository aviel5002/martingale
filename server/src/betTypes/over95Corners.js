import { parseTotalCornersFromStatistics } from './cornersHelper.js';

export const id = 'over_9_5_corners';
export const label = 'מעל 9.5 קרנות (משחק)';

/** @returns {'win'|'loss'|'unknown'} */
export function evaluate(_fixture, statisticsResponse) {
  const total = parseTotalCornersFromStatistics(statisticsResponse);
  if (total == null) return 'unknown';
  return total > 9.5 ? 'win' : 'loss';
}

export const needsStatistics = true;
