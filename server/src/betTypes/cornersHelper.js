function toNum(v) {
  if (v == null) return null;
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  const n = Number(String(v).replace(/[^\d.-]/g, ''));
  return Number.isFinite(n) ? n : null;
}

function cornersFromTeamHalfBlock(block) {
  if (!block) return null;
  const c = toNum(block.corner_kicks ?? block.corners ?? block.cornerKicks);
  return c;
}

/**
 * Total corners in the first half (both teams), if the match JSON includes a supported shape.
 * football-data.org often only exposes full-match corners — then this returns null.
 */
export function parseFirstHalfTotalCornersFromMatch(matchData) {
  if (!matchData || typeof matchData !== 'object') return null;

  const home = matchData.homeTeam;
  const away = matchData.awayTeam;

  const halfPairs = [
    [home?.statisticsFirstHalf, away?.statisticsFirstHalf],
    [home?.firstHalfStatistics, away?.firstHalfStatistics],
    [home?.statistics?.firstHalf, away?.statistics?.firstHalf],
    [home?.statistics?.FIRST_HALF, away?.statistics?.FIRST_HALF],
  ];
  for (const [hb, ab] of halfPairs) {
    const hc = cornersFromTeamHalfBlock(hb);
    const ac = cornersFromTeamHalfBlock(ab);
    if (hc != null && ac != null) return hc + ac;
  }

  const fh =
    matchData.firstHalfStatistics ||
    matchData.halfTimeStatistics ||
    matchData.statisticsFirstHalf;
  if (fh?.home && fh?.away) {
    const hc = cornersFromTeamHalfBlock(fh.home);
    const ac = cornersFromTeamHalfBlock(fh.away);
    if (hc != null && ac != null) return hc + ac;
  }

  if (Array.isArray(matchData.teamStatistics)) {
    for (const row of matchData.teamStatistics) {
      const p = String(row.period ?? row.interval ?? row.half ?? '').toUpperCase();
      if (
        p.includes('FIRST') ||
        p === '1' ||
        row.interval === 1 ||
        row.half === 1
      ) {
        const hc = toNum(row.home?.corner_kicks ?? row.home?.corners);
        const ac = toNum(row.away?.corner_kicks ?? row.away?.corners);
        if (hc != null && ac != null) return hc + ac;
      }
    }
  }

  if (matchData.cornersFirstHalf) {
    const o = matchData.cornersFirstHalf;
    const hc = toNum(o.home ?? o.homeTeam);
    const ac = toNum(o.away ?? o.awayTeam);
    if (hc != null && ac != null) return hc + ac;
  }

  return null;
}

/** Sum of both teams' corner kicks from API-Sports-style statistics blocks. */
export function parseTotalCornersFromStatistics(statisticsResponse) {
  if (!statisticsResponse?.length) return null;
  let total = 0;
  let found = 0;
  for (const teamBlock of statisticsResponse) {
    const stats = teamBlock.statistics || [];
    for (const row of stats) {
      if (row.type === 'Corner Kicks' && row.value != null) {
        const raw = row.value;
        const n =
          typeof raw === 'number'
            ? raw
            : Number(String(raw).replace(/[^\d.-]/g, '')) || 0;
        total += n;
        found += 1;
        break;
      }
    }
  }
  if (found < 2) return null;
  return total;
}
