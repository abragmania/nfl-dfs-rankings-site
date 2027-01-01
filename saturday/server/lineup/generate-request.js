// The Optimizer's request checks and response shaping (PROJECT.md Part 4 "Optimizer"; DECISIONS.md D55, D69, D73), shared
// by POST /api/lineup/generate (server/server.js handleLineupGenerate) and the public site's copy of that route
// (site-src/site-generate.js, run in the visitor's browser). One copy, so the two answer message for message alike;
// tests/site-optimizer.test.mjs runs the same cases through both as a wiring check.
//
// Pure and browser-safe: no node modules, no network, no storage, no logging. tools/publish.mjs copies it, unchanged,
// to out/server/lineup/ beside the engine and privacy-scans it.
import {
  RULE_KEYS,
  LEGACY_RULE_KEYS,
  STACK_OWN_MAX,
  STACK_OPP_MAX,
  pctToLineups,
  minLineups,
  dkKeyOf,
  minOutReason,
  pairBreak,
  lockedQbBlocksRow,
  qbEntryByKey,
} from "./multi.js?v=0f242e9e07";
import { retiredObjectiveNote } from "./optimize.js?v=0f242e9e07";
import { OBJECTIVES } from "./objectives.js?v=0f242e9e07";
import { validateIdArray } from "./id-checks.js?v=0f242e9e07";
import { CEILING_REMOVED_SENTENCE } from "./objective.js?v=0f242e9e07";
import { validateQbStacks, heldStackLocks } from "./qb-stacks.js?v=0f242e9e07";
import { slotsFull, lockedSlotWords, minSlotProblem } from "./soft.js?v=0f242e9e07";
import { medianOf, CASH_NOTES, COUNT_RULES_CASH_SENTENCE, LINEUP_RULES_CASH_SENTENCE } from "./cash.js?v=0f242e9e07";
import { validateLineupRules } from "./if-rules.js?v=0f242e9e07"; // group limits and if-then rules (Adam 2:13 PM 12-24)
import { fastSettingError } from "./build-control.js?v=0f242e9e07"; // the Fast build's one check, classic and Showdown
import { lineupModeOf } from "../lineups/validate.js?v=0f242e9e07";
import {
  varianceRequestError,
  resolveVariance,
  VARIANCE_CASH_SENTENCE,
  CLASSIC_VARIANCE_POSITIONS,
} from "./sd-variance.js?v=0f242e9e07";
import { validateCountRules, poolShortfalls } from "./count-rules.js?v=0f242e9e07";
import { applyNo } from "./no-list.js?v=0f242e9e07";
import { maxTotalOwnError, MAX_OWN_CASH_SENTENCE } from "./max-own.js?v=0f242e9e07"; // R88 Max total own

// An older saved request may still carry the D55 rule keys D73 replaced; they are accepted (and must be booleans).
const GENERATE_RULE_KEYS = [...RULE_KEYS, ...LEGACY_RULE_KEYS];
const GENERATE_BODY_KEYS = new Set(["slate", "settings"]);
export const GENERATE_SETTING_KEYS = new Set([
  "count",
  "minUnique",
  "locks",
  "includes", // Every lineup (crawl F19): in every built lineup at any slot he fits, never seated in the hand lineup
  "excludes",
  "catchers",
  "maxExposure",
  "rules",
  "maxPerTeam",
  "allowRbGames",
  "avoidGames",
  "objective",
  "stackOwn",
  "stackOwnOrMore",
  "stackOpp",
  "stackOppOrMore",
  "playerMaxExposure",
  "playerMinExposure",
  "qbStacks",
  "spreadDst",
  "mode",
  "variancePos",
  "variance", // GPP variance per position, or the older one percent at every position (sd-variance.js)
  "countRules", // GPP team, game and ownership rules (count-rules.js, items 8 and 9, Adam 2026-11-16)
  "lineupRules", // GPP group limits and if-then rules (if-rules.js, Adam 2:13 PM 12-24)
  "no", // the open mode's NO men (no-list.js applyNo, Monday 11-23 item 4), GPP and Cash
  "maxTotalOwn", // R88 Max total own (max-own.js), GPP only
  "fast", // the Fast build (Adam 2:25 PM 12-26; multi-fast.js), GPP only: true asks for it, absent or false is the exact build
]);
// Cash mode job 2b, 2026-10-17: what a cash request may not send, each with the engine's own sentence (cash.js CASH_NOTES).
const CASH_REFUSED = [
  { keys: ["objective"], error: CASH_NOTES.basis },
  { keys: ["stackOwn", "stackOwnOrMore", "stackOpp", "stackOppOrMore", "qbStacks"], error: CASH_NOTES.stacks },
  { keys: ["rules"], error: CASH_NOTES.rules },
  { keys: ["maxExposure", "playerMaxExposure", "playerMinExposure", "spreadDst"], error: CASH_NOTES.exposure },
  { keys: ["minUnique"], error: CASH_NOTES.unique }, // Cash: no minimum unique, Adam 2026-10-17
  { keys: ["countRules"], error: COUNT_RULES_CASH_SENTENCE }, // team, game and ownership rules are GPP only
  { keys: ["lineupRules"], error: LINEUP_RULES_CASH_SENTENCE }, // group limits and if-then rules are GPP only
  { keys: ["maxTotalOwn"], error: MAX_OWN_CASH_SENTENCE }, // R88: GPP only
];
// D73: the QB stack's two numbers, in Adam's words for the refusal sentence.
const GENERATE_STACK_NUMBERS = [
  { key: "stackOwn", max: STACK_OWN_MAX, words: "teammates to stack with the quarterback" },
  { key: "stackOpp", max: STACK_OPP_MAX, words: "opponents to stack with the quarterback" },
];
const GENERATE_POSITIONS = ["QB", "RB", "WR", "TE", "DST"];
export const GENERATE_MAX_COUNT = 500; // upgrade C item O5 (Adam 2:48 PM 12-24): up to 500 lineups a build (multi-settings.js MAX_LINEUPS, public/js/lineup.js OPT_MAX_COUNT)
const GENERATE_MAX_UNIQUE = 8;
const GENERATE_SLOTS = 9; // a classic lineup's men, for the Max total own top (R88)

