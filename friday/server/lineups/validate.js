// Saving a lineup ("draw up a lineup, press Save, see it in a list"): the checks on a POST /api/lineups body and the
// snapshot taken from the board, shared by the routes (server/server.js handleLineupsPost and handleLineupUpdate)
// and the public site's device lineups (site-src/site-lineups.js buildDeviceLineup; DECISIONS.md D69). One copy,
// so both refuse with the same messages; the saved snapshot is always what the board showed at save time.
//
// Pure and browser-safe: its one import is the engine's objective names (server/lineup/objectives.js, a leaf with no import).
// tools/publish.mjs copies it, unchanged, to out/server/lineups/ and privacy-scans it.
import { OBJECTIVES } from "../lineup/objectives.js?v=969fcca59e";

// The classic roster, a slot name repeated once per seat (public/js/lineup.js LINEUP_SLOTS): QB, RB x2, WR x3, TE, FLEX, DST.
const LINEUP_SLOT_COUNTS = Object.freeze({ QB: 1, RB: 2, WR: 3, TE: 1, FLEX: 1, DST: 1 });
const LINEUP_SLOT_NAMES = new Set(Object.keys(LINEUP_SLOT_COUNTS));

// Validates the POSTed {slots}: a non-empty array of {slot, playerId} objects, slot one of the six
// roster-slot names used no more often than the roster has seats, playerId a string/number, and no playerId repeated. Unknown-player checking happens
// after this, once the current board is loaded, since that's the only place that knows what's on it.
export function validateLineupSlots(value) {
  if (!Array.isArray(value) || value.length === 0) return { error: "slots must be a non-empty array" };
  const seen = new Set();
  const counts = new Map();
  const slots = [];
  for (const item of value) {
    if (typeof item !== "object" || item === null || Array.isArray(item)) {
      return { error: "each slot entry must be an object" };
    }
    const slot = String(item.slot ?? "")
      .trim()
      .toUpperCase();
    if (!LINEUP_SLOT_NAMES.has(slot)) {
      return { error: `slot must be one of ${[...LINEUP_SLOT_NAMES].join(", ")}` };
    }
    if (typeof item.playerId !== "string" && typeof item.playerId !== "number") {
      return { error: "each slot entry needs a playerId" };
    }
    const playerId = String(item.playerId);
    if (seen.has(playerId)) return { error: `duplicate player ${playerId}` };
    seen.add(playerId);
    // The roster has this many of each slot (LINEUP_SLOT_COUNTS); a partly filled lineup may save fewer, never more.
    const used = (counts.get(slot) ?? 0) + 1;
    counts.set(slot, used);
    if (used > LINEUP_SLOT_COUNTS[slot])
      return {
        error: `a lineup has at most ${LINEUP_SLOT_COUNTS[slot]} ${slot} slot${LINEUP_SLOT_COUNTS[slot] === 1 ? "" : "s"}, so ${slot} is named too many times`,
      };
    slots.push({ slot, playerId });
  }
  return { slots };
}

// Upgrade C item O5 (Adam 2:48 PM 12-24): at most 1,000 saved lineups a week (one file, every slate and mode). The POST route and the public site's device
// store refuse a save past it with this sentence; store.js writeLineups refuses to write more, so no path can grow the file past it.
export const MAX_SAVED_LINEUPS = 1000;
export const LINEUPS_FULL = "LINEUPS_FULL";
/** The refusal for one more save onto `count` saved lineups, or null while there is room. */
export function savedRoomError(count) {
  return count >= MAX_SAVED_LINEUPS
    ? `This week already has ${count} saved lineups, the most the app keeps (${MAX_SAVED_LINEUPS.toLocaleString("en-US")}); delete some before saving more.`
    : null;
}

// A saved-lineup label (upgrade C item L3, Adam 2:48 PM 12-24): free text Adam types, in place of the old one- or two-letter `tag`, which the page still reads
// as a label (public/js/lineup-tags.js labelOf) and is kept until a label is written over it. Omitted stays omitted; null or blank clears it. Trimmed, inner
// runs of spaces made one; at most 40 characters.
export const LABEL_MAX = 40;
export function validateLineupLabel(value) {
  if (value === undefined) return { label: undefined };
  if (value === null) return { label: null };
  if (typeof value !== "string") return { error: "label must be text" };
  const label = value.trim().replace(/\s+/g, " ");
  // Control and format characters (a zero-width space, a direction mark) would make two labels look alike while differing: refused, never stripped silently.
  if (/[\p{Cc}\p{Cf}]/u.test(label)) return { error: "label may hold letters, digits, spaces and punctuation only" };
  if (label.length > LABEL_MAX) return { error: `label must be at most ${LABEL_MAX} characters` };
  return { label: label === "" ? null : label };
}

