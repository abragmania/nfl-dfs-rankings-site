// Showdown lineup builder (PROJECT.md D39): one Captain (1.5x points at the Captain price) plus five FLEX of any
// position including K and DST, $50,000. A thin wrapper around the classic optimiser (server/lineup/optimize.js),
// which is used unchanged:
//   - every person on the showdown board becomes two candidates: a Captain (position "CPT", 1.5x projection,
//     Captain price, Captain ownership) and a FLEX (real position, FLEX price, FLEX ownership). Both carry the person's id as their DraftKings key, so the optimiser never rosters one man twice;
//   - slots are CPT plus FLEX x5, FLEX accepts QB/RB/WR/TE/K/DST;
//   - at most five from one team, so both teams appear (DraftKings requires it).
// Locks and excludes use candidate ids: a person's FLEX id (row.id) means his FLEX candidate for a lock, and a
// Captain id (row.cptId) means his Captain candidate. Excluding a FLEX id (row.id) removes the person entirely;
// excluding a Captain id removes only his Captain candidate. Rows flagged "no projection" are never auto-rostered
// (the classic optimiser's own rule, kept because the candidates carry the row's flags and override), nor is a
// projection of 0 or less; injury status never filters (rosterable below).
// The lineups maximise projection: the "lev" and "projMinusOwn" objectives are retired (Adam 2026-10-15, Lev
// measure to be redesigned; projection minus ownership removed), and a request naming one is built on projection
// with the classic optimiser's note (optimize.js retiredObjectiveNote).
import { optimizeLineup, retiredObjectiveNote, failure } from "./optimize.js?v=8b54b9438f";
import { BUILD_CEILING_MS, singleBuildCeilingSentence } from "./build-control.js?v=8b54b9438f"; // pure leaf: the ten minute limit and its sentence
import { objectiveScore, figureOf, FIGURE_BUILDS } from "./objective.js?v=8b54b9438f"; // pure; the classic Optimizer's median scoring
import { rowIsOut, twogunCallsOut } from "../rank/sidelined.js?v=8b54b9438f"; // pure
import { listNames } from "./soft.js?v=8b54b9438f"; // pure; "A, B and C"
import {
  validateLineupRules,
  compileLineupRules,
  lrMembership,
  rulesCanHold,
  brokenRule,
  triReach,
} from "./if-rules.js?v=8b54b9438f"; // pure; the if-then rules' one engine, which the stacks are written in

export const SHOWDOWN_SLOTS = Object.freeze(["CPT", "FLEX", "FLEX", "FLEX", "FLEX", "FLEX"]);
export const SHOWDOWN_FLEX = Object.freeze(["QB", "RB", "WR", "TE", "K", "DST"]);
export const SHOWDOWN_MAX_FROM_TEAM = 5;
export const CPT_MULTIPLIER = 1.5;

const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const hasId = (v) => v !== null && v !== undefined && String(v) !== "";

// Per-team Min and Max (Adam 2:07 PM 12-24: force a shape such as 5-1 or 4-2 toward one team). A Min is 0 to 6, a Max 1 to 5
// (DraftKings caps a team at five of the six); blank Min is 0 and blank Max is five, the old Max per team's default.
export const TEAM_MIN_TOP = SHOWDOWN_SLOTS.length;
export const TEAM_MAX_TOP = SHOWDOWN_MAX_FROM_TEAM;
const wholeIn = (v, lo, hi) => v === null || v === undefined || (Number.isInteger(v) && v >= lo && v <= hi);

/**
 * The per-team limits of one showdown, read against its `teams` (the board's two). `given`: settings.teamLimits,
 * {"<team>": {min, max}}, each a whole number, or null or absent for a blank box. `legacyMax`: the older single Max per team
 * (3, 4 or 5; null or absent is DraftKings' five), still sent by saved settings: the Max of every team with no Max of its own.
 * Returns { limits: Map team -> {min, max} } or { error } with a plain sentence: a box out of range, a team not in this game,
 * a Min above its team's Max, Mins adding past six, or Maxes adding under six (no lineup of six could keep them). Pure; the
 * request checks (server/showdown/generate-request.js) and every build path share it.
 */
export function readTeamLimits(given, teams, legacyMax) {
  const base = legacyMax ?? SHOWDOWN_MAX_FROM_TEAM;
  const raw = given === undefined || given === null ? {} : given;
  if (typeof raw !== "object" || Array.isArray(raw)) return { error: "teamLimits must be an object keyed by team." };
  const list = Array.isArray(teams) ? teams : [];
  for (const [team, v] of Object.entries(raw)) {
    if (!list.includes(team)) return { error: `teamLimits names ${team}, which is not a team in this game.` };
    if (v === null || v === undefined) continue;
    if (typeof v !== "object" || Array.isArray(v) || Object.keys(v).some((k) => k !== "min" && k !== "max"))
      return { error: `teamLimits for ${team} must be {min, max}.` };
    if (!wholeIn(v.min, 0, TEAM_MIN_TOP))
      return { error: `${team}'s Min must be a whole number from 0 to ${TEAM_MIN_TOP}, or blank.` };
    if (!wholeIn(v.max, 1, TEAM_MAX_TOP))
      return { error: `${team}'s Max must be a whole number from 1 to ${TEAM_MAX_TOP}, or blank for no limit.` };
  }
  const limits = new Map();
  for (const team of list) {
    const v = raw[team] ?? {};
    limits.set(team, { min: v.min ?? 0, max: v.max ?? base });
  }
  for (const [team, l] of limits)
    if (l.min > l.max) return { error: `${team}'s Min (${l.min}) is above its Max (${l.max}).` };
  const pairs = [...limits];
  const sum = (k) => pairs.reduce((a, [, l]) => a + l[k], 0);
  const words = (k) => pairs.map(([t, l]) => `${t} ${l[k]}`).join(", ");
  if (sum("min") > SHOWDOWN_SLOTS.length)
    return {
      error: `The team Mins add to ${sum("min")} (${words("min")}), but a lineup holds only ${SHOWDOWN_SLOTS.length}.`,
    };
  if (pairs.length === 2 && sum("max") < SHOWDOWN_SLOTS.length)
    return {
      error: `The team Maxes add to ${sum("max")} (${words("max")}), but a lineup holds ${SHOWDOWN_SLOTS.length}.`,
    };
  return { limits };
}

