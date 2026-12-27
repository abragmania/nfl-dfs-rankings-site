// The Matchups tab's rules, pure (PROJECT.md Part 4 "Matchup grid"): the role grade, the colour cut points and every
// cell's figure, colour and hover. It reads the board's rows and the server's grid figures (server/matchups/grid.js)
// and changes neither. A figure that is not held is a grey "unknown" cell, never a stand-in. Visual only.
import { rowIsOut } from "./out.js?v=b68777f98e";
import { lastName } from "./format.js?v=b68777f98e";

export const POSITIONS = Object.freeze(["QB", "RB", "WR", "TE"]);

const fin = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);

// ---------- cut points ----------

/** The third and two-thirds points of the values held (linear between neighbours), or null with fewer than three. */
export function cutPoints(values) {
  const v = values.filter((x) => fin(x) !== null).sort((a, b) => a - b);
  if (v.length < 3) return null;
  const at = (p) => {
    const i = p * (v.length - 1),
      lo = Math.floor(i);
    return v[lo] + (v[Math.min(lo + 1, v.length - 1)] - v[lo]) * (i - lo);
  };
  return { lo: at(1 / 3), hi: at(2 / 3) };
}

/** "good" | "mid" | "bad" | "unknown". `dir` 1: higher is better; -1: lower is better. */
export function toneOf(value, cuts, dir) {
  if (fin(value) === null || !cuts) return "unknown";
  if (value > cuts.hi) return dir > 0 ? "good" : "bad";
  if (value < cuts.lo) return dir > 0 ? "bad" : "good";
  return "mid";
}

/** Where `value` stands among `sorted` (ascending), 0 to 1, ties sharing the middle. */
function standing(sorted, value) {
  let below = 0,
    same = 0;
  for (const x of sorted) {
    if (x < value) below++;
    else if (x === value) same++;
  }
  return (below + same / 2) / sorted.length;
}

// ---------- role ----------

const share = (v) => `${(v * 100).toFixed(1)}%`;
const n1 = (v) => v.toFixed(1);
const n2 = (v) => v.toFixed(2);
const signed = (v, d = 2) => `${v >= 0 ? "+" : ""}${v.toFixed(d)}`;

const ROLE_LABEL = Object.freeze({
  routeShare: ["Routes run", share],
  snapShare: ["Snaps", share],
  targetShare: ["Target share", share],
  airYardsShare: ["Air-yards share", share],
  carryShare: ["Carry share", share],
  carriesPerGame: ["Carries a game", n1],
  dropbacksPerGame: ["Dropbacks a game", n1],
  rzPerGame: ["Red-zone looks a game", n2],
  in10PerGame: ["Inside-10 looks a game", n2],
  tprr: ["Targets per route", share],
  yprr: ["Yards per route", n2],
  yardsPerTouch: ["Yards per touch", n2],
  qbEpa: ["EPA per dropback", signed],
  dkPerGame: ["DK points a game", n1],
});

/** What makes each position's role, and how much each part counts. */
export const ROLE_WEIGHTS = Object.freeze({
  QB: { dkPerGame: 0.45, carriesPerGame: 0.2, dropbacksPerGame: 0.15, qbEpa: 0.2 },
  RB: {
    snapShare: 0.2,
    carryShare: 0.2,
    targetShare: 0.15,
    rzPerGame: 0.1,
    in10PerGame: 0.1,
    yardsPerTouch: 0.05,
    dkPerGame: 0.2,
  },
  WR: {
    routeShare: 0.2,
    snapShare: 0.05,
    targetShare: 0.2,
    airYardsShare: 0.1,
    rzPerGame: 0.05,
    in10PerGame: 0.05,
    tprr: 0.1,
    yprr: 0.1,
    dkPerGame: 0.15,
  },
  TE: {
    routeShare: 0.2,
    snapShare: 0.05,
    targetShare: 0.2,
    airYardsShare: 0.05,
    rzPerGame: 0.1,
    in10PerGame: 0.05,
    tprr: 0.1,
    yprr: 0.1,
    dkPerGame: 0.15,
  },
});

/** At least this much of a position's role weight must be held for a grade. */
export const ROLE_MIN_WEIGHT = 0.5;

