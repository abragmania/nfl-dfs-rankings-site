// The Optimizer engine's candidate pool and bound-table preparation (split from multi.js under R87, moved not edited).
// Internal to multi.js under R87: import through multi.js, never from this file.
import { statusSetting, statusWordOf } from "../rank/sidelined.js?v=12a0cf204c"; // pure: the public site runs this engine in the browser (D69)
import { countsTowardStack } from "./stack-rules.js?v=12a0cf204c"; // pure leaf; one copy of the stack predicate
import { qbStackPrepare } from "./qb-stacks.js?v=12a0cf204c"; // pure; per-QB stack settings
import { MAX_AT, CONFIGS, listNames } from "./soft.js?v=12a0cf204c"; // pure; Min % and soft rules
import { objectiveScore, ceilingNotes, keptOutNote, keptOutReason, FIGURE_BUILDS } from "./objective.js?v=12a0cf204c"; // pure; cash mode job 1, 2026-10-17
import { medianOf } from "./cash.js?v=12a0cf204c"; // pure; entered only when settings.mode is "cash" (cash mode job 1, 2026-10-17)
import { membership, poolShortfalls, skipsStack } from "./count-rules.js?v=12a0cf204c"; // pure; team, game and ownership rules (items 8 and 9, Adam 2026-11-16)
import {
  compileLineupRules,
  noOwnNote,
  lrMembership,
  liftLineupRules,
  leastSets,
  hasBoosts,
  boostCeiling,
  boostBound,
  droppedNote,
  isPaced,
} from "./if-rules.js?v=12a0cf204c"; // pure; group limits and if-then rules (Adam 2:13 PM 12-24), raises and cuts (stage two), share of lineups (stage three)
import { ownUnits, ownFigure, OWN_SCALE, noOwnLeftOutNote, heldNoOwnSentence, heldOverSentence } from "./max-own.js?v=12a0cf204c"; // pure; R88 Max total own
import {
  POSITIONS,
  SLOT_COUNT,
  SCORE_SCALE,
  LAG_RULES,
  MAX_UNITS,
  RULE_LABELS,
  num,
  upper,
  money,
  gcd,
  rowPos,
  anyStarredQb,
  rowFlags,
  stackRuleOf,
  REVIVED_OUT_WORDS,
  oppStackActive,
  dkKeyOf,
  keptSidelinedNote,
  noSourceProjectionNote,
  pctToLineups,
} from "./multi-settings.js?v=12a0cf204c";
import { configTables, usableDsts, cmpCand, playerCapsByKey } from "./multi-search.js?v=12a0cf204c";

/** prepare() for one lineup: `forced` Min players are locks for it alone; the spread-defense cap stays the batch's. */
function prepareLineup(rows, o, forced, spreadCap, notes) {
  if (!forced.length) return prepare(rows, o, notes);
  const st = prepare(rows, { ...o, locks: [...o.locks, ...forced], forced: new Set(forced) }, notes);
  st.spreadCap = spreadCap;
  return st;
}

// --------------------------------------------------------------------------------------------------------
// Pool
// --------------------------------------------------------------------------------------------------------

/** The rows by id (the first row of an id wins) and each id's DraftKings key. */
function indexRows(rows) {
  const byId = new Map();
  for (const row of rows) {
    if (!row || typeof row !== "object" || row.id === null || row.id === undefined) continue;
    const id = String(row.id);
    if (!byId.has(id)) byId.set(id, row);
  }
  const keyOfId = new Map();
  for (const [id, row] of byId) keyOfId.set(id, dkKeyOf(row, id));
  return { byId, keyOfId };
}

/** The sentence that stops a build before any player is read (a lock also excluded, unknown or too many; no starred quarterback), or null. */
function lockProblem(rows, opts, byId, heldAre) {
  const clash = opts.locks.filter((id) => opts.excludes.has(id));
  if (clash.length)
    return `${listNames(clash.map((id) => byId.get(id)?.name ?? id))} ${clash.length > 1 ? "are" : "is"} both locked and excluded.`;
  const missing = opts.locks.filter((id) => !byId.has(id));
  if (missing.length)
    return `Locked player${missing.length > 1 ? "s" : ""} ${missing.join(", ")} ${missing.length > 1 ? "are" : "is"} not on this slate.`;
  if (opts.locks.length > SLOT_COUNT)
    return `${opts.locks.length} players are ${heldAre} but a lineup has only nine slots.`;
  // D55 "only starred quarterbacks": lineups start with a starred QB or a locked one. With the rule on, no QB
  // starred and none locked, nothing is built and Adam is told to star or lock one (no diagnosis trials).
  if (opts.rules.starredQbOnly && !anyStarredQb(rows) && !opts.locks.some((id) => rowPos(byId.get(id)) === "QB")) {
    return `Star at least one quarterback (or lock one) first: the rule "${RULE_LABELS.starredQbOnly}" is on.`;
  }
  return null;
}