/**
 * His locks win over the team limits (Adam: never stop him doing what he wants), as classic's do (multi-search.js teamCapsOf,
 * count-rules.js liftForLocks). `held`: the team of each locked (or included) man. A team whose held men pass its Max has its
 * Max raised to their count, and a team whose Min the other team's held men leave no room for has its Min lowered to the room
 * left, each for this build only, with a note naming the team. `word`: what the held men are ("locked", "included", "locked
 * and included"). Returns { limits, notes }; the limits given are never changed. Pure.
 */
export function liftTeamLimits(limits, held, word = "locked") {
  const counts = new Map();
  for (const t of held ?? []) counts.set(t, (counts.get(t) ?? 0) + 1);
  const total = (held ?? []).length;
  const out = new Map();
  const notes = [];
  for (const [team, l] of limits ?? []) {
    const n = counts.get(team) ?? 0;
    let { min, max } = l;
    // Never past DraftKings' own five: six held men from one team is refused by the DraftKings rule, not lifted to.
    const raised = Math.min(n, TEAM_MAX_TOP);
    if (raised > max) {
      notes.push(
        `${n} of your ${word} men are from ${team}, past its Max of ${max}; they win, so ${team} may have ${raised} in these lineups.`,
      );
      max = raised;
    }
    const room = SHOWDOWN_SLOTS.length - (total - n);
    if (min > room) {
      notes.push(
        `Your ${word} men leave room for only ${room} from ${team}, under its Min of ${min}; they win, so ${team}'s Min is ${room} in these lineups.`,
      );
      min = room;
    }
    out.set(team, { min, max });
  }
  return { limits: out, notes };
}

/** Whether any team limit differs from DraftKings' own rule (Min 0, Max five): a note naming what blocked a build names
 *  the team limits only then. */
export function teamLimitsSet(limits) {
  return [...(limits ?? new Map()).values()].some((l) => l.min > 0 || l.max < SHOWDOWN_MAX_FROM_TEAM);
}

/** The words for a held man's word in liftTeamLimits' notes. */
export function heldWord(lockCount, includeCount) {
  if (lockCount && includeCount) return "locked and included";
  return includeCount ? "included" : "locked";
}

/** Whether six men keep the team limits (`limits`, Map team -> {min, max}; a team not in it is held to `maxFromTeam`). Pure. */
export function keepsTeamLimits(men, limits, maxFromTeam = SHOWDOWN_MAX_FROM_TEAM) {
  const n = new Map();
  for (const c of men) n.set(c.team, (n.get(c.team) ?? 0) + 1);
  for (const [team, k] of n) if (k > (limits?.get(team)?.max ?? maxFromTeam)) return false;
  for (const [team, l] of limits ?? []) if ((n.get(team) ?? 0) < l.min) return false;
  return true;
}

/** The team limits in words for a sentence: "PHI at least 5 and at most 5; HOU at most 5". */
export function teamLimitWords(limits) {
  return [...(limits ?? new Map())]
    .map(([t, l]) => `${t} ${l.min > 0 ? `at least ${l.min} and ` : ""}at most ${l.max}`)
    .join("; ");
}

/** The sentence when no lineup can hold every included man (`names`; Adam 2026-10-19, showdown-includes.js), without its
 *  capital or full stop: the Optimizer's engine (showdown-multi.js) and Build (optimizeShowdown below) say it alike. */
export function noIncludeFitSentence(names, cap, { rules = false } = {}) {
  return `no lineup holds every included man (${listNames(names)}) under the locks, the excludes, Max per team, the $${cap.toLocaleString("en-US")} cap and the DraftKings rules${rules ? " and the lineup rules" : ""}`;
}

/** An includes-failure answer: the optimiser's infeasible shape with its totals missing, never 0 (D29; the same as Build's
 *  no-rows answer in server/showdown/optimizer-routes.js). */
const noTotals = (failed) => ({ ...failed, totalProj: null, totalOwn: null });

/** The included people (`included`, a Set of person ids) no entry of `lineup` carries: empty when the lineup holds them all.
 *  optimizeShowdown checks it before serving a lineup built with includes. Pure. */
export function includedMissing(lineup, included) {
  const seated = new Set((lineup ?? []).map((e) => e.personId));
  return [...(included ?? [])].filter((p) => !seated.has(p));
}

function idList(value) {
  if (value === null || value === undefined) return [];
  const arr = Array.isArray(value) ? value : [value];
  return arr
    .map((x) => (x && typeof x === "object" ? x.id : x))
    .filter(hasId)
    .map(String);
}

/**
 * The two candidate rows for one showdown board row. Exported for the tests.
 * Captain: id = cptId, pos "CPT", proj x1.5, salary = cptSalary (read from the CSV, never computed), own = ownCpt.
 * FLEX: id = row id, real position, salary, own = ownFlex. Both: dkId = person id.
 * A Captain row with no FLEX partner (its id is its own Captain id) or a row with no FLEX price has no FLEX
 * candidate at all: there is nothing DraftKings would let him be rostered as in a FLEX slot.
 */
export function showdownCandidates(row) {
  const out = [];
  const person = String(row.id);
  const proj = num(row.proj);
  const overrideProj = num(row.override?.proj);
  const revive = row.override?.revive === true;
  const common = {
    dkId: person,
    name: row.name,
    team: row.team,
    opp: row.opp ?? null,
    status: row.status ?? null,
    flags: Array.isArray(row.flags) ? row.flags : [],
  };
  if (hasId(row.cptId)) {
    out.push({
      ...common,
      id: String(row.cptId),
      pos: "CPT",
      rosterPositions: ["CPT"],
      salary: num(row.cptSalary),
      proj: proj === null ? null : proj * CPT_MULTIPLIER,
      own: num(row.ownCpt),
      override: { proj: overrideProj === null ? null : overrideProj * CPT_MULTIPLIER, revive },
      personId: person,
      realPos: row.pos,
    });
  }
  const hasFlex = num(row.salary) !== null && !(hasId(row.cptId) && String(row.cptId) === person);
  if (!hasFlex) return out;
  out.push({
    ...common,
    id: person,
    pos: row.pos,
    rosterPositions: [row.pos],
    salary: num(row.salary),
    proj,
    own: num(row.ownFlex),
    override: { proj: overrideProj, revive },
    personId: person,
    realPos: row.pos,
  });
  return out;
}

/** The classic optimiser's objective score for one candidate (server/lineup/optimize.js scoreOf): his projection,
 *  used only to compare the per-Captain results with each other. */
function scoreOf(c) {
  return num(c.proj) ?? 0;
}

