// The Showdown GPP hint (Adam 12:55 PM 12-24: "dont prevent me from building lineups you dont consider optimal, just dont
// spit them out yourself, and have a way of telling me -- you can be more optimal while still being unique"). For a GPP
// lineup Adam made himself, the best lineup of the SAME shape (../lineup/sd-gpp-shapes.js shapeParts) that projects higher
// than his and has at most the Max copies dial's estimated copies (./gpp-copies.js, the meter's own copies measure), with
// his locked men kept. It only tells: nothing is blocked, edited or replaced; the page shows one quiet line with a Load.
//   POST /api/showdown/<key>/lineup/gpp-hint   body {cpt, flex[5], locks?, excludes?, no?, includes?, maxCopies, field?, teamLimits?}; writes nothing
// no: the GPP tab's NO men, obeyed as Build obeys them (../lineup/showdown-no.js applySuggestionNo); includes: the GPP tab's
// included men, read only so an included NO man is kept, as Build keeps him.
// teamLimits: the GPP tab's per-team Min and Max (Adam 2:07 PM 12-24, ../lineup/showdown.js readTeamLimits): a suggestion keeps
// them, his locked men winning over them (liftTeamLimits).
// stacks: the GPP tab's stacks (Adam 8:25 PM 12-24, ../lineup/showdown.js readStacks), sent only while one is on: a suggestion
// keeps them (the build's own stacksGate); his own lineup is never judged by them.
// lineupRules: the GPP tab's group limits and if-then rules (Adam 8:22 PM 12-24, ../lineup/showdown-rules.js), sent only while one is on: a suggestion keeps them,
// his locked men winning over a rule as in a build; his own lineup is never judged by them.
// The search is the Optimizer's own (../lineup/showdown.js exactSearch with the shape gate and the copies check on each
// finished lineup, as ../lineup/showdown-multi.js runs it in GPP build mode), on the GPP tab's served board.
// Pure apart from the curves, which come in through loadCurves.
import {
  exactSearch,
  SHOWDOWN_MAX_FROM_TEAM,
  readTeamLimits,
  liftTeamLimits,
  readStacks,
  compileStacks,
  stacksGate,
  joinGates,
} from "../lineup/showdown.js?v=7d91138e9f";
import { readShowdownRules, rulesByPerson, prepareShowdownRules } from "../lineup/showdown-rules.js?v=7d91138e9f";
import { showdownBoard, SHOWDOWN_CAP } from "../lineup/showdown-multi.js?v=7d91138e9f";
import { buildPool } from "../lineup/showdown-pool.js?v=7d91138e9f";
import { shapeParts, shapeWords, shapeGate, copiesDial } from "../lineup/sd-gpp-shapes.js?v=7d91138e9f";
import { refusalSentence } from "../lineup/sd-field-dp.js?v=7d91138e9f";
import { validateMeterBody } from "./meter-answer.js?v=7d91138e9f";
import { lineupRows } from "./lineup-rows.js?v=7d91138e9f";
import { gppCopiesMeasurer } from "./gpp-copies.js?v=7d91138e9f";
import { applySuggestionNo } from "../lineup/showdown-no.js?v=7d91138e9f"; // NO, Build's own rule (applyShowdownNo) for one lineup
import { readIncludes } from "../lineup/showdown-includes.js?v=7d91138e9f";

const HINT_FIELDS = [
  "cpt",
  "flex",
  "locks",
  "excludes",
  "no",
  "includes",
  "maxCopies",
  "field",
  "teamLimits",
  "stacks",
  "lineupRules",
];
const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const hasId = (v) => (typeof v === "string" && v !== "") || (typeof v === "number" && Number.isFinite(v));
const round2 = (n) => Math.round(n * 100) / 100;
// A suggestion must beat his lineup by at least a hundredth of a point: the same six men summed in another order never count.
const MIN_GAIN = 0.005;

export const NO_BETTER_SENTENCE = "No better unique lineup in this shape.";

/**
 * The hint body checked against the board's rows: { error } or { cptId, flexIds, locks, excludes, field, maxCopies }.
 * The lineup, excludes and field are the meter's checks (validateMeterBody); maxCopies is required: a number above 0, or
 * null for no limit (the dial left blank); locks are candidate ids, each one of the lineup's own six (his Captain by his
 * Captain id, a FLEX man by his FLEX id), once each.
 */
