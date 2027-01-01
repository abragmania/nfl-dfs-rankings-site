// The Optimizer engine's batch building, Min % and pair rules, and lineup output (split from multi.js under R87, moved not edited).
// Internal to multi.js under R87: import through multi.js, never from this file.
import { statusSetting, statusWordOf, TYPE_A_PROJECTION } from "../rank/sidelined.js?v=bb11638d90"; // pure: the public site runs this engine in the browser (D69)
import { assignSlots } from "./dk-entries.js?v=bb11638d90";
import { warn } from "../lib/log.js?v=bb11638d90";
import { BUILD_CEILING_MS, stopSentence } from "./build-control.js?v=bb11638d90"; // pure leaf: the one ten minute limit
import { countsTowardStack } from "./stack-rules.js?v=bb11638d90"; // pure leaf; one copy of the stack predicate
import { ruleFromEntry, cappedMustNotes } from "./qb-stacks.js?v=bb11638d90"; // pure; per-QB stack settings
import { listNames, slotsFull, lockedSlotWords, forcedSet } from "./soft.js?v=bb11638d90"; // pure; Min % and soft rules
import { lineupFactors, varianceNote } from "./sd-variance.js?v=bb11638d90"; // pure; GPP variance per position (PROJECT.md Part 4 item 5, Adam 2026-11-11)
import { rulesBroken, ruleWords, teamAtMostCaps } from "./count-rules.js?v=bb11638d90"; // pure; team, game and ownership rules (items 8 and 9, Adam 2026-11-16)
import { limitShortNote, ownFigure, ownUnits, bentUnderLimit } from "./max-own.js?v=bb11638d90"; // pure; R88 Max total own
import {
  brokenRule,
  lrCounts,
  boostBound,
  boostedTotal,
  boostRulesFired,
  leastSets,
  paceTracker,
  pacedRulesFor,
  recordPaced,
  pacedNotes,
  giveWayDue,
  impossibleIds,
} from "./if-rules.js?v=bb11638d90"; // pure; group limits and if-then rules (Adam 2:13 PM 12-24), raises and cuts (stage two), share of lineups and maximum exposure (stage three)
import {
  POSITIONS,
  SLOT_COUNT,
  MAX_REBUILD_SALARY_STEPS,
  RULE_LABELS,
  num,
  round2,
  round1,
  cmpId,
  upper,
  rowPos,
  rowFlags,
  stackRuleOf,
  normaliseSettings,
  dkKeyOf,
} from "./multi-settings.js?v=bb11638d90";
import { prepareLineup } from "./multi-prepare.js?v=bb11638d90";
import {
  configTables,
  cmpCand,
  makePrevIndex,
  addPrev,
  availableLists,
  searchOne,
  defenseBans,
} from "./multi-search.js?v=bb11638d90";
import { bendLineup, countRulesWhy, lineupRulesWhy, settingBlockerWhy, mustCapCause } from "./multi-explain.js?v=bb11638d90";
import { searchFast } from "./multi-fast.js?v=bb11638d90"; // the GPP build's Fast option
import { NO_LEGAL, TOGETHER } from "./no-lineup-blocker.js?v=bb11638d90"; // pure; crawl D7's sentences

function emptyExposure() {
  const out = {};
  for (const pos of POSITIONS) out[pos] = [];
  return out;
}

/** A varied build's draws (sd-variance.js lineupFactors): every DraftKings player on the board (twin rows are one man) with his
 *  position, so a man's factor depends on neither the pool nor the rows' order; null when the build is not varied. */
function varianceDraws(st, opts) {
  if (!opts.variance) return null;
  const posOfKey = new Map();
  for (const [id, row] of st.byId) if (!posOfKey.has(st.keyOfId.get(id))) posOfKey.set(st.keyOfId.get(id), rowPos(row));
  return { keys: [...posOfKey.keys()], posOf: (key) => posOfKey.get(key), percents: opts.variance };
}

/**
 * The state a varied search runs on (GPP variance): every candidate a copy whose score is his real score times his factor (whole
 * millionths, as prepare() scores), each position's list re-sorted on those scores so the search's cut-offs and the trim hold,
 * and, past MAX_REBUILD_SALARY_STEPS, the bound tables rebuilt (searchOne rebuilds them below it). A copy keeps his salary,
 * projection, median and ids, so presentLineup's totals stay real; `prevList` is the same array, so the uniqueness index made
 * on `st` (makePrevIndex) still counts him. Make it after that index. Pure: `st` is left as it is.
 */