/** May the showdown search auto-roster this candidate? A projection above 0, not flagged "no projection" unless a
 *  typed projection overrides it, and a price. One copy: showdown-multi.js imports it.
 *  Adam 2026-10-18 and D45: status never filters; a projection of 0 or less, or none, is never auto-rostered (the
 *  board sets an Out or IR man's projection to 0 (a Doubtful man plays, R82) until Adam types one above 0). A lock still puts him in. */
export function rosterable(c) {
  const overridden = num(c.override?.proj) !== null;
  if (!(num(c.proj) > 0)) return false;
  if (!overridden && (c.flags ?? []).includes("no projection")) return false;
  if (num(c.salary) === null) return false;
  return true;
}

/** The score one candidate adds in a build (the classic objectiveScore, objective.js): his projection, or for
 *  "median" TwoGun's median on his board `row`, the Captain's at 1.5x of it (D39). A figure build counts a
 *  locked man with no figure as 0, never an estimate (classic's rule). "proj" is scoreOf, so its output is unchanged. */
export function scoreFor(c, row, objective = "proj") {
  if (!Object.hasOwn(FIGURE_BUILDS, objective)) return scoreOf(c);
  return objectiveScore(row, 0, objective) * (c.pos === "CPT" ? CPT_MULTIPLIER : 1);
}

/** Why the search may not auto-roster this candidate in this build: null when it may, "figure" when only his missing
 *  TwoGun median keeps him out (classic counts these in its note), else "other". "proj" is rosterable().
 *  Median: priced, not out, a median, whatever his projection (classic rowFlags: medianOf alone decides); a revived man
 *  whom TwoGun calls OUT stays out (classic revivedOut). */
export function rosterReason(c, row, objective = "proj") {
  if (!Object.hasOwn(FIGURE_BUILDS, objective)) return rosterable(c) ? null : "other";
  if (num(c.salary) === null || rowIsOut(row)) return "other";
  if (figureOf(row, objective) === null) return "figure";
  return (c.flags ?? []).includes("revived") && twogunCallsOut(row) ? "other" : null; // his call counts only where it is in use (rank/sidelined.js)
}

/** cheapest[i][k] for k = 0..5: the sum of the k lowest salaries among flex[i..] (Infinity when fewer than k are
 *  left), the least k more men can cost. One backward pass keeping the five lowest seen, O(5n). `valueOf`: the figure
 *  summed, the salary unless given (R88: exactSearch's Max total own floor sums each man's ownership units the same way). */
export function cheapestTable(flex, valueOf = (c) => c.salary) {
  const cheapest = new Array(flex.length + 1);
  cheapest[flex.length] = [0, ...Array(5).fill(Infinity)];
  const low = []; // the five lowest salaries among flex[i..], ascending
  for (let i = flex.length - 1; i >= 0; i--) {
    const s = valueOf(flex[i]);
    if (low.length < 5) low.push(s);
    else if (s < low[4]) low[4] = s;
    for (let j = low.length - 1; j > 0 && low[j] < low[j - 1]; j--) [low[j], low[j - 1]] = [low[j - 1], low[j]];
    const row = [0];
    for (let k = 0; k < 5; k++) row.push(k < low.length ? row[k] + low[k] : Infinity);
    cheapest[i] = row;
  }
  return cheapest;
}

/**
 * The best Captain plus five FLEX by exhaustive branch-and-bound. `pool` holds only candidates that may be rostered
 * (not excluded; rosterable or locked), each with a numeric `score`. Captains are tried best first; for each, the
 * FLEX candidates are taken in score order and a branch is cut when even the best remaining scores cannot beat the
 * best lineup found so far, or when the salary is already over the cap. Returns the six candidates (Captain first)
 * or null when no legal lineup exists. `floor` is a score already achieved (the classic run's), used to prune.
 * Optional, for the showdown Optimizer (server/lineup/showdown-multi.js, Adam 2026-10-18); left out, the search and its
 * result are exactly what optimizeShowdown always had:
 *   overlap  { priors: Set<string>[], max, keyOf(candidate) } - a lineup may share at most `max` keys with each prior;
 *   stats    when given, gets { steps } (one per search node). The search has no step limit: it ends on finishing, and the
 *            caller's own time limit (server/lib/app-build.js, site-src/site-worker.js) or Stop ends it from outside;
 *   deadline epoch ms (default none): the single Build's ten minute limit (optimizeShowdown), read on the clock every 4,096
 *            steps. Past it the search returns null, never a lineup not proven best, and stats.timedOut is true;
 *   ruleGate (capt, lockedFlex, flex) -> {open(start, left), leaf(), add(c), remove(c)}: hard lineup rules (D81,
 *            showdown-rules.js searchGate), cutting every branch that breaks one or can no longer meet one.
 *   includePeople  Set of person ids every lineup must hold at Captain or FLEX (Adam 2026-10-19, showdown-includes.js):
 *            under each Captain, every included man who is not that Captain is held as a FLEX, so the role each one
 *            gets is the one the best lineup gives him. Empty or absent, the search is exactly as before.
 *   ownLimit { cap, unitsOf(candidate) }: R88 Max total own (showdown-multi.js): the six men's ownership units (each his seat's
 *            figure, max-own.js ownUnits) at or under `cap`; a man past it is skipped and a branch whose lowest-owned completion
 *            is past it is cut. The score bound ignores it, so it stays an upper bound. Absent, the search is exactly as before.
 *   teamLimits Map team -> {min, max} (readTeamLimits, already lifted for the locks): both hard. A team's Max replaces
 *            `maxFromTeam` for it; a branch that can no longer reach every team's Min with the seats left is cut. Absent,
 *            every team is held to `maxFromTeam` and the search is exactly as before.
 *   leafScore (six) -> the finished lineup's own total, for the rules' raises and cuts (showdown-rules.js): each candidate's
 *            `score` is then an upper bound on what he can add, so every cut stays sound, and a lineup is kept on its own total.
 *            Absent, a lineup's total is its scores' sum and the search is exactly as before.
 *   stepLimit the Fast build only (sd-fast.js): the most steps the search takes; past them it stops and returns the best lineup it holds (legal,
 *            above `floor`, not proven best) or null, and stats.stepped is true. Absent (Infinity), the search is exactly as before.
 * Forced men are `lockIds`. A branch whose cheapest possible completion already breaks the cap is cut (sound, so the
 * lineup found never changes).
 */
