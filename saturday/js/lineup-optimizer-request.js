// The classic Optimizer's pure request and validation helpers, moved out of lineup-optimizer.js unchanged when that file passed
// the 600-line cap (RULES.md R87, 2026-11-30): the number and percent boxes, R88's Max total own box, the exposure and Min % / Max %
// checks, the saved-set keys and the saved lineups of a slate, the board-mode and slate keys, the pool's per-slate boxes, the
// browser's copies of the route's pool, pair-rule and locked-stack skips, the generate request's settings and payload, and the
// slots a saved lineup sends. lineup-optimizer.js re-exports every one of them, so callers still import from it. `opt` is
// lineup.js's (read by playerMaxFor and playerMinFor only); this file holds no state of its own.
import { FLEX_POS, activeSlate, isTwoGunMode } from "./state.js?v=3a9b6eba5f";
import { outForBuild } from "./out.js?v=3a9b6eba5f"; // the stamp's Out and the one out-test (Adam 2026-10-15), shared with the pool's Out view (NBA parity batch 5, Adam 1:11 PM 11-29)
import { OPT_POSITIONS, exposureLimit, minLimit } from "./lineup-exposure.js?v=3a9b6eba5f"; // A10: the one exposure table
import { ruleOn } from "./lineup-settings.js?v=3a9b6eba5f";
import { lineupModeOf } from "./lineup-cash.js?v=3a9b6eba5f";
import {
  opt,
  LINEUP_SLOTS,
  OBJECTIVES,
  MAX_TEAM_OPTIONS,
  OPT_MAX_COUNT,
  OPT_MAX_UNIQUE,
  OPT_DEFAULT_COUNT,
  OPT_DEFAULT_UNIQUE,
  OPT_STACK_OWN_MAX,
  OPT_STACK_OPP_MAX,
  OPT_DEFAULT_STACK,
  OPT_RULES,
  dkIdentity,
} from "./lineup.js?v=3a9b6eba5f";
import { variancePosSettings, CLASSIC_VARIANCE_POSITIONS } from "./variance-pos.js?v=3a9b6eba5f"; // GPP variance per position (Adam 2026-11-11)

// ---- Pure helpers (exported for tests/optimizer-ui.test.mjs) ----

