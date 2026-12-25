// Showdown Build and Save on the public site (DECISIONS.md D71, D39): POST /api/showdown/<key>/lineup/optimize and
// POST/GET/DELETE /api/showdown/<key>/lineups done in the visitor's browser on the published showdown board.
// tools/publish.mjs copies this file to out/js/site-showdown.js and the engine, unchanged, to out/server/ (the same
// relative paths as here). site-src/showdown-api.js (published as js/showdown/api.js) calls it.
//
// Lineups saved here live only in this browser (this device), one localStorage entry per showdown, never sent anywhere
// and never merged into the app's saved lineups (those stay baked and read-only). Browser storage can be missing,
// switched off or full, and reading it can throw: every access is guarded (site-lineups.js readKey/writeKey), a read
// that fails is "no device lineups", a write that fails is a plain refusal. `storage` is passed in (the page's
// localStorage, or a test double); null means unavailable.
//
// The checks and the saved snapshot are the routes' own (server/showdown/lineup-checks.js, server/lineups/validate.js),
// so the app and the site refuse with the same messages and save the same snapshot.
//
// The lineup meter, its swaps and the Showdown Optimizer (RULES.md D71: the site does everything the app does; D82: the
// field model) are the routes' own answers too: server/showdown/meter-answer.js meterAnswer, server/showdown/swaps.js
// swapsAnswer and server/showdown/generate-answer.js generateAnswer, run on the baked board with the field curves baked
// beside it (baked/showdown-field/curves.json, read by server/showdown/field-curves-core.js as the app reads its file).
import { optimizeShowdown } from "../server/lineup/showdown.js?v=e8ed415464";
import { generateShowdownLineups } from "../server/lineup/showdown-multi.js?v=e8ed415464";
import { lineupRows } from "../server/showdown/lineup-rows.js?v=e8ed415464";
import {
  validateOptimizeBody,
  validateShowdownSlots,
  buildShowdownSnapshot,
  staleModeError,
  WEEK_UNKNOWN_MESSAGE,
  BUILD_OPTIONS,
  PROJECTION_CHANGED_CODE,
  figuresChangedError,
  showdownPersonIndex,
  showdownLineupKey,
} from "../server/showdown/lineup-checks.js?v=e8ed415464";
import { DUPLICATE_CODE, findDuplicate, duplicateMessage } from "../server/lineups/duplicate.js?v=e8ed415464";
import { meterAnswer, validateMeterBody, halvesOf, zFor } from "../server/showdown/meter-answer.js?v=e8ed415464";
import { swapsAnswer } from "../server/showdown/swaps.js?v=e8ed415464";
import { gppHintAnswer } from "../server/showdown/gpp-hint.js?v=e8ed415464"; // the GPP hint's answer, the app route's own copy (D71)
import { gppFillAnswer } from "../server/showdown/gpp-fill.js?v=e8ed415464"; // GPP fill the rest's answer, the app route's own copy (D71)
import {
  generateBodyCheck,
  generateAnswer,
  generateRun,
  WEEK_UNKNOWN_SAVED_NOTE,
} from "../server/showdown/generate-answer.js?v=e8ed415464";
import {
  curvesFromText,
  curvesMissingSentence,
  curvesUnreadableSentence,
} from "../server/showdown/field-curves-core.js?v=e8ed415464";
import {
  trackedShapesFromText,
  shapesMissingSentence,
  shapesUnreadableSentence,
  gppRunFrom,
} from "../server/showdown/gpp-shapes-core.js?v=e8ed415464"; // the GPP build mode's shapes, checked and read as the app's route does (D71)
import { gppEngineArgs } from "../server/showdown/gpp-copies.js?v=e8ed415464"; // the copies dial, built as the app's build worker builds it
import { envelope, errorBody } from "./site-generate.js?v=e8ed415464";
import { createWorkerRunner, endedSiteResult } from "./site-worker.js?v=e8ed415464";
import { validateLineupName, validateLineupBuild, validateLineupMode } from "../server/lineups/validate.js?v=e8ed415464";
import {
  pageStorage,
  readKey,
  writeKey,
  sortedNewestFirst,
  nextLineupName,
  makeDeviceId,
  DEVICE_ID_PREFIX,
  STORAGE_UNAVAILABLE_MESSAGE,
} from "./site-lineups.js?v=e8ed415464";