export const isPlainObject = (v) => typeof v === "object" && v !== null && !Array.isArray(v);

// The one id-array check lives in id-checks.js (shared with the Showdown checks); re-exported for the Showdown request.
export { validateIdArray };

// One maximum-exposure value: {pct: 0-100} (of the new lineups, rounded up, D74) or {count}; a bare number is refused
// (1 could mean 100% or one lineup). Null or omitted means no cap. Returns an error string or null.
export function exposureValueError(pos, value) {
  if (value === null || value === undefined) return null;
  if (isPlainObject(value)) {
    const keys = Object.keys(value);
    if (keys.length !== 1 || (keys[0] !== "pct" && keys[0] !== "count"))
      return `maxExposure.${pos} must be {pct} or {count}`;
    const n = value[keys[0]];
    if (keys[0] === "pct" && (typeof n !== "number" || !Number.isFinite(n) || n < 0 || n > 100))
      return `maxExposure.${pos}.pct must be a number from 0 to 100`;
    if (keys[0] === "count" && (!Number.isInteger(n) || n < 0))
      return `maxExposure.${pos}.count must be a whole number of 0 or more`;
    return null;
  }
  return `maxExposure.${pos} must be {pct: 0-100} or {count: whole number}`;
}

/** One per-player percent setting (`name`): {pcts} keyed by trimmed id, {} for none given, or {error}. */
function playerPctsChecked(value, name, ctx) {
  if (value === undefined || value === null) return {};
  if (!isPlainObject(value)) return { error: `${name} must be an object keyed by player id` };
  const pcts = {};
  for (const [rawId, entry] of Object.entries(value)) {
    const id = String(rawId).trim();
    if (!ctx.boardIds.has(id)) return { error: `${name} names a player who is not on the board: ${rawId}` };
    if (entry === null || entry === undefined) continue;
    const keys = isPlainObject(entry) ? Object.keys(entry) : [];
    if (keys.length !== 1 || keys[0] !== "pct") return { error: `${name} for ${ctx.nameOf(id)} must be {pct: 0-100}` };
    const n = entry.pct;
    if (typeof n !== "number" || !Number.isFinite(n) || n < 0 || n > 100)
      return { error: `${name} for ${ctx.nameOf(id)} must be a percent from 0 to 100` };
    pcts[id] = { pct: n };
  }
  return { pcts };
}

