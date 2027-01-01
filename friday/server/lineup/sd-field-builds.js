// How the field builds around its captain: the third factor of the Showdown duplicates estimate (./sd-field-model.js,
// curves schema version 4). The first two factors read a lineup's salary left and projection gap; this one reads who is in
// it: the captain's position, the count of each position, who is stacked with whom, and the team split.
// BUILD_TERMS below is the only place a term is defined. Adding or dropping one is one entry there and a re-fit
// (tools/sd_build_fit.mjs); the sizes live only in the curves file, whose own list says which terms are in use, so a term
// the file does not list plays no part.
// A lineup's build is its captain's position and team and its five FLEX men's positions and teams, in any order. Boards
// hold millions of lineups but only thousands of builds, so each lineup is only filed under its build (its "class") and
// the terms are read once per class. A term therefore sees exactly what the class holds, plus the game when one is given.
// Pure: no files, and nothing imported from ./sd-field-model.js, which imports this file.
import { fieldRefusal } from "./sd-field-dp.js?v=25668d8741";
import { forEachLegalLineup, MAX_ENUM_LINEUPS } from "./sd-field-enum.js?v=25668d8741";

const isNum = (v) => typeof v === "number" && Number.isFinite(v);

/** The positions a build counts: DraftKings' own Showdown list. */
export const BUILD_POSITIONS = ["QB", "RB", "WR", "TE", "K", "DST"];
const SAME_AS = { FB: "RB", HB: "RB" }; // DraftKings lists every back as RB; other files say FB or HB

/** A man's position as the builds count it, or null when it is none of them (carried and marked, never guessed). */
export function buildPosition(pos) {
  const p = String(pos ?? "")
    .trim()
    .toUpperCase();
  const known = SAME_AS[p] ?? p;
  return BUILD_POSITIONS.includes(known) ? known : null;
}

/**
 * One value of the game a term needs ("total", "spread" or "favorite"), or a plain refusal when it was not given: a
 * missing line must never read as a total or a spread of 0.
 */
export function gameValue(ctx, name) {
  const v = ctx.game?.[name];
  if (v === null || v === undefined)
    throw fieldRefusal(
      `gameValue: this estimate uses the game's ${name}, and none was given for this board, so copies can't be estimated.`,
    );
  return v;
}

const captainIs = (pos) => (ctx) => (ctx.captain.pos === pos ? 1 : 0);
/** A 5-1 team split (five men from one team, the captain's or the other) with the captain at one of `positions`. */
const split51With =
  (...positions) =>
  (ctx) =>
    (ctx.captainTeamMen === 5 || ctx.captainTeamMen === 1) && positions.includes(ctx.captain.pos) ? 1 : 0;
/** Whether the captain has a man of his own team at one of `positions` in FLEX. */
const ownMate = (ctx, ...positions) =>
  ctx.captain.team !== null && ctx.flex.some((m) => m.team === ctx.captain.team && positions.includes(m.pos));
/** How many of the captain's own receivers and tight ends are in FLEX. */
const ownCatchers = (ctx) =>
  ctx.captain.team === null
    ? 0
    : ctx.flex.filter((m) => m.team === ctx.captain.team && ["WR", "TE"].includes(m.pos)).length;
/** How many of `men` at one of `positions` face a defense that is in the same lineup (his points cost it points). */
const facingDefense = (ctx, men, ...positions) => {
  const defenses = [ctx.captain, ...ctx.flex].filter((m) => m.pos === "DST" && m.team !== null);
  return men.filter((m) => positions.includes(m.pos) && m.team !== null && defenses.some((d) => d.team !== m.team))
    .length;
};
/** Whether a FLEX quarterback has none of his own receivers or tight ends anywhere in the lineup. */
const flexQbAlone = (ctx) => {
  const men = [ctx.captain, ...ctx.flex];
  return ctx.flex.some(
    (q) => q.pos === "QB" && q.team !== null && !men.some((m) => m.team === q.team && ["WR", "TE"].includes(m.pos)),
  );
};

