// The Optimizer engine's bound tables, uniqueness index and exact search (split from multi.js under R87, moved not edited; see multi.js for the search's description); the per-lineup lists are multi-lists.js'.
// Internal to multi.js under R87: import through multi.js, never from this file.
import { MAX_AT, CONFIGS } from "./soft.js?v=513edea64e"; // pure; Min % and soft rules
import { mustPlan, withReachable } from "./qb-stacks.js?v=513edea64e"; // pure; per-QB stack settings
import {
  POSITIONS,
  SLOT_COUNT,
  GROUP_ORDER,
  SCORE_SCALE,
  LAG_WEIGHTS,
  MAX_REBUILD_SALARY_STEPS,
  cmpId,
} from "./multi-settings.js?v=513edea64e";
import { playerCapsByKey, availableLists } from "./multi-lists.js?v=513edea64e"; // moved there under R87 (R88 pushed this file past 600 lines)
import { teamAtMostCaps, canSkipStack } from "./count-rules.js?v=513edea64e"; // pure; a team's own at-most rule replaces Max per team for it (Adam 12:58 PM 12-06)
import { tri, brokenRule, boostedTotal } from "./if-rules.js?v=513edea64e"; // pure; group limits and if-then rules (Adam 2:13 PM 12-24), raises and cuts (stage two)

/** A man's own search figure: his plain score when a raise or cut can reach him (his `score` is then the bound), else his score. */
const plainScoreOf = (c) => c.plainScore ?? c.score;

/** One bound table set per position mix the locks allow, on these per-position lists. */
function configTables(lists, st) {
  const knap = {};
  for (const pos of POSITIONS) knap[pos] = knapsack(lists[pos], MAX_AT[pos], st.S);
  // Rule-aware bounds (team, game and ownership at-least rules): for each tight rule r and weight L, the same tables on scores raised by L for a man in the rule's set. A completion that must
  // hold d more men of the set scores at most (the raised table) minus L * d, for any L >= 0, so each is an upper bound; searchOne takes the lowest of them and the plain one.
  const lagKnap = (st.lagRules ?? []).flatMap((r) =>
    LAG_WEIGHTS.map((points) => {
      const weight = points * SCORE_SCALE;
      const raised = {};
      for (const pos of POSITIONS)
        raised[pos] = knapsack(lists[pos], MAX_AT[pos], st.S, (c) => c.score + weight * c.inRule[r]);
      return { r, weight, raised };
    }),
  );
  // R88 Max total own: for each price L (points per percent owned) the same tables on scores lowered by L times each man's ownership. A completion
  // owning at most `room` scores at most (the lowered table) plus L * room, for any L >= 0, so each is an upper bound; searchOne takes the lowest.
  const ownKnap =
    st.maxOwnU === null || st.maxOwnU === undefined
      ? []
      : OWN_PRICES.map((price) => {
          const lowered = {};
          for (const pos of POSITIONS)
            lowered[pos] = knapsack(lists[pos], MAX_AT[pos], st.S, (c) => c.score - price * c.ownU);
          return { price, lowered };
        });
  // R88, the price taken to its limit (code review item 1): tables of the LEAST ownership k men can carry within each budget (scores of minus each
  // man's ownership), so a branch whose cheapest-owned completion that fits the money is past the limit is cut before any lineup is in hand.
  let least = null;
  if (ownKnap.length) {
    least = {};
    for (const pos of POSITIONS) least[pos] = knapsack(lists[pos], MAX_AT[pos], st.S, (c) => -c.ownU);
  }
  const out = [];
  for (let ci = 0; ci < CONFIGS.length; ci++) {
    const cfg = CONFIGS[ci];
    if (!POSITIONS.every((p) => st.locksAt[p] <= cfg[p])) continue;
    const groups = GROUP_ORDER.map((pos) => ({ pos, need: cfg[pos] - st.locksAt[pos] })).filter((g) => g.need > 0);
    const lag = lagKnap.map(({ r, weight, raised }) => ({ r, weight, ...boundTables(groups, raised, st.S) }));
    const own = ownKnap.map(({ price, lowered }) => ({ price, ...boundTables(groups, lowered, st.S) }));
    out.push({
      index: ci,
      groups,
      lag,
      own,
      ownLeast: least && boundTables(groups, least, st.S),
      ...boundTables(groups, knap, st.S),
    });
  }
  return out;
}

// R88: the prices of the ownership-aware bounds, in points per percent owned (score and ownership are both in millionths, so the price multiplies
// a man's ownership units straight into score units). Each is its own valid bound; together they cover a loose limit and a tight one.
const OWN_PRICES = Object.freeze([0.05, 0.15, 0.4, 1, 3]);
const OWN_SLACK = 1; // one score unit (a millionth of a point) above each priced bound, so float rounding never cuts a tie