export function exactSearch(
  pool,
  {
    lockIds,
    cap,
    maxFromTeam,
    floor,
    overlap = null,
    deadline = Infinity,
    stats = null,
    ruleGate = null,
    includePeople = null,
    ownLimit = null,
    teamLimits = null,
    leafScore = null,
    stepLimit = Infinity,
  },
) {
  const maxOf = (team) => teamLimits?.get(team)?.max ?? maxFromTeam;
  const minTeams = teamLimits ? [...teamLimits].filter(([, l]) => l.min > 0).map(([t, l]) => [t, l.min]) : [];
  const locks = new Set(lockIds);
  // Every lock must be rosterable, and at most one of them can be the Captain.
  if (![...locks].every((id) => pool.some((c) => c.id === id))) return null;
  if (pool.filter((c) => c.pos === "CPT" && locks.has(c.id)).length > 1) return null;
  const lockedCaptain = pool.find((c) => c.pos === "CPT" && locks.has(c.id)) ?? null;
  const lockedFlex = pool.filter((c) => c.pos !== "CPT" && locks.has(c.id));
  const lockedPeople = new Set(lockedFlex.map((c) => c.personId));
  const byScore = (a, b) => b.score - a.score || a.salary - b.salary || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const captains = (
    lockedCaptain ? [lockedCaptain] : pool.filter((c) => c.pos === "CPT" && !lockedPeople.has(c.personId))
  ).sort(byScore);
  const flexAll = pool.filter((c) => c.pos !== "CPT" && !locks.has(c.id)).sort(byScore);
  const need = 5 - lockedFlex.length;
  if (need < 0) return null;

  // Prior-lineup overlap (minimum unique): per key, the priors holding it; over[i] counts what the lineup in hand
  // shares with prior i, and `violations` how many priors it shares more than `max` with.
  const priorsWith = new Map();
  const over = overlap ? new Int32Array(overlap.priors.length) : null;
  let violations = 0;
  if (overlap) {
    overlap.priors.forEach((keys, i) => {
      for (const k of keys) priorsWith.set(k, [...(priorsWith.get(k) ?? []), i]);
    });
  }
  const shift = (c, d) => {
    if (!overlap) return;
    for (const i of priorsWith.get(overlap.keyOf(c)) ?? []) {
      const before = over[i];
      over[i] += d;
      if (d > 0 && before === overlap.max) violations++;
      if (d < 0 && before === overlap.max + 1) violations--;
    }
  };

  let best = null;
  let bestScore = Number.isFinite(floor) ? floor - 1e-9 : -Infinity;
  let steps = 0;
  let timedOut = false;
  let stepped = false; // the Fast build's step allowance ran out

  // Includes: each included man's FLEX candidate in the pool (a man with none can only be the Captain).
  const included = includePeople && includePeople.size ? includePeople : null;
  const flexOf = new Map();
  if (included)
    for (const c of pool)
      if (c.pos !== "CPT" && included.has(c.personId) && !flexOf.has(c.personId)) flexOf.set(c.personId, c);
  for (const c of lockedFlex) shift(c, 1);
  for (const capt of captains) {
    if (lockedFlex.some((c) => c.personId === capt.personId)) continue;
    // The FLEX this Captain's lineups must hold: the locked FLEX, plus every included man who is not this Captain and
    // not already locked (his FLEX candidate is held for this Captain only). With no includes these are the locked FLEX.
    let held = lockedFlex;
    let flexOpen = flexAll;
    if (included) {
      const owed = [...included].filter((p) => p !== capt.personId && !lockedPeople.has(p));
      const men = owed.map((p) => flexOf.get(p));
      if (men.some((c) => !c)) continue;
      held = [...lockedFlex, ...men.sort(byScore)];
      const owedSet = new Set(owed);
      flexOpen = flexAll.filter((c) => !owedSet.has(c.personId));
    }
    const needHere = 5 - held.length;
    if (needHere < 0) continue;
    const baseSalary = capt.salary + held.reduce((a, c) => a + c.salary, 0);
    if (baseSalary > cap) continue;
    const baseScore = capt.score + held.reduce((a, c) => a + c.score, 0);
    const baseOwn = ownLimit ? ownLimit.unitsOf(capt) + held.reduce((a, c) => a + ownLimit.unitsOf(c), 0) : 0;
    if (ownLimit && baseOwn > ownLimit.cap) continue; // R88: this Captain with the held men is already past Max total own
    const teams = new Map();
    for (const c of [capt, ...held]) teams.set(c.team, (teams.get(c.team) ?? 0) + 1);
    if ([...teams].some(([t, n]) => n > maxOf(t))) continue;
    // The seats the team Mins still need (0 with no Min set); a branch needing more than it has left is cut.
    const owed = () => minTeams.reduce((a, [t, m]) => a + Math.max(0, m - (teams.get(t) ?? 0)), 0);
    if (owed() > needHere) continue;
    const flex = flexOpen.filter((c) => c.personId !== capt.personId);
    if (flex.length < needHere) continue;
    // Upper bound for this Captain: the best `needHere` remaining scores.
    const top = flex.slice(0, needHere).reduce((a, c) => a + c.score, 0);
    if (baseScore + top <= bestScore + 1e-9) continue;
    const cheapest = cheapestTable(flex);
    if (baseSalary + cheapest[0][needHere] > cap) continue;
    const lowOwn = ownLimit ? cheapestTable(flex, ownLimit.unitsOf) : null; // R88: the least k more men can own
    if (lowOwn && baseOwn + lowOwn[0][needHere] > ownLimit.cap) continue;
    const gate = ruleGate ? ruleGate(capt, held, flex) : null;

    const heldExtra = held.slice(lockedFlex.length); // the included men held for this Captain (none without includes)
    for (const c of heldExtra) shift(c, 1);
    shift(capt, 1);
    const pick = [];
    const dfs = (start, score, salary, own = baseOwn) => {
      if ((steps & 4095) === 0 && Date.now() >= deadline) {
        // a clock read every 4,096 steps, never a step count
        timedOut = true;
        return;
      }
      if (steps >= stepLimit) {
        stepped = true;
        return;
      }
      steps++;
      const left = needHere - pick.length;
      if (gate && !gate.open(start, left)) return;
      if (left === 0) {
        if (violations === 0 && score > bestScore + 1e-9 && (!gate || gate.leaf())) {
          // A raise or cut: the men's scores are upper bounds, and the finished lineup's own total decides (leafScore).
          const six = [capt, ...held, ...pick];
          const total = leafScore ? leafScore(six) : score;
          if (total > bestScore + 1e-9) {
            bestScore = total;
            best = six;
          }
        }
        return;
      }
      const due = minTeams.length ? owed() : 0;
      for (let i = start; i <= flex.length - left; i++) {
        // Scores fall with i, so the best this branch can reach is this candidate plus the next left-1.
        let bound = score;
        for (let j = i; j < i + left; j++) bound += flex[j].score;
        if (bound <= bestScore + 1e-9) return;
        const c = flex[i];
        if (salary + c.salary > cap) continue;
        if (salary + c.salary + cheapest[i + 1][left - 1] > cap) continue;
        const own2 = lowOwn ? own + ownLimit.unitsOf(c) : 0;
        if (lowOwn && own2 + lowOwn[i + 1][left - 1] > ownLimit.cap) continue; // R88: no completion fits under Max total own
        const n = teams.get(c.team) ?? 0;
        if (n >= maxOf(c.team)) continue;
        // A man from a team whose Min is met takes a seat the owed Mins may need.
        if (due > 0 && due - (n < (teamLimits?.get(c.team)?.min ?? 0) ? 1 : 0) > left - 1) continue;
        teams.set(c.team, n + 1);
        pick.push(c);
        shift(c, 1);
        gate?.add(c);
        if (violations === 0) dfs(i + 1, score + c.score, salary + c.salary, own2);
        gate?.remove(c);
        shift(c, -1);
        pick.pop();
        teams.set(c.team, n);
        if (timedOut || stepped) return;
      }
    };
    if (violations === 0) dfs(0, baseScore, baseSalary, baseOwn);
    if (timedOut || stepped) break;
    shift(capt, -1);
    for (const c of heldExtra) shift(c, -1);
  }
  if (stats) {
    stats.steps = steps;
    stats.timedOut = timedOut;
    if (stepped) stats.stepped = true;
  }
  return timedOut ? null : best;
}