/**
 * The terms: { key (the curves file's name for it), label (as Adam reads it), read(ctx) -> how many times the lineup has it,
 * 0 when not }. ctx: { captain { pos, team }, flex (five { pos, team }), count(pos) (over all six), captainTeamMen (men
 * from the captain's team, himself included), game (the object given, or null; read it only through gameValue) }. A
 * position is null for a man whose position is not known. A wide receiver captain and each wide receiver are the yardstick
 * the others are measured against, so they carry no term.
 */
export const BUILD_TERMS = [
  { key: "cptQB", label: "Quarterback captain", read: captainIs("QB") },
  { key: "cptRB", label: "Running back captain", read: captainIs("RB") },
  { key: "cptTE", label: "Tight end captain", read: captainIs("TE") },
  { key: "cptK", label: "Kicker captain", read: captainIs("K") },
  { key: "cptDST", label: "Defense captain", read: captainIs("DST") },
  { key: "noQB", label: "No quarterback", read: (ctx) => (ctx.count("QB") === 0 ? 1 : 0) },
  { key: "twoQB", label: "Two or more quarterbacks", read: (ctx) => (ctx.count("QB") >= 2 ? 1 : 0) },
  { key: "eachRB", label: "Each running back", read: (ctx) => ctx.count("RB") },
  { key: "eachTE", label: "Each tight end", read: (ctx) => ctx.count("TE") },
  { key: "eachK", label: "Each kicker", read: (ctx) => ctx.count("K") },
  { key: "eachDST", label: "Each defense", read: (ctx) => ctx.count("DST") },
  {
    key: "twoKDST",
    label: "Two or more kickers and defenses together",
    read: (ctx) => (ctx.count("K") + ctx.count("DST") >= 2 ? 1 : 0),
  },
  {
    key: "catcherWithQB",
    label: "Receiver or tight end captain with his own quarterback",
    read: (ctx) => (["WR", "TE"].includes(ctx.captain.pos) && ownMate(ctx, "QB") ? 1 : 0),
  },
  {
    key: "qbNoCatcher",
    label: "Quarterback captain with none of his own receivers or tight ends",
    read: (ctx) => (ctx.captain.pos === "QB" && !ownMate(ctx, "WR", "TE") ? 1 : 0),
  },
  {
    key: "rbWithDST",
    label: "Running back captain with his own defense",
    read: (ctx) => (ctx.captain.pos === "RB" && ownMate(ctx, "DST") ? 1 : 0),
  },
  {
    key: "rbWithK",
    label: "Running back captain with his own kicker",
    read: (ctx) => (ctx.captain.pos === "RB" && ownMate(ctx, "K") ? 1 : 0),
  },
  {
    key: "split51",
    label: "Five men from one team",
    read: (ctx) => (ctx.captainTeamMen === 5 || ctx.captainTeamMen === 1 ? 1 : 0),
  },
  // The seven below were picked on 24 nights by nested held-out testing (data/showdown-field/fit-log.md, 2026-12-28).
  {
    key: "qbVsDST",
    label: "A quarterback with the defense he faces",
    read: (ctx) => (facingDefense(ctx, [ctx.captain, ...ctx.flex], "QB") > 0 ? 1 : 0),
  },
  {
    key: "cptVsDST",
    label: "Captain with the defense he faces",
    read: (ctx) => facingDefense(ctx, [ctx.captain], "QB", "RB", "WR", "TE"), // a kicker captain has kVsDST
  },
  {
    key: "flexVsDST",
    label: "Each FLEX running back, receiver or tight end with the defense he faces",
    read: (ctx) => facingDefense(ctx, ctx.flex, "RB", "WR", "TE"),
  },
  {
    key: "kVsDST",
    label: "A kicker with the defense he faces",
    read: (ctx) => (facingDefense(ctx, [ctx.captain, ...ctx.flex], "K") > 0 ? 1 : 0),
  },
  {
    key: "qbTwoCatchers",
    label: "Quarterback captain with two or more of his own receivers or tight ends",
    read: (ctx) => (ctx.captain.pos === "QB" && ownCatchers(ctx) >= 2 ? 1 : 0),
  },
  {
    key: "flexQbAlone",
    label: "Quarterback in FLEX with none of his own receivers or tight ends",
    read: (ctx) => (flexQbAlone(ctx) ? 1 : 0),
  },
  {
    key: "split33",
    label: "Three men from each team",
    read: (ctx) => (ctx.captainTeamMen === 3 ? 1 : 0),
  },
  // Picked on 25 nights by the held-out candidates run (data/showdown-field/fit-log.md, 2026-12-29).
  {
    key: "dstWithRB",
    label: "Defense captain with his own running back",
    read: (ctx) => (ctx.captain.pos === "DST" && ownMate(ctx, "RB") ? 1 : 0),
  },
];

