// Showdown's group limits and if-then rules (Adam 8:22 PM 12-24: everything classic's rules have, AND, OR, NOT, at least, at most and exactly N of a group, raise or cut by a
// percent when a man is in, with every man and every group held to Captain, FLEX or either). One engine: classic's (if-rules.js), read with its Showdown format (six seats, K a
// position, a role on each man and each set). This file joins it to a Showdown board and its exact search (showdown.js exactSearch): the rules checked at the boundary, an older
// Showdown rule (the retired engine's { if: {who, where, match}, then: {who, where, op, n} }) read into the one shape so nothing he saved is lost, each rule compiled against the
// build's pool (a man the build cannot pick, or one not in the game, is left out of the rule, named in a note, and the rule stays on unless that leaves it unmeetable; an
// if-then whose IF names a man who cannot play is skipped with a note; never a refusal), his locks winning over a rule (a note each), the search gate (the
// stacks' own, showdown.js stacksGate), the raises and cuts scored inside each lineup (exactSearch leafScore) and the re-check of every lineup made. Pure: no I/O.
import {
  validateLineupRules,
  compileLineupRules,
  noOwnNote,
  liftLineupRules,
  lrMembership,
  lrCounts,
  brokenRule,
  hasBoosts,
  boostCeiling,
  boostedTotal,
  boostRulesFired,
  ruleSentence,
  touchedNote,
  droppedNote,
  isPaced,
  isForbid,
  SHOWDOWN_FORMAT,
} from "./if-rules.js?v=0f242e9e07";
import { stacksGate, stackMan, SHOWDOWN_SLOTS } from "./showdown.js?v=0f242e9e07";
import { rowIsOut, statusSetting } from "../rank/sidelined.js?v=0f242e9e07"; // pure: the public site runs this engine in the browser (D69)

const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const OLD_SEATS = Object.freeze({ cpt: "cpt", flex: "flex", any: null });
const FLEX_SEATS = SHOWDOWN_SLOTS.length - 1;

/** True when `raw` is a rule of the retired Showdown engine: its THEN is one object, never a list. */
export function isOldShowdownRule(raw) {
  return isObj(raw) && isObj(raw.then);
}

/** The retired engine's seat word as a role: "cpt" and "flex" as they are, "any" none; anything else is passed on so the check names it. */
const oldRole = (where) => (Object.hasOwn(OLD_SEATS, where) ? OLD_SEATS[where] : where);
const withRole = (obj, role) => (role === null || role === undefined ? obj : { ...obj, role });

/**
 * One rule of the retired Showdown engine read into the one shape, nothing dropped: its IF ("any" or "all" of its men at a seat) becomes OR or AND of "the man is at that
 * seat", its THEN a count of its men at the seat; "at least 0" (which asks nothing) becomes "at most 6", which asks nothing too. A rule already in the one shape comes back as it is.
 */
export function migrateShowdownRule(raw) {
  if (!isOldShowdownRule(raw)) return raw;
  const out = {};
  if (raw.id !== undefined) out.id = raw.id;
  if (raw.on !== undefined) out.on = raw.on;
  const extra = Object.keys(raw).filter((k) => !["id", "on", "if", "then"].includes(k));
  for (const k of extra) out[k] = raw[k]; // the check names an unknown field, as the retired engine did
  if (raw.if === null || raw.if === undefined) out.if = null;
  else if (!isObj(raw.if)) out.if = raw.if;
  else {
    const role = oldRole(raw.if.where ?? "any");
    const who = raw.if.who;
    if (!Array.isArray(who)) out.if = withRole({ has: who ?? null }, role);
    else {
      const tests = who.map((id) => withRole({ has: id }, role));
      out.if = tests.length === 1 ? tests[0] : raw.if.match === "all" ? { and: tests } : { or: tests };
    }
  }
  const t = raw.then;
  const role = oldRole(t.where ?? "any");
  const vacuous = t.op === "atLeast" && t.n === 0;
  out.then = [
    { set: withRole({ who: t.who }, role), op: vacuous ? "atMost" : t.op, n: vacuous ? SHOWDOWN_SLOTS.length : t.n },
  ];
  return out;
}

/**
 * Showdown's rules checked at the boundary: { rules } (the one shape, canonical) or { error } with one plain sentence. An older Showdown rule is read first (migrateShowdownRule).
 * `draft`: the page's own remembered list, where a rule may still be missing its man (if-rules.js validateLineupRules).
 */
