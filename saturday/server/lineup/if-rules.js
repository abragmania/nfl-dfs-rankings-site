// Group limits and if-then rules for the classic GPP Optimizer (Adam 2:13 PM 12-24, the shared NBA and NFL design: claude-rules handoff optimizer-rules-spec-2026-12-24.md, stage one).
// One rule shape for both kinds, close to Showdown's lineup-rules.js ({ id, on, if, then }) so one later step can share them:
//   { id, name, on, if: null | Cond, then: [Effect, ...] }     a rule with no IF is a group limit: its effects hold in every lineup
//   Set:    { who: [ids] } picked men, or { team }, { game }, { pos: [..] }, { pos, team }, { pos, game }
//           Showdown only (validateLineupRules' showdown option): any of these with role "cpt" or "flex", the men held to that seat; { role } alone is everyone in it;
//           a picked set may instead hold each man to his own seat, { who, roles: { id: "cpt" | "flex" } }, a man with none counting at either (Adam 8:22 PM 12-24)
//           { price: { min?, max? }, pos? } the men whose DraftKings price is in the range, or { own: { min?, max? }, pos? } the men whose ownership percent is. Both ends count
//           as in the range and at least one is given. Showdown reads the price and the ownership of the seat a man holds, so he may be in the set at one seat and not at the
//           other. A man with no ownership figure is in no ownership set, and a note says how many there are (noOwnNote): missing is never zero
//   Cond:   { has: id }                     the man is in the lineup; Showdown only: { has: id, role } the man is at Captain or at FLEX
//           { count: Set, op, n }           "atLeast", "atMost" or "exactly" n men of the set are in the lineup (a team or a game "has n men" is a team or game set)
//           { and: [Cond..] } | { or: [Cond..] } | { not: Cond }, nested
//   Effect: { set: Set | Rel, op: "atLeast"|"atMost"|"exactly", n } or { set: Set | Rel, op: "none" } (forbid the set)
//           { set: Set | Rel, op: "raise"|"cut", pct }   stage two: the set's projections raised or cut by pct percent, for the scoring of a lineup the IF holds in only
//   Rel:    { rel: "mates"|"opps", pos? } the IF's one named man's teammates or his opponents, or, for a raise or cut only, { rel: "game", pos? } the men of his game. He
//           himself is never in it, and it is allowed only when the IF names exactly one man (ruleTrigger)
// Stage three (the same spec): a rule may instead be one of the two ready-made position sentences, { ..., if: null, then: [], sentence }, which the engine expands into if-then
// rules of this same shape for each team or game of the slate (sentencePieces), so there is one engine:
//   { kind: "stack", every: true|false, pos: [..], op: "atLeast"|"atMost"|"exactly", n, with: [..], side: "team"|"opp"|"game" }
//           "Stack every (or one) QB with at least 2 WR/TE from the same team / the opposing team / the same game"
//   { kind: "limit", pos: [..], side: "team"|"game", n, unless: [{ pos: [..], side: "team"|"opp" }], join: "and"|"or" }
//           "Limit RB/WR/TE from the same team to 1, unless paired with QB or opposing WR"
//   { kind: "pick", op: "atMost"|"atLeast"|"exactly", n, who: [ids], stack: true|false }
//           the quick player limit (Adam 2:32 PM 12-26): "At most 1 of Chase and Higgins", a group limit on two or more picked men; with "at most" only, `stack` ("except in
//           stacks") lets a man whose own team's QB is in the lineup (any seat on Showdown) not count toward it, the men whose QB is absent still held to n (rules repo 2:34 PM)
// and any rule but a raise or cut may carry `share` (1-99: of the lineups its IF holds in, at least that percent keep it; a group limit's IF holds in every lineup), and a group
// limit `maxExposure` (0-99: the lineups meeting it are at most that percent of the build). Both are switched on lineup by lineup as the build goes (pacedRulesFor), never bent
// past: a lineup that cannot keep a share rule is made without it and the shortfall is said after the build (pacedNotes).
// Every rule is hard: the engine holds it inside its exact search (multi-search.js), so the lineups it returns are still the best ones that keep every rule.
// A raise or cut never edits the player list: the search bounds each man by his largest possible raised figure (boostCeiling, boostBound) and scores each complete lineup exactly with
// the raises and cuts its own men fire (boostedTotal), so the lineups it returns are the best on those scores. Several on one man multiply in the order the rules are listed; a man's
// raised or cut figure is never below zero.
// A man the build cannot pick (out, excluded, no projection, not on the slate) is left out of the rule, which stays on, and named in a note; an if-then whose IF names him
// is skipped for that build, with a note; the rule is off for that build, with a note, only when that leaves a "require" it can never meet, or when it names a team or game
// the slate lacks; never dropped silently and never a refusal; his locks
// and excludes win over a rule, with a note (compileLineupRules, liftLineupRules). Pure and browser-safe: no imports, no I/O. The request check
// (generate-request.js), the engine (multi-settings.js, multi-prepare.js, multi-search.js) and the page (public/js/lineup-if-rules.js) share this one copy.

export const MAX_LINEUP_RULES = 30;
export const MAX_EFFECTS = 6;
export const MAX_TESTS = 20; // simple tests in one rule's IF
export const MAX_DEPTH = 4; // AND, OR and NOT levels inside one IF
export const MAX_WHO = 60; // Showdown's MAX_LIST
export const MAX_NAME = 60;
export const LINEUP_SIZE = 9;
export const RULE_POSITIONS = Object.freeze(["QB", "RB", "WR", "TE", "DST"]);
const POS_MAX = Object.freeze({ QB: 1, RB: 3, WR: 4, TE: 2, DST: 1 });
const FLEX_MEN = 7; // RB, RB, WR, WR, WR, TE and FLEX
const COND_OPS = Object.freeze(["atLeast", "atMost", "exactly"]);
export const EFFECT_OPS = Object.freeze(["atLeast", "atMost", "exactly", "none"]);
export const BOOST_OPS = Object.freeze(["raise", "cut"]);
export const BOOST_MAX = Object.freeze({ raise: 200, cut: 100 }); // the most percent a raise or a cut may be (Adam 2:13 PM 12-24 via the rules repo)
export const REL_KINDS = Object.freeze(["mates", "opps", "game"]);
export const COUNT_REL_KINDS = Object.freeze(["mates", "opps"]); // what a require, an allow-at-most or a forbid may name; his game stays for raises and cuts
export const PRICE_TOP = 50000; // the highest dollar figure a price range takes: the salary cap
const OP_WORD = Object.freeze({ atLeast: "at least", atMost: "at most", exactly: "exactly" });
const SET_FIELDS = Object.freeze(["who", "team", "game", "pos", "price", "own"]);
const isBoostOp = (op) => BOOST_OPS.includes(op);
const RULE_FIELDS = Object.freeze(["id", "name", "on", "if", "then", "sentence", "share", "maxExposure"]);
export const STACK_SIDES = Object.freeze(["team", "opp", "game"]);
export const LIMIT_SIDES = Object.freeze(["team", "game"]);
export const PAIR_SIDES = Object.freeze(["team", "opp"]);
export const MAX_UNLESS = 4; // pairings in one limit sentence's "unless paired with"
const SIDE_WORD = Object.freeze({ team: "the same team", opp: "the opposing team", game: "the same game" });
const NO_LIMIT = 99; // an effect's upper bound when it sets none
// Showdown carries the same rules with a seat on each set (the stacks, Adam 8:25 PM 12-24; the general rule builder with roles follows): role "cpt" holds the set to the
// Captain, "flex" to the five FLEX, absent either. Its lineup is six seats and K is a position. Classic has no seats, so a set naming one is refused there.
export const RULE_ROLES = Object.freeze(["cpt", "flex"]);
const ROLE_WORD = Object.freeze({ cpt: "at Captain", flex: "at FLEX" });
const CLASSIC_FORMAT = Object.freeze({ size: LINEUP_SIZE, positions: RULE_POSITIONS, roles: false });
export const SHOWDOWN_FORMAT = Object.freeze({
  size: 6,
  positions: Object.freeze([...RULE_POSITIONS, "K"]),
  roles: true,
  seats: Object.freeze({ cpt: 1, flex: 5 }),
});

const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const fail = (error) => ({ error });
const upper = (v) => (v === null || v === undefined ? "" : String(v).trim().toUpperCase());
const idText = (v) =>
  typeof v === "string" ? v.trim() : typeof v === "number" && Number.isFinite(v) ? String(v) : null;
const joinAnd = (items) =>
  items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;

// ---------------------------------------------------------------------------------------------------------------
// Validation (the request boundary, the engine's settings and the page's remembered rules)
// ---------------------------------------------------------------------------------------------------------------

/** The most men of the set one classic lineup can hold (its positions' slots, the FLEX shared by RB, WR and TE); in Showdown's format the seats the set may use. */
export function setCapacity(set, fmt = CLASSIC_FORMAT) {
  if (fmt.roles) {
    if (Array.isArray(set.who)) return rolesCapacity(set, fmt);
    return set.role ? fmt.seats[set.role] : fmt.size;
  }
  if (Array.isArray(set.who)) return Math.min(LINEUP_SIZE, set.who.length);
  const pos = set.pos ?? RULE_POSITIONS;
  const flex = pos.filter((p) => p === "RB" || p === "WR" || p === "TE").reduce((s, p) => s + POS_MAX[p], 0);
  const fixed = pos.filter((p) => p === "QB" || p === "DST").reduce((s, p) => s + POS_MAX[p], 0);
  return Math.min(LINEUP_SIZE, fixed + Math.min(FLEX_MEN, flex));
}

/** A position list checked: { pos } (canonical order) or { error }. */
function readPos(rawPos, label, fmt = CLASSIC_FORMAT) {
  const list = Array.isArray(rawPos) ? rawPos : [rawPos];
  const pos = [];
  for (const p of list) {
    const code = upper(p);
    if (!fmt.positions.includes(code)) return fail(`${label} names a position that is not one: ${String(p)}.`);
    if (!pos.includes(code)) pos.push(code);
  }
  if (!pos.length) return fail(`${label} has an empty position list.`);
  return { pos: fmt.positions.filter((p) => pos.includes(p)) };
}

/**
 * A price or ownership range checked: { range } (canonical, only the ends given) or { error }. `kind`: "price" (whole dollars) or "own" (a percent). A blank end (null or "") is
 * not given; `draft`: the page's unfinished rule, where both may still be blank.
 */
function readRange(raw, kind, label, draft) {
  const word = kind === "price" ? "price" : "ownership";
  if (!isObj(raw)) return fail(`${label}'s ${word} must be a range with a least, a most or both.`);
  const extra = Object.keys(raw).find((k) => k !== "min" && k !== "max");
  if (extra !== undefined) return fail(`${label}'s ${word} range has an unknown field: ${extra}.`);
  const range = {};
  for (const end of ["min", "max"]) {
    const v = raw[end];
    if (v === undefined || v === null || v === "") continue;
    const ok = kind === "price" ? Number.isInteger(v) && v <= PRICE_TOP : typeof v === "number" && v <= 100;
    if (!ok || !(v >= 0))
      return fail(
        kind === "price"
          ? `${label}'s price is a whole number of dollars from 0 to ${PRICE_TOP}; ${String(v)} is not.`
          : `${label}'s ownership is a percent from 0 to 100; ${String(v)} is not.`,
      );
    range[end] = v;
  }
  if (range.min === undefined && range.max === undefined && !draft)
    return fail(`${label}'s ${word} range is empty; give it a least, a most or both.`);
  if (range.min > range.max)
    return fail(
      `${label}'s ${word} range is empty: its least, ${figureText(range.min, kind)}, is above its most, ${figureText(range.max, kind)}.`,
    );
  return { range };
}