export function validateHintBody(body, rows) {
  if (!body || typeof body !== "object" || Array.isArray(body))
    return { error: "The request must be an object of {cpt, flex, locks, excludes, maxCopies, field}." };
  const unknown = Object.keys(body).find((k) => !HINT_FIELDS.includes(k));
  if (unknown) return { error: `Unknown field "${unknown}"; send {cpt, flex, locks, excludes, maxCopies, field}.` };
  const { locks, maxCopies, teamLimits, no, includes, stacks, lineupRules, ...meterBody } = body;
  const m = validateMeterBody(meterBody, rows);
  if (m.error) return { error: m.error };
  if (!Object.hasOwn(body, "maxCopies"))
    return { error: "maxCopies is missing: send the Max copies dial, or null for no limit." };
  if (maxCopies !== null && !(isNum(maxCopies) && maxCopies > 0))
    return { error: "maxCopies must be a number above 0, or null for no limit." };
  const cptId = String(m.cpt.cptId);
  const flexIds = m.flex.map((r) => String(r.id));
  const own = new Set([cptId, ...flexIds]);
  let lockIds = [];
  if (locks !== undefined && locks !== null) {
    if (!Array.isArray(locks) || !locks.every(hasId)) return { error: "locks must be an array of player ids." };
    lockIds = locks.map(String);
    const stray = lockIds.find((id) => !own.has(id));
    if (stray) return { error: `locks names ${stray}, who is not in this lineup in that seat.` };
    if (new Set(lockIds).size !== lockIds.length) return { error: "locks names a player twice." };
  }
  const board = showdownBoard(rows);
  const limits = readTeamLimits(teamLimits, board.teams, null);
  if (limits.error) return { error: limits.error };
  const stackRead = readStacks(stacks);
  if (stackRead.error) return { error: stackRead.error };
  const ruleRead = readShowdownRules(lineupRules);
  if (ruleRead.error) return { error: ruleRead.error };
  // The GPP tab's includes, read as Build reads them (readIncludes, one lineup): only so an included NO man is kept.
  const inc = readIncludes(includes ?? [], showdownBoard(rows, m.excludes), { locks: lockIds });
  if (inc.error) return { error: inc.error };
  // NO as Build obeys it: a NO man the hint would pick on its own is left out; one he locked in this lineup or included is kept.
  const noRead = applySuggestionNo({ no, board, lockIds, includePeople: inc.people, excludes: m.excludes });
  if (noRead.error) return { error: noRead.error };
  return {
    cptId,
    flexIds,
    locks: lockIds,
    excludes: noRead.excludes,
    field: m.field,
    maxCopies,
    teamLimits: limits.limits,
    // Only while one is on, so a body without stacks is checked to exactly what it was.
    ...(stackRead.stacks ? { stacks: stackRead.stacks } : {}),
    ...(ruleRead.rules.length ? { lineupRules: rulesByPerson(ruleRead.rules, board.personOf) } : {}),
  };
}

/**
 * The hint for one lineup, pure. `rows`: lineupRows of the served board; `cptId`, `flexIds`: his lineup (candidate ids);
 * `locks`: his locked candidate ids (kept in the suggestion, in the same seat); `excludes`: the Optimizer's; `maxCopies`:
 * the dial (null: no limit); `measure(six)`: the copies of six search candidates (Captain first), a number or null;
 * `stacks`: readStacks' form or null, kept by the suggestion.
 * Returns { hint, shape, words?, reason? }: hint is { slots: [{ slot, id, personId }], proj, gain, copies, salary } or
 * null; shape is his lineup's shape key (null when it has none, with the reason). A lineup with no copies figure never
 * passes a set limit.
 */