/** A whole number from a text box, clamped to [min, max]; anything that is not a number gives `fallback`. */
export function parseWhole(text, min, max, fallback) {
  const t = String(text ?? "").trim();
  if (t === "") return fallback;
  const n = Number(t);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

/** A percent box: blank is "no cap" (null); a number from 0 to 100 (a trailing % sign is allowed) is that number;
 *  anything else (words, a negative, over 100) is NaN, which blocks Go (exposureProblem) and is never clamped.
 *  `max`: the top, 100 unless given (R88's Max total own box reads 0 to 900 classic, 0 to 600 Showdown). */
export function parsePct(text, max = 100) {
  const t = String(text ?? "")
    .trim()
    .replace(/%$/, "")
    .trim();
  if (t === "") return null;
  const n = Number(t);
  if (!Number.isFinite(n) || n < 0 || n > max) return NaN;
  return n;
}

/** R88 Max total own's box (classic and Showdown): `slots` men at 100% is the top. Its value (null for blank, NaN when it is not a percent in range). */
export const parseMaxTotalOwn = (text, slots) => parsePct(text, slots * 100);

/** The sentence when the Max total own box is not a percent from 0 to the top (it blocks Build, as a bad Variance % box does), else null.
 *  The server's own words (server/lineup/max-own.js maxTotalOwnSentence; tests/max-total-own.test.mjs compares them). */
export function maxTotalOwnProblem(text, slots) {
  return Number.isNaN(parseMaxTotalOwn(text, slots))
    ? `Max total own must be a percent from 0 to ${slots * 100}, or blank for none.`
    : null;
}

/** The first maximum-exposure box that is neither blank nor a number from 0 to 100, as a plain sentence naming
 *  the position, else null. */
export function exposureProblem(maxExp) {
  for (const pos of OPT_POSITIONS) {
    if (Number.isNaN(parsePct(maxExp?.[pos]))) {
      return `${pos} maximum exposure must be a percent from 0 to 100, or blank for no cap.`;
    }
  }
  return null;
}

/** D74: exposure by position over one set of lineups, computed here so each results tab shows its own set. Each
 *  lineup is a list of players {id, name, pos, team, opp, own, identity?}; a player counts once per lineup, keyed by
 *  his DraftKings identity when given. Rows carry optExposureHtml's fields {id, name, team, opp, own, count, pct},
 *  pct of this set's lineups to one decimal. */
export function exposureOfLineups(lineups) {
  const out = Object.fromEntries(OPT_POSITIONS.map((p) => [p, []]));
  const list = (lineups ?? []).filter((l) => Array.isArray(l) && l.length);
  if (!list.length) return out;
  const byKey = new Map();
  for (const players of list) {
    const seen = new Set();
    for (const p of players) {
      if (!p || p.id == null) continue;
      const key = String(p.identity ?? p.id);
      if (seen.has(key)) continue;
      seen.add(key);
      const hit = byKey.get(key);
      if (hit) hit.count++;
      else
        byKey.set(key, {
          pos: p.pos,
          row: {
            id: String(p.id),
            name: p.name ?? String(p.id),
            team: p.team ?? null,
            opp: p.opp ?? "",
            own: p.own ?? null,
            salary: p.salary ?? null,
            proj: p.proj ?? null,
          },
          count: 1,
        });
    }
  }
  for (const { pos, row, count } of byKey.values()) {
    if (out[pos]) out[pos].push({ ...row, count, pct: Math.round((count / list.length) * 1000) / 10 });
  }
  return out;
}

/** A board id's DraftKings identity (dkIdentity), or the id itself when the board has no row for it. */
export function identityOf(id, rowById) {
  const row = rowById?.get(String(id));
  return row ? dkIdentity(row) : String(id);
}

/** One lineup as a set: its players' DraftKings identities, sorted, so the same nine players match in any slot order. */
export function lineupSetKey(ids, rowById) {
  return [...new Set((ids ?? []).map((id) => identityOf(id, rowById)))].sort().join("|");
}

/** The set keys of saved lineups (their slots' player ids): a new card whose key is here shows "Saved ✓". */
export function savedSetKeys(savedLineups, rowById) {
  return new Set(
    (savedLineups ?? []).map((l) =>
      lineupSetKey(
        (l.slots ?? []).map((s) => s.playerId),
        rowById,
      ),
    ),
  );
}

/** The saved lineups of the slate on screen: those saved with its key; one saved with no slate counts on the main
 *  slate always and on a second slate when every player is in its games. This is the server's existingForSlate rule
 *  (server/lineup/generate-request.js), repeated because the browser app cannot import server files. With a `mode` (cash
 *  mode job 3b, 2026-10-17) only lineups of that mode count, a missing mode reading as GPP, as the server's mode filter does. */
export function savedForSlate(saved, slateKey, slateIds, mode = null) {
  const key = slateKey || "main";
  return (Array.isArray(saved) ? saved : [])
    .filter((l) => Array.isArray(l?.slots) && l.slots.length > 0)
    .filter((l) => mode === null || lineupModeOf(l) === mode)
    .filter((l) =>
      typeof l.slate === "string" && l.slate !== ""
        ? l.slate === key
        : key === "main" || l.slots.every((s) => slateIds.has(String(s.playerId))),
    );
}

/** A saved name that is unique on this slate: `wanted` when no name in `taken` equals it, else the lowest free
 *  "Lineup N" (N from 1). Names compare exactly, as the server's own "Lineup N" numbering does. */
export function uniqueSavedName(wanted, taken, stem = "Lineup") {
  const used = new Set((taken ?? []).map(String));
  if (!used.has(wanted)) return wanted;
  let n = 1;
  while (used.has(`${stem} ${n}`)) n++;
  return `${stem} ${n}`;
}

/** The board mode a lineup is built in, for its saved build record: "twogun", "custom" (the Sources page ticks match neither) or
 *  "current" (Our sources), null where the board has no mode switch (P23). A record saved earlier with "current" for a custom board
 *  still reads: "current" stays a valid word everywhere it is read. */
export function boardModeOf(board) {
  if (!board?.mode) return null;
  if (isTwoGunMode(board)) return "twogun";
  return board.mode.active === "custom" ? "custom" : "current";
}

/** The active slate's key: "main", or the second slate's key (D57). */
export function slateKeyOf(board) {
  return activeSlate(board)?.key ?? "main";
}

/** The pool's Max % boxes for one slate, {id: text}. */
export function playerMaxFor(slateKey) {
  return opt.playerMax[slateKey] ?? {};
}

/** The pool's Min % boxes for one slate, {id: text}. */
export function playerMinFor(slateKey) {
  return opt.playerMin[slateKey] ?? {};
}

/** Persisted Max % / Min % boxes, kept only as {slateKey: {id: text}} with string text; anything else is dropped. */
export function cleanPlayerMax(raw) {
  const out = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [slate, map] of Object.entries(raw)) {
    if (!map || typeof map !== "object" || Array.isArray(map)) continue;
    const kept = {};
    for (const [id, text] of Object.entries(map)) if (typeof text === "string" && text.trim() !== "") kept[id] = text;
    out[slate] = kept;
  }
  return out;
}

