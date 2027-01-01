// GPP fill the rest (Adam 1:30 PM 12-24: he locks the start of a GPP lineup, a Captain and two FLEX say, and the app shows
// "the right combination of optimal and unique" for the seats left, "the declining and increasing (in separate directions)
// tradeoffs of each"). Not one pick: the frontier of projection against estimated copies. Step one is the highest-projected
// legal finish holding his locks; each step after it is the highest-projected finish with fewer copies than the step before.
// Everything is tonight's board projections and the meter's own copies measure (./gpp-copies.js, the fit untouched); no
// weighting, no +EV figure, no backtest. A finish with no copies figure is never called unique: it is set apart, named.
//   POST /api/showdown/<key>/lineup/gpp-fill   body {locks[1..5], includes?, excludes?, no?, withinPct, field?, teamLimits?}; writes nothing
// no: the GPP tab's NO men, obeyed as Build obeys them (../lineup/showdown-no.js applySuggestionNo).
// teamLimits: the GPP tab's per-team Min and Max (Adam 2:07 PM 12-24, ../lineup/showdown.js readTeamLimits), hard on every
// finish; his locked and included men win over them (liftTeamLimits), each lift said in the answer's notes.
// stacks: the tab's stacks (Adam 8:25 PM 12-24, ../lineup/showdown.js readStacks), sent only while one is on: every finish
// offered keeps them (the build's own stacksGate); when none can around his seats, the answer names the stack rule.
// lineupRules: the tab's group limits and if-then rules (Adam 8:22 PM 12-24, ../lineup/showdown-rules.js), each man and set held to a seat: every finish offered
// keeps them, his locked seats winning over a rule as in a build (a note each); when none can, the answer says the rules are what his start cannot keep.
// frontier: true, with no locks, is the lineup meter's map asking for the whole walk around nobody (./gpp-open-frontier.js); its answer is { kind, points, stoppedBy }.
// The search is the Optimizer's own (../lineup/showdown.js exactSearch), with a copies check on each finished lineup as
// ./gpp-hint.js and GPP build mode run it. Pure apart from the curves, which come in through loadCurves.
import {
  exactSearch,
  SHOWDOWN_MAX_FROM_TEAM,
  readTeamLimits,
  liftTeamLimits,
  heldWord,
  CPT_MULTIPLIER,
  readStacks,
  compileStacks,
  stacksGate,
  stackName,
  stackSentence,
  joinGates,
} from "../lineup/showdown.js?v=c5c938388e";
import { readShowdownRules, rulesByPerson, prepareShowdownRules } from "../lineup/showdown-rules.js?v=c5c938388e";
import { showdownBoard, SHOWDOWN_CAP } from "../lineup/showdown-multi.js?v=c5c938388e";
import { buildPool } from "../lineup/showdown-pool.js?v=c5c938388e";
import { leafGate, scoreFloor, copiesDial } from "../lineup/sd-gpp-shapes.js?v=c5c938388e";
import { readIncludes } from "../lineup/showdown-includes.js?v=c5c938388e";
import { applySuggestionNo } from "../lineup/showdown-no.js?v=c5c938388e"; // NO, Build's own rule (applyShowdownNo) for one lineup
import { refusalSentence } from "../lineup/sd-field-dp.js?v=c5c938388e";
import { checkMeterField, halvesOf } from "./meter-answer.js?v=c5c938388e";
import { bestLegalProjection } from "../lineup/sd-field-model.js?v=c5c938388e"; // the meter's best (its bestFor caches this one copy)
import { lineupRows } from "./lineup-rows.js?v=c5c938388e";
import { gppCopiesMeasurer, copiesBlanksOf } from "./gpp-copies.js?v=c5c938388e";
import { gppLineupFacts } from "../lineup/showdown-gpp.js?v=c5c938388e"; // percent off best, the GPP build cards' one copy (crawl F23)
import { blockerTrials, blockerSentence } from "../lineup/no-lineup-blocker.js?v=c5c938388e"; // a blocked fill names its blocker (crawl D7)
import { openFrontier } from "./gpp-open-frontier.js?v=c5c938388e"; // the same walk with no seat held, for the lineup meter's map (Adam 12-29)
import { cashBasis } from "../lineup/cash.js?v=c5c938388e"; // Cash's basis: the projection, or TwoGun's median on a TwoGun board