/**
 * One set checked: { set } (canonical) or { error }. `draft`: the page's unfinished rule, where no man is picked yet. `rels`: which of the IF man's sets ({ rel, pos? }) this place
 * takes: all of REL_KINDS for a raise or cut, COUNT_REL_KINDS for a require, an allow-at-most or a forbid, none in an IF.
 */
function readSet(raw, label, draft, rels = [], fmt = CLASSIC_FORMAT) {
  if (!isObj(raw)) return fail(`${label} needs a set of players.`);
  if (raw.rel !== undefined) {
    if (!rels.length)
      return fail(`${label}: the IF player's teammates, opponents or game can only be named in the THEN.`);
    const extraRel = Object.keys(raw).find((k) => k !== "rel" && k !== "pos");
    if (extraRel !== undefined) return fail(`${label} has an unknown field: ${extraRel}.`);
    if (!REL_KINDS.includes(raw.rel))
      return fail(`${label} must be the IF player's teammates, opponents or game: ${String(raw.rel)} is none of them.`);
    if (!rels.includes(raw.rel)) return fail(`${label}: the IF player's game can only be raised or cut.`);
    if (raw.pos === undefined) return { set: { rel: raw.rel } };
    const read = readPos(raw.pos, label, fmt);
    if (read.error) return read;
    return { set: { rel: raw.rel, pos: read.pos } };
  }
  const extra = Object.keys(raw).find((k) => !SET_FIELDS.includes(k) && k !== "role" && k !== "roles");
  if (extra !== undefined) return fail(`${label} has an unknown field: ${extra}.`);
  let role = null;
  if (raw.role !== undefined) {
    if (!fmt.roles) return fail(`${label} names a seat (Captain or FLEX), which only Showdown has.`);
    if (!RULE_ROLES.includes(raw.role))
      return fail(`${label}'s seat must be Captain or FLEX: ${String(raw.role)} is neither.`);
    role = raw.role;
  }
  const withRole = (set) => (role ? { ...set, role } : set);
  if (raw.roles !== undefined && raw.who === undefined)
    return fail(`${label} gives a seat to each man, but it picks no men.`);
  if (raw.who !== undefined) {
    if (Object.keys(raw).filter((k) => k !== "role" && k !== "roles").length !== 1)
      return fail(
        `${label} mixes picked players with a team, game, position, price or ownership; use one or the other.`,
      );
    if (!Array.isArray(raw.who)) return fail(`${label}'s picked players must be a list.`);
    if (raw.who.length > MAX_WHO)
      return fail(`${label} picks ${raw.who.length} players; at most ${MAX_WHO} are allowed.`);
    const who = [];
    for (const v of raw.who) {
      const id = idText(v);
      if (!id) return fail(`${label} names a player id that is not text: ${String(v)}.`);
      if (!who.includes(id)) who.push(id);
    }
    if (!who.length && !draft) return fail(`${label} has no players picked.`);
    // Showdown: each picked man may carry his own seat (roles: {id: "cpt" | "flex"}; a man with none counts at either seat).
    if (raw.roles !== undefined) {
      const read = readRoles(raw.roles, who, role, label, fmt);
      if (read.error) return read;
      if (read.roles) return { set: { who, roles: read.roles } };
      if (read.role) return { set: { who, role: read.role } };
    }
    return { set: withRole({ who }) };
  }
  const set = {};
  if (raw.team !== undefined) {
    const team = upper(raw.team);
    if (!/^[A-Z0-9]{2,4}$/.test(team))
      return fail(`${label} names a team that is not a team code: ${String(raw.team)}.`);
    set.team = team;
  }
  if (raw.game !== undefined) {
    const game = upper(raw.game);
    if (!/^[A-Z0-9]{2,4}@[A-Z0-9]{2,4}$/.test(game))
      return fail(`${label} names a game that is not a game such as "DET@ARI": ${String(raw.game)}.`);
    set.game = game;
  }
  if (set.team && set.game) return fail(`${label} is a team or a game, not both.`);
  for (const kind of ["price", "own"]) {
    if (raw[kind] === undefined) continue;
    if (Object.keys(set).length)
      return fail(`${label} is a price, an ownership, a team or a game, only one of them (a position may go with it).`);
    const read = readRange(raw[kind], kind, label, draft);
    if (read.error) return read;
    set[kind] = read.range;
  }
  if (raw.pos !== undefined) {
    const read = readPos(raw.pos, label, fmt);
    if (read.error) return read;
    set.pos = read.pos;
  }
  // A seat alone is a set too ("anyone at Captain").
  if (!Object.keys(set).length && !role)
    return fail(`${label} needs picked players, a team, a game, a position, a price or an ownership.`);
  return { set: withRole(set) };
}

/**
 * A picked set's own seat per man (Showdown only): { roles } (canonical, in the set's order; null when no man has one or every man has the same, which is then the set's
 * `role`) or { error }. A man's seat set to "either" (null or "") is left out. A set held to one seat may not give a man the other.
 */
function readRoles(raw, who, role, label, fmt) {
  if (!fmt.roles) return fail(`${label} names a seat (Captain or FLEX), which only Showdown has.`);
  if (!isObj(raw)) return fail(`${label}'s seats must be an object keyed by player id.`);
  const roles = {};
  for (const [rawId, v] of Object.entries(raw)) {
    const id = idText(rawId);
    if (!who.includes(id)) return fail(`${label} gives a seat to a man it does not pick: ${String(rawId)}.`);
    if (v === null || v === undefined || v === "") continue;
    if (!RULE_ROLES.includes(v)) return fail(`${label}'s seat must be Captain or FLEX: ${String(v)} is neither.`);
    if (role && v !== role)
      return fail(`${label} holds its men to ${ROLE_WORD[role].slice(3)} but one of them to ${ROLE_WORD[v].slice(3)}.`);
    roles[id] = v;
  }
  if (role) return { roles: null, role };
  const ordered = {};
  for (const id of who) if (roles[id]) ordered[id] = roles[id];
  const seats = Object.values(ordered);
  if (!seats.length) return { roles: null, role: null };
  if (seats.length === who.length && seats.every((s) => s === seats[0])) return { roles: null, role: seats[0] };
  return { roles: ordered, role: null };
}

/** The most men of a picked set one Showdown lineup can hold, each man held to his own seat or either (a set with `roles`). */
function rolesCapacity(set, fmt) {
  let cptOnly = 0;
  let flexOnly = 0;
  let either = 0;
  for (const id of set.who) {
    const r = set.roles?.[id] ?? set.role ?? null;
    if (r === "cpt") cptOnly++;
    else if (r === "flex") flexOnly++;
    else either++;
  }
  const flexSeats = fmt.seats.flex;
  const withoutCaptain = Math.min(flexSeats, flexOnly + either);
  const withCaptain =
    cptOnly > 0
      ? 1 + Math.min(flexSeats, flexOnly + either)
      : either > 0
        ? 1 + Math.min(flexSeats, flexOnly + either - 1)
        : 0;
  return Math.max(withoutCaptain, withCaptain);
}

/**
 * A count's n checked against its op and the set's room: null or the sentence. `draft`: a picked-players set may still be filling, so its room is not held against n yet
 * (incompleteWhy, which checks the finished form, still keeps such a rule out of a Build); a team, game or position set's room is fixed and always checked.
 */
function countError(op, n, set, label, draft = false, fmt = CLASSIC_FORMAT) {
  const cap = setCapacity(set, fmt);
  const size = fmt.size;
  if (op === "atMost" || op === "none") {
    if (op === "none") return null;
    // Showdown also takes "at most 6", which asks nothing: an older Showdown rule's "at least 0" is read as it (showdown-rules.js migrateShowdownRules).
    const most = fmt.roles ? size : size - 1;
    if (!Number.isInteger(n) || n < 0 || n > most) return `${label}'s "at most" is a whole number from 0 to ${most}.`;
    return null;
  }
  const lo = op === "exactly" ? 0 : 1;
  if (!Number.isInteger(n) || n < lo || n > size)
    return `${label}'s "${OP_WORD[op]}" is a whole number from ${lo} to ${size}.`;
  if (n > cap && !(draft && Array.isArray(set.who)))
    return `${label} asks for ${OP_WORD[op]} ${n} of ${setWords(set)}, but a lineup can hold only ${cap} of them.`;
  return null;
}

/** One IF part checked: { cond } (canonical) or { error }. `tally.n` counts the simple tests of the whole IF. */
function readCond(raw, label, depth, tally, draft, fmt = CLASSIC_FORMAT) {
  if (!isObj(raw)) return fail(`${label}'s IF has a part that is not a test.`);
  if (depth > MAX_DEPTH) return fail(`${label}'s IF is nested deeper than ${MAX_DEPTH} levels.`);
  const keys = Object.keys(raw);
  const only = (allowed) => keys.find((k) => !allowed.includes(k));
  if ("has" in raw) {
    const extra = only(["has", "role"]);
    if (extra !== undefined) return fail(`${label}'s IF has an unknown field: ${extra}.`);
    tally.n++;
    // Showdown: "the man is at Captain" or "at FLEX" (role "cpt" or "flex"); absent or null is either seat.
    let role = null;
    if (raw.role !== undefined && raw.role !== null && raw.role !== "") {
      if (!fmt.roles) return fail(`${label}'s IF names a seat (Captain or FLEX), which only Showdown has.`);
      if (!RULE_ROLES.includes(raw.role))
        return fail(`${label}'s IF seat must be Captain or FLEX: ${String(raw.role)} is neither.`);
      role = raw.role;
    }
    const withRole = (cond) => (role ? { ...cond, role } : cond);
    if ((raw.has === null || raw.has === "") && draft) return { cond: withRole({ has: null }) };
    const id = idText(raw.has);
    if (!id) return fail(`${label}'s IF names a player id that is not text: ${String(raw.has)}.`);
    return { cond: withRole({ has: id }) };
  }
  if ("count" in raw) {
    const extra = only(["count", "op", "n"]);
    if (extra !== undefined) return fail(`${label}'s IF has an unknown field: ${extra}.`);
    tally.n++;
    const set = readSet(raw.count, `${label}'s IF`, draft, [], fmt);
    if (set.error) return set;
    if (!COND_OPS.includes(raw.op)) return fail(`${label}'s IF test must say at least, at most or exactly.`);
    const bad = countError(raw.op, raw.n, set.set, `${label}'s IF test`, draft, fmt);
    if (bad) return fail(bad);
    return { cond: { count: set.set, op: raw.op, n: raw.n } };
  }
  for (const join of ["and", "or"]) {
    if (!(join in raw)) continue;
    const extra = only([join]);
    if (extra !== undefined) return fail(`${label}'s IF has an unknown field: ${extra}.`);
    if (!Array.isArray(raw[join]) || raw[join].length === 0)
      return fail(`${label}'s IF has an empty ${join === "and" ? "all of" : "any of"} group.`);
    const xs = [];
    for (const part of raw[join]) {
      const read = readCond(part, label, depth + 1, tally, draft, fmt);
      if (read.error) return read;
      xs.push(read.cond);
    }
    if (tally.n > MAX_TESTS) return fail(`${label}'s IF has more than ${MAX_TESTS} tests.`);
    return { cond: { [join]: xs } };
  }
  if ("not" in raw) {
    const extra = only(["not"]);
    if (extra !== undefined) return fail(`${label}'s IF has an unknown field: ${extra}.`);
    const read = readCond(raw.not, label, depth + 1, tally, draft, fmt);
    if (read.error) return read;
    return { cond: { not: read.cond } };
  }
  return fail(`${label}'s IF has a test it does not know.`);
}