/**
 * The 5-1 split by the captain's position (Adam 2:59 PM 12-22): five terms that together are split51, fitted in its place,
 * never beside it (buildsError refuses a file with both). Kicker and defense captains share one. Not in BUILD_TERMS, so
 * the build-fit tool's default fit is unchanged; METER_TERMS, the table the meter reads a curves file by, holds them, so a
 * file that sizes them is read with them and one that sizes split51 reads as it always has.
 */
export const SPLIT51_BY_CAPTAIN = [
  { key: "split51WR", label: "Five men from one team, receiver captain", read: split51With("WR") },
  { key: "split51TE", label: "Five men from one team, tight end captain", read: split51With("TE") },
  { key: "split51RB", label: "Five men from one team, running back captain", read: split51With("RB") },
  { key: "split51QB", label: "Five men from one team, quarterback captain", read: split51With("QB") },
  { key: "split51KDST", label: "Five men from one team, kicker or defense captain", read: split51With("K", "DST") },
];

/** The team with five of the six men, or null when the split is not 5-1. */
const fiveSide = (ctx) => {
  if (ctx.captainTeamMen === 5) return ctx.captain.team;
  if (ctx.captainTeamMen !== 1) return null;
  return ctx.flex.find((m) => m.team !== ctx.captain.team)?.team ?? null;
};
/** A game term of a 5-1 lineup: `value(game, side)` when the split is 5-1 and the game's line is known; 0 off a 5-1 split.
 *  `game` (split51GameOf's answer): { favorite, spread (its size, 0 or more), total, centre: { spread, total } (the fit nights' means) } or { noLine:
 *  true } for a night whose line was not saved, where the term is 0: that night's 5-1 lineups take the captain term alone. */
const split51Game = (value) => (ctx) => {
  const side = fiveSide(ctx);
  if (side === null) return 0;
  if (ctx.game?.noLine === true) return 0;
  return value(
    {
      favorite: gameValue(ctx, "favorite"),
      spread: gameValue(ctx, "spread"),
      total: gameValue(ctx, "total"),
      centre: gameValue(ctx, "centre"),
    },
    side,
  );
};

/**
 * On test with SPLIT51_BY_CAPTAIN (Adam 3:02 PM 12-22: a 5-1 in a close, high-total game is not a 5-1 in a lopsided,
 * low-total one): the 5-1 split's game environment, each per point. The five-man side's spread (points it is favoured by,
 * negative for the underdog), the spread's size and the total, the last two centred on the fit nights' means so the captain
 * terms keep the average game's size. The side's implied total (total / 2 + side spread / 2) is a sum of these.
 */
export const SPLIT51_GAME = [
  {
    key: "split51SideSpread",
    label: "Five men from one team, per point the five-man side is favoured by",
    read: split51Game((g, side) => (side === g.favorite ? g.spread : -g.spread)),
  },
  {
    key: "split51AbsSpread",
    label: "Five men from one team, per point of spread beyond the average",
    read: split51Game((g) => g.spread - g.centre.spread),
  },
  {
    key: "split51Total",
    label: "Five men from one team, per point of game total beyond the average",
    read: split51Game((g) => g.total - g.centre.total),
  },
];

