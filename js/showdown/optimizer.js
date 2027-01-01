// The Showdown Optimizer (Adam 2026-10-19 10:31 PM: sketch A, "start making this go live"; PROJECT.md Part 4 "Showdown Optimizer
// port"): the classic Optimizer's GPP and Cash screen on a Showdown, under the Showdown Optimizer tab beside the one-lineup builder,
// which stays as it is. This file holds the page state (the settings per showdown key, the batch on screen, busy flags), the two
// requests (POST .../lineup/generate here; a built card is saved from the Lineups screen, lineups-screen.js) and the wiring; optimizer-state.js has the
// pure settings and request rules, optimizer-view.js the markup. lineup.js calls syncOptimizer before each draw, puts the pieces
// in its panel and calls wireOptimizer after; the player pool (pool.js) asks poolControls for each row's boxes and buttons.
// Live app only (as the meter): the published site and sample mode have no generate route, so nothing here is drawn there.
import { isSampleMode } from "../api.js?v=f77b144cc6";
import { bumpControlHtml, bumpFigureOnlyHtml, wireBumpButtons, bumpPatch } from "../bump-control.js?v=f77b144cc6"; // Adam 2026-10-22: ± bump on the pool rows' projection (its own column since A1)
import { rowResetPatch } from "../row-reset.js?v=f77b144cc6"; // B12 (round 3): the row's reset
import { resetXHtml } from "../typed-proj.js?v=f77b144cc6";
import { limitsCrossed } from "../limit-cross.js?v=f77b144cc6"; // item 18
import { wireLimitBox, flushOpenLimit, limitRefusals } from "../limit-box.js?v=f77b144cc6"; // A3 (round 4): the pool's Min % and Max % boxes save when they close, as classic's do
import { projEditHtml, ownEditHtml, isTyped, starHtml } from "./pool-edit.js?v=f77b144cc6"; // B2, B3: the star, the typed Proj and Own
import { statusSwitchHtml } from "../status-switch.js?v=f77b144cc6"; // Adam 2026-11-12: In / Out / Auto
import { onSitePage } from "../tabs.js?v=f77b144cc6"; // the one is-site check
import { parsePct } from "../lineup.js?v=f77b144cc6";
import {
  countBelowMin,
  syncCountNote,
  COUNT_MIN_SENTENCE,
  fullLineupText,
  dropStaleFullRefusal,
} from "../lineup-settings.js?v=f77b144cc6";
import { toggleMustHave, nextSides, bulkUids, filterBarHtml, noLineupHtml } from "../lineup-filter.js?v=f77b144cc6";
import { defaultExpState, nextExpSort, cleanExpState } from "../lineup-exposure.js?v=f77b144cc6"; // A10: the one exposure table's sort and Seat filter
import { rememberedExp, saveExp } from "./view-memory.js?v=f77b144cc6"; // A9: kept per game in the browser's one memory
const persistExp = () => saveExp(opt.key, opt.exp);
import { getShowdowns, supports, stopShowdownLineupGenerate, canStopShowdownLineupGenerate } from "./api.js?v=f77b144cc6"; // supports: D71, what the public site implements
import { afterBuildingDelay, goSitsBelow, stopFailure } from "../lineup-stop.js?v=f77b144cc6";
import { createNoticeController } from "../build-notice.js?v=f77b144cc6"; // A15: `Building...`, `Build finished.` and a failure under the filter bar while the Make row is off screen
import { answerTone } from "../row-message.js?v=f77b144cc6";
import { resyncMeterExcludes, resyncMeterFrontier } from "./lineup-meter.js?v=f77b144cc6";
import { resyncSwapsExcludes } from "./lineup-swaps.js?v=f77b144cc6";
import { requestFailureText } from "./read-json.js?v=f77b144cc6"; // the one JSON reader (🔵 866b0ce B3, B4)
import {
  postShowdownGenerate,
  putShowdownOverrides,
  deleteShowdownOverrides,
  resultsFromAnswer,
  savedKeysOf,
  saveBody,
} from "./optimizer-requests.js?v=f77b144cc6"; // the requests and plain shapes, moved out in round 4
import * as S from "./optimizer-state.js?v=f77b144cc6";
import * as V from "./optimizer-view.js?v=f77b144cc6";
import { newTabs, tabName, bindTabFields } from "./optimizer-tabs.js?v=f77b144cc6"; // each tab's own batch and messages
import { keepBuild, newestKept, savedKeySet, isSaved } from "./lineups-store.js?v=f77b144cc6"; // the Lineups tab's kept builds: a finished build goes there, not onto this screen
import { openLineupsRecent } from "./lineups-nav.js?v=f77b144cc6";
import { markBuilt, unseenCount } from "../new-lineups.js?v=f77b144cc6";
import { wireStacks, stacksProblem, openFold, closeSettingsFold } from "./stacks-view.js?v=f77b144cc6";
import { wireRules, markBuildRulesOff, sdRulesUi } from "./rules-view.js?v=f77b144cc6"; // the group limits and if-then rules (Adam 8:22 PM 12-24)
import { addToRuleHtml, toggleQuickMan, showQuickForm } from "../lineup-if-rules.js?v=f77b144cc6";
import { repaintFillHolder } from "./gpp-fill.js?v=f77b144cc6"; // a stack change empties a Fill the rest panel asked under the old stacks
import { clearStaleHints } from "./gpp-hint.js?v=f77b144cc6"; // and the hint lines // the Stacks block (Adam 8:25 PM 12-24)

const browserStorage = () => window.localStorage;
const BUSY_TEXT = "Lineups are already being made; try again when that finishes.";

const opt = {
  key: null, // the showdown these settings and this batch belong to
  ks: S.defaultKeyState(), // {mode, variancePos, gpp, cash} for opt.key (variancePos: the Variance % boxes, the one GPP-only setting for the showdown), mirrored to localStorage on every change
  tabs: newTabs(), // each tab's batch, messages and filter (optimizer-tabs.js); results, doneNote, error, errorTone, formError, saveError, saveTone, mustHave and mustHaveNames below are the tab on screen's
  generating: false,
  buildingShown: false, // the build has run a second, so the screen says so (lineup-stop.js)
  buildingBelow: false, // the Make button sits on its own line under the summary, so the build keeps that layout
  stopping: false, // Stop was pressed and the build is ending: the button reads "Stopping..." (lineup-stop.js)
  stopError: "", // the sentence under Stop when the server did not hear it (optimizer standard D18)
  saving: false,
  exp: defaultExpState("seats"), // the one exposure table's sort and Seat filter {col, dir, filter} (lineup-exposure.js, A10); kept in the browser
};
bindTabFields(opt);
let seq = 0;
let storage = browserStorage;
let listShowdowns = () => getShowdowns(); // GET /api/showdown, the loaded showdowns (B11)

/** Test hook: the page state, a storage stand-in and a stand-in for the loaded-showdowns read. */
export function optimizerState() {
  return opt;
}
export function setOptimizerStorage(getStorage, list = null) {
  storage = getStorage;
  if (list) listShowdowns = list;
}

/** True on the live app, and on the published site once it implements the generate route (D71, Adam 4:48 PM 2026-10-29: anything on the local site is on the public site); sample mode has none. */
export function optimizerLive() {
  if (typeof window === "undefined") return false;
  if (onSitePage()) return supports("generate");
  return !isSampleMode();
}

const modeState = () => opt.ks[opt.ks.mode];

/** The tab ("gpp" or "cash") whose board showdown `key` shows (optimizer standard Part F: each tab its own typed numbers): the remembered mode; GPP off the live app. */
export function optimizerTabFor(key) {
  if (!optimizerLive()) return "gpp";
  return tabName(key === opt.key ? opt.ks.mode : S.readKeyState(storage, key).mode);
}