function variedState(st, factors) {
  const copies = new Map();
  const vary = (c) => {
    if (!copies.has(c)) {
      const factor = factors.get(c.key) ?? 1;
      // A man a raise or cut can reach: his own figure is varied and his search bound made again on it (if-rules.js boostBound), so it still bounds every lineup's exact score.
      if (c.plainScore === undefined) copies.set(c, { ...c, score: Math.round(c.score * factor) });
      else {
        const plainScore = Math.round(c.plainScore * factor);
        copies.set(c, { ...c, plainScore, score: boostBound(plainScore, c.boostMost) });
      }
    }
    return copies.get(c);
  };
  const byPos = {};
  for (const pos of POSITIONS) byPos[pos] = st.byPos[pos].map(vary).sort(cmpCand);
  const out = {
    ...st,
    byPos,
    pool: st.pool.map(vary),
    lockCands: st.lockCands.map(vary),
    candByKey: new Map([...st.candByKey].map(([k, c]) => [k, vary(c)])),
  };
  if (st.S > MAX_REBUILD_SALARY_STEPS) out.configs = configTables(byPos, out);
  return out;
}

/** mustAboveCapNotes' items: each must teammate (not locked, not a defense) with a position cap, his lineups of this batch
 *  (`counts`, the same count the reported exposure uses) and the quarterback(s) he was Must for in lineups that held him. */
function mustAboveCapItems(st, opts, counts, batchKeys) {
  const out = [];
  for (const key of st.mustKeys) {
    const cand = st.candByKey.get(key);
    const capN = cand ? opts.capCount[cand.pos] : undefined;
    const count = counts.get(key) ?? 0;
    if (!cand || cand.locked || cand.pos === "DST" || capN === undefined || count <= capN) continue;
    const qbs = new Set();
    for (const keys of batchKeys) {
      if (!keys.includes(key)) continue;
      const qb = keys.map((k) => st.candByKey.get(k)).find((c) => c && c.pos === "QB");
      if (qb && qb.rule && qb.rule.withKeys.includes(key)) qbs.add(qb.name);
    }
    if (!qbs.size) continue; // above the cap by a bend, not by a Must
    out.push({
      name: cand.name,
      pos: cand.pos,
      count,
      capN,
      capLabel: opts.capLabel[cand.pos],
      withText: listNames([...qbs]),
    });
  }
  return out;
}

/** The lineups one at a time: soft.js forcedSet's Min % players locked into each, a lineup no setting allows bent. */
function buildBatch(c) {
  const { opts, st, counts, prevKeys } = c;
  const b = {
    lineups: [],
    bends: [],
    bentKeys: new Set(), // closing-note reason: his latest drop was a bend (cleared when he is forced again)
    bentOut: new Set(), // forcedSet's guard: dropped by any bend, never forced again once past saving (never cleared)
    waits: new Map(),
    easedUntil: new Map(), // DK key -> last lineup index a bent-out Min player is left unforced
    forcedStates: new Map(),
  };
  const room = forcedRoom(st, opts, prevKeys);
  // Rules held to a share of the lineups or a maximum exposure (if-rules.js stage three): each lineup searches with the ones due (pacedRulesFor); a lineup that cannot keep them
  // is made without them, counted, and the shortfall is said after the build (pacedNotes), never a stop.
  const paced = st.lrPaced?.length ? paceTracker(st.lrPaced, opts.count) : null;
  for (let n = 0; n < opts.count; n++) {
    const eased = new Set([...b.easedUntil].filter(([, last]) => last >= n).map(([key]) => key));
    const { ids: forced, waits: waited } = forcedSet(c.plan, counts, n, opts.count, room, eased, b.bentOut);
    for (const w of waited) b.waits.set(w.key, w.why);
    // PROJECT.md Part 4 Optimizer: forced again, his older drop reason gives way to a later one. `bentOut` (every key
    // any bend ever dropped) is never cleared: it is forcedSet's never-forced-again-past-saving guard, and clearing it
    // here let a bent, then re-forced, player cost the search time once more (round-ten review, 2026-10-17).
    for (const id of forced) b.bentKeys.delete(st.keyOfId.get(id));
    let found = searchLineup(c, b.forcedStates, n, forced, paced);
    // The due rules give way one at a time, the rest kept (giveWayDue). A fill (noBend) holds them: the only paced rule it keeps is a 0% maximum, a forbid (classic-fill.js).
    if (!found.result.best && !found.result.timedOut && found.on.length && !opts.noBend) {
      const tried = giveWayDue(
        found.on,
        (ids) => searchLineup(c, b.forcedStates, n, forced, ids.size ? paced : null, ids),
        (f) => f.result,
      );
      for (const id of tried.left) paced.get(id).missed++;
      // Switched off only when no lineup of this build has kept it: one kept before and now blocked by a cap or the lineups made is still tried, and its shortfall said.
      for (const id of tried.impossible) if (!paced.get(id).kept) paced.get(id).impossible = true;
      found = tried.result;
    }
    const { lst, vary, avail, result, on } = found;
    if (result.timedOut) {
      deadlineNote(c, b);
      break;
    }
    const made = result.best ? { players: result.best, bent: null } : bendOrStop(c, b, n, forced, lst, vary);
    if (!made) break;
    cappedMustNote(c, n, lst, avail, made.players);
    if (invariantBroken(c, n, made.players, result.best ? on : [])) break;
    recordLineup(c, b, n, made);
    if (paced) {
      const men = made.players.map((p) => st.candByKey.get(p.key) ?? p);
      recordPaced(st.lrPaced, paced, lrCounts(st.lrSets.length, men));
    }
  }
  if (paced) c.notes.push(...pacedNotes(paced));
  return { lineups: b.lineups, bends: b.bends, bentKeys: b.bentKeys, waits: b.waits, rulesOff: impossibleIds(paced) };
}

