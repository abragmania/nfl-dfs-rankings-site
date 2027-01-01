// The showdown Optimizer's engine (Adam 2026-10-18: "make an OPTIMIZER the same way there is one for classic, but it will
// have to optimize under showdown constraints"; PROJECT.md D39). N showdown lineups, one at a time, each the best by
// projection under DraftKings' showdown rules and the settings Adam has switched on. Pure over board rows: no network,
// no clock, no file. multi.js is NOT taught showdown; this file imports its percent helpers and soft.js' Min % helpers
// and runs server/lineup/showdown.js' exact search (exactSearch) once per lineup.
//
// Hard rules, never bent (Adam 2026-10-18: "these are the only constraints"): one Captain (1.5x points at the CSV's
// Captain price) plus five FLEX, $50,000 at the CSV's prices, at least one man from each team (so at most five from one),
// no man in two slots, nobody without a projection unless locked or included, every lock, every include (at Captain or
// FLEX, the search's pick; Adam 2026-10-19, showdown-includes.js), no exclude. K and DST may be Captain or FLEX. checkShowdownLineup below re-proves all of these on every lineup the engine makes.
// Settings carried from the classic Optimizer: count, Projection, minimum unique, locks, excludes, and Max % / Min %.
// A man's Max % and Min % (flexMaxExposure, flexMinExposure) are one share of the batch, his Captain and FLEX lineups
// counted together (tester on the live site, 12-24); the Captain Max % and Min % are counted over his Captain lineups
// alone and held as well. Exposure is still reported per seat (exposureOf), never combined (Adam 2026-10-18).
// A lineup's identity is its man-and-slot pairs (Adam 2026-10-18: CPT is a different position than FLEX): the same six
// men under a different Captain is a different lineup, for minimum unique and against saved lineups.
// Bends (least change, the lineup marked bent): Min forcing first, then Max %, then minimum unique. Locks, includes,
// excludes, the cap and the DraftKings rules never bend. Output is deterministic: a tie in points is settled by the search order, which never varies.
// Variance (settings.variancePos, a percent per position, or the older settings.variance at every position; GPP only, sd-variance.js) varies each lineup's search, repeatably; every number shown stays real.
// The group limits and if-then rules (settings.lineupRules, Adam 8:22 PM 12-24; classic's engine with a seat on each man and set, showdown-rules.js) are hard too, in GPP
// and Cash: enforced inside the search, never bent, his locks winning over them; a raise or cut scores each lineup inside the search.
// So are the stacks (settings.stacks, Adam 8:25 PM 12-24; showdown.js readStacks), in GPP and Cash, his locks winning over them.
// The team limits are hard as well: settings.teamLimits, a Min (0 to 6) and a Max (1 to 5) per team (Adam 2:07 PM 12-24,
// showdown.js readTeamLimits), and the older settings.maxPerTeam (3, 4 or 5; absent = 5, DraftKings' rule; Adam 2026-10-18),
// the Max of a team with none of its own. His locked and included men win over them (liftTeamLimits, noted). The
// objective is "proj" (default) or "median": TwoGun's figure per man, the Captain's at 1.5x of it, scored as
// classic does (objective.js). settings.mode "cash" is showdown-cash.js: the X best distinct lineups by the basis it picks.
// The board, the checker and their helpers are in showdown-multi-board.js (R87 split, moved not edited); this file keeps the build.
import { pctToLineups, minLineups } from "./multi.js?v=7ac2645834";
import { mustAppear, listNames, unmetMinNotes, percentNote } from "./soft.js?v=7ac2645834";
import {
  exactSearch,
  SHOWDOWN_SLOTS,
  SHOWDOWN_MAX_FROM_TEAM,
  readTeamLimits,
  liftTeamLimits,
  teamLimitsSet,
  teamLimitWords,
  heldWord,
  readStacks,
  compileStacks,
  stacksGate,
  joinGates,
  stacksLockedOut,
  stacksKept,
  stacksShortNote,
  stacksLockedNote,
} from "./showdown.js?v=7ac2645834";
import { readShowdownRules, rulesByPerson, prepareShowdownRules, rulesShortNote } from "./showdown-rules.js?v=7ac2645834";
import {
  paceTracker,
  pacedRulesFor,
  recordPaced,
  pacedNotes,
  giveWayDue,
  impossibleIds,
  isGppOnlyRule,
} from "./if-rules.js?v=7ac2645834"; // pure; share of lineups and maximum exposure (stage three)
import { showdownCashSettings, cashRanOutNote } from "./showdown-cash.js?v=7ac2645834";
import { figureOf, FIGURE_BUILDS, NO_MEDIAN_GPP_SENTENCE } from "./objective.js?v=7ac2645834";
import { outReason, rosterTest, buildPool } from "./showdown-pool.js?v=7ac2645834"; // the search pool and its notes
import { readIncludes, noIncludeFitSentence, roleMax, captainSteer, solveSteered } from "./showdown-includes.js?v=7ac2645834"; // includes (Adam 2026-10-19)
import { warn } from "../lib/log.js?v=7ac2645834";
import { BUILD_CEILING_MS, stopSentence } from "./build-control.js?v=7ac2645834"; // pure leaf: the ten minute limit's sentence
import {
  resolveVariance,
  varianceIgnoredNotes,
  varianceNote,
  VARIANCE_CASH_SENTENCE,
  SHOWDOWN_VARIANCE_POSITIONS,
  lineupFactors,
  variedPool,
  realMen,
  byRealTotal,
} from "./sd-variance.js?v=7ac2645834";
import { readMaxTotalOwn, ownUnits, showdownOwnGate, limitShortNote, bentUnderLimit } from "./max-own.js?v=7ac2645834"; // R88 Max total own
import {
  readGppMode,
  gppRanOutNote,
  gppSummaryNotes,
  gppLineupFacts,
  copiesBlankNotes,
  heldBelowFloorNote,
  seatKey,
  shapeKeyWords,
  GPP_VARIANCE_SENTENCE,
} from "./showdown-gpp.js?v=7ac2645834"; // the GPP build mode (Adam 12-24)
import { drawPlan, shapeGate, leafGate, scoreFloor, copiesDial } from "./sd-gpp-shapes.js?v=7ac2645834";
import { fastShowdownSearch } from "./sd-fast.js?v=7ac2645834"; // the GPP build's Fast option
// The board, the hard-rule checker and the small pieces they share (R87 split, 2026-11-30); the public ones are re-exported here.
import {
  SHOWDOWN_CAP,
  num,
  round2,
  cmpId,
  MAX_PER_TEAM_SENTENCE,
  maxPerTeamOk,
  lockedTeamBreak,
  slotKey,
  idList,
  showdownBoard,
  checkShowdownLineup,
  pctMap,
  roleWord,
  projTotal,
  exposureOf,
} from "./showdown-multi-board.js?v=7ac2645834";
export {
  SHOWDOWN_CAP,
  MAX_PER_TEAM_SENTENCE,
  maxPerTeamOk,
  lockedTeamBreak,
  slotKey,
  showdownBoard,
  checkShowdownLineup,
  exposureOf,
};