/**
 * Builds the best showdown lineup. Returns the classic optimiser's shape ({ lineup, salaryUsed, salaryLeft,
 * totalProj, totalOwn, feasible, message, notes }) with each lineup entry also carrying personId and realPos, plus
 * `captain` (the Captain entry, or null when infeasible). salaryUsed is the Captain price plus the five FLEX prices.
 *
 * The classic optimiser (unchanged) runs first: it validates the request (unknown objective, clashing or missing
 * locks, a locked player with no price) and gives a good lineup. Its greedy-plus-swaps search is not exact, though,
 * and it cannot move a man from FLEX to Captain, so an exact branch-and-bound over every Captain and every five FLEX
 * (exactSearch above) then finds the provably best lineup. That lineup is handed back to the classic optimiser with
 * all six locked, so the result is checked for legality and presented exactly as classic presents a lineup.
 */
export function optimizeShowdown(
  rows,
  {
    objective = "proj",
    locks,
    excludes,
    cap = 50000,
    maxPerTeam: maxPerTeamGiven,
    teamLimits: teamLimitsGiven,
    includes,
    _ceilingMs,
  } = {},
) {
  // _ceilingMs: tests only, the exact search's time limit in ms (default ten minutes)
  const list = Array.isArray(rows) ? rows : [];
  // Per-team Min and Max (readTeamLimits; the older single maxPerTeam is the Max of a team with none of its own, null or absent
  // DraftKings' five). Settings that no lineup could keep are refused with their sentence; his locks and includes win below.
  const boardTeams = [...new Set(list.filter((r) => r && hasId(r.id)).map((r) => r.team))].sort();
  const readLimits = readTeamLimits(teamLimitsGiven, boardTeams, maxPerTeamGiven);
  if (readLimits.error) return { ...noTotals(failure(readLimits.error, cap)), captain: null };
  const excludeIds = new Set(idList(excludes));
  const lockIds = idList(locks);
  const includeIds = idList(includes);
  // Excluding a person's FLEX id excludes the person: his Captain candidate goes too.
  const personExcluded = new Set(list.filter((r) => excludeIds.has(String(r.id))).map((r) => String(r.id)));
  const candidates = [];
  const byCandId = new Map();
  for (const row of list) {
    if (!row || !hasId(row.id)) continue;
    for (const c of showdownCandidates(row)) {
      candidates.push(c);
      byCandId.set(c.id, c);
    }
  }
  const allExcludes = [...excludeIds];
  for (const c of candidates) if (personExcluded.has(c.personId) && !allExcludes.includes(c.id)) allExcludes.push(c.id);
  const excluded = new Set(allExcludes);
  const lockSet = new Set(lockIds);
  // Includes (Adam 2026-10-19; the route refuses a bad set first with showdown-includes.js readIncludes): the persons
  // named by FLEX or Captain id, a locked man dropped (the lock already puts him in). An id not on the board builds nothing.
  const included = new Set();
  const namesOf = (people) => [...people].map((p) => list.find((r) => r && String(r.id) === p)?.name ?? p);
  if (includeIds.length) {
    const personOf = new Map();
    for (const row of list) {
      if (!row || !hasId(row.id)) continue;
      personOf.set(String(row.id), String(row.id));
      if (hasId(row.cptId)) personOf.set(String(row.cptId), String(row.id));
    }
    const offBoard = includeIds.filter((id) => !personOf.has(id));
    if (offBoard.length)
      return {
        ...noTotals(failure(`includes names a player who is not on the board: ${offBoard.join(", ")}`, cap)),
        captain: null,
      };
    const lockedPersons = new Set(lockIds.map((id) => byCandId.get(id)?.personId).filter(hasId));
    for (const id of includeIds) if (!lockedPersons.has(personOf.get(id))) included.add(personOf.get(id));
  }
  // His locks and includes win over the team limits (liftTeamLimits): raised or lowered for this build, each said in a note.
  const heldTeams = [
    ...lockIds.map((id) => byCandId.get(id)?.team).filter((t) => t !== undefined),
    ...[...included].map((p) => list.find((r) => r && String(r.id) === p)?.team),
  ];
  const lifted = liftTeamLimits(readLimits.limits, heldTeams, heldWord(lockIds.length, included.size));
  const teamLimits = lifted.limits;
  // The classic run knows one cap for every team: the loosest, so it never refuses what the exact search may build; its lineup
  // stands only when it keeps every team's own Min and Max (checked below).
  const maxPerTeam = teamLimits.size
    ? Math.max(...[...teamLimits.values()].map((l) => l.max))
    : (maxPerTeamGiven ?? SHOWDOWN_MAX_FROM_TEAM);
  const tightLimits = [...teamLimits.values()].some((l) => l.min > 0 || l.max < maxPerTeam);
  // The classic run must not auto-roster a man the exact search refuses (rosterable: a projection of 0 or less, Adam
  // 2026-10-18 and D45), or its lineup would stand whenever the exact search cannot beat it. Unlocked only, so no
  // lock is ever also an exclude; these are left out of `excluded`, which holds Adam's own excludes. An included man
  // is not among them, so the classic check of the exact lineup below may hold him.
  const classicExcludes = [...allExcludes];
  for (const c of candidates)
    if (!lockSet.has(c.id) && !rosterable(c) && !excluded.has(c.id) && !included.has(c.personId))
      classicExcludes.push(c.id);

  // The asked objective goes to the classic optimiser as asked, so a retired one gets its note there and is built
  // on projection.
  const options = {
    excludes: classicExcludes,
    objective,
    cap,
    slots: [...SHOWDOWN_SLOTS],
    flexPositions: [...SHOWDOWN_FLEX],
    maxFromTeam: maxPerTeam,
    stackQbWith: 0,
  };

  const plain = optimizeLineup(candidates, { ...options, locks: lockIds });
  let result = plain;
  // A request the classic optimiser refused outright (bad objective, clashing or unknown locks, a lock with no price)
  // stays refused; the exact search runs only on a request it could make sense of.
  const knownObjective = objective === "proj" || retiredObjectiveNote(objective) !== null;
  const validRequest =
    plain.feasible ||
    (typeof objective === "string" &&
      knownObjective &&
      lockIds.every((id) => byCandId.has(id) && !excluded.has(id) && num(byCandId.get(id).salary) !== null) &&
      Number.isFinite(cap) &&
      cap > 0);
  if (validRequest) {
    const locked = new Set(lockIds);
    // An included man's priced rows are in the pool whatever his projection, as a lock is (Adam 2026-10-19).
    const pool = candidates
      .filter(
        (c) =>
          !excluded.has(c.id) &&
          (locked.has(c.id) || rosterable(c) || (included.has(c.personId) && num(c.salary) !== null)),
      )
      .map((c) => ({ ...c, salary: num(c.salary) ?? 0, score: scoreOf(c) }));
    // The classic run knows no includes and only the loosest team cap, so its score is no floor when there are includes or its
    // lineup breaks a team's own Min or Max.
    const plainKeepsTeams =
      plain.feasible &&
      (!tightLimits ||
        keepsTeamLimits(
          plain.lineup.map((e) => byCandId.get(String(e.id))),
          teamLimits,
        ));
    const plainScore =
      plainKeepsTeams && !included.size
        ? plain.lineup.reduce((a, e) => a + scoreOf(byCandId.get(String(e.id))), 0)
        : -Infinity;
    const searched = {};
    // No ownLimit here on purpose: R88's Max total own is a setting of the Optimizer's GPP build (showdown-multi.js); the single Build's routes never send one.
    const best = exactSearch(pool, {
      lockIds,
      cap,
      maxFromTeam: maxPerTeam,
      floor: plainScore,
      includePeople: included.size ? included : null,
      deadline: Date.now() + (num(_ceilingMs) ?? BUILD_CEILING_MS),
      stats: searched,
      teamLimits,
    });
    // The ten minute limit: the greedy lineup is not proven best, so it is not served either; the same shape as the includes failure below.
    if (searched.timedOut) return { ...noTotals(failure(singleBuildCeilingSentence(), cap)), captain: null };
    if (best) {
      const exact = optimizeLineup(candidates, { ...options, locks: best.map((c) => c.id) });
      // With includes the exact run locks all six, so its notes would call the included men locked: the classic run's stand.
      if (exact.feasible)
        result = { ...exact, notes: plain.feasible ? plain.notes : included.size ? (plain.notes ?? []) : exact.notes };
    }
    // The classic lineup never stands in for one that holds the includes: none was found, so none is built.
    if (included.size && result === plain) {
      const sentence = noIncludeFitSentence(namesOf(included), cap);
      result = noTotals(failure(`${sentence[0].toUpperCase()}${sentence.slice(1)}.`, cap));
    }
    // Nor for one that keeps the team limits.
    if (result === plain && plain.feasible && !plainKeepsTeams)
      result = noTotals(
        failure(
          `No lineup keeps the team limits (${teamLimitWords(teamLimits)}) under the locks, the excludes, the $${cap.toLocaleString("en-US")} cap and the DraftKings rules.`,
          cap,
        ),
      );
  }
  if (lifted.notes.length) result = { ...result, notes: [...lifted.notes, ...(result.notes ?? [])] };

  const lineup = (result.lineup ?? []).map((entry) => {
    const c = byCandId.get(String(entry.id));
    return { ...entry, personId: c?.personId ?? String(entry.id), realPos: c?.realPos ?? entry.pos };
  });
  // A lineup built with includes is served only if it holds every included man; a failure with a sentence, never a throw.
  if (included.size && result.feasible) {
    const missing = includedMissing(lineup, included);
    if (missing.length) {
      const sentence = `Could not build a lineup that holds ${listNames(namesOf(missing))}, who ${missing.length > 1 ? "are" : "is"} included, so no lineup was made.`;
      return { ...noTotals(failure(sentence, cap)), captain: null };
    }
  }
  return { ...result, lineup, captain: lineup.find((e) => e.slot === "CPT") ?? null, salaryUsed: result.salaryUsed };
}