/**
 * Lineup n's search: its forced Min % state, uniqueness index, varied draws, lists and the search result. `paced`: the batch's share and maximum exposure count (paceTracker), or
 * null; the rules it makes due join this search only (`on`, the rules added), never a bend's. `only`: a set of rule ids, the due rules kept to those (giveWayDue), or null for all.
 */
function searchLineup(c, forcedStates, n, forced, paced, only = null) {
  const { opts, st, counts, prev, prevKeys } = c;
  const lst = forced.length ? forcedState(c.rows, opts, st, forced, forcedStates) : st;
  const lprev = lst === st ? prev : lst.fatal ? null : makePrevIndex(lst, prevKeys, 1);
  const on = paced && !lst.fatal ? pacedRulesFor(lst.lrPaced ?? [], paced).filter((r) => !only || only.has(r.id)) : [];
  const rst = on.length ? withPacedRules(lst, on) : lst;
  // GPP variance: this lineup's own draws (saved lineups move them, so a build after a save is no near-clone); every search for it, a bend's trials too, runs on them.
  const factors = c.variance
    ? lineupFactors(c.variance.keys, c.existingCount + n, c.variance.percents, c.variance.posOf)
    : null;
  const vary = factors && ((s) => variedState(s, factors));
  const sst = vary && !lst.fatal ? vary(rst) : rst; // made after lprev, so its copies share the uniqueness index
  const avail = lst.fatal ? { trimmed: 0 } : availableLists(sst, opts, counts, lprev);
  // With due rules on, the search runs on the checks' node allowance: a lineup that keeps them turns up fast, while proving that none can may take hours (an "at most 0 DST" is
  // refused only at the last pick). Run out with no lineup, they count as not kept and give way (giveWayDue); run out holding one, it is searched again in full, so every lineup
  // served is still proven best.
  const limit = on.length ? opts.diagNodeLimit : Infinity;
  // The Fast build (GPP only, multi-fast.js): a local search, recounted, then a short exact run; a lineup it cannot find is the exact search's.
  let result = lst.fatal
    ? { best: null, nodes: 0 }
    : opts.fast
      ? searchFast(sst, avail, lprev, opts, limit, counts)
      : searchOne(sst, avail, lprev, opts, limit);
  let nodes = result.nodes;
  if (result.aborted && !result.timedOut && result.best) {
    result = searchOne(sst, avail, lprev, opts, Infinity);
    nodes += result.nodes;
  }
  if (opts.stats) {
    opts.stats.nodes = (opts.stats.nodes ?? 0) + nodes;
    opts.stats.trimmed = (opts.stats.trimmed ?? 0) + avail.trimmed;
  }
  return { lst, vary, avail, result, on };
}

/** The state with the due paced rules added to its rules for one search (a shallow copy, as variedState makes): the counts, sets and pool are the same. */
function withPacedRules(lst, on) {
  const lineupRules = [...lst.lineupRules, ...on];
  return { ...lst, lineupRules, lrLeastSets: leastSets(lineupRules) };
}

/** The note that the deadline (the page-thread fallback only) ended the batch: the lineup in hand is not proven best, so it is dropped; the finished ones are returned. */
function deadlineNote(c, b) {
  c.notes.push(stopSentence("ceiling", b.lineups.length, c.opts.count, BUILD_CEILING_MS));
}

