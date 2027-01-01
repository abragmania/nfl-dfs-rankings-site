// What the pieces of the "Team by week" screen share: the units and their stats, and how a figure is written.
import { escapeHtml } from "./format.js?v=6e12ecb4ab";
import { MEASURE, betterFor } from "./team-weeks-core.js?v=6e12ecb4ab";

const PRESSURE_HINT = "Pressure counts everyone who rushed";
const COVER_HINT =
  "The charting source's coverage figures can credit one target to two defenders: a week is rough, a season sound";
const CONTACT_HINT = "Line and linebackers together";
const MISSED_HINT = "Missed tackles include run plays";

const coverStats = () => ({
  Yards: { label: "Yards a target", count: "yards", of: "targets", hint: COVER_HINT },
  Catch: { label: "Catch rate", count: "caught", of: "targets", hint: COVER_HINT },
  Missed: { label: "Missed tackles", count: "missed", of: "tackle tries", hint: MISSED_HINT },
});
const groupStats = (group) => Object.fromEntries(Object.entries(coverStats()).map(([k, v]) => [`${group}${k}`, v]));

// Each stat: its name and the words of its counts.
const STATS = {
  pressure: { label: "Pressure", count: "pressured", of: "dropbacks", hint: PRESSURE_HINT },
  before: { label: "Yards before contact", count: "yards before contact", of: "carries", hint: CONTACT_HINT },
  after: { label: "Yards after contact", count: "yards after contact", of: "carries" },
  broken: { label: "Broken tackles", count: "broken tackles", of: "carries", hint: "Broken tackles a carry" },
  bad: { label: "Bad throws", count: "bad throws", of: "attempts", hint: "Spikes and throwaways left out" },
  drops: {
    label: "Drops",
    count: "drops",
    of: "attempts",
    hint: "A share of attempts, spikes and throwaways left out",
  },
  yac: { label: "Yards after catch", count: "yards after the catch", of: "catches" },
  ...groupStats("lb"),
  ...groupStats("db"),
  sack: { label: "Sack", count: "sacks", of: "dropbacks" },
  hit: { label: "QB hit", count: "QB hits", of: "dropbacks", hint: "Sacks included" },
  blitz: { label: "Blitz", count: "blitzed", of: "dropbacks", hint: "A style, not good or bad. Rank 1 blitzes most" },
  runEpa: { label: "EPA a run", count: "EPA", of: "runs" },
  runSuccess: { label: "Success", count: "successful", of: "runs" },
  runYards: { label: "Yards a carry", count: "yards", of: "carries" },
  stuffed: { label: "Stuffed", count: "stuffed", of: "runs", hint: "Runs for no gain or a loss" },
  runExplosive: { label: "Explosive", count: "of 10+ yards", of: "runs", hint: "Runs of 10+ yards" },
  passEpa: { label: "EPA a dropback", count: "EPA", of: "dropbacks" },
  passSuccess: { label: "Success", count: "successful", of: "dropbacks" },
  passYards: { label: "Yards a dropback", count: "yards", of: "dropbacks" },
  passExplosive: { label: "Explosive", count: "of 20+ yards", of: "dropbacks", hint: "Passes of 20+ yards" },
  ints: { label: "Interceptions", count: "interceptions", of: "dropbacks", hint: "A share of dropbacks" },
  dk: { label: "All four", count: "points", hint: "DraftKings points a game" },
  qb: { label: "To QB", count: "QB points", hint: "DraftKings points a game" },
  rb: { label: "To RB", count: "RB points", hint: "DraftKings points a game" },
  wr: { label: "To WR", count: "WR points", hint: "DraftKings points a game" },
  te: { label: "To TE", count: "TE points", hint: "DraftKings points a game" },
};

// The offense's words where they differ.
const OFFENSE = {
  blitz: "Blitz faced",
  pressure: "Pressure allowed",
  qb: "QB",
  rb: "RB",
  wr: "WR",
  te: "TE",
};

export const statInfo = (key, side) =>
  side === "off" && OFFENSE[key] ? { ...STATS[key], label: OFFENSE[key] } : STATS[key];

