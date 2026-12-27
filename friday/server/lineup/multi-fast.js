// The classic GPP build's Fast option (Adam 2:25 PM 12-26: "It does go slow sometimes; a fast build option would be nice"), NBADFSRankings'
// server/lineup/fast-search.js brought over to this engine where it fits. Lineup by lineup, as the exact search. This engine's exact search makes
// most lineups in a few thousand steps, so it runs first on a small allowance (FAST_FIRST_NODES): a lineup it finishes is the exact build's own.
// Only a lineup that runs out goes on to NBA's method: a local search over the men this lineup may use (the exact search's own lists, after the
// exposure caps and the trim), started from the lineup the first run had in hand (or the batch's latest lineup, or a lineup filled within the cap),
// mended until it breaks no hard rule and climbed, swapping one man and then two for whatever scores more while every hard rule holds; every
// lineup in hand recounted against every hard rule from scratch (checkFastLineup); then a short exact run with the best of them as the lineup to
// beat (multi-search.js searchOne's `fast.seed`), whose lineup is recounted again before it is served. A recount that fails (a bug) is logged and
// the lineup is made by the exact search instead, so a fast lineup that breaks a rule is never shown; a lineup neither search finds is made by the
// exact search as the exact build makes it, so a short batch, a bend and their notes are the exact build's. Repeatable: no random choice, and no
// clock read here (the exact runs read the build's deadline as always). Cash never comes here: multi-settings.js normaliseSettings sets opts.fast
// for GPP only. NBA's random restarts were tried and dropped: on the week 16 main slate they cost time and moved no lineup.
// Internal to multi.js under R87: import through multi.js, never from this file.
import { warn } from "../lib/log.js?v=e3daa474a1";
import { CONFIGS } from "./soft.js?v=e3daa474a1";
import { POSITIONS, SLOT_COUNT } from "./multi-settings.js?v=e3daa474a1";
import { searchOne, teamCapsOf, cmpCand } from "./multi-search.js?v=e3daa474a1";
import { tri, brokenRule, lrCounts, boostedTotal } from "./if-rules.js?v=e3daa474a1";

// The exact search's first try, in search nodes: a lineup that finishes inside it is the exact build's own (the week 16 main slate's plain lineups
// took 3,500 at most).
export const FAST_FIRST_NODES = 10_000;
// The short exact run's allowance after the local search, in search nodes: small next to what a hard lineup costs the exact build (37,000 a lineup
// under a Max total own on the week 16 main slate, past 400,000 for some under several rules at once).
export const FAST_EXACT_NODES = 10_000;
// The local search's allowances per lineup: lineups recounted, and pairs of men the two-man swaps look at (each a few comparisons).
const WORK_PER_LINEUP = 6_000;
const SCAN_PER_LINEUP = 150_000;
const SAME = 1e-9;
// A position's fewest and most men in a lineup: with nine men in all, exactly the three mixes the FLEX allows (soft.js CONFIGS).
const LO = Object.fromEntries(POSITIONS.map((p) => [p, Math.min(...CONFIGS.map((c) => c[p]))]));
const HI = Object.fromEntries(POSITIONS.map((p) => [p, Math.max(...CONFIGS.map((c) => c[p]))]));
// What audit answers: how far from legal (the search's guide), whether legal at all (stops at the first rule broken), or the first rule broken in words.
const PENALTY = 0;
const LEGAL = 1;
const EXPLAIN = 2;

/** A man's own figure: his plain score when a raise or cut can reach him (his `score` is then its bound), else his score (as multi-search.js). */
const plainScoreOf = (c) => c.plainScore ?? c.score;

/** What one lineup's fast search reads: the state, the lists, the batch's counts and scratch arrays the recount reuses (reset after each use). */
function contextOf(st, avail, prev, opts, counts) {
  const T = Math.max(1, st.teamCount);
  const G = Math.max(1, st.gameCount);
  const pool = POSITIONS.flatMap((pos) => avail[pos]).sort(cmpCand);
  const cheapest = {};
  for (const pos of POSITIONS) cheapest[pos] = Math.min(Infinity, ...avail[pos].map((c) => c.salary));
  return {
    st,
    opts,
    prev,
    counts,
    pool,
    inPool: new Set(pool),
    locks: st.lockCands,
    lockKeys: new Set(st.lockCands.map((c) => c.key)),
    k: SLOT_COUNT - st.lockCands.length,
    cheapest,
    cheapestAny: Math.min(Infinity, ...pool.map((c) => c.salary)),
    ownCap: st.maxOwnU ?? null,
    teamCap: teamCapsOf(st, T),
    maxShare: SLOT_COUNT - st.minUnique,
    LR: st.lineupRules ?? [],
    CR: st.countRules ?? [],
    teamN: new Int16Array(T),
    gameN: new Int16Array(G),
    rbTeamN: new Int16Array(T),
    rbGameN: new Int16Array(G),
    overlap: new Int16Array(Math.max(1, prev.capacity, prev.size)),
  };
}