// Move to top (upgrade C item L3): `topAt`, the time a lineup was last moved to the top of its Saved list (the list's own order puts the newest first).
// A PUT sets it with {moveToTop: true}; nothing else writes it. The lineup's number (the oldest saved is 1, lineup-tags.js) never changes.
export function validateMoveToTop(value) {
  if (value === undefined || value === false) return { moveToTop: false };
  if (value === true) return { moveToTop: true };
  return { error: "moveToTop must be true or false" };
}

// A saved-lineup name is optional (blank/omitted becomes "Lineup N" in store.js's buildLineupEntry), but
// when present it must be a string of at most 80 characters after trimming. Shared by POST (create) and
// PUT (update) so neither route can pass a non-string straight through to store.js's name.trim(), which
// would otherwise throw and surface as a 500 instead of a 400.
export function validateLineupName(value) {
  if (value === undefined) return { name: value };
  if (typeof value !== "string") return { error: "name must be a string" };
  if (value.trim().length > 80) return { error: "name must be at most 80 characters" };
  return { name: value };
}

// Optional saved-lineup mode (PROJECT.md Part 4 Cash mode): omitted stays omitted, and a missing or unknown stored
// mode reads as gpp, so no existing file is rewritten. Adam 2026-10-17: the mode is fixed at save, no crossover (a PUT refuses it).
export function validateLineupMode(value) {
  if (value === undefined) return { mode: value };
  if (value === "cash" || value === "gpp") return { mode: value };
  return { error: "mode must be cash or gpp" };
}