/** The scan's running tallies: the pool by DraftKings key, the team and game indexes, and what was left out and why. */
function newPoolScan(opts) {
  return {
    byKey: new Map(),
    teamIx: new Map(),
    gameIx: new Map(),
    noCeilingLeftOut: 0, // median build: players kept out only for having no TwoGun median
    typedIgnored: 0, // median build: pool players whose typed projection does not move it
    revivedLeftOut: new Map(), // name -> reason; median build: listed-out players brought back by a typed projection, kept out unless locked
    keptOut: {}, // G62: unlocked players left out for any other reason, counted for the Optimizer note (keptOutNote)
    // R88 Max total own: while set, a man with no ownership figure cannot be picked (missing is never zero): the unlocked are left out and
    // named (by DraftKings key, so a twin row with a figure keeps him), a locked one stops the build.
    ownLimit: opts.maxTotalOwn ?? null,
    noOwnOut: new Map(),
    lockedNoOwn: [],
  };
}

/** Counts one player left out for `why` (G62). */
function keepOut(pool, why) {
  pool.keptOut[why] = (pool.keptOut[why] ?? 0) + 1;
}

/** The index of `key` in `map`, adding it at the end when new (team and game numbers). */
function ixOf(map, key) {
  if (!map.has(key)) map.set(key, map.size);
  return map.get(key);
}

/** The notes for a locked man the board would otherwise keep out (kept because he is locked). */
function lockedRowNotes(name, row, f, figureWord, notes) {
  // A late-out row also carries "injured", so the late-out note is checked first.
  if (f.lateOut)
    notes.push(`Locked ${name} was ruled out after TwoGun's board was made; he is kept because he is locked.`);
  else if (f.sidelined) notes.push(keptSidelinedNote(name, statusWordOf(row), "Locked", statusSetting(row) === "out"));
  if (f.noProjection) notes.push(noSourceProjectionNote(name));
  if (f.noCeiling)
    notes.push(`Locked ${name} has no TwoGun ${figureWord} and counts as 0 in this ${figureWord} build.`);
  if (f.avoided) notes.push(`Locked ${name} plays in ${f.game}, a game set to avoid; he is kept because he is locked.`);
  if (f.unstarredQb) notes.push(`Locked ${name} is not starred; he is used because he is locked.`);
}

/** One pool candidate from a board row and its flags. */
function makeCand(st, pool, opts, id, row, name, pos, salary, f, locked) {
  const { proj } = f;
  return {
    id,
    key: st.keyOfId.get(id),
    name,
    pos,
    team: row.team ?? null,
    opp: row.opp ?? null,
    game: f.game,
    teamIx: ixOf(pool.teamIx, upper(row.team) || `?${id}`),
    oppIx: row.opp ? ixOf(pool.teamIx, upper(row.opp)) : -1,
    gameIx: ixOf(pool.gameIx, f.game ?? `?${id}`),
    salary,
    proj: proj ?? 0,
    median: st.medianBuild ? medianOf(row) : null,
    projMissing: f.projMissing,
    own: num(row.own),
    ownU: ownUnits(num(row.own)), // R88: whole units for the Max total own sum (searchOne)
    score: Math.round(objectiveScore(row, proj ?? 0, opts.objective) * SCORE_SCALE),
    stackOk: countsTowardStack(pos),
    locked,
    kickoff: row.kickoffUtc ?? null,
    prevList: null,
    sUnits: 0,
  };
}