/** A Min % that can never be met (PROJECT.md Part 4 Optimizer (Min % and soft rules, Adam 2026-10-17)), or null. */
function minPctError(out, ctx) {
  const count = out.count ?? 1;
  const keyOf = (id) => dkKeyOf(ctx.rowOf?.(id) ?? {}, id);
  const lockKeys = new Set(out.locks.map(keyOf)); // a locked man is in every lineup whatever his Min % and Max % say (Adam 12-27): the engine ignores both
  const mins = Object.entries(out.playerMinExposure ?? {}).filter(
    ([id, { pct }]) => minLineups(pct, count) > 0 && !lockKeys.has(keyOf(id)), // under one lineup: a note, never a refusal
  );
  for (const [id, { pct }] of mins) {
    const max = out.playerMaxExposure?.[id]?.pct;
    if (max !== undefined && minLineups(pct, count) > pctToLineups(max, count))
      return `${ctx.nameOf(id)}'s Min % (${pct}) is above his Max % (${max})`;
    if (out.excludes.includes(id)) return `${ctx.nameOf(id)} is excluded and has a Min %`;
  }
  const outside = ctx.slateName ? mins.filter(([id]) => !ctx.slateIds.has(id)).map(([id]) => ctx.nameOf(id)) : [];
  if (outside.length) {
    const one = outside.length === 1;
    return `${outside.join(", ")} ${one ? "has" : "have"} a Min % but ${one ? "is" : "are"} not in the ${ctx.slateName}'s games. Clear ${one ? "his" : "their"} Min % or build on the main slate.`;
  }
  if (!ctx.rowOf) return null;
  const posOf = (id) => String(ctx.rowOf(id)?.pos ?? "").toUpperCase();
  const locksAt = { QB: 0, RB: 0, WR: 0, TE: 0, DST: 0 };
  const held = heldIds(out); // a man in every lineup takes a slot in each, as a lock does
  for (const id of held) if (posOf(id) in locksAt) locksAt[posOf(id)]++;
  const lockedKeys = new Set(held.map(keyOf));
  // Rows the pool drops, or the locks keep out (a pair rule, the locked QB's stack, the per-team limit), take no slot:
  // the engine builds without them and says so. Twin rows of one man are counted once.
  const rules = Object.fromEntries(RULE_KEYS.map((k) => [k, out.rules?.[k] ?? true]));
  const pool = {
    excludes: new Set(out.excludes),
    avoidGames: new Set(out.avoidGames ?? []),
    rules,
    objective: out.objective,
    maxTotalOwn: out.maxTotalOwn ?? null,
  };
  const never = (id) =>
    new Set(
      Object.entries(qbEntryByKey(Object.entries(out.qbStacks ?? {}), keyOf, id)?.players ?? {})
        .filter(([, c]) => c === "no")
        .map(([pid]) => keyOf(pid)),
    );
  const side = (id) => {
    const r = ctx.rowOf(id);
    return {
      pos: posOf(id),
      team: String(r.team ?? "").toUpperCase(),
      opp: String(r.opp ?? "").toUpperCase(),
      game: String(r.gameId ?? "").toUpperCase(),
      key: dkKeyOf(r, id),
      name: ctx.nameOf(id),
      never: never(id),
    };
  };
  const allowRb = new Set(out.allowRbGames ?? []);
  const lockClash = (id) => held.some((l) => ctx.rowOf(l) && pairBreak(side(id), side(l), rules, allowRb));
  const byKey = new Map();
  for (const [id, { pct }] of mins) {
    const row = ctx.rowOf(id);
    const pos = posOf(id);
    const key = dkKeyOf(row ?? {}, id);
    if (!row || lockedKeys.has(key) || !(pos in locksAt) || minOutReason(row, id, pool)) continue;
    if (slotsFull(locksAt, pos)) return `${ctx.nameOf(id)} has a Min % but ${lockedSlotWords(pos)}`;
    if (lockClash(id) || lockedQbBlocksRow(out, ctx.rowOf, id)) continue;
    const n = minLineups(pct, count);
    const cap = out.maxExposure?.[pos];
    const capN = !cap ? null : cap.pct !== undefined ? pctToLineups(cap.pct, count) : cap.count;
    if (capN !== null && n > capN)
      return `${ctx.nameOf(id)}'s Min % (${pct}) is above the ${pos} maximum exposure (${cap.pct !== undefined ? cap.pct : `${cap.count} lineups`})`;
    byKey.set(key, { pos, n: Math.max(n, byKey.get(key)?.n ?? 0) });
  }
  const needs = {};
  for (const { pos, n } of byKey.values()) (needs[pos] ??= []).push(n);
  return minSlotProblem(needs, locksAt, count);
}

/**
 * Validates the Optimizer's settings against the board. `ctx`: boardIds (every id on the board), slateIds (the
 * ids the chosen slate offers), gameIds (the chosen slate's games), slateName (null for the main slate).
 * Returns {error} with a plain sentence, or {settings} ready for generateLineups (ids as strings).
 */