// ---------- Stacks (Adam 8:25 PM 12-24): ready-made Showdown rules, written in the if-then rules' one engine (if-rules.js) ----------
// Three switches, each with its N, on the Optimizer's GPP and Cash tabs alike (settings.stacks):
//   cptQb      a QB at Captain with at least N of his own pass catchers at FLEX;
//   flexQb     a QB at FLEX with one of his pass catchers at Captain and at least N of his pass catchers in all (the Captain counted);
//   bringBack  at least N men from the other team than the stacked QB's (alone: than a QB in the lineup).
// His pass catchers are his WR and TE, and his RBs too while `rbs` is on. Switched on, every built lineup holds one of the switched-on stacks (two QB stacks on: either
// one), with the bring-back on its team, so a stack is one rule: "if no team's QB is stacked so, then no Captain", which no lineup keeps, with each man in it held to a
// seat (role "cpt" or "flex"). The search holds it exactly (stacksGate); his locks win over it (stacksLockedOut); a lineup he makes by hand is never checked against it.

export const STACK_KINDS = Object.freeze(["cptQb", "flexQb", "bringBack"]);
export const STACK_N = Object.freeze({
  cptQb: Object.freeze([1, 4]),
  flexQb: Object.freeze([1, 4]),
  bringBack: Object.freeze([1, 5]),
}); // a team holds at most five of the six, the QB one of them
const STACK_LABEL = Object.freeze({ cptQb: "Captain QB stack", flexQb: "FLEX QB stack", bringBack: "Bring-back" });
const STACK_N_WORD = Object.freeze({
  cptQb: "number of pass catchers",
  flexQb: "number of pass catchers",
  bringBack: "number from the other team",
});
const isPlain = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const catcherPos = (stacks) => (stacks.rbs ? ["RB", "WR", "TE"] : ["WR", "TE"]);