/** Lineup n when the search found none: its bend ({players, bent}), or null after the note that ends the batch. */
function bendOrStop(c, b, n, forced, lst, vary) {
  const { opts, st, notes } = c;
  // A fill (opts.noBend): no bend is tried; once lineups exist, every legal finish is already in the batch, so it ends without a note.
  if (opts.noBend && b.lineups.length) return null;
  const bd = opts.noBend ? { players: null, why: null } : bendLineup(c, forced, lst, n, vary);
  if (bd.timedOut) {
    deadlineNote(c, b);
    return null;
  }
  if (!bd.players) {
    const madeBefore = b.lineups.length
      ? `The ${b.lineups.length} made before it are returned.`
      : "No lineups were made.";
    // The team, game and ownership rules never bend, so they are named when they are why; then the group limits and if-then rules, which never bend either (the ones that collide are named).
    const rulesWhy =
      (opts.countRules.length ? countRulesWhy(c) : null) ?? (opts.lineupRules.length ? lineupRulesWhy(c) : null);
    // No lineup at all (crawl D7): the one lock, Max per team or exclude that blocks it is named; with none alone, and no bend
    // found either, the settings block it together. Otherwise the bend's own diagnosis stands.
    const blocked = !rulesWhy && !b.lineups.length ? settingBlockerWhy(c) : NO_LEGAL;
    const together = blocked === TOGETHER && !/relaxing/.test(bd.why ?? "");
    if (opts.noBend) {
      // A fill's start no finish can keep: "No legal lineup" and its blocker, the sentence classic-fill.js shows. Two held men
      // a rule keeps apart are the plainest blocker, so the rule is named ahead of the lifted-lock search.
      notes.push(heldClashWhy(st, opts) ?? (rulesWhy ? `${NO_LEGAL}: ${rulesWhy}.` : `${blocked}.`));
      if (opts.maxTotalOwn !== null) notes.push(limitShortNote(opts.maxTotalOwn));
      return null;
    }
    notes.push(
      rulesWhy
        ? `Lineup ${n + 1} of ${opts.count} could not be made: ${rulesWhy}. ${madeBefore}`
        : (blocked !== NO_LEGAL && blocked !== TOGETHER) || together
          ? `${blocked}. ${madeBefore}`
          : `No single setting could be bent for lineup ${n + 1} of ${opts.count}: ${bd.why}. ${madeBefore}`,
    );
    if (opts.maxTotalOwn !== null) notes.push(limitShortNote(opts.maxTotalOwn)); // R88: the short count names the limit, which joins no bend
    return null;
  }
  // PROJECT.md Part 4 Optimizer, Min % and soft rules: a dropped Min waits two lineups unless out of slack.
  for (const id of bd.dropped.filter((d) => !bd.players.some((p) => p.key === st.keyOfId.get(d)))) {
    const key = st.keyOfId.get(id);
    b.bentOut.add(key);
    b.bentKeys.add(key);
    b.easedUntil.set(key, n + 2);
  }
  return { players: bd.players, bent: bentUnderLimit(bd.label, opts.maxTotalOwn) }; // R88: the bend's own words say the limit held (code review item 6)
}

/** Names once a quarterback whose "must" player reached a cap, judged on the settled lineup. */
function cappedMustNote(c, n, lst, avail, players) {
  const { opts, st, counts, prev } = c;
  // Rules-repo review 2026-10-17 finding 3: a QB whose "must" player reached a cap is named once, judged on the settled lineup.
  if (st.perQb && st.locksAt.QB === 0) {
    const qbs = (lst.fatal ? availableLists(st, opts, counts, prev) : avail).QB.filter(
      (q) => !players.some((p) => p.key === q.key),
    );
    c.notes.push(
      ...cappedMustNotes(
        qbs,
        (lst.fatal ? st : lst).candByKey,
        (m) => mustCapCause(m, counts, st, opts),
        c.mustNoted,
        c.variance ? null : n + 1,
      ),
    ); // a varied batch is re-sorted: no made number
  }
}

/** True (after a log line and a note) when a made lineup breaks a count rule or Max total own: a bug, so the lineup is not served. */
function invariantBroken(c, n, players, on = []) {
  const { opts, st, notes } = c;
  // Invariant: a made lineup keeps every team, game and ownership rule (count-rules.js, re-checked on `_recheckRules` in a test). A break is a bug: it is logged and said, the lineup is not served
  // and the ones made before it are returned, as every other failure path here ends.
  const countBroken = rulesBroken(opts.recheckRules ?? opts.countRules, players);
  if (countBroken.length) {
    const words = countBroken.map((b) => `"${ruleWords(b.rule)}"`).join(", ");
    warn("lineup: a made lineup broke a count rule", { lineup: n + 1, rules: words });
    notes.push(
      `Lineup ${n + 1} broke the rule ${words}; this is a bug, the ${n} made before it ${n === 1 ? "is" : "are"} returned.`,
    );
    return true;
  }
  // The same invariant for the group limits and if-then rules: each made lineup re-checked on the batch's own rules (and the share rules due in it, `on`), its men read from the
  // batch's pool by DraftKings key.
  const lrules = on.length ? [...(st.lineupRules ?? []), ...on] : (st.lineupRules ?? []);
  if (lrules.length) {
    const men = players.map((p) => st.candByKey.get(p.key) ?? p);
    const i = brokenRule(lrules, lrCounts(st.lrSets.length, men), true);
    if (i >= 0) {
      warn("lineup: a made lineup broke a group limit or if-then rule", {
        lineup: n + 1,
        rule: lrules[i].name,
      });
      notes.push(
        `Lineup ${n + 1} broke the rule "${lrules[i].name}"; this is a bug, the ${n} made before it ${n === 1 ? "is" : "are"} returned.`,
      );
      return true;
    }
  }
  // R88 invariant, as the count rules': a made lineup over Max total own is a bug, logged and said, never served.
  // `_recheckMaxTotalOwn` (tests only, as _recheckRules) re-checks against a lower limit than the search's, so a break can be reached.
  const recheckU = opts.recheckMaxTotalOwn !== null ? ownUnits(opts.recheckMaxTotalOwn) : st.maxOwnU;
  if (recheckU !== null && recheckU !== undefined && players.reduce((s, p) => s + p.ownU, 0) > recheckU) {
    warn("lineup: a made lineup broke Max total own", { lineup: n + 1 });
    notes.push(
      `Lineup ${n + 1} broke the Max total own; this is a bug, the ${n} made before it ${n === 1 ? "is" : "are"} returned.`,
    );
    return true;
  }
  return false;
}