/** Spread defenses (pure): a defense with Max % room counts unless, under the defense rule, he faces a locked player or no
 *  usable QB can take him (QB faces him, or is his team's and needs an opponent) — rules-repo review 2026-10-17 finding 2. */
export function usableDsts(dsts, qbs, lockCands, rules, playerCapN, globalNeedOpp, candByKey) {
  const qbOk = qbs.filter((q) => playerCapN.get(q.key) !== 0);
  const needsOpp = (q) =>
    q.rule
      ? q.rule.needOpp > 0 || q.rule.withKeys.some((k) => candByKey.get(k)?.teamIx === q.oppIx)
      : globalNeedOpp > 0;
  return dsts.filter((d) => {
    if ((playerCapN.get(d.key) ?? Infinity) <= 0) return false;
    if (!rules.noDstVsOwnPlayers || d.oppIx < 0) return true;
    return (
      !lockCands.some((c) => c.teamIx === d.oppIx) &&
      qbOk.some((q) => q.teamIx !== d.oppIx && !(d.teamIx === q.teamIx && needsOpp(q)))
    );
  });
}

/** Projection descending, then salary ascending, then id: the order every list is searched in. */
function cmpCand(a, b) {
  return b.score - a.score || a.salary - b.salary || cmpId(a.id, b.id);
}

/** best[k][s]: the highest total score of exactly k players from `list` costing at most s units (-Infinity when
 *  no k players fit). */
function knapsack(list, K, S, scoreOf = (c) => c.score) {
  const best = [];
  for (let k = 0; k <= K; k++) {
    const row = new Float64Array(S);
    row.fill(k === 0 ? 0 : -Infinity);
    best.push(row);
  }
  for (const c of list) {
    const w = c.sUnits;
    const score = scoreOf(c);
    for (let k = K; k >= 1; k--) {
      const cur = best[k];
      const prev = best[k - 1];
      for (let s = S - 1; s >= w; s--) {
        const v = prev[s - w] + score;
        if (v > cur[s]) cur[s] = v;
      }
    }
  }
  return best;
}

/** R[g][k][s]: best score for k more players of group g plus all later groups within s units. suffix[g] is R[g][need]. */
function boundTables(groups, knap, S) {
  const G = groups.length;
  const suffix = new Array(G + 1);
  suffix[G] = new Float64Array(S).fill(0);
  const R = new Array(G);
  for (let g = G - 1; g >= 0; g--) {
    const { pos, need } = groups[g];
    R[g] = new Array(need + 1);
    const next = suffix[g + 1];
    for (let k = 1; k <= need; k++) {
      const own = knap[pos][k];
      const out = new Float64Array(S).fill(-Infinity);
      for (let s1 = 0; s1 < S; s1++) {
        const a = own[s1];
        if (a === -Infinity) continue;
        if (s1 > 0 && a === own[s1 - 1]) continue; // own is non-decreasing; a repeat adds nothing new
        for (let s = s1; s < S; s++) {
          const v = a + next[s - s1];
          if (v > out[s]) out[s] = v;
        }
      }
      R[g][k] = out;
    }
    suffix[g] = R[g][need];
  }
  return { R, suffix };
}

// --------------------------------------------------------------------------------------------------------
// Earlier lineups (saved plus batch): uniqueness index
// --------------------------------------------------------------------------------------------------------

function makePrevIndex(st, prevKeys, count) {
  const prev = { byKey: new Map(), size: 0, capacity: prevKeys.length + count, usedKeys: new Set() };
  for (const c of st.candByKey.values()) {
    prev.byKey.set(c.key, []);
    c.prevList = prev.byKey.get(c.key);
  }
  for (const keys of prevKeys) addPrev(prev, keys);
  return prev;
}

function addPrev(prev, keys) {
  const L = prev.size++;
  for (const k of keys) {
    if (!prev.byKey.has(k)) prev.byKey.set(k, []);
    prev.byKey.get(k).push(L);
    prev.usedKeys.add(k);
  }
}

// Per-lineup lists (exposure caps, then dominance trimming): multi-lists.js (moved there under R87; re-exported below).

// --------------------------------------------------------------------------------------------------------
// Search
// --------------------------------------------------------------------------------------------------------

const defenseBans = (rules, dstOpp, c) => rules.noDstVsOwnPlayers && dstOpp >= 0 && c.teamIx === dstOpp;

/** The one lineup search for one pool: places the locks, then walks the position mixes best bound first (R87: the state is one plain object
 *  made here, the helpers below take it first, so the hot path allocates nothing per node). `fast` (the Fast build only, multi-fast.js; absent, the
 *  search is exactly as before): `fast.seed`, a legal lineup to beat, { men (all nine, the locks among them), score, salary } scored as leaf() scores;
 *  `fast.configs`, the ordered position mixes an earlier run on the same lists made (each run leaves its own there, so a second run reuses them). */