// A stat's full name, where it stands alone over the chart.
const FULL = {
  runSuccess: "Run success",
  passSuccess: "Pass success",
  runExplosive: "Explosive runs",
  passExplosive: "Explosive passes",
  stuffed: "Stuffed runs",
  sack: "Sack rate",
  hit: "QB hit rate",
  blitz: "Blitz rate",
  pressure: "Pressure rate",
  ints: "Interception rate",
  dk: "Fantasy points",
  qb: "Points to QB",
  rb: "Points to RB",
  wr: "Points to WR",
  te: "Points to TE",
  before: "Yards before contact a carry",
  after: "Yards after contact a carry",
  broken: "Broken tackles a carry",
  bad: "Bad throw rate",
  drops: "Drop rate",
  yac: "Yards after the catch",
  lbYards: "Linebacker yards a target",
  lbCatch: "Linebacker catch rate",
  lbMissed: "Linebacker missed tackles",
  dbYards: "Secondary yards a target",
  dbCatch: "Secondary catch rate",
  dbMissed: "Secondary missed tackles",
};
const OFFENSE_FULL = {
  blitz: "Blitz faced",
  pressure: "Pressure allowed",
  qb: "QB points",
  rb: "RB points",
  wr: "WR points",
  te: "TE points",
};
export const statName = (key, side) => (side === "off" && OFFENSE_FULL[key]) || (FULL[key] ?? STATS[key].label);

/**
 * The unit cards: `name` says who, `over` the headline stat `head`; `short` is the name where space is tight. A `hint`
 * sits on the header.
 */
const unit = (id, name, over, rows, extra = {}) => ({ id, name, short: name, over, head: rows[0], rows, ...extra });
const RUN_ROWS = ["runEpa", "runSuccess", "runYards"];
const PASS_ROWS = ["passEpa", "passSuccess", "passYards", "passExplosive", "ints"];
const POINT_ROWS = ["dk", "qb", "rb", "wr", "te"];
export const UNITS = {
  def: [
    unit("run", "Run defense", "EPA a run", [...RUN_ROWS, "stuffed", "runExplosive"]),
    unit("pass", "Pass defense", "EPA a dropback", PASS_ROWS),
    unit("dline", "Defensive line", "Pressure", ["pressure", "sack", "hit", "blitz", "before"], {
      short: "D-line",
      hint: `${PRESSURE_HINT}; yards before contact is line and linebackers together`,
    }),
    unit("lb", "Linebackers", "Yards a target", ["lbYards", "lbCatch", "lbMissed"], {
      short: "LB",
      hint: `${COVER_HINT}. ${MISSED_HINT}`,
    }),
    unit("sec", "Secondary", "Yards a target", ["dbYards", "dbCatch", "dbMissed"], {
      hint: `${COVER_HINT}. ${MISSED_HINT}`,
    }),
    unit("points", "Fantasy points", "Allowed, all four", POINT_ROWS, { short: "Points allowed" }),
  ],
  off: [
    unit("run", "Run game", "EPA a run", [...RUN_ROWS, "runExplosive", "after", "broken"]),
    unit("pass", "Pass offense", "EPA a dropback", PASS_ROWS),
    unit("oline", "Offensive line", "Pressure allowed", ["pressure", "sack", "hit", "blitz", "stuffed", "before"], {
      short: "O-line",
      hint: `${PRESSURE_HINT}; yards before contact is line and linebackers together`,
    }),
    unit("catch", "QB and receivers", "Bad throws", ["bad", "drops", "yac"], {
      hint: "Quarterback and receivers: throws and what happens after the catch",
    }),
    unit("points", "Fantasy points", "Scored, all four", POINT_ROWS, { short: "Points scored" }),
  ],
};

export const sideName = (side) => (side === "def" ? "defense" : "offense");

export const ordinal = (n) => {
  const tail = n % 100 >= 11 && n % 100 <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" }[n % 10] ?? "th");
  return `${n}${tail}`;
};

const epaText = (value) => {
  if (Number(value.toFixed(2)) === 0) return ".00";
  return `${value > 0 ? "+" : "-"}${Math.abs(value).toFixed(2).replace(/^0/, "")}`;
};