// view.js's gate on a GPP | Cash click: `apply()` switches the mode (false when it already is that tab) and the gate redraws on that tab's board, once it has it.
let tabSwitchGate = null;
export function setTabSwitchGate(fn) {
  tabSwitchGate = typeof fn === "function" ? fn : null;
}

/** The men `mode` (the one on screen by default) keeps out of a Build (candidate ids), for every meter (🔵 866b0ce B1): its excludes, and its NO
 *  men that Build would exclude (not locked, included or seated), so "best possible" is the one figure the batch cards are measured against
 *  (tester F23: the cards read 78.3 and the rating box 79.0). None off the live app. */
export function optimizerExcludes(mode = opt.ks.mode) {
  if (!optimizerLive()) return [];
  const ms = opt.ks[mode];
  const { personOf } = S.boardIndex(servedBoard);
  const person = (id) => personOf.get(String(id)) ?? String(id);
  const held = new Set([...ms.locks, ...ms.includes, ...seatedNow(servedBoard)].map(person));
  const no = (ms.no ?? []).map(String).filter((id) => personOf.has(id) && !held.has(person(id)));
  return [...new Set([...ms.excludes, ...no])];
}
let servedBoard = null; // the board last drawn (syncOptimizer), for the ids above

// The game's saved lineups (lineups-screen.js registers the reader), so the Build row can say how many unsaved lineups a Build replaces.
let savedSource = () => null;
export function setSavedSource(fn) {
  savedSource = typeof fn === "function" ? fn : () => null;
}
/** How many lineups of the kept build of this tab's mode are not saved (a Build replaces that build; tester F10). */
function unsavedKept(board) {
  const newest = newestKept(opt.key, opt.ks.mode);
  if (!newest) return 0;
  const { personOf } = S.boardIndex(board ?? servedBoard);
  const saved = savedKeySet(savedSource() ?? [], opt.ks.mode, personOf);
  return newest.lineups.filter((l) => !isSaved(l, saved, personOf)).length;
}

/** The ids the swaps never offer as a swap-in: the mode's excludes and its NO men (FLEX ids, each the man), since a swap-in is
 *  a man picked for him and NO keeps a man out of every pick Build makes on its own. A NO man already placed stays placed: the
 *  swaps leave the lineup's own men alone. A NO id not on `board` is left out here (the swaps route refuses an exclude off the
 *  board, and a man not on it cannot be offered anyway). None off the live app. */
export function swapExcludes(board) {
  if (!optimizerLive()) return [];
  const ids = new Set((board?.rows ?? []).map((r) => String(r.id)));
  const no = (modeState().no ?? []).map(String).filter((id) => ids.has(id));
  return [...new Set([...modeState().excludes, ...no])];
}

/** The locks of the mode on screen as the builder's seats see them (A18, D3): {cpt: Set of person ids locked as Captain, flex: Set locked in FLEX}. Empty off the live app. */
export function optimizerLocks(board) {
  const out = { cpt: new Set(), flex: new Set() };
  if (!optimizerLive()) return out;
  const { candOf } = S.boardIndex(board);
  for (const id of modeState().locks) {
    const c = candOf.get(id);
    if (c) (c.role === "CPT" ? out.cpt : out.flex).add(c.person);
  }
  return out;
}

/** Whether his lock in that seat, in the tab on screen, is what put him in the lineup (Unlock then takes him out). */
export const seatedByLock = (row, kind) => optimizerLive() && S.lockSeatedHim(modeState(), row, kind);

/** Records for the tab on screen that his lock in that seat is what put him there (a stored lock given its seat back, seats.js). */
export function noteSeatedByLock(row, kind) {
  if (optimizerLive()) setModeState(S.noteLockSeat(modeState(), row, kind, true));
}

/** The man left a seat (his slot was clicked, Unlock): his lock in that seat goes with him, in the tab on screen only (each tab has its own seats and locks; the other tab's are never touched), as classic's removeSlot drops it. */
export function releaseSeatLock(row, kind) {
  if (!optimizerLive() || !row) return;
  const id = kind === "cpt" ? (row.cptId == null ? null : String(row.cptId)) : String(row.id);
  if (id === null || !modeState().locks.includes(id)) return;
  setModeState({ ...modeState(), locks: modeState().locks.filter((x) => x !== id) });
}

/** A Load: a lock of the tab on screen stays when the loaded lineup holds that man in the same seat (`cpt` his person id, `flex` theirs); the others go. Returns the released, [{person, role}], so the Load can say them. */
export function releaseLocksNotIn(board, cpt, flex) {
  if (!optimizerLive()) return [];
  const { candOf } = S.boardIndex(board);
  const released = [];
  const locks = modeState().locks.filter((id) => {
    const c = candOf.get(id);
    if (!c || (c.role === "CPT" ? c.person === cpt : flex.includes(c.person))) return true;
    released.push({ person: c.person, role: c.role });
    return false;
  });
  if (released.length) setModeState({ ...modeState(), locks });
  return released;
}

/** Clear all replaces the whole lineup: every lock of the tab on screen goes (none is left pointing at a seat that is not his any more); the other tab's lineup and locks stay. */
export function releaseAllLocks() {
  if (!optimizerLive()) return;
  if (!modeState().locks.length) return;
  setModeState({ ...modeState(), locks: [] });
}

// The men in the builder's seats, as candidate ids (the Captain by his Captain id): seats.js registers the reader, so the Optimizer can hold them in a Build and say so (item 11)
// without importing the builder.
let seatedSource = () => [];
export function setSeatedSource(fn) {
  seatedSource = typeof fn === "function" ? fn : () => [];
}
export const seatedNow = (board) => (optimizerLive() ? seatedSource(board) : []);

// The Cash tab's quiet Left out build (left-out-panel.js registers it, as seats.js does setSeatedSource): its pending ask is cancelled and the promise of one in flight
// is handed back (true once it has ended, false when none was out), so a Build waits for it rather than meeting "Lineups are already being made" (Part F).
let quietBuild = async () => false;
export function setQuietBuildHook(fn) {
  quietBuild = typeof fn === "function" ? fn : async () => false;
}
let buildFinished = () => {}; // Adam 11-27 (NBA parity batch 4): view.js's Clear filters, run once a sent Make for the game on screen has ended, never on a pre-flight refusal
export const setBuildFinishedHook = (fn) => {
  buildFinished = typeof fn === "function" ? fn : () => {};
};

function persist() {
  if (opt.key) S.writeKeyState(storage, opt.key, opt.ks);
}

function setModeState(next) {
  const lockSeated = (next.lockSeated ?? []).filter((id) => next.locks.includes(id)); // a released lock leaves nothing behind, so a blank game still reads as untouched (opt-sync-core.js isUntouched)
  opt.ks = { ...opt.ks, [opt.ks.mode]: { ...next, lockSeated } };
  persist();
}

/** Empties the "only lineups with" list: a new batch, another showdown or the Clear button (classic lineup.js clearMustHave). */
function clearMustHave() {
  opt.mustHave = [];
  opt.mustHaveNames = {};
  opt.without = []; // NBA parity batch 1 (rules repo 1:17 PM 11-29): Clear all, a new batch and another showdown clear the Without side too
}

/** The uids of the lineups on screen: all of them, or only those holding every chosen man and none of the Without men (classic shownNewUids); Save all and
 *  Discard all act on these only. */
function shownUids() {
  return bulkUids(opt.results?.lineups ?? [], opt.mustHave, S.sdPlayersOf, opt.without, S.sdPersonsOf);
}