function searchOne(st, avail, prev, opts, nodeLimit, fast = null) {
  const s = newSearchState(st, avail, prev, opts, nodeLimit);
  if (fast?.seed) {
    s.best = fast.seed.men.slice();
    s.bestScore = fast.seed.score;
    s.bestSalary = fast.seed.salary;
  }
  if (!placeLocks(s)) return { best: null, nodes: s.nodes, aborted: s.aborted, lockClash: true };
  // A lineup's Min % men are placed as locks but never lift a rule (prepare lifts for his own locks only), so they can break one here: no lineup, and the bend drops a Min.
  if (s.LR.length && brokenRule(s.LR, s.lrN, false) >= 0)
    return { best: null, nodes: s.nodes, aborted: s.aborted, lockClash: true };
  const lockScore = st.lockCands.reduce((sum, c) => sum + c.score, 0);
  const rem0 = st.cap - st.lockSalary;
  const configs = fast?.configs ?? orderedConfigs(s, rem0, fast?.prebuilt === true);
  if (fast) fast.configs = configs;
  for (const cfg of configs) {
    setupConfig(s, cfg);
    dfs(s, 0, s.groups.length ? s.groups[0].need : 0, 0, rem0, lockScore);
    if (s.aborted) break;
  }
  return { best: s.best, nodes: s.nodes, aborted: s.aborted, timedOut: s.timedOut };
}

/** The search's whole mutable state (counts per team and game, the placed men, the quarterback's team and rule, the incumbent), one object per searchOne call. */
function newSearchState(st, avail, prev, opts, nodeLimit) {
  const T = Math.max(1, st.teamCount);
  const G = Math.max(1, st.gameCount);
  // Team, game and ownership rules (count-rules.js): crN[r] = placed men in rule r's set. An at-most is refused in canAdd; an at-least is pruned
  // by countReachable and checked at the leaf, so every lineup served keeps every rule.
  const CR = st.countRules ?? [];
  // Group limits and if-then rules (if-rules.js): lrN[k] = placed men in counted set k. A rule whose IF is already sure to hold refuses a man that takes an effect's set past its
  // most (dfs, after add) and prunes a branch that cannot reach its least (lrReachable); the leaf checks every rule exactly, so every lineup served keeps every rule.
  const LR = st.lineupRules ?? [];
  return {
    st,
    avail,
    nodeLimit,
    rules: st.rules,
    teamN: new Int16Array(T),
    offN: new Int16Array(T),
    rbTeamN: new Int16Array(T),
    rbGameN: new Int16Array(G),
    gameN: new Int16Array(G),
    overlap: new Int16Array(Math.max(1, prev.capacity)),
    maxShare: SLOT_COUNT - st.minUnique,
    teamCap: teamCapsOf(st, T), // Max per team by team index, null for no limit
    capAllTeams: st.capAllTeams === true,
    allowRbGame: st.allowRbGame,
    CR,
    crN: new Int16Array(CR.length),
    crMay: CR.map(canSkipStack), // the at-mosts a quarterback in that game skips, so they wait until he is placed
    crSkip: null, // the placed quarterback's own skips (multi-prepare.js), null before him
    crLeast: CR.map((r, i) => (r.op === "atLeast" ? i : -1)).filter((i) => i >= 0),
    LR,
    lrN: new Int16Array(Math.max(1, st.lrSets?.length ?? 0)),
    lrSuf: null,
    placed: [],
    // R88 Max total own: ownSum = placed men's figures in whole units; canAdd refuses a man past the limit, so every lineup found keeps it. The score
    // bounds ignore it (a relaxation, so they stay upper bounds); ownNode and ownChild below tighten the bound by the ownership room left.
    ownCap: st.maxOwnU ?? null,
    ownSum: 0,
    games: 0,
    qbTeam: -1,
    qbOpp: -1,
    dstOpp: -1,
    mates: 0, // D73: offensive teammates of the quarterback (every back counts, D55 as amended 2026-10-17)
    opps: 0, // D73: offensive players of the team the quarterback faces
    nodes: 0,
    aborted: false,
    timedOut: false,
    deadline: opts.deadline ?? Infinity, // epoch ms; only bestClassicExact sets one (the single Build's ten minute limit)
    // D73 stack: the global rule prepare() resolved once (st.global).
    global: st.global,
    rule: st.global,
    must: null, // mustPlan of the placed quarterback's "must" players, set with his rule in setMates
    bestScore: -Infinity,
    bestSalary: Infinity,
    best: null,
    canAddFn: null, // set below: canAdd bound to this state, made once for withReachable
    // The per-position-mix fields, set by setupConfig for each mix in turn.
    groups: null,
    lists: null,
    R: null,
    suffix: null,
    cfgLag: null,
    cfgOwn: null,
    mateSuf: null,
    oppSuf: null,
    stackBinds: false,
    idxOf: null,
    mustCnt: null,
    crSuf: null,
    least: null,
  };
}