const FILL_FIELDS = [
  "locks",
  "includes",
  "excludes",
  "no",
  "withinPct",
  "field",
  "teamLimits",
  "stacks",
  "lineupRules",
  "frontier",
];
const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const hasId = (v) => (typeof v === "string" && v !== "") || (typeof v === "number" && Number.isFinite(v));
const round2 = (n) => Math.round(n * 100) / 100;

// Each walk step must hold at most this share of the copies of the step before it, so the walk moves by a step a person
// would notice and ends in a few dozen searches; every finish it keeps is still on the frontier (the best under its cap).
export const WALK_RATIO = 0.9;
// The walk's search limit and the steps shown; the shown ones are spread evenly by copies (log scale), first and last kept.
export const MAX_WALK = 60;
export const MAX_SHOWN = 8;
// The whole answer's time limit: past it the walk stops where it is and says so.
export const FILL_BUDGET_MS = 2500;

/**
 * The fill body checked against the board's rows: { error } or { lockIds, includePeople, excludes, withinPct, field }.
 * locks: one to five candidate ids (a Captain id for his Captain lock, a FLEX id for a FLEX lock), each on the board and not
 * excluded, one Captain at most, no man twice; includes and excludes as the Optimizer's (excludes by FLEX or Captain id,
 * includes through readIncludes); withinPct: the GPP build mode's Within % of best, 0 to 100 (where the walk stops); field:
 * the meter's field size. `frontier: true` (GPP only) asks for the walk around nobody: it takes no lock and no include.
 */
export function validateFillBody(body, rows, { kind = "gpp" } = {}) {
  if (!body || typeof body !== "object" || Array.isArray(body))
    return { error: "The request must be an object of {locks, includes, excludes, withinPct, field}." };
  const unknown = Object.keys(body).find((k) => !FILL_FIELDS.includes(k));
  if (unknown) return { error: `Unknown field "${unknown}"; send {locks, includes, excludes, withinPct, field}.` };
  // Cash finishes are ranked by projection alone (rule R102: never pooled with GPP), so the GPP dials are refused there.
  const cash = kind === "cash";
  const gppOnly = cash ? ["withinPct", "field", "frontier"].find((k) => Object.hasOwn(body, k)) : undefined;
  if (gppOnly) return { error: `${gppOnly} is a GPP setting; a Cash fill is ranked by projection alone.` };
  const list = Array.isArray(rows) ? rows : [];
  let excludes = [];
  if (body.excludes !== undefined && body.excludes !== null) {
    if (!Array.isArray(body.excludes) || !body.excludes.every(hasId))
      return { error: "excludes must be an array of player ids." };
    const ids = new Set(
      list
        .flatMap((r) => [r.id, r.cptId])
        .filter(hasId)
        .map(String),
    );
    const stray = body.excludes.map(String).find((id) => !ids.has(id));
    if (stray) return { error: `excludes names a player who is not on the board: ${stray}.` };
    excludes = [...new Set(body.excludes.map(String))];
  }
  const board = showdownBoard(list, excludes);
  if (body.frontier !== undefined && typeof body.frontier !== "boolean")
    return { error: "frontier must be true or false." };
  const open = body.frontier === true;
  if (open && (body.locks?.length || body.includes?.length))
    return { error: "The open frontier holds nobody: send no locks and no includes." };
  const locks = open ? [] : body.locks;
  if (!Array.isArray(locks) || !locks.every(hasId))
    return { error: "locks must be an array of player ids: lock the seats you want kept first." };
  const lockIds = locks.map(String);
  if (lockIds.length === 0 && !open) return { error: "Lock at least one seat first; the rest is filled around it." };
  if (lockIds.length >= 6) return { error: "Every seat is locked, so there is nothing to fill." };
  if (new Set(lockIds).size !== lockIds.length) return { error: "locks names a player twice." };
  const cands = [];
  for (const id of lockIds) {
    const c = board.byCand.get(id);
    if (!c) return { error: `locks names a player who is not on the board: ${id}.` };
    if (board.excluded.has(id)) return { error: `${c.name} is both locked and excluded.` };
    cands.push(c);
  }
  if (cands.filter((c) => c.pos === "CPT").length > 1) return { error: "Only one man can be locked as Captain." };
  const people = cands.map((c) => c.personId);
  if (new Set(people).size !== people.length) {
    const twice = cands.find((c, i) => people.indexOf(c.personId) !== i);
    return { error: `${twice.name} is locked at both Captain and FLEX.` };
  }
  const inc = readIncludes(body.includes ?? [], board, { locks: lockIds });
  if (inc.error) return { error: inc.error };
  if (!cash && !Object.hasOwn(body, "withinPct"))
    return { error: "withinPct is missing: send the GPP build mode's Within % of best." };
  if (!cash && (!isNum(body.withinPct) || body.withinPct < 0 || body.withinPct > 100))
    return { error: "withinPct must be a number from 0 to 100." };
  const f = cash ? { field: null } : checkMeterField(body.field);
  if (f.error) return { error: f.error };
  const limits = readTeamLimits(body.teamLimits, board.teams, null);
  if (limits.error) return { error: limits.error };
  const stackRead = readStacks(body.stacks);
  if (stackRead.error) return { error: stackRead.error };
  const ruleRead = readShowdownRules(body.lineupRules);
  if (ruleRead.error) return { error: ruleRead.error };
  // NO as Build obeys it (tester on the live site, 12-24: a NO man was in suggested finishes): a NO man the fill would pick
  // on its own joins the excludes; one he locked, seated or included is kept.
  const no = applySuggestionNo({ no: body.no, board, lockIds, includePeople: inc.people, excludes });
  if (no.error) return { error: no.error };
  const own = new Set(excludes);
  return {
    lockIds,
    includePeople: inc.people,
    excludes: no.excludes,
    withinPct: cash ? null : body.withinPct,
    field: f.field,
    teamLimits: limits.limits,
    stacks: stackRead.stacks,
    lineupRules: ruleRead.rules.length ? rulesByPerson(ruleRead.rules, board.personOf) : null,
    noNotes: no.notes,
    // The ids NO added to his excludes: a blocked fill names them as NO, not as excludes.
    noIds: no.excludes.filter((id) => !own.has(id)),
    ...(open ? { frontier: true } : {}),
  };
}

