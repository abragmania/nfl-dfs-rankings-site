// Group limits and if-then rules for the classic GPP Optimizer (Adam 2:13 PM 12-24, the shared NBA and NFL design: claude-rules handoff optimizer-rules-spec-2026-12-24.md, stage one).
// One rule shape for both kinds, close to Showdown's lineup-rules.js ({ id, on, if, then }) so one later step can share them:
//   { id, name, on, if: null | Cond, then: [Effect, ...] }     a rule with no IF is a group limit: its effects hold in every lineup
//   Set:    { who: [ids] } picked men, or { team }, { game }, { pos: [..] }, { pos, team }, { pos, game }
//           Showdown only (validateLineupRules' showdown option): any of these with role "cpt" or "flex", the men held to that seat; { role } alone is everyone in it;
//           a picked set may instead hold each man to his own seat, { who, roles: { id: "cpt" | "flex" } }, a man with none counting at either (Adam 8:22 PM 12-24)
//   Cond:   { has: id }                     the man is in the lineup; Showdown only: { has: id, role } the man is at Captain or at FLEX
//           { count: Set, op, n }           at least or at most n men of the set are in the lineup (a team or a game "has n men" is a team or game set)
//           { and: [Cond..] } | { or: [Cond..] } | { not: Cond }, nested
//   Effect: { set: Set, op: "atLeast"|"atMost"|"exactly", n } or { set: Set, op: "none" } (forbid the set)
//           { set: BoostSet, op: "raise"|"cut", pct }   stage two: the set's projections raised or cut by pct percent, for the scoring of a lineup the IF holds in only
//   BoostSet: any Set, or { rel: "mates"|"opps"|"game", pos? } the IF's one named man's teammates, his opponents or the men of his game (he himself never in it), only when the
//           IF names exactly one man (ruleTrigger)
// Every rule is hard: the engine holds it inside its exact search (multi-search.js), so the lineups it returns are still the best ones that keep every rule.
// A raise or cut never edits the player list: the search bounds each man by his largest possible raised figure (boostCeiling, boostBound) and scores each complete lineup exactly with
// the raises and cuts its own men fire (boostedTotal), so the lineups it returns are the best on those scores. Several on one man multiply in the order the rules are listed; a man's
// raised or cut figure is never below zero.
// A man on the slate the build cannot pick (out, excluded, no projection) is left out of the rule, which stays on, and named in a note; the rule is off for that build, with a
// note, only when that leaves a "require" it can never meet, or when it names a man or a team or game the slate lacks; never dropped silently and never a refusal; his locks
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
const COND_OPS = Object.freeze(["atLeast", "atMost"]);
export const EFFECT_OPS = Object.freeze(["atLeast", "atMost", "exactly", "none"]);
export const BOOST_OPS = Object.freeze(["raise", "cut"]);
export const BOOST_MAX = Object.freeze({ raise: 200, cut: 100 }); // the most percent a raise or a cut may be (Adam 2:13 PM 12-24 via the rules repo)
export const REL_KINDS = Object.freeze(["mates", "opps", "game"]);
const OP_WORD = Object.freeze({ atLeast: "at least", atMost: "at most", exactly: "exactly" });
const SET_FIELDS = Object.freeze(["who", "team", "game", "pos"]);
const isBoostOp = (op) => BOOST_OPS.includes(op);
const RULE_FIELDS = Object.freeze(["id", "name", "on", "if", "then"]);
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
 * One set checked: { set } (canonical) or { error }. `draft`: the page's unfinished rule, where no man is picked yet. `rel`: a raise or cut's set, which may also be the IF man's
 * teammates, opponents or game ({ rel, pos? }).
 */