export const MAX_LINEUPS = 150;
export const MAX_UNIQUE = SHOWDOWN_SLOTS.length; // six slots
// Least change first; locks, includes, excludes, the cap and the DraftKings rules never bend (Adam 2026-10-18; includes 2026-10-19).
export const BEND_ORDER = Object.freeze(["minForce", "playerMax", "minUnique"]);
// No step limit (Adam 2026-11-03): a build ends on finishing, the ten minute limit (server/lib/app-build.js, site-src/site-worker.js) or Stop,
// and every lineup served is proven best (under variance only on its varied figures, so a varied batch claims nothing of the kind).

const round1 = (n) => Math.round(n * 10) / 10;

/**
 * Makes `settings.count` showdown lineups.
 * @param {object[]} args.rows      the showdown board rows
 * @param {object}   args.settings  { count, minUnique, locks, includes (FLEX or Captain ids; each man in every lineup at
 *   either role, showdown-includes.js), excludes, cap, captainMaxExposure, captainMinExposure (his Captain seat),
 *   flexMaxExposure, flexMinExposure (his overall share, either seat) (each {"<person id>": {pct}}), lineupRules (if-rules.js shape with seats, or the retired
 *   Showdown shape, read by showdown-rules.js readShowdownRules), notes (carried
 *   notes), maxPerTeam (3, 4 or 5; absent = 5), teamLimits ({"<team>": {min, max}}, showdown.js readTeamLimits), objective ("proj" or "median"; anything else builds on projection),
 *   mode ("gpp" or absent, or "cash": showdown-cash.js, which ignores minUnique, the exposures and objective),
 *   variancePos ({QB, RB, WR, TE, DST, K}, each a percent from 0 to 100; absent or 0 is none) or the older variance (one percent at
 *   every position, read only when variancePos is absent); cash ignores both; sd-variance.js }
 * @param {object[]} [args.existing] saved lineups of this showdown ({slots:[{slot, playerId}]}); they count for minimum
 *   unique only, never for the exposure caps (D74); never in cash
 * @param {string}   [args.boardMode] "twogun" or "current": the board's mode, which picks a cash build's basis (cash.js cashBasis)
 *   and names a locked man with no TwoGun projection in a TwoGun projection build (noTwoGunProjectionNote)
 * @param {Function} [args.onLineup] called after each finished lineup with the answer so far ({lineups, exposure, notes, bends, problems,
 *   ruleWarnings}), for a build the public site may end early (site-src/site-worker.js)
 * @returns {{lineups: {slots: {slot, id, personId}[], salary, proj, bent?}[], exposure: {personId, cpt, flex}[], notes: string[],
 *   bends: {lineup, label}[], problems: {lineup, problems: string[]}[], ruleWarnings: string[], failed?: true}} Never throws.
 *   `problems` lists any lineup that broke a hard rule (checkShowdownLineup); the route refuses to serve one. `failed` marks
 *   a crash inside the engine (its note says what), which the route answers as a 500, never as zero lineups. A lineup that
 *   breaks a group limit or if-then rule is in `problems`; one a raise or cut changed carries `boost` ({ proj: its raised total, rules: the rules' names }, classic's shape). `ruleWarnings`: always empty now (the
 *   rules' sentences are notes), kept in the shape.
 */
export function generateShowdownLineups(args) {
  const notes = [...(Array.isArray(args?.settings?.notes) ? args.settings.notes : [])];
  try {
    return runMode(args ?? {}, notes);
  } catch (e) {
    warn("showdown lineup: generate failed", { error: e && e.message });
    notes.push(
      "Could not make lineups: the engine hit an unexpected error; the detail is in the server log or the browser console.",
    ); // detail is in the log line above, never in the note
    return { lineups: [], exposure: [], notes, bends: [], problems: [], ruleWarnings: [], failed: true };
  }
}

/** GPP (mode absent or "gpp") runs as it always did; cash runs on showdown-cash.js' patched settings with no saved
 *  lineups (Adam 2026-10-17: no minimum unique in cash) and the result gains mode and basis; any other mode makes nothing. */
function runMode(args, notes) {
  const mode = args.settings && typeof args.settings === "object" ? args.settings.mode : undefined;
  if (mode === undefined || mode === null || mode === "gpp") return build(args, notes);
  const none = { lineups: [], exposure: [], notes, bends: [], problems: [], ruleWarnings: [] };
  if (mode !== "cash") {
    notes.push("mode must be cash or gpp");
    return none;
  }
  const c = showdownCashSettings(args.settings, args.rows, args.boardMode);
  if (c.fatal) {
    notes.push(c.fatal);
    return { ...none, mode: "cash", basis: null };
  }
  notes.push(...c.notes);
  if (resolveVariance(args.settings, SHOWDOWN_VARIANCE_POSITIONS)) notes.push(VARIANCE_CASH_SENTENCE);
  const onLineup =
    args.onLineup && ((partial) => args.onLineup({ ...partial, mode: "cash", basis: c.settings.objective }));
  return {
    ...build({ ...args, settings: c.settings, existing: [], onLineup }, notes),
    mode: "cash",
    basis: c.settings.objective,
  };
}