/** One THEN part checked: { effect } (canonical) or { error }. */
function readEffect(raw, label, draft, fmt = CLASSIC_FORMAT) {
  if (!isObj(raw)) return fail(`${label} has a THEN part that is not an effect.`);
  if (isBoostOp(raw.op)) return readBoost(raw, label, draft, fmt);
  const extra = Object.keys(raw).find((k) => !["set", "op", "n"].includes(k));
  if (extra !== undefined) return fail(`${label}'s THEN has an unknown field: ${extra}.`);
  if (!EFFECT_OPS.includes(raw.op))
    return fail(`${label}'s THEN must say require at least, allow at most, require exactly, forbid, raise or cut.`);
  const set = readSet(raw.set, `${label}'s THEN`, draft, COUNT_REL_KINDS, fmt);
  if (set.error) return set;
  if (raw.op === "none") {
    if (raw.n !== undefined && raw.n !== null && raw.n !== 0) return fail(`${label}'s "forbid" takes no number.`);
    return { effect: { set: set.set, op: "none" } };
  }
  const bad = countError(raw.op, raw.n, set.set, `${label}'s THEN`, draft, fmt);
  if (bad) return fail(bad);
  return { effect: { set: set.set, op: raw.op, n: raw.n } };
}

/** One raise or cut checked: { effect } (canonical) or { error }. Its percent is a number from 1 to 200 for a raise, 1 to 100 for a cut (a cut of 100 takes the man to zero). */
function readBoost(raw, label, draft, fmt = CLASSIC_FORMAT) {
  const extra = Object.keys(raw).find((k) => !["set", "op", "pct"].includes(k));
  if (extra !== undefined) return fail(`${label}'s THEN has an unknown field: ${extra}.`);
  const most = BOOST_MAX[raw.op];
  if (typeof raw.pct !== "number" || !Number.isFinite(raw.pct) || raw.pct < 1 || raw.pct > most)
    return fail(`${label}'s ${raw.op} is a percent from 1 to ${most}; ${String(raw.pct)} is not.`);
  const set = readSet(raw.set, `${label}'s THEN`, draft, REL_KINDS, fmt);
  if (set.error) return set;
  return { effect: { set: set.set, op: raw.op, pct: raw.pct } };
}

/**
 * The IF's one named man (the "trigger" an effect on his teammates, opponents or game is read from): the one man an "is in the lineup" test names outside any "not"; when no
 * test outside a "not" names a man, the one man the tests inside a "not" name ("when he is not in the lineup"). Null when there is none, or two different men at the level that
 * decides. A test with no man picked yet (the page's draft) is passed over.
 */
export function ruleTrigger(cond) {
  const plain = new Set();
  const negated = new Set();
  const walk = (c, neg) => {
    if (!c) return;
    if ("has" in c) {
      if (c.has !== null) (neg ? negated : plain).add(c.has);
    } else if ("not" in c) walk(c.not, !neg);
    else if (!("count" in c)) for (const x of c.and ?? c.or ?? []) walk(x, neg);
  };
  walk(cond, false);
  const ids = plain.size ? plain : negated;
  return ids.size === 1 ? [...ids][0] : null;
}

/** True when the IF has a "this player is in the lineup" test with no man picked yet (the page's draft). */
function hasOpenTest(cond) {
  if (!cond) return false;
  if ("has" in cond) return cond.has === null;
  if ("not" in cond) return hasOpenTest(cond.not);
  if ("count" in cond) return false;
  return (cond.and ?? cond.or ?? []).some(hasOpenTest);
}

/** One rule checked: { rule } (canonical) or { error }. `N` is its place in the list. */
function readRule(raw, N, draft, fmt = CLASSIC_FORMAT) {
  if (!isObj(raw)) return fail(`Rule ${N} is not a rule.`);
  const extra = Object.keys(raw).find((k) => !RULE_FIELDS.includes(k));
  if (extra !== undefined) return fail(`Rule ${N} has an unknown field: ${extra}.`);
  const id = raw.id === undefined || raw.id === null ? `r${N}` : idText(raw.id);
  if (!id || id.length > 40) return fail(`Rule ${N}'s id must be short text.`);
  if (raw.name !== undefined && raw.name !== null && typeof raw.name !== "string")
    return fail(`Rule ${N}'s name must be text.`);
  const name = typeof raw.name === "string" && raw.name.trim() ? raw.name.trim() : `Rule ${N}`;
  if (name.length > MAX_NAME) return fail(`Rule ${N}'s name is longer than ${MAX_NAME} characters.`);
  const on = raw.on === undefined || raw.on === null ? true : raw.on;
  if (typeof on !== "boolean") return fail(`Rule "${name}"'s on/off must be true or false.`);
  const label = `Rule "${name}"`;
  if (raw.sentence !== undefined && raw.sentence !== null) {
    if ((raw.if !== undefined && raw.if !== null) || (Array.isArray(raw.then) && raw.then.length))
      return fail(`${label} is a ready-made sentence, so it takes no IF or THEN of its own.`);
    const read = readSentence(raw.sentence, label, fmt, draft);
    if (read.error) return read;
    const pace = readPace(raw, label, { sentence: true, cond: null, then: [] });
    if (pace.error) return pace;
    return { rule: { id, name, on, if: null, then: [], sentence: read.sentence, ...pace.pace } };
  }
  let cond = null;
  if (raw.if !== undefined && raw.if !== null) {
    const read = readCond(raw.if, label, 1, { n: 0 }, draft, fmt);
    if (read.error) return read;
    cond = read.cond;
  }
  if (!Array.isArray(raw.then) || (raw.then.length === 0 && !draft))
    return fail(`${label} needs at least one THEN part.`);
  if (raw.then.length > MAX_EFFECTS) return fail(`${label} has more than ${MAX_EFFECTS} THEN parts.`);
  const then = [];
  for (const part of raw.then) {
    const read = readEffect(part, label, draft, fmt);
    if (read.error) return read;
    then.push(read.effect);
  }
  const relative = then.find((e) => e.set.rel !== undefined);
  if (relative && ruleTrigger(cond) === null && !(draft && hasOpenTest(cond)))
    return fail(
      `${label} ${isBoostOp(relative.op) ? `${relative.op}s ${setWords(relative.set)}` : `asks for ${effectWords(relative)}`}, but its IF does not name one player for them to be read from.`,
    );
  const pace = readPace(raw, label, { sentence: false, cond, then });
  if (pace.error) return pace;
  return { rule: { id, name, on, if: cond, then, ...pace.pace } };
}

/**
 * A rule's share of lineups and maximum exposure checked: { pace } (only the ones set) or { error }. A share is a whole percent from 1 to 99 on any rule but one that raises or
 * cuts (a raise counts in every lineup its IF holds in); a maximum exposure a whole percent from 0 to 99 on a group limit only (no IF, no sentence, no raise or cut), never under
 * its share. Blank (null or "") is none.
 */
function readPace(raw, label, { sentence, cond, then }) {
  const given = (v) => (v === undefined || v === null || v === "" ? null : v);
  const share = given(raw.share);
  const most = given(raw.maxExposure);
  const boosts = then.some((e) => isBoostOp(e.op));
  const pace = {};
  if (share !== null) {
    if (!Number.isInteger(share) || share < 1 || share > 99)
      return fail(`${label}'s share of lineups is a whole percent from 1 to 99.`);
    if (boosts)
      return fail(
        `${label} raises or cuts, which counts in every lineup its IF holds in; a share of lineups is for require, allow and forbid.`,
      );
    pace.share = share;
  }
  if (most !== null) {
    if (!Number.isInteger(most) || most < 0 || most > 99)
      return fail(`${label}'s maximum exposure is a whole percent from 0 to 99.`);
    if (sentence || cond !== null || boosts)
      return fail(`${label}: a maximum exposure is for a group limit (Every lineup, with require, allow or forbid).`);
    if (share !== null && share > most)
      return fail(`${label}'s share of lineups (${share}%) is above its maximum exposure (${most}%).`);
    pace.maxExposure = most;
  }
  return { pace };
}

/** One ready-made sentence checked: { sentence } (canonical) or { error }. `draft`: the page's unfinished rule, where a player limit may still lack its men. */
function readSentence(raw, label, fmt, draft = false) {
  const L = `${label}'s sentence`;
  if (!isObj(raw)) return fail(`${L} is not a sentence.`);
  const most = fmt.size - 1;
  const unknown = (allowed) => Object.keys(raw).find((k) => !allowed.includes(k));
  if (raw.kind === "pick") {
    const extra = unknown(["kind", "op", "n", "who", "stack"]);
    if (extra !== undefined) return fail(`${L} has an unknown field: ${extra}.`);
    if (!["atLeast", "atMost", "exactly"].includes(raw.op)) return fail(`${L} must say at most, at least or exactly.`);
    const set = readSet({ who: raw.who }, L, draft, [], fmt);
    if (set.error) return set;
    if (set.set.who.length < 2 && !draft) return fail(`${L} needs two or more players picked.`);
    const bad = countError(raw.op, raw.n, set.set, L, draft, fmt);
    if (bad) return fail(bad);
    const stack = raw.stack === undefined || raw.stack === null ? false : raw.stack;
    if (typeof stack !== "boolean") return fail(`${L}'s "except in stacks" must be true or false.`);
    if (stack && raw.op !== "atMost") return fail(`${L}: "except in stacks" goes with "at most" only.`);
    return { sentence: { kind: "pick", op: raw.op, n: raw.n, who: set.set.who, stack } };
  }
  if (raw.kind === "stack") {
    const extra = unknown(["kind", "every", "pos", "op", "n", "with", "side"]);
    if (extra !== undefined) return fail(`${L} has an unknown field: ${extra}.`);
    if (typeof raw.every !== "boolean") return fail(`${L} must say every or one.`);
    const pos = readPos(raw.pos, L, fmt);
    if (pos.error) return pos;
    const withPos = readPos(raw.with, L, fmt);
    if (withPos.error) return withPos;
    if (!["atLeast", "atMost", "exactly"].includes(raw.op)) return fail(`${L} must say at least, at most or exactly.`);
    if (!STACK_SIDES.includes(raw.side))
      return fail(`${L} must say from the same team, the opposing team or the same game.`);
    const lo = raw.op === "atLeast" ? 1 : 0;
    if (!Number.isInteger(raw.n) || raw.n < lo || raw.n > most)
      return fail(`${L}'s "${OP_WORD[raw.op]}" is a whole number from ${lo} to ${most}.`);
    return {
      sentence: {
        kind: "stack",
        every: raw.every,
        pos: pos.pos,
        op: raw.op,
        n: raw.n,
        with: withPos.pos,
        side: raw.side,
      },
    };
  }
  if (raw.kind === "limit") {
    const extra = unknown(["kind", "pos", "side", "n", "unless", "join"]);
    if (extra !== undefined) return fail(`${L} has an unknown field: ${extra}.`);
    const pos = readPos(raw.pos, L, fmt);
    if (pos.error) return pos;
    if (!LIMIT_SIDES.includes(raw.side)) return fail(`${L} must say from the same team or the same game.`);
    if (!Number.isInteger(raw.n) || raw.n < 0 || raw.n > most)
      return fail(`${L}'s limit is a whole number from 0 to ${most}.`);
    const rawUnless = raw.unless === undefined || raw.unless === null ? [] : raw.unless;
    if (!Array.isArray(rawUnless)) return fail(`${L}'s "unless paired with" must be a list.`);
    if (rawUnless.length > MAX_UNLESS) return fail(`${L} has more than ${MAX_UNLESS} pairings.`);
    const unless = [];
    for (const u of rawUnless) {
      if (!isObj(u)) return fail(`${L} has a pairing that is not one.`);
      const bad = Object.keys(u).find((k) => k !== "pos" && k !== "side");
      if (bad !== undefined) return fail(`${L}'s pairing has an unknown field: ${bad}.`);
      const read = readPos(u.pos, `${L}'s pairing`, fmt);
      if (read.error) return read;
      if (!PAIR_SIDES.includes(u.side)) return fail(`${L}'s pairing must be from the same team or the opposing team.`);
      if (u.side === "opp" && raw.side === "game")
        return fail(`${L} limits a game, so a pairing comes from that game, not an opposing team.`);
      unless.push({ pos: read.pos, side: u.side });
    }
    const join = raw.join === undefined || raw.join === null ? "or" : raw.join;
    if (join !== "and" && join !== "or") return fail(`${L}'s pairings are joined by and or or.`);
    return { sentence: { kind: "limit", pos: pos.pos, side: raw.side, n: raw.n, unless, join } };
  }
  return fail(`${L} must be a stack, a position limit or a player limit.`);
}

