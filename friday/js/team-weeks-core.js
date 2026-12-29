// The figures behind the "Team by week" screen (team-weeks-tab.js), pure over the rows of data/team-weeks/<season>.json
// (server/matchups/team-weeks.js). A side is "def" (the team's rows as `def`) or "off" (its rows as `off`).
// Every rate is the summed top over the summed bottom, never an average of weekly rates.

const passSide = (key) => (r) => r.pass[key];
const runSide = (key) => (r) => r.run[key];
const dkPoints = (pos) => ({ top: (r) => r.dk?.[pos] ?? null, bottom: (r) => (r.dk ? 1 : null) });

const contact = (key) => ({ top: (r) => r.contact?.[key] ?? null, bottom: (r) => r.contact?.carries ?? null });
const thrown = (key) => ({ top: (r) => r.throws?.[key] ?? null, bottom: (r) => r.throws?.attempts ?? null });
// The defense's coverage, one position group's.
const cover = (group, key, bottom) => ({
  top: (r) => r.coverage?.[group]?.[key] ?? null,
  bottom: (r) => (r.coverage?.[group] ? bottom(r.coverage[group]) : null),
});
const coverMeasures = (group) => [
  { key: `${group}Yards`, better: "low", kind: "yards", ...cover(group, "yards", (g) => g.targets) },
  { key: `${group}Catch`, better: "low", kind: "pct", ...cover(group, "completions", (g) => g.targets) },
  { key: `${group}Missed`, better: "low", kind: "pct", ...cover(group, "missed", (g) => g.tackles + g.missed) },
];

/** `better`: which way is good for a DEFENSE ("low" | "high"; null is a style, never good or bad). An offense's is the reverse. */
export const MEASURES = Object.freeze(
  [
    { key: "runEpa", better: "low", kind: "epa", top: runSide("epa"), bottom: runSide("n") },
    { key: "runSuccess", better: "low", kind: "pct", top: runSide("success"), bottom: runSide("n") },
    { key: "runYards", better: "low", kind: "yards", top: runSide("yards"), bottom: runSide("n") },
    { key: "stuffed", better: "high", kind: "pct", top: runSide("stuffed"), bottom: runSide("n") },
    { key: "runExplosive", better: "low", kind: "pct", top: runSide("explosive"), bottom: runSide("n") },
    { key: "passEpa", better: "low", kind: "epa", top: passSide("epa"), bottom: passSide("n") },
    { key: "passSuccess", better: "low", kind: "pct", top: passSide("success"), bottom: passSide("n") },
    { key: "passYards", better: "low", kind: "yards", top: passSide("yards"), bottom: passSide("n") },
    { key: "passExplosive", better: "low", kind: "pct", top: passSide("explosive"), bottom: passSide("n") },
    { key: "ints", better: "high", kind: "pct1", top: passSide("ints"), bottom: passSide("n") },
    {
      key: "pressure",
      better: "high",
      kind: "pct",
      top: (r) => r.pressure?.pressured ?? null,
      bottom: (r) => r.pressure?.dropbacks ?? null,
    },
    { key: "sack", better: "high", kind: "pct", top: passSide("sacks"), bottom: passSide("n") },
    { key: "hit", better: "high", kind: "pct", top: passSide("hits"), bottom: passSide("n") },
    {
      key: "blitz",
      better: null,
      kind: "pct",
      top: (r) => r.pressure?.blitzed ?? null,
      bottom: (r) => r.pressure?.dropbacks ?? null,
    },
    {
      key: "allEpa",
      better: "low",
      kind: "epa",
      top: (r) => r.run.epa + r.pass.epa,
      bottom: (r) => r.run.n + r.pass.n,
    },
    { key: "before", better: "low", kind: "yards", ...contact("before") },
    { key: "after", better: "low", kind: "yards", ...contact("after") },
    { key: "broken", better: "low", kind: "per", ...contact("broken") },
    { key: "bad", better: "high", kind: "pct", ...thrown("bad") },
    { key: "drops", better: "high", kind: "pct", ...thrown("drops") },
    {
      key: "yac",
      better: "low",
      kind: "yards",
      top: (r) => r.yac?.yards ?? null,
      bottom: (r) => r.yac?.catches ?? null,
    },
    ...coverMeasures("lb"),
    ...coverMeasures("db"),
    { key: "qb", better: "low", kind: "points", ...dkPoints("QB") },
    { key: "rb", better: "low", kind: "points", ...dkPoints("RB") },
    { key: "wr", better: "low", kind: "points", ...dkPoints("WR") },
    { key: "te", better: "low", kind: "points", ...dkPoints("TE") },
    {
      key: "dk",
      better: "low",
      kind: "points",
      top: (r) => (r.dk ? r.dk.QB + r.dk.RB + r.dk.WR + r.dk.TE : null),
      bottom: (r) => (r.dk ? 1 : null),
    },
  ].map((m) => Object.freeze(m)),
);
export const MEASURE = Object.freeze(Object.fromEntries(MEASURES.map((m) => [m.key, m])));