function build(
  {
    rows,
    settings,
    existing,
    boardMode,
    onLineup,
    deadline: deadlineGiven,
    gpp: gppIn,
    measureCopies,
    gppError,
    copiesBlanks,
  },
  notes,
) {
  const deadline = num(deadlineGiven) ?? Infinity; // epoch ms: the page-thread fallback's ten minute limit (site-src/site-worker.js); none in the app's worker
  const s = settings && typeof settings === "object" ? settings : {};
  const fast = s.fast === true && s.mode !== "cash"; // the Fast build (Adam 2:25 PM 12-26, sd-fast.js): GPP only, Cash always exact
  const fastSearch = (p, o) => fastShowdownSearch(p, o, num(s._fastFirstSteps) ?? undefined); // _fastFirstSteps: tests only
  const ruleWarnings = []; // kept in the answer's shape; the rules' notes now go with the other notes (showdown-rules.js)
  const none = () => ({ lineups: [], exposure: [], notes, bends: [], problems: [], ruleWarnings });
  if (!Array.isArray(rows) || rows.length === 0) {
    notes.push("No player rows were supplied, so there is nothing to build lineups from.");
    return none();
  }
  const board = showdownBoard(rows, s.excludes);
  if (board.teams.length !== 2) {
    notes.push(`A showdown has two teams; this board has ${board.teams.length}, so no lineups were made.`);
    return none();
  }
  const maxPerTeam = s.maxPerTeam ?? SHOWDOWN_MAX_FROM_TEAM;
  if (!maxPerTeamOk(maxPerTeam)) {
    notes.push(`${MAX_PER_TEAM_SENTENCE} No lineups were made.`);
    return none();
  }
  const readLimits = readTeamLimits(s.teamLimits, board.teams, maxPerTeam);
  if (readLimits.error) {
    notes.push(`${readLimits.error} No lineups were made.`);
    return none();
  }
  const objective = Object.hasOwn(FIGURE_BUILDS, s.objective) ? s.objective : "proj";
  if (objective !== "proj" && !rows.some((r) => figureOf(r, objective) !== null)) {
    notes.push(NO_MEDIAN_GPP_SENTENCE); // cash never gets here without a median (showdown-cash.js)
    return none();
  }
  const cap = Math.min(SHOWDOWN_CAP, num(s.cap) ?? SHOWDOWN_CAP); // a lower cap is a test's; never above $50,000
  let count = num(s.count) === null ? 1 : Math.trunc(s.count);
  if (count < 1 || count > MAX_LINEUPS) {
    const clamped = Math.min(MAX_LINEUPS, Math.max(1, count));
    notes.push(
      `${count} lineups were asked for; the Optimizer makes between 1 and ${MAX_LINEUPS}, so it made up to ${clamped}.`,
    );
    count = clamped;
  }
  let minUnique = num(s.minUnique) === null ? 1 : Math.trunc(s.minUnique);
  if (minUnique < 1 || minUnique > MAX_UNIQUE) {
    const clamped = Math.min(MAX_UNIQUE, Math.max(1, minUnique));
    notes.push(`Minimum unique players must be between 1 and ${MAX_UNIQUE}; ${clamped} was used.`);
    minUnique = clamped;
  }
  // The GPP build mode (showdown-gpp.js): off unless settings.gppMode is true; a request it cannot run builds nothing.
  const gpp = readGppMode(s, { gpp: gppIn, measureCopies, gppError, copiesBlanks });
  if (gpp.error) {
    notes.push(`${gpp.error} No lineups were made.`);
    return none();
  }

  // Locks (candidate ids: a FLEX id is his FLEX lock, a Captain id his Captain lock) must make a legal start.
  const locks = idList(s.locks);
  const lockSet = new Set(locks);
  for (const id of locks) {
    const c = board.byCand.get(id);
    if (!c) {
      notes.push(`The lock ${id} is not a player on this board, so no lineups were made.`);
      return none();
    }
    if (board.excluded.has(id) || num(c.salary) === null) {
      notes.push(
        `${c.name} is locked${board.excluded.has(id) ? " and excluded" : " but has no price"}, so no lineups were made.`,
      );
      return none();
    }
  }
  const lockedCpt = locks.filter((id) => board.byCand.get(id).pos === "CPT");
  const lockedFlex = locks.filter((id) => board.byCand.get(id).pos !== "CPT");
  const lockedPeople = locks.map((id) => board.byCand.get(id).personId);
  if (lockedCpt.length > 1 || lockedFlex.length > 5 || new Set(lockedPeople).size !== lockedPeople.length) {
    notes.push(
      lockedCpt.length > 1
        ? "Two Captains are locked, so no lineups were made."
        : lockedFlex.length > 5
          ? "Six FLEX are locked, so no lineups were made."
          : "A player is locked as both Captain and FLEX, so no lineups were made.",
    );
    return none();
  }
  // Only DraftKings' own five refuses locks here: his locks win over his team limits (lifted below).
  const teamBreak = lockedTeamBreak(
    locks.map((id) => board.byCand.get(id).team),
    SHOWDOWN_MAX_FROM_TEAM,
  );
  if (teamBreak) {
    notes.push(`${teamBreak} No lineups were made.`);
    return none();
  }

  // Max % rounds up and Min % rounds down (D74, Adam 2026-10-17). A man's Max % and Min % (the flex keys, the FLEX list's
  // boxes) are ONE share of the batch, his Captain and FLEX lineups counted together, since he sits in one seat a lineup
  // (tester on the live site, 12-24: Max 60% put him at Captain in 50% and FLEX in 50%); the Captain keys stay a cap and a
  // floor on his Captain seat alone, held as well. Both maps are keyed by candidate id: a FLEX id holds his overall figure.
  const maxes = new Map([
    ...pctMap(s.captainMaxExposure, "CPT", count, pctToLineups, board, "maximum", notes),
    ...pctMap(s.flexMaxExposure, "FLEX", count, pctToLineups, board, "maximum", notes),
  ]);
  const mins = new Map([
    ...pctMap(s.captainMinExposure, "CPT", count, minLineups, board, "minimum", notes),
    ...pctMap(s.flexMinExposure, "FLEX", count, minLineups, board, "minimum", notes),
  ]);
  // A man's FLEX candidate id, which keys his overall Max % and Min %; null when he has no FLEX row.
  const overallKey = (person) => {
    const row = board.rowOfPerson.get(person);
    const id = row ? String(row.id) : null;
    return id !== null && board.byCand.get(id)?.pos !== "CPT" ? id : null;
  };
  const isCptKey = (id) => board.byCand.get(id)?.pos === "CPT";
  // A man named for a cap or a floor: "(Captain)" for his Captain seat's, nothing for his overall one.
  const capName = (id) => `${board.byCand.get(id).name}${isCptKey(id) ? " (Captain)" : ""}`;
  const capWords = (id) => (isCptKey(id) ? "Captain Max %" : "Max %");
  // A lock wins over the man's own Max % and Min % boxes, both seats' (Adam 12-27): they are dropped here, so no later step counts, bends or names them, and
  // each one that would have changed a lineup is said. A Captain Max % on a man locked at FLEX changes nothing, so it goes without a word.
  for (const id of locks) {
    const { personId: person, name } = board.byCand.get(id);
    for (const k of [...maxes.keys()].filter((x) => board.byCand.get(x).personId === person)) {
      const { n, pct } = maxes.get(k);
      if (n < count && (k === id || k === overallKey(person)))
        notes.push(`${name} is locked, so his ${isCptKey(k) ? "Captain " : ""}Max ${pct}% is ignored.`);
      maxes.delete(k);
    }
    for (const k of [...mins.keys()].filter((x) => board.byCand.get(x).personId === person)) {
      const { n, pct } = mins.get(k);
      if (n > 0 && isCptKey(k) && k !== id)
        notes.push(`${name} is locked at FLEX, so his Captain Min ${pct}% is ignored.`);
      mins.delete(k);
    }
  }
  // Includes (Adam 2026-10-19): each man in every lineup at Captain or FLEX, never bent; the route refuses these
  // first (generate-request.js), with the same sentences (showdown-includes.js readIncludes).
  const inc = readIncludes(idList(s.includes), board, {
    locks,
    maxPerTeam: SHOWDOWN_MAX_FROM_TEAM,
    count,
    // Only the Captain seat has a cap of its own; his overall Max % is checked as one share.
    maxOf: (role, person) => (role === "CPT" ? roleMax(board, maxes)(role, person) : null),
    overallOf: (person) => roleMax(board, maxes)("FLEX", person),
  });
  if (inc.error) {
    notes.push(`${inc.error} No lineups were made.`);
    return none();
  }
  const includeSet = new Set(inc.people);
  // His locked and included men win over the team limits: raised or lowered for this build, each said (liftTeamLimits).
  const lifted = liftTeamLimits(
    readLimits.limits,
    [...locks.map((id) => board.byCand.get(id).team), ...inc.people.map((p) => board.rowOfPerson.get(p).team)],
    heldWord(locks.length, inc.people.length),
  );
  notes.push(...lifted.notes);
  const teamLimits = lifted.limits;
  const includeNames = inc.people.map((p) => board.rowOfPerson.get(p).name);
  const canRoster = rosterTest(board, objective);
  // The group limits and if-then rules (Adam 8:22 PM 12-24; showdown-rules.js, classic's engine with a seat on each man and set): checked here as the route checks
  // them first (generate-request.js); a malformed list builds nothing. Each is compiled against the pool below.
  const ruleRead = readShowdownRules(s.lineupRules);
  if (ruleRead.error) {
    notes.push(`${ruleRead.error} No lineups were made.`);
    return none();
  }
  // Cash keeps the rules it always had; what was added for GPP only is left out of a Cash build, said by name.
  const gppOnly = s.mode === "cash" ? ruleRead.rules.filter((r) => r.on && isGppOnlyRule(r)) : [];
  for (const r of gppOnly)
    notes.push(
      `The rule "${r.name}" is off in Cash: "exactly" in an IF, a group by price or ownership, and requiring or forbidding a player's teammates or opponents are for GPP.`,
    );
  const ruleList = rulesByPerson(
    ruleRead.rules.filter((r) => !gppOnly.includes(r)),
    board.personOf,
  );

  // R88 Max total own (max-own.js): GPP only, hard, never bent; while set a seat with no ownership figure cannot be picked (named in a note),
  // a held one, or held men already past it, build nothing. Every solve below, bends and diagnoses included, carries it.
  const ownRead = s.mode === "cash" ? { limit: null } : readMaxTotalOwn(s.maxTotalOwn, SHOWDOWN_SLOTS.length);
  if (ownRead.fatal) {
    notes.push(`${ownRead.fatal} No lineups were made.`);
    return none();
  }
  const ownGate = showdownOwnGate({
    pool: buildPool(board, lockSet, objective, notes, boardMode, includeSet),
    limit: ownRead.limit,
    lockSet,
    includeSet,
  });
  if (ownGate.fatal) {
    notes.push(`${ownGate.fatal} No lineups were made.`);
    return none();
  }
  notes.push(...ownGate.notes);
  const pool = ownGate.pool;
  const ownLimit = ownRead.limit === null ? null : { cap: ownUnits(ownRead.limit), unitsOf: (c) => ownUnits(c.own) }; // the real figure: a varied copy keeps it
  const poolIds = new Set(pool.map((c) => c.id));
  // The rules against this build's pool: one naming a man the build cannot use is off with a note, never a refusal; his locks win over the rest (a note each); hard in
  // every solve below, GPP and Cash alike, never bent. A raise or cut scores each lineup inside the search (exactSearch leafScore), never an edit to the pool.
  const ready = prepareShowdownRules(ruleList, {
    board,
    pool,
    locked: locks.map((id) => board.byCand.get(id)),
    nameOf: (p) => board.rowOfPerson.get(p)?.name ?? p,
  });
  if (ready) notes.push(...ready.notes);
  // The rules every lineup keeps; a lineup's share and maximum exposure rules that are due join them for that lineup only (setRuleGates in the loop below).
  let ruleGate = ready?.gate ?? null;
  const pacedTrack = ready?.paced.length ? paceTracker(ready.paced, count) : null;
  const boosting = Boolean(ready?.boosting);
  // Stacks (Adam 8:25 PM 12-24; showdown.js): one ready-made rule of the if-then rules' engine, hard in every solve below, GPP and Cash alike, never bent; his
  // locks win over it (it is off for the build, said once). The route refuses a bad one first (generate-request.js).
  const stackRead = readStacks(s.stacks);
  if (stackRead.error) {
    notes.push(`${stackRead.error} No lineups were made.`);
    return none();
  }
  let stacks = stackRead.stacks;
  let stackGate = null;
  if (stacks) {
    const compiled = compileStacks(stacks, board.teams);
    if (
      stacksLockedOut(
        compiled,
        locks.map((id) => board.byCand.get(id)),
        pool,
      )
    ) {
      notes.push(stacksLockedNote(stacks));
      stacks = null;
    } else stackGate = stacksGate(compiled);
  }
  let allGate = joinGates(ruleGate, stackGate); // the lineup rules and the stacks, which every lineup keeps
  const setRuleGates = (due) => {
    ruleGate = ready.gateFor(due);
    allGate = joinGates(ruleGate, stackGate);
  };

  // Variance: `factors` is the lineup in hand's; the search sees varied scores and hands back the real candidates, so nothing
  // past solve() ever reads a varied figure. Off, the pool goes to the search as it is.
  notes.push(...varianceIgnoredNotes(s, SHOWDOWN_VARIANCE_POSITIONS)); // the route refuses these first
  if (gpp.on && resolveVariance(s, SHOWDOWN_VARIANCE_POSITIONS)) notes.push(GPP_VARIANCE_SENTENCE);
  const variance = s.mode === "cash" || gpp.on ? null : resolveVariance(s, SHOWDOWN_VARIANCE_POSITIONS); // {pos: pct}, or null: off
  // The search's copies (varied figures, a raise's largest figure) are read back as the real candidates.
  const poolById = variance || boosting ? new Map(pool.map((c) => [c.id, c])) : null;
  const posOfPerson = (id) =>
    String(board.rowOfPerson.get(id)?.pos ?? "")
      .trim()
      .toUpperCase(); // his DraftKings roster position, which picks his percent
  let factors = null;

  // Saved lineups, as man-and-slot pairs.
  const priors = [];
  let unknown = 0;
  for (const item of Array.isArray(existing) ? existing : []) {
    const list = Array.isArray(item?.slots) ? item.slots : [];
    if (!list.length) continue;
    const keys = new Set();
    for (const sl of list) {
      const person = board.personOf.get(String(sl?.playerId));
      if (person === undefined) unknown++;
      else
        keys.add(
          slotKey(
            String(sl.slot ?? "")
              .trim()
              .toUpperCase(),
            person,
          ),
        );
    }
    priors.push(keys);
  }
  if (unknown)
    notes.push(
      `${unknown} player${unknown === 1 ? "" : "s"} in the saved lineups ${unknown === 1 ? "is" : "are"} not on this board; ${unknown === 1 ? "it does" : "they do"} not count for uniqueness.`,
    );
  const savedCount = priors.length;
  const keyOf = (c) => slotKey(c.pos, c.personId);

  // The Min % plan: each Captain or overall Min that reaches a lineup (a Min under one lineup forces nothing). An overall
  // Min is forced at FLEX; his Captain lineups count toward it as well.
  const plan = [];
  for (const [id, { n, pct }] of mins) {
    const c = board.byCand.get(id);
    if (pct <= 0) continue;
    if (n === 0) {
      notes.push(
        `${c.name}'s ${isCptKey(id) ? "Captain " : ""}Min % of ${pct} is under one lineup of ${count}, so it forces nothing.`,
      );
      continue;
    }
    // His room: the cap on this seat, and for a Captain Min his overall cap too.
    const all = overallKey(c.personId);
    const caps = [id, ...(isCptKey(id) && all !== null ? [all] : [])].filter((k) => maxes.has(k));
    const room = Math.min(count, ...caps.map((k) => maxes.get(k).n));
    const tight = caps.find((k) => maxes.get(k).n === room);
    const entry = {
      key: id,
      id,
      name: capName(id),
      pct,
      asked: n,
      n: Math.min(n, room),
      why: null,
      out: null,
      pos: c.pos,
    };
    if (n > room) entry.why = `his ${capWords(tight)} allows only ${room}`;
    if (!poolIds.has(id))
      entry.out = ownGate.noOwn.has(id)
        ? `he has no ${roleWord(c)} ownership figure and Max total own is set` // R88
        : `${outReason(c, board.rowOfPerson.get(c.personId), objective)}${board.excluded.has(id) ? "" : ", so he is not rostered unless locked"}`;
    plan.push(entry);
  }
  plan.sort((a, b) => cmpId(a.id, b.id));

  const counts = new Map(); // candidate id -> lineups of this batch (Captain and FLEX rows are separate candidates)
  const personCounts = new Map(); // person id -> lineups of this batch in either seat
  // Lineups so far against a cap or floor key: a Captain key counts his Captain lineups, a FLEX key all of his.
  const used = (id) => (isCptKey(id) ? (counts.get(id) ?? 0) : (personCounts.get(board.byCand.get(id)?.personId) ?? 0));
  const usedView = { get: used }; // `used` in the shape of a counts map, for the helpers that read one
  const bentKeys = new Set();
  const bentOut = new Set();
  const easedUntil = new Map();
  const lineups = [];
  const bends = [];
  const problems = [];
  const madeBefore = () =>
    lineups.length ? `The ${lineups.length} made before it are returned.` : "No lineups were made.";
  // The answer's order: made order, or best real total first on a varied batch.
  const shown = () =>
    variance
      ? byRealTotal(lineups, bends, problems, objective, boosting ? (l) => l.boost?.proj ?? l[objective] : null) // a raise or cut orders by the raised total
      : { lineups: [...lineups], bends: [...bends], problems: [...problems] };

  const named = (map) => [...map].map(([id, { pct }]) => ({ name: capName(id), pct }));
  const shortNote = (made) => percentNote({}, named(maxes), named(mins), count, made);
  // The cap keeping candidate `c` out of the next lineup, as its key: his Captain Max % for his Captain row, or his overall
  // Max % for either row; null when none is reached. A locked man is never capped (his lock wins over his Max %, above).
  const capKeyOf = (c) => {
    if (lockedPeople.includes(c.personId)) return null;
    if (c.pos === "CPT" && maxes.has(c.id) && used(c.id) >= maxes.get(c.id).n) return c.id;
    const all = overallKey(c.personId);
    return all !== null && maxes.has(all) && used(all) >= maxes.get(all).n ? all : null;
  };
  const capped = (c) => capKeyOf(c) !== null;
  // Every solve, bends included, carries the lineup rules and the includes: they never bend (D81; Adam 2026-10-19).
  // `noRules` and `noIncludes` are the diagnoses only.
  let ranOut = false; // a solve reached the deadline
  const solve = ({
    capsOff = new Set(),
    forced = [],
    uniq = minUnique,
    noRules = false,
    noStacks = false, // the stacks' diagnosis only
    noIncludes = false,
    steer = new Set(),
    gate = null, // GPP build mode: the shape's gate, which holds the lineup rules' gate inside it
    floor = undefined, // GPP build mode: the within-% dial's lowest score
    priorsOff = false, // GPP build mode's best lineup: no minimum unique against anything
    free = false, // GPP build mode's within-% best: no locks and no includes
    proven = false, // the GPP build mode's best lineups, which set its within-% dial: the exact search even in a Fast build
  }) => {
    const search = pool.filter((c) => (!capped(c) || capsOff.has(c.id)) && !steer.has(c.id)); // steer: captainSteer's look-ahead
    const stats = {};
    const varied = factors ? variedPool(search, factors) : search;
    const boosted = boosting && !noRules; // the rules' diagnosis searches with no rule, so with no raise or cut either
    // The Fast build (GPP only, sd-fast.js): the exact search on a small allowance, then a local search, recounted, and a short exact run.
    const best = (fast && !proven ? fastSearch : exactSearch)(boosted ? ready.boostPool(varied) : varied, {
      lockIds: free ? [] : [...locks, ...forced],
      cap,
      maxFromTeam: maxPerTeam,
      floor,
      overlap: priors.length && !priorsOff ? { priors, max: MAX_UNIQUE - uniq, keyOf } : null,
      deadline,
      stats,
      ruleGate: gate ?? joinGates(noRules ? null : ruleGate, noStacks ? null : stackGate),
      includePeople: noIncludes || free ? null : includeSet,
      ownLimit, // R88: never lifted, not even by a diagnosis
      teamLimits: free ? readLimits.limits : teamLimits, // hard, never bent; the within-% best holds nobody, so nothing lifts its limits
      leafScore: boosted ? ready.leafScore : null,
    });
    if (stats.timedOut) ranOut = true;
    return { best: factors || boosted ? realMen(best, poolById) : best, timedOut: Boolean(stats.timedOut) }; // past the deadline `best` is null: a lineup not proven best is never served
  };
  // The rules ran out: nothing keeps them with every Max, Min and uniqueness eased, though something would without them.
  const rulesExhausted = () => {
    if (!ruleGate) return false;
    const all = new Set(pool.map((c) => c.id));
    const kept = solve({ capsOff: all, uniq: 1 });
    if (kept.best) return false;
    return Boolean(solve({ capsOff: all, uniq: 1, noRules: true }).best);
  };
  // The stacks ran out, as the rules do above.
  const stacksExhausted = () => {
    if (!stackGate) return false;
    const all = new Set(pool.map((c) => c.id));
    if (solve({ capsOff: all, uniq: 1 }).best) return false;
    return Boolean(solve({ capsOff: all, uniq: 1, noStacks: true }).best);
  };
  // The includes ran out, as the rules do above: nothing holds them with every Max, Min and uniqueness eased, though
  // something would without them.
  const includesExhausted = () => {
    if (!includeSet.size) return false;
    const all = new Set(pool.map((c) => c.id));
    const kept = solve({ capsOff: all, uniq: 1 });
    if (kept.best) return false;
    return Boolean(solve({ capsOff: all, uniq: 1, noIncludes: true }).best);
  };

  // The Min men due in lineup `index`, neediest first: behind pace or out of slack (soft.js mustAppear), at most one
  // Captain and only as many FLEX as the locks leave, nobody whose other row is already in, and no Captain row the
  // includes' look-ahead leaves out of this lineup (`steer`, captainSteer: the included men need that spot).
  const dueFor = (index, steer) => {
    const left = count - index;
    const byKey = [...plan].sort((a, b) => cmpId(a.key, b.key));
    const open = [];
    for (const p of plan) {
      const had = used(p.id);
      if (p.out || had >= p.n || !poolIds.has(p.id) || capped(board.byCand.get(p.id)) || steer.has(p.id)) continue;
      open.push({ p, had, slack: left - (p.n - had) });
    }
    open.sort((a, b) => a.slack - b.slack || cmpId(a.p.id, b.p.id));
    const forced = [];
    const people = new Set(lockedPeople);
    const taken = new Set([...lockedPeople, ...includeSet]); // the spots the locks and includes already fill
    let cpt = lockedCpt.length;
    let flex = lockedFlex.length;
    for (const o of open) {
      const phase = (byKey.indexOf(o.p) / plan.length) * (1 - o.p.n / count);
      const eased = (easedUntil.get(o.p.id) ?? -1) >= index && o.slack > 0;
      const due = o.slack <= 0 || mustAppear(o.had, index, o.p.n, count, phase);
      if (!due || eased || (o.slack < 0 && bentOut.has(o.p.id))) continue;
      const c = board.byCand.get(o.p.id);
      if (people.has(c.personId) || (c.pos === "CPT" ? cpt >= 1 : flex >= 5)) continue;
      // An included man's Min pins his role; anyone else needs a spot the locks and includes have left.
      if (includeSet.size && !includeSet.has(c.personId) && taken.size >= SHOWDOWN_SLOTS.length) continue;
      taken.add(c.personId);
      people.add(c.personId);
      if (c.pos === "CPT") cpt++;
      else flex++;
      forced.push(o.p.id);
    }
    return forced;
  };

  // GPP build mode: the best lineup under every setting but minimum unique and Max % (the within-% dial's 100%), then the
  // draw plan of shapes. Every Max %, Min %, minimum unique and lineup rule still holds in each lineup it makes.
  let gppBest = null;
  let gppFloor = null;
  let gppPlan = null;
  let gppShape = null; // the shape of the lineup in hand
  let gppExempt = new Set(); // held seats with no copies figure: the copies limit is not applied to a lineup holding one
  let gppFallback = null; // the lineup in hand was built outside the tracked shapes: { kind, copies }
  const gppOutside = { shape: 0, copies: [], plain: 0 }; // lineups built outside the tracked shapes, by why
  const gppSkips = [];
  const gppTimed = { out: false };
  if (gpp.on) {
    // The dials filter only what the builder picks on its own (Adam 12:56 PM 12-24): a locked or included seat with no copies
    // figure is built anyway, the limit not applied to lineups holding it; a seat with none the builder would pick stays out. Both named.
    const blanks = copiesBlankNotes(gpp, {
      inPool: (p, seat) => pool.some((c) => c.personId === p && (c.pos === "CPT") === (seat === "CPT")),
      locked: locks.map((id) => {
        const c = board.byCand.get(id);
        return { personId: c.personId, seat: c.pos === "CPT" ? "CPT" : "FLEX" };
      }),
      included: [...includeSet],
    });
    notes.push(...blanks.notes);
    gppExempt = blanks.exempt;
    // The within-% best is the best lineup without the locks and includes; when they put every lineup outside it, the build
    // goes on within X% of the best lineup holding them, and says so.
    const capsOff = new Set(pool.map((c) => c.id));
    const top = solve({ capsOff, priorsOff: true, proven: true });
    const free = locks.length || includeSet.size ? solve({ capsOff, priorsOff: true, free: true, proven: true }) : top;
    if (top.best) {
      // The search's own totals: with a raise or cut live, each lineup's total with the ones its men fire (the dial's floor is read on the same totals).
      const totalOf = (six) => (boosting ? ready.total(six) : six.reduce((a, c) => a + c.score, 0));
      const heldBest = totalOf(top.best);
      const freeBest = free.best ? totalOf(free.best) : heldBest;
      const freeFloor = scoreFloor(freeBest, gpp.withinPct);
      gppBest = freeBest;
      if (heldBest < freeFloor - 1e-9) {
        gppBest = heldBest;
        notes.push(heldBelowFloorNote(gpp, freeBest, heldBest));
      }
      // exactSearch keeps only a lineup strictly above its floor; a hair under the dial's floor makes the dial "at or above"
      // (with Within % at 0 the best lineup itself passes).
      gppFloor = scoreFloor(gppBest, gpp.withinPct) - 1e-9;
    }
    gppTimed.out = top.timedOut || free.timedOut;
    gppPlan = drawPlan(gpp.shapes, count);
  }
  const partsOf = new Map(gpp.on ? gpp.shapes.map((r) => [r.key, r.parts]) : []);
  // One GPP lineup: the drawn shape's best lineup passing both dials, its Min % men forced first and then not (a bend,
  // named); a shape with none is skipped and its draws pass on (drawPlan fail), until one is made or no shape is left.
  // `dueOn`: share or maximum exposure rules are due in this lineup (in allGate). Then the drawn shape is tried once, with no bend, and a
  // failure returns nothing, never marking the shape skipped or building outside the shapes: the rules give way first (giveWayDue).
  const gppSolve = (forced, dueOn = false) => {
    const nothing = { result: { best: null, timedOut: false }, bent: null, dropped: [] };
    if (gppBest === null) return { result: { best: null, timedOut: gppTimed.out }, bent: null, dropped: [] };
    const leafCheck = (six) =>
      six.some((c, i) => gppExempt.has(seatKey(c.personId, i === 0 ? "CPT" : "FLEX"))) ||
      copiesDial(gpp.maxCopies === null ? null : gpp.measure(six), gpp.maxCopies);
    for (;;) {
      const key = gppPlan.next(lineups.length);
      if (key === null) return dueOn ? nothing : gppHeldFallback(forced, leafCheck);
      const gate = shapeGate(partsOf.get(key), { inner: allGate, leafCheck });
      let r = solve({ forced, gate, floor: gppFloor });
      if (dueOn) {
        if (r.timedOut || r.best) gppShape = key;
        return r.timedOut || r.best ? { result: r, bent: null, dropped: [] } : nothing;
      }
      let bent = null;
      let dropped = [];
      if (!r.best && !r.timedOut && forced.length) {
        r = solve({ gate, floor: gppFloor });
        if (r.best) {
          dropped = forced;
          bent = `the Min % on ${listNames(forced.map((id) => board.byCand.get(id).name))}`;
        }
      }
      if (r.timedOut || r.best) {
        gppShape = key;
        return { result: r, bent, dropped };
      }
      const skip = gppPlan.fail(key);
      gppSkips.push({
        ...skip,
        words: shapeKeyWords(partsOf.get(key)),
        toWords: skip.to === null ? null : shapeKeyWords(partsOf.get(skip.to)),
      });
    }
  };
  // Every tracked shape is used up but Adam has locks or includes (Adam 12:56 PM 12-24: GPP mode never stops him): the
  // lineup is built outside the tracked shapes, in this order: (a) any shape that passes both dials; (b) under a copies
  // limit, the lowest-copies lineup within the dial that holds his men; (c) the plain best lineup under his settings. Each
  // is marked on its card and counted in the notes. Without locks or includes the shapes and dials stand, as before.
  const gppHeldFallback = (forced, leafCheck) => {
    const nothing = { result: { best: null, timedOut: false }, bent: null, dropped: [] };
    if (!locks.length && !includeSet.size) return nothing;
    const found = (r, kind, copies = null) => {
      gppShape = null;
      gppFallback = { kind, copies };
      return { result: r, bent: null, dropped: [] };
    };
    for (const due of forced.length ? [forced, []] : [[]]) {
      const any = solve({ forced: due, gate: leafGate(leafCheck, allGate), floor: gppFloor });
      if (any.timedOut) return { result: any, bent: null, dropped: [] };
      if (any.best) return found(any, "shape");
      if (gpp.maxCopies !== null) {
        // Every leaf within the dial is measured and the lowest-copies one kept; it is then made with its six men held.
        let low = null;
        const record = (six) => {
          const c = gpp.measure(six);
          if (typeof c === "number" && Number.isFinite(c) && (low === null || c < low.copies))
            low = { copies: c, ids: six.map((x) => x.id) };
          return false;
        };
        const scan = solve({ forced: due, gate: leafGate(record, allGate), floor: gppFloor });
        if (scan.timedOut) return { result: scan, bent: null, dropped: [] };
        if (low) {
          const made = solve({ forced: [...new Set([...due, ...low.ids])], floor: gppFloor });
          if (made.best) return found(made, "copies", low.copies);
        }
      }
      const plain = solve({ forced: due });
      if (plain.timedOut) return { result: plain, bent: null, dropped: [] };
      if (plain.best) return found(plain, "plain");
    }
    return nothing;
  };

  for (let n = 0; n < count; n++) {
    if (variance) factors = lineupFactors(board.rowOfPerson.keys(), savedCount + n, variance, posOfPerson); // saved lineups move the draws, so a build after a save is no near-clone
    // GPP build mode has no includes look-ahead: a lineup the shapes cannot fill is skipped there, never steered.
    const steer = gpp.on
      ? new Set()
      : captainSteer({
          people: includeSet,
          board,
          pool,
          poolIds,
          maxes,
          counts: usedView, // a FLEX key's room is his overall room
          left: count - n,
          captainLocked: lockedCpt.length > 0,
        });
    const forced = dueFor(n, steer);
    // The plain pass (steer off, after the steered one failed) has its own due men: a Captain row the steer left out is due again.
    const plainForced = steer.size ? dueFor(n, new Set()) : forced;
    // Bend, least change first (BEND_ORDER); the first setting that lets a lineup through is the one relaxed. Every
    // trial runs under `st`, the includes' look-ahead or none: steered bends come before the plain solve (solveSteered).
    const bend = (st) => {
      const due = st.size ? forced : plainForced;
      const blocking = pool.filter((c) => capped(c) && !st.has(c.id)); // a row the steer leaves out cannot help this trial
      const trials = {
        minForce: () =>
          due.length
            ? Array.from({ length: due.length }, (_, i) => due.length - 1 - i).map((k) => ({
                label: `the Min % on ${listNames(due.slice(k).map((id) => board.byCand.get(id).name))}`,
                run: () => solve({ forced: due.slice(0, k), steer: st }),
                drop: due.slice(k),
              }))
            : [],
        playerMax: () =>
          blocking.length > 6
            ? [
                {
                  label: "the players' Max % settings",
                  run: () => solve({ forced: due, capsOff: new Set(blocking.map((c) => c.id)), steer: st }),
                },
              ]
            : blocking.map((c) => {
                const k = capKeyOf(c);
                return {
                  label: `the ${capWords(k)} of ${maxes.get(k).pct}% on ${c.name}`,
                  run: () => solve({ forced: due, capsOff: new Set([c.id]), steer: st }),
                };
              }),
        minUnique: () =>
          priors.length && minUnique > 1
            ? Array.from({ length: minUnique - 1 }, (_, i) => minUnique - 1 - i).map((k) => ({
                label: `minimum unique players (${minUnique}, lowered to ${k} for this lineup)`,
                run: () => solve({ forced: due, uniq: k, steer: st }),
              }))
            : [],
      };
      for (const kind of BEND_ORDER) {
        for (const t of trials[kind]()) {
          const r = t.run();
          if (r.best) {
            // A dropped Min man the bent search takes on his own is not bent in this lineup: only those absent are named, none means no bend.
            const absent = (t.drop ?? []).filter((id) => !r.best.some((c) => c.id === id));
            const joined = t.drop && absent.length < t.drop.length;
            return {
              result: r,
              bent: joined
                ? absent.length
                  ? `the Min % on ${listNames(absent.map((id) => board.byCand.get(id).name))}`
                  : null
                : t.label,
              dropped: t.drop ?? [],
            };
          }
          if (r.timedOut) return { result: r, bent: null, dropped: [] };
        }
      }
      return null;
    };
    let plainRan = false; // the plain pass is the one whose solve runs with no steer (solveSteered)
    // With due share or maximum exposure rules on, a solve never bends a setting for them (as classic's batch): the rules give way instead.
    const runLineup = (dueOn) =>
      gpp.on
        ? gppSolve(forced, dueOn)
        : solveSteered(
            (a) => {
              if (!a.steer?.size) plainRan = true;
              return solve(a);
            },
            forced,
            steer,
            dueOn ? () => null : bend,
            plainForced,
          );
    const runWith = (rules) => {
      setRuleGates(rules);
      return runLineup(rules.length > 0);
    };
    // The share and maximum exposure rules due in this lineup (if-rules.js pacedRulesFor) join its solves; when no lineup keeps them all, they give way one at a time
    // (giveWayDue), each one left out counted, and the shortfall is said after the build (pacedNotes), never a stop.
    let due = pacedTrack ? pacedRulesFor(ready.paced, pacedTrack) : [];
    let made = due.length ? runWith(due) : runLineup(false);
    if (!made.result.best && !made.result.timedOut && due.length) {
      const tried = giveWayDue(
        due,
        (ids) => runWith(due.filter((r) => ids.has(r.id))),
        (x) => x.result,
      );
      for (const id of tried.left) pacedTrack.get(id).missed++;
      // A rule no lineup keeps even on its own is switched off for the rest of the build (pacedRulesFor skips it), so no later lineup pays for it again; one an earlier
      // lineup kept is still tried, and its shortfall said.
      for (const id of tried.impossible) if (!pacedTrack.get(id).kept) pacedTrack.get(id).impossible = true;
      made = tried.result;
      due = due.filter((r) => tried.kept.includes(r.id));
    }
    let { result, bent, dropped } = made;
    if (pacedTrack) setRuleGates([]); // the next lineup starts from the rules every lineup keeps
    if (gpp.on) plainRan = true; // its solves ran forced and then plain
    // Forced again, a man's older bend gives way (unmetMinNotes): only the men a pass that ran forced. The steered pass
    // runs first whenever there is a steer; the plain pass only after it found nothing.
    if (steer.size) for (const id of forced) bentKeys.delete(id);
    if (plainRan) for (const id of plainForced) bentKeys.delete(id);
    // The ten minute limit (the page-thread fallback only): the lineup in hand is not proven best, so it is dropped; the finished ones are returned.
    const ceilingNote = () => stopSentence("ceiling", lineups.length, count, BUILD_CEILING_MS);
    if (!result.best) {
      const noteFrom = notes.length;
      if (result.timedOut) {
        notes.push(ceilingNote());
      } else if (gpp.on && gppBest !== null) {
        notes.push(gppRanOutNote(lineups.length, count, gpp));
      } else if (rulesExhausted()) {
        notes.push(rulesShortNote({ made: lineups.length, count, saved: savedCount > 0, cap, ready }));
      } else if (stacksExhausted()) {
        notes.push(stacksShortNote({ made: lineups.length, count, saved: savedCount > 0, cap, stacks }));
      } else if (s.mode === "cash") {
        notes.push(cashRanOutNote(lineups.length, cap, includeNames)); // cash turns off Min %, Max % and minimum unique, so they are not named
        if (teamLimitsSet(teamLimits)) notes.push(`The team limits in use: ${teamLimitWords(teamLimits)}.`);
      } else if (includesExhausted()) {
        const earlier = lineups.length || savedCount ? ", apart from the lineups before it" : "";
        notes.push(
          `Lineup ${n + 1} of ${count} could not be made: ${noIncludeFitSentence(includeNames, cap, { rules: Boolean(ruleGate) })}${earlier}. ${madeBefore()}`,
        );
      } else {
        notes.push(
          `No single setting could be bent for lineup ${n + 1} of ${count}: no lineup keeps every setting, and relaxing any one of the Min %, the Max % or the minimum unique alone would not allow one (the locks${includeSet.size ? ", the includes" : ""}${teamLimitsSet(teamLimits) ? `, the team limits (${teamLimitWords(teamLimits)})` : ""}, the $${cap.toLocaleString("en-US")} cap, the DraftKings rules${ruleGate ? ", the lineup rules" : ""}${stackGate ? ", the stack rule" : ""} and the earlier lineups leave nothing legal). ${madeBefore()}`,
        );
      }
      if (ownRead.limit !== null && !result.timedOut) notes.push(limitShortNote(ownRead.limit)); // R88: the short count names the limit, which joins no bend
      if (ranOut && !result.timedOut) notes.splice(noteFrom, notes.length - noteFrom, ceilingNote()); // the diagnosis above ran into the deadline: its note would be wrong
      break;
    }
    // A dropped Min man waits two lineups unless he is out of slack (soft.js's rule for the classic Min %); one the lineup
    // took anyway in the same row (Captain or FLEX) was not bent and stays due, as classic does (multi.js buildBatch).
    for (const id of dropped.filter((d) => !result.best.some((c) => c.id === d))) {
      bentOut.add(id);
      bentKeys.add(id);
      easedUntil.set(id, n + 2);
    }
    const flexMen = result.best
      .filter((c) => c.pos !== "CPT")
      .sort((a, b) => b.score - a.score || a.salary - b.salary || cmpId(a.id, b.id));
    const men = [result.best.find((c) => c.pos === "CPT"), ...flexMen];
    const lineup = {
      slots: men.map((c) => ({ slot: c.pos === "CPT" ? "CPT" : "FLEX", id: c.id, personId: c.personId })),
      salary: men.reduce((a, c) => a + c.salary, 0),
      proj: objective === "proj" ? round2(men.reduce((a, c) => a + c.score, 0)) : projTotal(men),
    };
    if (objective !== "proj") lineup[objective] = round2(men.reduce((a, c) => a + c.score, 0)); // the build's own total (median)
    if (gpp.on) {
      // With a raise or cut live, the best was found on raised totals, so the lineup is measured on its own raised total too.
      lineup.gpp = gppLineupFacts(men, {
        bestScore: gppBest,
        measure: gpp.measure,
        total: boosting ? ready.total(men) : null,
      });
      if (gppFallback) {
        lineup.gpp.outside = gppFallback.kind; // built outside the tracked shapes: "shape", "copies" or "plain"
        if (gppFallback.kind === "copies") gppOutside.copies.push(gppFallback.copies);
        else gppOutside[gppFallback.kind]++;
        gppFallback = null;
      } else gppPlan.done(gppShape);
    }
    if (bent !== null) {
      lineup.bent = bentUnderLimit(bent, ownRead.limit); // R88: the bend's words say the limit held (code review item 6)
      bends.push({ lineup: n + 1, label: lineup.bent });
    }
    const broken = checkShowdownLineup(lineup, {
      board,
      cap,
      locks: lockSet,
      maxPerTeam,
      teamLimits,
      canRoster,
      includes: includeSet,
    });
    // R88, re-proved as the hard rules are; `_recheckMaxTotalOwn` (tests only) re-checks against a lower limit than the search's, so a break can be reached.
    const recheckCap =
      typeof s._recheckMaxTotalOwn === "number" ? ownUnits(s._recheckMaxTotalOwn) : (ownLimit?.cap ?? null);
    if (recheckCap !== null && men.reduce((a, c) => a + ownUnits(c.own), 0) > recheckCap)
      broken.push("the lineup is over the Max total own");
    // The stacks, re-proved apart from the engine (showdown.js stacksKept).
    const seated = men.map((c) => ({
      team: c.team,
      pos: String(c.realPos ?? "")
        .trim()
        .toUpperCase(),
      cpt: c.pos === "CPT",
    }));
    if (!stacksKept(seated, stacks, board.teams)) broken.push("the lineup breaks the stack rule");
    // The group limits and if-then rules, re-counted afresh from each man's seat (showdown-rules.js keeps).
    const ruleBroken = ready ? ready.broken(men, due) : null;
    if (ruleBroken !== null) broken.push(`the lineup breaks the rule "${ruleBroken}"`);
    if (broken.length) problems.push({ lineup: n + 1, problems: broken });
    if (boosting) {
      const fired = ready.fired(men);
      // As classic's: the raised total and the rules whose raise or cut changed a man of it, for the card; proj stays the plain sum.
      if (fired.length) lineup.boost = { proj: round2(ready.total(men)), rules: fired };
    }
    if (pacedTrack) recordPaced(ready.paced, pacedTrack, ready.counts(men));
    priors.push(new Set(men.map(keyOf)));
    for (const c of men) {
      counts.set(c.id, (counts.get(c.id) ?? 0) + 1);
      personCounts.set(c.personId, (personCounts.get(c.personId) ?? 0) + 1);
    }
    lineups.push(lineup);
    if (variance && lineups.length === 1) notes.push(varianceNote(variance)); // on a batch with a lineup in it, so a snapshot says it too
    if (onLineup) {
      // A build ended early (site-src/site-worker.js, server/lib/app-build.js) is short of the lineups its percents were sized for, and says so.
      const short = lineups.length < count ? shortNote(lineups.length) : null;
      const now = shown();
      onLineup({
        lineups: now.lineups,
        exposure: exposureOf(lineups),
        // A build ended early (Stop, the ten minute limit) keeps the GPP build mode's notes, its skips included.
        notes: [
          ...notes,
          ...(short ? [short] : []),
          ...(gpp.on ? gppSummaryNotes(gpp, gppSkips, { best: gppBest, outside: gppOutside }) : []),
        ],
        bends: now.bends,
        problems: now.problems,
        ruleWarnings,
      });
    }
  }
  notes.push(...unmetMinNotes(plan, usedView, { complete: lineups.length === count, bentKeys, waits: new Map() }));
  if (pacedTrack) notes.push(...pacedNotes(pacedTrack));
  const short = shortNote(lineups.length);
  if (short) notes.push(short);
  // No note on how often each rule fired (Adam 2:08 AM 12-25: grey text he never reads); a rule switched off still says so.
  if (gpp.on) notes.push(...gppSummaryNotes(gpp, gppSkips, { best: gppBest, outside: gppOutside }));
  const answer = shown();
  const off = impossibleIds(pacedTrack); // the rules switched off as impossible, by id, for the rule editor to mark; left out when none
  return {
    lineups: answer.lineups,
    exposure: exposureOf(lineups),
    notes,
    bends: answer.bends,
    problems: answer.problems,
    ruleWarnings,
    ...(off.length ? { rulesOff: off } : {}),
    ...(gpp.on
      ? {
          gpp: {
            group: gpp.group,
            total: gpp.total,
            withinPct: gpp.withinPct,
            maxCopies: gpp.maxCopies,
            best: gppBest === null ? null : round2(gppBest),
            skipped: gppSkips.map((k) => ({ shape: k.key, words: k.words, moved: k.moved, to: k.to })),
          },
        }
      : {}),
  };
}