/**
 * Checks raw rules at the boundary: { rules } (canonical, in the order given) or { error } with one plain sentence. `draft`: the page's own remembered list, where a rule may still be
 * missing its man (a test with no man picked, a picked set with nobody in it, no THEN yet); such a rule is never sent (incompleteWhy says why). `showdown`: Showdown's format
 * (SHOWDOWN_FORMAT: six seats, K a position, a set may hold its men to the Captain or the FLEX with role "cpt" or "flex").
 */
export function validateLineupRules(raw, { draft = false, showdown = false } = {}) {
  const fmt = showdown ? SHOWDOWN_FORMAT : CLASSIC_FORMAT;
  if (raw === undefined || raw === null) return { rules: [] };
  if (!Array.isArray(raw)) return fail("lineupRules must be a list of rules.");
  if (raw.length > MAX_LINEUP_RULES)
    return fail(
      `At most ${MAX_LINEUP_RULES} group limits and if-then rules work together; this list has ${raw.length}.`,
    );
  const rules = [];
  const ids = new Set();
  for (let i = 0; i < raw.length; i++) {
    const read = readRule(raw[i], i + 1, draft, fmt);
    if (read.error) return read;
    if (ids.has(read.rule.id)) return fail(`Two rules share the id ${read.rule.id}.`);
    ids.add(read.rule.id);
    rules.push(read.rule);
  }
  return { rules };
}

/** Why a draft rule cannot be sent yet, or null when it is complete (the page keeps it, says this beside it and leaves it out of the Build). `opts`: { showdown } as validateLineupRules. */
export function incompleteWhy(rule, opts = {}) {
  const checked = validateLineupRules([rule], { showdown: Boolean(opts.showdown) });
  return checked.error ? checked.error.replace(/^Rule 1\b/, `Rule "${rule?.name ?? ""}"`) : null;
}

/**
 * True when a rule uses what only GPP takes (Adam 2:26 PM 12-27: no rules work for Cash): "exactly" in an IF, a price or ownership set, or a require, an allow-at-most or a forbid of
 * the IF man's teammates or opponents. Showdown's Cash keeps the rules it already had and leaves such a rule out with a note (showdown-multi.js).
 */
export function isGppOnlyRule(rule) {
  const ranged = (set) => set.price !== undefined || set.own !== undefined;
  const walk = (c) => {
    if (!c || "has" in c) return false;
    if ("count" in c) return c.op === "exactly" || ranged(c.count);
    if ("not" in c) return walk(c.not);
    return (c.and ?? c.or ?? []).some(walk);
  };
  return walk(rule.if) || (rule.then ?? []).some((e) => ranged(e.set) || (e.set.rel !== undefined && !isBoostOp(e.op)));
}

/** Every player id a rule names (its IF's men and its picked sets), once each. */
export function namedIds(rule) {
  const out = new Set();
  const fromSet = (set) => {
    if (Array.isArray(set?.who)) for (const id of set.who) out.add(id);
  };
  const walk = (c) => {
    if (!c) return;
    if ("has" in c) {
      if (c.has !== null) out.add(c.has);
    } else if ("count" in c) fromSet(c.count);
    else if ("not" in c) walk(c.not);
    else for (const x of c.and ?? c.or ?? []) walk(x);
  };
  walk(rule.if);
  for (const e of rule.then ?? []) fromSet(e.set);
  if (rule.sentence?.kind === "pick") fromSet(rule.sentence);
  return [...out];
}

// ---------------------------------------------------------------------------------------------------------------
// Words
// ---------------------------------------------------------------------------------------------------------------

const plainName = (id) => `player ${id}`;

/** A price or ownership figure in words: "$4,000" or "12.5%". */
const figureText = (v, kind) => (kind === "price" ? `$${v.toLocaleString("en-US")}` : `${v}%`);

/** A range in words: "$4,000 or less", "20% or more", "$4,000 to $5,000", "$4,000" when both ends are the same; a draft's blank one "(no price yet)". */
function rangeWords({ min, max }, kind) {
  if (min === undefined && max === undefined) return kind === "price" ? "(no price yet)" : "(no percent yet)";
  if (min === undefined) return `${figureText(max, kind)} or less`;
  if (max === undefined) return `${figureText(min, kind)} or more`;
  return min === max ? figureText(min, kind) : `${figureText(min, kind)} to ${figureText(max, kind)}`;
}

/**
 * The set in words: "Allen, Diggs and Cook", "KC players", "KC WR/TE", "players in BUF @ KC", "WR", "players at $4,000 or less", "WR/TE owned 5% to 10%"; the IF man's "Allen's
 * teammates", "Allen's opposing WR", "TE in Allen's game"
 * (`trigger`: the IF's one named man, ruleTrigger; "the IF player" when not known).
 */
export function setWords(set, nameOf = plainName, trigger = null) {
  if (set.role) return `${setWords({ ...set, role: null }, nameOf, trigger)} ${ROLE_WORD[set.role]}`; // Showdown's seat: "DAL QB at Captain"
  if (set.rel !== undefined) {
    const who = trigger === null ? "the IF player" : nameOf(trigger);
    const pos = set.pos ? set.pos.join("/") : null;
    if (set.rel === "mates") return pos ? `${who}'s ${pos} teammates` : `${who}'s teammates`;
    if (set.rel === "opps") return pos ? `${who}'s opposing ${pos}` : `${who}'s opponents`;
    return pos ? `${pos} in ${who}'s game` : `the others in ${who}'s game`;
  }
  if (Array.isArray(set.who)) {
    if (!set.who.length) return "(no player picked)";
    // Showdown: a man held to his own seat is named with it ("Smith at Captain").
    const names = set.who.map((id) => (set.roles?.[id] ? `${nameOf(id)} ${ROLE_WORD[set.roles[id]]}` : nameOf(id)));
    // Every name, however many: a saved rule must read whole as one sentence (rules repo 1:48 AM 12-25).
    return joinAnd(names);
  }
  const pos = set.pos ? set.pos.join("/") : null;
  const game = set.game ? set.game.replace("@", " @ ") : null;
  if (set.team) return pos ? `${set.team} ${pos}` : `${set.team} players`;
  if (game) return pos ? `${pos} in ${game}` : `players in ${game}`;
  if (set.price) return `${pos ?? "players"} at ${rangeWords(set.price, "price")}`;
  if (set.own) return `${pos ?? "players"} owned ${rangeWords(set.own, "own")}`;
  return pos ?? "players"; // a seat alone (Showdown): "players at Captain"
}

/** The IF in words: "Allen is in the lineup and not (at least 2 of KC players)". */
export function condWords(cond, nameOf = plainName, top = true, is = "is") {
  if ("has" in cond)
    return `${cond.has === null ? "(pick a player)" : nameOf(cond.has)} ${is} ${cond.role ? ROLE_WORD[cond.role] : "in the lineup"}`;
  if ("count" in cond) return `${OP_WORD[cond.op]} ${cond.n} of ${setWords(cond.count, nameOf)}`;
  if ("not" in cond && "has" in cond.not) return condWords(cond.not, nameOf, true, "is not");
  if ("not" in cond) return `not (${condWords(cond.not, nameOf, true)})`;
  const join = "and" in cond ? " and " : " or ";
  const parts = (cond.and ?? cond.or).map((x) => condWords(x, nameOf, false));
  const text = parts.join(join);
  return top || parts.length === 1 ? text : `(${text})`;
}

/** One THEN part in words: "at least 2 of KC WR", "none of Allen and Diggs", "raise Allen's teammates by 10%". `trigger`: as setWords. */
export function effectWords(effect, nameOf = plainName, trigger = null) {
  if (isBoostOp(effect.op)) return `${effect.op} ${setWords(effect.set, nameOf, trigger)} by ${effect.pct}%`;
  if (effect.op === "none") return `none of ${setWords(effect.set, nameOf, trigger)}`;
  return `${OP_WORD[effect.op]} ${effect.n} of ${setWords(effect.set, nameOf, trigger)}`;
}

/**
 * The whole rule as a sentence: "Every lineup: at most 1 of RB in KC@BUF", "If Allen is in the lineup, then at least 2 of BUF WR/TE", "At most 1 of Chase and Higgins, except in a
 * stack with Burrow". `more`: { teamOf(id), qbOf(team) } optional, for a player limit's QB by name (pickWords).
 */
export function ruleSentence(rule, nameOf = plainName, more = {}) {
  const pace = paceWords(rule);
  const tail = pace ? `, ${pace}` : "";
  if (rule.sentence?.kind === "pick") return `${pickWords(rule.sentence, nameOf, more)}${tail}`;
  if (rule.sentence) return `${sentenceWords(rule.sentence)}${tail}`;
  const trigger = rule.if ? ruleTrigger(rule.if) : null;
  const then = (rule.then ?? []).map((e) => effectWords(e, nameOf, trigger)).join("; ") || "(no THEN yet)";
  if (rule.if) return `If ${condWords(rule.if, nameOf)}, then ${then}${tail}`;
  // Held to a share or a maximum, a group limit is in only some lineups, so it is never called "Every lineup" (the editor's picker says the same).
  return `${pace ? "Group limit" : "Every lineup"}: ${then}${tail}`;
}

/** A ready-made sentence in words: "Stack every QB with at least 2 WR/TE from the same team", "Limit RB/WR/TE from the same team to 1, unless paired with QB or opposing WR". */
export function sentenceWords(s) {
  if (s.kind === "pick") return pickWords(s);
  if (s.kind === "stack")
    return `Stack ${s.every ? "every" : "one"} ${s.pos.join("/")} with ${OP_WORD[s.op]} ${s.n} ${s.with.join("/")} from ${SIDE_WORD[s.side]}`;
  const pairs = (s.unless ?? []).map((u) => `${u.side === "opp" ? "opposing " : ""}${u.pos.join("/")}`);
  const unless = pairs.length ? `, unless paired with ${pairs.join(s.join === "and" ? " and " : " or ")}` : "";
  return `Limit ${s.pos.join("/")} from the same ${s.side} to ${s.n}${unless}`;
}