/**
 * settings.stacks checked at the boundary: {cptQb, flexQb, bringBack} each {on, n} (absent or off is off; n is checked only while on) and rbs (true: his RBs count as
 * pass catchers). Returns { stacks: { cptQb, flexQb, bringBack (each N or null for off), rbs } }, { stacks: null } when none is on, or { error } with a plain sentence.
 */
export function readStacks(raw) {
  if (raw === undefined || raw === null) return { stacks: null };
  if (!isPlain(raw)) return { error: "stacks must be an object {cptQb, flexQb, bringBack, rbs}." };
  const extra = Object.keys(raw).find((k) => !STACK_KINDS.includes(k) && k !== "rbs");
  if (extra !== undefined) return { error: `stacks has an unknown field: ${extra}.` };
  if (raw.rbs !== undefined && raw.rbs !== null && typeof raw.rbs !== "boolean")
    return { error: "Stacks: whether his RBs count as pass catchers must be true or false." };
  const out = { cptQb: null, flexQb: null, bringBack: null, rbs: raw.rbs === true };
  for (const kind of STACK_KINDS) {
    const v = raw[kind];
    if (v === undefined || v === null) continue;
    if (!isPlain(v) || Object.keys(v).some((k) => k !== "on" && k !== "n"))
      return { error: `stacks.${kind} must be {on, n}.` };
    if (v.on !== undefined && v.on !== null && typeof v.on !== "boolean")
      return { error: `${STACK_LABEL[kind]}: on must be true or false.` };
    if (v.on !== true) continue;
    const [lo, hi] = STACK_N[kind];
    if (!Number.isInteger(v.n) || v.n < lo || v.n > hi)
      return { error: `${STACK_LABEL[kind]}: the ${STACK_N_WORD[kind]} must be a whole number from ${lo} to ${hi}.` };
    out[kind] = v.n;
  }
  return { stacks: STACK_KINDS.some((k) => out[k] !== null) ? out : null };
}

/** The stack rule's short name (at most 60 characters, the rules' own limit): "Captain QB +2 or FLEX QB +1, bring-back 1". */
export function stackName(stacks) {
  const forms = [];
  if (stacks.cptQb !== null) forms.push(`Captain QB +${stacks.cptQb}`);
  if (stacks.flexQb !== null) forms.push(`FLEX QB +${stacks.flexQb}`);
  const stack = forms.length ? `${forms.join(" or ")}${stacks.rbs ? " (RBs count)" : ""}` : "";
  const back = stacks.bringBack === null ? "" : `bring-back ${stacks.bringBack}`;
  if (!stack) return `Bring-back ${stacks.bringBack}`;
  return back ? `${stack}, ${back}` : stack;
}

/** The stack rule in plain words for a note: "a QB at Captain with at least 2 of his WR and TE at FLEX, with at least 1 from the other team". */
export function stackSentence(stacks) {
  const c = stacks.rbs ? "RB, WR and TE" : "WR and TE";
  const forms = [];
  if (stacks.cptQb !== null) forms.push(`a QB at Captain with at least ${stacks.cptQb} of his ${c} at FLEX`);
  if (stacks.flexQb !== null)
    forms.push(`a QB at FLEX with one of his ${c} at Captain and at least ${stacks.flexQb} of them in all`);
  const back = stacks.bringBack === null ? "" : `at least ${stacks.bringBack} from the other team`;
  if (!forms.length) return `a QB with ${back}`;
  return back ? `${forms.join(", or ")}, with ${back}` : forms.join(", or ");
}

/** The one rule the switched-on stacks make, in the if-then rules' shape with each set held to a seat (if-rules.js, validateLineupRules' showdown option). `teams`: the game's two. */
export function stackRule(stacks, teams) {
  const catchers = catcherPos(stacks);
  const ways = [];
  for (const t of teams) {
    const other = teams.find((x) => x !== t);
    const back = stacks.bringBack === null ? [] : [{ count: { team: other }, op: "atLeast", n: stacks.bringBack }];
    const forms = [];
    if (stacks.cptQb !== null)
      forms.push([
        { count: { team: t, pos: ["QB"], role: "cpt" }, op: "atLeast", n: 1 },
        { count: { team: t, pos: catchers, role: "flex" }, op: "atLeast", n: stacks.cptQb },
      ]);
    if (stacks.flexQb !== null)
      forms.push([
        { count: { team: t, pos: ["QB"], role: "flex" }, op: "atLeast", n: 1 },
        { count: { team: t, pos: catchers, role: "cpt" }, op: "atLeast", n: 1 },
        { count: { team: t, pos: catchers }, op: "atLeast", n: stacks.flexQb },
      ]);
    if (!forms.length) forms.push([{ count: { team: t, pos: ["QB"] }, op: "atLeast", n: 1 }]); // a bring-back alone: his QB at either seat
    for (const parts of forms) ways.push({ and: [...parts, ...back] });
  }
  return {
    id: "stacks",
    name: stackName(stacks),
    on: true,
    if: { not: ways.length === 1 ? ways[0] : { or: ways } },
    then: [{ set: { role: "cpt" }, op: "none" }],
  };
}

/** The stack rule checked by the rules' own validator and compiled for the search: { rules, sets } (if-rules.js compileLineupRules). Throws only on a fault in stackRule. */
export function compileStacks(stacks, teams) {
  const checked = validateLineupRules([stackRule(stacks, teams)], { showdown: true });
  if (checked.error) throw new Error(`the stack rule fails the rules' own check: ${checked.error}`);
  const { rules, sets } = compileLineupRules(checked.rules, {
    keyOf: (id) => id,
    poolKeys: new Set(),
    offWhy: () => "",
    teams: new Set(teams),
  });
  return { rules, sets };
}

/** A search candidate as the compiled sets read a man: his person, team, football position and seat; `game` the showdown's one game code, when a rule reads it. */
export const stackMan = (c, game = null) => ({
  key: c.personId,
  team: c.team,
  game,
  pos: String(c.realPos ?? c.pos ?? "")
    .trim()
    .toUpperCase(),
  role: c.pos === "CPT" ? "cpt" : "flex",
});