/** The first per-player Max % box that is neither blank nor a percent from 0 to 100, as a sentence naming the
 *  player (`nameOf(id)`), else null; it blocks Go like exposureProblem. */
export function playerMaxProblem(map, nameOf = (id) => id) {
  for (const [id, text] of Object.entries(map ?? {})) {
    if (Number.isNaN(parsePct(text)))
      return `${nameOf(id)}'s Max % must be a percent from 0 to 100, or blank for no cap.`;
  }
  return null;
}

const MIN_COUNT_PROBLEM = "The number of lineups must be a whole number before the Min % boxes can be checked.";
/** The first Min % box (`minMap`, {id: text}) that blocks Go, as a sentence naming the player, else null: not a percent
 *  from 0 to 100; more of the `asked` lineups (minLimit) than that player's Max % in `maxMap` allows (exposureLimit); or on
 *  an excluded player (`excluded`, a Set of ids); never for a Min under one lineup. The server refuses the same (PROJECT.md Part 4 Optimizer). */
export function playerMinProblem(minMap, maxMap, excluded, nameOf, asked) {
  for (const [id, text] of Object.entries(minMap ?? {})) {
    const min = parsePct(text);
    if (min === null) continue;
    if (Number.isNaN(min)) return `${nameOf(id)}'s Min % must be a percent from 0 to 100, or blank for none.`;
    if (Number.isNaN(minLimit(min, asked))) return MIN_COUNT_PROBLEM;
    if (!(minLimit(min, asked) > 0)) continue;
    const max = parsePct(maxMap?.[id]);
    if (max !== null && !Number.isNaN(max) && minLimit(min, asked) > exposureLimit(max, asked))
      return `${nameOf(id)}'s Min % (${min}) is above his Max % (${max}).`;
    if (excluded.has(String(id))) return `${nameOf(id)} is excluded and has a Min %.`;
  }
  return null;
}

// The three position mixes the FLEX allows: a copy of CONFIGS in server/lineup/soft.js (the browser cannot import it).
const LINEUP_MIXES = [
  { QB: 1, RB: 3, WR: 3, TE: 1, DST: 1 },
  { QB: 1, RB: 2, WR: 4, TE: 1, DST: 1 },
  { QB: 1, RB: 2, WR: 3, TE: 2, DST: 1 },
];

/** soft.js slotsFull / lockedSlotWords: whether one more `pos` player fits no mix beside the locks (`locksAt`, {pos: n}). */
export function minSlotsFull(locksAt, pos) {
  const at = { ...locksAt, [pos]: (locksAt[pos] ?? 0) + 1 };
  return !LINEUP_MIXES.some((mix) => OPT_POSITIONS.every((p) => (at[p] ?? 0) <= mix[p]));
}

export function minSlotWords(pos) {
  return `the ${pos} slot${pos === "QB" || pos === "DST" ? " is" : "s are"} locked`;
}

/** A board row's DraftKings key, as the server's dkKeyOf: "dk:<dkId>", else "id:<id>". */
export function dkKeyOfRow(row, id) {
  const raw = row?.dkId == null ? "" : String(row.dkId).trim();
  return raw ? `dk:${raw}` : `id:${id}`;
}