/** Up to `max` of the frontier's steps, spread evenly by copies on a log scale; the first and last are always kept and the
 *  order is kept. `points`: the walk's steps, copies falling. */
export function thinFrontier(points, max = MAX_SHOWN) {
  if (points.length <= max) return points.slice();
  const logOf = (p) => Math.log(Math.max(p.copies, 1e-9));
  const hi = logOf(points[0]);
  const lo = logOf(points[points.length - 1]);
  const keep = new Set([0, points.length - 1]);
  for (let k = 1; k < max - 1; k++) {
    const target = hi + ((lo - hi) * k) / (max - 1);
    let bestI = -1;
    let bestD = Infinity;
    for (let i = 1; i < points.length - 1; i++) {
      if (keep.has(i)) continue;
      const d = Math.abs(logOf(points[i]) - target);
      if (d < bestD) {
        bestD = d;
        bestI = i;
      }
    }
    if (bestI >= 0) keep.add(bestI);
  }
  return [...keep].sort((a, b) => a - b).map((i) => points[i]);
}

/** A finished lineup's identity, Captain first: the same six men under another Captain is another lineup (cash's rule). */
const sixKey = (six) =>
  `${six[0].id}|${six
    .slice(1)
    .map((c) => c.id)
    .sort()
    .join(",")}`;

/**
 * One search set-up on the board's rows: the board under `excludes`, the pool scored by `objective` ("proj", or "median" for
 * a TwoGun Cash basis) holding `lockIds` and `includePeople`, and the team limits with his held men winning over them.
 * `stacks` (readStacks' form, or null): every lineup the search gives back keeps them (the build's own stacksGate); `lineupRules` (checked, person ids, or null)
 * the same, his locked seats winning over a rule (each lift said in `lifted.notes`). A raise or cut does not reorder a fill: the finishes stay ranked on the board's figures.
 * Returns { board, lockSet, includeSet, lifted, poolNotes, search(leafCheck, floor) -> men or null, timedOut() }; poolNotes
 * are buildPool's (who a median build left out for want of a figure, a locked man counted as 0), worded for `boardMode`. Pure.
 */
