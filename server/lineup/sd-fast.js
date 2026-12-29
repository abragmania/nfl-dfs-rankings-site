// The Showdown GPP build's Fast option (Adam 2:25 PM 12-26: "It does go slow sometimes; a fast build option would be nice"), as the classic one
// (multi-fast.js): NBADFSRankings' method where it fits. showdown.js exactSearch runs first on a small step allowance (SD_FIRST_STEPS): a lineup it
// finishes is the exact build's own. A lineup that runs out goes on to the local search, from the lineup the first run had in hand (legal: the
// exact search keeps only a legal lineup), climbing by swapping a FLEX man, two FLEX men, the Captain, or the Captain and a FLEX man's seats, for
// whatever scores more while every hard rule holds; each lineup in hand is recounted against every hard rule from scratch (checkFastSix); then a
// short exact run looks for a lineup scoring more than the best of them (exactSearch's floor), and the lineup served is recounted again. A recount
// that fails (a bug) is logged and the exact search makes the lineup instead, so a fast lineup that breaks a rule is never shown; a lineup neither
// search finds is the exact search's, as the exact build makes it. showdown-multi.js then re-proves every lineup as it always has
// (checkShowdownLineup, stacksKept, the rules' own recount). Repeatable: no random choice and no clock read here. Cash never comes here.
import { warn } from "../lib/log.js?v=6bc5f756d4";
import { exactSearch, keepsTeamLimits, SHOWDOWN_MAX_FROM_TEAM } from "./showdown.js?v=6bc5f756d4";

// The exact search's first try, in steps: a lineup that finishes inside it is the exact build's own.
export const SD_FIRST_STEPS = 20_000;
// The short exact run's allowance after the local search, in steps.
export const SD_EXACT_STEPS = 20_000;
const WORK_PER_LINEUP = 4_000; // lineups recounted by the local search, per lineup
const SAME = 1e-9;

const poolSets = new WeakMap(); // each search pool's members as a set, made once per pool for the recount

const byScore = (a, b) => b.score - a.score || a.salary - b.salary || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** A lineup's total as exactSearch scores it: its men's scores, or with raises and cuts its own total (leafScore). */
const totalOf = (o, six) => (o.leafScore ? o.leafScore(six) : six.reduce((t, c) => t + c.score, 0));

/**
 * Every hard rule a showdown search keeps, recounted on six men (`six`: the Captain first, then five FLEX) from scratch: the first rule broken, in
 * words, or null. `pool`: the search's pool; `o`: exactSearch's options (locks, cap, team limits, Max total own, minimum unique against the earlier
 * lineups, the includes, the lineup rules and stacks with the GPP mode's shape and copies dials (ruleGate), and the floor).
 */
export function checkFastSix(pool, o, six) {
  if (!Array.isArray(six) || six.length !== 6) return "not six players";
  if (six[0].pos !== "CPT" || six.slice(1).some((c) => c.pos === "CPT")) return "not one Captain and five FLEX";
  if (new Set(six.map((c) => c.personId)).size !== 6) return "a man in two seats";
  if (!poolSets.has(pool)) poolSets.set(pool, new Set(pool));
  const inPool = poolSets.get(pool);
  for (const c of six) if (!inPool.has(c)) return `${c.name} is not on this lineup's player list`;
  const ids = new Set(six.map((c) => c.id));
  for (const id of o.lockIds ?? []) if (!ids.has(id)) return "a locked man is missing";
  const people = new Set(six.map((c) => c.personId));
  for (const p of o.includePeople ?? []) if (!people.has(p)) return "an included man is missing";
  if (six.reduce((t, c) => t + c.salary, 0) > o.cap) return "over the salary cap";
  if (!keepsTeamLimits(six, o.teamLimits, o.maxFromTeam ?? SHOWDOWN_MAX_FROM_TEAM)) return "a team limit";
  if (o.ownLimit && six.reduce((t, c) => t + o.ownLimit.unitsOf(c), 0) > o.ownLimit.cap)
    return "over the Max total own";
  if (o.overlap) {
    const keys = six.map((c) => o.overlap.keyOf(c));
    for (const prior of o.overlap.priors) {
      let shared = 0;
      for (const k of keys) if (prior.has(k)) shared++;
      if (shared > o.overlap.max) return "too alike an earlier lineup";
    }
  }
  if (o.ruleGate) {
    const gate = o.ruleGate(six[0], six.slice(1), []);
    if (!gate.leaf()) return "a lineup rule, the stack rule or a GPP mode dial";
  }
  if (Number.isFinite(o.floor) && !(totalOf(o, six) > o.floor)) return "under the score floor"; // exactSearch keeps a lineup strictly above it
  return null;
}