export const SHOWDOWN_STORAGE_PREFIX = "nfldfs-site-showdown-lineups:";
// Handed on so site-src/showdown-api.js, which is published one folder deeper, needs only one import to rewrite.
export { pageStorage };
export { sitePull } from "./site-pull.js?v=e8ed415464"; // the Showdown header's Pull now shares classic's runner; showdown-api.js may import only this file
export { spotDeviceList } from "./site-lineups.js?v=e8ed415464"; // NBA parity batch 12: a game's spots, by the route's own rules
// The visitor's stars, notes, typed Proj and Own and bumps for one game, kept in this browser and laid over the baked board (round 4, item 7; site-overrides.js).
export { showdownBoardWithEdits, putShowdownEdits, resetAllShowdownEdits, modesWithEdits } from "./site-overrides.js?v=e8ed415464";
// The GPP and Cash tabs' own typed numbers (optimizer standard Part F): the routes' tab reading, handed on for site-src/showdown-api.js.
export { readTab, tabOfMode, SHOWDOWN_TABS } from "../server/showdown/override-tabs.js?v=e8ed415464";
// The visitor's source choices for a game (D71, Monday 11-09 orders item 6; site-sd-sources.js): the game's board made again for them, handed on for the same one import.
export {
  loadEngine,
  visitorBoard,
  modesFor,
  hasVisitorChoice,
  statusNeedsEngine,
  sourcesEpoch,
  sdSourcesKey,
  NOT_APPLIED_SENTENCE,
} from "./site-sd-sources.js?v=e8ed415464";
// The Showdown Entries tab and a device lineup's letter (D71; site-entries.js), handed on for the same one import.
export { getJson, FRESH_FETCH, versionedUrl, publishStamp } from "./site-fetch.js?v=e8ed415464"; // Part 4 item 7
export {
  showdownSlateOf,
  hasCashLineup,
  listShowdownEntries,
  uploadShowdownEntries,
  exportShowdownEntries,
  tagShowdownDeviceLineup,
} from "./site-entries.js?v=e8ed415464";

/** The storage key for one showdown (its key looks like 2026-w03-ATLGB). */
export function showdownStorageKey(key) {
  return `${SHOWDOWN_STORAGE_PREFIX}${key}`;
}

// The route's response envelope (server.js envelope / errorBody): the one copy, in site-generate.js; handed on for
// site-src/showdown-api.js.
export { envelope, errorBody };

const WEEK_UNKNOWN = () => errorBody("VALIDATION_ERROR", WEEK_UNKNOWN_MESSAGE);

/** This device's saved lineups of the showdown `key`. Empty when storage is unavailable or unreadable. */
export function readShowdownDeviceLineups(storage, key) {
  return storage ? readKey(storage, showdownStorageKey(key)) : [];
}

/** The app's baked lineups plus this device's, newest first, as GET .../lineups answers. */
export function showdownLineupsResponse(baked, storage, key) {
  if (!baked || baked.ok === false) return baked;
  const app = Array.isArray(baked.lineups) ? baked.lineups : [];
  return { ...baked, lineups: sortedNewestFirst([...app, ...readShowdownDeviceLineups(storage, key)]) };
}

function usableBoard(board) {
  return Boolean(board) && board.ok !== false && Array.isArray(board.rows);
}

/** The answer for a board that cannot be used: its own refusal when it carries one, else the routes' NO_SLATE. */
function noBoardAnswer(board) {
  return board && board.ok === false && board.error
    ? board
    : errorBody("NO_SLATE", "No showdown slate has been uploaded.");
}

// ---- The lineup meter, its swaps and the Showdown Optimizer (RULES.md D71, D82) ----------------------------------------

/** Where the field curves are baked (tools/publish.mjs SHOWDOWN_CURVES_FILE), relative to the page. */
export const BAKED_CURVES_URL = "baked/showdown-field/curves.json";

/**
 * The baked curves file's read, as the app's loadFieldCurves reads its own (server/showdown/field-curves.js): { curves } or
 * { error } with the same sentences. `status` and `text` are the fetch's; `failure` the reason a fetch threw (then no status).
 * A 404 is a missing file (D82: no curves, no copies; never a fall-back to the straight product).
 */
export function bakedCurvesRead({ status = null, text = "", failure = null } = {}) {
  if (failure !== null) return { error: curvesUnreadableSentence(failure) };
  if (status === 404) return { error: curvesMissingSentence() };
  if (!(status >= 200 && status < 300)) return { error: curvesUnreadableSentence(`status ${status}`) };
  return curvesFromText(text);
}

/** Where the GPP build mode's tracked shapes are baked (tools/publish.mjs SHAPES_BAKED_FILE), relative to the page. */
export const BAKED_SHAPES_URL = "baked/showdown-field/gpp-tracked-shapes.json";