/** Max per team for each team index, or null when no limit is set: a team's own "at most n" rule replaces st.maxPerTeam for that team (Adam 12:58 PM 12-06,
 *  so Max per team 1 with "ATL at most 2" lets two Falcons in); every other team takes st.maxPerTeam. Teams are matched by the code the pool indexes them by. */
function teamCapsOf(st, T) {
  if (st.maxPerTeam === null || st.maxPerTeam === undefined) return null;
  const caps = new Int16Array(T).fill(st.maxPerTeam);
  const own = teamAtMostCaps(st.countRules);
  if (own.size) {
    for (const c of st.candByKey.values()) {
      const n = own.get(
        String(c.team ?? "")
          .trim()
          .toUpperCase(),
      );
      if (n !== undefined) caps[c.teamIx] = n;
    }
  }
  // His locks win over Max per team (Adam 12-24): a team whose locked men pass its cap is capped at their count, that team only (the note is multi.js maxPerTeamLockNotes).
  const held = new Map();
  for (const c of st.lockCands ?? []) if (!st.forcedIds?.has(c.id)) held.set(c.teamIx, (held.get(c.teamIx) ?? 0) + 1);
  for (const [ix, n] of held) if (n > caps[ix]) caps[ix] = n;
  return caps;
}

/** Places the locks, quarterback before the rest so every later check knows his team; false when two locks clash. */
function placeLocks(s) {
  s.canAddFn = (c) => canAdd(s, c);
  const locks = [...s.st.lockCands].sort((a, b) => (a.pos === "QB" ? 0 : 1) - (b.pos === "QB" ? 0 : 1));
  for (const c of locks) {
    if (!canAdd(s, c)) return false;
    add(s, c);
  }
  return true;
}

/** The position mixes in the order they are searched. Order them by their root bound, so the best mix sets a strong incumbent first. The bounds are read from this lineup's
 *  own lists: the caps and the trim have taken players out, so tables on them are lower and still upper bounds. (Above MAX_REBUILD_SALARY_STEPS the prepare()
 *  tables stand, still upper bounds: a table that fine costs more than it saves.) `prebuilt` (the Fast build only): the prepare() tables stand
 *  whatever the salary steps, still upper bounds on a lineup's own lists, and the cost of making them again is saved. */
function orderedConfigs(s, rem0, prebuilt = false) {
  const st = s.st;
  return (st.S <= MAX_REBUILD_SALARY_STEPS && !prebuilt ? configTables(s.avail, st) : st.configs)
    .map((cfg) => ({ cfg, root: cfg.suffix[0][st.units(rem0)] }))
    .filter((x) => x.root > -Infinity)
    .sort((a, b) => b.root - a.root || a.cfg.index - b.cfg.index)
    .map((x) => x.cfg);
}

/** Loads one position mix's lists, bound tables and per-group suffix counts into the state, and the stack counts when a quarterback is already placed. */
function setupConfig(s, cfg) {
  const groups = cfg.groups;
  const lists = groups.map((g) => s.avail[g.pos]);
  s.groups = groups;
  s.lists = lists;
  s.R = cfg.R;
  s.suffix = cfg.suffix;
  s.cfgLag = cfg.lag ?? [];
  s.cfgOwn = s.ownCap === null ? [] : (cfg.own ?? []); // R88: the ownership-aware bound tables (configTables)
  // D73 pruning: for the quarterback in place, mateSuf[h][j] / oppSuf[h][j] count the players of group h from
  // index j on who would count as a teammate / an opponent, so a branch that cannot reach N and O is cut.
  s.mateSuf = lists.map((list) => new Int32Array(list.length + 1));
  s.oppSuf = lists.map((list) => new Int32Array(list.length + 1));
  s.stackBinds = s.st.perQb || s.global.needOwn > 0 || s.global.needOpp > 0;
  s.idxOf = s.st.perQb ? lists.map((list) => new Map(list.map((c, i) => [c.key, i]))) : null;
  s.mustCnt = new Int32Array(groups.length);
  // At-least rules: crSuf[q][h][j] counts the men of group h from index j on who are in the q-th at-least rule's set.
  s.crSuf = s.crLeast.map((r) =>
    lists.map((list) => {
      const out = new Int32Array(list.length + 1);
      for (let j = list.length - 1; j >= 0; j--) out[j] = out[j + 1] + list[j].inRule[r];
      return out;
    }),
  );
  // Group limits and if-then rules: lrSuf[k][h][j] counts the men of group h from index j on who are in counted set k, for each set an effect asks a least of (null for the rest).
  if (s.LR.length) {
    s.lrSuf = new Array(s.lrN.length).fill(null);
    for (const k of s.st.lrLeastSets ?? [])
      s.lrSuf[k] = lists.map((list) => {
        const out = new Int32Array(list.length + 1);
        for (let j = list.length - 1; j >= 0; j--) out[j] = out[j + 1] + list[j].inLr[k];
        return out;
      });
  }
  // R88: least.R / least.suffix hold minus the least ownership the slots left can carry within a budget (configTables), or -Infinity when nothing
  // fits it. Its lists hold every man a completion could pick, so the least it shows is never more than a real completion's: a lower bound.
  s.least = s.ownCap === null ? null : cfg.ownLeast;
  if (s.qbTeam !== -1) setMates(s);
}