/** Adds the made lineup to the batch: earlier-lineup index, exposure counts, the lineup itself (with its bend), the variance note and the snapshot. */
function recordLineup(c, b, n, made) {
  const { st, counts, prev, prevKeys, notes } = c;
  const keys = made.players.map((p) => p.key);
  prevKeys.push(keys);
  addPrev(prev, keys);
  for (const k of keys) {
    counts.set(k, (counts.get(k) ?? 0) + 1);
    b.waits.delete(k); // placed after all, so an earlier clash note no longer holds
  }
  const lineup = presentLineup(st, made.players);
  if (made.bent !== null) {
    lineup.bent = made.bent;
    b.bends.push({ lineup: n + 1, label: made.bent });
  }
  b.lineups.push(lineup);
  if (c.variance && b.lineups.length === 1) notes.push(varianceNote(c.variance.percents)); // on a batch with a lineup in it, so a snapshot says it too
  c.snapshot?.(b.lineups, b.bends);
}

/** The Min % players as soft.js minPlan entries: the pool candidate with his caps as limits, or `out` with the reason. */
function minEntries(opts, st) {
  const lockedKeys = new Set(st.lockCands.map((c) => c.key));
  const out = [];
  for (const [id, { n, pct }] of opts.playerMin) {
    const key = st.keyOfId.get(id);
    if (key === undefined || lockedKeys.has(key)) continue;
    const row = st.byId.get(id);
    const base = { id, key, name: row.name ?? id, pct, asked: n };
    const cand = st.candByKey.get(key);
    const lockClash = cand && st.lockCands.map((l) => [l, pairRule(cand, l, opts)]).find(([, rule]) => rule);
    const why = !cand
      ? (minOutReason(row, id, opts) ?? "he is not in the pool")
      : slotsFull(st.locksAt, cand.pos)
        ? lockedSlotWords(cand.pos)
        : lockClash
          ? `${lockClash[1]} keeps him apart from locked ${lockClash[0].name}`
          : lockedQbRefuses(cand, st, opts);
    if (why) {
      out.push({ ...base, out: why });
      continue;
    }
    const limits = [];
    const own = st.playerCapN.get(key);
    if (own !== undefined) limits.push({ n: own, why: `his Max % allows ${own} of ${opts.count} lineups` });
    if (opts.capCount[cand.pos] !== undefined)
      limits.push({
        n: opts.capCount[cand.pos],
        why: `the ${cand.pos} maximum exposure is ${opts.capLabel[cand.pos]}`,
      });
    if (cand.pos === "DST" && st.spreadCap !== null)
      limits.push({
        n: st.spreadCap,
        why: `Spread defenses allow each defense ${st.spreadCap} of ${opts.count} lineups`,
      });
    out.push({
      ...base,
      id: cand.id,
      pos: cand.pos,
      salary: cand.salary,
      score: cand.plainScore ?? cand.score, // his own figure, never a raise's search bound
      cand,
      limits,
    });
  }
  return out;
}

/** Why the pool keeps an unlocked row out, in plain words, or null when it does not (the route counts Mins by it). */
export function minOutReason(row, id, opts) {
  if (opts.excludes.has(id)) return "he is excluded";
  const pos = rowPos(row);
  const salary = num(row.salary);
  if (!pos || salary === null || salary < 0) return "he has no salary or position a classic lineup can use";
  const f = rowFlags(row, pos, opts);
  if (f.lateOut) return "he was ruled out after TwoGun's board was made";
  if (f.sidelined)
    return statusSetting(row) === "out" ? "you marked him Out" : `he is listed ${statusWordOf(row) ?? "injured"}`;
  if (f.noProjection) return f.needsNumber ? `he has no projection. ${TYPE_A_PROJECTION}` : "he has no projection";
  if (f.avoided) return "his game is set to avoid";
  if (f.unstarredQb) return "he is not starred";
  if (opts.maxTotalOwn !== null && opts.maxTotalOwn !== undefined && ownFigure(num(row.own)) === null)
    return "he has no ownership figure and Max total own is set"; // R88
  // No median branch: its two callers (minEntries, generate-request.js minPctError) never run with the median objective, since a Min % is refused in cash.
  return null;
}