/**
 * The role grade, 0 to 100: the weighted mean of where each held part stands among `pool` (the position's players'
 * figures). null with less than half the weight held. { score, parts: [{ key, value }] }.
 */
export function roleGrade(figures, pos, pool) {
  const weights = ROLE_WEIGHTS[pos];
  if (!figures || !weights) return null;
  let sum = 0,
    held = 0,
    total = 0;
  const parts = [];
  for (const [key, w] of Object.entries(weights)) {
    total += w;
    const v = fin(figures[key]);
    if (v === null) continue;
    const sorted = pool.map((f) => fin(f?.[key])).filter((x) => x !== null);
    if (!sorted.length) continue;
    sum += w * standing(sorted, v);
    held += w;
    parts.push({ key, value: v });
  }
  if (held < total * ROLE_MIN_WEIGHT - 1e-9) return null;
  return { score: Math.round((sum / held) * 100), parts };
}

// ---------- columns ----------

const COL = Object.freeze({
  role: { label: "Role", dir: 1 },
  qb: { label: "QB", dir: 1, src: "ndc", word: "His QB's EPA per dropback", fmt: (v) => signed(v) },
  total: { label: "Total", dir: 1, src: "board", word: "Team total (implied points)", fmt: n1 },
  script: { label: "Script", dir: -1, src: "board", word: "His team's spread", fmt: (v) => signed(v, 1) },
  pace: { label: "Pace", dir: -1, src: "stats", word: "Seconds per neutral play", fmt: n1 },
  proe: {
    label: "Pass rate",
    dir: 1,
    src: "stats",
    word: "Pass rate over expected",
    fmt: (v) => `${signed(v, 1)} pts`,
  },
  passD: {
    label: "Pass D",
    dir: 1,
    src: "stats",
    word: "Opponent allows EPA per dropback (raw)",
    fmt: (v) => signed(v),
  },
  vsPos: { label: "vs", dir: 1, src: "stats", word: "Opponent allows DK points a game", fmt: n1 },
  cover: { label: "Coverage", dir: 0, src: "sharp", word: "Opponent coverage", fmt: share },
  zone: { label: "Zone", dir: 0, src: "sharp", word: "Opponent zone rate", fmt: share },
  cbOut: { label: "Key CB", dir: 1, src: "espn", word: "Opponent's key corners" },
  stopOut: { label: "Stopper", dir: 1, src: "espn", word: "Opponent's key run stoppers" },
  runBlock: { label: "Run block", dir: 1, src: "madden", word: "His line's Madden run block", fmt: n1 },
  runD: { label: "Run D", dir: 1, src: "stats", word: "Opponent allows EPA per rush (raw)", fmt: (v) => signed(v) },
  recv: { label: "Catching", dir: 1, src: "stats", word: "Target share", fmt: share },
  redZone: { label: "Red zone", dir: 1, src: "stats", word: "Red-zone looks a game", fmt: n2 },
  protect: { label: "Protection", dir: -1, src: "ndc", word: "Pressure rate expected", fmt: share },
  rush: { label: "Rushing", dir: 1, src: "stats", word: "Carries a game", fmt: n1 },
  weapons: { label: "Weapons", dir: 1, src: "board", word: "His top three pass catchers" },
  weather: { label: "Weather", dir: 1, src: "weather", word: "Venue and weather" },
  trend: { label: "Trend", dir: 1, src: "stats", word: "Last 3 games against season" },
  salary: { label: "Salary", dir: 0, dfs: true },
  value: { label: "Value", dir: 1, dfs: true, src: "board", word: "Points per $1,000", fmt: n2 },
  own: { label: "Own", dir: 0, dfs: true },
});

export const POSITION_COLUMNS = Object.freeze({
  QB: [
    "role",
    "total",
    "pace",
    "proe",
    "passD",
    "protect",
    "rush",
    "weapons",
    "weather",
    "trend",
    "salary",
    "value",
    "own",
  ],
  RB: ["role", "script", "total", "runBlock", "runD", "stopOut", "recv", "pace", "trend", "salary", "value", "own"],
  WR: [
    "role",
    "qb",
    "total",
    "pace",
    "proe",
    "passD",
    "vsPos",
    "cover",
    "cbOut",
    "weather",
    "trend",
    "salary",
    "value",
    "own",
  ],
  TE: ["role", "qb", "vsPos", "zone", "redZone", "pace", "total", "trend", "salary", "value", "own"],
});