/**
 * Every hard rule on a full lineup (`men`: nine pool candidates, the locks among them), counted from scratch. `mode` PENALTY: how far the lineup is
 * from legal, 0 when legal (the local search's guide); LEGAL: 0 when legal, above 0 as soon as one rule is broken; EXPLAIN: the first rule broken, in
 * words, or null (the recount). `unique` (the local search only): the minimum-unique excess it keeps count of itself; the recount always counts it.
 */
function audit(cx, men, mode, unique = null) {
  const { st, opts, counts } = cx;
  const explain = mode === EXPLAIN;
  // Nine different men in one of the three position mixes, every lock and Min % man among them, every other man from this lineup's lists (excludes,
  // the pool's own rules such as starred quarterbacks and avoided games, and the exposure lists all decide who is on them). The search keeps these
  // by how it moves, so only the recount counts them.
  if (explain) {
    if (men.length !== SLOT_COUNT || new Set(men.map((c) => c.key)).size !== SLOT_COUNT)
      return "not nine different players";
    const at = Object.fromEntries(POSITIONS.map((p) => [p, 0]));
    for (const c of men) if (c.pos in at) at[c.pos]++;
    if (!CONFIGS.some((cfg) => POSITIONS.every((p) => cfg[p] === at[p]))) return "the positions do not fill the slots";
    for (const c of cx.locks)
      if (!men.some((m) => m.key === c.key)) return `${c.name}, held in every lineup, is missing`;
    for (const c of men) {
      if (opts.excludes.has(c.id)) return `${c.name} is excluded`;
      if (!cx.lockKeys.has(c.key) && !cx.inPool.has(c)) return `${c.name} is not on this lineup's player list`;
    }
  }
  let v = 0;
  let why = null;
  const done = () => mode === LEGAL && v > 0;
  const qb = men.find((c) => c.pos === "QB") ?? null;
  const rule = qb ? (qb.rule ?? st.global) : st.global;
  let salary = 0;
  let own = 0;
  let games = 0;
  let dst = null;
  for (const c of men) {
    salary += c.salary;
    own += c.ownU ?? 0;
    if (cx.gameN[c.gameIx]++ === 0) games++;
    cx.teamN[c.teamIx]++;
    if (c.pos === "DST") dst = c;
    if (c.pos === "RB") {
      cx.rbTeamN[c.teamIx]++;
      cx.rbGameN[c.gameIx]++;
    }
  }
  if (salary > st.cap) {
    why ??= "over the salary cap";
    v += 1 + (salary - st.cap) / 1000;
  }
  if (cx.ownCap !== null && own > cx.ownCap) {
    why ??= "over the Max total own";
    v += 1 + (own - cx.ownCap) / Math.max(1, cx.ownCap);
  }
  if (games < 2 && !st.oneGameOk) {
    why ??= "every player in one game";
    v += 1;
  }
  // Exposure caps, this batch only (D74): a position's Max % and Spread defenses (a must teammate of this lineup's quarterback is exempt from his
  // position's cap, never from his own Max %), and each man's own Max %.
  for (const c of men) {
    if (done()) break;
    if (cx.lockKeys.has(c.key)) continue;
    const had = counts.get(c.key) ?? 0;
    let posCap = opts.capCount[c.pos];
    if (c.pos === "DST" && st.spreadCap !== null) posCap = Math.min(posCap ?? Infinity, st.spreadCap);
    const mustHere = c.pos !== "DST" && st.mustKeys.has(c.key) && rule.withKeys.includes(c.key);
    if (posCap !== undefined && had >= posCap && !mustHere) {
      why ??= `${c.name} is at the ${c.pos} maximum exposure`;
      v += 1;
    }
    const ownCap = st.playerCapN.get(c.key);
    if (ownCap !== undefined && had >= ownCap) {
      why ??= `${c.name} is at his Max %`;
      v += 1;
    }
  }
  // Max per team (a team's own at-most rule replaces it for that team; his locks win over it): D76, never the quarterback's team or the team he faces,
  // unless every team is capped.
  if (cx.teamCap !== null && !done()) {
    for (const c of men) {
      const t = c.teamIx;
      const n = cx.teamN[t];
      if (n <= cx.teamCap[t]) continue;
      if (!st.capAllTeams && qb && (t === qb.teamIx || t === qb.oppIx)) continue;
      why ??= `more than ${cx.teamCap[t]} from ${c.team}`;
      v += (n - cx.teamCap[t]) / n; // each of the n men adds his share, so the team adds its excess once
    }
  }
  // The roster rules (D55): two backs of one team, two backs of one game (unless allowed), a defense facing the lineup's own men.
  const rules = st.rules;
  if (!done()) {
    for (const c of men) {
      if (c.pos === "RB") {
        if (rules.noSameTeamRbs && cx.rbTeamN[c.teamIx] > 1) {
          why ??= "two running backs of one team";
          v += 0.5;
        }
        if (rules.noSameGameRbs && cx.rbGameN[c.gameIx] > 1 && !st.allowRbGame[c.gameIx]) {
          why ??= "two running backs of one game";
          v += 0.5;
        }
      }
      if (rules.noDstVsOwnPlayers && dst && dst.oppIx >= 0 && c.pos !== "DST" && c.teamIx === dst.oppIx) {
        why ??= "a defense facing a player of the lineup";
        v += 1;
      }
    }
  }
  // The quarterback's stack (D73 and his own panel): teammates and opponents within the numbers, every "must" man in, no "no" man.
  if (qb && !done()) {
    let mates = 0;
    let opps = 0;
    let never = 0;
    for (const c of men) {
      if (c === qb) continue;
      if (rule.neverKeys.has(c.key)) never++;
      if (c.pos === "DST") continue;
      if (c.stackOk && c.teamIx === qb.teamIx) mates++;
      if (qb.oppIx >= 0 && c.teamIx === qb.oppIx) opps++;
    }
    let missing = 0;
    for (const key of rule.withKeys) if (!men.some((c) => c.key === key)) missing++;
    const off =
      Math.max(0, rule.needOwn - mates) +
      Math.max(0, mates - rule.capOwn) +
      Math.max(0, rule.needOpp - opps) +
      Math.max(0, opps - rule.capOpp) +
      missing +
      never;
    if (off > 0) {
      why ??= `${qb.name}'s stack`;
      v += off;
    }
  }
  // Team, game and ownership rules (count-rules.js): at least and at most N men of a rule's set, but for the at-mosts his quarterback's stack skips.
  for (let r = 0; r < cx.CR.length && !done(); r++) {
    if (qb?.crSkip[r]) continue;
    let n = 0;
    for (const c of men) n += c.inRule[r];
    const rr = cx.CR[r];
    const off = rr.op === "atMost" ? Math.max(0, n - rr.n) : Math.max(0, rr.n - n);
    if (off > 0) {
      why ??= `a team, game or ownership rule (${rr.op === "atMost" ? "at most" : "at least"} ${rr.n})`;
      v += off;
    }
  }
  // Group limits and if-then rules (if-rules.js), the share rules due in this lineup among them.
  if (cx.LR.length && !done()) {
    const N = lrCounts(st.lrSets.length, men);
    if (mode === PENALTY) {
      for (const r of cx.LR) {
        if (r.cond && tri(r.cond, N, true) !== 1) continue;
        for (const e of r.effects) v += Math.max(0, N[e.k] - e.hi) + Math.max(0, e.lo - N[e.k]);
      }
    } else {
      const i = brokenRule(cx.LR, N, true);
      if (i >= 0) {
        why ??= `the rule "${cx.LR[i].name}"`;
        v += 1;
      }
    }
  }
  // Minimum unique against every earlier lineup, saved and of this batch.
  if (unique !== null) v += unique;
  else if (!done()) {
    for (const c of men) for (const L of c.prevList) cx.overlap[L]++;
    for (const c of men) {
      for (const L of c.prevList) {
        if (cx.overlap[L] > cx.maxShare) {
          why ??= "too alike an earlier lineup";
          v += cx.overlap[L] - cx.maxShare;
        }
        cx.overlap[L] = 0;
      }
    }
  }
  for (const c of men) {
    cx.gameN[c.gameIx] = 0;
    cx.teamN[c.teamIx] = 0;
    cx.rbTeamN[c.teamIx] = 0;
    cx.rbGameN[c.gameIx] = 0;
  }
  return explain ? why : v;
}