function readSet(raw, label, draft, rel = false, fmt = CLASSIC_FORMAT) {
  if (!isObj(raw)) return fail(`${label} needs a set of players.`);
  if (raw.rel !== undefined) {
    if (!rel) return fail(`${label}: the IF player's teammates, opponents or game can only be raised or cut.`);
    const extraRel = Object.keys(raw).find((k) => k !== "rel" && k !== "pos");
    if (extraRel !== undefined) return fail(`${label} has an unknown field: ${extraRel}.`);
    if (!REL_KINDS.includes(raw.rel))
      return fail(`${label} must be the IF player's teammates, opponents or game: ${String(raw.rel)} is none of them.`);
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
      return fail(`${label} mixes picked players with a team, game or position; use one or the other.`);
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
  if (raw.pos !== undefined) {
    const read = readPos(raw.pos, label, fmt);
    if (read.error) return read;
    set.pos = read.pos;
  }
  // A seat alone is a set too ("anyone at Captain").
  if (!set.team && !set.game && !set.pos && !role)
    return fail(`${label} needs picked players, a team, a game or a position.`);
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
    const set = readSet(raw.count, `${label}'s IF`, draft, false, fmt);
    if (set.error) return set;
    if (!COND_OPS.includes(raw.op)) return fail(`${label}'s IF test must say at least or at most.`);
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
  const set = readSet(raw.set, `${label}'s THEN`, draft, false, fmt);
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
  const set = readSet(raw.set, `${label}'s THEN`, draft, true, fmt);
  if (set.error) return set;
  return { effect: { set: set.set, op: raw.op, pct: raw.pct } };
}

/**
 * The IF's one named man (the "trigger" a raise or cut of his teammates, opponents or game is read from): the one man an "is in the lineup" test names outside any "not"; when no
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
      `${label} ${relative.op}s ${setWords(relative.set)}, but its IF does not name one player for them to be read from.`,
    );
  return { rule: { id, name, on, if: cond, then } };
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
  return [...out];
}

// ---------------------------------------------------------------------------------------------------------------
// Words
// ---------------------------------------------------------------------------------------------------------------

const plainName = (id) => `player ${id}`;

/**
 * The set in words: "Allen, Diggs and Cook", "KC players", "KC WR/TE", "players in BUF @ KC", "WR"; a raise or cut's "Allen's teammates", "Allen's opposing WR", "TE in Allen's game"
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
  return pos ?? "players"; // a seat alone (Showdown): "players at Captain"
}

/** The IF in words: "Allen is in the lineup and not (at least 2 of KC players)". */
export function condWords(cond, nameOf = plainName, top = true) {
  if ("has" in cond)
    return `${cond.has === null ? "(pick a player)" : nameOf(cond.has)} is ${cond.role ? ROLE_WORD[cond.role] : "in the lineup"}`;
  if ("count" in cond) return `${OP_WORD[cond.op]} ${cond.n} of ${setWords(cond.count, nameOf)}`;
  if ("not" in cond) return `not (${condWords(cond.not, nameOf, true)})`;
  const join = "and" in cond ? " and " : " or ";
  const parts = (cond.and ?? cond.or).map((x) => condWords(x, nameOf, false));
  const text = parts.join(join);
  return top || parts.length === 1 ? text : `(${text})`;
}

/** One THEN part in words: "at least 2 of KC WR", "none of Allen and Diggs", "raise Allen's teammates by 10%". `trigger`: as setWords. */
export function effectWords(effect, nameOf = plainName, trigger = null) {
  if (isBoostOp(effect.op)) return `${effect.op} ${setWords(effect.set, nameOf, trigger)} by ${effect.pct}%`;
  if (effect.op === "none") return `none of ${setWords(effect.set, nameOf)}`;
  return `${OP_WORD[effect.op]} ${effect.n} of ${setWords(effect.set, nameOf)}`;
}

/** The whole rule as a sentence: "Every lineup: at most 1 of RB in KC@BUF", "If Allen is in the lineup, then at least 2 of BUF WR/TE". */
export function ruleSentence(rule, nameOf = plainName) {
  const trigger = rule.if ? ruleTrigger(rule.if) : null;
  const then = (rule.then ?? []).map((e) => effectWords(e, nameOf, trigger)).join("; ") || "(no THEN yet)";
  return rule.if ? `If ${condWords(rule.if, nameOf)}, then ${then}` : `Every lineup: ${then}`;
}

// ---------------------------------------------------------------------------------------------------------------
// The engine's side: compiled rules over counted sets
// ---------------------------------------------------------------------------------------------------------------

const setKeyOf = (set, keyOf) =>
  Array.isArray(set.who)
    ? `who|${set.role ?? ""}|${[...new Set(set.who.map((id) => `${keyOf(id) ?? `id:${id}`}${set.roles?.[id] ? `:${set.roles[id]}` : ""}`))].sort().join(",")}`
    : `f|${set.team ?? ""}|${set.game ?? ""}|${(set.pos ?? []).join("/")}|${set.notKey ?? ""}|${set.role ?? ""}`;

/** True when the man ({key, team, game, pos}, and in Showdown his seat `role`, "cpt" or "flex") is in the compiled set. */
export function inCompiledSet(def, man) {
  if (def.role && man.role !== def.role) return false;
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
 * dropped ([{ rule, id, name, why }], each man left out of a rule that stays on; droppedNote words it) }.
 * `ctx`: { keyOf(id) the man's DraftKings key or undefined, poolKeys (Set of the keys the build may use, locks included), offWhy(id) the words for why a man is not usable,
 * dropWhy(id) optional: the short reason ("no projection") a man on the slate the build cannot pick is left out of the rule, or null to switch the rule off instead,
 * fmt optional: the lineup's format (SHOWDOWN_FORMAT for Showdown) for a group's room, teams and games (Sets of the slate's codes), nameOf(id), manOf(id) the IF man's
 * { team, opp, game } codes for a raise or cut of his teammates, opponents or game }. A man `dropWhy` gives a reason for is left out and the rule stays on (he is never in a
 * lineup, so the counts are exact as they are) unless a "require" can then never be met; a rule naming any other unusable man, or a team or game the slate lacks, or one left
 * unmeetable, goes to `off` with the reason, whole.
 * A compiled rule is { id, name, src, cond (null for a group limit), effects: [{ k, lo, hi, src }], boosts: [{ k, f, src }] }; a cond node is { t: "a", k, op, n } | { t: "&"|"|", xs } |
 * { t: "!", x }. A raise or cut's set is counted like any other (so the trim keeps a man and his dominators in the same ones) and `f` is its factor (1.1 for a raise of 10%).
 */
export function compileLineupRules(rules, ctx) {
  const sets = [];
  const byKey = new Map();
  const nameOf = ctx.nameOf ?? plainName;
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
              src,
            },
      );
    }
    return byKey.get(key);
  };
  // A raise or cut of the IF man's teammates, opponents or game, as a set of the slate's codes (he himself left out); { set } or { why } when his team, opponent or game is unknown.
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
    // A man on the slate the build cannot pick (`dropWhy` gives the short reason) is left out of the rule, which stays on: he is never in a lineup, so every set
    // naming him counts as if he were not in it, and an IF test on him is simply never true (or, under a NOT, always true). Each one is named in a note.
    const left = [];
    for (const id of namedIds(rule)) {
      const key = ctx.keyOf(id);
      if (key !== undefined && ctx.poolKeys.has(key)) continue;
      const short = key === undefined ? null : (ctx.dropWhy?.(id) ?? null);
      if (short) left.push({ id, why: short });
      else why.push(`${nameOf(id)} ${ctx.offWhy(id)}`);
    }
    for (const set of setsOf(rule)) {
      if (set.team && ctx.teams && !ctx.teams.has(set.team)) why.push(`${set.team} is not on this slate`);
      if (set.game && ctx.games && !ctx.games.has(set.game))
        why.push(`${set.game.replace("@", " @ ")} is not on this slate`);
    }
    const trigger = rule.if ? ruleTrigger(rule.if) : null;
    const boostSets = [];
    for (const e of rule.then) {
      if (!isBoostOp(e.op)) continue;
      if (e.set.rel === undefined) boostSets.push({ set: e.set, e });
      else if (trigger === null) why.push(`its IF does not name one player for ${setWords(e.set, nameOf)}`);
      else {
        const made = relSet(e.set, trigger);
        if (made.why) why.push(made.why);
        else boostSets.push({ set: made.set, e });
      }
    }
    // A rule off for another reason names the men it could not pick too, as before.
    if (why.length) for (const d of left) why.push(`${nameOf(d.id)} ${ctx.offWhy(d.id)}`);
    else if (left.length) why.push(...unmetWhy(rule, left, nameOf, ctx.fmt ?? CLASSIC_FORMAT));
    if (why.length) {
      off.push({ rule, why: joinAnd([...new Set(why)]) });
      continue;
    }
    for (const d of left) dropped.push({ rule, id: d.id, name: nameOf(d.id), why: d.why });
    live.push({
      id: rule.id,
      name: rule.name,
      src: rule,
      cond: rule.if ? compileCond(rule.if) : null,
      effects: rule.then
        .filter((e) => !isBoostOp(e.op))
        .map((e) => ({
          k: intern(e.set),
          lo: e.op === "atLeast" || e.op === "exactly" ? e.n : 0,
          hi: e.op === "atMost" || e.op === "exactly" ? e.n : e.op === "none" ? 0 : NO_LIMIT,
          src: e,
        })),
      boosts: boostSets.map(({ set, e }) => ({
        k: intern(set, e.set),
        f: e.op === "raise" ? 1 + e.pct / 100 : 1 - e.pct / 100,
        src: e,
      })),
    });
  }
  return { rules: live, sets, off, dropped };
}