/** Reads every board row into the pool (or the left-out tallies); returns the sentence that stops the build (a locked man who cannot be used), or null. */
function scanRows(st, pool, opts, lockSet, figureWord, notes) {
  for (const [id, row] of st.byId) {
    if (opts.excludes.has(id)) continue;
    const locked = lockSet.has(id);
    const name = row.name ?? id;
    const pos = rowPos(row);
    if (!pos) {
      if (locked) return `Locked ${name} has no position a classic lineup can use.`;
      keepOut(pool, "no position a classic lineup can use");
      continue;
    }
    const salary = num(row.salary);
    if (salary === null || salary < 0) {
      if (locked) return `Locked ${name} has no salary in the DraftKings CSV, so he cannot be costed against the cap.`;
      keepOut(pool, "no salary");
      continue;
    }
    const flagsOf = rowFlags(row, pos, opts);
    const { overridden, noProjection, sidelined, avoided, unstarredQb, noCeiling, revivedOut, lateOut } = flagsOf;
    const otherwiseOut = noProjection || sidelined || avoided || unstarredQb || lateOut;
    if (!locked && (otherwiseOut || noCeiling || revivedOut)) {
      if (revivedOut && !otherwiseOut) pool.revivedLeftOut.set(name, revivedOut);
      else if (noCeiling && !otherwiseOut) pool.noCeilingLeftOut++;
      else keepOut(pool, keptOutReason(flagsOf));
      continue;
    }
    if (pool.ownLimit !== null && ownFigure(num(row.own)) === null) {
      // below 0 or above 100 is no figure too (code review of batch 6, item 3)
      if (locked) pool.lockedNoOwn.push(name);
      else pool.noOwnOut.set(st.keyOfId.get(id), name);
      continue;
    }
    if (locked) lockedRowNotes(name, row, flagsOf, figureWord, notes);
    if (figureWord && overridden) pool.typedIgnored++;

    const cand = makeCand(st, pool, opts, id, row, name, pos, salary, flagsOf, locked);
    // Two rows of one DraftKings player: keep the locked one, else the better one.
    const twin = pool.byKey.get(cand.key);
    if (twin) {
      if (twin.locked && cand.locked)
        return `${twin.name} and ${cand.name} are the same DraftKings player, so both cannot be ${opts.noBend ? "in the lineup" : "locked"}.`;
      const better = cand.locked || (!twin.locked && cmpCand(cand, twin) < 0);
      if (!better) continue;
    }
    pool.byKey.set(cand.key, cand);
  }
  return null;
}

/** The notes the scan's tallies call for (left out, no ownership figure, typed projections, revived players) and the Max total own limit in whole units; the sentence that stops the build (a locked man with no ownership figure), or null. */
function poolNotes(st, pool, opts, figureWord, held, notes) {
  const { byKey, ownLimit } = pool;
  const keptOutLine = keptOutNote(pool.keptOut);
  if (keptOutLine) notes.push(keptOutLine);
  if (pool.lockedNoOwn.length) return heldNoOwnSentence(pool.lockedNoOwn, held, ownLimit);
  const noOwnNames = [...pool.noOwnOut].filter(([key]) => !byKey.has(key)).map(([, name]) => name);
  const noOwnLine = ownLimit === null ? null : noOwnLeftOutNote(noOwnNames, byKey.size + noOwnNames.length, ownLimit);
  if (noOwnLine) notes.push(noOwnLine);
  st.maxOwnU = ownLimit === null ? null : ownUnits(ownLimit); // R88: searchOne and trimPosition read it; null is no limit
  if (figureWord)
    ceilingNotes(
      pool.noCeilingLeftOut,
      pool.typedIgnored,
      notes,
      figureWord,
      [...byKey.values()].filter((c) => st.byId.get(c.id)?.override?.bump).length,
    );
  for (const [name, reason] of pool.revivedLeftOut)
    notes.push(`${name} ${REVIVED_OUT_WORDS[reason](figureWord).replace(/^he /, "")}; include him by locking him.`);
  return null;
}

/** Sets the team and game counts, the Max % game flags and the pool by key on the state. */
function setPoolIndexes(st, opts, pool) {
  st.teamCount = pool.teamIx.size;
  st.gameCount = pool.gameIx.size;
  st.allowRbGame = new Uint8Array(pool.gameIx.size);
  for (const [g, i] of pool.gameIx) if (opts.allowRbGames.has(g)) st.allowRbGame[i] = 1;
  st.candByKey = pool.byKey;
}