function searchContext({
  rows,
  lockIds,
  includePeople,
  excludes,
  teamLimits,
  objective,
  cap,
  deadline,
  boardMode,
  stacks = null,
  lineupRules = null,
}) {
  const board = showdownBoard(rows, excludes);
  const stackGate = stacks ? stacksGate(compileStacks(stacks, board.teams)) : null;
  const lockSet = new Set(lockIds.map(String));
  const includeSet = new Set(includePeople.map(String));
  // The team limits, his locked and included men winning over them (each lift said in `notes`).
  const teamsLifted = liftTeamLimits(
    teamLimits ?? readTeamLimits(null, board.teams, null).limits,
    [
      ...[...lockSet].map((id) => board.byCand.get(id)?.team).filter((t) => t !== undefined),
      ...[...includeSet].map((p) => board.rowOfPerson.get(p)?.team).filter((t) => t !== undefined),
    ],
    heldWord(lockSet.size, includeSet.size),
  );
  const poolNotes = [];
  const pool = buildPool(board, lockSet, objective, poolNotes, boardMode, includeSet);
  // The tab's rules against this pool, his locked seats winning over them (../lineup/showdown-rules.js); their notes ride with the team limits' lifts.
  const ready = lineupRules
    ? prepareShowdownRules(lineupRules, {
        board,
        pool,
        locked: [...lockSet].map((id) => board.byCand.get(id)).filter(Boolean),
        nameOf: (p) => board.rowOfPerson.get(p)?.name ?? p,
      })
    : null;
  const lifted = { ...teamsLifted, notes: [...teamsLifted.notes, ...(ready?.notes ?? [])] };
  // A 0% maximum exposure is a forbid in every lineup and holds in each finish; a share or other maximum shapes Build only.
  const gate = joinGates(ready ? ready.gateFor(ready.forbids) : null, stackGate);
  // A rule's raise or cut, as Build scores it: each man it can reach searched on his largest figure, each finished lineup on its own raised total
  // (exactSearch leafScore); the men handed back are the pool's own, with their own scores.
  const boosting = Boolean(ready?.boosting);
  const searchPool = boosting ? ready.boostPool(pool) : pool;
  const poolById = boosting ? new Map(pool.map((c) => [c.id, c])) : null;
  let timedOut = false;
  const search = (leafCheck, floor) => {
    const stats = {};
    const best = exactSearch(searchPool, {
      lockIds: [...lockSet],
      cap,
      maxFromTeam: SHOWDOWN_MAX_FROM_TEAM,
      floor,
      includePeople: includeSet.size ? includeSet : null,
      ruleGate: leafCheck ? leafGate(leafCheck, gate) : gate,
      deadline,
      stats,
      teamLimits: lifted.limits,
      leafScore: boosting ? ready.leafScore : null,
    });
    if (stats.timedOut) timedOut = true;
    return best && boosting ? best.map((c) => poolById.get(c.id)) : best;
  };
  // A finish's total as the search ranked it (raised while a raise or cut is live), and the raise it carries for the card, or null.
  const totalOf = (six) => (boosting ? ready.total(six) : six.reduce((a, c) => a + c.score, 0));
  const boostOf = (six) => {
    if (!boosting) return null;
    const rules = ready.fired(six);
    return rules.length ? { proj: round2(ready.total(six)), rules } : null;
  };
  return { board, lockSet, includeSet, lifted, poolNotes, search, totalOf, boostOf, timedOut: () => timedOut };
}

/**
 * Percent off the best lineup on a Cash fill's own basis (`objective`, "median" on a TwoGun board): the best lineup scored the
 * same way under the fill's excludes (NO men included, as the meter's best), none of his locks, includes or team limits.
 * Returns { best, offBestOf(six) -> percent or null } as meterOffBest does; six are search candidates scored on that basis.
 */
export function basisOffBest(rows, excludes, objective, cap = SHOWDOWN_CAP) {
  const ctx = searchContext({
    rows,
    lockIds: [],
    includePeople: [],
    excludes,
    teamLimits: null,
    objective,
    cap,
    deadline: Date.now() + FILL_BUDGET_MS,
  });
  const men = ctx.search(null, -Infinity);
  const best = men && !ctx.timedOut() ? men.reduce((a, c) => a + c.score, 0) : null;
  const offBestOf = (six) =>
    isNum(best) ? gppLineupFacts(six, { bestScore: best, measure: () => null }).offBestPct : null;
  return { best: isNum(best) ? round2(best) : null, offBestOf };
}

/**
 * The percent-off-best reader the route hands fillFrontier (crawl F23: the one best figure the rest of the Showdown screen
 * uses): the meter's own best (./meter-answer.js halvesOf, ../lineup/sd-field-model.js bestLegalProjection, the function the
 * meter's bestFor caches) under the fill's excludes, which already hold the NO men Build would leave out, and each lineup's
 * projection read as the meter reads it (Captain at the multiplier). Returns { best, offBestOf(six) -> percent or null }; best
 * null (and every percent null) when the projections are not posted or no best can be worked out. Pure.
 */