/**
 * Why a rule can no longer be met once the men in `left` ([{ id, why }], the build cannot pick them) are left out of its groups: one sentence for each "require at least" or
 * "require exactly" whose picked group no longer holds enough of the men still in it (`fmt`: the lineup's format, for a Showdown group's seats), none when it still can.
 */
function unmetWhy(rule, left, nameOf, fmt) {
  const leftIds = new Set(left.map((d) => d.id));
  const out = [];
  for (const e of rule.then) {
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

/** The note naming a man left out of a rule that stays on (compileLineupRules' `dropped`): "Saquon Barkley left out of "Giants stack": no projection." */
export function droppedNote(d) {
  return `${d.name} left out of "${d.rule.name}": ${d.why}.`;
}

/** The man's membership flags (0 or 1 per counted set), for the engine to count with. */
export function lrMembership(sets, man) {
  const out = new Uint8Array(sets.length);
  for (let k = 0; k < sets.length; k++) out[k] = inCompiledSet(sets[k], man) ? 1 : 0;
  return out;
}

/**
 * A compiled IF on the counts `N` (men placed in each set): 1 true, 0 false, -1 not known yet. `done`: the lineup is full, so every test is known. Counts only grow as men are
 * added, so an "at least" met stays met and an "at most" passed stays passed: a 1 or a 0 found on part of a lineup holds for every way of finishing it.
 */
export function tri(node, N, done) {
  if (node.t === "a") {
    const v = N[node.k];
    if (node.op === "atLeast") return v >= node.n ? 1 : done ? 0 : -1;
    return v > node.n ? 0 : done ? 1 : -1;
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
 * be passed is true, so a set nobody can still join is final. 1 sure, 0 impossible, -1 open. `reachOf` may overstate (an upper bound): the answer is then open more often, never wrong.
 */
export function triReach(node, N, reachOf) {
  if (node.t === "a") {
    const v = N[node.k];
    const most = v + reachOf(node.k);
    if (node.op === "atLeast") return v >= node.n ? 1 : most < node.n ? 0 : -1;
    return v > node.n ? 0 : most <= node.n ? 1 : -1;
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
    let changed = false;
    const effects = r.effects.map((e) => {
      const have = N[e.k];
      const words = `"${effectWords(e.src, nameOf)}"`;
      if (have > e.hi) {
        changed = true;
        notes.push(
          `The rule "${r.name}": ${have} locked ${have === 1 ? "player is" : "players are"} ${setWords(sets[e.k].src, nameOf)}, past ${words}; your locks win, so it allows ${have} in these lineups.`,
        );
        return { ...e, hi: have };
      }
      if (e.lo > have) {
        const reach = Math.min(setCapacity(sets[e.k].src, fmt), have + reachOf(e.k));
        if (reach < e.lo) {
          changed = true;
          notes.push(
            `The rule "${r.name}": only ${reach} of ${setWords(sets[e.k].src, nameOf)} can be in a lineup with your locks and excludes, past ${words}; your locks and excludes win, so it asks for ${reach} in these lineups.`,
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