/**
 * The ownership soft cap (live since Adam's word of 4:01 PM 12-22, re-tested at every re-fit): the field enters its
 * chalkiest lineups less often than their ownership product says (held out on 21 nights, 100+ predicted copies came in at
 * 0.75x without it), so each nat of a lineup's log ownership product above the night's own threshold carries one size.
 * The threshold is the board's own `quantile` of the log ownership product over every legal lineup, each weighed by its
 * ownership product x the salary-left and gap factors (the build factor left out, so it does not move with its own size),
 * read off a histogram on the fixed grid of `width`-wide bins (gridThreshold); never a fixed number. Not a build term:
 * it reads each lineup's own ownership, which no build class carries, so its size sits in the curves file's
 * builds.ownCap ({ key, logFactor, quantile, width }) and a file without it reads with the cap off. `step`: the width
 * (nats) of the excess bins the fit groups lineups by (tools/sd_build_fit.mjs), never read by the app.
 */
export const OWN_CAP = {
  key: "ownAboveQ90",
  label: "Each nat of ownership product above the night's 90th percentile",
  quantile: 0.9,
  width: 0.01,
  step: 0.05,
};

/**
 * The threshold off a weight histogram on the fixed grid of `width`-wide bins (bin k holds values from k x width up to
 * (k + 1) x width; bins[i] is bin first + i): the upper edge of the bin where the running weight reaches `quantile` of the
 * total, never above `hi` (the largest value with weight). Returns { q, at (the index into bins of that bin) }. The one
 * copy: the app (boardBuilds) and the fit (tools/sd_build_fit.mjs) both call it, on bins summed in the same order, so the
 * two thresholds are the same number.
 */
export function gridThreshold(bins, first, width, quantile, hi) {
  let total = 0;
  for (let i = 0; i < bins.length; i++) total += bins[i];
  if (!(total > 0)) throw new Error("gridThreshold: no weight to take a quantile of.");
  let run = 0;
  for (let i = 0; i < bins.length; i++) {
    run += bins[i];
    if (run >= quantile * total) return { q: Math.min(hi, (first + i + 1) * width), at: i };
  }
  return { q: hi, at: bins.length - 1 };
}

/**
 * The grid bins a board's log ownership products can fall in: { first (the lowest bin's number), n (how many) }, from the
 * pool's smallest and largest Captain ownership and five smallest and largest FLEX ownerships (men at 0 or without a
 * figure are never in a legal lineup the table weighs), one spare bin either side for rounding.
 */
export function ownGrid(pool, width) {
  const logs = (slot) =>
    pool
      .filter((c) => c.slot === slot && isNum(c.own) && c.own > 0)
      .map((c) => Math.log(c.own))
      .sort((a, b) => a - b);
  const cpt = logs("CPT");
  const flex = logs("FLEX");
  if (!cpt.length || flex.length < 5) return { first: 0, n: 1 };
  const sum = (a) => a.reduce((s, v) => s + v, 0);
  const lo = cpt[0] + sum(flex.slice(0, 5));
  const hi = cpt[cpt.length - 1] + sum(flex.slice(-5));
  const first = Math.floor(lo / width) - 1;
  return { first, n: Math.floor(hi / width) - first + 2 };
}

/** The `builds.ownCap` part of a curves file: one plain sentence for what is wrong with it, or null; absent is the cap off. */
export function ownCapError(ownCap, maxLog) {
  if (ownCap === undefined) return null;
  if (!ownCap || typeof ownCap !== "object" || Array.isArray(ownCap))
    return "The field curves' ownership cap (builds.ownCap) is not an object { key, logFactor, quantile, width }.";
  if (ownCap.key !== OWN_CAP.key)
    return `The field curves' ownership cap is "${String(ownCap.key)}"; this app reads only "${OWN_CAP.key}".`;
  if (!isNum(ownCap.logFactor) || Math.abs(ownCap.logFactor) > maxLog)
    return `The field curves' ownership cap has a log factor that is not a finite number within plus or minus ${maxLog}.`;
  if (!isNum(ownCap.quantile) || !(ownCap.quantile > 0) || !(ownCap.quantile < 1))
    return "The field curves' ownership cap has a quantile that is not a number between 0 and 1.";
  if (!isNum(ownCap.width) || !(ownCap.width > 0) || ownCap.width > 0.1)
    return "The field curves' ownership cap has a histogram width that is not a number of nats above 0 and at most 0.1.";
  return null;
}