/** True when man `c` may join the placed men: every hard rule, the stack caps, the exposure over-cap rule and the uniqueness against earlier lineups. */
function canAdd(s, c) {
  const { rules, CR, teamCap, rule, qbTeam, placed, teamN } = s;
  if (s.ownCap !== null && s.ownSum + c.ownU > s.ownCap) return false;
  // A team or game at-most of 1 or more never limits the quarterback's own game (count-rules.js skipsStack), as Max per team below: before he is placed (only locks and
  // Min % men are) it refuses nobody, and his own placement checks the men already in against every at-most he does not skip.
  if (c.inRule) {
    const skip = c.pos === "QB" ? c.crSkip : qbTeam === -1 ? s.crMay : s.crSkip;
    for (let r = 0; r < CR.length; r++) {
      if (CR[r].op !== "atMost" || skip[r]) continue;
      if (c.inRule[r] === 1 ? s.crN[r] >= CR[r].n : c.pos === "QB" && s.crN[r] > CR[r].n) return false;
    }
  }
  // D76: Max per team skips the quarterback's team and the team he faces. Before he is placed (only locks: the QB
  // group is searched first) a team is not refused, since it may turn out to be his game; his own placement
  // below then checks every placed team outside his game, so the limit holds whatever the order.
  // Cash mode job 1, 2026-10-17: with capAllTeams every team is capped, the quarterback's and his opponent's included.
  // teamCap (teamCapsOf): a team's own at-most rule replaces Max per team for it (Adam 12:58 PM 12-06); the rule itself is held by the count-rule check above.
  if (
    teamCap !== null &&
    (s.capAllTeams || (c.pos !== "QB" && qbTeam !== -1 && c.teamIx !== qbTeam && c.teamIx !== s.qbOpp)) &&
    teamN[c.teamIx] >= teamCap[c.teamIx]
  )
    return false;
  if (c.pos !== "QB" && qbTeam !== -1 && rule.neverKeys.has(c.key)) return false;
  // A must player past his position's cap (availableLists) is in only the lineups of a quarterback whose rule names him.
  if (s.avail.overCap.has(c.key) && !(qbTeam !== -1 && rule.withKeys.includes(c.key))) return false;
  if (c.pos === "DST") {
    if (s.dstOpp !== -1) return false;
    if (rules.noDstVsOwnPlayers && c.oppIx >= 0 && s.offN[c.oppIx] > 0) return false;
  } else if (c.pos === "QB") {
    if (qbTeam !== -1) return false;
    let m = 0;
    let o = 0;
    const r = c.rule ?? s.global;
    for (const p of placed) {
      if (teamCap !== null && p.teamIx !== c.teamIx && p.teamIx !== c.oppIx && teamN[p.teamIx] > teamCap[p.teamIx])
        return false;
      if (r.neverKeys.has(p.key)) return false;
      if (p.pos === "DST") {
        if (rules.noDstVsOwnPlayers && p.oppIx === c.teamIx) return false;
        continue;
      }
      if (p.stackOk && p.teamIx === c.teamIx) m++;
      if (c.oppIx >= 0 && p.teamIx === c.oppIx) o++;
    }
    if (m > r.capOwn || o > r.capOpp) return false;
  } else {
    if (qbTeam !== -1) {
      if (c.stackOk && c.teamIx === qbTeam && s.mates >= rule.capOwn) return false;
      if (c.teamIx === s.qbOpp && s.opps >= rule.capOpp) return false;
    }
    if (defenseBans(rules, s.dstOpp, c)) return false;
    if (c.pos === "RB") {
      if (rules.noSameTeamRbs && s.rbTeamN[c.teamIx] > 0) return false;
      if (rules.noSameGameRbs && s.rbGameN[c.gameIx] > 0 && !s.allowRbGame[c.gameIx]) return false;
    }
  }
  const pl = c.prevList;
  for (let i = 0; i < pl.length; i++) if (s.overlap[pl[i]] >= s.maxShare) return false;
  return true;
}