/** Team, game and ownership rules: each man's membership flags, the tightest at-least rules for the bound tables, and the notes; the sentence that stops the build (locked men already past an at-most), or null. */
function applyCountRules(st, opts, all, lockCands, forcedIds, notes) {
  // Team, game and ownership rules (count-rules.js): each man's membership flags (0 or 1 per rule) for searchOne's counts, and his signature, which trimPosition keeps equal between a man and his dominators.
  st.countRules = opts.countRules;
  if (!opts.countRules.length) return null;
  for (const c of all) {
    c.inRule = membership(opts.countRules, c);
    c.crSig = c.inRule.join("");
    if (c.pos === "QB") c.crSkip = opts.countRules.map((r) => skipsStack(r, c)); // the rules that never limit his stack: read by canAdd and the Fast recount
  }
  st.lagRules = opts.countRules
    .map((r, i) => ({ i, n: r.op === "atLeast" ? r.n : 0 }))
    .filter((x) => x.n >= 3)
    .sort((a, b) => b.n - a.n || a.i - b.i)
    .slice(0, LAG_RULES)
    .map((x) => x.i);
  const lockedPast = poolShortfalls(
    opts.countRules.filter((r) => r.op === "atMost"),
    all,
    lockCands,
    "can be used",
    forcedIds.size ? "locked or Min %" : opts.noBend ? "seated or locked" : "locked",
  );
  if (lockedPast.length) return `The rule ${lockedPast[0]}.`;
  // Ownership rules count only men with a figure: say how many have none (G62), once per build (prepare's own notes, not a probe's scratch list).
  const unfigured = all.filter((c) => c.own === null).length;
  if (unfigured > 0 && opts.countRules.some((r) => r.kind === "own")) {
    notes.push(
      `Ownership rules: ${unfigured} of ${all.length} players have no ownership figure and count as neither under nor over.`,
    );
  }
  return null;
}

/**
 * Group limits and if-then rules (if-rules.js), held to this build's pool: a man the pool lacks (excluded, out, no projection, not on this slate) is left out of the rule, named
 * in a note, and the rule stays on unless that leaves a "require" it can never meet; an if-then whose IF names a man who cannot play (cannotPlay) is skipped with a note; a rule naming a team or game the slate
 * lacks, or left unmeetable, is switched off with a note; his locks win over the rest (liftLineupRules, a note each); each man gets his membership flags for searchOne's counts and a signature trimPosition keeps
 * equal between a man and his dominators. Never stops the build. The notes land once per build: every other prepare (a lineup's Min % men, the bends, the checks) passes a scratch list.
 */