export const columnsFor = (pos) =>
  POSITION_COLUMNS[pos].map((key) => ({ key, ...COL[key], label: key === "vsPos" ? `vs ${pos}` : COL[key].label }));

const MONTH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const day = (iso) => {
  const m = /^\d{4}-(\d{2})-(\d{2})/.exec(String(iso ?? ""));
  return m ? `${MONTH[Number(m[1]) - 1]} ${Number(m[2])}` : "date unknown";
};

/** "Source, date" for a figure. */
export function sourceLine(src, data, board, row) {
  const through = data?.throughWeek ? ` weeks 1-${data.throughWeek}` : "";
  const a = data?.asOf ?? {};
  if (src === "stats") return `nflverse${through}, ${day(a.stats)}`;
  if (src === "ndc") return `NFLDepthCharts${through}, ${day(a.ndc)}`;
  if (src === "madden") return `Madden ratings (NFLDepthCharts), ${day(a.madden)}`;
  if (src === "sharp") return `Sharp Football, page of ${day(a.sharp)}, season not labelled`;
  if (src === "espn") return `ESPN injuries ${day(a.espn)}, Madden ratings ${day(a.madden)}`;
  if (src === "weather") return `National Weather Service, ${day(row?.weather?.asOf)}`;
  return `This week's board, ${day(board?.generatedAt)}`;
}

/** The team's quarterback: its highest-projected QB on the board who is not out. */
export function teamQb(rows, team) {
  let best = null;
  for (const r of rows) {
    if (r.pos !== "QB" || r.team !== team || rowIsOut(r)) continue;
    if (!best || (r.proj ?? -1) > (best.proj ?? -1)) best = r;
  }
  return best;
}

/** His team's three dearest WR and TE, out men included. */
function weaponsCell(rows, team) {
  const top = rows
    .filter((r) => r.team === team && (r.pos === "WR" || r.pos === "TE"))
    .sort((a, b) => (b.salary ?? 0) - (a.salary ?? 0))
    .slice(0, 3);
  if (!top.length) return { tone: "unknown", lines: ["No pass catchers on the board."] };
  const out = top.filter((r) => rowIsOut(r));
  const q = top.filter((r) => !rowIsOut(r) && /^(q|questionable|d|doubtful)$/i.test(String(r.status ?? "")));
  const tone = out.length ? "bad" : q.length ? "mid" : "good";
  const lines = top.map((r) => `${r.name}: ${rowIsOut(r) ? "out" : r.status || "in"}`);
  lines.push("Green all in, amber one questionable, red one out.");
  const full = out.length ? `${out.length} out` : q.length ? `${q.length} Q` : "All in";
  return { tone, lines, full, rank: out.length ? -1 : q.length ? 0 : 1 };
}

function weatherCell(w) {
  if (!w) return { tone: "unknown", lines: ["No weather."] };
  if (w.indoor) return { tone: "good", rank: 1, full: "Indoors", lines: ["Indoors."] };
  const wind = fin(w.windMph),
    rain = fin(w.precipPct);
  if (wind === null || rain === null) return { tone: "unknown", lines: ["Outdoors, forecast not held."] };
  const bad = wind >= 15 || rain >= 60;
  return {
    tone: bad ? "bad" : "mid",
    rank: bad ? -1 : 0,
    full: `${wind} mph, ${rain}% rain`,
    lines: [`Outdoors:${w.tempF ?? "?"}F, wind ${wind} mph, rain ${rain}%.`, "Red at 15 mph wind or 60% rain."],
  };
}

function defenderCell(names, what) {
  if (names == null) return { tone: "unknown", lines: ["Not known."] };
  return names.length
    ? { tone: "good", rank: 1, full: `${names.length} out`, lines: [`Out: ${names.join(", ")}.`] }
    : { tone: "mid", rank: 0, full: "None out", lines: [`No key ${what} out.`] };
}

const TREND_KEY = Object.freeze({ QB: "trendQbEpa", RB: "trendCarries", WR: "trendTargets", TE: "trendTargets" });
const TREND_WORD = Object.freeze({
  trendQbEpa: ["EPA per dropback", (v) => signed(v)],
  trendCarries: ["Carry share", share],
  trendTargets: ["Target share", share],
});