/**
 * exactSearch's ruleGate for compiled rules held to seats (compileStacks): per Captain, the counts of the men placed and, for each set, how many of the FLEX still in the search
 * order could join; a branch is cut when no finish can keep the rules (if-rules.js rulesCanHold), and a full lineup must break none (brokenRule). Exact: nothing is cut that
 * some finish would keep. `game`: the showdown's one game code, for a rule that names the game (showdown-rules.js); the stacks name none.
 */
export function stacksGate({ rules, sets }, game = null) {
  const S = sets.length;
  const memo = new Map();
  const inOf = (c) => {
    let m = memo.get(c.id);
    if (!m) {
      m = lrMembership(sets, stackMan(c, game));
      memo.set(c.id, m);
    }
    return m;
  };
  return (capt, held, flex) => {
    const N = new Int16Array(Math.max(1, S));
    const put = (c, d) => {
      const m = inOf(c);
      for (let k = 0; k < S; k++) N[k] += d * m[k];
    };
    put(capt, 1);
    for (const c of held) put(c, 1);
    // ahead[k][i]: the men of set k among flex[i..], the most that can still join from there.
    const ahead = Array.from({ length: S }, () => new Int16Array(flex.length + 1));
    for (let i = flex.length - 1; i >= 0; i--) {
      const m = inOf(flex[i]);
      for (let k = 0; k < S; k++) ahead[k][i] = ahead[k][i + 1] + m[k];
    }
    let at = 0;
    let room = 0;
    const reachOf = (k) => Math.min(room, ahead[k][at]);
    return {
      open(start, left) {
        at = start;
        room = left;
        return rulesCanHold(rules, N, reachOf);
      },
      leaf: () => brokenRule(rules, N, true) === -1,
      add: (c) => put(c, 1),
      remove: (c) => put(c, -1),
    };
  };
}

/** Two ruleGates as one (either may be null): a branch stays open and a lineup stands only where both say so. */
export function joinGates(a, b) {
  if (!a) return b;
  if (!b) return a;
  return (capt, held, flex) => {
    const x = a(capt, held, flex);
    const y = b(capt, held, flex);
    return {
      open: (start, left) => x.open(start, left) && y.open(start, left),
      leaf: () => x.leaf() && y.leaf(),
      add(c) {
        x.add(c);
        y.add(c);
      },
      remove(c) {
        x.remove(c);
        y.remove(c);
      },
    };
  };
}

/**
 * Whether his locked men (`locked`, candidates) already rule out the stack rule (compileStacks), whatever the rest of the lineup: then his locks win and the rule is off
 * for the build, with a note. `pool`: the candidates the build may use. Counts the most of each set that could still join (the open Captain seat and the FLEX seats left).
 */
export function stacksLockedOut(compiled, locked, pool) {
  // Only when the locks are the cause: a stack the pool itself cannot make stays on, and the build says no lineup keeps it.
  return locked.length > 0 && stacksRuledOut(compiled, locked, pool) && !stacksRuledOut(compiled, [], pool);
}

/** Whether no lineup holding the `locked` men can keep the stack rule, judged on the most of each set that could still join. */
function stacksRuledOut({ rules, sets }, locked, pool) {
  const S = sets.length;
  const N = new Int16Array(Math.max(1, S));
  for (const c of locked) {
    const m = lrMembership(sets, stackMan(c));
    for (let k = 0; k < S; k++) N[k] += m[k];
  }
  const people = new Set(locked.map((c) => c.personId));
  const cptOpen = locked.some((c) => c.pos === "CPT") ? 0 : 1;
  const flexOpen = SHOWDOWN_SLOTS.length - 1 - locked.filter((c) => c.pos !== "CPT").length;
  const free = pool.filter((c) => !people.has(c.personId)).map((c) => ({ c, m: lrMembership(sets, stackMan(c)) }));
  const reachOf = (k) => {
    let cpt = 0;
    let flex = 0;
    for (const { c, m } of free) {
      if (!m[k]) continue;
      if (c.pos === "CPT") cpt++;
      else flex++;
    }
    return Math.min(cptOpen, cpt) + Math.min(flexOpen, flex);
  };
  // The rule's IF sure to hold means no lineup keeps it: it forbids the Captain every lineup has.
  return rules.some((r) => r.cond && triReach(r.cond, N, reachOf) === 1);
}

/**
 * The independent re-check of a finished lineup, written apart from the engine: whether six men ({team, pos (football position), cpt (true for the Captain)}) keep the
 * stacks (readStacks' form; null keeps). `teams`: the game's two.
 */
export function stacksKept(men, stacks, teams) {
  if (!stacks) return true;
  const catchers = new Set(catcherPos(stacks));
  return teams.some((t) => {
    const mine = men.filter((m) => m.team === t);
    const caught = mine.filter((m) => catchers.has(m.pos));
    const forms = [];
    if (stacks.cptQb !== null)
      forms.push(mine.some((m) => m.cpt && m.pos === "QB") && caught.filter((m) => !m.cpt).length >= stacks.cptQb);
    if (stacks.flexQb !== null)
      forms.push(
        mine.some((m) => !m.cpt && m.pos === "QB") && caught.some((m) => m.cpt) && caught.length >= stacks.flexQb,
      );
    const stacked = forms.length ? forms.some(Boolean) : mine.some((m) => m.pos === "QB");
    const back = stacks.bringBack === null || men.filter((m) => m.team !== t).length >= stacks.bringBack;
    return stacked && back;
  });
}

/** The note when the stack rule leaves fewer lineups than asked (showdown-rules.js rulesShortNote's twin), naming the rule. */
export function stacksShortNote({ made, count, saved, cap, stacks }) {
  const rule = `the stack rule "${stackName(stacks)}" (${stackSentence(stacks)})`;
  const limits = `with the locks, the includes, the excludes, the team limits and the $${cap.toLocaleString("en-US")} cap`;
  if (made === 0 && !saved) return `No lineup keeps ${rule} ${limits}, so no lineups were made.`;
  const word = (n) => `${n} lineup${n === 1 ? "" : "s"}`;
  return `${rule[0].toUpperCase()}${rule.slice(1)} allows only ${word(made)}${saved ? " besides the saved ones" : ""} ${limits}; ${made} of the ${count} asked for ${made === 1 ? "was" : "were"} made.`;
}

/** The note when his locks rule the stack out: it is off for this build, said once. */
export function stacksLockedNote(stacks) {
  return `Your locks rule out the stack rule "${stackName(stacks)}", so it is off for these lineups; your locks win.`;
}