/** The local search from a legal lineup: the best legal lineup it climbs to (the Captain first). */
function climbFrom(pool, o, start) {
  const captains = pool.filter((c) => c.pos === "CPT").sort(byScore);
  const flex = pool.filter((c) => c.pos !== "CPT").sort(byScore);
  const flexOf = new Map(flex.map((c) => [c.personId, c]));
  const captOf = new Map(captains.map((c) => [c.personId, c]));
  const locked = new Set(o.lockIds ?? []);
  let six = start.slice();
  let now = totalOf(o, six);
  let work = 0;
  const salaryOf = (men) => men.reduce((t, c) => t + c.salary, 0);
  const tryLineup = (next) => {
    work++;
    if (salaryOf(next) > o.cap || checkFastSix(pool, o, next) !== null) return false;
    const sc = totalOf(o, next);
    if (sc <= now + SAME) return false;
    six = next;
    now = sc;
    return true;
  };
  for (let moved = true; moved && work < WORK_PER_LINEUP;) {
    moved = false;
    const used = new Set(six.map((c) => c.personId));
    // One FLEX man for a better one.
    for (let i = 1; i < 6 && !moved && work < WORK_PER_LINEUP; i++) {
      const x = six[i];
      if (locked.has(x.id)) continue;
      for (const a of flex) {
        if (!o.leafScore && a.score <= x.score) break; // best first: nobody further down scores more
        if (used.has(a.personId)) continue;
        const next = six.slice();
        next[i] = a;
        if (tryLineup(next)) {
          moved = true;
          break;
        }
      }
    }
    // The Captain for a better one, or the Captain and a FLEX man trading seats.
    if (!moved && !locked.has(six[0].id)) {
      for (const c of captains) {
        if (!o.leafScore && c.score <= six[0].score) break;
        if (used.has(c.personId) || work >= WORK_PER_LINEUP) continue;
        if (tryLineup([c, ...six.slice(1)])) {
          moved = true;
          break;
        }
      }
      for (let i = 1; i < 6 && !moved && work < WORK_PER_LINEUP; i++) {
        if (locked.has(six[i].id)) continue;
        const up = captOf.get(six[i].personId);
        const down = flexOf.get(six[0].personId);
        if (!up || !down) continue;
        const next = six.slice();
        next[0] = up;
        next[i] = down;
        moved = tryLineup(next);
      }
    }
    // Two FLEX men for a better pair.
    for (let p = 1; p < 6 && !moved && work < WORK_PER_LINEUP; p++) {
      for (let q = p + 1; q < 6 && !moved && work < WORK_PER_LINEUP; q++) {
        if (locked.has(six[p].id) || locked.has(six[q].id)) continue;
        const target = six[p].score + six[q].score;
        const money = o.cap - salaryOf(six) + six[p].salary + six[q].salary;
        for (let i = 0; i + 1 < flex.length && !moved && work < WORK_PER_LINEUP; i++) {
          const a = flex[i];
          if (!o.leafScore && a.score + flex[i + 1].score <= target) break;
          if (used.has(a.personId) || a.salary > money) continue;
          for (let j = i + 1; j < flex.length; j++) {
            const b = flex[j];
            if (!o.leafScore && a.score + b.score <= target) break;
            if (used.has(b.personId) || a.personId === b.personId || a.salary + b.salary > money) continue;
            const next = six.slice();
            next[p] = a;
            next[q] = b;
            if (tryLineup(next)) {
              moved = true;
              break;
            }
            if (work >= WORK_PER_LINEUP) break;
          }
        }
      }
    }
  }
  return six;
}

/**
 * exactSearch's answer the Fast way: the same pool and options (`o`, with `o.stats` filled as exactSearch fills it: steps, and timedOut past the
 * deadline). Returns the six men (the Captain first) or null, as exactSearch does. `firstSteps`: the first try's allowance (a test's lower one
 * reaches the local search on a small board).
 */
export function fastShowdownSearch(pool, o, firstSteps = SD_FIRST_STEPS) {
  const stats = o.stats ?? {};
  const s1 = {};
  const first = exactSearch(pool, { ...o, stats: s1, stepLimit: firstSteps });
  stats.steps = s1.steps;
  stats.timedOut = s1.timedOut;
  if (s1.timedOut || !s1.stepped) return first; // finished inside the allowance: the exact build's own answer (or past the deadline: none)
  if (!first) {
    // Nothing legal in hand after the first try: the exact search goes on as the exact build runs it.
    const s0 = {};
    const best = exactSearch(pool, { ...o, stats: s0 });
    stats.steps += s0.steps;
    stats.timedOut = s0.timedOut;
    return best;
  }
  const broke = checkFastSix(pool, o, first);
  if (broke !== null) return exactInstead(pool, o, stats, broke);
  const climbed = climbFrom(pool, o, first);
  const again = checkFastSix(pool, o, climbed);
  if (again !== null) return exactInstead(pool, o, stats, again);
  const seedScore = totalOf(o, climbed);
  const s2 = {};
  const floor = Number.isFinite(o.floor) ? Math.max(o.floor, seedScore + SAME) : seedScore + SAME;
  const better = exactSearch(pool, { ...o, floor, stats: s2, stepLimit: SD_EXACT_STEPS });
  stats.steps += s2.steps;
  stats.timedOut = s2.timedOut;
  if (s2.timedOut) return null;
  const pick = better ?? climbed;
  const last = checkFastSix(pool, o, pick);
  if (last !== null) return exactInstead(pool, o, stats, last);
  return pick;
}

/** A fast lineup failed its recount: a bug, logged, and the exact search makes the lineup instead, so it is never shown. */
function exactInstead(pool, o, stats, why) {
  warn("showdown lineup: a fast lineup failed its recount; the exact search made it instead", { why });
  const s = {};
  const best = exactSearch(pool, { ...o, stats: s });
  stats.steps = (stats.steps ?? 0) + s.steps;
  stats.timedOut = s.timedOut;
  return best;
}