export function readShowdownRules(raw, { draft = false } = {}) {
  if (raw === undefined || raw === null) return { rules: [] };
  const list = Array.isArray(raw) ? raw.map(migrateShowdownRule) : raw;
  return validateLineupRules(list, { draft, showdown: true });
}

/** Every player id of checked rules read as his person id (`personOf`: a FLEX or Captain id to his person; an id it lacks stays as it is), each man once in a set. */
export function rulesByPerson(rules, personOf) {
  const p = (id) => (id === null ? null : (personOf.get(String(id)) ?? String(id)));
  const set = (s) => {
    if (!Array.isArray(s.who)) return s;
    const who = [...new Set(s.who.map(p))];
    if (!s.roles) return { ...s, who };
    const roles = {};
    for (const [id, r] of Object.entries(s.roles)) roles[p(id)] = r;
    return { ...s, who, roles };
  };
  const cond = (c) => {
    if (!c) return c;
    if ("has" in c) return { ...c, has: p(c.has) };
    if ("count" in c) return { ...c, count: set(c.count) };
    if ("not" in c) return { not: cond(c.not) };
    return "and" in c ? { and: c.and.map(cond) } : { or: c.or.map(cond) };
  };
  // A player limit's picked men are read the same way.
  const sentence = (s) => (s?.kind === "pick" ? { ...s, who: [...new Set(s.who.map(p))] } : s);
  return rules.map((r) => ({
    ...r,
    if: cond(r.if),
    then: r.then.map((e) => ({ ...e, set: set(e.set) })),
    ...(r.sentence ? { sentence: sentence(r.sentence) } : {}),
  }));
}

/** The showdown's one game as the rules read it, and both ways it may be written ("ATL@GB" and "GB@ATL"). */
function gameCodes(teams) {
  const [a, b] = [...teams].sort();
  return { code: `${a}@${b}`, both: new Set([`${a}@${b}`, `${b}@${a}`]) };
}

/** A rule's game sets written as the one code, so either way of writing the game reads it. */
function oneGame(rules, codes) {
  const set = (s) => (s.game && codes.both.has(s.game) ? { ...s, game: codes.code } : s);
  const cond = (c) => {
    if (!c) return c;
    if ("count" in c) return { ...c, count: set(c.count) };
    if ("not" in c) return { not: cond(c.not) };
    if ("and" in c) return { and: c.and.map(cond) };
    if ("or" in c) return { or: c.or.map(cond) };
    return c;
  };
  return rules.map((r) => ({ ...r, if: cond(r.if), then: r.then.map((e) => ({ ...e, set: set(e.set) })) }));
}

/**
 * The rules made ready for one Showdown search, or null when none is on. `rules`: checked (readShowdownRules), person ids (rulesByPerson). `board`: showdownBoard; `pool`: the
 * candidates the search may use (locks included); `locked`: his locked candidates, who win over a rule; `nameOf(person)`. Returns {
 *   notes: the rules off for the build (a man it cannot use, a team the game lacks) and every lift his locks made, one sentence each;
 *   rules, sets: the compiled rules his locks have lifted, and their counted sets;
 *   gate: exactSearch's ruleGate (showdown.js stacksGate) for the rules every lineup keeps, null when there are none;
 *   paced: the compiled rules held to a share of the lineups or a maximum exposure (if-rules.js pacedRulesFor picks the ones due); gateFor(due) the gate with those due added;
 *   forbids: the paced parts a 0% maximum exposure makes, a forbid in every lineup (the one-lineup tools pass them as `due` to gateFor and keeps);
 *   boosting: whether a raise or cut is live; boostPool(pool) the pool with each man a raise or cut can reach searched on his largest figure; leafScore(six) a finished lineup's
 *     total with the raises and cuts its men fire, on the scores boostPool kept (both for exactSearch);
 *   total(six) the same total on candidates' own scores; fired(six) the names of the rules whose raise or cut changed a man of it;
 *   keeps(six, due) the re-check of a finished lineup, counted afresh, on the rules every lineup keeps and the paced ones `due` in it; broken(six, due) the name of the first
 *     rule it breaks, or null;
 *   counts(six) its counts for touchedNote, live (the names of the rules on), sentences (each rule on in words) }.
 */