const numOrNull = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null); // multi.js num: a numeric string is not a number
export const upperOf = (v) => (v === null || v === undefined ? "" : String(v).trim().toUpperCase());

/** Whether the pool drops this unlocked row, mirroring multi.js minOutReason for what the browser can see. `pool` =
 *  {excludes (Set), avoid (Set of game ids), starredQbOnly}. */
export function minRowOut(row, id, pool) {
  if (pool.excludes.has(String(id))) return true;
  const raw = upperOf(row?.pos);
  const listed = (Array.isArray(row?.rosterPositions) ? row.rosterPositions : [])
    .map(upperOf)
    .filter((p) => p && p !== "FLEX");
  const pos = OPT_POSITIONS.includes(raw) ? raw : (listed.find((p) => OPT_POSITIONS.includes(p)) ?? null);
  const salary = numOrNull(row?.salary);
  if (!pos || salary === null || salary < 0) return true;
  const flags = Array.isArray(row.flags) ? row.flags : [];
  if (outForBuild(row)) return true; // out.js: ruled out after the stamp (Adam's own In clears it, 2026-11-12), or out by the one out-test
  const overridden = numOrNull(row.override?.proj) !== null;
  if (numOrNull(row.proj) === null || (!overridden && flags.includes("no projection"))) return true;
  const game = upperOf(row.gameId);
  if (game && pool.avoid.has(game)) return true;
  return Boolean(pool.starredQbOnly && pos === "QB" && !row.starred);
}

/** multi.js pairBreak as a yes/no. a, b: {pos, team, opp, game, key, never (a QB's "no" keys)}; `rules` the D55 switches.
 *  The browser sends no allowRbGames, so a same-game RB pair always clashes under noSameGameRbs. */
export function pairClash(a, b, rules) {
  if (a.pos === "RB" && b.pos === "RB") {
    if (rules.noSameTeamRbs && a.team && a.team === b.team) return true;
    if (rules.noSameGameRbs && a.game && a.game === b.game) return true;
  }
  const [d, o] = a.pos === "DST" ? [a, b] : [b, a];
  if (rules.noDstVsOwnPlayers && d.pos === "DST" && o.pos !== "DST" && d.opp && o.team === d.opp) return true;
  return [
    [a, b],
    [b, a],
  ].some(([q, p]) => q.pos === "QB" && q.never?.has(p.key));
}

/** multi.js lockedQbRefuses: whether the first locked QB's stack caps (`rule` = {capOwn, capOpp}, Infinity for none) or
 *  the per-team limit filled by locks keep `cand` out of every lineup. Sides: {pos, team, opp, stackOk}. `teamCaps`: Map of team code to n, the team
 *  at-most rules (server/lineup/count-rules.js teamAtMostCaps, repeated in teamAtMostCapsOf): a team's own rule replaces Max per team for it (Adam 12:58 PM 12-06). */
export function lockStackRefuses(cand, locks, rule, maxPerTeam, teamCaps = new Map()) {
  const qb = locks.find((c) => c.pos === "QB");
  if (!qb || cand.pos === "QB") return false;
  const offense = locks.filter((c) => c.pos !== "QB" && c.pos !== "DST");
  if (
    cand.pos !== "DST" &&
    cand.stackOk &&
    cand.team === qb.team &&
    offense.filter((c) => c.stackOk && c.team === qb.team).length >= rule.capOwn
  )
    return true;
  if (
    cand.pos !== "DST" &&
    qb.opp &&
    cand.team === qb.opp &&
    offense.filter((c) => c.team === qb.opp).length >= rule.capOpp
  )
    return true;
  const outside = cand.team !== qb.team && cand.team !== qb.opp;
  const cap = maxPerTeam === null ? null : (teamCaps.get(cand.team) ?? maxPerTeam);
  return cap !== null && outside && locks.filter((c) => c.team === cand.team).length >= cap;
}

/** The team at-most rules of a request's countRules as a Map of team code to n (server/lineup/count-rules.js teamAtMostCaps; the browser app cannot import server files). */
export function teamAtMostCapsOf(countRules) {
  return new Map(
    (countRules ?? []).filter((r) => r?.kind === "team" && r.op === "atMost").map((r) => [upperOf(r.team), r.n]),
  );
}