/** Before each draw: another showdown loads its own settings and drops the last one's batch; ids gone from the board are dropped. */
export function syncOptimizer(key, board) {
  servedBoard = board;
  if (key !== opt.key) {
    opt.key = key;
    opt.ks = key ? S.readKeyState(storage, key) : S.defaultKeyState();
    opt.exp = cleanExpState(key ? rememberedExp(key) : null, "seats"); // A9: the exposure table's sort and Seat filter of this game
    opt.tabs = newTabs(); // both tabs' batches, messages and filters are the last showdown's
    buildNotice.reset(); // what the last build left under the filter bar belongs to the game it was made for
  }
  if ((board?.rows ?? []).length)
    opt.ks = {
      ...opt.ks,
      gpp: S.pruneToBoard(opt.ks.gpp, board, "gpp"),
      cash: S.pruneToBoard(opt.ks.cash, board, "cash"),
    };
  if (!prunedStorage && key && key !== pruneFailedFor && optimizerLive()) {
    prunedStorage = true;
    pruneGoneShowdowns(key).catch((e) => {
      prunedStorage = false; // the list could not be read: storage stays as it is and the next showdown switch tries again
      pruneFailedFor = key;
      if (typeof console !== "undefined")
        console.warn("Showdown Optimizer: the loaded showdowns could not be read to tidy saved settings", e);
    });
  }
}

let prunedStorage = false; // the stored settings are tidied once per page view (🔵 866b0ce B11)
let pruneFailedFor = null; // the showdown whose tidy read failed: no retry on its redraws, only after a switch

/**
 * Drops the stored settings of showdowns no longer loaded (🔵 866b0ce B11: nfldfs.sdOptimizer.v1 kept every key forever). The
 * loaded list is GET /api/showdown's; an answer that is refused, unreadable or empty is "unknown", so nothing is dropped (a cold
 * read is never "none loaded"); the showdown on screen is always kept. Resolves to the keys dropped. `list` is a test stand-in.
 */
export async function pruneGoneShowdowns(currentKey, list = listShowdowns) {
  const data = await list();
  const keys =
    data && data.ok !== false && Array.isArray(data.showdowns)
      ? data.showdowns.map((s) => s?.key).filter((k) => typeof k === "string" && k)
      : [];
  if (!keys.length) return [];
  return S.dropStoredKeysExcept(storage, [...keys, currentKey].filter(Boolean));
}

// ---------- the request ----------
// The generate and overrides requests, the batch kept from an answer and the saved-lineup helpers are optimizer-requests.js's (moved there in round 4); every name is still exported from here.
export {
  postShowdownGenerate,
  putShowdownOverrides,
  deleteShowdownOverrides,
  resultsFromAnswer,
  savedKeysOf,
  saveBody,
};

/** The mode and working lineup a full-lineup refusal is about. */
const fullKeyNow = (board) => JSON.stringify([opt.ks.mode, seatedNow(board)]);

/** Before each draw (lineup.js): a full-lineup refusal about another lineup or mode goes, with its notice. */
export function dropFullRefusal(board) {
  if (dropStaleFullRefusal(opt.tabs, 6, fullKeyNow(board))) buildNotice.reset();
}

async function doGenerate(ctx) {
  if (opt.generating || opt.saving) return;
  flushOpenLimit(); // a Min % or Max % box still open is read as a click away reads it, before the request is made (A3)
  const refused = opt.ks.mode === "gpp" ? limitRefusals().filter((r) => r.selector.startsWith("[data-sd-cap")) : []; // a text a box refused (this press's blur included) is not silently built around: the Build stops and names him; Cash has no Min % / Max % boxes, so a GPP box's refusal never stops a Cash build
  noticeCtx = ctx;
  if (refused.length) {
    opt.formError = refused[0].sentence;
    ctx.commit();
    buildNotice.finish({ error: opt.formError, tone: "warn" }); // a refusal says so where he pressed, even from far down
    return;
  }
  const mode = opt.ks.mode;
  const seated = seatedNow(ctx.board); // the men in the seats are held as classic holds its slots (item 11)
  const held = S.heldCandidates(modeState(), seated);
  opt.formError = countBelowMin(modeState().count)
    ? COUNT_MIN_SENTENCE
    : held.length >= 6
      ? fullLineupText(6)
      : (S.capProblem(modeState(), mode, ctx.board, held) ??
        S.teamLimitProblem(modeState(), ctx.board) ??
        S.varianceProblem(opt.ks.variancePos, mode) ??
        S.maxOwnProblem(modeState(), mode) ??
        S.gppModeProblem(modeState(), mode) ??
        stacksProblem(modeState().stacks)); // item 18: a count below 1 is said, not made into 1; R88: a bad Max total own blocks it; a bad GPP build mode dial too
  if (held.length >= 6) opt.fullKey = fullKeyNow(ctx.board);
  if (opt.formError) {
    if (held.length >= 6) opt.doneNote = false; // the last build's Show lineups button would read as this press's result
    ctx.commit();
    buildNotice.finish({ error: opt.formError, tone: "warn" });
    return;
  }
  const sent = S.buildGenerateBody(modeState(), mode, ctx.board, seated, opt.ks.variancePos); // no boardMode: the server builds on this game's served board
  const madeFor = opt.key;
  closeSettingsFold(); // D70; a refused Build (above) leaves it open, so the box it names stays in view
  opt.generating = true;
  opt.stopping = false;
  opt.stopError = "";
  opt.error = null;
  opt.saveError = null;
  opt.doneNote = false;
  noticeCtx = ctx;
  buildNotice.reset(); // the last build's notice goes when the next one starts
  ctx.commit();
  const cancelShow = afterBuildingDelay(() => {
    if (!opt.generating) return;
    opt.buildingBelow = goSitsBelow(
      ctx.container?.querySelector("#sd-opt-go-btn"),
      ctx.container?.querySelector("#sd-opt-summary"),
    );
    opt.buildingShown = true;
    ctx.commit();
  });
  let stale = false;
  const tabNow = () => opt.tabs[tabName(mode)]; // the tab this build was made on, looked up after the await: leaving the game and coming back replaces opt.tabs, and the answer belongs to the tabs of the game on screen
  try {
    const post = () => (ctx.post ?? postShowdownGenerate)(madeFor, sent);
    const waited = await quietBuild(); // the quiet Left out build ends first (its next ask waits for this Build: opt.generating)
    let data = await post();
    if (data?.error?.code === "GENERATE_BUSY" && (waited || (await quietBuild()))) data = await post(); // a quiet one still held the place: once more, after it
    // Another showdown on screen now: nothing of this answer is kept, but the screen is still redrawn below so its Make button
    // is live again and "Finding the best lineups" goes (🔵 866b0ce B2).
    stale = opt.key !== madeFor;
    const good = Boolean(data) && data.ok !== false && !data.error;
    const answered = good ? resultsFromAnswer(data, sent, seq, ctx.board ?? null) : null;
    if (answered?.lineups.length) markBuilt(answered.buildId); // NEW until the Lineups tab draws it
    if (answered) keepBuild(madeFor, answered); // the Lineups tab keeps it, per game, even when he has left the game (the tabs below are touched only when he has not); a build with no lineups keeps nothing
    if (!stale && !good) {
      const busy = data?.error?.code === "GENERATE_BUSY";
      tabNow().error = busy ? data.error.message || BUSY_TEXT : (data?.error?.message ?? "Could not make lineups.");
      tabNow().errorTone = answerTone(data?.error?.code); // a refusal (bad settings, a build already running) is amber; a build that failed outright is red
    } else if (!stale) {
      markBuildRulesOff(sent, data); // the rules this Build switched off as impossible, marked on their headers
      tabNow().results = answered;
      tabNow().mustHave = []; // a new batch starts unfiltered (D77)
      tabNow().mustHaveNames = {};
      tabNow().without = [];
      seq += answered.lineups.length;
    }
  } catch (e) {
    stale = opt.key !== madeFor;
    if (!stale) {
      tabNow().error = requestFailureText(e); // a non-JSON answer reads "The server's answer could not be read (status N)." (B3)
      tabNow().errorTone = "error";
    }
  } finally {
    cancelShow();
    opt.generating = false;
    opt.stopping = false;
    opt.stopError = "";
    opt.buildingShown = false;
  }
  // A15: the page does not move by itself (the batch sits below the pool). The Build row says `Build finished.` with a link to the results; with the button off screen the notice under the filter
  // bar says it where he is looking (build-notice.js).
  const made = !stale && Boolean(tabNow().results) && !tabNow().error;
  if (!stale) tabNow().doneNote = made;
  ctx.commit();
  if (stale || opt.ks.mode !== mode)
    buildNotice.finish({ built: false, error: "" }); // another game or the other tab is on screen now: its notice is not this build's (the batch waits on its own tab)
  else
    buildNotice.finish({
      built: made,
      error: tabNow().error ?? "",
      tone: tabNow().errorTone === "warn" ? "warn" : "error",
    });
  if (!stale) buildFinished(); // Adam 11-27 (NBA parity batch 4): the view filters come off; another game on screen gets nothing
  // A Build does not move him, on either slate: the Lineups tab says NEW (new-lineups.js) and the button under Build opens it.
}