/**
 * The baked shapes file's read, as the app's loadTrackedShapes reads its own (server/showdown/gpp-shapes-file.js): { file,
 * dropped } or { error } with the same sentences. Arguments as bakedCurvesRead's; a 404 is a missing file (the build then
 * makes nothing in GPP build mode and says why, never builds without the shapes).
 */
export function bakedShapesRead({ status = null, text = "", failure = null } = {}) {
  if (failure !== null) return { error: shapesUnreadableSentence(failure) };
  if (status === 404) return { error: shapesMissingSentence() };
  if (!(status >= 200 && status < 300)) return { error: shapesUnreadableSentence(`status ${status}`) };
  return trackedShapesFromText(text);
}

/** A route answer (meterAnswer, swapsAnswer, generateAnswer) as the route sends it: its body in the envelope, or the refusal. */
function routeBody(a, board) {
  if (a.log) console.error(a.log.message, a.log.extra);
  return a.ok ? envelope(a.result, { stale: board.stale ?? [] }) : errorBody(a.code, a.message);
}

/** POST .../lineup/meter on the baked board; `curvesRead` is bakedCurvesRead's answer. Returns the route's body. */
export function showdownMeterResponse(board, payload, curvesRead) {
  if (!usableBoard(board)) return noBoardAnswer(board);
  return routeBody(meterAnswer(board, payload, { loadCurves: () => curvesRead }), board);
}

/** POST .../lineup/gpp-hint on the baked GPP board, the app route's answer (server/showdown/gpp-hint.js); `curvesRead` as the
 *  meter's. */
export function showdownGppHintResponse(board, payload, curvesRead) {
  if (!usableBoard(board)) return noBoardAnswer(board);
  return routeBody(gppHintAnswer(board, payload, { loadCurves: () => curvesRead }), board);
}

/** POST .../lineup/gpp-fill on the baked GPP board, the app route's answer (server/showdown/gpp-fill.js); `curvesRead` as the
 *  meter's. */
export function showdownGppFillResponse(board, payload, curvesRead) {
  if (!usableBoard(board)) return noBoardAnswer(board);
  return routeBody(gppFillAnswer(board, payload, { loadCurves: () => curvesRead }), board);
}

/** POST .../lineup/swaps on the baked board, on the meter's halves and field table; `curvesRead` as the meter's. */
export function showdownSwapsResponse(board, payload, curvesRead) {
  if (!usableBoard(board)) return noBoardAnswer(board);
  return routeBody(
    swapsAnswer(board, payload, { loadCurves: () => curvesRead }, { validateMeterBody, halvesOf, zFor }),
    board,
  );
}

/** The site's one note on every Generate answer that counted saved lineups: the app counts its own saved lineups, the site only
 *  this browser's (D69: lineups saved on the site are never merged with the app's), so the answer says which were counted. */
export const SITE_SAVED_NOTE = "Unique vs this browser's saves";

/** The route's own failure answer for a generate that could not run. */
export const SHOWDOWN_GENERATE_FAILED = () => errorBody("LINEUP_GENERATE_FAILED", "Could not make showdown lineups.");
// Another build holds the one place (the Cash tab's quiet Left out build, or a second click): the route's own 409 answer, so the page waits for it and asks once more.
export const SHOWDOWN_GENERATE_BUSY = () =>
  errorBody("GENERATE_BUSY", "Lineups are already being made; try again when that finishes.");

/**
 * POST .../lineup/generate on the baked board: { board, body ({settings, field}), saved (this device's saved lineups of this
 * showdown, counted for minimum unique as the app counts its own; the app's saved lineups are not, D69), curvesRead (as the
 * meter's) }. The body is checked before anything else, as the route does; a made GPP answer carries SITE_SAVED_NOTE among its
 * notes (which saved lineups were counted; Cash counts none, so none there), and a board whose week is unknown counts no saved
 * lineup and says so instead. `onLineup`: the engine's snapshot after each finished lineup (opt-worker.js). `deadline`: epoch ms, only on
 * the page-thread fallback (site-worker.js): the engine ends itself there. `partial`: a build ended
 * early (site-worker.js endedSiteResult), answered in place of a search.
 * Returns the route's body. Runs in opt-worker.js (runShowdownGenerate) or on the page.
 */
/** The refusal for a GPP build mode request whose shapes or copies inputs cannot be had, as the app's route sends it. */
export const GPP_MODE_UNAVAILABLE = (sentence) => errorBody("GPP_MODE_UNAVAILABLE", sentence);