/** Every term a curves file may size: the meter's table (the model's default), BUILD_TERMS plus the 5-1 terms above. */
export const METER_TERMS = [...BUILD_TERMS, ...SPLIT51_BY_CAPTAIN, ...SPLIT51_GAME];
const GAME_KEYS = new Set(SPLIT51_GAME.map((t) => t.key));
const BY_CAPTAIN_KEYS = new Set(SPLIT51_BY_CAPTAIN.map((t) => t.key));

/** Whether a file's build sizes ([{ key }]) use a 5-1 game term, so the board's line and the file's gameCentre are read. */
export const usesGameTerms = (sizes) => sizes.some((s) => GAME_KEYS.has(s.key));

/**
 * The game the 5-1 game terms read, from the board's line ({ favorite, spread (points, either sign), total }, as the Showdown
 * board's `game` carries it) and the curves file's builds.gameCentre: { favorite, spread, total, centre }, or { noLine: true }
 * when the line is not known (no total or no spread, or no favourite off a pick'em), where those terms read 0, as in the fit.
 * A missing line is never read as a spread or total of 0.
 */
export function split51GameOf(line, centre) {
  if (!isNum(line?.total) || !isNum(line?.spread)) return { noLine: true };
  // The app's board carries the favourite's spread as negative ("DET -7" is -7, server/lib/odds.js); the favourite names
  // the side, so only the size is read.
  const spread = Math.abs(line.spread);
  const favorite = line.favorite ?? (spread === 0 ? "" : null); // a pick'em needs no favourite: either side reads 0
  if (favorite === null) return { noLine: true };
  return { favorite, spread, total: line.total, centre };
}

/** What a term reads, from six men { pos, team } with the captain first (positions as buildPosition gives them). */
export function buildContext(men, game = null) {
  const [captain, ...flex] = men;
  return {
    captain,
    flex,
    count: (pos) => men.filter((m) => m.pos === pos).length,
    captainTeamMen: men.filter((m) => m.team === captain.team).length,
    game,
  };
}

/** How often each of `terms` occurs in a context, in the terms' order; a term that answers anything but a number is a bug. */
export function termValues(ctx, terms) {
  return terms.map((t) => {
    const v = t.read(ctx);
    if (!isNum(v)) throw new Error(`termValues: the build term ${t.key} answered ${String(v)}, not a number.`);
    return v;
  });
}

/** The terms a curves file has in use, { key, label, read, logFactor } in the table's order. `sizes`: the file's
 *  builds.terms ([{ key, logFactor }]), already checked by validateCurves; an unknown key is refused here too. */
export function termsInUse(sizes, table = BUILD_TERMS) {
  const size = new Map(sizes.map((s) => [s.key, s.logFactor]));
  const strange = sizes.find((s) => !table.some((t) => t.key === s.key));
  if (strange) throw fieldRefusal(`termsInUse: ${unknownTermSentence(strange.key)}`);
  return table.filter((t) => size.has(t.key)).map((t) => ({ ...t, logFactor: size.get(t.key) }));
}

const unknownTermSentence = (key) =>
  `The field curves size the build term "${String(key)}", which this app does not know.`;

/** The `builds` part of a version 4 curves file: one plain sentence for what is wrong with it, or null. `maxLog`: the
 *  largest log factor a size may have, either way. */