export function validateGenerateSettings(raw, ctx) {
  if (raw === undefined || raw === null) raw = {};
  if (!isPlainObject(raw)) return { error: "settings must be an object" };
  const start = modeChecked(raw);
  if (start.error) return { error: start.error };
  const out = start.out;
  // `state`: the answer's notes (G62), and what the QB stack check needs from the NO step (excludes before NO, the NO men left out).
  const state = { notes: [], excludesBeforeNo: null, noApplied: [] };
  for (const step of SETTING_STEPS) {
    const error = step(raw, out, ctx, state);
    if (error) return { error };
  }
  const minError = minPctError(out, ctx);
  if (minError) return { error: minError };
  return state.notes.length ? { settings: out, notes: state.notes } : { settings: out };
}

// The checks after the mode, in the order a request's first error is reported. Each is (raw, out, ctx, state) and returns an error
// sentence or null, writing what it accepts into `out` (global rule: functions over 80 lines are split; R87).
const SETTING_STEPS = [
  countsChecked,
  idListsChecked,
  exposuresChecked,
  noListChecked,
  switchesChecked,
  stackNumbersChecked,
  spreadDstChecked,
  qbStacksStep,
  gamesChecked,
  countRulesStep,
  lineupRulesStep,
];

/** Unknown keys, the mode, variance and what Cash refuses: { out } (mode and variance set) or { error }. */
function modeChecked(raw) {
  for (const key of Object.keys(raw)) {
    if (!GENERATE_SETTING_KEYS.has(key)) return { error: `Unknown setting ${JSON.stringify(key)}.` };
  }
  const mode = raw.mode === undefined || raw.mode === null ? "gpp" : raw.mode;
  if (mode !== "gpp" && mode !== "cash") return { error: "mode must be cash or gpp" };
  const varianceBad = varianceRequestError(raw, CLASSIC_VARIANCE_POSITIONS);
  if (varianceBad) return { error: varianceBad };
  const variance = resolveVariance(raw, CLASSIC_VARIANCE_POSITIONS); // {pos: pct} above 0, or null: off
  if (mode === "cash") {
    const refused = CASH_REFUSED.find(({ keys }) => keys.some((k) => raw[k] !== undefined && raw[k] !== null));
    if (refused) return { error: refused.error };
    if (variance) return { error: VARIANCE_CASH_SENTENCE }; // blank or 0 everywhere is off, so it passes, as on Showdown
  }
  const fastBad = fastSettingError(raw, mode);
  if (fastBad) return { error: fastBad };
  const out = { mode };
  // Set only when on, so a request without it (or with every percent blank or 0) is unchanged; the older single percent passes as sent.
  if (variance)
    Object.assign(out, raw.variancePos !== undefined ? { variancePos: variance } : { variance: raw.variance });
  if (raw.fast === true) out.fast = true; // the Fast build, set only when on, so a request without it is unchanged
  return { out };
}

function countsChecked(raw, out) {
  if (raw.count !== undefined && raw.count !== null) {
    if (!Number.isInteger(raw.count) || raw.count < 1 || raw.count > GENERATE_MAX_COUNT) {
      return `count must be a whole number from 1 to ${GENERATE_MAX_COUNT}`;
    }
    out.count = raw.count;
  }
  if (raw.minUnique !== undefined && raw.minUnique !== null) {
    if (!Number.isInteger(raw.minUnique) || raw.minUnique < 1 || raw.minUnique > GENERATE_MAX_UNIQUE) {
      return `minUnique must be a whole number from 1 to ${GENERATE_MAX_UNIQUE}`;
    }
    out.minUnique = raw.minUnique;
  }
  // R88 Max total own: a percent from 0 to 900 (nine men at 100%), decimals allowed; null or absent is none.
  const ownBad = maxTotalOwnError(raw.maxTotalOwn, GENERATE_SLOTS);
  if (ownBad) return ownBad;
  if (raw.maxTotalOwn !== undefined && raw.maxTotalOwn !== null) out.maxTotalOwn = raw.maxTotalOwn;
  return null;
}

function idListsChecked(raw, out, ctx) {
  // "catchers" is accepted from an older saved request and ignored: every back counts toward the stack (D55 as amended 2026-10-17).
  for (const name of ["locks", "excludes"]) {
    const result = validateIdArray(raw[name], name);
    if (result.error) return result.error;
    const ids = [...new Set(result.ids.map(String))];
    const unknown = ids.filter((id) => !ctx.boardIds.has(id));
    if (unknown.length) return `${name} names a player who is not on the board: ${unknown.join(", ")}`;
    out[name] = ids;
  }
  if (ctx.slateName) {
    const outside = out.locks.filter((id) => !ctx.slateIds.has(id));
    if (outside.length) {
      const names = outside.map((id) => ctx.nameOf(id)).join(", ");
      return `${names} ${outside.length === 1 ? "is" : "are"} locked but not in the ${ctx.slateName}'s games. Unlock ${outside.length === 1 ? "him" : "them"} or build on the main slate.`;
    }
  }
  return includesChecked(raw, out, ctx);
}