// Optional saved-lineup `build` record (ChatGPT wish g, Adam 2026-10-17): where the lineup came from, so the Saved tab
// orders by build. {kind: "batch" (made by the Optimizer; id = one stamp per Go, shared by every lineup saved from it) or
// "hand" (manual builder; no id), boardMode "current" | "twogun" | "custom", objective (batch only), totalCeil (batch only: a ceiling
// total an older save stored, still accepted and kept, never shown or written now), edited (true only: an older save whose players
// were replaced by hand; nothing sets it or shows it now)}. Omitted stays omitted; the stored copy holds only these keys.
const BUILD_KEYS = new Set(["kind", "id", "boardMode", "objective", "totalCeil", "edited", "no"]); // no: NBA parity batch 3 (validateBuildNo below)
const BUILD_MODES = new Set(["current", "twogun", "custom"]); // "custom": a board on custom source weights (P23); older saves hold only the first two
// The engine's own objective names (multi.js OBJECTIVES) plus the retired ones an older saved lineup may still carry
// ("ceil" since optimizer standard A21, 2026-11-03: a stored ceiling build still loads and saves; nothing shows or makes a new one).
const RETIRED_BUILD_OBJECTIVES = Object.freeze(["lev", "projMinusOwn", "ceil"]);
const BUILD_OBJECTIVES = new Set([...OBJECTIVES, ...RETIRED_BUILD_OBJECTIVES]);
const BUILD_ID = /^[A-Za-z0-9_-]{1,40}$/;
const CEIL_TOTAL_MAX = 1000; // nine players cannot score more
// Showdown's saved lineups (PROJECT.md Part 4 "Showdown Optimizer port", step 2) pass `options`: `objectives` is the Showdown
// engine's own list (proj, median: server/showdown/lineup-checks.js BUILD_OPTIONS; the retired names are always accepted too) and
// `projection: true` admits two Showdown-only keys: build.projection, which a page may still send and which is neither checked
// nor kept (the Showdown save stamps the served board's own projection line, server/showdown/lineups-routes.js; Adam
// 2026-10-20: every game reads its ticked sources), and build.figuresKey, the served board's figures key
// (server/showdown/board-view.js figuresKeyOf) a generate answer carries, checked by the save and never stored: it comes back
// beside the build ({build, figuresKey}), absent or null when not sent (an older page). boardMode is the board's reading
// recorded at save (board.mode.cashMode). Classic passes neither option, so its record is unchanged.
const SHOWDOWN_BUILD_KEYS = new Set(["projection", "figuresKey"]);
const FIGURES_KEY_MAX = 64;
// build.no (batch only, NBA parity batch 3: Adam 4:50 PM 11-19 on NBA; rules repo 11-29): the names of the men the build left out by NO, kept
// so the saved card says so after the list is cleared (NBA's store rule: at most 300 names, absent when the build had none). Trimmed as kept.
const BUILD_NO_MAX = 300;
const BUILD_NO_NAME_MAX = 80;
function validateBuildNo(no) {
  if (no === undefined) return { no: undefined };
  const bad = {
    error: `build.no must be a list of 1 to ${BUILD_NO_MAX} names, each 1 to ${BUILD_NO_NAME_MAX} characters`,
  };
  if (!Array.isArray(no) || no.length === 0 || no.length > BUILD_NO_MAX) return bad;
  const names = [];
  for (const n of no) {
    const name = typeof n === "string" ? n.trim() : "";
    if (name === "" || name.length > BUILD_NO_NAME_MAX) return bad;
    names.push(name);
  }
  return { no: names };
}
export function validateLineupBuild(value, { objectives = OBJECTIVES, projection: allowProjection = false } = {}) {
  if (value === undefined || value === null) return { build: undefined };
  if (typeof value !== "object" || Array.isArray(value)) return { error: "build must be an object" };
  for (const key of Object.keys(value))
    if (!BUILD_KEYS.has(key) && !(allowProjection && SHOWDOWN_BUILD_KEYS.has(key)))
      return { error: `build has an unknown field ${JSON.stringify(key)}` };
  const figuresKey = value.figuresKey ?? null;
  if (
    figuresKey !== null &&
    !(typeof figuresKey === "string" && figuresKey !== "" && figuresKey.length <= FIGURES_KEY_MAX)
  ) {
    return { error: `build.figuresKey must be a non-empty string of at most ${FIGURES_KEY_MAX} characters` };
  }
  const { kind, id, boardMode, objective, totalCeil, edited, no } = value;
  const allowedObjectives =
    objectives === OBJECTIVES ? BUILD_OBJECTIVES : new Set([...objectives, ...RETIRED_BUILD_OBJECTIVES]);
  if (kind !== "batch" && kind !== "hand") return { error: "build.kind must be batch or hand" };
  if (kind === "batch" && !(typeof id === "string" && BUILD_ID.test(id)))
    return { error: "build.id must be 1 to 40 letters, digits, - or _" };
  if (
    kind === "hand" &&
    (id !== undefined || objective !== undefined || totalCeil !== undefined || edited !== undefined || no !== undefined)
  )
    return { error: "a build by hand has no id, objective, ceiling total, edited flag or NO list" };
  const noNames = validateBuildNo(no);
  if (noNames.error) return { error: noNames.error };
  if (edited !== undefined && totalCeil !== undefined)
    return { error: "build.edited and build.totalCeil cannot both be set" };
  if (boardMode !== undefined && !BUILD_MODES.has(boardMode))
    return { error: "build.boardMode must be current, twogun or custom" };
  if (objective !== undefined && !allowedObjectives.has(objective))
    return { error: `build.objective must be one of ${[...allowedObjectives].join(", ")}` };
  if (edited !== undefined && edited !== true) return { error: "build.edited must be true" };
  if (
    totalCeil !== undefined &&
    totalCeil !== null &&
    !(typeof totalCeil === "number" && Number.isFinite(totalCeil) && totalCeil >= 0 && totalCeil <= CEIL_TOTAL_MAX)
  ) {
    return { error: `build.totalCeil must be a number from 0 to ${CEIL_TOTAL_MAX}, or null` };
  }
  const build = { kind };
  if (kind === "batch") build.id = id;
  if (boardMode !== undefined) build.boardMode = boardMode;
  if (objective !== undefined) build.objective = objective;
  if (totalCeil !== undefined) build.totalCeil = totalCeil;
  if (edited === true) build.edited = true;
  if (noNames.no) build.no = noNames.no;
  return figuresKey === null ? { build } : { build, figuresKey };
}

/**
 * Pure: `entry` with `patch` applied, the one copy of the edit both store.js updateLineup (the app's file) and
 * site-lineups.js updateDeviceLineup (the visitor's browser) use. `patch.name` must already be resolved (blank -> "Lineup N")
 * by the caller; name, slots, salaryUsed, totalProj are replaced when defined, slate and mode set when a non-empty string,
 * tag set when a non-empty string and removed when null; label (validateLineupLabel's) the same, and a label written (set or cleared) also removes the
 * old letter, so the letter never shows again in its place; topAt set when a string (Move to top); updatedAt is stamped when any field is given.
 * The input is never mutated.
 */
export function applyLineupPatch(entry, patch) {
  const next = { ...entry };
  const { name, slots, salaryUsed, totalProj, slate, mode, tag, label, topAt } = patch ?? {};
  if (name !== undefined) next.name = name;
  if (slots !== undefined) next.slots = slots;
  if (salaryUsed !== undefined) next.salaryUsed = salaryUsed;
  if (totalProj !== undefined) next.totalProj = totalProj;
  if (typeof slate === "string" && slate !== "") next.slate = slate;
  if (typeof mode === "string" && mode !== "") next.mode = mode;
  if (tag === null) delete next.tag;
  else if (typeof tag === "string" && tag !== "") next.tag = tag;
  if (label !== undefined) {
    delete next.tag; // the label replaces the letter (upgrade C item L3)
    if (label === null) delete next.label;
    else next.label = label;
  }
  if (typeof topAt === "string" && topAt !== "") next.topAt = topAt;
  if ([name, slots, salaryUsed, totalProj, slate, mode, tag, label, topAt].some((v) => v !== undefined))
    next.updatedAt = new Date().toISOString();
  return next;
}