export function buildsError(builds, maxLog, table = BUILD_TERMS) {
  if (!builds || typeof builds !== "object" || Array.isArray(builds))
    return "The field curves are version 4 but carry no build terms (builds).";
  if (!Array.isArray(builds.terms) || builds.terms.length === 0)
    return "The field curves' builds list no terms, so there is nothing to read a lineup's build by.";
  const seen = new Set();
  for (const [i, t] of builds.terms.entries()) {
    if (!t || typeof t !== "object") return `The field curves' build term ${i + 1} is not a {key, logFactor} pair.`;
    if (!table.some((b) => b.key === t.key)) return unknownTermSentence(t.key);
    if (seen.has(t.key)) return `The field curves size the build term "${t.key}" twice.`;
    seen.add(t.key);
    if (!isNum(t.logFactor))
      return `The field curves' build term "${t.key}" has a log factor that is not a finite number.`;
    if (Math.abs(t.logFactor) > maxLog)
      return `The field curves' build term "${t.key}" has a log factor beyond plus or minus ${maxLog}, which no fitted term needs.`;
  }
  if (seen.has("split51") && [...seen].some((k) => BY_CAPTAIN_KEYS.has(k) || GAME_KEYS.has(k)))
    return 'The field curves size both "split51" and the 5-1 terms by captain or game, which are fitted in its place, never beside it.';
  if (usesGameTerms(builds.terms)) {
    const c = builds.gameCentre;
    if (!c || !isNum(c.spread) || !isNum(c.total))
      return "The field curves size the 5-1 game terms but carry no gameCentre (the fit nights' mean spread and total) to centre them on.";
  }
  const capError = ownCapError(builds.ownCap, maxLog);
  if (capError) return capError;
  if (!isNum(builds.ridge) || builds.ridge < 0)
    return "The field curves' builds carry no ridge (a number, 0 or more) saying how the terms were fitted.";
  const nights = builds.provenance?.nights;
  if (!Array.isArray(nights) || nights.length === 0)
    return "The field curves' builds carry no provenance (the nights the terms were fitted on).";
  return null;
}

/** Every unordered pick of up to five kinds: { sets (kind lists by number), next (set x kinds + kind -> the set with that
 *  kind added) }. Following `next` five times files a FLEX five without sorting or looking up a key. */
function kindSets(nKinds) {
  const sets = [[]];
  const keys = [0];
  const byKey = new Map([[0, 0]]);
  const next = [];
  for (let s = 0; s < sets.length && sets[s].length < 5; s++) {
    for (let k = 0; k < nKinds; k++) {
      const key = keys[s] + 6 ** k; // each kind occurs 0 to 5 times, so base 6 names a pick exactly
      let to = byKey.get(key);
      if (to === undefined) {
        to = sets.length;
        byKey.set(key, to);
        keys.push(key);
        sets.push([...sets[s], k]);
      }
      next.push(to);
    }
  }
  return { sets, next: Int32Array.from(next) };
}

/**
 * The classes of a pool (the field table's entries, each with `pos`): { count (how many class numbers there are), classOf(six
 * pool indices, the captain's first), classOfIds(six person ids, the captain's first), men(class) (its six { pos, team },
 * the captain first), unknown (each man whose position is not known, { personId, pos }) }. A man whose position is not
 * known is carried: he counts in no position. When that is more than half of the men the board has no positions to speak
 * of, and it is refused. `tagOf(entry)` (optional; the build fit's candidate terms): a small extra fact about a man, such
 * as whether he is among the night's top-owned, that splits his kind ({ pos, team, tag }); a man's two seats must answer
 * the same. Without it a kind is { pos, team } and the classes are the app's.
 */
export function buildClasses(pool, { tagOf = null } = {}) {
  const kinds = [];
  const kindAt = new Map();
  const kindOfId = new Map();
  const unknown = new Map();
  const kindOf = Int32Array.from(pool, (c) => {
    const pos = buildPosition(c.pos);
    if (pos === null) unknown.set(String(c.personId), { personId: String(c.personId), pos: c.pos ?? null });
    const tag = tagOf ? tagOf(c) : null;
    const key = tagOf ? `${pos}|${c.team}|${tag}` : `${pos}|${c.team}`;
    if (!kindAt.has(key)) kindAt.set(key, kinds.push(tagOf ? { pos, team: c.team, tag } : { pos, team: c.team }) - 1);
    const id = String(c.personId);
    if (kindOfId.has(id) && kindOfId.get(id) !== kindAt.get(key))
      throw new Error(`buildClasses: player ${id}'s two seats read as different kinds; a tag must be the man's own.`);
    kindOfId.set(id, kindAt.get(key));
    return kindAt.get(key);
  });
  if (unknown.size > kindOfId.size / 2)
    throw fieldRefusal(
      `buildClasses: ${unknown.size} of this board's ${kindOfId.size} players have no position the estimate knows, so how a lineup is built can't be read.`,
    );
  const { count, file, men } = classesOfKinds(kinds);
  return {
    count,
    kinds,
    unknown: [...unknown.values()],
    classOf: (six) =>
      file(kindOf[six[0]], kindOf[six[1]], kindOf[six[2]], kindOf[six[3]], kindOf[six[4]], kindOf[six[5]]),
    classOfIds(ids) {
      const k = ids.map((id) => kindOfId.get(String(id)));
      const lost = k.indexOf(undefined);
      if (lost >= 0)
        throw fieldRefusal(
          `classOfIds: player ${ids[lost]} is not in this board's pool, so his position is not known.`,
        );
      return file(...k);
    },
    men,
  };
}