/** Every lineup (crawl F19): `includes`, men every built lineup holds at whatever slot he fits. Each must be on the board and the slate, and
 *  never excluded; one also locked is in every lineup already, so he is held once, as a lock. Sets out.includes only when one is left. */
function includesChecked(raw, out, ctx) {
  const result = validateIdArray(raw.includes, "includes");
  if (result.error) return result.error;
  const ids = [...new Set(result.ids.map(String))];
  const unknown = ids.filter((id) => !ctx.boardIds.has(id));
  if (unknown.length) return `includes names a player who is not on the board: ${unknown.join(", ")}`;
  const names = (list) => list.map((id) => ctx.nameOf(id)).join(", ");
  const both = ids.filter((id) => out.excludes.includes(id));
  if (both.length)
    return `${names(both)} ${both.length === 1 ? "is" : "are"} both in every lineup and excluded. Take ${both.length === 1 ? "him" : "them"} off one of the two.`;
  const outside = ctx.slateName ? ids.filter((id) => !ctx.slateIds.has(id)) : [];
  if (outside.length)
    return `${names(outside)} ${outside.length === 1 ? "is" : "are"} set for every lineup but not in the ${ctx.slateName}'s games. Take ${outside.length === 1 ? "him" : "them"} off Every lineup or build on the main slate.`;
  const kept = ids.filter((id) => !out.locks.includes(id));
  if (kept.length) out.includes = kept;
  return null;
}

/** The men every lineup holds: his locks, then his Every lineup men. */
const heldIds = (out) => [...out.locks, ...(out.includes ?? [])];

function exposuresChecked(raw, out, ctx) {
  if (raw.maxExposure !== undefined && raw.maxExposure !== null) {
    if (!isPlainObject(raw.maxExposure)) return "maxExposure must be an object keyed by position";
    for (const [pos, value] of Object.entries(raw.maxExposure)) {
      if (!GENERATE_POSITIONS.includes(pos))
        return `Unknown setting ${JSON.stringify(`maxExposure.${pos}`)}; positions are ${GENERATE_POSITIONS.join(", ")}.`;
      const err = exposureValueError(pos, value);
      if (err) return err;
    }
    out.maxExposure = raw.maxExposure;
  }
  // Per-player Max % (Adam 2026-10-11) and Min %: {"<playerId>": {pct: 0-100}}; null means none and is dropped.
  for (const name of ["playerMaxExposure", "playerMinExposure"]) {
    const checked = playerPctsChecked(raw[name], name, ctx);
    if (checked.error) return checked.error;
    if (checked.pcts) out[name] = checked.pcts;
  }
  return null;
}

function noListChecked(raw, out, ctx, state) {
  // Monday 11-23 item 4 (NBA's NO, no-list.js applyNo): his NO men join this build's excludes unless locked or held by a Min %; a QB
  // stack's "Lock" teammate is held only while his quarterback is usable, and named in a note since the classic engine cannot keep him
  // to that quarterback's lineups (review round 2 finding 1 of 11-23, G62); an id the board lacks is dropped and named in a note (G62).
  state.excludesBeforeNo = out.excludes;
  if (raw.no !== undefined && raw.no !== null) {
    const noChecked = validateIdArray(raw.no, "no");
    if (noChecked.error) return noChecked.error;
    const noIds = [...new Set(noChecked.ids.map(String))];
    const noUnknown = noIds.filter((id) => !ctx.boardIds.has(id));
    if (noUnknown.length) state.notes.push(noUnknownNote(noUnknown));
    const args = {
      noIds: noIds.filter((id) => ctx.boardIds.has(id)),
      locks: heldIds(out), // a man in every lineup is kept off NO as a lock is
      excludes: out.excludes,
      playerMinExposure: out.playerMinExposure,
      playerMaxExposure: out.playerMaxExposure,
      count: out.count ?? 1,
    };
    const stackHeld = heldStackLocks(raw.qbStacks, ctx, { excludes: out.excludes, noOut: applyNo(args).applied });
    const noOut = stackHeld.length
      ? applyNo({ ...args, locks: [...out.locks, ...stackHeld.map((h) => h.id)] })
      : applyNo(args);
    for (const h of stackHeld) {
      state.notes.push(
        `${ctx.nameOf(h.id)} is on the NO list but kept for his Lock under ${h.qbs.map((qb) => ctx.nameOf(qb)).join(" and ")}; he may appear with other quarterbacks.`,
      );
    }
    out.excludes = noOut.excludes;
    state.noApplied = noOut.applied;
    if (noOut.playerMaxExposure !== out.playerMaxExposure) out.playerMaxExposure = noOut.playerMaxExposure;
    if (noOut.held.length) out.noHeld = Object.freeze([...noOut.held]); // internal, never a request key: the bends leave these caps alone (soft.js bendTrials)
  }
  return null;
}