export function figure(value, kind) {
  if (value == null) return "no data";
  if (kind === "pct") return `${Math.round(value * 100)}%`;
  if (kind === "pct1") return `${(value * 100).toFixed(1)}%`;
  if (kind === "epa") return epaText(value);
  if (kind === "per") return value.toFixed(2).replace(/^0/, "");
  return value.toFixed(1);
}

/** A difference in the stat's own unit, with its sign; a rate's is in percentage points. */
export function diffFigure(value, kind) {
  if (value == null) return "";
  if (kind === "epa") return epaText(value);
  const scaled = kind === "pct" || kind === "pct1" ? value * 100 : value;
  const size = Math.abs(scaled).toFixed(kind === "pct" ? 0 : kind === "per" ? 2 : 1);
  if (Number(size) === 0) return size;
  // Written as figure() writes it: no leading zero on a per-play difference.
  return `${scaled > 0 ? "+" : "-"}${kind === "per" ? size.replace(/^0/, "") : size}`;
}

export const place = (cell) => `${cell.home ? "vs" : "@"} ${cell.opp}`;

/** One quarterback in full; snaps are missing where the week was read from the plays. */
export const qbLine = (q) =>
  `${q.name}: ${q.snaps == null ? "snaps no data" : `${q.snaps} snaps`}, ${q.dropbacks == null ? "dropbacks no data" : `${q.dropbacks} dropbacks`}`;

export function qbText(cell) {
  if (cell.kind === "next") return cell.qbs ? `Projected QB ${cell.qbs[0].name}` : "";
  return cell.row.qbs ? `QB ${cell.row.qbs.map(qbLine).join("; ")}` : "";
}

export const tone = (pos, better) => (!better ? "tw-style" : pos >= 0 ? "tw-good" : "tw-bad");

export const rankTone = (rank, better) =>
  !better || rank == null ? "" : rank <= 8 ? " tw-good" : rank >= 25 ? " tw-bad" : "";

export const badge = (rank, better) =>
  rank == null ? "" : `<span class="tw-badge${rankTone(rank, better)}">${ordinal(rank)}</span>`;

/** The Season and Last 3 panel of one row. `arrow` marks whether the last three rank above or below the season's. */
export function panelHtml(entry, key, side, arrow = false) {
  const m = MEASURE[key];
  const better = betterFor(m, side);
  const { season, last3 } = entry;
  // The arrow has a slot of its own, empty when there is none, so every figure in a column ends at one edge (desktop).
  let move = `<i class="tw-move tw-move-none"></i>`;
  if (arrow && better && season.rank != null && last3.rank != null && season.rank !== last3.rank)
    move =
      last3.rank < season.rank
        ? `<i class="tw-move tw-good" title="Better lately">▲</i>`
        : `<i class="tw-move tw-bad" title="Worse lately">▼</i>`;
  return `<div class="tw-gap"></div><div class="tw-s"><b>${figure(season.value, m.kind)}</b>${badge(season.rank, better)}</div><div class="tw-s tw-s-last"><b>${figure(last3.value, m.kind)}</b>${move}${badge(last3.rank, better)}</div>`;
}

/** The counts behind one game's figure, then what the opponent usually does. */
export function cellTitle(key, side, cell, fig) {
  const m = MEASURE[key];
  const info = statInfo(key, side);
  const usual = `${cell.opp} usually ${figure(fig.usual.value, m.kind)}`;
  const { game } = fig;
  const when = `wk ${cell.week} ${place(cell)}`;
  if (!game) return escapeHtml(`Next: ${when}. ${usual}`);
  if (game.value == null) {
    const why = m.bottom(cell.row) === 0 ? `No ${info.of}` : "No data";
    return escapeHtml(`${why}, ${when}; ${usual}`);
  }
  if (m.kind === "points") return escapeHtml(`${figure(game.value, m.kind)} ${info.count}, ${when}; ${usual}`);
  const count = m.kind === "epa" ? game.top.toFixed(1) : String(game.top);
  return escapeHtml(
    `${count} ${info.count} on ${game.bottom} ${info.of} (${figure(game.value, m.kind)}), ${when}; ${usual}`,
  );
}