/** The class numbering of a list of kinds: { count, file(captain kind, five FLEX kinds in any order) -> class, men(class)
 *  (its six kinds, the captain first) }. Deterministic in the kinds' order, so a saved kind list numbers classes again
 *  exactly as when it was saved (tools/sd_build_fit.mjs keeps each night's grouped lineups by class number). */
export function classesOfKinds(kinds) {
  const K = kinds.length;
  const { sets, next } = kindSets(K);
  const S = sets.length;
  return {
    count: K * S,
    file: (c, a, b, d, e, g) => c * S + next[next[next[next[next[a] * K + b] * K + d] * K + e] * K + g],
    men: (cls) => [kinds[Math.floor(cls / S)], ...sets[cls % S].map((k) => kinds[k])],
  };
}

/**
 * The weight of every legal lineup of a night summed by class: { mass (by class number), total, lineups, grid }. `night`: {
 * table, pool }, as forEachLegalLineup takes it; a lineup weighs its ownership product x leftFactor(dollars left) x
 * gapFactor(projection). Refused past `maxLineups` legal lineups, and when the pool's ownership is not the table's.
 * `ownCap` (optional, the app's soft cap: { width, logFactor, hOf(class) }): the same pass also sums, on the fixed grid of
 * `width`-wide bins of the log ownership product (ownGrid), each bin's weight (H), weight x h (B) and weight x h x
 * exp(logFactor x the lineup's log ownership above its bin's lower edge) (A); grid is then { first, width, H, B, A, hi
 * (the largest log ownership product) }, else null. `each(w, own, cls)` (optional, the build fit's own grouping): called
 * with every lineup's weight, ownership product and class, so the fit weighs lineups by this one copy of the formula.
 */
export function classMasses(
  night,
  classes,
  { leftFactor, gapFactor, maxLineups = MAX_ENUM_LINEUPS, ownCap = null, each = null },
) {
  const { leftStep, nLeft, total: tableTotal } = night.table;
  const f = Float64Array.from({ length: nLeft }, (_, i) => leftFactor(i * leftStep));
  const mass = new Float64Array(classes.count);
  const { classOf } = classes;
  let owned = 0;
  let grid = null;
  let visit = (own, left, proj, _cpt, _flex, six) => {
    owned += own;
    mass[classOf(six)] += own * f[left / leftStep] * gapFactor(proj);
  };
  if (each)
    visit = (own, left, proj, _cpt, _flex, six) => {
      owned += own;
      const cls = classOf(six);
      const w = own * f[left / leftStep] * gapFactor(proj);
      mass[cls] += w;
      each(w, own, cls);
    };
  else if (ownCap) {
    const { width, logFactor, hOf } = ownCap;
    const { first, n } = ownGrid(night.pool, width);
    grid = { first, width, H: new Float64Array(n), B: new Float64Array(n), A: new Float64Array(n), hi: -Infinity };
    const { H, B, A } = grid;
    visit = (own, left, proj, _cpt, _flex, six) => {
      owned += own;
      const cls = classOf(six);
      const w = own * f[left / leftStep] * gapFactor(proj);
      mass[cls] += w;
      if (!(own > 0)) return;
      const L = Math.log(own);
      const k = Math.floor(L / width) - first;
      if (!(k >= 0 && k < n))
        throw new Error(`classMasses: a lineup's log ownership ${L} falls outside the grid sized from its pool.`);
      if (L > grid.hi) grid.hi = L;
      const hw = w * hOf(cls);
      H[k] += w;
      B[k] += hw;
      A[k] += hw * Math.exp(logFactor * (L - (k + first) * width));
    };
  }
  const lineups = forEachLegalLineup(night, visit, { maxLineups });
  if (Math.abs(owned - tableTotal) > 1e-6 * tableTotal)
    throw fieldRefusal(
      "classMasses: the pool's ownership is not the field table's, so the two were built from different boards.",
    );
  return { mass, total: mass.reduce((a, b) => a + b, 0), lineups, grid };
}