function switchesChecked(raw, out) {
  if (raw.rules !== undefined && raw.rules !== null) {
    if (!isPlainObject(raw.rules)) return "rules must be an object of on/off switches";
    for (const [key, value] of Object.entries(raw.rules)) {
      if (!GENERATE_RULE_KEYS.includes(key)) return `Unknown setting ${JSON.stringify(`rules.${key}`)}.`;
      if (typeof value !== "boolean") return `rules.${key} must be true or false`;
    }
    out.rules = raw.rules;
  }
  if (raw.maxPerTeam !== undefined && raw.maxPerTeam !== null) {
    if (!Number.isInteger(raw.maxPerTeam) || raw.maxPerTeam < 1 || raw.maxPerTeam > 8) {
      return "maxPerTeam must be a whole number from 1 to 8";
    }
    out.maxPerTeam = raw.maxPerTeam;
  }
  if (raw.objective !== undefined && raw.objective !== null) {
    // Follows multi.js OBJECTIVES; a retired objective ("lev", "projMinusOwn") passes through and multi.js builds it
    // on projection with a note, so a saved setting never fails. "ceil" was removed (optimizer standard A21): refused, plainly.
    if (raw.objective === "ceil") return CEILING_REMOVED_SENTENCE;
    if (!OBJECTIVES.includes(raw.objective) && retiredObjectiveNote(raw.objective) === null)
      return `objective must be one of ${OBJECTIVES.join(", ")}`;
    out.objective = raw.objective;
  }
  return null;
}

function stackNumbersChecked(raw, out) {
  for (const { key, max, words } of GENERATE_STACK_NUMBERS) {
    const value = raw[key];
    if (value === undefined || value === null) continue;
    if (!Number.isInteger(value) || value < 0 || value > max) {
      return `${key} (the number of ${words}) must be a whole number from 0 to ${max}`;
    }
    out[key] = value;
  }
  for (const key of ["stackOwnOrMore", "stackOppOrMore"]) {
    const value = raw[key];
    if (value === undefined || value === null) continue;
    if (typeof value !== "boolean") return `${key} must be true or false`;
    out[key] = value;
  }
  return null;
}

function spreadDstChecked(raw, out, ctx) {
  // Spread defenses (Adam 2026-10-16): classic only; a locked defense can't be spread.
  if (raw.spreadDst !== undefined && raw.spreadDst !== null) {
    if (typeof raw.spreadDst !== "boolean") return "spreadDst must be true or false";
    const isDst = (id) => String(ctx.rowOf(id)?.pos ?? "").toUpperCase() === "DST";
    if (raw.spreadDst && ctx.rowOf && out.locks.some(isDst)) {
      return "A locked defense can't be spread; unlock it or turn off Spread defenses.";
    }
    if (raw.spreadDst && ctx.rowOf && (out.includes ?? []).some(isDst)) {
      return "A defense in every lineup can't be spread; take it off Every lineup or turn off Spread defenses.";
    }
    if (raw.spreadDst) out.spreadDst = true;
  }
  return null;
}

function qbStacksStep(raw, out, ctx, state) {
  const qbChecked = validateQbStacks(raw.qbStacks, ctx, STACK_OWN_MAX, STACK_OPP_MAX, {
    locks: out.locks,
    excludes: state.excludesBeforeNo,
    no: state.noApplied,
  });
  if (qbChecked.error) return qbChecked.error;
  if (Object.keys(qbChecked.qbStacks).length) out.qbStacks = qbChecked.qbStacks;
  return null;
}

function gamesChecked(raw, out, ctx) {
  for (const name of ["allowRbGames", "avoidGames"]) {
    const value = raw[name];
    if (value === undefined || value === null) continue;
    if (!Array.isArray(value) || value.some((g) => typeof g !== "string"))
      return `${name} must be an array of games such as "DET@ARI"`;
    const games = [...new Set(value.map((g) => g.trim().toUpperCase()))];
    const unknown = games.filter((g) => !ctx.gameIds.has(g));
    if (unknown.length) return `${name} names a game that is not on this slate: ${unknown.join(", ")}`;
    out[name] = games;
  }
  return null;
}

