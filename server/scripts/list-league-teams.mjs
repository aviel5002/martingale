/**
 * Print API-Football team names for a league (for updating Hebrew maps).
 * Usage: node scripts/list-league-teams.mjs 106
 */
import '../src/loadEnv.js';
import { fdGetWithRetry, inferSeasonYear } from '../src/services/footballData.js';

const leagueId = Number(process.argv[2]);
if (!Number.isFinite(leagueId)) {
  console.error('Usage: node scripts/list-league-teams.mjs <leagueId>');
  process.exit(1);
}

const season = inferSeasonYear();
const { data } = await fdGetWithRetry('/teams', { params: { league: leagueId, season } });
const names = (data?.response || [])
  .map((x) => x.team?.name)
  .filter(Boolean)
  .sort();
console.log(JSON.stringify({ leagueId, season, count: names.length, teams: names }, null, 2));