/** The hard pair rule two players break together, in words, or null. a, b: {pos, team, opp, game, key, name, never
 *  (a QB's "no" keys)}; `rules` the D55 switches, `allowRbGames` a Set of games. One copy for the engine and the route. */
export function pairBreak(a, b, rules, allowRbGames) {
  if (a.pos === "RB" && b.pos === "RB") {
    if (rules.noSameTeamRbs && a.team && a.team === b.team) return `the rule "${RULE_LABELS.noSameTeamRbs}"`;
    if (rules.noSameGameRbs && a.game && a.game === b.game && !allowRbGames.has(a.game))
      return `the rule "${RULE_LABELS.noSameGameRbs}"`;
  }
  const [d, o] = a.pos === "DST" ? [a, b] : [b, a];
  if (rules.noDstVsOwnPlayers && d.pos === "DST" && o.pos !== "DST" && d.opp && o.team === d.opp)
    return `the rule "${RULE_LABELS.noDstVsOwnPlayers}"`;
  for (const [q, p] of [
    [a, b],
    [b, a],
  ])
    if (q.pos === "QB" && q.never && q.never.has(p.key)) return `the "no" mark for ${q.name}`;
  return null;
}

const pairSide = (c) => ({
  pos: c.pos,
  team: upper(c.team),
  opp: upper(c.opp),
  game: c.game,
  key: c.key,
  name: c.name,
  never: c.rule?.neverKeys,
});
const pairRule = (a, b, opts) => pairBreak(pairSide(a), pairSide(b), opts.rules, opts.allowRbGames);

/** A fill's sentence for two held men (seated or locked) a hard pair rule keeps apart: both men, the rule and what to do; null when no two are. */
function heldClashWhy(st, opts) {
  for (const [i, a] of st.lockCands.entries())
    for (const b of st.lockCands.slice(i + 1)) {
      const why = pairRule(a, b, opts);
      if (!why) continue;
      const rbs = a.pos === "RB" && b.pos === "RB";
      const how = !rbs ? "" : a.team === b.team ? " play for the same team" : " play in the same game";
      const subject = how ? `${a.name} and ${b.name}${how} and ` : "";
      const object = how ? "them together" : `${a.name} and ${b.name} together`;
      const mine = why.replace(/^the (rule|"no" mark)/, "your $1");
      const off = why.startsWith("the rule") ? "turn that rule off in Build settings" : "clear that mark";
      return `${NO_LEGAL}: ${subject}${mine} forbids ${object}. Take one out of the lineup, or ${off}.`;
    }
  return null;
}

/** Why the locked quarterback's stack (`rule`) or the per-team limit with the locks refuses `min` every lineup, or
 *  null. Sides: {pos, team, opp, name, stackOk}. One copy for the engine and the route. `teamCaps`: count-rules.js teamAtMostCaps, a team's own
 *  at-most rule replacing Max per team for it (Adam 12:58 PM 12-06; the rule itself is checked with the count rules). */
export function lockedQbBlocks(min, locks, rule, maxPerTeam, teamCaps = new Map()) {
  const qb = locks.find((c) => c.pos === "QB");
  if (!qb || !min || min.pos === "QB") return null;
  const offense = locks.filter((c) => c.pos !== "QB" && c.pos !== "DST");
  if (
    min.pos !== "DST" &&
    min.stackOk &&
    min.team === qb.team &&
    offense.filter((c) => c.stackOk && c.team === qb.team).length >= rule.capOwn
  ) {
    return `locked ${qb.name}'s stack takes no more teammates`;
  }
  if (
    min.pos !== "DST" &&
    qb.opp &&
    min.team === qb.opp &&
    offense.filter((c) => c.team === qb.opp).length >= rule.capOpp
  ) {
    return `locked ${qb.name}'s stack takes no more players from the team he faces`;
  }
  const outside = min.team !== qb.team && min.team !== qb.opp;
  const cap = maxPerTeam === null ? null : (teamCaps.get(min.team) ?? maxPerTeam);
  if (cap !== null && outside && locks.filter((c) => c.team === min.team).length >= cap) {
    return teamCaps.has(min.team)
      ? `the limit of ${cap} from ${min.team} (its own rule) is already filled by locked players`
      : `the limit of ${maxPerTeam} per team is already filled by locked players from ${min.team}`;
  }
  return null;
}