function countRulesStep(raw, out, ctx) {
  if (raw.countRules !== undefined && raw.countRules !== null) {
    const rulesChecked = countRulesChecked(raw.countRules, ctx);
    if (rulesChecked.error) return rulesChecked.error;
    if (rulesChecked.rules.length) out.countRules = rulesChecked.rules;
  }
  return null;
}

/**
 * Group limits and if-then rules (if-rules.js): their shape checked here, refused with the plain reason when malformed. A man, team or game they name that this slate's pool lacks is not
 * a refusal: the engine switches that rule off for the build and says so (an old rule must never block a build).
 */
function lineupRulesStep(raw, out) {
  if (raw.lineupRules === undefined || raw.lineupRules === null) return null;
  const checked = validateLineupRules(raw.lineupRules);
  if (checked.error) return checked.error;
  if (checked.rules.length) out.lineupRules = checked.rules;
  return null;
}

/** G62: NO ids the board lacks, counted and named for the answer's notes. */
function noUnknownNote(ids) {
  const one = ids.length === 1;
  return `${ids.length} NO ${one ? "man is" : "men are"} not on this board and ${one ? "was" : "were"} left out of the NO list: DraftKings id ${ids.join(", ")}.`;
}

/** Team, game and ownership rules (count-rules.js) held to the chosen slate: { rules } (canonical), or { error } with the plain reason a rule is wrong or can never be met on this slate. */
function countRulesChecked(value, ctx) {
  const rows = ctx.slateRows ?? null;
  const code = (v) =>
    String(v ?? "")
      .trim()
      .toUpperCase();
  const teams = rows ? new Set(rows.map((r) => code(r.team)).filter(Boolean)) : undefined;
  const checked = validateCountRules(value, { teams, games: ctx.gameIds });
  if (checked.error) return checked;
  const men = rows ? rows.map((r) => ({ team: r.team, game: r.gameId, own: r.own, pos: r.pos })) : [];
  // An ownership rule with no figure anywhere on the slate would count nobody: refused, never quietly idle (G62).
  if (
    rows &&
    checked.rules.some((r) => r.kind === "own") &&
    !men.some((m) => typeof m.own === "number" && Number.isFinite(m.own))
  ) {
    return { error: "Ownership rules need ownership figures, and no player on this slate has one yet." };
  }
  const short = rows
    ? poolShortfalls(
        checked.rules.filter((r) => r.op === "atLeast"),
        men,
        [],
        "are on this slate",
      )
    : [];
  return short.length ? { error: `${short[0]}.` } : checked;
}

// D43 (public/js/lineup.js matchupOf): "vs DAL" at home, "@ DET" away, from the board's "AWAY@HOME" game id; the
// bare opponent when it cannot tell.
export function matchupString(row) {
  const [away, home] = String(row.gameId ?? "").split("@");
  if (away && home && row.team === home) return `vs ${away}`;
  if (away && home && row.team === away) return `@ ${home}`;
  return row.opp ? String(row.opp) : "";
}

/** The request body's shape: an object of {slate, settings} only. Returns an error sentence or null. */
export function generateBodyError(body) {
  if (!isPlainObject(body)) return "The request body must be an object.";
  for (const key of Object.keys(body)) {
    if (!GENERATE_BODY_KEYS.has(key)) return `Unknown field ${JSON.stringify(key)}; send {slate, settings}.`;
  }
  return null;
}

/**
 * `slate`: "main" or absent for the main slate, else the key of one of the loaded week's second slates (D57),
 * looked up in `secondSlates`. Returns {secondSlate} (null for the main slate) or {error}.
 */
export function findGenerateSlate(slate, secondSlates) {
  let secondSlate = null;
  if (slate !== undefined && slate !== null && slate !== "main") {
    secondSlate = typeof slate === "string" ? (secondSlates.find((s) => s.key === slate) ?? null) : null;
    if (!secondSlate) {
      return { error: `There is no second slate called ${JSON.stringify(slate)} for the loaded week.` };
    }
  }
  return { secondSlate };
}

/**
 * The chosen slate's players and the checked settings. `boardRows`: every board row; `secondSlate`: from
 * findGenerateSlate. Returns {error} or {rows (the slate's rows), rowById (every board row by id), slateIds, settings,
 * notes (the request check's own notes for the answer, G62; [] when none)}.
 */