/** The lineup's score as the exact search scores it (multi-search.js leaf): its men's scores, or with raises and cuts its own raised total. */
function scoreOf(cx, men) {
  if (!cx.st.boosting) {
    let t = 0;
    for (const c of men) t += c.score;
    return t;
  }
  return boostedTotal(cx.LR, lrCounts(cx.st.lrSets.length, men), men, plainScoreOf);
}

/** Whether a and b can take the places of x and y: every position's count stays inside the mixes. */
function pairFits(at, x, y, a, b) {
  for (const p of POSITIONS) {
    const n = at[p] - (x.pos === p) - (y.pos === p) + (a.pos === p) + (b.pos === p);
    if (n < LO[p] || n > HI[p]) return false;
  }
  return true;
}

/** The local search: the best legal lineup it finds, as the men it picks (the locks not among them), or null when it finds none. `given`: the men
 *  (the locks not among them) of a lineup to start from, or null. */
function localSearch(cx, given = null) {
  const { pool, locks, k, st } = cx;
  const boosting = st.boosting === true;
  const cur = [];
  const inCur = new Set();
  const at = Object.fromEntries(POSITIONS.map((p) => [p, 0]));
  let salary = 0;
  let own = 0;
  let work = 0;
  let scan = 0; // pairs of men looked at by the two-man swaps, each a few comparisons
  // The lineup on hand's overlap with each earlier lineup, and how far past minimum unique it is in all (kept as men come and go).
  const ov = new Int16Array(cx.overlap.length);
  let excess = 0;
  const count = (c, d) => {
    at[c.pos] += d;
    salary += d * c.salary;
    own += d * (c.ownU ?? 0);
    for (const L of c.prevList) {
      if (d > 0) {
        if (++ov[L] > cx.maxShare) excess++;
      } else if (ov[L]-- > cx.maxShare) excess--;
    }
  };
  for (const c of locks) count(c, 1);
  const full = () => [...locks, ...cur];
  const put = (c) => {
    cur.push(c);
    inCur.add(c);
    count(c, 1);
  };
  const take = (i) => {
    const c = cur[i];
    cur.splice(i, 1);
    inCur.delete(c);
    count(c, -1);
  };
  const swapAt = (i, a) => {
    const x = cur[i];
    inCur.delete(x);
    count(x, -1);
    cur[i] = a;
    inCur.add(a);
    count(a, 1);
  };
  const legal = () => excess === 0 && audit(cx, full(), LEGAL, 0) <= SAME;
  // The least the open places can still cost, at the positions the mix still needs: a lower bound, so a pick it allows may still be over the cap.
  const leastFor = (left) => {
    let need = 0;
    let money = 0;
    for (const p of POSITIONS) {
      const n = Math.max(0, LO[p] - at[p]);
      need += n;
      money += n * cx.cheapest[p];
    }
    return need > left ? Infinity : money + (left - need) * cx.cheapestAny;
  };
  // Swapping man x for a keeps the position counts inside the mixes (both quarterback, both defense, or both a back, receiver or tight end in range).
  const mixSwaps = (x, a) => {
    if (x.pos === a.pos) return true;
    if (x.pos === "QB" || x.pos === "DST" || a.pos === "QB" || a.pos === "DST") return false;
    return at[a.pos] < HI[a.pos] && at[x.pos] > LO[x.pos];
  };
  /** Fills the open places, best man first, each leaving room under the cap for the cheapest finish; false when no man fits. */
  const fill = () => {
    while (cur.length < k) {
      const left = k - cur.length - 1;
      let pick = null;
      for (const a of pool) {
        if (inCur.has(a) || at[a.pos] >= HI[a.pos]) continue;
        at[a.pos]++;
        const room = leastFor(left);
        at[a.pos]--;
        if (salary + a.salary + room > st.cap) continue;
        pick = a;
        break;
      }
      if (!pick) return false;
      put(pick);
    }
    return true;
  };
  /**
   * One man at a time until the lineup breaks no rule (true) or no swap brings it closer (false): for each man, the best-scoring swap that brings
   * the lineup closer to legal (the lists run best first, so the first found); of those, the one that leaves it closest, then the best score. A swap
   * that takes a lineup under the cap or the Max total own past it is not looked at (a guide, not a rule: the recount decides).
   */
  const repair = () => {
    let v = audit(cx, full(), PENALTY, excess);
    for (let round = 0; v > SAME && round < k * 4 && work < WORK_PER_LINEUP; round++) {
      let bestV = v;
      let bestScore = -Infinity;
      let where = -1;
      let inn = null;
      for (let i = 0; i < cur.length; i++) {
        const x = cur[i];
        for (const a of pool) {
          if (inCur.has(a) || !mixSwaps(x, a)) continue;
          if (salary <= st.cap && salary - x.salary + a.salary > st.cap) continue;
          if (cx.ownCap !== null && own <= cx.ownCap && own - (x.ownU ?? 0) + (a.ownU ?? 0) > cx.ownCap) continue;
          work++;
          swapAt(i, a);
          const men = full();
          const b = audit(cx, men, PENALTY, excess);
          const closer = b < v - SAME;
          if (closer && (b < bestV - SAME || (b <= bestV + SAME && scoreOf(cx, men) > bestScore))) {
            bestV = b;
            bestScore = scoreOf(cx, men);
            where = i;
            inn = a;
          }
          swapAt(i, x);
          if (closer) break;
        }
      }
      if (!inn) return false;
      swapAt(where, inn);
      v = bestV;
    }
    return v <= SAME;
  };
  /** Swaps one man, then two, for whatever scores more, until nothing does; the lineup on hand is legal and stays so. */
  const climb = () => {
    let now = scoreOf(cx, full());
    for (let moved = true; moved && work < WORK_PER_LINEUP;) {
      moved = false;
      for (let i = 0; i < cur.length && work < WORK_PER_LINEUP; i++) {
        const x = cur[i];
        for (const a of pool) {
          if (!boosting && a.score <= x.score) break; // the lists run best first: nobody further down scores more
          if (inCur.has(a) || !mixSwaps(x, a) || salary - x.salary + a.salary > st.cap) continue;
          if (cx.ownCap !== null && own - (x.ownU ?? 0) + (a.ownU ?? 0) > cx.ownCap) continue;
          work++;
          swapAt(i, a);
          if (legal()) {
            const sc = scoreOf(cx, full());
            if (sc > now) {
              now = sc;
              moved = true;
              break;
            }
          }
          swapAt(i, x);
        }
      }
      if (moved || boosting || cur.length < 2) continue;
      for (let p = 0; p < cur.length && !moved && work < WORK_PER_LINEUP; p++) {
        for (let q = p + 1; q < cur.length && !moved && work < WORK_PER_LINEUP; q++) {
          const x = cur[p];
          const y = cur[q];
          let best = x.score + y.score;
          let pa = null;
          let pb = null;
          const money = salary - x.salary - y.salary;
          const owned = own - (x.ownU ?? 0) - (y.ownU ?? 0);
          for (let i = 0; i + 1 < pool.length && scan < SCAN_PER_LINEUP; i++) {
            const a = pool[i];
            if (a.score + pool[i + 1].score <= best) break;
            if (inCur.has(a) || money + a.salary + cx.cheapestAny > st.cap) continue;
            for (let j = i + 1; j < pool.length; j++) {
              const b = pool[j];
              scan++;
              if (a.score + b.score <= best) break;
              if (inCur.has(b) || money + a.salary + b.salary > st.cap) continue;
              if (cx.ownCap !== null && owned + (a.ownU ?? 0) + (b.ownU ?? 0) > cx.ownCap) continue;
              if (!pairFits(at, x, y, a, b)) continue;
              work++;
              swapAt(p, a);
              swapAt(q, b);
              const ok = legal();
              swapAt(q, y);
              swapAt(p, x);
              if (ok) {
                best = a.score + b.score;
                pa = a;
                pb = b;
                break; // the best partner for this a: the list runs best first
              }
            }
          }
          if (pa) {
            swapAt(p, pa);
            swapAt(q, pb);
            now = scoreOf(cx, full());
            moved = true;
          }
        }
      }
    }
  };
  let best = null;
  let bestScore = -Infinity;
  const keep = () => {
    const sc = scoreOf(cx, full());
    if (sc > bestScore + SAME) {
      bestScore = sc;
      best = [...cur];
    }
  };
  const load = (men) => {
    while (cur.length) take(cur.length - 1);
    for (const c of men) put(c);
  };
  // The start: the lineup the caller hands in; else the batch's latest lineup, which sits near the best lineup left (the men still on this lineup's
  // lists); else, or when it cannot be mended, a lineup filled fresh.
  const latest = cx.prev.size - 1;
  const hint = latest >= 0 ? pool.filter((c) => c.prevList.length && c.prevList[c.prevList.length - 1] === latest) : [];
  for (const from of [given, hint, null]) {
    if (best || (from !== null && !from?.length)) continue;
    load([]);
    for (const c of from ?? []) if (at[c.pos] < HI[c.pos] && cur.length < k) put(c);
    if (fill() && repair()) {
      climb();
      keep();
    }
  }
  return best;
}