// The filter bar covers the page's top only while it is stuck there; on an iPad the Optimizer is drawn above it, so a bar still lower down the
// page would make a Build button in plain view count as off screen, and the banner repeated the Build row's own line (Adam 12-24).
const filterBarBottom = () => {
  if (typeof document === "undefined") return 0;
  const bar = document.getElementById?.("sd-filterbar");
  const r = bar?.getBoundingClientRect?.();
  if (!r) return 0;
  if (typeof getComputedStyle === "function") {
    const cs = getComputedStyle(bar);
    if (typeof cs?.position === "string" && cs.position !== "sticky" && cs.position !== "fixed") return 0;
    const stuckAt = Number.parseFloat(cs.top);
    if (Number.isFinite(stuckAt) && r.top > stuckAt + 1) return 0; // not stuck: it covers nothing above it
  }
  return r.bottom ?? 0;
};

let noticeCtx = null; // the panel's hands (container, commit) the notice looks things up through; set at each wiring and each Make
/** Showdown's notice under the filter bar (build-notice.js): its Make button and batch, and the Stop it shares with the Make row. */
const buildNotice = createNoticeController({
  noticeEl: () => (typeof document === "undefined" ? null : (document.getElementById?.("sd-build-notice") ?? null)),
  barBottom: filterBarBottom,
  buildButton: () => noticeCtx?.container?.querySelector?.("#sd-opt-go-btn"),
  resultsEl: () => noticeCtx?.container?.querySelector?.("#sd-opt-results"),
  building: () =>
    opt.generating && opt.buildingShown
      ? { canStop: canStopShowdownLineupGenerate(), stopping: opt.stopping, stopError: opt.stopError }
      : null,
  jumpResults: () => jumpToResults(noticeCtx?.container),
  jumpBuild: () => {
    try {
      noticeCtx?.container?.querySelector?.(".sd-opt-go")?.scrollIntoView?.({ block: "center", behavior: "smooth" });
    } catch (e) {
      console.warn("Show Build row: the row could not be scrolled into view", e); // a convenience only; the row is on the page either way
    }
  },
  stop: () => doStop(noticeCtx),
});

/** After every draw of the panel: the notice follows the state and where the Make row is (lineup.js calls it); and what the last build left goes when the game changes (syncOptimizer). */
export const refreshBuildNotice = () => buildNotice.refresh();

/** Stop (D15, D18): the Make row's button and the notice's do the same thing. */
async function doStop(ctx) {
  if (opt.stopping || !ctx) return;
  opt.stopping = true; // the button reads "Stopping..." until the build's own answer ends it (D15)
  opt.stopError = "";
  ctx.commit();
  let failure = "";
  try {
    failure = stopFailure({ data: await (ctx.stop ?? stopShowdownLineupGenerate)() });
  } catch (e) {
    console.error("showdown generate: the Stop was not heard", e); // the build runs on to its answer
    failure = stopFailure({ thrown: true });
  }
  if (failure && opt.generating) {
    opt.stopping = false; // Stop is pressable again; the line under it says why (D18)
    opt.stopError = failure;
    ctx.commit();
  }
}

/** Brings the batch into view below the sticky filter bar (the notice's link, and the link beside the Build button). */
function jumpToResults(container) {
  try {
    container?.querySelector?.("#sd-opt-results")?.scrollIntoView?.({ block: "start", behavior: "smooth" });
  } catch (e) {
    console.warn("Show results: the results could not be scrolled into view", e); // a convenience only; the results are on the page either way
  }
}

// ---------- the pieces lineup.js draws ----------

const showing = () => opt.generating && opt.buildingShown; // a build under a second shows nothing (lineup-stop.js); doGenerate itself refuses a second click
const busy = () => opt.generating || opt.saving;

const bandView = (board) => ({
  mode: opt.ks.mode,
  ms: modeState(),
  variancePos: opt.ks.variancePos,
  board,
  error: opt.error,
  errorTone: opt.errorTone,
  formError: opt.formError,
  seated: seatedNow(board),
});

/** The Optimizer band's head (title, GPP | Cash switch, refusal sentences), at the top of the left column; "" off the live app. */
export function optimizerBandHeadHtml(board) {
  if (!optimizerLive()) return "";
  return V.bandHeadHtml(bandView(board));
}

/** The Optimizer band's Pool and Build boxes, under the build status line and above the Make row (Adam 2026-10-20: the six slots
 *  and the meter come first); "" off the live app. */
export function optimizerBandBoxesHtml(board) {
  if (!optimizerLive()) return "";
  return V.bandBoxesHtml(bandView(board));
}

export function optimizerCountRowHtml(board) {
  if (!optimizerLive()) return "";
  return V.countRowHtml(bandView(board));
}

/** The Make row (the summary and Make N lineups), at the top of the panel beside Lineups to make; "" off the live app.
 *  `board`: the served board (its reading names the cash basis, its rows whether Median can be built). */
export function optimizerGoRowHtml(board) {
  if (!optimizerLive()) return "";
  const n = S.requestCount(modeState().count, opt.ks.mode);
  return V.goRowHtml({
    summary: S.summaryText(modeState(), opt.ks.mode, board, opt.ks.variancePos),
    words: "Build",
    generating: showing(),
    busy: showing() || opt.saving,
    formError: opt.formError,
    canStop: canStopShowdownLineupGenerate(),
    below: opt.buildingBelow,
    stopping: opt.stopping,
    stopError: opt.stopError,
    done: opt.doneNote && Boolean(opt.results),
    built: newestKept(opt.key, opt.ks.mode)?.lineups.length ?? 0,
    fresh: unseenCount([newestKept(opt.key, opt.ks.mode)]),
    replaces: showing() ? 0 : unsavedKept(board),
  });
}

/** Where the batch's cards used to be drawn: now one button, `N lineups built: open Lineups` (N = the newest kept build of this tab's mode), and, for a build that made nothing, its sentence and notes; the cards are on the Lineups tab
 *  (lineups-screen.js). "" off the live app. */
export function optimizerResultsBlockHtml() {
  if (!optimizerLive()) return "";
  const newest = newestKept(opt.key, opt.ks.mode);
  return V.openLineupsHtml({
    results: opt.results,
    generating: showing(),
    built: newest ? newest.lineups.length : 0,
    fresh: unseenCount([newest]),
    done: opt.doneNote && Boolean(opt.results) && !showing(),
  });
}