// The GPP build mode (Adam 12-24) runs as the app's route runs it (server/showdown/optimizer-routes.js runGenerate): the
// settings checked first, then, with gppMode on, the tracked shapes (`shapesRead`, bakedShapesRead's answer, asked only for
// such a build) and the field curves made into the engine's copies dial (gpp-copies.js gppEngineArgs, the build worker's
// step); either missing builds nothing and says why.
export function showdownGenerateResponse({
  board,
  body: rawBody,
  saved = [],
  curvesRead = null,
  shapesRead = null,
  onLineup,
  deadline,
  partial,
}) {
  const body = rawBody ?? {};
  if (!usableBoard(board)) return noBoardAnswer(board);
  const checked = generateBodyCheck(body);
  if (checked.error) return errorBody("VALIDATION_ERROR", checked.error);
  const week = board.slate?.week;
  // Cash counts no saved lineup (the engine hands Cash no existing lineups), so its answer carries no saved-lineups note.
  const readSaved = () =>
    Number.isInteger(week)
      ? {
          saved: Array.isArray(saved) ? saved : [],
          ...(body.settings?.mode === "cash" ? {} : { note: SITE_SAVED_NOTE }),
        }
      : { saved: [], note: WEEK_UNKNOWN_SAVED_NOTE };
  const loadCurves = () => curvesRead ?? { error: curvesMissingSentence() };
  let gpp = null;
  if (!partial && generateRun({ board, body, readSaved }).run?.settings?.gppMode) {
    gpp = gppRunFrom(shapesRead ?? { error: shapesMissingSentence() }, loadCurves(), board, checked.field);
    if (gpp.error) return GPP_MODE_UNAVAILABLE(gpp.error);
  }
  const engine = (run) => {
    if (!gpp) return generateShowdownLineups({ ...run, onLineup, deadline });
    if (gpp.note) run.settings.notes.push(gpp.note);
    return generateShowdownLineups({ ...gppEngineArgs({ ...run, gpp: gpp.run }), onLineup, deadline });
  };
  return routeBody(
    generateAnswer({
      board,
      body,
      field: checked.field,
      generate: partial ? () => partial : engine,
      readSaved,
      loadCurves,
    }),
    board,
  );
}

/** showdownGenerateResponse off the page's thread (site-worker.js, opt-worker.js), else on it; .stop() ends a build with what is finished. */
export const runShowdownGenerate = createWorkerRunner({
  kind: "showdown",
  failed: SHOWDOWN_GENERATE_FAILED,
  busy: SHOWDOWN_GENERATE_BUSY,
  label: "showdown generate: failed",
  finish: (args, partial, reason) =>
    showdownGenerateResponse({ ...args, partial: endedSiteResult(partial, reason, args.body?.settings?.count ?? 1) }),
  onPage: (args, deadline) => showdownGenerateResponse({ ...args, deadline }),
});

/**
 * The optimise route's work on the baked board. `payload`: {objective, locks, excludes}; a retired objective builds
 * by projection with the route's objectiveNote (server/showdown/lineup-checks.js). Returns the route's body.
 */
export function showdownOptimizeResponse(board, payload) {
  if (!usableBoard(board)) return noBoardAnswer(board);
  const checked = validateOptimizeBody(payload);
  if (checked.error) return errorBody("VALIDATION_ERROR", checked.error);
  // As the route: an old page's mode, any value, is refused with the reload sentence; every Build reads the board.
  const stale = staleModeError(payload?.mode);
  if (stale) return errorBody("VALIDATION_ERROR", stale);
  try {
    // The app's Build rows (server/showdown/lineup-rows.js, one copy): a revive is set aside while TwoGun is the only projection source.
    const result = optimizeShowdown(lineupRows(board), {
      objective: checked.objective,
      locks: checked.locks,
      excludes: checked.excludes,
    });
    return envelope({ ...result, objectiveNote: checked.objectiveNote }, { stale: board.stale ?? [] });
  } catch (e) {
    console.error("showdown optimize: failed", e);
    return errorBody("LINEUP_OPTIMIZE_FAILED", "Could not build a showdown lineup.");
  }
}

/**
 * POST .../lineups on the baked board: the route's slot, name and snapshot checks, then the lineup is kept in this
 * browser. `bakedLineups`: the app's baked lineups (counted for "Lineup N" and shown with this device's).
 */