export function prepareShowdownRules(rules, { board, pool, locked = [], nameOf = (p) => p }) {
  const on = (rules ?? []).filter((r) => r.on !== false);
  if (!on.length) return null;
  const codes = gameCodes(board.teams);
  const poolPeople = new Set(pool.map((c) => c.personId));
  const offWhy = (id) => {
    const person = board.personOf.get(String(id));
    if (person === undefined) return "is not in this game";
    if (board.excluded.has(person)) return "is excluded";
    return "cannot be picked in this build (no projection, or every seat of his excluded)";
  };
  const everySeatExcluded = (person) => {
    const seats = board.candidates.filter((c) => c.personId === person);
    return board.excluded.has(person) || (seats.length > 0 && seats.every((c) => board.excluded.has(c.id)));
  };
  // An out man reaches here with his projection zeroed (the board's zeroOutRows), so his own status is read first: the note gives the real reason, never "no projection".
  const outWord = (row) => {
    if (!row) return null;
    const flags = Array.isArray(row.flags) ? row.flags : [];
    if (flags.includes("outAfterStamp") && !flags.includes("revived") && statusSetting(row) !== "in")
      return "ruled out after TwoGun's board";
    return rowIsOut(row) ? "listed out" : null;
  };
  const noProjection = (row) => !(positive(row?.proj) || positive(row?.override?.proj));
  // A man the build cannot pick is left out of the rule, which stays on, or its IF is skipped (if-rules.js compileLineupRules): the short reason that is true of him.
  const dropWhy = (id) => {
    const person = board.personOf.get(String(id));
    if (person === undefined) return "not in this game";
    if (everySeatExcluded(person)) return "every seat excluded";
    const row = board.rowOfPerson.get(person);
    const out = outWord(row);
    if (out) return out;
    if (noProjection(row)) return "no projection";
    return "cannot be picked in this build";
  };
  // A man who cannot play at all, so an if-then whose IF names him is skipped: not in this game, every seat excluded, out, or no projection. A man the pool leaves out
  // for another reason (no figure in a median or ceiling build) is not one: his IF test still counts.
  const cannotPlay = (id) => {
    const person = board.personOf.get(String(id));
    if (person === undefined || everySeatExcluded(person)) return true;
    const row = board.rowOfPerson.get(person);
    return outWord(row) !== null || noProjection(row);
  };
  // For the price and ownership sets: each seat with its own figures, from the board itself, so a finished lineup handed in without them (the swaps') is judged the same.
  const seatsOf = (list) => list.map((c) => ({ ...stackMan(c, codes.code), price: c.salary, own: c.own }));
  const compiled = compileLineupRules(oneGame(on, codes), {
    men: seatsOf(board.candidates),
    keyOf: (id) => board.personOf.get(String(id)),
    poolKeys: poolPeople,
    offWhy,
    dropWhy,
    cannotPlay,
    fmt: SHOWDOWN_FORMAT,
    teams: new Set(board.teams),
    games: codes.both,
    nameOf: (id) => nameOf(board.personOf.get(String(id)) ?? String(id)),
    manOf: (id) => {
      const row = board.rowOfPerson.get(board.personOf.get(String(id)));
      if (!row) return null;
      return { team: row.team, opp: board.teams.find((t) => t !== row.team) ?? null, game: codes.code };
    },
  });
  const notes = compiled.off.map(({ rule, why }) => `The rule "${rule.name}" is off for these lineups: ${why}.`);
  notes.push(...compiled.dropped.map(droppedNote));
  const { sets } = compiled;
  const bare = noOwnNote(sets, seatsOf(pool), SHOWDOWN_FORMAT);
  if (bare) notes.push(bare);
  const S = sets.length;
  const memo = new Map();
  const inOf = (c) => {
    let m = memo.get(c.id);
    if (!m) {
      m = lrMembership(sets, stackMan(c, codes.code));
      memo.set(c.id, m);
    }
    return m;
  };
  const man = (c) => ({ key: c.personId, inLr: inOf(c) });
  // His locks win: the most of each set that can still join them is the free Captain seat and the FLEX seats left, filled from the pool's men he has not locked.
  const lockedPeople = new Set(locked.map((c) => c.personId));
  const cptOpen = locked.some((c) => c.pos === "CPT") ? 0 : 1;
  const flexOpen = Math.max(0, FLEX_SEATS - locked.filter((c) => c.pos !== "CPT").length);
  const free = pool.filter((c) => !lockedPeople.has(c.personId));
  const reachOf = (k) => {
    let cpt = 0;
    let flex = 0;
    for (const c of free) {
      if (!inOf(c)[k]) continue;
      if (c.pos === "CPT") cpt++;
      else flex++;
    }
    return Math.min(cptOpen, cpt) + Math.min(flexOpen, flex);
  };
  const lifted = liftLineupRules(compiled.rules, sets, locked.map(man), pool.map(man), nameOf, {
    reachOf,
    fmt: SHOWDOWN_FORMAT,
  });
  notes.push(...lifted.notes);
  const live = lifted.rules;
  // A rule held to a share of the lineups or a maximum exposure (stage three) is kept apart from the rules every lineup keeps: the batch switches it on lineup by lineup.
  const base = live.filter((r) => !isPaced(r));
  const paced = live.filter(isPaced);
  // A 0% maximum exposure is a forbid in every lineup: the one-lineup tools (Swaps, Fill the rest, the hint) keep it, as they keep the base rules, and leave the other paced rules to Build.
  const forbids = paced.filter(isForbid);
  const baseGate = base.length ? stacksGate({ rules: base, sets }, codes.code) : null;
  const withDue = (due) => (due.length ? [...base, ...due] : base);
  const oneEach = live.filter((r, i) => live.findIndex((x) => x.id === r.id) === i);
  const countsOf = (six) => lrCounts(S, six.map(man));
  const boosting = hasBoosts(live);
  // A finished lineup's total with the raises and cuts its men fire, each man's figure read by `valueOf(candidate)`.
  const totalOn = (six, valueOf) => {
    const men = six.map((c) => ({ key: c.personId, inLr: inOf(c), v: valueOf(c) }));
    return boostedTotal(live, lrCounts(S, men), men, (m) => m.v, false);
  };
  return {
    notes,
    rules: live,
    sets,
    gate: baseGate,
    paced,
    forbids,
    gateFor: (due) => (due.length ? stacksGate({ rules: withDue(due), sets }, codes.code) : baseGate),
    boosting,
    boostPool: (list) =>
      boosting
        ? list.map((c) => {
            const most = boostCeiling(live, { inLr: inOf(c) });
            if (most === null) return c;
            // His largest figure, never under his own; a figure at or below zero can only be lifted to zero (a raised or cut figure is never below zero).
            return { ...c, rulesScore: c.score, score: c.score > 0 ? c.score * most + 1e-7 : Math.max(0, c.score) };
          })
        : list,
    leafScore: boosting ? (six) => totalOn(six, (c) => c.rulesScore ?? c.score) : null,
    total: (six) => (boosting ? totalOn(six, (c) => c.score) : sumOf(six)),
    fired: (six) => (boosting ? boostRulesFired(live, countsOf(six), six.map(man)) : []),
    keeps: (six, due = []) => brokenRule(withDue(due), freshCounts(sets, six, codes.code), true) === -1,
    broken: (six, due = []) => {
      const rules = withDue(due);
      const i = brokenRule(rules, freshCounts(sets, six, codes.code), true);
      return i === -1 ? null : rules[i].name;
    },
    counts: countsOf,
    // Each rule once: a ready-made sentence or a maximum exposure compiles to several parts of the same rule.
    live: oneEach.map((r) => r.name),
    sentences: oneEach.map((r) => ruleSentence(r.src, (id) => nameOf(board.personOf.get(String(id)) ?? String(id)))),
    touched: (lineupsSix) => touchedNote(live, lineupsSix.map(countsOf)),
  };
}