/**
 * One lineup's fast search, in searchOne's shape ({ best, nodes, aborted, timedOut }): `counts` the batch's lineups per man so far (D74), for the
 * exposure recount. Called by multi-batch.js searchLineup in place of searchOne when the build is Fast.
 */
export function searchFast(st, avail, prev, opts, nodeLimit, counts) {
  // First the exact search itself on a small allowance: most lineups finish inside it, and a finished run is exactly the exact build's answer
  // (its lineup proven best, or none legal), so only a lineup that runs out goes on to the local search.
  // The bound tables, made once for both runs. Under a Max total own (seven tables a position mix, the costliest part of an easy lineup) the pool's
  // own, made once for the build, which bound every lineup's lists too (multi-search.js orderedConfigs); a varied build's scores move lineup by
  // lineup, so its tables are always made for the lineup.
  const memo = { prebuilt: !opts.variance && st.maxOwnU !== null && st.maxOwnU !== undefined };
  const first = searchOne(st, avail, prev, opts, Math.min(nodeLimit, opts.fastFirstNodes ?? FAST_FIRST_NODES), memo);
  if (!first.aborted || first.timedOut) return first;
  const cx = contextOf(st, avail, prev, opts, counts);
  // The local search starts from the lineup the first run had in hand (legal: the exact search keeps only a legal lineup), else from the latest lineup.
  const start = first.best ? first.best.filter((c) => !cx.lockKeys.has(c.key)) : null;
  const picks = cx.k > 0 && cx.pool.length ? localSearch(cx, start) : null;
  // Every lineup in hand is recounted; the better of the two goes to the short exact run as the lineup to beat.
  let seed = null;
  for (const men of [first.best, picks && [...cx.locks, ...picks]]) {
    if (!men) continue;
    const broke = audit(cx, men, EXPLAIN);
    if (broke !== null) return exactInstead(st, avail, prev, opts, nodeLimit, broke);
    const score = scoreOf(cx, men);
    if (!seed || score > seed.score) seed = { men, score, salary: men.reduce((t, c) => t + c.salary, 0) };
  }
  if (!seed) return searchOne(st, avail, prev, opts, nodeLimit); // none found: the exact search makes this lineup, as the exact build does
  const r = searchOne(st, avail, prev, opts, Math.min(nodeLimit, FAST_EXACT_NODES), { seed, configs: memo.configs });
  if (r.timedOut) return r;
  if (!r.best) return exactInstead(st, avail, prev, opts, nodeLimit, "the exact search refused its locks");
  const again = audit(cx, r.best, EXPLAIN);
  if (again !== null) return exactInstead(st, avail, prev, opts, nodeLimit, again);
  return { best: r.best, nodes: first.nodes + r.nodes, aborted: false, timedOut: false };
}

/** A fast lineup failed its recount: a bug, logged, and the exact search makes the lineup instead, so it is never shown. */
function exactInstead(st, avail, prev, opts, nodeLimit, why) {
  warn("lineup: a fast lineup failed its recount; the exact search made it instead", { why });
  return searchOne(st, avail, prev, opts, nodeLimit);
}

/**
 * The recount on its own (the tests call it): the first hard rule `men` (nine pool candidates, the locks among them) break, in words, or null. `counts`:
 * the batch's lineups per man so far.
 */
export function checkFastLineup(st, avail, prev, opts, counts, men) {
  return audit(contextOf(st, avail, prev, opts, counts), men, EXPLAIN);
}
