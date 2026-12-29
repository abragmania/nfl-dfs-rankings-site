// When the projections on screen were posted, for the one freshness line beside Pull now (pull-now.js). Only TwoGun's own board carries a posting time; blended
// sources have none, and the line then says when they were last read.
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAY_MS = 86_400_000;
const ET_DATE = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" });

/** The board's posting: { stamp ("Sun, Dec 27, 3:17 PM ET"), newer (TwoGun has a newer board up) }, or null when its projections carry no posting time. Pure. */
export function postedOf(board) {
  const mode = board?.mode;
  const tg = mode?.twogun;
  if (mode?.active !== "twogun" || (tg?.status !== "ok" && tg?.status !== "stale") || !tg.boardUpdated) return null;
  return { stamp: String(tg.boardUpdated), newer: Boolean(tg.newerUp) };
}

/** The stamp as short as it can be read: "3:17 PM" today, "Sun 3:17 PM" within the week, else "Dec 20 3:17 PM"; a stamp of another shape as written. Pure. */
export function postedClock(stamp, nowMs) {
  const m = /^([A-Z][a-z]{2}), ([A-Z][a-z]{2}) (\d{1,2}), (\d{1,2}:\d{2} [AP]M) ET$/.exec(stamp);
  if (!m || !MONTHS.includes(m[2])) return stamp;
  const [y, mo, d] = ET_DATE.format(new Date(nowMs)).split("-").map(Number);
  const today = Date.UTC(y, mo - 1, d);
  let day = Date.UTC(y, MONTHS.indexOf(m[2]), Number(m[3]));
  if (day > today + DAY_MS) day = Date.UTC(y - 1, MONTHS.indexOf(m[2]), Number(m[3])); // the stamp carries no year
  const ago = (today - day) / DAY_MS;
  if (ago === 0) return m[4];
  return ago > 0 && ago < 6 ? `${m[1]} ${m[4]}` : `${m[2]} ${m[3]} ${m[4]}`;
}