const stackSide = (c) => ({ pos: c.pos, team: upper(c.team), opp: upper(c.opp), name: c.name, stackOk: c.stackOk });
function lockedQbRefuses(cand, st, opts) {
  const qb = st.lockCands.find((c) => c.pos === "QB");
  return qb
    ? lockedQbBlocks(
        stackSide(cand),
        st.lockCands.map(stackSide),
        qb.rule ?? st.global,
        opts.maxPerTeam,
        teamAtMostCaps(opts.countRules),
      )
    : null;
}

/** RULES.md D73: a quarterback's stack entry (`entries`: [id, entry] pairs) saved under any row of his DraftKings key; of
 *  several, the last in the order the map holds them, as qbStackPrepare keeps it (whole-number ids come first in ascending order, so the
 *  higher id wins among them; any other id keeps the order it was sent in). */
export function qbEntryByKey(entries, keyOf, qbId) {
  return [...entries]
    .filter(([id]) => keyOf(id) === keyOf(qbId))
    .map(([, e]) => e)
    .pop();
}

/** lockedQbBlocks from board rows and a request's checked settings, as the engine reads them (the route skips such a
 *  Min in its slot count). */
export function lockedQbBlocksRow(settings, rowOf, minId) {
  const opts = normaliseSettings(settings, null, 0, []);
  const side = (id) => {
    const row = rowOf(id);
    const pos = row ? rowPos(row) : null;
    return pos
      ? { pos, team: upper(row.team), opp: upper(row.opp), name: row.name ?? id, stackOk: countsTowardStack(pos) }
      : null;
  };
  // By DraftKings key, as the engine reads them: twin locked rows are one man (qbEntryByKey for the stack entry).
  const keyOf = (id) => dkKeyOf(rowOf(id) ?? {}, id);
  const locks = [...new Map(opts.locks.map((id) => [keyOf(id), id])).values()];
  const qbId = locks.find((id) => side(id)?.pos === "QB");
  if (qbId === undefined) return null;
  const entry = qbEntryByKey(opts.qbStacks, keyOf, qbId);
  const rule = entry ? ruleFromEntry(entry, new Map(), stackRuleOf(opts)) : stackRuleOf(opts);
  return lockedQbBlocks(
    side(minId),
    locks.map(side).filter(Boolean),
    rule,
    opts.maxPerTeam,
    teamAtMostCaps(opts.countRules),
  );
}

function forcedRoom(st, opts, prevKeys) {
  const lockKeys = st.lockCands.map((c) => c.key);
  // Locks plus forced players sharing more than 9 - minUnique with an earlier lineup (saved or batch) can never pass.
  const tooAlike = (keys) => {
    if (lockKeys.length + keys.length <= SLOT_COUNT - opts.minUnique) return false;
    const alike = prevKeys.some(
      (prev) => [...lockKeys, ...keys].filter((k) => prev.includes(k)).length > SLOT_COUNT - opts.minUnique,
    );
    if (alike && opts.stats) opts.stats.repeatsHeld = (opts.stats.repeatsHeld ?? 0) + 1;
    return alike;
  };
  // D73: the places a locked or forced quarterback still needs for his stack beyond those already held, at the
  // positions where the pool has a teammate (or opponent) who would count and a held defense does not ban.
  const stackNeed = (set) => {
    const held = [...st.lockCands, ...set.map((p) => p.cand)];
    const qb = held.find((c) => c.pos === "QB");
    if (!qb) return [];
    const rule = qb.rule ?? st.global;
    const offense = held.filter((c) => c.pos !== "QB" && c.pos !== "DST");
    const dstOpp = held.find((c) => c.pos === "DST")?.oppIx ?? -1;
    const reach = (counts, ban) =>
      POSITIONS.filter(countsTowardStack).filter((pos) =>
        st.byPos[pos].some(
          (c) => countsFor(c, counts) && !held.includes(c) && !(ban && defenseBans(opts.rules, dstOpp, c)),
        ),
      );
    const side = (counts) => {
      const at = reach(counts, true);
      const why =
        !at.length && reach(counts, false).length
          ? `the defense rule bans every player of the team the held defense faces, and the quarterback's stack needs ${counts === "own" ? "a teammate" : "an opponent"} from it`
          : undefined;
      return {
        side: counts,
        n: Math.max(
          0,
          (counts === "own" ? rule.needOwn : rule.needOpp) - offense.filter((c) => countsFor(c, counts)).length,
        ),
        at,
        why,
      };
    };
    const countsFor = (c, counts) =>
      counts === "own" ? c.stackOk && c.teamIx === qb.teamIx : qb.oppIx >= 0 && c.teamIx === qb.oppIx;
    return [side("own"), side("opp")].filter((r) => r.n > 0);
  };
  const cheapest = {};
  for (const pos of POSITIONS)
    cheapest[pos] = st.byPos[pos].map((c) => ({ key: c.key, salary: c.salary })).sort((a, b) => a.salary - b.salary);
  // The two back rules make one-per-lineup classes (one team; one game unless allowed).
  const classes = (p) =>
    p.pos !== "RB"
      ? []
      : [
          opts.rules.noSameTeamRbs && upper(p.cand.team) ? `team:${upper(p.cand.team)}` : null,
          opts.rules.noSameGameRbs && p.cand.game && !opts.allowRbGames.has(p.cand.game) ? `game:${p.cand.game}` : null,
        ].filter(Boolean);
  return {
    locksAt: st.locksAt,
    lockSalary: st.lockSalary,
    cap: opts.cap,
    cheapest,
    clash: (p, q) => pairRule(p.cand, q.cand, opts),
    classes,
    tooAlike,
    stackNeed,
  };
}