/** Puts man `c` in the lineup: every count, the quarterback's team, rule and stack counts, and the overlap with earlier lineups. */
function add(s, c) {
  const { placed, CR } = s;
  placed.push(c);
  s.ownSum += c.ownU ?? 0;
  if (c.inRule) for (let r = 0; r < CR.length; r++) s.crN[r] += c.inRule[r];
  if (c.lrAny) for (let k = 0; k < c.inLr.length; k++) s.lrN[k] += c.inLr[k];
  s.teamN[c.teamIx]++;
  if (s.gameN[c.gameIx]++ === 0) s.games++;
  if (c.pos === "DST") s.dstOpp = c.oppIx;
  else {
    s.offN[c.teamIx]++;
    if (c.pos === "QB") {
      s.qbTeam = c.teamIx;
      s.qbOpp = c.oppIx;
      s.crSkip = c.crSkip ?? null;
      s.rule = c.rule ?? s.global;
      s.mates = 0;
      s.opps = 0;
      for (const p of placed) {
        if (p === c || p.pos === "DST") continue;
        if (p.stackOk && p.teamIx === s.qbTeam) s.mates++;
        if (s.qbOpp >= 0 && p.teamIx === s.qbOpp) s.opps++;
      }
    } else {
      if (c.pos === "RB") {
        s.rbTeamN[c.teamIx]++;
        s.rbGameN[c.gameIx]++;
      }
      if (c.teamIx === s.qbTeam && c.stackOk) s.mates++;
      if (s.qbOpp >= 0 && c.teamIx === s.qbOpp) s.opps++;
    }
  }
  const pl = c.prevList;
  for (let i = 0; i < pl.length; i++) s.overlap[pl[i]]++;
}

/** Takes man `c` out again (the exact undo of add). */
function remove(s, c) {
  const { CR } = s;
  s.placed.pop();
  s.ownSum -= c.ownU ?? 0;
  if (c.inRule) for (let r = 0; r < CR.length; r++) s.crN[r] -= c.inRule[r];
  if (c.lrAny) for (let k = 0; k < c.inLr.length; k++) s.lrN[k] -= c.inLr[k];
  s.teamN[c.teamIx]--;
  if (--s.gameN[c.gameIx] === 0) s.games--;
  if (c.pos === "DST") s.dstOpp = -1;
  else {
    s.offN[c.teamIx]--;
    if (c.pos === "QB") {
      s.qbTeam = -1;
      s.qbOpp = -1;
      s.crSkip = null;
      s.rule = s.global;
      s.mates = 0;
      s.opps = 0;
    } else {
      if (c.pos === "RB") {
        s.rbTeamN[c.teamIx]--;
        s.rbGameN[c.gameIx]--;
      }
      if (c.teamIx === s.qbTeam && c.stackOk) s.mates--;
      if (s.qbOpp >= 0 && c.teamIx === s.qbOpp) s.opps--;
    }
  }
  const pl = c.prevList;
  for (let i = 0; i < pl.length; i++) s.overlap[pl[i]]--;
}

/** False when the slots left (kRem in group gi from `start`, then every later group) cannot reach an at-least rule's count. */
function countReachable(s, gi, kRem, start) {
  const { crLeast, CR, crN, groups, crSuf } = s;
  for (let q = 0; q < crLeast.length; q++) {
    const want = CR[crLeast[q]].n - crN[crLeast[q]];
    if (want <= 0) continue;
    let can = 0;
    for (let h = gi; h < groups.length && can < want; h++)
      can += Math.min(h === gi ? kRem : groups[h].need, crSuf[q][h][h === gi ? start : 0]);
    if (can < want) return false;
  }
  return true;
}

/** False when a rule whose IF is already sure to hold asks a least of a set that the slots left (kRem in group gi from `start`, then every later group) cannot reach. */
function lrReachable(s, gi, kRem, start) {
  const { LR, lrN, groups, lrSuf } = s;
  for (const r of LR) {
    if (r.cond && tri(r.cond, lrN, false) !== 1) continue;
    for (const e of r.effects) {
      const want = e.lo - lrN[e.k];
      if (want <= 0) continue;
      let can = 0;
      for (let h = gi; h < groups.length && can < want; h++)
        can += Math.min(h === gi ? kRem : groups[h].need, lrSuf[e.k][h][h === gi ? start : 0]);
      if (can < want) return false;
    }
  }
  return true;
}