export function meterOffBest(board, rows, excludes, cap = SHOWDOWN_CAP) {
  const { proj } = halvesOf(board);
  const best = proj.posted
    ? bestLegalProjection(proj.rowsForBest, { excludes: [...new Set(excludes.map(String))].sort(), cap })
    : null;
  const rowOf = new Map(rows.map((r) => [String(r.id), r]));
  const offBestOf = (six) => {
    if (!isNum(best)) return null;
    const men = six.map((c) => {
      const row = rowOf.get(String(c.personId));
      const p = row ? proj.projOf(row) : null;
      return { ...c, score: isNum(p) ? p * (c.pos === "CPT" ? CPT_MULTIPLIER : 1) : NaN };
    });
    if (!men.every((c) => isNum(c.score))) return null;
    return gppLineupFacts(men, { bestScore: best, measure: () => null }).offBestPct;
  };
  return { best: isNum(best) ? round2(best) : null, offBestOf };
}

/**
 * Why no finish holds his settings (section D item 7 of the tester's crawl): each single lock, include, team limit, exclude
 * and NO is lifted in turn (../lineup/no-lineup-blocker.js), and the first that makes a legal finish possible is named.
 * `args` are searchContext's; `names` reads a person or candidate id's name; `noIds`: the excludes that came from NO.
 */
function fillBlocker(args, { names, noIds = [] }) {
  // The tab's stacks first: when a finish stands with them off, the stack rule is what his start cannot keep.
  if (args.stacks) {
    const free = searchContext({ ...args, stacks: null });
    if (free.search(null, -Infinity) && !free.timedOut())
      return `No finish keeps the stack rule "${stackName(args.stacks)}" (${stackSentence(args.stacks)}) with the men in your seats.`;
  }
  // Then the tab's group limits and if-then rules, as the stacks above.
  if (args.lineupRules) {
    const free = searchContext({ ...args, lineupRules: null });
    if (free.search(null, -Infinity) && !free.timedOut())
      return "No finish keeps your group limits and if-then rules with the men in your seats.";
  }
  const noSet = new Set(noIds.map(String));
  const nameOf = (id) => ({ id, name: names(id) });
  const teams = [...(args.teamLimits ?? new Map())]
    .filter(([, l]) => l.min > 0 || l.max < SHOWDOWN_MAX_FROM_TEAM)
    .map(([team, l]) => ({ team, min: l.min, max: l.max < SHOWDOWN_MAX_FROM_TEAM ? l.max : null }));
  const trials = blockerTrials({
    locks: args.lockIds.map(nameOf),
    includes: args.includePeople.map(nameOf),
    teamLimits: teams,
    excludes: args.excludes.filter((id) => !noSet.has(String(id))).map(nameOf),
    no: args.excludes.filter((id) => noSet.has(String(id))).map(nameOf),
    lockWord: "in your lineup", // the page sends the men only seated as locks too
  });
  return blockerSentence(trials, (t) => {
    const lifted = { ...args };
    if (t.kind === "lock") lifted.lockIds = args.lockIds.filter((id) => String(id) !== t.id);
    else if (t.kind === "include") lifted.includePeople = args.includePeople.filter((id) => String(id) !== t.id);
    else if (t.kind === "exclude" || t.kind === "no")
      lifted.excludes = args.excludes.filter((id) => String(id) !== t.id);
    else if (t.kind === "team")
      lifted.teamLimits = new Map(
        [...args.teamLimits].map(([team, l]) => [team, team === t.team ? { min: 0, max: SHOWDOWN_MAX_FROM_TEAM } : l]),
      );
    const ctx = searchContext(lifted);
    const men = ctx.search(null, -Infinity);
    if (ctx.timedOut()) return null;
    return men !== null;
  });
}