/** Puts the GPP or Cash tab on screen (a Load from the Lineups tab goes to the lineup's own mode tab). */
export function setOptimizerMode(mode) {
  const next = mode === "cash" ? "cash" : "gpp";
  if (next === opt.ks.mode) return;
  opt.ks = { ...opt.ks, mode: next }; // as the GPP | Cash tabs' click: each tab keeps its own settings, lineup and messages
  persist();
  buildNotice.reset();
  tabSwitchGate?.(next, () => true, true); // Part F: that tab's own board (its typed numbers) comes on screen with it; the mode has already switched (view.js)
}

/** The generated lineup `uid` of the batch on screen (a result card's Load), or null. */
export function resultLineup(uid) {
  return opt.results?.lineups.find((l) => l.uid === uid) ?? null;
}

/**
 * The Saved half of the "only lineups with" filter (D77, Adam 2026-10-11: "this should work with new or saved"): what the saved section
 * (lineup-saved.js savedLineupsSectionHtml) needs to filter its cards by opt.mustHave, to draw the Captain and FLEX exposure tables over
 * the cards shown (no Min / Max marks, they belong to a batch) and the chips bar with Clear (the batch's own bar can be far above). null off the
 * live app, where the section is drawn without any of it. A saved slot may carry a man's FLEX id or his Captain id, so each is read as
 * his person id (boardIndex), and his ownership is the board's current figure for the role, the snapshot's when he left the board.
 */
export function optimizerSavedFilter(board) {
  if (!optimizerLive()) return null;
  const { personOf, rowOf } = S.boardIndex(board);
  const viewOf = (l) => ({
    slots: (l?.slots ?? []).map((s) => {
      const personId = personOf.get(String(s.playerId)) ?? String(s.playerId);
      const row = rowOf.get(personId);
      const cpt = String(s.slot ?? "").toUpperCase() === "CPT";
      return {
        slot: s.slot,
        personId,
        name: row?.name ?? s.name,
        own: row ? ((cpt ? row.ownCpt : row.ownFlex) ?? null) : (s.own ?? null),
      };
    }),
  });
  const chosen = opt.mustHave;
  const out = opt.without; // NBA parity batch 1: the Without men's person keys
  const chipOf = (key) => ({ key, name: opt.mustHaveNames[key] ?? key });
  return {
    mustHave: chosen,
    without: out,
    playersOf: (l) => S.sdPlayersOf(viewOf(l)),
    withoutOf: (l) => S.sdPersonsOf(viewOf(l)),
    exposureHtml: (shown, of) =>
      V.exposureHtml(
        shown.map(viewOf),
        board,
        opt.exp,
        null,
        {
          isChosen: (key) => chosen.includes(String(key)),
          isWithout: (key) => out.includes(String(key)),
          without: out,
          names: opt.mustHaveNames,
        },
        of,
        "saved",
      ),
    barHtml: (shown, total) => filterBarHtml(chosen.map(chipOf), shown, total, null, out.map(chipOf)), // the batch's bar again: it can be screens above
    noMatchHtml: noLineupHtml(
      chosen.map((k) => chipOf(k).name),
      out.map((k) => chipOf(k).name),
    ),
    noMatchText: V.NO_MATCH_TEXT,
  };
}

const SITE_BUMP_TITLE = "The ± bump runs in the app";

/** The ± pair in the pool's thumbs column (`isCpt`: the Captain list's): live in the app; on the public site, where the PUT has no
 *  stand-in (supports("overrides") is false), the pair keeps its place disabled with a plain sentence (D71, as classic's lineup-view.js
 *  draws it with no bump writer); "" off the live screen (sample mode). */
export function poolThumbsHtml(row, isCpt, canSave = supports("overrides")) {
  if (!optimizerLive()) return "";
  const kind = isCpt ? "cpt" : null;
  return canSave
    ? bumpControlHtml(row, { kind })
    : bumpControlHtml(row, { enabled: false, kind, title: SITE_BUMP_TITLE });
}

/** The projection figure of a pool row with the bump's tint and hover (the thumbs have their own column, A1), as the typed-Proj editor (B3: click to type; the Captain list's
 *  CPT Proj stores the number over 1.5 under his FLEX id, pool-edit.js); null off the live screen, where the pool draws its own figure. */
export function poolBumpHtml(row, proj, isCpt) {
  if (!optimizerLive()) return null;
  // B12 (round 3): the row's reset x beside the figure, for a man who has a typed number or a bump; the public site cannot write overrides, so it has no editor and no x there (D71).
  const canWrite = supports("overrides");
  return `${projEditHtml(row, isCpt, bumpFigureOnlyHtml(row, proj, { kind: isCpt ? "cpt" : null }), canWrite)}${canWrite ? resetXHtml(row, "proj") : ""}`; // the classic pool's x and words (typed-proj.js)
}

/** The Own / CPT Own figure of a pool row as the typed-Own editor (B3), with the row's reset x beside a typed one; null off the live screen. */
export function poolOwnHtml(row, own, isCpt, text) {
  if (!optimizerLive()) return null;
  const canWrite = supports("overrides");
  return `${ownEditHtml(row, isCpt, text, canWrite)}${canWrite && isTyped(row, "own", isCpt ? "cpt" : "flex") ? resetXHtml(row, "own") : ""}`;
}

/**
 * What the one player pool (pool.js setPoolControls; Adam 2026-10-26, the Rankings table as the pool) asks for each row: the rows it
 * lists, the Min % / Max % heads and boxes of each role, each role's lock and exclude and the In button, the row's look
 * and the projection cell's ± bump. Off the live app every answer is the pool's own (its rows, nothing added).
 */
export const poolControls = {
  live: () => optimizerLive(),
  mode: () => opt.ks.mode, // GPP or Cash: the Columns list is remembered per mode (A17)
  // The Columns keys the pool can draw beyond its figures (columns.js SHOWDOWN_COLUMNS): none off the live app; Min % and Max % in GPP; the Captain's own lock and exclude on the FLEX list (C21).
  available: (tab) =>
    optimizerLive()
      ? [
          "star",
          "thumbs",
          "in",
          "lock",
          "no",
          "exclude",
          ...(opt.ks.mode === "gpp"
            ? ["min_pct", "max_pct", ...(tab === "flex" ? ["cpt_min_pct", "cpt_max_pct"] : [])]
            : []),
          ...(tab === "flex" ? ["captain"] : []),
        ]
      : [],
  rows: (all, shown) => (optimizerLive() ? V.poolRows(all, shown, modeState(), "All") : shown), // locked, included and excluded men stay listed so they can be undone; the filter bar's position chip applies after (pool.js)
  capCell: (row, kind, which) =>
    optimizerLive() ? V.poolCapCell(row, kind, which, modeState(), opt.ks.mode, parsePct) : "",
  capValue: (row, kind, which) => {
    const box = `${kind === "cpt" ? "cpt" : "flex"}${which === "min" ? "Min" : "Max"}`;
    const pct = parsePct(modeState()[box]?.[String(row.id)]);
    return optimizerLive() && !Number.isNaN(pct) ? pct : null;
  },
  button: (row, kind, action) => (optimizerLive() ? V.poolButtonHtml(row, kind, action, modeState()) : ""), // "lock", "include" (In: the same for both roles) or "exclude"
  // Excluded from every lineup dims the row (a Captain-only exclude leaves the row as it is: he can still be FLEX); a lock is the icon beside the name, not a tint (C20).
  rowClass: (row, tab) => (optimizerLive() ? V.poolRowClass(row, tab === "cpt" ? "cpt" : "flex", modeState()) : ""), // C21: a man excluded as Captain dims on the Captain list as a FLEX-excluded man does on FLEX
  lockIcon: (row) => (optimizerLive() ? V.poolLockIconHtml(row, modeState()) : ""),
  addRule: (row) => (optimizerLive() && opt.ks.mode !== "cash" ? addToRuleHtml(sdRulesUi, row.id) : ""), // beside the name; Cash has no rules
  marked: (row, which) => optimizerLive() && V.poolMarked(row, which, modeState()), // the filter bar's Locked chip narrows the pool to these men; "locked" and "included" keep an Out man In on the In / Out / All switch (pool.js poolOutIds)
  excluded: (row, tab) => optimizerLive() && S.excludeState(modeState(), row, tab === "cpt" ? "cpt" : "flex").on, // A18: an excluded man's row on that list is greyed (seat-picker.js)
  thumbs: (row, isCpt = false) => poolThumbsHtml(row, isCpt), // the ± pair (Adam 2026-10-22), in its own column; one pair per man moves both his figures
  projCell: (row, proj, isCpt = false) => poolBumpHtml(row, proj, isCpt), // the Proj figure (FLEX tab) or the CPT proj figure (Captain tab) with the bump's tint
  ownCell: (row, own, isCpt = false, text = "") => poolOwnHtml(row, own, isCpt, text), // B3: the Own figure as the typed-Own editor
  canType: () => optimizerLive() && supports("overrides"), // B3: a projection can be typed here (the app), so the greyed row's reason can offer it (seat-picker.js)
  starCell: (row) => (optimizerLive() ? starHtml(row, supports("overrides")) : ""), // B2: the star; on the site a published star shows, read only
  statusTag: (row, tag) => (optimizerLive() ? statusSwitchHtml(row, tag, { canWrite: supports("overrides") }) : null), // Adam 2026-11-12: the badge as his In / Out / Auto switch (pool-edit.js wires it)
  readTab: () => S.readPoolTab(storage), // the pool's Captain | FLEX tab, kept in the browser on the site too (D71)
  writeTab: (tab) => S.writePoolTab(storage, tab),
};