/** Counts, for the placed quarterback, the men from each index on who would count as his teammates and opponents (and plans his "must" players). */
function setMates(s) {
  if (!s.stackBinds) return;
  const { groups, lists, rules, dstOpp, qbTeam, qbOpp } = s;
  for (let h = 0; h < groups.length; h++) {
    const list = lists[h];
    const ms = s.mateSuf[h];
    const os = s.oppSuf[h];
    ms[list.length] = 0;
    os[list.length] = 0;
    for (let j = list.length - 1; j >= 0; j--) {
      const c = list[j];
      // A placed defense bans the team it faces (D55), so those players can never count toward the stack.
      const off = c.pos !== "DST" && c.pos !== "QB" && !defenseBans(rules, dstOpp, c);
      ms[j] = ms[j + 1] + (off && c.stackOk && c.teamIx === qbTeam ? 1 : 0);
      os[j] = os[j + 1] + (off && qbOpp >= 0 && c.teamIx === qbOpp ? 1 : 0);
    }
  }
  if (s.rule.withKeys.length) s.must = mustPlan(s.rule.withKeys, s.placed, groups, s.idxOf, s.st.candByKey);
}

/** False when the slots left (kRem in group gi from `start`, then every later group) cannot hold the
 *  teammates and opponents still needed. */
function stackReachable(s, gi, kRem, start) {
  const { rule, groups } = s;
  if (rule.withKeys.length && !withReachable(s.must, s.placed, groups, gi, kRem, start, s.mustCnt, s.canAddFn))
    return false;
  const wantOwn = rule.needOwn - s.mates;
  const wantOpp = rule.needOpp - s.opps;
  if (wantOwn <= 0 && wantOpp <= 0) return true;
  let canOwn = 0;
  let canOpp = 0;
  let canBoth = 0;
  for (let h = gi; h < groups.length; h++) {
    const from = h === gi ? start : 0;
    const k = h === gi ? kRem : groups[h].need;
    const m = s.mateSuf[h][from];
    const o = s.oppSuf[h][from];
    canOwn += Math.min(k, m);
    canOpp += Math.min(k, o);
    canBoth += Math.min(k, m + o);
  }
  return canOwn >= wantOwn && canOpp >= wantOpp && canBoth >= Math.max(0, wantOwn) + Math.max(0, wantOpp);
}

/** A full lineup: kept as the incumbent when every rule holds and it beats the best on score, then salary, then ids. */
function leaf(s, summed, rem) {
  const { rule, placed, CR } = s;
  if (s.games < 2 && !s.st.oneGameOk) return;
  if (s.mates < rule.needOwn || s.mates > rule.capOwn || s.opps < rule.needOpp || s.opps > rule.capOpp) return;
  if (rule.withKeys.length && !rule.withKeys.every((k) => placed.some((p) => p.key === k))) return;
  for (const r of s.crLeast) if (s.crN[r] < CR[r].n) return;
  if (s.LR.length && brokenRule(s.LR, s.lrN, true) >= 0) return;
  // Raises and cuts: `summed` added up each man's bound (multi-prepare.js applyLineupRules), so the full lineup is scored here exactly, on the raises and cuts its own men fire.
  const score = s.st.boosting ? boostedTotal(s.LR, s.lrN, placed, plainScoreOf) : summed;
  const salary = s.st.cap - rem;
  if (
    score > s.bestScore ||
    (score === s.bestScore && (salary < s.bestSalary || (salary === s.bestSalary && keyLess(placed, s.best))))
  ) {
    s.bestScore = score;
    s.bestSalary = salary;
    s.best = placed.slice();
  }
}

/** Rule-aware bound: what is left must still bring `want` more men of the rule's set, and at least want - 1 of them after the man picked here (the weakest case, so it holds for every pick). */
function lagNode(s, gi, kRem, last, rem, maxNext) {
  for (let q = 0; q < s.cfgLag.length; q++) {
    const l = s.cfgLag[q];
    const want = s.CR[l.r].n - s.crN[l.r];
    if (want <= 0) continue;
    const b = (last ? l.suffix[gi + 1] : l.R[gi][kRem - 1])[s.st.units(rem)] - l.weight * Math.max(0, want - 1);
    if (b < maxNext) maxNext = b;
  }
  return maxNext;
}

/** The same rule-aware bound after man `c` is picked (his own membership of each rule's set counts). */
function lagChild(s, gi, kRem, last, r2, c, lim) {
  for (let q = 0; q < s.cfgLag.length; q++) {
    const l = s.cfgLag[q];
    const want = s.CR[l.r].n - s.crN[l.r];
    if (want <= 0) continue;
    const b =
      (last ? l.suffix[gi + 1] : l.R[gi][kRem - 1])[s.st.units(r2)] - l.weight * Math.max(0, want - c.inRule[l.r]);
    if (b < lim) lim = b;
  }
  return lim;
}

