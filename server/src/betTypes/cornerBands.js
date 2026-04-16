import { parseTotalCornersFromStatistics } from './cornersHelper.js';

/** Full-time match total corners (regular time), same data as book “corners” bands. */

export const corners0to8 = {
  id: 'corners_0_8',
  label: 'בין 0 ל 8 קרנות',
  needsStatistics: true,
  evaluate(_fixture, statisticsResponse) {
    const total = parseTotalCornersFromStatistics(statisticsResponse);
    if (total == null) return 'unknown';
    return total <= 8 ? 'win' : 'loss';
  },
};

export const corners9to11 = {
  id: 'corners_9_11',
  label: 'בין 9 ל 11 קרנות',
  needsStatistics: true,
  evaluate(_fixture, statisticsResponse) {
    const total = parseTotalCornersFromStatistics(statisticsResponse);
    if (total == null) return 'unknown';
    return total >= 9 && total <= 11 ? 'win' : 'loss';
  },
};

export const corners12plus = {
  id: 'corners_12_plus',
  label: '12 ומעלה קרנות',
  needsStatistics: true,
  evaluate(_fixture, statisticsResponse) {
    const total = parseTotalCornersFromStatistics(statisticsResponse);
    if (total == null) return 'unknown';
    return total >= 12 ? 'win' : 'loss';
  },
};

export const CORNER_BAND_BET_TYPES = [corners0to8, corners9to11, corners12plus];