function forcedState(rows, opts, st, forced, cache) {
  const sig = forced.join("\n");
  if (!cache.has(sig)) cache.set(sig, prepareLineup(rows, opts, forced, st.spreadCap, []));
  return cache.get(sig);
}

// --------------------------------------------------------------------------------------------------------
// Output
// --------------------------------------------------------------------------------------------------------

/** Nine players in DraftKings slot order through dk-entries.js assignSlots (the spare RB, WR or TE with the
 *  latest kickoff goes to FLEX, D56), plus totals. */
function presentLineup(st, players) {
  const pool = new Map();
  const kickoff = new Map();
  for (const c of players) {
    pool.set(c.id, { name: c.name, pos: c.pos, salary: c.salary, gameInfo: c.game ?? "" });
    const t = c.kickoff ? Date.parse(c.kickoff) : NaN;
    kickoff.set(c.id, Number.isFinite(t) ? t : 0);
  }
  let ids;
  try {
    ids = assignSlots(
      players.map((c) => c.id),
      pool,
      kickoff,
    );
  } catch (e) {
    warn("lineup: slot order failed", { error: e && e.message });
    const order = { QB: 0, RB: 1, WR: 2, TE: 3, DST: 5 };
    ids = [...players].sort((a, b) => order[a.pos] - order[b.pos] || b.salary - a.salary).map((c) => c.id);
  }
  const salary = players.reduce((s, c) => s + c.salary, 0);
  const proj = players.reduce((s, c) => s + c.proj, 0);
  // Cash 2b fix, 2026-10-17: a median build's proj is null when any player's projection is missing.
  const out = { ids, salary, proj: st.medianBuild && players.some((c) => c.projMissing) ? null : round2(proj) };
  // A median build's medians summed; null, never a partial sum, when any player lacks one.
  if (st.medianBuild)
    out.median = players.every((c) => c.median !== null) ? round2(players.reduce((s, c) => s + c.median, 0)) : null;
  const boost = lineupBoostOf(st, players);
  if (boost) out.boost = boost;
  return out;
}

/**
 * Raises and cuts on a made lineup, for its card: { proj (the projection total with them, each man's figure never below zero), rules (the names of those that changed one of its
 * men, in the order listed) }, or null when none did. Its men are read from the batch's pool by DraftKings key, as the rule invariant reads them; `proj` stays the plain total.
 */
function lineupBoostOf(st, players) {
  if (!st.boosting) return null;
  const men = players.map((p) => st.candByKey.get(p.key) ?? p);
  const N = lrCounts(st.lrSets.length, men);
  const rules = boostRulesFired(st.lineupRules, N, men);
  if (!rules.length) return null;
  return { proj: round2(boostedTotal(st.lineupRules, N, men, (c) => c.proj, false)), rules };
}

/** Per position, every player in the saved plus new lineups: {id, name, count, pct}, most-used first. */
function exposureOf(st, prevKeys, opts) {
  const out = emptyExposure();
  const total = prevKeys.length;
  if (!total) return out;
  const counts = new Map();
  for (const keys of prevKeys) for (const k of new Set(keys)) counts.set(k, (counts.get(k) ?? 0) + 1);
  const rowByKey = new Map();
  if (st.byId)
    for (const [id, row] of st.byId)
      if (!rowByKey.has(st.keyOfId.get(id))) rowByKey.set(st.keyOfId.get(id), { id, row });
  for (const [key, count] of counts) {
    const cand = st.candByKey ? st.candByKey.get(key) : null;
    const hit = cand ? { id: cand.id, row: st.byId.get(cand.id) } : rowByKey.get(key);
    if (!hit) continue;
    const pos = rowPos(hit.row);
    if (!pos) continue;
    out[pos].push({ id: hit.id, name: hit.row.name ?? hit.id, count, pct: round1((count / total) * 100) });
  }
  for (const pos of POSITIONS) out[pos].sort((a, b) => b.count - a.count || cmpId(a.name, b.name));
  return out;
}

export { emptyExposure, varianceDraws, mustAboveCapItems, buildBatch, minEntries, exposureOf };