/**
 * The build factor of one board. `sizes`: the curves file's builds.terms; `game`: { total, spread, favorite } or null;
 * `ownCap`: the curves file's builds.ownCap, or null for the cap off; the rest as classMasses. Returns { classes, mean (the
 * average h over the legal lineups, each weighed as classMasses weighs it: Z with h is Z without it times this; with the
 * cap, h is the class's factor times the lineup's cap factor), hOf(class) (the class's factor, the cap left out),
 * hitsOf(class) (the terms that class has: { key, label, count, logFactor (count x the term's size), factor }), ownCap
 * (null when off, else { key, label, logFactor, quantile, q (this board's threshold, in log ownership), excessOf(own)
 * (nats above it, 0 at or under it), factorOf(own) }), lineups, ms }. The threshold is worked out in the same single pass
 * as the class weights, so it costs one exp per lineup and is kept with the board's Z (the meter's cache).
 */
export function boardBuilds(
  night,
  sizes,
  { leftFactor, gapFactor, game = null, table = BUILD_TERMS, maxLineups, ownCap = null } = {},
) {
  const started = performance.now();
  const terms = termsInUse(sizes, table);
  const classes = buildClasses(night.pool);
  const valuesOf = (cls) => termValues(buildContext(classes.men(cls), game), terms);
  const h = new Float64Array(classes.count).fill(NaN); // NaN: not read yet
  const hOf = (cls) => {
    if (Number.isNaN(h[cls])) h[cls] = Math.exp(valuesOf(cls).reduce((a, v, i) => a + v * terms[i].logFactor, 0));
    return h[cls];
  };
  const s = ownCap ? ownCap.logFactor : 0;
  const { mass, total, lineups, grid } = classMasses(night, classes, {
    leftFactor,
    gapFactor,
    maxLineups,
    ownCap: ownCap ? { width: ownCap.width, logFactor: s, hOf } : null,
  });
  let weighted = 0;
  let plain = 0; // summed beside `weighted`, in the same order, so an h of 1 everywhere averages to exactly 1
  for (let c = 0; c < mass.length; c++) {
    if (mass[c] === 0) continue;
    weighted += mass[c] * hOf(c);
    plain += mass[c];
  }
  let cap = null;
  if (ownCap && total > 0) {
    const { q, at } = gridThreshold(grid.H, grid.first, grid.width, ownCap.quantile, grid.hi);
    // Every lineup in a bin above the threshold's is above it by (its bin's lower edge - q) + (its own place in the bin),
    // so its cap factor is exp(s x the first) x the factor A summed: the cap's change to the weighted sum, exactly.
    for (let k = at + 1; k < grid.H.length; k++)
      if (grid.B[k] !== 0) weighted += grid.A[k] * Math.exp(s * ((k + grid.first) * grid.width - q)) - grid.B[k];
    const excessOf = (own) => (own > 0 ? Math.max(0, Math.log(own) - q) : 0);
    cap = {
      key: OWN_CAP.key,
      label: OWN_CAP.label,
      logFactor: s,
      quantile: ownCap.quantile,
      q,
      excessOf,
      factorOf: (own) => Math.exp(s * excessOf(own)),
    };
  }
  return {
    classes,
    mean: total > 0 ? weighted / plain : 1,
    hOf,
    hitsOf: (cls) =>
      valuesOf(cls)
        .map((count, i) => {
          const { key, label, logFactor } = terms[i];
          return { key, label, count, logFactor: count * logFactor, factor: Math.exp(count * logFactor) };
        })
        .filter((t) => t.count !== 0),
    ownCap: cap,
    lineups,
    ms: performance.now() - started,
  };
}
