/** Read final goals from normalized football-data / API-style fixture payload. */
export function readFullTimeGoals(fixturePayload) {
  const g = fixturePayload?.goals;
  if (g && g.home != null && g.away != null) {
    const home = Number(g.home);
    const away = Number(g.away);
    if (!Number.isNaN(home) && !Number.isNaN(away)) return { home, away };
  }
  const ft = fixturePayload?.score?.fullTime;
  if (ft && ft.home != null && ft.away != null) {
    const home = Number(ft.home);
    const away = Number(ft.away);
    if (!Number.isNaN(home) && !Number.isNaN(away)) return { home, away };
  }
  return null;
}