export function prepareGenerate(boardRows, secondSlate, rawSettings) {
  const slateGames = secondSlate ? new Set(secondSlate.gameIds) : null;
  const rows = slateGames ? boardRows.filter((r) => slateGames.has(r.gameId)) : boardRows;
  const rowById = new Map(boardRows.map((r) => [String(r.id), r]));
  const slateIds = new Set(rows.map((r) => String(r.id)));
  const slateName = secondSlate
    ? /slate$/i.test(secondSlate.label)
      ? secondSlate.label
      : `${secondSlate.label} slate`
    : null;
  const checked = validateGenerateSettings(rawSettings, {
    boardIds: new Set(rowById.keys()),
    slateIds,
    gameIds: new Set(rows.map((r) => String(r.gameId ?? "").toUpperCase()).filter(Boolean)),
    slateName,
    nameOf: (id) => rowById.get(id)?.name ?? id,
    rowOf: (id) => rowById.get(id),
    slateRows: rows,
  });
  if (checked.error) return { error: checked.error };
  return { rows, rowById, slateIds, settings: checked.settings, notes: checked.notes ?? [] };
}

// Saved lineups of this week that belong to this slate: those saved with this slate's key. A lineup saved with
// no slate (before the field existed, or by a caller that sent none) falls back to membership: a second slate
// counts it when every player is in its games; the main slate counts it always. A cash batch counts no saved lineups
// (Cash 3b fix round, 2026-10-17).
export function existingForSlate(saved, secondSlate, slateIds, mode = "gpp") {
  if (mode === "cash") return []; // Cash: no minimum unique, Adam 2026-10-17: a cash batch is the X best, saves never count
  const slateKey = secondSlate ? secondSlate.key : "main";
  return (Array.isArray(saved) ? saved : [])
    .filter((l) => Array.isArray(l?.slots) && l.slots.length > 0)
    .filter((l) => lineupModeOf(l) === mode) // Cash mode job 2b, 2026-10-17: a GPP batch counts only GPP lineups (no mode reads as GPP)
    .filter((l) =>
      typeof l.slate === "string" && l.slate !== ""
        ? l.slate === slateKey
        : !secondSlate || l.slots.every((s) => slateIds.has(String(s.playerId))),
    );
}

/**
 * The response body's {lineups, exposure, notes, bends} from generateLineups' result. Lineup players and exposure rows
 * carry the matchup (D43), salary and own% (D32) beside the engine's own fields.
 * Cash only (Cash 2b fix, 2026-10-17): the body adds `mode` ("cash") and `basis` ("median" or "proj", the basis the
 * server picked, also on a refusal inside the build; null only when no basis could be picked); on a median build each
 * lineup adds `median` (TwoGun's medians summed, null when any player lacks one) and each player his own `median`, and
 * the lineup's `proj` is null when any player's projection is missing. A GPP body has none of these.
 * `requestNotes`: prepareGenerate's notes, put first in the body's notes (G62).
 */
export function enrichGenerateResult(result, rowById, requestNotes = []) {
  const lineups = result.lineups.map((l) => ({
    ids: l.ids,
    salary: l.salary,
    proj: l.proj,
    ...(l.median !== undefined ? { median: l.median } : {}),
    ...(l.bent !== undefined ? { bent: l.bent } : {}),
    ...(l.boost !== undefined ? { boost: l.boost } : {}), // raises and cuts that fired: the adjusted total and the rules' names (if-rules.js); proj stays plain
    players: l.ids.map((id) => {
      const r = rowById.get(String(id)) ?? {};
      const player = {
        id,
        name: r.name ?? id,
        pos: r.pos ?? null,
        team: r.team ?? null,
        opp: matchupString(r),
        salary: r.salary ?? null,
        proj: r.proj ?? null,
        own: r.own ?? null,
      };
      if (l.median !== undefined) player.median = medianOf(r);
      return player;
    }),
  }));
  const exposure = {};
  for (const [pos, list] of Object.entries(result.exposure ?? {})) {
    exposure[pos] = (list ?? []).map((e) => {
      const r = rowById.get(String(e.id)) ?? {};
      return { ...e, team: r.team ?? null, opp: matchupString(r), salary: r.salary ?? null, own: r.own ?? null };
    });
  }
  // Cash mode job 2b, 2026-10-17: mode and basis only when the engine set them (cash), so a GPP answer is unchanged.
  const cash = {
    ...(result.mode !== undefined ? { mode: result.mode } : {}),
    ...(result.basis !== undefined ? { basis: result.basis } : {}),
  };
  const notes =
    Array.isArray(requestNotes) && requestNotes.length ? [...requestNotes, ...(result.notes ?? [])] : result.notes;
  const off = Array.isArray(result.rulesOff) && result.rulesOff.length ? { rulesOff: result.rulesOff } : {}; // rules the build switched off as impossible, for the editor
  return { lineups, exposure, notes, bends: result.bends, ...cash, ...off };
}