// ---------- wiring ----------

/** Puts the summary (which names the count) and the included / locked line back after a box changed, without a redraw (focus stays). */
function refreshLines(container, board) {
  const summary = container.querySelector("#sd-opt-summary");
  if (summary) summary.title = S.summaryText(modeState(), opt.ks.mode, board, opt.ks.variancePos); // item 7: the hover only
  const info = container.querySelector("#sd-opt-lockinfo");
  if (info) {
    const text = S.statusLineText(modeState(), board, seatedNow(board));
    info.textContent = text;
    info.title = text; // one line, cut with an ellipsis: the full list is the hover
    info.classList.toggle("is-empty", !text); // the line keeps its room when empty (A15)
  }
  resyncMeterFrontier(); // every edit of the tab's rules comes here: the meter map's frontier is asked again only if they moved
}

function clearFormError(container) {
  if (!opt.formError) return;
  opt.formError = null;
  container.querySelector(".sd-opt-head .opt-form-error")?.remove();
  container.querySelector(".sd-opt-go .opt-form-error-footer")?.remove();
}

/** A press on a lock, In, exclude or NO control for a man's role: the pool row's buttons and the player card's (card-controls.js). */
export function pressPoolControl(action, row, kind, ctx) {
  const ms = modeState();
  const next = S.poolOptNext(action, ms, row, kind, ctx.board); // lock, In, exclude, and NO and its chip's clear all (NBA parity batch 2 item 1)
  if (next === ms) return;
  if (action === "lock" && ctx.onLock) {
    // D3 (round 3 fixes): Lock seats him in that seat by the click's rules; a man who cannot sit is not locked, and the message is beside his row. Unlock takes him out only
    // when the Lock is what put him in the lineup, so who was in it is read before the press.
    const locking = !S.isLocked(ms, row, kind);
    const seats = seatedNow(ctx.board);
    const wasSeated = seats.includes(String(row.id)) || (row.cptId != null && seats.includes(String(row.cptId)));
    const taken = ctx.onLock(row, kind, locking);
    if (taken) setModeState(locking ? S.noteLockSeat(next, row, kind, !wasSeated) : next);
    ctx.commit();
    return;
  }
  setModeState(next);
  ctx.repaintPool();
  refreshLines(ctx.container, ctx.board);
  if (next.excludes !== ms.excludes || next.no !== ms.no) resyncMeterExcludes(optimizerExcludes()); // the builder's meter re-measures against the same best as the batch (B1)
  if (next.excludes !== ms.excludes || next.no !== ms.no) resyncSwapsExcludes(swapExcludes(ctx.board)); // after the meter: an excluded or NO man is no longer offered as a swap
}

/** `Add to a rule` pressed on a pool row or the player card: he goes into the short form or comes out, and the form is opened and drawn. */
export function pressAddToRule(id, ctx) {
  toggleQuickMan(sdRulesUi, String(id));
  openFold("settings");
  openFold("rules");
  ctx.commit();
  showQuickForm(sdRulesUi);
}

/** One Min % or Max % text (`field` flexMin, flexMax, cptMin or cptMax) into the tab's settings; "" removes the limit. */
function writeCap(field, id, text) {
  const ms = modeState();
  const map = { ...(ms[field] ?? {}) };
  if (text === "") delete map[id];
  else map[id] = text;
  setModeState({ ...ms, [field]: map });
}

/** The same write from the player card, with the pool, the lines and a Build's refusal brought up to date. */
export function saveCapFromCard(field, id, text, ctx) {
  writeCap(field, id, text);
  clearFormError(ctx.container);
  refreshLines(ctx.container, ctx.board);
  ctx.repaintPool();
}

/**
 * Wires the pool's row controls (called as the pool is drawn or repainted). `ctx` = {container, board, repaintPool(),
 * boardWrite(send, label)}: a lock, In or exclude click changes this mode's settings, saves them and repaints the pool and the lines
 * in place; a ± press (Adam 2026-10-22) sends the new steps through ctx.boardWrite, view.js's applier of an answered board.
 */
export function wirePoolControls(listEl, ctx) {
  if (!optimizerLive()) return;
  const rowOf = (id) => (ctx.board?.rows ?? []).find((r) => String(r.id) === String(id));
  wireBumpButtons(listEl, {
    rowOf,
    onBump: (id, steps) =>
      ctx.boardWrite?.(
        (key, tab) => putShowdownOverrides(key, bumpPatch(id, steps), undefined, tab),
        "the projection bump",
      ),
  }); // true once taken, false when refused; on the tab on screen (Part F)
  listEl.querySelectorAll("[data-action='row-reset']").forEach((btn) => {
    // B12: clears his typed numbers and bump; a refusal is said beside his row, in red
    btn.addEventListener("click", async () => {
      const row = rowOf(btn.dataset.id);
      if (!row || btn.disabled) return;
      btn.disabled = true;
      const taken = await ctx.boardWrite?.(
        (key, tab) => putShowdownOverrides(key, rowResetPatch(row), undefined, tab),
        "the reset",
      );
      if (!taken) ctx.rowError?.(row.id, "The reset was not saved. The message above says why.");
    });
  });
  listEl.querySelectorAll("[data-action='add-to-rule']").forEach((btn) => {
    btn.addEventListener("click", () => pressAddToRule(btn.dataset.id, ctx));
  });
  listEl.querySelectorAll("[data-sd-opt]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const row = rowOf(btn.dataset.id);
      if (!row) return;
      pressPoolControl(btn.dataset.sdOpt, row, btn.dataset.kind === "cpt" ? "cpt" : "flex", ctx);
    });
  });
  // The Min % and Max % boxes (A3, round 4; limit-box.js, the box classic's pool uses): typing changes nothing until the box closes. Enter or a click away saves (an emptied box
  // removes the limit, B10), Esc puts the old text back, the hint sits under the open box, and a text that is not a percent keeps the box open on Enter and says `Not saved` on a
  // click away. A Build started while one is open reads it (doGenerate), and a redraw carries the open box into the new one (lineup.js).
  listEl.querySelectorAll("[data-sd-cap]").forEach((el) => {
    const field = el.dataset.sdCap;
    const id = el.dataset.id;
    const seat = field.startsWith("cpt") ? "cpt" : "flex";
    const crossedNow = () =>
      limitsCrossed(modeState()[`${seat}Min`]?.[id] ?? "", modeState()[`${seat}Max`]?.[id] ?? "", parsePct);
    let wasCrossed = crossedNow();
    wireLimitBox(el, {
      selector: V.capSelector(field, id),
      // The sentence a refused text leaves (held, drawn beside the box, and stopping a Build): it names the man, the box and the old limit that stays.
      refusalText: (typed) =>
        `${rowOf(id)?.name ?? "A player"}'s ${field.endsWith("Min") ? "Min %" : "Max %"} (${field.startsWith("cpt") ? "Captain" : "FLEX"}) was not saved: "${String(typed).trim()}" is not a percent from 0 to 100, so his old limit stays. Fix the box or clear it.`,
      doc: typeof document === "undefined" ? null : document,
      parse: parsePct,
      save: (text) => {
        wasCrossed = crossedNow();
        writeCap(field, id, text);
      },
      afterSave: () => {
        clearFormError(ctx.container);
        refreshLines(ctx.container, ctx.board);
        if (crossedNow() !== wasCrossed) ctx.repaintPool?.(); // item 18: the row's `Min is above Max` appears or goes (an open box is carried through the repaint)
      },
    });
  });
}

