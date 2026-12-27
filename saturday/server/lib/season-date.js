// The NFL league-year rule: a season is named for the calendar year it starts in, and the league year flips in March. Alone in this file, with no disk read, so the
// public site's browser can load it with the salary file's reader (server/slate/parse-salaries.js); server/lib/seasons.js hands it on to everything else.
export function seasonFromDate(d = new Date()) {
  const dt = new Date(d);
  return dt.getMonth() >= 2 ? dt.getFullYear() : dt.getFullYear() - 1; // Jan/Feb belong to the previous season
}