/**
 * The fill frontier, pure. `rows`: lineupRows of the served board (the GPP tab's, or the Cash tab's for `kind` "cash");
 * `lockIds`, `includePeople`, `excludes`, `withinPct`, `noIds`, `stacks` as validateFillBody gives them (every step keeps
 * the stacks); `measure(six)`: the copies of
 * six search candidates (Captain first), a number or null (GPP only); `objective`: the score the finishes are ranked by
 * ("proj", or Cash's basis, "median" on a TwoGun board); `now`: the clock (tests pass their own). Returns {
 *   kind: "gpp" | "cash",
 *   steps: [{ slots: [{ slot, id, personId, name, team, pos, locked }], proj, copies, salary, lost, copiesDropped,
 *     offBestPct }],
 *   unknownTop: a finish (as a step, copies null, plus `why`: the seats with no ownership or no projection, named) when the
 *     highest-projected finish has no copies figure, else null,
 *   frontierSize: the walk's finishes before thinning, floor: the projection the walk stops under (Within % of the top),
 *   stoppedBy: "floor" | "steps" | "time" | "count", reason?: a sentence when there are no steps }.
 * GPP: the copies walk below. Cash (tester's crawl F18; rule R102, never pooled with GPP): the MAX_SHOWN highest-scoring
 * distinct finishes, best first, no copies and no uniqueness ordering. lost: points under the highest-scoring finish;
 * copiesDropped: copies under the first step's; offBestPct: `offBestOf(six)` (the route's meterOffBest: percent under the
 * screen's one best figure), null when it has none. A blocked fill's reason names its blocker. `minCopies`: the walk also
 * ends at the first finish with fewer copies than this (none by default); `maxShown`: how many steps thinFrontier keeps.
 */