function wireBand(root, ctx) {
  root.querySelectorAll("[data-opt-mode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const next = btn.dataset.optMode === "cash" ? "cash" : "gpp";
      if (next === opt.ks.mode) return;
      const apply = () => {
        if (next === opt.ks.mode) return false;
        opt.ks = { ...opt.ks, mode: next }; // each tab keeps its own settings, lineup, batch and messages (optimizer-tabs.js, tab-seats.js): nothing is cleared here
        persist();
        buildNotice.reset(); // the notice under the filter bar is the last build's, which may be the other tab's
        return true;
      };
      if (tabSwitchGate)
        tabSwitchGate(next, apply); // Part F: the tab shows its own board's typed numbers (view.js)
      else if (apply()) ctx.commit();
    });
  });
  // The Variance % boxes (GPP tab only; one setting for the showdown, kept with it): a typed percent per position, 0 to 100 (blank or 0 sends nothing). No redraw while typing.
  root.querySelectorAll("[data-sd-var]").forEach((box) => {
    box.addEventListener("input", () => {
      const before = S.varianceProblem(opt.ks.variancePos, "gpp");
      opt.ks = { ...opt.ks, variancePos: { ...opt.ks.variancePos, [box.dataset.sdVar]: box.value } };
      persist();
      box.classList.toggle("invalid", Number.isNaN(parsePct(box.value))); // marked while it is not a percent from 0 to 100
      // A refusal the boxes made follows them: it names the box still wrong, or goes once every box reads.
      const now = S.varianceProblem(opt.ks.variancePos, "gpp");
      if (before && opt.formError === before && !now) clearFormError(ctx.container);
      else if (before && opt.formError === before) {
        opt.formError = now;
        for (const sel of [".sd-opt-head .opt-form-error", ".sd-opt-go .opt-form-error-footer"]) {
          const shown = ctx.container.querySelector(sel);
          if (shown) shown.textContent = now;
        }
      }
      refreshLines(ctx.container, ctx.board); // the summary beside Build names the variance only while it will be sent
    });
  });
  for (const [sel, field] of [
    ["#sd-opt-count", "count"],
    ["#sd-opt-min-unique", "minUnique"],
  ]) {
    const el = root.querySelector(sel);
    el?.addEventListener("input", () => {
      setModeState({ ...modeState(), [field]: el.value });
      if (field === "count") {
        syncCountNote(el, S.MAX_COUNT); // `Minimum 1` beside the box while it is below 1, else `Maximum 150`
        const goBtn = ctx.container.querySelector("#sd-opt-go-btn");
        if (goBtn && !opt.generating) {
          const n = S.requestCount(el.value, opt.ks.mode);
          goBtn.textContent = "Build";
        } // the button names the count the box holds, as classic's
        if (opt.formError === COUNT_MIN_SENTENCE && !countBelowMin(el.value)) clearFormError(ctx.container);
      }
      refreshLines(ctx.container, ctx.board);
    });
  }
  // The team limits grid (Adam 2:07 PM 12-24): each box kept as typed with this mode's settings, no redraw so Tab goes on to the
  // next box; marked while it is not a number it can use; the line under the grid says why the limits cannot be built, and a
  // refusal they made goes once they can. An older single Max per team is written into both teams' boxes on the first typing.
  root.querySelectorAll("[data-sd-team]").forEach((box) => {
    box.addEventListener("input", () => {
      const before = S.teamLimitProblem(modeState(), ctx.board);
      const ms = S.foldLegacyMax(modeState(), ctx.board);
      const field = box.dataset.sdTeamOp === "min" ? "teamMin" : "teamMax";
      const next = { ...(ms[field] ?? {}) };
      if (box.value.trim() === "") delete next[box.dataset.sdTeam];
      else next[box.dataset.sdTeam] = box.value;
      setModeState({ ...ms, [field]: next });
      box.classList.toggle("invalid", S.teamBoxBad(box.value, box.dataset.sdTeamOp));
      const now = S.teamLimitProblem(modeState(), ctx.board);
      const msg = ctx.container.querySelector("#sd-opt-team-msg");
      if (msg) msg.textContent = now ?? "";
      if (before && opt.formError === before && !now) clearFormError(ctx.container);
      refreshLines(ctx.container, ctx.board);
    });
  });
  // R88 Max total own (GPP tab only): kept as typed with this mode's settings, no redraw; marked while it is not a percent from 0 to 600; a refusal it made goes once it reads.
  const ownBox = root.querySelector("#sd-opt-max-total-own");
  ownBox?.addEventListener("input", () => {
    const before = S.maxOwnProblem(modeState(), "gpp");
    setModeState({ ...modeState(), maxTotalOwn: ownBox.value });
    const now = S.maxOwnProblem(modeState(), "gpp");
    ownBox.classList.toggle("invalid", now !== null);
    if (before && opt.formError === before && !now) clearFormError(ctx.container);
    refreshLines(ctx.container, ctx.board); // the summary beside Build names the limit only while it will be sent
  });
  // The GPP build mode (GPP tab only): the switch redraws the panel (its dials show only while on); a dial is kept as typed,
  // marked while it is not a number it can use, and a refusal it made goes once it reads.
  root.querySelectorAll("[data-sd-gpp-mode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const on = btn.dataset.sdGppMode === "on";
      if (Boolean(modeState().gppOn) === on) return;
      setModeState({ ...modeState(), gppOn: on });
      if (!on && opt.formError === S.gppModeProblem({ ...modeState(), gppOn: true }, "gpp")) opt.formError = null;
      ctx.commit();
    });
  });
  // The Fast build (GPP tab only, Adam 2:25 PM 12-26): Exact or Fast, kept with this mode's settings; the redraw marks the pressed one.
  root.querySelectorAll("[data-sd-fast]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const fast = btn.dataset.sdFast === "fast";
      if ((modeState().fast === true) === fast) return;
      setModeState({ ...modeState(), fast });
      ctx.commit();
    });
  });
  for (const [sel, field] of [
    ["#sd-opt-gpp-within", "gppWithin"],
    ["#sd-opt-gpp-copies", "gppCopies"],
  ]) {
    const box = root.querySelector(sel);
    box?.addEventListener("input", () => {
      const before = S.gppModeProblem(modeState(), "gpp");
      setModeState({ ...modeState(), [field]: box.value });
      const bad =
        field === "gppWithin" ? Number.isNaN(S.parseGppWithin(box.value)) : Number.isNaN(S.parseGppCopies(box.value));
      box.classList.toggle("invalid", bad);
      const now = S.gppModeProblem(modeState(), "gpp");
      if (before && opt.formError === before && !now) clearFormError(ctx.container);
      refreshLines(ctx.container, ctx.board);
    });
  }
  root.querySelectorAll("[data-sd-objective]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (modeState().objective === btn.dataset.sdObjective) return;
      setModeState({ ...modeState(), objective: btn.dataset.sdObjective });
      ctx.commit();
    });
  });
  // A stack box out of range blocks Build (stacksProblem above); a refusal it made goes once it reads, and the swaps ask again
  // with the new stacks (lineup-swaps.js reads them per request); a Fill the rest panel and the hint lines asked under the old
  // stacks are emptied in place, so no Load is left that would break the new ones.
  wireStacks(root, {
    get: modeState,
    set: setModeState,
    refresh: (before) => {
      if (before && opt.formError === before && !stacksProblem(modeState().stacks)) clearFormError(ctx.container);
      refreshLines(ctx.container, ctx.board);
      resyncSwapsExcludes(swapExcludes(ctx.board));
      repaintFillHolder();
      clearStaleHints();
    },
  });
}