/**
 * A player limit in words: "At most 1 of Chase and Higgins", and with "except in stacks" ", except in a stack with Burrow" when the men share one team whose QB `more.qbOf(team)`
 * names (`more.teamOf(id)` each man's team), ", except in a stack with their QB" when their one team's QB is not known, ", except a man stacked with his own QB" for men of two or
 * more teams.
 */
export function pickWords(s, nameOf = plainName, more = {}) {
  const op = OP_WORD[s.op];
  const head = `${op.charAt(0).toUpperCase()}${op.slice(1)} ${s.n} of ${setWords({ who: s.who }, nameOf)}`;
  if (!s.stack || s.op !== "atMost") return head;
  const teams = new Set(s.who.map((id) => upper(more.teamOf?.(id))));
  if (teams.size > 1) return `${head}, except a man stacked with his own QB`;
  const [team] = [...teams];
  const qb = team ? (more.qbOf?.(team) ?? null) : null;
  return `${head}, except in a stack with ${qb ?? "their QB"}`;
}

/** A rule's share of lineups and maximum exposure in words ("in 40% of lineups", "in at most 30% of lineups", "in 20% to 30% of lineups"), "" when it has neither. */
export function paceWords(rule) {
  const share = rule.share ?? null;
  const most = rule.maxExposure ?? null;
  if (share !== null && most !== null) return `in ${share}% to ${most}% of lineups`;
  if (share !== null) return `in ${share}% of lineups`;
  if (most !== null) return `in at most ${most}% of lineups`;
  return "";
}

// ---------------------------------------------------------------------------------------------------------------
// The engine's side: compiled rules over counted sets
// ---------------------------------------------------------------------------------------------------------------

const setKeyOf = (set, keyOf) =>
  Array.isArray(set.who)
    ? `who|${set.role ?? ""}|${[...new Set(set.who.map((id) => `${keyOf(id) ?? `id:${id}`}${set.roles?.[id] ? `:${set.roles[id]}` : ""}`))].sort().join(",")}`
    : `f|${set.team ?? ""}|${set.game ?? ""}|${(set.pos ?? []).join("/")}|${set.notKey ?? ""}|${set.role ?? ""}|${rangeKey(set.price)}|${rangeKey(set.own)}`;
const rangeKey = (range) => (range ? `${range.min ?? ""}-${range.max ?? ""}` : "");

/** One man at one seat: a price or ownership set lists its men this way, because on Showdown the two seats of one man have their own price and ownership. */
const seatKey = (man) => `${man.key}|${man.role ?? ""}`;
/** A figure as a number, or null when there is none (missing is never zero); an ownership outside 0 to 100 is no figure, as Max total own reads it. */
const priceOf = (man) => (Number.isFinite(man.price) ? man.price : null);
const ownOf = (man) => (Number.isFinite(man.own) && man.own >= 0 && man.own <= 100 ? man.own : null);
const inRange = (v, { min, max }) => v !== null && (min === undefined || v >= min) && (max === undefined || v <= max);

/** The seat keys of the `men` ({ key, role, price, own }) whose price or ownership is in the set's range, each seat on its own figure. */
function rangeSeats(set, men) {
  const hit = set.price ? (m) => inRange(priceOf(m), set.price) : (m) => inRange(ownOf(m), set.own);
  return new Set(men.filter(hit).map(seatKey));
}

/** True when the man ({key, team, game, pos}, and in Showdown his seat `role`, "cpt" or "flex") is in the compiled set. */
export function inCompiledSet(def, man) {
  if (def.role && man.role !== def.role) return false;
  if (def.seats && !def.seats.has(seatKey(man))) return false;
  if (def.keys) {
    if (!def.keys.has(man.key)) return false;
    const own = def.roleOf?.get(man.key); // Showdown: the man's own seat in a picked set
    return !own || own === man.role;
  }
  if (def.notKey !== undefined && def.notKey !== null && man.key === def.notKey) return false;
  if (def.team && upper(man.team) !== def.team) return false;
  if (def.game && upper(man.game) !== def.game) return false;
  if (def.pos && !def.pos.has(upper(man.pos))) return false;
  return true;
}

/**
 * The rules switched on, held to this build's pool: { rules (compiled), sets (the counted sets, each { keys } or { team, game, pos }, with its `src` set and `words`), off ([{ rule, why }]),
 * dropped ([{ rule, id, name, why }], each man left out of a rule that stays on, or [{ rule, skipped: true, men: [{ id, name, why }] }], an if-then skipped because its IF names
 * men the build cannot pick; droppedNote words each) }.
 * `ctx`: { keyOf(id) the man's DraftKings key or undefined, poolKeys (Set of the keys the build may use, locks included), offWhy(id) the words for why a man is not usable,
 * dropWhy(id) optional: the short reason ("no projection") a man on the slate the build cannot pick is left out of the rule, or null to switch the rule off instead,
 * cannotPlay(id) optional: true when such a man cannot play at all (out, excluded, no projection, not on the slate), so an if-then whose IF names him is skipped,
 * fmt optional: the lineup's format (SHOWDOWN_FORMAT for Showdown) for a group's room, teams and games (Sets of the slate's codes), nameOf(id), manOf(id) the IF man's
 * { team, opp, game } codes for an effect on his teammates, opponents or game, men the build's men for the price and ownership sets, each { key, role (Showdown), pos, price,
 * own }, one entry a seat; such a set is kept as the `seats` it holds, so whoever counts a lineup later needs no figures }. A man `dropWhy` gives a reason for is left out and the rule stays on (he is never in a
 * lineup, so the counts are exact as they are) unless a "require" can then never be met; an if-then whose IF names a man who cannot play is skipped instead (`dropped`,
 * skipped); a rule naming
 * any other unusable man, or a team or game the slate lacks, or one left unmeetable, goes to `off` with the reason, whole.
 * A compiled rule is { id, name, src, cond (null for a group limit), effects: [{ k, lo, hi, src }], boosts: [{ k, f, src }] }; a cond node is { t: "a", k, op, n } | { t: "&"|"|", xs } |
 * { t: "!", x }. A raise or cut's set is counted like any other (so the trim keeps a man and his dominators in the same ones) and `f` is its factor (1.1 for a raise of 10%).
 */
export function compileLineupRules(rules, ctx) {
  const sets = [];
  const byKey = new Map();
  const nameOf = ctx.nameOf ?? plainName;
  const fmt = ctx.fmt ?? CLASSIC_FORMAT;
  const slate = slateScope(ctx.teams, ctx.games); // the teams and games a ready-made sentence is laid over
  // `set`: the effect's own, or the IF man's teammates or opponents as the slate's codes (relSet).
  const effectOn = (e, set) => ({
    k: intern(set, e.set),
    lo: e.op === "atLeast" || e.op === "exactly" ? e.n : 0,
    hi: e.op === "atMost" || e.op === "exactly" ? e.n : e.op === "none" ? 0 : NO_LIMIT,
    src: e,
    ...(e.never ? { never: true } : {}),
  });
  const compileEffect = (e) => effectOn(e, e.set);
  const intern = (set, src = set) => {
    const key = setKeyOf(set, ctx.keyOf);
    if (!byKey.has(key)) {
      byKey.set(key, sets.length);
      sets.push(
        Array.isArray(set.who)
          ? {
              keys: new Set(set.who.map((id) => ctx.keyOf(id)).filter((k) => k !== undefined)),
              role: set.role ?? null,
              ...(set.roles
                ? {
                    roleOf: new Map(
                      Object.entries(set.roles)
                        .map(([id, r]) => [ctx.keyOf(id), r])
                        .filter(([k]) => k !== undefined),
                    ),
                  }
                : {}),
              src,
            }
          : {
              team: set.team ?? null,
              game: set.game ?? null,
              pos: set.pos ? new Set(set.pos) : null,
              notKey: set.notKey ?? null,
              role: set.role ?? null,
              ...(set.price || set.own ? { seats: rangeSeats(set, ctx.men ?? []) } : {}),
              src,
            },
      );
    }
    return byKey.get(key);
  };
  // An effect's set of the IF man's teammates, opponents or game, as a set of the slate's codes (he himself left out); { set } or { why } when his team, opponent or game is unknown.
  const relSet = (set, trigger) => {
    const man = ctx.manOf?.(trigger) ?? null;
    const code = set.rel === "mates" ? man?.team : set.rel === "opps" ? man?.opp : man?.game;
    if (!code) {
      const what = set.rel === "mates" ? "team" : set.rel === "opps" ? "opponent" : "game";
      return { why: `${nameOf(trigger)} has no ${what} on this slate` };
    }
    const where = set.rel === "game" ? { game: code } : { team: code };
    return { set: { ...where, ...(set.pos ? { pos: set.pos } : {}), notKey: ctx.keyOf(trigger) ?? null } };
  };
  const compileCond = (c) => {
    if ("has" in c)
      return { t: "a", k: intern({ who: [c.has], ...(c.role ? { role: c.role } : {}) }), op: "atLeast", n: 1 };
    if ("count" in c) return { t: "a", k: intern(c.count), op: c.op, n: c.n };
    if ("not" in c) return { t: "!", x: compileCond(c.not) };
    return { t: "and" in c ? "&" : "|", xs: (c.and ?? c.or).map(compileCond) };
  };
  const setsOf = (rule) => {
    const out = [];
    const walk = (c) => {
      if (!c) return;
      if ("count" in c) out.push(c.count);
      else if ("not" in c) walk(c.not);
      else if (!("has" in c)) for (const x of c.and ?? c.or) walk(x);
    };
    walk(rule.if);
    for (const e of rule.then) out.push(e.set);
    return out;
  };
  const live = [];
  const off = [];
  const dropped = [];
  for (const rule of rules) {
    if (!rule.on) continue;
    const why = [];
    // A man the build cannot pick (out, excluded, no projection, or not on the slate: `dropWhy` gives the short reason) is left out of the rule's groups, which stay on: he
    // is never in a lineup, so every set naming him counts as if he were not in it. Each one is named in a note.
    const left = [];
    for (const id of namedIds(rule)) {
      const key = ctx.keyOf(id);
      if (key !== undefined && ctx.poolKeys.has(key)) continue;
      const short = ctx.dropWhy?.(id) ?? null;
      if (short) left.push({ id, why: short });
      else why.push(`${nameOf(id)} ${ctx.offWhy(id)}`);
    }
    for (const set of setsOf(rule)) {
      if (set.team && ctx.teams && !ctx.teams.has(set.team)) why.push(`${set.team} is not on this slate`);
      if (set.game && ctx.games && !ctx.games.has(set.game))
        why.push(`${set.game.replace("@", " @ ")} is not on this slate`);
    }
    // An if-then whose IF names a man who cannot play (`cannotPlay`: out, excluded, no projection, not on the slate) is skipped for the build, with or without a NOT: a
    // test on him would otherwise be always false, or under a NOT always true, and a rule set earlier would fire in every lineup on a late scratch (the shared rules
    // design: a rule naming an Out man never misfires). A healthy man the pool leaves out for another reason (an unstarred QB, no ownership figure) stays in the IF.
    const ifIds = new Set(namedIds({ if: rule.if, then: [] }));
    const ifLeft = left.filter((d) => ifIds.has(d.id) && ctx.cannotPlay?.(d.id) === true);
    if (ifLeft.length && !why.length) {
      dropped.push({ rule, skipped: true, men: ifLeft.map((d) => ({ id: d.id, name: nameOf(d.id), why: d.why })) });
      continue;
    }
    const trigger = rule.if ? ruleTrigger(rule.if) : null;
    const placed = []; // each effect with the set it is counted on
    for (const e of rule.then) {
      if (e.set.rel === undefined) placed.push({ set: e.set, e });
      else if (trigger === null) why.push(`its IF does not name one player for ${setWords(e.set, nameOf)}`);
      else {
        const made = relSet(e.set, trigger);
        if (made.why) why.push(made.why);
        else placed.push({ set: made.set, e });
      }
    }
    // A ready-made sentence becomes if-then rules of the one shape, one or two for each team or game of the slate (sentencePieces).
    const pieces = rule.sentence ? sentencePieces(rule.sentence, slate, fmt, ctx.manOf) : null;
    if (pieces && !pieces.length) why.push("no team or game on this slate fits it");
    // A rule off for another reason names the men it could not pick too, as before.
    if (why.length) for (const d of left) why.push(`${nameOf(d.id)} ${ctx.offWhy(d.id)}`);
    else if (left.length) why.push(...unmetWhy(rule, left, nameOf, fmt));
    if (why.length) {
      off.push({ rule, why: joinAnd([...new Set(why)]) });
      continue;
    }
    for (const d of left) dropped.push({ rule, id: d.id, name: nameOf(d.id), why: d.why });
    // A share of lineups or a maximum exposure: every compiled part of the rule carries it, and the build switches them on lineup by lineup (pacedRulesFor).
    const paced =
      rule.share !== undefined || rule.maxExposure !== undefined
        ? { pace: { share: rule.share ?? null, max: rule.maxExposure ?? null } }
        : {};
    const base = { id: rule.id, name: rule.name, src: rule, ...paced };
    if (pieces) {
      for (const p of pieces)
        live.push({ ...base, cond: p.if ? compileCond(p.if) : null, effects: p.then.map(compileEffect), boosts: [] });
      continue;
    }
    const effects = placed.filter(({ e }) => !isBoostOp(e.op)).map(({ set, e }) => effectOn(e, set));
    live.push({
      ...base,
      cond: rule.if ? compileCond(rule.if) : null,
      effects,
      boosts: placed
        .filter(({ e }) => isBoostOp(e.op))
        .map(({ set, e }) => ({
          k: intern(set, e.set),
          f: e.op === "raise" ? 1 + e.pct / 100 : 1 - e.pct / 100,
          src: e,
        })),
    });
    // A maximum exposure (group limits only): once its lineups reach it, the rest must not meet the group, which is this rule, switched on in their place.
    if (rule.maxExposure !== undefined)
      live.push({
        ...base,
        cond: metNode(effects),
        effects: [compileEffect(neverEffect(fmt))],
        boosts: [],
        negation: true,
      });
  }
  return { rules: live, sets, off, dropped };
}