/** The plain number behind a numeric column for one row, or null. */
function numberFor(key, row, ctx) {
  const { data, rows, pos } = ctx;
  const f = data?.players?.[row.id];
  const t = data?.teams?.[row.team];
  const o = data?.teams?.[row.opp];
  switch (key) {
    case "qb": {
      const q = teamQb(rows, row.team);
      return fin(q && data?.players?.[q.id]?.qbEpa);
    }
    case "total":
      return fin(row.impliedTotal);
    case "script":
      return fin(row.spread);
    case "pace":
      return fin(t?.pace);
    case "proe":
      return fin(t?.proe);
    case "passD":
      return fin(o?.passEpaAllowed);
    case "vsPos":
      return fin(o?.allowed?.[pos]);
    case "cover":
      return fin(o?.manRate);
    case "zone":
      return fin(o?.zoneRate);
    case "runBlock":
      return fin(t?.runBlock);
    case "runD":
      return fin(o?.rushEpaAllowed);
    case "recv":
      return fin(f?.targetShare);
    case "redZone":
      return fin(f?.rzPerGame);
    case "protect": {
      const a = fin(t?.pressureAllowed),
        b = fin(o?.pressureMade);
      return a === null || b === null ? null : (a + b) / 2;
    }
    case "rush":
      return fin(f?.carriesPerGame);
    case "trend": {
      const p = f?.[TREND_KEY[pos]];
      return p ? p.last3 - p.season : null;
    }
    case "value":
      return fin(row.value);
    case "salary":
      return fin(row.salary);
    case "own":
      return fin(row.own);
    default:
      return null;
  }
}

/** The extra hover lines of a numeric column. */
function detailLines(key, row, ctx) {
  const { data, rows, pos } = ctx;
  const f = data?.players?.[row.id];
  const t = data?.teams?.[row.team];
  const o = data?.teams?.[row.opp];
  if (key === "qb") return [teamQb(rows, row.team)?.name].filter(Boolean);
  if (key === "passD" && fin(o?.adjDefEpa) !== null)
    return [`Opponent-adjusted, all plays: ${signed(o.adjDefEpa, 3)} (NFLDepthCharts)`];
  if (key === "cover" && fin(o?.zoneRate) !== null) return [`Man ${share(o.manRate)}, zone ${share(o.zoneRate)}`];
  if (key === "runD" && fin(o?.ypcAllowed) !== null) return [`Yards per carry allowed: ${n2(o.ypcAllowed)}`];
  if (key === "protect" && fin(t?.pressureAllowed) !== null && fin(o?.pressureMade) !== null)
    return [`His line allows ${share(t.pressureAllowed)}, opponent gets ${share(o.pressureMade)}`];
  if (key === "trend") {
    const p = f?.[TREND_KEY[pos]];
    if (!p) return [];
    const [word, fmt] = TREND_WORD[TREND_KEY[pos]];
    return [`${word}: last 3 ${fmt(p.last3)}, season ${fmt(p.season)}`];
  }
  return [];
}

const shownChange = (pos, v) => (pos === "QB" ? signed(v) : `${signed(v * 100, 1)} pts`);

/**
 * One position's grid. `rows`: the slate's board rows (all positions); `pool`: this position's rows that set the
 * cuts and the role grades (the ones above the projection floor). Returns { columns, cuts, cellsFor(row) }; a cell is
 * { tone, text, hover, rank } where rank is the figure turned so that higher is better (null: not judged).
 */
