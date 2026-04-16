/**
 * API-Football league IDs.
 * @see https://www.api-football.com/documentation-v3
 *
 * Fixtures for a league use GET /fixtures?league={id}&season={year}&from=&to= (see footballData.js).
 * Team names for translations: GET /teams?league={id}&season={year} (same season as fetchLeagueSeason).
 */
export const LEAGUES = [
  { id: 2, name: 'ליגת האלופות' },
  { id: 94, name: 'ליגה פורטוגלית' },
  { id: 39, name: 'פרמייר ליג' },
  { id: 88, name: 'ליגה הולנדית' },
  { id: 78, name: 'בונדסליגה' },
  { id: 61, name: 'ליגה צרפתית' },
  { id: 135, name: 'ליגה איטלקית' },
  { id: 140, name: 'לה ליגה' },
  { id: 40, name: 'צ׳מפיונשיפ' },
  { id: 106, name: 'ליגה פולנית' },
  { id: 188, name: 'ליגה אוסטרלית' },
  { id: 203, name: 'ליגה טורקית' },
  { id: 71, name: 'ליגה ברזילאית' },
  { id: 1, name: 'מונדיאל' },
  { id: 4, name: 'יורו' },
];

export function getLeagueById(leagueId) {
  const s = leagueId == null ? '' : String(leagueId);
  return LEAGUES.find((l) => String(l.id) === s);
}