/** The effect no lineup can keep (none of every position), the THEN of a rule whose IF must never hold. */
const neverEffect = (fmt) => ({ set: { pos: [...fmt.positions] }, op: "none", never: true });

/** A compiled IF that holds when every compiled effect is met (its count within its least and most), for a group limit's maximum exposure. */
function metNode(effects) {
  const tests = [];
  for (const e of effects) {
    if (e.lo > 0) tests.push({ t: "a", k: e.k, op: "atLeast", n: e.lo });
    if (e.hi < NO_LIMIT) tests.push({ t: "a", k: e.k, op: "atMost", n: e.hi });
  }
  return tests.length === 1 ? tests[0] : { t: "&", xs: tests };
}

/** The slate's teams (sorted), each team's opponent and each game once, read from the codes the engine passes (`teams`, `games`; Showdown passes its game both ways). */
function slateScope(teams, games) {
  const list = [];
  const pairs = new Set();
  const oppOf = new Map();
  for (const g of games ?? []) {
    const [a, b] = String(g).split("@");
    if (!a || !b) continue;
    const pair = [a, b].sort().join("|");
    if (pairs.has(pair)) continue;
    pairs.add(pair);
    list.push(String(g));
    oppOf.set(a, b);
    oppOf.set(b, a);
  }
  return { teams: [...(teams ?? [])].sort(), oppOf, games: list };
}

/**
 * A ready-made sentence as rules of the one shape ([{ if, then }], canonical sets of teams, games and positions), for the slate in `scope` (slateScope). A man counts for his own
 * stack only once: where the stacked positions hold his own ("every WR with at least 1 WR from the same team"), his team's count must be one more, so the positions he may hold are
 * split into those inside the stacked set and those outside it. "Every" is one rule per team (or game) and split; "one" is a single rule whose IF, "no team (or game) has such a
 * stack", must never hold. A limit is a group limit per team (or game) whose IF is "not paired"; a pairing a team can never have (an opposing one with no opponent) is never met.
 * A player limit is its picked group's limit (pickPieces; `manOf(id)` gives each man's team for "except in stacks").
 */
export function sentencePieces(s, scope, fmt = CLASSIC_FORMAT, manOf = null) {
  if (s.kind === "pick") return pickPieces(s, fmt, manOf);
  const count = (set, op, n) => ({ count: set, op, n });
  const meets = (set, op, n) =>
    op === "exactly" ? { and: [count(set, "atLeast", n), count(set, "atMost", n)] } : count(set, op, n);
  const pieces = [];
  if (s.kind === "stack") {
    const units =
      s.side === "game"
        ? scope.games.map((game) => ({ subj: (pos) => ({ pos, game }), target: { pos: s.with, game } }))
        : scope.teams
            .filter((team) => s.side === "team" || scope.oppOf.has(team))
            .map((team) => ({
              subj: (pos) => ({ pos, team }),
              target: { pos: s.with, team: s.side === "team" ? team : scope.oppOf.get(team) },
            }));
    const inside = s.pos.filter((p) => s.with.includes(p));
    const outside = s.pos.filter((p) => !s.with.includes(p));
    const parts =
      s.side === "opp"
        ? [[s.pos, 0]]
        : [
            [inside, 1],
            [outside, 0],
          ];
    const any = [];
    for (const u of units)
      for (const [pos, self] of parts) {
        if (!pos.length) continue;
        const has = count(u.subj(pos), "atLeast", 1);
        if (s.every) pieces.push({ if: has, then: [{ set: u.target, op: s.op, n: s.n + self }] });
        else any.push({ and: [has, meets(u.target, s.op, s.n + self)] });
      }
    if (!s.every && any.length) pieces.push({ if: { not: { or: any } }, then: [neverEffect(fmt)] });
    return pieces;
  }
  const units =
    s.side === "game"
      ? scope.games.map((game) => ({ limited: { pos: s.pos, game }, pairedSet: (u) => ({ pos: u.pos, game }) }))
      : scope.teams.map((team) => ({
          limited: { pos: s.pos, team },
          pairedSet: (u) =>
            u.side === "opp"
              ? scope.oppOf.has(team)
                ? { pos: u.pos, team: scope.oppOf.get(team) }
                : null
              : { pos: u.pos, team },
        }));
  for (const u of units) {
    const sets = s.unless.map(u.pairedSet);
    const tests = sets.filter(Boolean).map((set) => count(set, "atLeast", 1));
    // Paired: any of the pairings (or all of them); a pairing this team can never have counts as not met.
    const never = s.join === "and" ? tests.length < sets.length : false;
    const cond = !tests.length || never ? null : { not: tests.length === 1 ? tests[0] : { [s.join]: tests } };
    pieces.push({ if: cond, then: [{ set: u.limited, op: "atMost", n: s.n }] });
  }
  return pieces;
}

/**
 * A player limit as rules of the one shape. Plain, or "at least" and "exactly": the group limit on the picked men. "At most n, except in stacks": a man whose own team's QB is
 * in the lineup does not count, so the men whose QB is absent are held to n. Written as group limits on the existing counts: for each way the lineup's QBs can leave a set S of
 * the picked men's teams without their QB, "IF no QB of S is in, THEN at most n of the men of S" (a man whose team is not known always counts). The one S that is exactly the
 * teams whose QB is absent asks the rule itself; a smaller S only asks part of it. Only the S a lineup can leave are written: the other teams, those whose QB is in, number at
 * most the QBs a lineup holds (one in classic). A limit no lineup can break (no more men than n) is left out, and when every one is, the plain limit stands for the rule.
 */
function pickPieces(s, fmt, manOf) {
  const plain = [{ if: null, then: [{ set: { who: s.who }, op: s.op, n: s.n }] }];
  if (!s.stack || s.op !== "atMost") return plain;
  const byTeam = new Map();
  const always = [];
  for (const id of s.who) {
    const team = upper(manOf?.(id)?.team);
    if (!team) always.push(id);
    else byTeam.set(team, [...(byTeam.get(team) ?? []), id]);
  }
  const teams = [...byTeam.keys()].sort();
  const qbRoom = Math.min(teams.length, fmt.roles ? fmt.size : POS_MAX.QB);
  const qbIn = (team) => ({ count: { team, pos: ["QB"] }, op: "atLeast", n: 1 });
  const pieces = [];
  // Every set of teams whose QB is in, from none up to the QBs a lineup can hold; the rest are S.
  const walk = (from, inTeams) => {
    const absent = teams.filter((t) => !inTeams.includes(t));
    const men = [...always, ...absent.flatMap((t) => byTeam.get(t))];
    if (men.length > s.n) {
      const tests = absent.map(qbIn);
      const cond = !tests.length ? null : { not: tests.length === 1 ? tests[0] : { or: tests } };
      pieces.push({ if: cond, then: [{ set: { who: men }, op: "atMost", n: s.n }] });
    }
    if (inTeams.length >= qbRoom) return;
    for (let i = from; i < teams.length; i++) walk(i + 1, [...inTeams, teams[i]]);
  };
  walk(0, []);
  return pieces.length ? pieces : plain;
}

/**
 * Why a rule can no longer be met once the men in `left` ([{ id, why }], the build cannot pick them) are left out of its groups: one sentence for each "require at least" or
 * "require exactly" whose picked group no longer holds enough of the men still in it (`fmt`: the lineup's format, for a Showdown group's seats), none when it still can.
 */
function unmetWhy(rule, left, nameOf, fmt) {
  const leftIds = new Set(left.map((d) => d.id));
  const out = [];
  // A player limit's "at least" or "exactly" is its picked group's, the same as a group limit's.
  const pick =
    rule.sentence?.kind === "pick"
      ? [{ set: { who: rule.sentence.who }, op: rule.sentence.op, n: rule.sentence.n }]
      : [];
  for (const e of [...rule.then, ...pick]) {
    if (!Array.isArray(e.set.who) || !(e.op === "atLeast" || e.op === "exactly") || !(e.n > 0)) continue;
    if (!e.set.who.some((id) => leftIds.has(id))) continue;
    const rest = { ...e.set, who: e.set.who.filter((id) => !leftIds.has(id)) };
    const room = rest.who.length ? setCapacity(rest, fmt) : 0;
    if (room >= e.n) continue;
    const gone = left.filter((d) => e.set.who.includes(d.id)).map((d) => `${nameOf(d.id)} (${d.why})`);
    const ask = rest.who.length
      ? `"${effectWords({ ...e, set: rest }, nameOf)}"`
      : `"${OP_WORD[e.op]} ${e.n}" of its group (nobody is left in it)`;
    out.push(`${joinAnd(gone)} ${gone.length === 1 ? "is" : "are"} left out, so ${ask} can never be met`);
  }
  return out;
}

