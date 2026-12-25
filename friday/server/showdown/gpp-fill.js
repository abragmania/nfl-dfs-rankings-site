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
// The search is the Optimizer's own (../lineup/showdown.js exactSearch), with a copies check on each finished lineup as
// ./gpp-hint.js and GPP build mode run it. Pure apart from the curves, which come in through loadCurves.
import { exactSearch, SHOWDOWN_MAX_FROM_TEAM, readTeamLimits, liftTeamLimits, heldWord } from "../lineup/showdown.js?v=5d2c9e68b8";
import { showdownBoard, SHOWDOWN_CAP } from "../lineup/showdown-multi.js?v=5d2c9e68b8";
import { buildPool } from "../lineup/showdown-pool.js?v=5d2c9e68b8";
import { leafGate, scoreFloor, copiesDial } from "../lineup/sd-gpp-shapes.js?v=5d2c9e68b8";
import { readIncludes } from "../lineup/showdown-includes.js?v=5d2c9e68b8";
import { applySuggestionNo } from "../lineup/showdown-no.js?v=5d2c9e68b8"; // NO, Build's own rule (applyShowdownNo) for one lineup
import { refusalSentence } from "../lineup/sd-field-dp.js?v=5d2c9e68b8";
import { checkMeterField } from "./meter-answer.js?v=5d2c9e68b8";
import { lineupRows } from "./lineup-rows.js?v=5d2c9e68b8";
import { gppCopiesMeasurer, copiesBlanksOf } from "./gpp-copies.js?v=5d2c9e68b8";

const FILL_FIELDS = ["locks", "includes", "excludes", "no", "withinPct", "field", "teamLimits"];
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
 * the meter's field size.
 */