export function fillFrontier({
  rows,
  lockIds,
  includePeople = [],
  excludes = [],
  withinPct,
  measure = () => null,
  offBestOf = () => null,
  teamLimits = null,
  stacks = null,
  lineupRules = null,
  noIds = [],
  boardMode = undefined,
  kind = "gpp",
  objective = "proj",
  cap = SHOWDOWN_CAP,
  minCopies = 0,
  maxShown = MAX_SHOWN,
  budgetMs = FILL_BUDGET_MS,
  now = Date.now,
}) {
  const deadline = now() + budgetMs;
  const args = {
    rows,
    lockIds,
    includePeople,
    excludes,
    teamLimits,
    objective,
    cap,
    deadline,
    boardMode,
    stacks,
    lineupRules,
  };
  const { board, lockSet, lifted, poolNotes, search, totalOf, boostOf, timedOut: ranOut } = searchContext(args);
  const cash = kind === "cash";
  // One copies figure per lineup per request: the walk meets the same finished lineups again under each lower cap.
  const known = new Map();
  const copiesOf = (six) => {
    if (cash) return null;
    const k = sixKey(six);
    if (!known.has(k)) known.set(k, measure(six));
    return known.get(k);
  };
  const finish = (men) => {
    const capt = men.find((c) => c.pos === "CPT");
    const flex = men
      .filter((c) => c !== capt)
      .sort((a, b) => b.score - a.score || a.salary - b.salary || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    const six = [capt, ...flex];
    const copies = copiesOf(six);
    return {
      slots: six.map((c) => ({
        slot: c.pos === "CPT" ? "CPT" : "FLEX",
        id: c.id,
        personId: c.personId,
        name: c.name,
        team: c.team,
        pos: c.realPos ?? c.pos,
        locked: lockSet.has(c.id),
      })),
      // The total the search ranked it by (raised while a rule's raise or cut is live); `plain` the board's own sum, shown as Proj; `boost` the raise, or null.
      score: totalOf(six),
      plain: six.reduce((a, c) => a + c.score, 0),
      boost: boostOf(six),
      copies: isNum(copies) ? copies : null,
      salary: six.reduce((a, c) => a + c.salary, 0),
      // Percent off the screen's one best figure (crawl F23: not the fill's own top), read by the route's meterOffBest.
      offBestPct: offBestOf(six),
    };
  };
  const out = (steps, extra) => ({
    kind,
    steps,
    unknownTop: null,
    frontierSize: steps.length,
    floor: null,
    // Cash: the pool's own notes too (a median build's men left out for want of a figure, a locked man counted as 0; G62).
    notes: cash ? [...poolNotes, ...lifted.notes] : lifted.notes,
    ...extra,
  });

  const topMen = search(null, -Infinity);
  if (!topMen) {
    if (ranOut()) return out([], { stoppedBy: "time", reason: "The search ran out of time before it found a finish." });
    const nameOf = (id) => board.byCand.get(String(id))?.name ?? board.rowOfPerson.get(String(id))?.name ?? null;
    const reason = fillBlocker({ ...args, teamLimits: teamLimits ?? null }, { names: nameOf, noIds });
    return out([], { stoppedBy: "floor", reason });
  }
  const top = finish(topMen);
  const step = (f, first = null) => ({
    slots: f.slots,
    proj: round2(f.plain),
    copies: f.copies,
    salary: f.salary,
    lost: round2(top.score - f.score),
    copiesDropped: first && isNum(f.copies) ? f.copies - first.copies : null,
    offBestPct: f.offBestPct,
    ...(f.boost ? { boost: f.boost } : {}), // a rule's raise or cut changed it: the raised total and the rules, as on a built card
  });
  if (cash) {
    // Cash: the next-best distinct finish each time, by score alone, until MAX_SHOWN or no other finish is left.
    const found = [top];
    const seen = new Set([sixKey([topMen.find((c) => c.pos === "CPT"), ...topMen.filter((c) => c.pos !== "CPT")])]);
    let stoppedBy = "count";
    while (found.length < MAX_SHOWN) {
      const m = search((six) => !seen.has(sixKey(six)), -Infinity);
      if (ranOut()) {
        stoppedBy = "time";
        break;
      }
      if (!m) {
        stoppedBy = "floor";
        break;
      }
      seen.add(sixKey([m.find((c) => c.pos === "CPT"), ...m.filter((c) => c.pos !== "CPT")]));
      found.push(finish(m));
    }
    return out(
      found.map((f) => step(f)),
      { stoppedBy },
    );
  }
  const floor = scoreFloor(top.score, withinPct);
  let unknownTop = null;
  let first = top;
  if (top.copies === null) {
    unknownTop = top;
    const m = search((six) => isNum(copiesOf(six)), floor);
    first = m ? finish(m) : null;
  }
  const walk = first ? [first] : [];
  let stoppedBy = "floor";
  while (first) {
    if (ranOut()) {
      stoppedBy = "time";
      break;
    }
    if (walk.length >= MAX_WALK) {
      stoppedBy = "steps";
      break;
    }
    const limit = walk[walk.length - 1].copies * WALK_RATIO;
    if (!(limit > 0) || walk[walk.length - 1].copies < minCopies) break; // no copies at all: nothing can be more unique
    const m = search((six) => copiesDial(copiesOf(six), limit), floor);
    if (!m) {
      if (ranOut()) stoppedBy = "time";
      break;
    }
    walk.push(finish(m));
  }
  const shown = thinFrontier(walk, maxShown);
  // Why a finish has no copies figure: the seats with no ownership or no projection (./gpp-copies.js copiesBlanksOf, the
  // measurer's own reading), named with their seat; a locked one is said first, as no finish around him can have a figure.
  const blankSeats = new Set(copiesBlanksOf(rows).map((b) => `${b.personId}|${b.seat}`));
  const seatWord = (s) => (s.slot === "CPT" ? "Captain" : "FLEX");
  const blankIn = (slots) => slots.filter((s) => blankSeats.has(`${s.personId}|${s.slot}`));
  const lockedBlank = blankIn(top.slots).filter((s) => s.locked);
  const blankWhy = (slots) => {
    const men = blankIn(slots);
    if (!men.length) return "a man in it has no copies figure";
    return `${men.map((s) => `${s.name} (${seatWord(s)})`).join(", ")} ${men.length === 1 ? "has" : "have"} no ownership or no projection`;
  };
  return {
    kind,
    steps: shown.map((f) => step(f, first)),
    unknownTop: unknownTop ? { ...step(unknownTop, first), why: blankWhy(unknownTop.slots) } : null,
    frontierSize: walk.length,
    floor: floor === null ? null : round2(floor),
    stoppedBy,
    notes: lifted.notes, // a team limit his locked or included men passed, lifted for this answer

    ...(walk.length
      ? {}
      : {
          reason: lockedBlank.length
            ? `${lockedBlank.map((s) => `${s.name} (${seatWord(s)})`).join(", ")}, in your lineup, ${lockedBlank.length === 1 ? "has" : "have"} no ownership or no projection, so no finish around ${lockedBlank.length === 1 ? "him" : "them"} has a copies figure.`
            : `No finish within ${withinPct}% of the top has a copies estimate, so there is no optimal-to-unique ladder.`,
        }),
  };
}

/**
 * POST .../lineup/gpp-fill's answer on the GPP tab's served board: { ok: true, result } or { ok: false, status, code,
 * message, log? }. The body is checked first (400); then the curves (`loadCurves()` -> { curves } or { error }) and the
 * copies measurer, built on the board object so its field table is built once per board. A board whose copies cannot be
 * estimated has no ladder: the answer says why. result also carries `blanks`: the seats with no copies figure, which never
 * appear on the ladder (named at the panel's foot). `tab` "cash" (the Cash tab's served board, tester's crawl F18): the
 * finishes are the highest-scoring by Cash's basis (../lineup/cash.js cashBasis: the projection, or TwoGun's median on a
 * TwoGun board), no curves and no copies; a basis Cash cannot build on is said as the answer's reason.
 */
export function gppFillAnswer(board, body, { loadCurves, now = Date.now, tab = "gpp" }) {
  const rows = lineupRows(board);
  const kind = tab === "cash" ? "cash" : "gpp";
  const checked = validateFillBody(body, rows, { kind });
  if (checked.error) return { ok: false, status: 400, code: "VALIDATION_ERROR", message: checked.error };
  if (kind === "cash") {
    const basis = cashBasis(rows, board?.mode?.cashMode ?? "current");
    if (basis.fatal)
      return {
        ok: true,
        result: {
          kind,
          steps: [],
          unknownTop: null,
          frontierSize: 0,
          floor: null,
          stoppedBy: "floor",
          reason: basis.fatal,
        },
      };
    try {
      const { noNotes, ...frontierArgs } = checked;
      // Off best on the fill's own basis: the meter's projection best, or the best median lineup on a TwoGun board.
      const off =
        basis.basis === "proj"
          ? meterOffBest(board, rows, checked.excludes)
          : basisOffBest(rows, checked.excludes, basis.basis);
      const found = fillFrontier({
        rows,
        ...frontierArgs,
        kind,
        objective: basis.basis,
        boardMode: board?.mode?.cashMode ?? "current",
        offBestOf: off.offBestOf,
        now,
      });
      return {
        ok: true,
        result: {
          ...found,
          basis: basis.basis,
          bestProj: off.best,
          notes: [...noNotes, ...(found.notes ?? [])],
          blanks: [],
        },
      };
    } catch (e) {
      return {
        ok: false,
        status: 500,
        code: "GPP_FILL_FAILED",
        message: "Could not fill the rest of this CASH lineup.",
        log: { message: "showdown cash fill: failed", extra: { error: e.message, stack: e.stack } },
      };
    }
  }
  const loaded = loadCurves();
  if (loaded.error)
    return {
      ok: false,
      status: 500,
      code: "GPP_FILL_FAILED",
      message: `GPP fill the rest needs the copies estimate: ${loaded.error}`,
      log: { message: "showdown gpp fill: the field curves could not be loaded", extra: { error: loaded.error } },
    };
  try {
    let m;
    try {
      m = gppCopiesMeasurer({
        rows,
        game: board.game ?? null,
        curves: loaded.curves,
        field: checked.field,
        cacheKey: board,
      });
    } catch (e) {
      const why = refusalSentence(e);
      if (!why) throw e;
      m = { error: why };
    }
    if (m.error)
      return {
        ok: true,
        result: { steps: [], unknownTop: null, frontierSize: 0, floor: null, stoppedBy: "floor", reason: m.error },
      };
    const { noNotes, frontier, ...frontierArgs } = checked;
    if (frontier) {
      const result = openFrontier(fillFrontier, { rows, ...frontierArgs, measure: m.measure, now });
      // Ran out of time: the page draws no line, and the log says so.
      const log =
        result.stoppedBy === "time"
          ? { log: { message: "showdown gpp frontier: out of time", extra: { points: result.points.length } } }
          : {};
      return { ok: true, result, ...log };
    }
    const blanks = copiesBlanksOf(rows);
    const off = meterOffBest(board, rows, checked.excludes);
    const found = fillFrontier({ rows, ...frontierArgs, measure: m.measure, offBestOf: off.offBestOf, now });
    return {
      ok: true,
      result: { ...found, bestProj: off.best, notes: [...noNotes, ...(found.notes ?? [])], blanks },
    };
  } catch (e) {
    return {
      ok: false,
      status: 500,
      code: "GPP_FILL_FAILED",
      message: "Could not fill the rest of this GPP lineup.",
      log: { message: "showdown gpp fill: failed", extra: { error: e.message, stack: e.stack } },
    };
  }
}