/** Which way is good for the unit shown. */
export function betterFor(measure, side) {
  if (!measure.better || side === "def") return measure.better;
  return measure.better === "low" ? "high" : "low";
}

const otherKey = (side) => (side === "def" ? "off" : "def");

// Per answer: each team's rows and the standings already worked out, so a redraw does not walk every game again.
const cache = new WeakMap();
function cached(data) {
  let c = cache.get(data);
  if (!c) {
    c = { def: new Map(), off: new Map(), standings: new Map(), scales: new Map() };
    for (const r of [...data.games].sort((a, b) => a.week - b.week))
      for (const key of ["def", "off"]) {
        if (!c[key].has(r[key])) c[key].set(r[key], []);
        c[key].get(r[key]).push(r);
      }
    cache.set(data, c);
  }
  return c;
}

/** The unit's games, oldest first. */
export function unitRows(data, team, side) {
  return cached(data)[side].get(team) ?? [];
}

export function teamsOf(data) {
  return [...new Set([...data.games.map((r) => r.off), ...Object.keys(data.next ?? {})])].sort();
}

/** {top, bottom, value} summed over the rows that have the figure; value is null when none does. */
export function total(rows, measure) {
  let top = 0;
  let bottom = 0;
  for (const r of rows) {
    const t = measure.top(r);
    const b = measure.bottom(r);
    if (t == null || b == null) continue;
    top += t;
    bottom += b;
  }
  return { top, bottom, value: bottom ? top / bottom : null };
}

/** What the opponent usually does: its games on the other side of the ball, `gameId` (this game) left out. */
export function opponentUsual(data, opp, side, measure, gameId = null) {
  const rows = cached(data)[otherKey(side)].get(opp) ?? [];
  return total(
    rows.filter((r) => r.gameId !== gameId),
    measure,
  );
}

/** 1 is best for the unit; a style (better null) counts the most as 1. Equal values share a rank; no figure, no rank. */
function rankOf(value, all, better) {
  if (value == null) return null;
  return 1 + all.filter((v) => v != null && (better === "low" ? v < value : v > value)).length;
}

/** Map of team -> {season, last3}, each {value, rank}, for one measure. Last three is the last three games played. */
export function standings(data, side, key) {
  const memo = cached(data).standings;
  const id = `${side}:${key}`;
  if (memo.has(id)) return memo.get(id);
  const measure = MEASURE[key];
  const better = betterFor(measure, side);
  const values = teamsOf(data).map((team) => {
    const rows = unitRows(data, team, side);
    return { team, season: total(rows, measure).value, last3: total(rows.slice(-3), measure).value };
  });
  const seasons = values.map((v) => v.season);
  const lasts = values.map((v) => v.last3);
  const table = new Map(
    values.map((v) => [
      v.team,
      {
        season: { value: v.season, rank: rankOf(v.season, seasons, better) },
        last3: { value: v.last3, rank: rankOf(v.last3, lasts, better) },
      },
    ]),
  );
  memo.set(id, table);
  return table;
}

export function leagueAverage(data, key) {
  return total(data.games, MEASURE[key]).value;
}

/**
 * The team's columns: weeks 1..throughWeek (kind "game", "bye", or "next" for a game of this week not yet played), then the
 * next opponent's column when it is a later week. `home` is the team's; pointsFor/pointsAgainst are the team's.
 */
export function weekCells(data, team, side) {
  const byWeek = new Map(unitRows(data, team, side).map((r) => [r.week, r]));
  const next = data.next?.[team] ?? null;
  const nextCell = next && { kind: "next", week: next.week, opp: next.opp, home: next.home };
  const cells = [];
  for (let week = 1; week <= data.throughWeek; week++) {
    const r = byWeek.get(week);
    if (r) {
      const def = side === "def";
      cells.push({
        kind: "game",
        week,
        row: r,
        gameId: r.gameId,
        opp: r[otherKey(side)],
        home: def ? !r.home : r.home,
        pointsFor: def ? r.pa : r.pf,
        pointsAgainst: def ? r.pf : r.pa,
      });
    } else cells.push(next?.week === week ? nextCell : { kind: "bye", week });
  }
  if (next && next.week > data.throughWeek) cells.push(nextCell);
  return cells;
}