export function validateFillBody(body, rows) {
  if (!body || typeof body !== "object" || Array.isArray(body))
    return { error: "The request must be an object of {locks, includes, excludes, withinPct, field}." };
  const unknown = Object.keys(body).find((k) => !FILL_FIELDS.includes(k));
  if (unknown) return { error: `Unknown field "${unknown}"; send {locks, includes, excludes, withinPct, field}.` };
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
  if (!Array.isArray(body.locks) || !body.locks.every(hasId))
    return { error: "locks must be an array of player ids: lock the seats you want kept first." };
  const lockIds = body.locks.map(String);
  if (lockIds.length === 0) return { error: "Lock at least one seat first; the rest is filled around it." };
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
  if (!Object.hasOwn(body, "withinPct"))
    return { error: "withinPct is missing: send the GPP build mode's Within % of best." };
  if (!isNum(body.withinPct) || body.withinPct < 0 || body.withinPct > 100)
    return { error: "withinPct must be a number from 0 to 100." };
  const f = checkMeterField(body.field);
  if (f.error) return { error: f.error };
  const limits = readTeamLimits(body.teamLimits, board.teams, null);
  if (limits.error) return { error: limits.error };
  // NO as Build obeys it (tester on the live site, 12-24: a NO man was in suggested finishes): a NO man the fill would pick
  // on its own joins the excludes; one he locked, seated or included is kept.
  const no = applySuggestionNo({ no: body.no, board, lockIds, includePeople: inc.people, excludes });
  if (no.error) return { error: no.error };
  return {
    lockIds,
    includePeople: inc.people,
    excludes: no.excludes,
    withinPct: body.withinPct,
    field: f.field,
    teamLimits: limits.limits,
    noNotes: no.notes,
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

/**
 * The fill frontier, pure. `rows`: lineupRows of the served GPP board; `lockIds`, `includePeople`, `excludes`, `withinPct`
 * as validateFillBody gives them; `measure(six)`: the copies of six search candidates (Captain first), a number or null;
 * `now`: the clock (tests pass their own). Returns {
 *   steps: [{ slots: [{ slot, id, personId, name, team, pos, locked }], proj, copies, salary, lost, copiesDropped }],
 *   unknownTop: a finish (as a step, copies null, plus `why`: the seats with no ownership or no projection, named) when the
 *     highest-projected finish has no copies figure, else null,
 *   frontierSize: the walk's finishes before thinning, floor: the projection the walk stops under (Within % of the top),
 *   stoppedBy: "floor" | "steps" | "time", reason?: a sentence when there are no steps }.
 * lost: points under the highest-projected finish; copiesDropped: copies under the first step's.
 */
export function fillFrontier({
  rows,
  lockIds,
  includePeople = [],
  excludes = [],
  withinPct,
  measure,
  teamLimits = null,
  cap = SHOWDOWN_CAP,
  budgetMs = FILL_BUDGET_MS,
  now = Date.now,
}) {
  const deadline = now() + budgetMs;
  const board = showdownBoard(rows, excludes);
  const lockSet = new Set(lockIds.map(String));
  const includeSet = new Set(includePeople.map(String));
  // The team limits, his locked and included men winning over them (each lift said in `notes`).
  const lifted = liftTeamLimits(
    teamLimits ?? readTeamLimits(null, board.teams, null).limits,
    [
      ...[...lockSet].map((id) => board.byCand.get(id)?.team).filter((t) => t !== undefined),
      ...[...includeSet].map((p) => board.rowOfPerson.get(p)?.team).filter((t) => t !== undefined),
    ],
    heldWord(lockSet.size, includeSet.size),
  );
  const pool = buildPool(board, lockSet, "proj", [], undefined, includeSet); // notes are the Optimizer's; the fill says nothing about the pool
  // One copies figure per lineup per request: the walk meets the same finished lineups again under each lower cap.
  const known = new Map();
  const copiesOf = (six) => {
    const k = `${six[0].id}|${six
      .slice(1)
      .map((c) => c.id)
      .sort()
      .join(",")}`;
    if (!known.has(k)) known.set(k, measure(six));
    return known.get(k);
  };
  let timedOut = false;
  const search = (leafCheck, floor) => {
    const stats = {};
    const best = exactSearch(pool, {
      lockIds: [...lockSet],
      cap,
      maxFromTeam: SHOWDOWN_MAX_FROM_TEAM,
      floor,
      includePeople: includeSet.size ? includeSet : null,
      ruleGate: leafCheck ? leafGate(leafCheck) : null,
      deadline,
      stats,
      teamLimits: lifted.limits,
    });
    if (stats.timedOut) timedOut = true;
    return best;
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
      score: six.reduce((a, c) => a + c.score, 0),
      copies: isNum(copies) ? copies : null,
      salary: six.reduce((a, c) => a + c.salary, 0),
    };
  };
  const out = (steps, extra) => ({
    steps,
    unknownTop: null,
    frontierSize: steps.length,
    floor: null,
    notes: lifted.notes,
    ...extra,
  });

  const topMen = search(null, -Infinity);
  if (!topMen)
    return out([], {
      stoppedBy: timedOut ? "time" : "floor",
      reason: timedOut
        ? "The search ran out of time before it found a finish."
        : "No legal lineup holds these locks with the excludes, includes and team limits set.",
    });
  const top = finish(topMen);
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
    if (timedOut) {
      stoppedBy = "time";
      break;
    }
    if (walk.length >= MAX_WALK) {
      stoppedBy = "steps";
      break;
    }
    const limit = walk[walk.length - 1].copies * WALK_RATIO;
    if (!(limit > 0)) break; // no copies at all: nothing can be more unique
    const m = search((six) => copiesDial(copiesOf(six), limit), floor);
    if (!m) {
      if (timedOut) stoppedBy = "time";
      break;
    }
    walk.push(finish(m));
  }
  const shown = thinFrontier(walk);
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
  const step = (f) => ({
    slots: f.slots,
    proj: round2(f.score),
    copies: f.copies,
    salary: f.salary,
    lost: round2(top.score - f.score),
    copiesDropped: first && isNum(f.copies) ? f.copies - first.copies : null,
  });
  return {
    steps: shown.map(step),
    unknownTop: unknownTop ? { ...step(unknownTop), why: blankWhy(unknownTop.slots) } : null,
    frontierSize: walk.length,
    floor: floor === null ? null : round2(floor),
    stoppedBy,
    notes: lifted.notes, // a team limit his locked or included men passed, lifted for this answer

    ...(walk.length
      ? {}
      : {
          reason: lockedBlank.length
            ? `Locked ${lockedBlank.map((s) => `${s.name} (${seatWord(s)})`).join(", ")} ${lockedBlank.length === 1 ? "has" : "have"} no ownership or no projection, so no finish around ${lockedBlank.length === 1 ? "him" : "them"} has a copies figure.`
            : `No finish within ${withinPct}% of the top has a copies estimate, so there is no optimal-to-unique ladder.`,
        }),
  };
}

/**
 * POST .../lineup/gpp-fill's answer on the GPP tab's served board: { ok: true, result } or { ok: false, status, code,
 * message, log? }. The body is checked first (400); then the curves (`loadCurves()` -> { curves } or { error }) and the
 * copies measurer, built on the board object so its field table is built once per board. A board whose copies cannot be
 * estimated has no ladder: the answer says why. result also carries `blanks`: the seats with no copies figure, which never
 * appear on the ladder (named at the panel's foot).
 */
export function gppFillAnswer(board, body, { loadCurves, now = Date.now }) {
  const rows = lineupRows(board);
  const checked = validateFillBody(body, rows);
  if (checked.error) return { ok: false, status: 400, code: "VALIDATION_ERROR", message: checked.error };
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
    const blanks = copiesBlanksOf(rows);
    const { noNotes, ...frontierArgs } = checked;
    const found = fillFrontier({ rows, ...frontierArgs, measure: m.measure, now });
    return { ok: true, result: { ...found, notes: [...noNotes, ...(found.notes ?? [])], blanks } };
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