/** The pair-rule and locked-QB-stack skips of the route, for the request `settings` (buildGenerateSettings' output):
 *  {clashOf(id), stackOutOf(id)}; locks and stack entries by DraftKings key, the last entry winning, as the route (D73).
 *  `rowOf(id)` gives a board row; every back, receiver and tight end counts toward the stack (D55 as amended 2026-10-17). */
export function minLockSkips(rowOf, settings) {
  const rules = settings.rules ?? {};
  const keyOf = (id) => dkKeyOfRow(rowOf(id), id);
  const entryOf = (id) =>
    Object.entries(settings.qbStacks ?? {})
      .filter(([qid]) => keyOf(qid) === keyOf(id))
      .map(([, e]) => e)
      .pop();
  const never = (id) =>
    new Set(
      Object.entries(entryOf(id)?.players ?? {})
        .filter(([, c]) => c === "no")
        .map(([pid]) => keyOf(pid)),
    );
  const side = (id) => {
    const r = rowOf(id) ?? {};
    const pos = upperOf(r.pos);
    return {
      pos,
      team: upperOf(r.team),
      opp: upperOf(r.opp),
      game: upperOf(r.gameId),
      key: dkKeyOfRow(r, id),
      never: never(id),
      stackOk: pos === "RB" || pos === "WR" || pos === "TE",
    }; // mirrors countsTowardStack in server/lineup/stack-rules.js
  };
  const locks = [
    ...new Map((settings.locks ?? []).filter((id) => rowOf(id)).map((id) => [keyOf(id), id])).values(),
  ].map((id) => ({ id, ...side(id) }));
  const qb = locks.find((c) => c.pos === "QB");
  const stack = qb ? entryOf(qb.id) : undefined;
  const set = (a, b) => typeof a === "number" || typeof b === "number";
  const ownOn = !(settings.stackOwn === 0 && settings.stackOwnOrMore);
  const oppOn = !(settings.stackOpp === 0 && settings.stackOppOrMore);
  const rule = {
    capOwn:
      stack && set(stack.teammatesMin, stack.teammatesMax)
        ? (stack.teammatesMax ?? Infinity)
        : ownOn && !settings.stackOwnOrMore
          ? settings.stackOwn
          : Infinity,
    capOpp:
      stack && set(stack.opponentsMin, stack.opponentsMax)
        ? (stack.opponentsMax ?? Infinity)
        : oppOn && !settings.stackOppOrMore
          ? settings.stackOpp
          : Infinity,
  };
  return {
    clashOf: (id) => locks.some((l) => pairClash(side(id), l, rules)),
    stackOutOf: (id) =>
      lockStackRefuses(side(id), locks, rule, settings.maxPerTeam ?? null, teamAtMostCapsOf(settings.countRules)),
  };
}

/** The first Min % of a lineup or more (minLimit) the position makes impossible, as a sentence, else null: the locks leave no
 *  place for him (minSlotsFull), or the Min needs more lineups than the position's maximum exposure (exposureLimit) allows.
 *  `ctx` = {posOf(id), locked (Set of the ids locked in this slate), posMax ({pos: text}), asked, keyOf(id) (his
 *  DraftKings key, default the id), outOf(id) (the pool drops him), clashOf(id) (a lock keeps him out under a pair
 *  rule), stackOutOf(id) (a locked QB's stack or the per-team limit does), all default false}; like the route, those
 *  rows and a locked player's twin row are skipped, the last two after the slot check and before the cap check. */