/**
 * The note naming a man left out of a rule that stays on (compileLineupRules' `dropped`): "Saquon Barkley left out of "Giants stack": no projection."; or, for an if-then
 * skipped because its IF names a man the build cannot pick: ""Giants stack" skipped: its IF names Saquon Barkley (listed out)."
 */
export function droppedNote(d) {
  if (d.skipped) return `"${d.rule.name}" skipped: its IF names ${joinAnd(d.men.map((m) => `${m.name} (${m.why})`))}.`;
  return `${d.name} left out of "${d.rule.name}": ${d.why}.`;
}

/**
 * The note saying how many of the build's `men` (compileLineupRules' `men`, the pool's only) an ownership set of the compiled `sets` leaves out because they have no ownership figure,
 * or null when there is no such set or everyone it could hold has one. Only men the sets could otherwise hold (their positions and seat) are counted; Showdown says each seat.
 */
export function noOwnNote(sets, men, fmt = CLASSIC_FORMAT) {
  const owned = sets.filter((d) => d.src.own !== undefined);
  const could = men.filter((m) =>
    owned.some((d) => (!d.role || d.role === m.role) && (!d.pos || d.pos.has(upper(m.pos)))),
  );
  const bare = could.filter((m) => ownOf(m) === null);
  if (!bare.length) return null;
  const tail = "so no ownership group in your rules counts them (missing is not zero).";
  if (!fmt.roles)
    return `${bare.length} of ${could.length} players ${bare.length === 1 ? "has" : "have"} no ownership figure, ${tail}`;
  const seats = RULE_ROLES.map((r) => [bare.filter((m) => m.role === r).length, ROLE_WORD[r]]).filter(([n]) => n);
  return `Players with no ownership figure: ${joinAnd(seats.map(([n, w]) => `${n} ${w}`))}, ${tail}`;
}

/** The man's membership flags (0 or 1 per counted set), for the engine to count with. */
export function lrMembership(sets, man) {
  const out = new Uint8Array(sets.length);
  for (let k = 0; k < sets.length; k++) out[k] = inCompiledSet(sets[k], man) ? 1 : 0;
  return out;
}

/**
 * A compiled IF on the counts `N` (men placed in each set): 1 true, 0 false, -1 not known yet. `done`: the lineup is full, so every test is known. Counts only grow as men are
 * added, so an "at least" met stays met and an "at most" passed stays passed: a 1 or a 0 found on part of a lineup holds for every way of finishing it. An "exactly" passed is
 * false for good, but one just met may still be passed, so it is true only on a full lineup.
 */
export function tri(node, N, done) {
  if (node.t === "a") {
    const v = N[node.k];
    if (node.op === "atLeast") return v >= node.n ? 1 : done ? 0 : -1;
    if (v > node.n) return 0;
    if (!done) return -1;
    return node.op === "exactly" && v < node.n ? 0 : 1;
  }
  if (node.t === "!") {
    const x = tri(node.x, N, done);
    return x === -1 ? -1 : 1 - x;
  }
  let unknown = false;
  const stop = node.t === "&" ? 0 : 1;
  for (const x of node.xs) {
    const v = tri(x, N, done);
    if (v === stop) return stop;
    if (v === -1) unknown = true;
  }
  return unknown ? -1 : 1 - stop;
}

/**
 * The index of the first rule the counts `N` break, or -1. On part of a lineup (`done` false) only what no finish can mend counts: an IF already sure to hold with an effect's
 * set already past its most. On a full lineup (`done` true) every rule whose IF holds must have each effect's count within its least and most.
 */
export function brokenRule(rules, N, done) {
  for (let i = 0; i < rules.length; i++) {
    const r = rules[i];
    if (r.cond && tri(r.cond, N, done) !== 1) continue;
    for (const e of r.effects) {
      const v = N[e.k];
      if (v > e.hi || (done && v < e.lo)) return i;
    }
  }
  return -1;
}

/** The counts of men of each set among `men` (each with its `inLr` flags; a man without them counts in none). */
export function lrCounts(setCount, men) {
  const N = new Int16Array(Math.max(1, setCount));
  for (const m of men) if (m?.inLr) for (let k = 0; k < setCount; k++) N[k] += m.inLr[k];
  return N;
}

// ---------------------------------------------------------------------------------------------------------------
// Raises and cuts (stage two): for the scoring of one lineup only, never an edit to the player list
// ---------------------------------------------------------------------------------------------------------------

/** True when some compiled rule raises or cuts. */
export const hasBoosts = (rules) => rules.some((r) => r.boosts?.length > 0);

/** The most a man's figure can be multiplied by in any lineup (every raise whose set holds him, multiplied; a cut only lowers it), or null when no raise or cut can reach him. */
export function boostCeiling(rules, man) {
  let most = 1;
  let touched = false;
  for (const r of rules)
    for (const b of r.boosts ?? []) {
      if (man.inLr?.[b.k] !== 1) continue;
      touched = true;
      if (b.f > 1) most *= b.f;
    }
  return touched ? most : null;
}

/**
 * The search's upper bound for the figure (whole millionths) of a man a raise or cut can reach: his figure with every raise on, or 0 for a figure at or below zero (a raised or cut
 * figure is never below zero), plus one unit so float rounding never cuts a tie. Every lineup scores him at or under it, so the bound tables built on it stay upper bounds.
 */
export function boostBound(score, most) {
  return score > 0 ? Math.round(score * most) + 1 : 1;
}

/** The rules whose raises or cuts fire on a full lineup's counts `N`, in the order listed; null for none. */
function firedBoosts(rules, N) {
  let fired = null;
  for (const r of rules) {
    if (!r.boosts?.length || (r.cond && tri(r.cond, N, true) !== 1)) continue;
    (fired ??= []).push(r);
  }
  return fired;
}

/** The man's factor from the fired rules, multiplied in the order listed, or null when none reaches him. */
function manFactor(fired, m) {
  let f = 1;
  let hit = false;
  for (const r of fired)
    for (const b of r.boosts)
      if (m.inLr?.[b.k] === 1) {
        f *= b.f;
        hit = true;
      }
  return hit ? f : null;
}

/**
 * A full lineup's exact total with its raises and cuts: each man's `valueOf(m)` times his factor (never below zero), or as it is when no fired rule reaches him. `whole`: the
 * search's whole millionths, each man rounded; otherwise points as they are. `N`: the lineup's counts (lrCounts).
 */
export function boostedTotal(rules, N, men, valueOf, whole = true) {
  const fired = firedBoosts(rules, N);
  let total = 0;
  for (const m of men) {
    const v = valueOf(m);
    const f = fired === null ? null : manFactor(fired, m);
    total += f === null ? v : whole ? Math.max(0, Math.round(v * f)) : Math.max(0, v * f);
  }
  return total;
}

/** The names of the rules whose raise or cut changed a man of this full lineup, in the order listed (the card names them). */
export function boostRulesFired(rules, N, men) {
  const fired = firedBoosts(rules, N);
  if (fired === null) return [];
  return fired.filter((r) => men.some((m) => r.boosts.some((b) => m.inLr?.[b.k] === 1))).map((r) => r.name);
}

const POS_ORDER = Object.freeze(["QB", "RB", "WR", "TE", "DST"]);

/**
 * How many more men of each set can still join the locked men: `reachOf(k)`. Only an unlocked man of the pool whose position still has a slot counts (the locks may have filled
 * his position, or the FLEX room RB, WR and TE share), and no more than the slots left at each position, the FLEX room and the nine.
 */
function joinRoom(setCount, locked, pool, lockedKeys) {
  const L = { QB: 0, RB: 0, WR: 0, TE: 0, DST: 0 };
  for (const m of locked) if (m.pos in L) L[m.pos]++;
  const flexLeft = Math.max(0, FLEX_MEN - L.RB - L.WR - L.TE);
  const room = {};
  for (const p of POS_ORDER) {
    const own = Math.max(0, POS_MAX[p] - L[p]);
    room[p] = p === "QB" || p === "DST" ? own : Math.min(own, flexLeft);
  }
  const free = Math.max(0, LINEUP_SIZE - locked.length);
  const cache = new Map();
  return (k) => {
    if (cache.has(k)) return cache.get(k);
    const open = { QB: 0, RB: 0, WR: 0, TE: 0, DST: 0 };
    for (const m of pool) if (!lockedKeys.has(m.key) && m.inLr?.[k] === 1 && m.pos in open) open[m.pos]++;
    const take = (p) => Math.min(room[p], open[p]);
    const flex = Math.min(flexLeft, take("RB") + take("WR") + take("TE"));
    const n = Math.min(free, take("QB") + take("DST") + flex);
    cache.set(k, n);
    return n;
  };
}

/**
 * A compiled IF judged on the locked men, knowing how many more of each set can still join (`reachOf`): an "at least" that cannot be reached is false, an "at most" that cannot
 * be passed is true, and an "exactly" is false when passed or out of reach and true when met with nobody left to join, so a set nobody can still join is final. 1 sure, 0
 * impossible, -1 open. `reachOf` may overstate (an upper bound): the answer is then open more often, never wrong.
 */
export function triReach(node, N, reachOf) {
  if (node.t === "a") {
    const v = N[node.k];
    const most = v + reachOf(node.k);
    if (node.op === "atLeast") return v >= node.n ? 1 : most < node.n ? 0 : -1;
    if (v > node.n || (node.op === "exactly" && most < node.n)) return 0;
    if (most > node.n) return -1;
    return node.op === "exactly" && v < node.n ? -1 : 1;
  }
  if (node.t === "!") {
    const x = triReach(node.x, N, reachOf);
    return x === -1 ? -1 : 1 - x;
  }
  let unknown = false;
  const stop = node.t === "&" ? 0 : 1;
  for (const x of node.xs) {
    const v = triReach(x, N, reachOf);
    if (v === stop) return stop;
    if (v === -1) unknown = true;
  }
  return unknown ? -1 : 1 - stop;
}

/**
 * His locks win over a rule (Adam's standing word: the app never stops him): for each rule whose IF the locked men already make sure (counting the sets nobody else can still
 * join as final, so a rule the locks make unavoidable is caught too), an effect's most that they pass is raised to
 * their count, and an effect's least that the pool cannot reach (his excludes and the slots his locks leave) is lowered to what can be reached; a note for each. `locked`: the
 * locked men (Min % men are not locks: they bend instead), `pool`: every man the build may use, locks included, each with `inLr`. Returns { rules (same order), notes }.
 * `opts` (Showdown, showdown-rules.js): { reachOf(k) the most men of set k that can still join his locked men, an upper bound; fmt the lineup's format for a set's room }.
 * Absent, classic's positions and slots count the room, as always.
 */