export function saveShowdownLineup(storage, key, board, payload, bakedLineups = []) {
  if (!usableBoard(board)) return noBoardAnswer(board);
  if (!Number.isInteger(board.slate?.week)) return WEEK_UNKNOWN();
  const body = payload ?? {};
  const slotsResult = validateShowdownSlots(body.slots);
  if (slotsResult.error) return errorBody("VALIDATION_ERROR", slotsResult.error);
  const nameResult = validateLineupName(body.name);
  if (nameResult.error) return errorBody("VALIDATION_ERROR", nameResult.error);
  const modeResult = validateLineupMode(body.mode);
  if (modeResult.error) return errorBody("VALIDATION_ERROR", modeResult.error);
  // A batch made before this device's edits (a typed number, a ± adjustment) is refused as the app's save refuses it (lineups-routes.js finishBuild): the board's figures key moves with them.
  const pre = validateLineupBuild(body.build, BUILD_OPTIONS);
  if (pre.error) return errorBody("VALIDATION_ERROR", pre.error);
  const changed = figuresChangedError(pre.figuresKey, board.figures?.key ?? null);
  if (changed) return errorBody(PROJECTION_CHANGED_CODE, changed);
  const snapshot = buildShowdownSnapshot(slotsResult.slots, lineupRows(board)); // the app's save rows (lineups-routes.js, D71)
  if (snapshot.error) return errorBody("VALIDATION_ERROR", snapshot.error);
  const device = readShowdownDeviceLineups(storage, key);
  const others = [...bakedLineups, ...device];
  // One saved copy only, Captain-aware, as the route (server/showdown/lineups-routes.js handleLineupsPost): among the app's
  // baked lineups and this device's; nothing is written and the answer names the twin (duplicateOf).
  const personOf = showdownPersonIndex(board.rows);
  const dup = findDuplicate(snapshot.slots, modeResult.mode, null, others, {
    keyOf: (slots) => showdownLineupKey(slots, personOf),
  });
  if (dup) return { ...errorBody(DUPLICATE_CODE, duplicateMessage(dup)), duplicateOf: dup.id };
  const trimmed = (nameResult.name ?? "").trim();
  const entry = {
    id: makeDeviceId(others),
    name: trimmed === "" ? nextLineupName(others) : trimmed,
    savedAt: new Date().toISOString(),
    slots: snapshot.slots,
    salaryUsed: snapshot.salaryUsed,
    totalProj: snapshot.totalProj,
    device: true,
  };
  if (typeof modeResult.mode === "string") entry.mode = modeResult.mode; // as store.js buildLineupEntry: the duplicate check reads it
  if (!storage || !writeKey(storage, showdownStorageKey(key), [entry, ...device])) {
    return errorBody("DEVICE_STORAGE_UNAVAILABLE", STORAGE_UNAVAILABLE_MESSAGE);
  }
  return envelope({ lineup: entry, lineups: sortedNewestFirst([...bakedLineups, entry, ...device]) });
}

/** PUT .../lineups/<id> with a name, on this device's lineups only: {lineups} after the change, or {error: {code, message}}. */
export function renameShowdownDeviceLineup(storage, key, id, name, bakedLineups = []) {
  const nameResult = validateLineupName(name);
  if (nameResult.error) return { error: { code: "VALIDATION_ERROR", message: nameResult.error } };
  const list = storage ? readShowdownDeviceLineups(storage, key) : [];
  if (!list.some((l) => l.id === id)) {
    return {
      error: bakedLineups.some((l) => l.id === id)
        ? { code: "READ_ONLY", message: "App lineups cannot be changed here." }
        : { code: "NOT_FOUND", message: "No saved lineup with that id." },
    };
  }
  const trimmed = (nameResult.name ?? "").trim();
  const next = trimmed === "" ? nextLineupName([...bakedLineups, ...list.filter((l) => l.id !== id)]) : trimmed;
  if (
    !writeKey(
      storage,
      showdownStorageKey(key),
      list.map((l) => (l.id === id ? { ...l, name: next } : l)),
    )
  ) {
    return { error: { code: "DEVICE_STORAGE_UNAVAILABLE", message: STORAGE_UNAVAILABLE_MESSAGE } };
  }
  return { lineups: sortedNewestFirst([...bakedLineups, ...readShowdownDeviceLineups(storage, key)]) };
}

/**
 * Removes the device lineup `id` of the showdown `key`. Returns "deleted", "missing" (no device lineup with that id,
 * which includes every baked app lineup) or "refused" (storage unavailable or the write failed).
 */
export function deleteShowdownDeviceLineup(storage, key, id) {
  if (!storage) return "refused";
  if (typeof id !== "string" || !id.startsWith(DEVICE_ID_PREFIX)) return "missing";
  const list = readShowdownDeviceLineups(storage, key);
  if (!list.some((l) => l.id === id)) return "missing";
  return writeKey(
    storage,
    showdownStorageKey(key),
    list.filter((l) => l.id !== id),
  )
    ? "deleted"
    : "refused";
}