export function lineupModeOf(lineup) {
  return lineup?.mode === "cash" ? "cash" : "gpp";
}

// Optional saved-lineup letter `tag`, Adam's stable handle (PROJECT.md Part 4 Entries, Adam 2026-10-17; the plan file
// data/findings/entries-fill-plan-2026-10-17.md item 7a): "A" to "Z", then "AA" to "ZZ". Omitted stays omitted; null
// means no letter (a PUT clears it with null).
export const LINEUP_TAG_MESSAGE = "tag must be one or two capital letters, A to Z or AA to ZZ";
export function validateLineupTag(value) {
  if (value === undefined || value === null) return { tag: value };
  if (typeof value === "string" && /^[A-Z]{1,2}$/.test(value)) return { tag: value };
  return { error: LINEUP_TAG_MESSAGE };
}

/** Pure: one letter per week and slate (same source): every OTHER lineup on lineup `id`'s slate (no slate = "main")
 *  holding its tag loses it, so a write that gives `id` a letter moves it. A new array; the input is never mutated. */
export function releaseLineupTag(lineups, id) {
  const owner = lineups.find((l) => l?.id === id);
  if (typeof owner?.tag !== "string" || owner.tag === "") return [...lineups];
  const slate = owner.slate || "main";
  return lineups.map((l) => {
    if (l.id === id || l.tag !== owner.tag || (l.slate || "main") !== slate) return l;
    const { tag, ...rest } = l;
    return rest;
  });
}

/**
 * Optional `slate` (the Optimizer counts saved lineups per slate): "main" or a loaded second slate's key (D57),
 * looked up in `secondSlates`. Omitted means none is recorded, as for every lineup saved before the field existed.
 * Returns {lineupSlate, lineupSecondSlate} (lineupSlate undefined when omitted; lineupSecondSlate null unless a
 * second slate) or {error}.
 */
export function findLineupSlate(slate, secondSlates) {
  let lineupSlate;
  let lineupSecondSlate = null;
  if (slate !== undefined && slate !== null) {
    if (slate !== "main") {
      lineupSecondSlate = typeof slate === "string" ? (secondSlates.find((s) => s.key === slate) ?? null) : null;
      if (!lineupSecondSlate) {
        return { error: `There is no second slate called ${JSON.stringify(slate)} for the loaded week.` };
      }
    }
    lineupSlate = slate;
  }
  return { lineupSlate, lineupSecondSlate };
}

/**
 * The saved snapshot of validated `slots` (from validateLineupSlots), each player looked up in `rowById` (every
 * board row by string id). A lineup saved to a second slate must have every known player in its games. Returns
 * {error} or {slots, salaryUsed, totalProj}; totalProj is null when any slot has no projection.
 */
export function buildLineupSnapshot(slots, rowById, lineupSecondSlate) {
  if (lineupSecondSlate) {
    const games = new Set(lineupSecondSlate.gameIds);
    const outside = slots.map((s) => rowById.get(s.playerId)).filter((r) => r && !games.has(r.gameId));
    if (outside.length) {
      return {
        error: `${outside.map((r) => r.name).join(", ")} ${outside.length === 1 ? "is" : "are"} not in the ${lineupSecondSlate.label} games, so this lineup cannot be saved to that slate.`,
      };
    }
  }
  const snapshotSlots = [];
  for (const item of slots) {
    const row = rowById.get(item.playerId);
    if (!row) return { error: `unknown playerId ${item.playerId}` };
    snapshotSlots.push({
      slot: item.slot,
      playerId: item.playerId,
      name: row.name,
      team: row.team ?? null,
      pos: row.pos ?? null,
      salary: row.salary ?? null,
      proj: row.proj ?? null,
      own: row.own ?? null,
    });
  }
  const salaryUsed = snapshotSlots.reduce((sum, s) => sum + (s.salary ?? 0), 0);
  // G62: a slot with no projection makes the total unknown (null), never a sum with that slot counted as 0.
  const totalProj = snapshotSlots.every((s) => typeof s.proj === "number" && Number.isFinite(s.proj))
    ? snapshotSlots.reduce((sum, s) => sum + s.proj, 0)
    : null;
  return { slots: snapshotSlots, salaryUsed, totalProj };
}