/** A10: a header of the one exposure table sorts it and a `Seat` chip filters it, on the batch's table and the saved section's alike: one state (opt.exp) shared by both, so a click redraws the panel and both
 *  show the new order, arrow and filter. */
function wireExposureSort(container, ctx) {
  const scope = ".sd-opt-results .opt-exposure, #sd-saved-lineups .opt-exposure";
  container.querySelectorAll(scope).forEach((table) => {
    table.querySelectorAll("[data-action='opt-exp-sort']").forEach((th) => {
      th.addEventListener("click", () => {
        opt.exp = nextExpSort(opt.exp, th.dataset.col, "seats");
        persistExp();
        ctx.commit();
      });
    });
    table.querySelectorAll("[data-action='opt-exp-filter']").forEach((btn) => {
      btn.addEventListener("click", () => {
        opt.exp = { ...opt.exp, filter: btn.dataset.filter };
        persistExp();
        ctx.commit();
      });
    });
  });
}

/** Adam 2026-10-11 (D77): a man's name in an exposure table adds him to the "only lineups with" list or takes him out; the key is
 *  role-aware, so the Captain table's row means him as Captain and the FLEX table's him at FLEX. A chip's × takes one out; Clear
 *  empties the list. Page-only; redraws through ctx.commit(). `root` = the element whose buttons to wire. */
function wirePickButtons(root, ctx) {
  root.querySelectorAll("[data-action='opt-pick']").forEach((btn) => {
    btn.addEventListener("click", () => {
      const key = btn.dataset.pickId;
      if (!key) return;
      if (!opt.mustHave.includes(key)) opt.mustHaveNames[key] = S.pickChipName(key, btn.dataset.pickName);
      const next = nextSides({ ids: opt.mustHave, without: opt.without }, "held", key, S.sdSameMan); // a man is never on both sides
      opt.mustHave = next.ids;
      opt.without = next.without;
      ctx.commit();
    });
  });
  // NBA parity batch 1 (rules repo 1:17 PM 11-29): `w/o` is by person (any seat); its chip carries his plain name.
  root.querySelectorAll("[data-action='opt-without']").forEach((btn) => {
    btn.addEventListener("click", () => {
      const key = btn.dataset.pickId;
      if (!key) return;
      if (!opt.without.includes(key)) opt.mustHaveNames[key] = btn.dataset.pickName || key;
      const next = nextSides({ ids: opt.mustHave, without: opt.without }, "without", key, S.sdSameMan);
      opt.mustHave = next.ids;
      opt.without = next.without;
      ctx.commit();
    });
  });
  root.querySelectorAll("[data-action='opt-pick-remove']").forEach((btn) => {
    btn.addEventListener("click", () => {
      opt.mustHave = toggleMustHave(opt.mustHave, btn.dataset.pickKey);
      ctx.commit();
    });
  });
  root.querySelectorAll("[data-action='opt-without-remove']").forEach((btn) => {
    btn.addEventListener("click", () => {
      opt.without = toggleMustHave(opt.without, btn.dataset.pickKey);
      ctx.commit();
    });
  });
  root.querySelectorAll("[data-action='opt-pick-clear']").forEach((btn) => {
    // the batch's bar and the saved section's
    btn.addEventListener("click", () => {
      clearMustHave();
      ctx.commit();
    });
  });
}

/**
 * Wires the band, the Make row and the batch. `ctx` = {container, board, key, commit(), getSaved(), setSaved(list),
 * repaintPool(), and for tests post(key, body) / save(key, body) / stop() in place of the three requests}.
 */
export function wireOptimizer(ctx) {
  if (!optimizerLive()) return;
  noticeCtx = ctx;
  const c = ctx.container;
  for (const id of ["#sd-opt-head", "#sd-opt-count-row", "#sd-opt-panel"]) {
    const piece = c.querySelector(id);
    if (piece) wireBand(piece, ctx);
  }
  c.querySelector("#sd-opt-go-btn")?.addEventListener("click", () => doGenerate(ctx));
  c.querySelector("#sd-opt-stop-btn")?.addEventListener("click", () => doStop(ctx));
  // The Build row's Show results after a build, or the one button where the cards were: Lineups, on Recently generated; the line beside the Build button has done its job.
  c.querySelector("[data-action='sd-open-lineups']")?.addEventListener("click", () => {
    opt.doneNote = false;
    openLineupsRecent();
  });
  c.querySelectorAll("[data-sd-opt-load]").forEach((btn) =>
    btn.addEventListener("click", () => ctx.loadResult?.(btn.dataset.sdOptLoad)),
  ); // A13: the card's six men into the builder's seats (lineup.js)
  c.querySelectorAll("[data-sd-opt-discard]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (!opt.results) return;
      opt.results = { ...opt.results, lineups: opt.results.lineups.filter((l) => l.uid !== btn.dataset.sdOptDiscard) };
      ctx.commit();
    });
  });
  c.querySelector("[data-sd-opt-discard-all]")?.addEventListener("click", () => {
    if ((opt.mustHave.length || opt.without.length) && opt.results) {
      // Filtered: discard only the lineups shown; the hidden ones stay untouched (Adam 2026-10-11, classic's rule).
      const gone = new Set(shownUids());
      opt.results = { ...opt.results, lineups: opt.results.lineups.filter((l) => !gone.has(l.uid)) };
    } else {
      opt.results = null;
      opt.saveError = null;
    }
    ctx.commit();
  });
  wirePickButtons(c, ctx); // the whole panel: the batch's tables and chips bar and the saved section's (D77)
  wireExposureSort(c, ctx);
  // The group limits and if-then rules (Adam 8:22 PM 12-24): each edit kept with this tab's settings and the panel redrawn; the swaps ask again, and a Fill the rest
  // panel and the hint lines asked under the old rules are emptied in place, as for the stacks.
  wireRules(c, {
    get: modeState,
    set: setModeState,
    board: () => ctx.board,
    mode: () => opt.ks.mode,
    commit: () => ctx.commit(),
    changed: () => {
      resyncSwapsExcludes(swapExcludes(ctx.board));
      repaintFillHolder();
      clearStaleHints();
    },
  });
}

/** Test hook: run Make with a context of stand-ins. */
export const testHooks = { doGenerate };