export function playerMinPositionProblem(minMap, ctx, nameOf = (id) => id) {
  const keyOf = ctx.keyOf ?? ((id) => `id:${id}`);
  const locksAt = Object.fromEntries(
    OPT_POSITIONS.map((p) => [p, [...ctx.locked].filter((id) => ctx.posOf(id) === p).length]),
  );
  const lockedKeys = new Set([...ctx.locked].map(keyOf));
  for (const [id, text] of Object.entries(minMap ?? {})) {
    const min = parsePct(text);
    const pos = ctx.posOf(id);
    if (Number.isNaN(minLimit(min, ctx.asked))) return MIN_COUNT_PROBLEM;
    if (!(minLimit(min, ctx.asked) > 0) || !(pos in locksAt) || lockedKeys.has(keyOf(id)) || ctx.outOf?.(id)) continue;
    if (minSlotsFull(locksAt, pos)) return `${nameOf(id)} has a Min % but ${minSlotWords(pos)}`;
    if (ctx.clashOf?.(id) || ctx.stackOutOf?.(id)) continue;
    const cap = parsePct(ctx.posMax?.[pos]);
    if (cap !== null && !Number.isNaN(cap) && minLimit(min, ctx.asked) > exposureLimit(cap, ctx.asked)) {
      return `${nameOf(id)}'s Min % (${min}) is above the ${pos} maximum exposure (${cap})`;
    }
  }
  return null;
}

/** The Every lineup ids a build sends (crawl F19): each man set for every lineup who is not already held (seated or locked: `held`, lockedIds)
 *  and not excluded, in the order given. Strings, no repeats. */
export function includeIds(includes, held, excludes) {
  const skip = new Set([...(held ?? [])].map(String));
  const out = [];
  for (const id of includes ?? []) {
    const key = String(id);
    if (skip.has(key) || excludes?.has?.(key)) continue;
    skip.add(key);
    out.push(key);
  }
  return out;
}

/** The locked player ids: every filled slot, then any pool Lock not already placed. Strings, no repeats. */
export function lockedIds(slots, locks) {
  const out = [];
  const seen = new Set();
  for (const s of slots ?? []) {
    if (s && s.id != null && !seen.has(String(s.id))) {
      seen.add(String(s.id));
      out.push(String(s.id));
    }
  }
  for (const id of locks ?? []) {
    if (!seen.has(String(id))) {
      seen.add(String(id));
      out.push(String(id));
    }
  }
  return out;
}

/** The lineup count the request sends for the count box's text (blank is 5, "600" is 500): the Min % checks size by it. */
export function requestCount(text) {
  return parseWhole(text, 1, OPT_MAX_COUNT, OPT_DEFAULT_COUNT);
}

/** The Min % problem Go shows for the count box's raw text: sized by requestCount, never by the text (PROJECT.md Part 4 Min % and soft rules, D74). */
export function minProblemFor(countText, minMap, maxMap, excluded, nameOf) {
  return playerMinProblem(minMap, maxMap, excluded, nameOf, requestCount(countText));
}

/** The `settings` object for POST /api/lineup/generate. maxExposure carries only {pct: N} for boxes that have a
 *  number (a blank box is left out, never sent as 0); every rule and both D73 stack numbers and ticks are sent
 *  explicitly; maxPerTeam only when a limit is picked. */