export function gridFor(pos, { rows, pool, data, board }) {
  const ctx = { data, rows, pos };
  const columns = columnsFor(pos);
  const figures = pool.map((r) => data?.players?.[r.id]).filter(Boolean);
  const roles = new Map();
  const gradeOf = (row) => {
    if (!roles.has(row.id)) roles.set(row.id, roleGrade(data?.players?.[row.id], pos, figures));
    return roles.get(row.id);
  };
  const cuts = {};
  for (const c of columns) {
    if (c.dir === 0) continue;
    const values = pool.map((r) => (c.key === "role" ? fin(gradeOf(r)?.score) : numberFor(c.key, r, ctx)));
    cuts[c.key] = cutPoints(values);
  }

  const cutLine = (c) => {
    const k = cuts[c.key];
    if (!k) return null;
    const fmt =
      c.key === "role" ? (v) => String(Math.round(v)) : c.key === "trend" ? (v) => shownChange(pos, v) : c.fmt;
    const [good, bad] = c.dir > 0 ? ["above", "below"] : ["below", "above"];
    const [g, b] = c.dir > 0 ? [k.hi, k.lo] : [k.lo, k.hi];
    return `Green ${good} ${fmt(g)}, red ${bad} ${fmt(b)} (thirds of this slate's ${pos}s)`;
  };

  function cell(c, row) {
    if (c.key === "role") {
      const g = gradeOf(row);
      if (!g) return { tone: "unknown", text: "", hover: "Role: not enough data.", rank: null };
      const lines = [`Role ${g.score} of 100 among this slate's ${pos}s`];
      for (const p of g.parts) lines.push(`${ROLE_LABEL[p.key][0]}: ${ROLE_LABEL[p.key][1](p.value)}`);
      lines.push(cutLine(c), sourceLine("stats", data, board, row), sourceLine("ndc", data, board, row));
      return {
        tone: toneOf(g.score, cuts.role, 1),
        text: String(g.score),
        hover: lines.filter(Boolean).join("\n"),
        rank: g.score,
      };
    }
    if (c.key === "salary")
      return {
        tone: "plain",
        text: fin(row.salary) === null ? "" : `$${row.salary.toLocaleString("en-US")}`,
        hover: "",
        rank: null,
      };
    if (c.key === "own") {
      const own = fin(row.own);
      return {
        tone: own === null ? "unknown" : "plain",
        text: own === null ? "" : `${own.toFixed(1)}%`,
        hover: own === null ? "Own: no data." : `Projected ownership\n${sourceLine("board", data, board, row)}`,
        rank: null,
      };
    }
    if (c.key === "weapons" || c.key === "weather" || c.key === "cbOut" || c.key === "stopOut") {
      const r =
        c.key === "weapons"
          ? weaponsCell(rows, row.team)
          : c.key === "weather"
            ? weatherCell(row.weather)
            : defenderCell(
                data?.teams?.[row.opp]?.[c.key === "cbOut" ? "cbOut" : "runStopperOut"],
                c.key === "cbOut" ? "corner" : "run stopper",
              );
      return {
        tone: r.tone,
        text: "",
        full: r.full,
        hover: [c.word, ...r.lines, sourceLine(c.src, data, board, row)].join("\n"),
        rank: r.rank ?? null,
      };
    }
    const v = numberFor(c.key, row, ctx);
    if (v === null) return { tone: "unknown", text: "", hover: `${c.word}: no data.`, rank: null };
    const value = c.key === "trend" ? shownChange(pos, v) : c.fmt(v);
    const lines = [
      `${c.word}: ${value}`,
      ...detailLines(c.key, row, ctx),
      c.dir ? cutLine(c) : null,
      sourceLine(c.src, data, board, row),
    ];
    const tone = c.dir === 0 ? "plain" : toneOf(v, cuts[c.key], c.dir);
    const text =
      c.key === "value"
        ? value
        : c.key === "cover"
          ? `${Math.round(v * 100)}% man`
          : c.key === "zone"
            ? `${Math.round(v * 100)}%`
            : "";
    const full = text || value;
    return { tone, text, full, num: v, hover: lines.filter(Boolean).join("\n"), rank: c.dir === 0 ? null : v * c.dir };
  }

  return {
    columns,
    cuts,
    cellsFor: (row) => Object.fromEntries(columns.map((c) => [c.key, cell(c, row)])),
  };
}

/** Which side of a compared row is better: "a", "b" or null (equal, or either not judged). */
export function betterSide(a, b) {
  if (fin(a?.rank) === null || fin(b?.rank) === null || a.rank === b.rank) return null;
  return a.rank > b.rank ? "a" : "b";
}

/** A sort key for a column: the judged figure, else the figure itself for salary and own. */
export function sortValue(key, cell, row) {
  if (key === "player") return lastName(row.name).toLowerCase();
  if (key === "salary") return fin(row.salary);
  if (key === "own") return fin(row.own);
  if (key === "cover" || key === "zone") return fin(cell?.num);
  return cell?.rank ?? null;
}