const sumOf = (six) => six.reduce((a, c) => a + c.score, 0);
const positive = (v) => v !== null && v !== undefined && v !== "" && Number(v) > 0;

/** A finished lineup's counts worked out afresh from each man's seat, apart from the search's own memo: the re-check of every lineup made. */
function freshCounts(sets, six, game) {
  const N = new Int16Array(Math.max(1, sets.length));
  for (const c of six) {
    const m = lrMembership(sets, stackMan(c, game));
    for (let k = 0; k < sets.length; k++) N[k] += m[k];
  }
  return N;
}

/** The note when the rules leave fewer lineups than asked, naming every rule that is on (`ready`: prepareShowdownRules' answer). */
export function rulesShortNote({ made, count, saved, cap, ready }) {
  const list = ready.live.map((name, i) => `"${name}": ${ready.sentences[i]}.`).join(" ");
  const limits = `with the locks, the includes, the excludes, the team limits and the $${cap.toLocaleString("en-US")} cap`;
  if (made === 0 && !saved)
    return `No lineup keeps every group limit and if-then rule ${limits}, so no lineups were made. ${list}`;
  const word = (n) => `${n} lineup${n === 1 ? "" : "s"}`;
  return (
    `The group limits and if-then rules allow only ${word(made)}${saved ? " besides the saved ones" : ""} ${limits}; ` +
    `${made} of the ${count} asked for ${made === 1 ? "was" : "were"} made. ${list}`
  );
}