/** One cell of one measure row: the game's counts (null for the next column) and the opponent's usual. */
export function cellFigure(data, side, cell, key) {
  const measure = MEASURE[key];
  if (cell.kind === "bye") return null;
  if (cell.kind === "next") return { game: null, usual: opponentUsual(data, cell.opp, side, measure) };
  return { game: total([cell.row], measure), usual: opponentUsual(data, cell.opp, side, measure, cell.gameId) };
}

/** This game against what the opponent usually does, signed so up is good for the unit; either one missing, none. */
export function versus(value, usual, better) {
  if (value == null || usual == null) return null;
  return better === "low" ? usual - value : value - usual;
}

const percentile = (values, p) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] : 0;
};

/** The size a measure is drawn to: the league average is the line, `span` (the p-th percentile of the games) a full bar. */
export function measureScale(data, key, p = 0.8) {
  const measure = MEASURE[key];
  const middle = leagueAverage(data, key) ?? 0;
  const gaps = data.games.map((r) => total([r], measure).value).filter((v) => v != null);
  const span = percentile(
    gaps.map((v) => Math.abs(v - middle)),
    p,
  );
  return { middle, span: span || 1 };
}

/** The same for the difference from the opponent's usual: zero is the line. */
export function versusScale(data, side, key, p = 0.8) {
  const memo = cached(data).scales;
  const id = `${side}:${key}:${p}`;
  if (memo.has(id)) return memo.get(id);
  const measure = MEASURE[key];
  const better = betterFor(measure, side);
  const gaps = data.games
    .map((r) => {
      const usual = opponentUsual(data, r[otherKey(side)], side, measure, r.gameId).value;
      return versus(total([r], measure).value, usual, better);
    })
    .filter((v) => v != null);
  const scale = { middle: 0, span: percentile(gaps.map(Math.abs), p) || 1 };
  memo.set(id, scale);
  return scale;
}

/** The EPA chart's size: zero is the line, the same scale for run and pass. */
export function epaScale(data) {
  const values = ["runEpa", "passEpa"].flatMap((key) =>
    data.games.map((r) => total([r], MEASURE[key]).value).filter((v) => v != null),
  );
  return { middle: 0, span: percentile(values.map(Math.abs), 0.95) || 1 };
}

/** -1..1 from the line, up always good for the unit (a lower-is-better figure is flipped); a style is up for more. */
export function barPosition(value, scale, better) {
  if (value == null) return null;
  const up = (value - scale.middle) / scale.span;
  const signed = better === "low" ? -up : up;
  return Math.max(-1, Math.min(1, signed));
}

/**
 * The next game's quarterback of `team`: the board's top projected one who is not out, and only when the loaded slate is
 * that week of that season; else null.
 */
export function boardQuarterback(board, team, season, week, isOut) {
  if (board?.slate?.season !== season || board.slate.week !== week) return null;
  const projected = (r) => r.override?.proj ?? r.proj ?? 0;
  const [best] = (board.rows ?? [])
    .filter((r) => r.team === team && r.pos === "QB" && projected(r) > 0 && !isOut(r))
    .sort((a, b) => projected(b) - projected(a));
  if (!best) return null;
  const words = String(best.name)
    .replace(/\s+(Jr\.?|Sr\.?|II|III|IV|V)$/, "")
    .split(" ");
  return { name: best.name, last: words.slice(1).join(" ") || words[0] };
}

/** This week's pairs: a unit of this side against the opposite unit of the next opponent, both under the same figure. */
const PAIRS = {
  def: [
    { unit: "Run defense", their: "Run game", key: "runEpa" },
    { unit: "Defensive line", their: "Offensive line", key: "pressure" },
    { unit: "Pass defense", their: "Pass offense", key: "passEpa" },
  ],
  off: [
    { unit: "Run game", their: "Run defense", key: "runEpa" },
    { unit: "Offensive line", their: "Defensive line", key: "pressure" },
    { unit: "Pass offense", their: "Pass defense", key: "passEpa" },
  ],
};

/** A rank gap this big is an edge worth lighting. */
export const EDGE_GAP = 10;

/** {next, pairs} for the team's next game, or null without one. `edge` is the rank gap, positive in this team's favor. */
export function matchups(data, team, side) {
  const next = data.next?.[team];
  if (!next) return null;
  const across = otherKey(side);
  const none = { value: null, rank: null };
  const pairs = PAIRS[side].map((p) => {
    const mine = standings(data, side, p.key).get(team)?.season ?? none;
    const theirs = standings(data, across, p.key).get(next.opp)?.season ?? none;
    const edge = mine.rank == null || theirs.rank == null ? null : theirs.rank - mine.rank;
    return { ...p, mine, theirs, edge, lit: edge != null && Math.abs(edge) >= EDGE_GAP };
  });
  return { next, pairs };
}