export function buildGenerateSettings(form) {
  const maxExposure = {};
  for (const pos of OPT_POSITIONS) {
    const pct = parsePct(form.maxExposure?.[pos]);
    if (pct !== null && !Number.isNaN(pct)) maxExposure[pos] = { pct };
  }
  const rules = {};
  for (const r of OPT_RULES) rules[r.key] = ruleOn(form.rules, r.key);
  const settings = {
    count: requestCount(form.count),
    minUnique: parseWhole(form.minUnique, 1, OPT_MAX_UNIQUE, OPT_DEFAULT_UNIQUE),
    locks: (form.locks ?? []).map(String),
    excludes: (form.excludes ?? []).map(String),
    maxExposure,
    rules,
    avoidGames: [...(form.avoid ?? [])],
    objective: OBJECTIVES.some((o) => o.value === form.objective) ? form.objective : "proj",
    stackOwn: parseWhole(form.stackOwn, 0, OPT_STACK_OWN_MAX, OPT_DEFAULT_STACK.stackOwn),
    stackOwnOrMore: form.stackOwnOrMore === undefined ? OPT_DEFAULT_STACK.stackOwnOrMore : Boolean(form.stackOwnOrMore),
    stackOpp: parseWhole(form.stackOpp, 0, OPT_STACK_OPP_MAX, OPT_DEFAULT_STACK.stackOpp),
    stackOppOrMore: form.stackOppOrMore === undefined ? OPT_DEFAULT_STACK.stackOppOrMore : Boolean(form.stackOppOrMore),
  };
  // Every lineup (crawl F19): sent only when there is one, so a build without any sends what it always did.
  const includes = (form.includes ?? []).map(String);
  if (includes.length) settings.includes = includes;
  if (MAX_TEAM_OPTIONS.includes(String(form.maxPerTeam ?? "")) && String(form.maxPerTeam ?? "") !== "") {
    settings.maxPerTeam = Number(form.maxPerTeam);
  }
  // R88 Max total own: sent only when the box holds a percent from 0 to 900 (blank is none; a bad box blocks Build before this).
  const maxTotalOwn = parseMaxTotalOwn(form.maxTotalOwn, LINEUP_SLOTS.length);
  if (maxTotalOwn !== null && !Number.isNaN(maxTotalOwn)) settings.maxTotalOwn = maxTotalOwn;
  // The Fast build (Adam 2:25 PM 12-26): sent only when picked, so an exact build's request is as it always was.
  if (form.fast === true) settings.fast = true;
  // Per-player Max % (Adam 2026-10-11): only boxes holding a percent, as {id: {pct}}; sent only when there is one.
  const playerMaxExposure = {};
  for (const [id, text] of Object.entries(form.playerMax ?? {})) {
    const pct = parsePct(text);
    if (pct !== null && !Number.isNaN(pct)) playerMaxExposure[String(id)] = { pct };
  }
  if (Object.keys(playerMaxExposure).length) settings.playerMaxExposure = playerMaxExposure;
  const playerMinExposure = {};
  for (const [id, text] of Object.entries(form.playerMin ?? {})) {
    const pct = parsePct(text);
    if (pct > 0) playerMinExposure[String(id)] = { pct }; // a Min of 0 is blank; null and NaN fail the test
  }
  if (Object.keys(playerMinExposure).length) settings.playerMinExposure = playerMinExposure;
  if (form.qbStacks && Object.keys(form.qbStacks).length) settings.qbStacks = form.qbStacks;
  if (form.spreadDst === true) settings.spreadDst = true;
  // GPP variance per position (Adam 2026-11-11): only the boxes holding a percent above 0, sent only when there is one.
  const variancePos = variancePosSettings(form.variancePos, CLASSIC_VARIANCE_POSITIONS);
  if (variancePos) settings.variancePos = variancePos;
  // Team, game and ownership rules (items 8 and 9): only the rules this slate can use, sent as they are (the server's count-rules.js checks them); none sent means none.
  if (form.countRules?.length) settings.countRules = form.countRules.map((r) => ({ ...r }));
  // Group limits and if-then rules (Adam 2:13 PM 12-24): the finished ones switched on (lineup-if-rules.js usableLineupRules), sent as they are (the server's if-rules.js checks them).
  if (form.lineupRules?.length) settings.lineupRules = JSON.parse(JSON.stringify(form.lineupRules));
  return settings;
}

/** {id: {pct}} from the settings as {id: pct}; {} for none (the exposure table's Min / Max marks). */
export function pctsOf(map) {
  return Object.fromEntries(Object.entries(map ?? {}).map(([id, v]) => [id, v.pct]));
}

/** The whole request body: the active slate key (D57: "main" or the second slate's key) plus the settings. */
export function buildGeneratePayload(form, slateKey) {
  return { slate: slateKey || "main", settings: buildGenerateSettings(form) };
}

/** [{slot, playerId}] for POST /api/lineups. The server returns the nine players already in DraftKings slot order,
 *  so a full lineup maps by position in the list; a short or odd one is placed by position name, spare RB/WR/TE
 *  into FLEX. */
export function slotsForSave(players) {
  const list = players ?? [];
  if (list.length === LINEUP_SLOTS.length)
    return list.map((p, i) => ({ slot: LINEUP_SLOTS[i], playerId: String(p.id) }));
  const out = [];
  const used = new Array(LINEUP_SLOTS.length).fill(false);
  const place = (p, name) => {
    const i = LINEUP_SLOTS.findIndex((s, k) => s === name && !used[k]);
    if (i === -1) return false;
    used[i] = true;
    out.push({ slot: name, playerId: String(p.id) });
    return true;
  };
  for (const p of list) if (!place(p, p.pos) && FLEX_POS.has(p.pos)) place(p, "FLEX");
  return out;
}