/** R88 ownership-aware bound: the man picked here owns 0 or more and costs 0 or more, so the table at this budget plus the price times the room left holds for every pick. */
function ownNode(s, gi, kRem, last, rem, room, maxNext) {
  for (let q = 0; q < s.cfgOwn.length; q++) {
    const l = s.cfgOwn[q];
    const b = (last ? l.suffix[gi + 1] : l.R[gi][kRem - 1])[s.st.units(rem)] + l.price * room + OWN_SLACK;
    if (b < maxNext) maxNext = b;
  }
  return maxNext;
}

/** The same ownership-aware bound after man `c` is picked (the room left is smaller by his figure). */
function ownChild(s, gi, kRem, last, r2, room, c, lim) {
  for (let q = 0; q < s.cfgOwn.length; q++) {
    const l = s.cfgOwn[q];
    const b = (last ? l.suffix[gi + 1] : l.R[gi][kRem - 1])[s.st.units(r2)] + l.price * (room - c.ownU) + OWN_SLACK;
    if (b < lim) lim = b;
  }
  return lim;
}

/** The depth-first walk of one position mix: group gi with kRem men still to pick from index `start`, rem salary and score so far. */
function dfs(s, gi, kRem, start, rem, score) {
  if (s.nodes >= s.nodeLimit) {
    s.aborted = true; // only a quarterback pre-check's limit or a test's reaches this; the lineups' searches pass Infinity
    return;
  }
  if ((s.nodes & 4095) === 0 && Date.now() >= s.deadline) {
    // the clock is read every 4,096 nodes, never a step count
    s.aborted = true;
    s.timedOut = true;
    return;
  }
  s.nodes++;
  const groups = s.groups;
  if (gi === groups.length) {
    leaf(s, score, rem);
    return;
  }
  if (s.stackBinds && s.qbTeam !== -1 && !stackReachable(s, gi, kRem, start)) return;
  if (s.crLeast.length && !countReachable(s, gi, kRem, start)) return;
  if (s.LR.length && !lrReachable(s, gi, kRem, start)) return;
  const list = s.lists[gi];
  const last = kRem === 1;
  const nextTable = last ? s.suffix[gi + 1] : s.R[gi][kRem - 1];
  const units = s.st.units;
  const least = s.least;
  const maxNext0 = lagNode(s, gi, kRem, last, rem, nextTable[units(rem)]);
  const room = s.ownCap === null ? 0 : s.ownCap - s.ownSum;
  if (least && least.R[gi][kRem][units(rem)] + room < 0) return; // R88: even the least-owned completion that fits the money is past the limit
  const maxNext = ownNode(s, gi, kRem, last, rem, room, maxNext0);
  const isQbGroup = groups[gi].pos === "QB";
  const end = list.length - (kRem - 1);
  for (let j = start; j < end; j++) {
    const c = list[j];
    const s2 = score + c.score;
    // Projection-ordered: once this player cannot reach the incumbent, nobody further down can. A bound of
    // -Infinity means nothing completes the lineup within the budget at all.
    if (maxNext === -Infinity || s2 + maxNext < s.bestScore) break;
    if (c.salary > rem) continue;
    const r2 = rem - c.salary;
    const lim = ownChild(s, gi, kRem, last, r2, room, c, lagChild(s, gi, kRem, last, r2, c, nextTable[units(r2)]));
    if (lim === -Infinity || s2 + lim < s.bestScore) continue;
    if (least && (last ? least.suffix[gi + 1] : least.R[gi][kRem - 1])[units(r2)] + room - c.ownU < 0) continue; // R88: no completion after him fits under the limit
    if (!canAdd(s, c)) continue;
    add(s, c);
    if (c.lrAny && s.LR.length && brokenRule(s.LR, s.lrN, false) >= 0) {
      remove(s, c); // a rule sure to hold is past its most with him: no finish can mend it
      continue;
    }
    if (isQbGroup) setMates(s);
    if (last) dfs(s, gi + 1, gi + 1 < groups.length ? groups[gi + 1].need : 0, 0, r2, s2);
    else dfs(s, gi, kRem - 1, j + 1, r2, s2);
    remove(s, c);
    if (s.aborted) return;
  }
}

/** True when the sorted ids of `a` come before those of `b` (the last tie-break). */
function keyLess(a, b) {
  if (!b) return true;
  const x = a.map((c) => c.id).sort(cmpId);
  const y = b.map((c) => c.id).sort(cmpId);
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    const d = cmpId(x[i], y[i]);
    if (d) return d < 0;
  }
  return x.length < y.length;
}

export {
  configTables,
  cmpCand,
  playerCapsByKey,
  makePrevIndex,
  addPrev,
  availableLists,
  searchOne,
  defenseBans,
  teamCapsOf,
};