export function pickGppHint({
  rows,
  cptId,
  flexIds,
  locks = [],
  excludes = [],
  maxCopies,
  measure,
  teamLimits = null,
  stacks = null,
  lineupRules = null,
  cap = SHOWDOWN_CAP,
}) {
  const board = showdownBoard(rows, excludes);
  const his = [cptId, ...flexIds].map((id) => board.byCand.get(String(id)));
  if (his.some((c) => !c)) return { hint: null, shape: null, reason: "A man in this lineup is not on this board." };
  const s = shapeParts(his.map((c) => ({ team: c.team, pos: c.realPos ?? c.pos })));
  if (s.key === null)
    return { hint: null, shape: null, reason: `This lineup has no shape key (${s.reason}), so there is no hint.` };
  if (his.some((c) => !isNum(c.proj)))
    return {
      hint: null,
      shape: s.key,
      reason: "A man in this lineup has no projection, so a better lineup cannot be measured against it.",
    };
  const hisScore = his.reduce((a, c) => a + c.proj, 0);
  const lockSet = new Set(locks.map(String));
  const pool = buildPool(board, lockSet, "proj", [], undefined); // notes are the Optimizer's; the hint says nothing about the pool
  const leafCheck = (six) => copiesDial(maxCopies === null ? null : measure(six), maxCopies);
  // The team limits hold in the suggestion; his locked men win over them, as in a build.
  const limits = liftTeamLimits(
    teamLimits ?? readTeamLimits(null, board.teams, null).limits,
    [...lockSet].map((id) => board.byCand.get(id)?.team).filter((t) => t !== undefined),
  ).limits;
  // The tab's rules hold in the suggestion as in a build, his locked men winning over them (../lineup/showdown-rules.js).
  const ready = lineupRules
    ? prepareShowdownRules(lineupRules, {
        board,
        pool,
        locked: [...lockSet].map((id) => board.byCand.get(id)).filter(Boolean),
        nameOf: (p) => board.rowOfPerson.get(p)?.name ?? p,
      })
    : null;
  // A 0% maximum exposure is a forbid in every lineup and holds in the suggestion; a share or other maximum shapes Build only.
  const inner = joinGates(
    stacks ? stacksGate(compileStacks(stacks, board.teams)) : null,
    ready ? ready.gateFor(ready.forbids) : null,
  );
  // A rule's raise or cut, as Build scores it: his lineup and the suggestion are each measured on their own raised total, and the search runs on
  // the largest figures with each finished lineup's own total deciding (exactSearch leafScore).
  const boosting = Boolean(ready?.boosting);
  const totalOf = (six) => (boosting ? ready.total(six) : six.reduce((a, c) => a + c.score, 0));
  const hisTotal = boosting ? totalOf(his.map((c) => ({ ...c, score: c.proj }))) : hisScore;
  const poolById = new Map(pool.map((c) => [c.id, c]));
  const found = exactSearch(boosting ? ready.boostPool(pool) : pool, {
    lockIds: [...lockSet],
    cap,
    maxFromTeam: SHOWDOWN_MAX_FROM_TEAM,
    floor: hisTotal + MIN_GAIN,
    // The tab's stacks and rules hold in the suggestion as in a build (stacksGate, the build's own).
    ruleGate: shapeGate(s.parts, { inner, leafCheck }),
    teamLimits: limits,
    leafScore: boosting ? ready.leafScore : null,
  });
  if (!found) return { hint: null, shape: s.key, reason: NO_BETTER_SENTENCE };
  const best = found.map((c) => poolById.get(c.id) ?? c);
  const flex = best
    .filter((c) => c.pos !== "CPT")
    .sort((a, b) => b.score - a.score || a.salary - b.salary || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const men = [best.find((c) => c.pos === "CPT"), ...flex];
  const score = totalOf(men);
  const copies = measure(men);
  const fired = boosting ? ready.fired(men) : [];
  return {
    hint: {
      slots: men.map((c) => ({ slot: c.pos === "CPT" ? "CPT" : "FLEX", id: c.id, personId: c.personId })),
      proj: round2(men.reduce((a, c) => a + c.score, 0)),
      gain: round2(score - hisTotal), // on the raised totals while a raise or cut is live
      copies: isNum(copies) ? copies : null,
      salary: men.reduce((a, c) => a + c.salary, 0),
      ...(fired.length ? { boost: { proj: round2(score), rules: fired } } : {}), // a rule's raise or cut changed the suggestion
    },
    shape: s.key,
    words: shapeWords(men.map((c) => ({ team: c.team, pos: c.realPos ?? c.pos }))),
  };
}

/**
 * POST .../lineup/gpp-hint's answer on the GPP tab's served board: { ok: true, result } or { ok: false, status, code,
 * message, log? }. The body is checked first (400); then the curves (`loadCurves()` -> { curves } or { error }) and the
 * copies measurer, built on the board object so its field table is built once per board. A board whose copies cannot be
 * estimated gives no hint under a copies limit, said in `reason`.
 */
export function gppHintAnswer(board, body, { loadCurves }) {
  const rows = lineupRows(board);
  const checked = validateHintBody(body, rows);
  if (checked.error) return { ok: false, status: 400, code: "VALIDATION_ERROR", message: checked.error };
  const loaded = loadCurves();
  if (loaded.error)
    return {
      ok: false,
      status: 500,
      code: "GPP_HINT_FAILED",
      message: `The GPP hint needs the copies estimate: ${loaded.error}`,
      log: { message: "showdown gpp hint: the field curves could not be loaded", extra: { error: loaded.error } },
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
    if (m.error && checked.maxCopies !== null)
      return { ok: true, result: { hint: null, shape: null, reason: `No hint: ${m.error}` } };
    const measure = m.error ? () => null : m.measure;
    return { ok: true, result: pickGppHint({ rows, ...checked, measure }) };
  } catch (e) {
    return {
      ok: false,
      status: 500,
      code: "GPP_HINT_FAILED",
      message: "Could not look for a better lineup in this shape.",
      log: { message: "showdown gpp hint: failed", extra: { error: e.message, stack: e.stack } },
    };
  }
}