function applyLineupRules(st, opts, all, lockCands, forcedIds, notes) {
  st.lineupRules = [];
  st.lrPaced = [];
  st.lrSets = [];
  st.lrLeastSets = [];
  if (!opts.lineupRules?.length) return;
  const teams = new Set();
  const games = new Set();
  for (const row of st.byId.values()) {
    if (upper(row.team)) teams.add(upper(row.team));
    if (upper(row.gameId)) games.add(upper(row.gameId));
  }
  const nameOf = (id) => st.byId.get(id)?.name ?? `player ${id}`;
  const offWhy = (id) => {
    if (opts.excludes.has(id)) return "is excluded";
    const row = st.byId.get(id);
    if (!row) return "is not on this slate";
    const pos = rowPos(row);
    const salary = num(row.salary);
    if (!pos || salary === null || salary < 0) return "has no position or salary a classic lineup can use";
    return `is kept out of the pool (${keptOutReason(rowFlags(row, pos, opts))})`;
  };
  // A man the build cannot pick is left out of the rule, which stays on, or its IF is skipped (if-rules.js compileLineupRules): the short reason that is true of him.
  const dropWhy = (id) => {
    if (opts.excludes.has(id)) return "excluded";
    const row = st.byId.get(id);
    if (!row) return "not on this slate";
    const pos = rowPos(row);
    const salary = num(row.salary);
    if (!pos || salary === null || salary < 0) return "no position or salary a classic lineup can use";
    const f = rowFlags(row, pos, opts);
    const why = keptOutReason(f);
    // keptOutReason knows neither a median build's missing projection nor TwoGun's OUT on a revived man; said here so the note never reads only "kept out".
    if (why !== "kept out") return why;
    if (f.revivedOut === "calledOut") return "called out by TwoGun";
    return f.projMissing ? "no projection" : why;
  };
  // A man who cannot play at all, so an if-then whose IF names him is skipped (if-rules.js compileLineupRules): excluded, not on this slate, out (listed, ruled out after
  // TwoGun's board or called out by TwoGun), no projection, or in a game set to avoid. A healthy man the pool leaves out for another reason (an unstarred QB, no ownership
  // or ceiling figure) is not one: his IF test still counts.
  const cannotPlay = (id) => {
    if (opts.excludes.has(id)) return true;
    const row = st.byId.get(id);
    if (!row) return true;
    const f = rowFlags(row, rowPos(row), opts);
    return f.sidelined || f.lateOut || f.projMissing || f.avoided || f.revivedOut === "calledOut";
  };
  const manOf = (id) => {
    const row = st.byId.get(id);
    return row ? { team: upper(row.team), opp: upper(row.opp), game: upper(row.gameId) } : null;
  };
  const men = all.map((c) => ({ key: c.key, pos: c.pos, price: c.salary, own: c.own })); // for the price and ownership sets
  const compiled = compileLineupRules(opts.lineupRules, {
    keyOf: (id) => st.keyOfId.get(id),
    poolKeys: new Set(all.map((c) => c.key)),
    offWhy,
    dropWhy,
    cannotPlay,
    teams,
    games,
    nameOf,
    manOf,
    men,
  });
  for (const { rule, why } of compiled.off) notes.push(`The rule "${rule.name}" is off for this build: ${why}.`);
  notes.push(...compiled.dropped.map(droppedNote));
  const bare = noOwnNote(compiled.sets, men);
  if (bare) notes.push(bare);
  for (const c of all) {
    c.inLr = lrMembership(compiled.sets, c);
    c.lrAny = c.inLr.some((f) => f === 1);
    c.lrSig = c.inLr.join("");
  }
  const lifted = liftLineupRules(
    compiled.rules,
    compiled.sets,
    lockCands.filter((c) => !forcedIds.has(c.id)),
    all,
    nameOf,
  );
  notes.push(...lifted.notes);
  // A rule held to a share of the lineups or a maximum exposure is kept apart: the batch switches it on lineup by lineup (multi-batch.js, if-rules.js pacedRulesFor).
  st.lineupRules = lifted.rules.filter((r) => !isPaced(r));
  st.lrPaced = lifted.rules.filter(isPaced);
  st.lrSets = compiled.sets;
  st.lrLeastSets = leastSets(st.lineupRules);
  // Raises and cuts: a man one can reach is searched on his largest possible figure (if-rules.js boostBound), so every bound table and the projection order stay upper bounds;
  // his own figure is kept as plainScore, and each full lineup is scored exactly on it with the raises and cuts its men fire (multi-search.js leaf).
  if (!hasBoosts(lifted.rules)) return;
  st.boosting = true;
  for (const c of all) {
    const most = boostCeiling(lifted.rules, c);
    if (most === null) continue;
    c.plainScore = c.score;
    c.boostMost = most;
    c.score = boostBound(c.score, most);
  }
}

/** Checks the locks fit the slots, the cap and the Max total own limit and records them on the state; the sentence that stops the build, or null. */
function checkLocks(st, opts, lockCands, held, heldAre) {
  const locksAt = { QB: 0, RB: 0, WR: 0, TE: 0, DST: 0 };
  for (const c of lockCands) locksAt[c.pos]++;
  st.locksAt = locksAt;
  for (const pos of POSITIONS) {
    if (locksAt[pos] > MAX_AT[pos])
      return `${locksAt[pos]} ${pos}s are ${heldAre} but a lineup holds at most ${MAX_AT[pos]}.`;
  }
  if (
    locksAt.RB + locksAt.WR + locksAt.TE > 7 ||
    !CONFIGS.some((cfg) => POSITIONS.every((p) => locksAt[p] <= cfg[p]))
  ) {
    return `The ${held} running backs, receivers and tight ends (${locksAt.RB} RB, ${locksAt.WR} WR, ${locksAt.TE} TE) do not fit the RB, RB, WR, WR, WR, TE and FLEX slots.`;
  }
  const lockSalary = lockCands.reduce((s, c) => s + c.salary, 0);
  if (lockSalary > opts.cap)
    return `The ${held} players cost ${money(lockSalary)}, which is already over the ${money(opts.cap)} cap.`;
  st.lockSalary = lockSalary;
  const lockOwnU = lockCands.reduce((s, c) => s + c.ownU, 0);
  if (st.maxOwnU !== null && lockOwnU > st.maxOwnU)
    return heldOverSentence(lockCands.length, held, lockOwnU / OWN_SCALE, opts.maxTotalOwn ?? null);
  return null;
}

