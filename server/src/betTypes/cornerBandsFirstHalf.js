import { parseFirstHalfTotalCornersFromMatch } from './cornersHelper.js';

/** First-half total corners (מחצית ראשונה). Requires first-half breakdown in match JSON. */

export const cornersFirstHalf0to4 = {
  id: 'corners_first_half_0_4',
  label: 'בין 0 ל 4 קרנות (מחצית)',
  needsStatistics: false,
  needsRawMatch: true,
  evaluate(_fixturePayload, _statisticsResponse, rawMatch) {
    const total = parseFirstHalfTotalCornersFromMatch(rawMatch);
    if (total == null) return 'unknown';
    return total <= 4 ? 'win' : 'loss';
  },
};

export const cornersFirstHalf5to6 = {
  id: 'corners_first_half_5_6',
  label: 'בין 5 ל 6 קרנות (מחצית)',
  needsStatistics: false,
  needsRawMatch: true,
  evaluate(_fixturePayload, _statisticsResponse, rawMatch) {
    const total = parseFirstHalfTotalCornersFromMatch(rawMatch);
    if (total == null) return 'unknown';
    return total >= 5 && total <= 6 ? 'win' : 'loss';
  },
};

export const cornersFirstHalf7plus = {
  id: 'corners_first_half_7_plus',
  label: '7 ומעלה קרנות (מחצית)',
  needsStatistics: false,
  needsRawMatch: true,
  evaluate(_fixturePayload, _statisticsResponse, rawMatch) {
    const total = parseFirstHalfTotalCornersFromMatch(rawMatch);
    if (total == null) return 'unknown';
    return total >= 7 ? 'win' : 'loss';
  },
};

export const FIRST_HALF_CORNER_BAND_TYPES = [
  cornersFirstHalf0to4,
  cornersFirstHalf5to6,
  cornersFirstHalf7plus,
];

export const FIRST_HALF_CORNER_BAND_IDS = new Set(
  FIRST_HALF_CORNER_BAND_TYPES.map((b) => b.id)
);