export function liftLineupRules(rules, sets, locked, pool, nameOf = plainName, opts = {}) {
  const N = lrCounts(sets.length, locked);
  const lockedKeys = new Set(locked.map((m) => m.key));
  const reachOf = opts.reachOf ?? joinRoom(sets.length, locked, pool, lockedKeys);
  const fmt = opts.fmt ?? CLASSIC_FORMAT;
  const notes = [];
  const out = rules.map((r) => {
    if (r.cond && triReach(r.cond, N, reachOf) !== 1) return r;
    // A rule whose IF must never hold (a "stack one" sentence, a maximum exposure reached) that his locks and excludes make sure: they win, and it is off for these lineups.
    if (r.effects.some((e) => e.never)) {
      notes.push(
        r.negation
          ? `The rule "${r.name}": your locks put its group in every lineup, so its maximum exposure cannot hold; your locks win.`
          : `The rule "${r.name}" cannot be met with your locks and excludes; they win, so it is off for these lineups.`,
      );
      return { ...r, effects: r.effects.filter((e) => !e.never) };
    }
    let changed = false;
    const trigger = ruleTrigger(r.src?.if); // so the IF man's teammates or opponents are said by his name
    const effects = r.effects.map((e) => {
      const have = N[e.k];
      const words = `"${effectWords(e.src, nameOf, trigger)}"`;
      if (have > e.hi) {
        changed = true;
        notes.push(
          `The rule "${r.name}": ${have} locked ${have === 1 ? "player is" : "players are"} ${setWords(sets[e.k].src, nameOf, trigger)}, past ${words}; your locks win, so it allows ${have} in these lineups.`,
        );
        return { ...e, hi: have };
      }
      if (e.lo > have) {
        const reach = Math.min(setCapacity(sets[e.k].src, fmt), have + reachOf(e.k));
        if (reach < e.lo) {
          changed = true;
          notes.push(
            `The rule "${r.name}": only ${reach} of ${setWords(sets[e.k].src, nameOf, trigger)} can be in a lineup with your locks and excludes, past ${words}; your locks and excludes win, so it asks for ${reach} in these lineups.`,
          );
          return { ...e, lo: reach };
        }
      }
      return e;
    });
    return changed ? { ...r, effects } : r;
  });
  return { rules: out, notes };
}

/**
 * Whether part of a lineup can still be finished keeping every rule: false when a rule whose IF the men placed already make sure (triReach, with `reachOf(k)` the most men of
 * set k that can still join, an upper bound) has an effect past its most, or a least that the men still to come cannot reach. An IF not yet sure never cuts, so a search that
 * cuts on a false here never loses a lineup that keeps the rules. Showdown's search gate (showdown.js stacksGate) cuts with it; the finished lineup is judged by brokenRule.
 */
export function rulesCanHold(rules, N, reachOf) {
  for (const r of rules) {
    if (r.cond && triReach(r.cond, N, reachOf) !== 1) continue;
    for (const e of r.effects) {
      const v = N[e.k];
      if (v > e.hi || v + reachOf(e.k) < e.lo) return false;
    }
  }
  return true;
}

/** The set indexes some effect asks at least one man of, for the engine's reach checks. */
export const leastSets = (rules) => [
  ...new Set(rules.flatMap((r) => r.effects.filter((e) => e.lo > 0).map((e) => e.k))),
];

/** The note after a build: how many of the `counts` (one per lineup made) each rule's IF held in, and which held in none. Null when no rule or no lineup. */
export function touchedNote(rules, counts) {
  if (!rules.length || !counts.length) return null;
  const L = counts.length;
  const parts = rules.map((r) => {
    const held = r.cond ? counts.filter((N) => tri(r.cond, N, true) === 1).length : L;
    if (!r.cond) return `"${r.name}" held in all ${L}`;
    return held ? `"${r.name}" fired in ${held} of ${L}` : `"${r.name}" touched none (its IF never held)`;
  });
  return `Group limits and if-then rules over these ${L} lineup${L === 1 ? "" : "s"}: ${parts.join("; ")}.`;
}

// ---------------------------------------------------------------------------------------------------------------
// Share of lineups and maximum exposure (stage three): switched on lineup by lineup as the build goes
// ---------------------------------------------------------------------------------------------------------------

/** True for a compiled rule held to a share of the lineups or a maximum exposure: it is not in every lineup's search, the build switches it on when due (pacedRulesFor). */
export const isPaced = (r) => r.pace !== undefined;

/**
 * True for the compiled part of a 0% maximum exposure that keeps a lineup from meeting its group: a 0% maximum is a forbid in every lineup, so a single-lineup tool (Swaps,
 * Fill the rest, the hint) keeps it while it leaves every other share and maximum to Build.
 */
export const isForbid = (r) => Boolean(r.negation) && r.pace?.max === 0;

/**
 * The running count for each paced rule of a build of `count` lineups, by rule id: { id, name, share, max, maxK (the most lineups that may meet it, rounded up as every Max % is),
 * made, fired (lineups its IF held in), kept (of those, the ones that kept it), missed (lineups that could not keep it when it was due), impossible (switched off for the rest of
 * the build: no lineup kept it even on its own, giveWayDue) }.
 */
export function paceTracker(rules, count) {
  const track = new Map();
  for (const r of rules) {
    if (!r.pace || track.has(r.id)) continue;
    const { share, max } = r.pace;
    track.set(r.id, {
      id: r.id,
      name: r.name,
      share,
      max,
      count,
      maxK: max === null ? null : Math.ceil((max * count) / 100 - 1e-9),
      made: 0,
      fired: 0,
      kept: 0,
      missed: 0,
      impossible: false,
    });
  }
  return track;
}

/**
 * The paced rules the next lineup must keep: a share rule when, were its IF to hold in this lineup and the rule not be kept, the lineups keeping it would fall under its share of
 * those its IF held in (so it is kept in at least that share, rounded down as every Min % is, and the lineups it is not needed in are left free); a maximum exposure's "must not
 * meet the group" once the lineups meeting it have reached the most allowed.
 */
export function pacedRulesFor(rules, track) {
  return rules.filter((r) => {
    const t = track.get(r.id);
    // A rule no lineup could keep even on its own is switched off for the rest of the build (giveWayDue's `impossible`): trying it again would cost every lineup a failed search.
    if (!t || t.impossible) return false;
    if (r.negation) return t.maxK !== null && t.kept >= t.maxK;
    return t.share !== null && t.kept < Math.floor((t.share * (t.fired + 1)) / 100 + 1e-9);
  });
}

/**
 * A lineup's due paced rules given way to when no lineup keeps them all, one rule at a time rather than all at once, so one rule that cannot be kept never takes the others with it.
 * `run(ids)` searches the lineup with only the due rules whose id is in `ids` (none: the lineup's own settings, with whatever the engine does when those fail) and returns what
 * `resultOf` reads a { best, timedOut } from. The lineup is searched first with none of them; when that finds one, each rule is added back in turn, maximum exposures first (a
 * cap given up costs more than a share paced over the rest of the build), and stays while a lineup still keeps it. A rule no lineup keeps even on its own (tried alone when it
 * failed beside others) is named in `impossible`, so the caller switches it off for the rest of the build. Returns { result: the last run that found a lineup (or the failed or
 * timed-out run), kept: the ids kept, left: the ids left out, impossible: the ids left out that failed alone }.
 */
export function giveWayDue(due, run, resultOf = (x) => x) {
  const order = [];
  for (const r of due) if (r.negation && !order.includes(r.id)) order.push(r.id);
  for (const r of due) if (!order.includes(r.id)) order.push(r.id);
  const kept = [];
  const impossible = [];
  const leftOut = () => order.filter((id) => !kept.includes(id));
  let result = run(new Set());
  if (!resultOf(result).best) return { result, kept, left: leftOut(), impossible };
  for (const id of order) {
    const tried = run(new Set([...kept, id]));
    if (resultOf(tried).timedOut) return { result: tried, kept, left: leftOut(), impossible };
    if (resultOf(tried).best) {
      kept.push(id);
      result = tried;
      continue;
    }
    if (!kept.length) {
      impossible.push(id);
      continue;
    }
    const alone = run(new Set([id]));
    if (resultOf(alone).timedOut) return { result: alone, kept, left: leftOut(), impossible };
    if (!resultOf(alone).best) impossible.push(id);
  }
  return { result, kept, left: leftOut(), impossible };
}

/** Counts a made lineup (`N`: its counts) for each paced rule: its IF held (a group limit's always does) and, if so, whether every part of the rule was kept. */
export function recordPaced(rules, track, N) {
  const seen = new Map();
  for (const r of rules) {
    if (!r.pace || r.negation || !track.has(r.id)) continue;
    const s = seen.get(r.id) ?? { fired: false, broken: false };
    const holds = !r.cond || tri(r.cond, N, true) === 1;
    // A part whose IF must never hold (a "stack one" sentence) applies in every lineup and is broken when its IF holds.
    if (holds || r.effects.some((e) => e.never)) s.fired = true;
    if (holds && r.effects.some((e) => N[e.k] < e.lo || N[e.k] > e.hi)) s.broken = true;
    seen.set(r.id, s);
  }
  for (const [id, s] of seen) {
    const t = track.get(id);
    t.made++;
    if (!s.fired) continue;
    t.fired++;
    if (!s.broken) t.kept++;
  }
}

/** The after-build sentence for a rule switched off as impossible (pacedNotes), and the editor's hover on that rule's header says the same. */
export const impossibleWords = (name) =>
  `The rule "${name}" was switched off as impossible: no lineup could keep it even on its own with your other settings, so the rest of this build was made without it.`;

/** The ids of the paced rules a build switched off as impossible, in the order listed, for the editor to mark (none: an empty list). */
export const impossibleIds = (track) => (track ? [...track.values()].filter((t) => t.impossible).map((t) => t.id) : []);

/** The notes after a build for each paced rule that fell short of its share or went past its maximum exposure, with why; none when every one held. */
export function pacedNotes(track) {
  const out = [];
  const missedWords = (t) =>
    t.missed
      ? `${t.missed} lineup${t.missed === 1 ? "" : "s"} could not keep it with your other settings, so ${t.missed === 1 ? "it was" : "they were"} made without it`
      : "your locks and other settings left no room for more";
  for (const t of track.values()) {
    // Switched off as impossible: said once, in place of the shortfall it caused.
    if (t.impossible) {
      out.push(impossibleWords(t.name));
      continue;
    }
    // A share that rounds down to no lineup of the build is never due (pacedRulesFor), as a Min % under one lineup forces nothing; said the same way.
    if (t.share !== null && Math.floor((t.share * t.count) / 100 + 1e-9) < 1)
      out.push(
        `The rule "${t.name}"'s share of lineups of ${t.share}% is under one lineup of ${t.count}, so it forces nothing.`,
      );
    else if (t.share !== null) {
      const need = Math.floor((t.share * t.fired) / 100 + 1e-9);
      if (t.kept < need)
        out.push(
          `The rule "${t.name}" held in ${t.kept} of the ${t.fired} lineups it applies to, short of its ${t.share}% (${need}): ${missedWords(t)}.`,
        );
    }
    if (t.max !== null && t.kept > t.maxK)
      out.push(
        `The rule "${t.name}" was met in ${t.kept} of ${t.made} lineups, past its maximum exposure of ${t.max}% (${t.maxK}): ${missedWords(t)}.`,
      );
  }
  return out;
}

/**
 * Which rules collide, when no lineup can be made: `probe(ids)` answers whether a lineup exists with only those rules on (true, false, or null when the check ran out of room).
 * Null when the rules are not the cause (no lineup even with none on, or that is unknown). Otherwise each rule is left out in turn and stays out while the rest still fail, so every
 * rule named is needed for the failure: leaving any one of them out lets a lineup through. An unknown answer keeps the rule in.
 */
export function collidingRules(ids, probe) {
  if (!ids.length || probe([]) !== true) return null;
  let keep = [...ids];
  for (const id of ids) {
    const without = keep.filter((x) => x !== id);
    if (probe(without) === false) keep = without;
  }
  return keep.length ? keep : null;
}

export { joinAnd as joinRuleWords };