/** The quarterback stack rules (global and per quarterback) and the must-teammate keys on the state; the sentence that stops the build, or null. */
function resolveStacks(st, opts, all, lockCands, notes) {
  // D73 stack, resolved once: exactly N (O) unless "or more" (global rule, D73 amended 2026-10-17).
  st.global = stackRuleOf(opts);
  const qs = qbStackPrepare(opts.qbStacks, {
    byId: st.byId,
    keyOfId: st.keyOfId,
    candByKey: st.candByKey,
    lockCands,
    rules: opts.rules,
    ruleLabel: (key) => RULE_LABELS[key],
    allowRbGame: st.allowRbGame,
    global: st.global,
  });
  if (qs.fatal) return qs.fatal;
  notes.push(...qs.notes);
  for (const c of all) if (c.pos === "QB") c.rule = qs.rules.get(c.key) ?? null;
  st.perQb = qs.rules.size > 0;
  st.protectedKeys = qs.protectedKeys;
  st.qbNoted = qs.noted;
  // Adam 2026-10-18: a player he forces is exempt from his position's Max % cap. A lock already is (not in the pool); so is
  // a "must" teammate of the quarterback in that lineup: every quarterback's musts, or just the locked one's. canAdd lets
  // an over-cap must player in only behind a quarterback whose rule names him (availableLists marks those in overCap).
  st.mustKeys = new Set();
  const lockedQbCand = lockCands.find((c) => c.pos === "QB");
  for (const c of all) {
    if (c.pos === "QB" && c.rule && (!lockedQbCand || lockedQbCand.key === c.key))
      for (const k of c.rule.withKeys) st.mustKeys.add(k);
  }
  return null;
}

/** The unlocked pool, its per-position lists in search order, the exposure caps and the teams the quarterback could belong to or face; returns the possible quarterbacks and the lists. */
function buildPositionLists(st, opts, all, lockCands) {
  st.pool = all.filter((c) => !c.locked);
  const byPos = {};
  for (const pos of POSITIONS) byPos[pos] = st.pool.filter((c) => c.pos === pos).sort(cmpCand);
  st.byPos = byPos;
  st.playerCapN = playerCapsByKey(st.keyOfId, opts.playerCap);

  // Teams that could be the quarterback's, and the teams he could face: the locked QB's, or every QB's in the pool.
  const lockedQb = lockCands.find((c) => c.pos === "QB");
  const qbs = lockedQb ? [lockedQb] : byPos.QB;
  st.qbTeams = new Set(qbs.map((c) => c.teamIx));
  st.qbOppTeams = new Set(qbs.map((c) => c.oppIx).filter((i) => i >= 0));
  const entryQbs = qbs.filter((c) => c.rule);
  st.entryOwnTeams = new Set(entryQbs.map((c) => c.teamIx));
  st.entryOppTeams = new Set(entryQbs.filter((c) => c.rule.oppBinds && c.oppIx >= 0).map((c) => c.oppIx));
  return { qbs, byPos };
}

/** Spread defenses: sets the cap on the state and says so; the sentence that stops the build (a locked defense), or null. */
function applySpread(st, opts, lockCands, forcedIds, qbs, byPos, notes) {
  // Spread defenses: cap = max(ceil(20% of count), ceil(count / usable DSTs)), folded into the DST exposure cap.
  st.spreadCap = null;
  if (!opts.spreadDst) return null;
  if (lockCands.some((c) => c.pos === "DST" && !forcedIds.has(c.id)))
    return "A locked defense can't be spread; unlock it or turn off Spread defenses.";
  const live = qbs.filter((q) => !st.qbNoted.has(q.key));
  const room = usableDsts(
    byPos.DST,
    live,
    lockCands,
    opts.rules,
    st.playerCapN,
    oppStackActive(opts) ? opts.stackOpp : 0,
    st.candByKey,
  ).map((d) => st.playerCapN.get(d.key) ?? Infinity);
  let share = 1;
  while (share < opts.count && room.reduce((t, n) => t + Math.min(n, share), 0) < opts.count) share++;
  const spread = Math.max(pctToLineups(20, opts.count), room.length ? share : 0);
  st.spreadCap = Math.min(spread, opts.capCount.DST ?? Infinity);
  notes.push(`Spread defenses: no defense in more than ${st.spreadCap} of ${opts.count} lineups.`);
  return null;
}

/** The salary unit of the knapsack bound, each man's cost in units and the units conversion on the state. */
function setSalaryUnits(st, opts, all) {
  // Salary units for the knapsack bound: the common divisor of every salary and the cap when that is fine enough,
  // otherwise a coarse unit with costs rounded down and budgets rounded up (still an upper bound).
  const ints = Number.isInteger(opts.cap) && all.every((c) => Number.isInteger(c.salary));
  let unit = 0;
  if (ints) {
    unit = opts.cap;
    for (const c of all) unit = gcd(unit, c.salary);
  }
  if (ints && unit > 0 && opts.cap / unit <= MAX_UNITS) {
    st.exact = true;
    st.unit = unit;
  } else {
    st.exact = false;
    st.unit = opts.cap / MAX_UNITS;
  }
  st.S = Math.floor(opts.cap / st.unit + 1e-9) + 1;
  for (const c of all) c.sUnits = st.exact ? c.salary / st.unit : Math.max(0, Math.floor(c.salary / st.unit - 1e-9));
  st.units = st.exact ? (rem) => rem / st.unit : (rem) => Math.min(st.S - 1, Math.floor(rem / st.unit + 1e-9));
}

/**
 * Builds the candidate pool and the bound tables. Returns { fatal } with a sentence when the locks themselves are
 * impossible (unknown, clashing with an exclude, unpriceable, too many at a position, over the cap).
 */
function prepare(rows, opts, notes) {
  const { byId, keyOfId } = indexRows(rows);
  const st = {
    keyOfId,
    byId,
    fatal: null,
    cap: opts.cap,
    rules: opts.rules,
    maxPerTeam: opts.maxPerTeam,
    minUnique: opts.minUnique,
  };
  st.capAllTeams = opts.capAllTeams;
  st.medianBuild = opts.objective === "median";
  const figureWord = Object.hasOwn(FIGURE_BUILDS, opts.objective) ? FIGURE_BUILDS[opts.objective] : null;
  const stop = (why) => {
    st.fatal = why;
    return st;
  };

  const forcedIds = opts.forced ?? new Set();
  // Every lineup men (crawl F19) are among the locks here (multi-settings.js heldOf), so the sentences name them too.
  const incl = opts.includes?.size > 0;
  // A Fill the rest (noBend) holds the men only seated as locks too, so its sentences never call them just "locked".
  const lockWord = opts.noBend ? "seated or locked" : "locked";
  const held = forcedIds.size
    ? `${lockWord}${incl ? ", every-lineup" : ""} and Min %`
    : incl
      ? `${lockWord} and every-lineup`
      : lockWord;
  const heldAre = forcedIds.size
    ? `${lockWord}${incl ? ", in every lineup" : ""} or held by a Min %`
    : incl
      ? `${lockWord} or in every lineup`
      : lockWord;
  const early = lockProblem(rows, opts, byId, heldAre);
  if (early) return stop(early);

  const pool = newPoolScan(opts);
  const scanFatal =
    scanRows(st, pool, opts, new Set(opts.locks), figureWord, notes) ??
    poolNotes(st, pool, opts, figureWord, held, notes);
  if (scanFatal) return stop(scanFatal);

  const all = [...pool.byKey.values()];
  setPoolIndexes(st, opts, pool);
  const lockCands = opts.locks.map((id) => all.find((c) => c.id === id)).filter(Boolean);
  // The other row of a locked man's twin pair was locked instead; resolved above, so this cannot happen.
  if (lockCands.length !== opts.locks.length) return stop("A locked player could not be placed in the pool.");
  st.lockCands = lockCands;
  st.forcedIds = forcedIds; // the Min % men held for this lineup alone: they never raise Max per team (multi-search.js teamCapsOf), only his locks do
  const ruleFatal =
    applyCountRules(st, opts, all, lockCands, forcedIds, notes) ??
    checkLocks(st, opts, lockCands, held, heldAre) ??
    resolveStacks(st, opts, all, lockCands, notes);
  if (ruleFatal) return stop(ruleFatal);
  applyLineupRules(st, opts, all, lockCands, forcedIds, notes);

  const { qbs, byPos } = buildPositionLists(st, opts, all, lockCands);
  const spreadFatal = applySpread(st, opts, lockCands, forcedIds, qbs, byPos, notes);
  if (spreadFatal) return stop(spreadFatal);
  setSalaryUnits(st, opts, all);
  st.configs = configTables(byPos, st);
  return st;
}

export { prepare, prepareLineup };
