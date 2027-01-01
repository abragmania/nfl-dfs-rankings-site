// Showdown Lineup Builder tab (D39/D40, brief): one Captain slot and five FLEX (any position including
// kicker and defence, both teams required), salary remaining, Save working lineup and the saved-lineups list against
// /api/showdown/<key>/lineups (same request/response shapes as classic's lineup routes — see
// public/js/lineup.js, which this module mirrors in structure). The pool rows' lock / In / exclude buttons belong to
// the Showdown Optimizer (./optimizer.js, Adam 2026-10-19) and drive its one Build (optimizer standard A13, round 3: the old one-lineup Build, which ignored
// locks and excludes and replaced the placed men, is folded into it). The Optimizer's band heads the left column, its Build row ends it, and its batch is
// drawn full width below both columns, above the saved lineups.
import { getShowdownLineups, postShowdownLineup, deleteShowdownLineup } from "./api.js?v=389ab45633";
import {
  poolHtml,
  poolVisibleRows,
  paintPool,
  wirePool,
  setPoolControls,
  POOL_PICK_SKIP,
  followCaptainPick,
  poolMarksLive,
  poolViewFor,
  poolOutIds,
} from "./pool.js?v=389ab45633";
import { watchPoolMoves } from "../toast.js?v=389ab45633"; // NBA parity batch 5: the `Moved to Out` / `Moved to In` toast // the one player pool, the Rankings table with both roles on each row (Adam 2026-10-26)
import { wirePick, wirePickRows, SLOT_PICK_SKIP } from "../pick-rows.js?v=389ab45633"; // click-to-pick, the one wiring classic's Optimizer shares (D81)
// The Showdown Optimizer (Adam 2026-10-19, sketch A): its band over the builder, its Make row under it, its batch full width below, its controls on the pool rows.
import {
  syncOptimizer,
  optimizerState,
  optimizerLive,
  optimizerBandHeadHtml,
  optimizerBandBoxesHtml,
  optimizerCountRowHtml,
  optimizerGoRowHtml,
  optimizerResultsBlockHtml,
  optimizerExcludes,
  swapExcludes,
  releaseLocksNotIn,
  releaseSeatLock,
  setOptimizerMode,
  poolControls,
  wirePoolControls,
  wireOptimizer,
  refreshBuildNotice,
  optimizerTabFor,
  dropFullRefusal,
} from "./optimizer.js?v=389ab45633";
import { closeSettingsFold } from "./stacks-view.js?v=389ab45633";
import { findKept, newestKept, onKeptChange } from "./lineups-store.js?v=389ab45633"; // the Lineups tab's kept builds: a built card's Load reads its lineup from here
import { gameTileHtml } from "./game-tile.js?v=389ab45633"; // an iPad shows the game's line at the panel's head: the filter bar has no room for it in two rows
import { openShowdownTabKey } from "./lineups-nav.js?v=389ab45633"; // a Load goes back to the Optimizer tab, where the working lineup is
import { lineupModeOf } from "../lineup-cash.js?v=389ab45633";
import { loadModeSwitch } from "./lineups-load-mode.js?v=389ab45633";
import { wirePoolEdits, takePoolEdit, restorePoolEdit } from "./pool-edit.js?v=389ab45633"; // B2, B3: the star, the typed Proj and Own
import { editCtxFor, rowErrorIn } from "./pool-edit-ctx.js?v=389ab45633"; // what those cells write through, and a row's red message
import {
  takeOpenLimit,
  restoreOpenLimit,
  limitRefusals,
  dropOlderLimitRefusals,
  noteLimitPress,
} from "../limit-box.js?v=389ab45633"; // A3: the pool's Min % and Max % boxes survive a redraw; a refused text is held
import { handBuild } from "../lineup-builds.js?v=389ab45633";
import { panelOnlyText } from "../row-message.js?v=389ab45633";
import { statusBlockHtml, messageRowShown as messageRowShownIn, BUILD_STATUS_ID } from "./lineup-status.js?v=389ab45633"; // A14: the status block and the click's message beside its pool row
import { requestFailureText } from "./read-json.js?v=389ab45633";
import { lineupHeadHtml, saveRowHtml } from "./lineup-look.js?v=389ab45633"; // the working lineup's head and the Save row, the classic panel's (2026-11-13)
import { slotsHtml as slotsMarkup, repaintSlots } from "./lineup-slots.js?v=389ab45633"; // the six slots' markup and figure repaint (Adam 2026-10-21 Q3 option A split)
export { slotPlayerHtml } from "./lineup-slots.js?v=389ab45633"; // tests import it from here
// The saved-lineups view lives in ./lineup-saved.js (state stays here); the two pure helpers keep their old exports from this module.
import { findRow, FLEX_COUNT, savedLineupCardHtml as savedCardHtml, cardPutGuard } from "./lineup-saved.js?v=389ab45633";
import { computeTotals, workingTotalsHtml, workingMen } from "./working-totals.js?v=389ab45633"; // A11: the working lineup's totals (moved out to keep this file under its cap)
import { missingCounts } from "../look-adapter.js?v=389ab45633";
export { computeTotals, workingTotalsHtml }; // tests import them from here
import { onSitePage } from "../tabs.js?v=389ab45633"; // the public site marks the page is-site: only a card saved on this device draws a letter select there (an app lineup's letter is changed in the app)
export { savedLineupSlotHtml, savedProjTotal } from "./lineup-saved.js?v=389ab45633";
import {
  syncSwaps,
  swapsPanelHtml,
  wireSwaps,
  seatsAfterSwap,
  holdSwapsHeight,
  setSwapsRefusal,
  swapsBetterCount,
  swapsButtonHtml,
} from "./lineup-swaps.js?v=389ab45633"; // the uniqueness swaps, in the left column beside the lineup (Adam 12-24); C22: a click on a swap makes it
import { leftColumnHtml, paintLeftView, lineupKey, seatsFilled, nextLeftView, pickLeftView } from "./left-view.js?v=389ab45633";
import { syncMeter, meterStripHtml, playerFigures } from "./lineup-meter.js?v=389ab45633"; // uniqueness / projection strip under the slots; every figure on the screen is the served board's (Adam 2026-10-20)
import { workingHintHtml, cardHintHtml, observeHints, hintLineup, onHintLoad } from "./gpp-hint.js?v=389ab45633"; // the GPP hint: a better lineup of the same shape, only told (Adam 12:55 PM 12-24)
import { openFrontierBody } from "./frontier-body.js?v=389ab45633"; // the meter's "just as unique at" line: the GPP tab's rules with nobody held (Adam 12-29)
import {
  fillAskHtml,
  fillPanelHtml,
  fillLineup,
  fillKeepsSeats,
  fillModeOf,
  onFillClicks,
  setFillContext,
} from "./gpp-fill.js?v=389ab45633"; // GPP fill the rest: optimal to unique around his locks (Adam 1:30 PM 12-24)
import { lineupReadHtml } from "./lineup-read.js?v=389ab45633"; // the "Lineup read" sentences under the meter (Adam 2026-10-29 5:10 PM: "just make it not suck")
import { showBand } from "../show-band.js?v=389ab45633"; // A12, A15: a Load brings the whole band into view
import { focusOpenRename } from "../rename-focus.js?v=389ab45633"; // the rename box: focused and selected on open
import { saveView } from "./view-memory.js?v=389ab45633"; // A9: the pool's filters and sort, per game
import { loadTabSeats, showTabSeats, dropGoneFromTabs, saveTabSeats } from "./tab-seats.js?v=389ab45633"; // the GPP and Cash tabs' own lineups: the seats on screen are the tab on screen's
import { onConfirmDismiss } from "../confirm-inline.js?v=389ab45633"; // B13, C11: Esc and a click outside close an open confirm
import { notDeletedText, canDeleteSaved } from "../delete-words.js?v=389ab45633"; // A12: the one sentence a failed delete leaves, the classic Optimizer's words; the site's app lineups have no Delete
import { isAlreadySavedAnswer, alreadySavedText, loadedText, releasedInHead } from "../save-outcome.js?v=389ab45633"; // a Save of a lineup already saved says where it is, never refuses (Adam 6:30 PM 11-09)
import { wireStaleMessages } from "../stale-messages.js?v=389ab45633"; // item 17: a one-shot message goes at the next click on any control
import { wireSavedActions } from "./lineups-saved-wire.js?v=389ab45633"; // A12: Download DK CSV for the saved lineups ticked, rename, the letter, Delete and Load: the saved cards' wiring, on the Lineups tab
// The working lineup, its click rules, Lock/Unlock, Clear lineup and the saved-or-not question: ./seats.js (split out to keep this file under its cap).
import {
  state,
  setSeatBoard,
  reseatStoredLocks,
  pickPoolRow,
  lineupPicks,
  listPlacement,
  lockSeat,
  unlockSeat,
  clearCaptain,
  clearFlex,
  clearAll,
  clearAllHasContent,
  workingUnsaved,
  rowIdOf,
  lockedSeatPositions,
  swapLockRefusal,
} from "./seats.js?v=389ab45633";
export { pickPoolRow, lineupPicks };
import { paintLineupStrip, parkSdBar, seatSdBar, watchBarWidth, switchOverList } from "../lineup-strip.js?v=389ab45633";

// The tablet layout's pieces outside the redraw: the filter bar (moved onto the list up to 1830 wide), its lineup strip, and whether
// the stacked Optimizer panel is open (closed until he opens it, so the list comes first).
let sdBar = null;
let sdBarHome = null;
let sdStrip = null;
let panelOpen = false;

function seatListTop(container, focus) {
  if (!sdBar) return;
  seatSdBar(sdBar, container, focus);
  if (!sdStrip) {
    sdStrip = document.createElement("div");
    sdStrip.className = "lus";
    watchBarWidth(() => {
      parkSdBar(sdBar, sdBarHome, lastContainer);
      seatSdBar(sdBar, lastContainer, null);
    });
  }
  paintSdStrip();
}

/** The pinned bar's Fill the rest button: only while the panel is folded (open, the panel shows its own); "" when no fill applies.
 *  A settings problem (a bad Within % dial, a team limit no lineup keeps) still shows it: its press opens the panel, which says why. */
function stripFillHtml() {
  if (panelOpen || !lastBoard) return "";
  return fillAskHtml(lastKey, lastBoard)
    ? `<button type="button" class="sd-gpp-fill-btn" data-action="sd-fill-ask" data-open-panel>Fill the rest</button>`
    : "";
}

/** The strip is put back after the filter bar rebuilds its insides (view.js renderFilterBar). */
export function paintSdStrip() {
  if (!sdBar || !sdStrip || !lastBoard) return;
  if (sdStrip.parentElement !== sdBar) sdBar.append(sdStrip);
  switchOverList(sdBar);
  const seat = (slot, key, placed) => ({
    slot,
    key,
    name: placed ? (findRow(lastBoard, placed.id)?.name ?? "gone") : null,
  });
  const totals = computeTotals(lastBoard);
  const chips = [seat("CPT", "cpt", state.cpt), ...state.flex.map((s, i) => seat("FLEX", i, s))];
  paintLineupStrip(
    sdStrip,
    {
      chips,
      left: totals.salaryLeft,
      proj: totals.filled ? totals.totalProj : null,
      missing: missingCounts(workingMen(lastBoard)),
      // Fill the rest in the pinned bar too: on a tablet the panel holding it starts folded (Adam 6:41 PM 12-24); its press opens the panel to show the finishes.
      extra: stripFillHtml(),
    },
    (key) => {
      if (key === "cpt") clearCaptain();
      else clearFlex(Number(key));
      commit();
    },
  );
}

let lastContainer = null;
let lastBoard = null;
let lastKey = null;
let boardWrite = null; // view.js's writer that applies the board a write answers (the ± bump, Adam 2026-10-22; kept across commit's redraws)
let poolCount = null; // view.js's writer of the filter bar's "N of M players" (the pool's rows, the one call; kept across commit's redraws)
let afterDraw = null; // view.js's step after each draw of this panel: the pool's Expand bar, its height and the sticky bar's (kept across commit's redraws)
let savedFetchInFlightKey = null;
const cardPuts = cardPutGuard(); // the saved cards' PUTs in flight and their refusals

setPoolControls(poolControls); // the pool rows' Min % / Max % boxes and lock / In / exclude buttons (live app only)

function loadSavedLineups(key) {
  if (savedFetchInFlightKey === key) return;
  savedFetchInFlightKey = key;
  getShowdownLineups(key)
    .then((data) => {
      if (!data || data.ok === false) {
        state.savedLineups = [];
        state.savedError = data?.error?.message ?? "Could not load saved lineups.";
      } else {
        state.savedLineups = Array.isArray(data?.lineups) ? data.lineups : [];
        state.savedError = null;
      }
      state.savedLoaded = true;
      commit();
    })
    .catch((e) => {
      state.savedLineups = [];
      state.savedError = requestFailureText(e);
      state.savedLoaded = true;
      commit();
    });
}

/** The game's saved list read again after a save found a lineup already saved that this page's list did not hold (saved from another tab or device). A failed read keeps the list and says so in the console only. */
async function rereadSavedLineups(key) {
  try {
    const data = await getShowdownLineups(key);
    if (data && data.ok !== false && Array.isArray(data.lineups) && lastKey === key) state.savedLineups = data.lineups;
    else if (!data || data.ok === false)
      console.warn(
        "Showdown saved lineups: the list could not be read again after an already-saved answer",
        data?.error?.message ?? "",
      );
  } catch (e) {
    console.warn("Showdown saved lineups: the list could not be read again after an already-saved answer", e);
  }
}

let lineupsRedraw = null; // the Lineups tab's redraw (lineups-screen.js registers it): the saved cards live there, so a change to them redraws it too
export function setLineupsRedraw(fn) {
  lineupsRedraw = typeof fn === "function" ? fn : null;
}

function commit() {
  if (lastContainer) renderShowdownLineupPanel(lastContainer, lastBoard, lastKey);
  lineupsRedraw?.();
}

// The kept build the panel's show-lineups button counts. It is read from the server after the first draw, so the panel is
// drawn again when the answer changes it (a redraw on every answer would take the text out of a box he is typing in).
const keptNow = () => {
  const build = newestKept(lastKey, optimizerState().ks?.mode ?? "gpp");
  return build ? `${build.id}:${build.lineups.length}` : "";
};
let drawnKept = "";
onKeptChange((key) => {
  if (lastContainer && key === lastKey && keptNow() !== drawnKept)
    renderShowdownLineupPanel(lastContainer, lastBoard, lastKey);
});

/**
 * The POST .../lineups body for the lineup built by hand: {name, slots, build}. build is classic's hand record with the board's
 * reading (lineup-builds.js handBuild; board.mode.cashMode, as classic's cash hand save records it), because the server learns
 * whose figures to snapshot from build.boardMode (🔵 re-check of the saved routes, V8). Pure; `picked` = {cpt, flex} (the panel's
 * state), `boardMode` = the board's mode.cashMode ("twogun" or "current"; null records none), `mode` = the tab the lineup was built on: only "cash" is sent, as classic's hand save sends it (a GPP body keeps its old shape).
 */
export function handSaveBody(name, picked, boardMode, mode = "gpp") {
  const slots = [];
  if (picked.cpt) slots.push({ slot: "CPT", playerId: String(picked.cpt.id) });
  for (const s of picked.flex ?? []) if (s) slots.push({ slot: "FLEX", playerId: String(s.id) });
  return { name, slots, ...(mode === "cash" ? { mode: "cash" } : {}), build: handBuild(boardMode) };
}

async function doSaveLineup(key, name) {
  if (state.saving) return;
  const body = handSaveBody(name, state, lastBoard?.mode?.cashMode ?? null, optimizerState().ks?.mode);
  const slotsPayload = body.slots;
  if (slotsPayload.length === 0) {
    state.saveError = "Add at least one player to the lineup before saving.";
    state.saveTone = "warn";
    state.saveConfirm = null;
    commit();
    return;
  }
  state.saving = true;
  state.saveError = null;
  state.saveTone = "error";
  state.saveConfirm = null;
  state.saveName = name;
  commit();
  try {
    const data = await postShowdownLineup(key, body);
    if (isAlreadySavedAnswer(data)) {
      // the men are already saved in this mode: no refusal, no second copy; it says which saved lineup it is
      const nameOf = () => state.savedLineups.find((l) => l.id === data.duplicateOf)?.name ?? null;
      if (!nameOf()) await rereadSavedLineups(key);
      state.saveName = "";
      state.saveConfirm = alreadySavedText(nameOf());
    } else if (!data || data.ok === false) {
      state.saveError = data?.error?.message ?? "Could not save the lineup.";
    } else {
      state.savedLineups = Array.isArray(data.lineups) ? data.lineups : state.savedLineups;
      state.saveName = "";
      state.saveConfirm = `Saved "${data.lineup?.name ?? ""}".`;
      if (data.lineup?.id) state.justSaved = new Set([data.lineup.id]); // Saved marks what was just saved
    }
  } catch (e) {
    state.saveError = requestFailureText(e);
  }
  state.saving = false;
  commit();
}

// A saved card's one PUT, rename or letter (cardPutGuard): the answer's list replaces ours; a refusal shows on the card and the redraw resets the select.
async function putCard(key, id, send) {
  const gameAtStart = lastKey;
  await cardPuts
    .run(id, send, {
      redraw: commit,
      still: () => lastKey === gameAtStart,
      apply: (list) => {
        state.savedLineups = list;
      },
    })
    .catch((e) => cardPuts.fail(id, e)); // a throw past the guard shows on the card too
  commit();
}

/** A12 (round 3): a delete that did not happen says so on the card, in red, until the next try (it was swallowed before). */
async function doDeleteLineup(key, id) {
  state.deleteConfirmId = null;
  delete state.deleteErrors[id];
  commit();
  try {
    const data = await deleteShowdownLineup(key, id);
    if (data && data.ok !== false && Array.isArray(data.lineups)) state.savedLineups = data.lineups;
    else state.deleteErrors[id] = notDeletedText({ data });
  } catch (e) {
    console.warn("Delete: the request did not come back", e);
    state.deleteErrors[id] = notDeletedText({ error: e });
  }
  commit();
}

const loadMode = loadModeSwitch((m) => {
  setOptimizerMode(m);
  const lost = showTabSeats(m);
  if (lost) state.addError = lost;
}); // No or Esc on a Load's question puts the previous mode tab back (lineups-load-mode.js)

/** A Load (a saved card's, a generated card's: A13, a GPP hint's suggestion or a GPP fill step): over slots that are not saved it asks `Replace your working lineup?` first (C11); `kind` "saved", "result", "hint" or "fill". */
function requestLoad(kind, id) {
  const found = kind === "result" ? findKept(lastKey, id) : null;
  const savedOne = kind === "saved" ? state.savedLineups.find((l) => l.id === id) : null;
  const target = found
    ? found.build.mode
    : savedOne
      ? lineupModeOf(savedOne)
      : kind === "fill"
        ? fillModeOf(id)
        : kind === "hint"
          ? "gpp"
          : null;
  loadMode.go(target, optimizerState().ks?.mode ?? "gpp"); // a Load goes to the working lineup of the lineup's own mode tab (Lineups tab, Adam 2026-11-05): that tab's seats come on screen first
  // A GPP fill step that keeps every man now seated loses nothing, so it fills the empty seats without the question.
  if (workingUnsaved() && !(kind === "fill" && fillKeepsSeats(id, state))) {
    state.confirm = `load:${kind}:${id}`;
    commit();
    return;
  }
  doLoadLineup(kind, id);
}

/** Puts a saved or generated lineup in the slots (a Load) and brings the slots into view (A12, round 3: a card can be far below them). The old men's locks go with them. */
function doLoadLineup(kind, id) {
  state.confirm = null;
  loadMode.done();
  const hint = kind === "hint" ? hintLineup(id) : null; // the GPP hint's suggestion: { place, lineup }
  const lineup =
    kind === "result"
      ? findKept(lastKey, id)?.lineup
      : kind === "hint"
        ? hint?.lineup
        : kind === "fill"
          ? fillLineup(id)
          : state.savedLineups.find((l) => l.id === id);
  if (!lineup) {
    commit();
    return;
  }
  closeSettingsFold(); // D70: the lineup he loaded is in view, not under open Build settings
  const personOf = (s) => rowIdOf(s.personId ?? s.playerId);
  const cptSlot = (lineup.slots ?? []).find((s) => String(s.slot ?? "").toUpperCase() === "CPT");
  const flexSlots = (lineup.slots ?? []).filter((s) => s !== cptSlot);
  state.cpt = cptSlot ? { id: personOf(cptSlot) } : null;
  state.flex = new Array(FLEX_COUNT).fill(null).map((_, i) => (flexSlots[i] ? { id: personOf(flexSlots[i]) } : null));
  state.addError = null;
  state.saveConfirm = null; // the seats filling in view says the Load; an older Saved line is not about this lineup
  loadedToPlayers = true; // a Load brings the player list up, also over Swaps
  // The whole lineup is replaced: a lock of the tab on screen stays only on a man the new lineup holds in that seat, and a
  // released one is said. A working lineup's hint keeps his locked men in their seats, so its locks stay; so does a GPP
  // fill step, which is built around his locks.
  if (hint?.place !== "wk" && kind !== "fill") {
    const flex = state.flex.filter(Boolean).map((s) => s.id);
    const released = releaseLocksNotIn(lastBoard, state.cpt?.id ?? null, flex);
    // Said in the working lineup's head, not under Save.
    if (released.length)
      state.releasedNote = {
        text: loadedText(
          released.map(({ person, role }) => ({
            name: lastBoard?.rows.find((r) => String(r.id) === person)?.name ?? "A player",
            why: role === "CPT" ? "he is not its captain" : "he is not in its FLEX",
          })),
        ),
        sig: seatsSig(),
      };
  }
  commit();
  openShowdownTabKey("lineup"); // the cards are on the Lineups tab: the Optimizer tab comes up so the working lineup is in view
  showBand(lastContainer, "sd-lineup-panel"); // the whole band under the sticky layers, and again after the meter has drawn (show-band.js)
}

// --------------------------------------------------------------------------------------------------------
// Render
// --------------------------------------------------------------------------------------------------------

// Repaints only the six slots' figure lines and the total projection line under them (the panel is not redrawn, so a
// typed lineup name survives); the meter calls it when its modes answer (each man's notes) lands.
function repaintSlotFigures() {
  if (!lastContainer || !lastBoard) return;
  repaintSlots(lastContainer, lastBoard, state);
  const totalsEl = lastContainer.querySelector("[data-working-totals]");
  if (totalsEl) totalsEl.outerHTML = workingTotalsHtml(lastBoard);
  repaintLineupRead(); // the Lineup read reads the same figures (a revive the lineup ignores), so it is redrawn with them
  // The pool and the saved cards' rows and totals carry the same notes, so a card's rows and totals never disagree: the pool is repainted in place, and the saved cards (on the Lineups tab now) are redrawn with the same figures when it is on screen.
  paintPool(lastContainer, poolCtx(lastBoard));
  lineupsRedraw?.();
}

export const lineupReadOf = (board) => lineupReadHtml({ ...board, rows: board?.rows ?? [] }, state); // the board's rows, as the lineup reads them (a typed number always wins, Adam 2026-11-12)
/** Redraws the Lineup read in place when the modes answer lands (it reads the same figures as the slots): replaced, removed when empty, or added above the status block. */
function repaintLineupRead() {
  const holder = lastContainer.querySelector("#sd-read-holder"); // A15: the read sits under the two columns, not in the lineup band, which must fit the window
  if (holder) holder.innerHTML = lineupReadOf(lastBoard);
}

const slotsHtml = (board) => slotsMarkup(board, state); // the placed slots go in as parameters (lineup-slots.js)

/** Which game, tab and men the six seats hold, so a released-lock sentence stays only until the lineup changes. */
const seatsSig = () =>
  JSON.stringify([
    lastKey,
    optimizerState().ks?.mode ?? null,
    state.cpt?.id ?? null,
    state.flex.map((s) => s?.id ?? null).sort(),
  ]);

/** The working lineup (the classic's `.lu.wk`): its head, the six slots, the totals line and the meter strip under it. */
function lineupHtml(board) {
  const filled = (state.cpt ? 1 : 0) + state.flex.filter(Boolean).length;
  const head = lineupHeadHtml({
    mode: optimizerLive() ? optimizerState().ks.mode : null,
    filled,
    seats: FLEX_COUNT + 1,
    locked: lockedSeatPositions().size,
    confirm: state.confirm,
  });
  // One status line under the heading for both messages: a Load's released-lock sentence, or a seat refusal too long for a row
  // ("The lineup is full. ..."), which under the Save row fell off the bottom of a 947-pixel window (the 👁 look, 12-31).
  const refusal =
    !state.releasedNote && panelOnlyText(state.addError) ? { text: state.addError, sig: seatsSig() } : null;
  const said = releasedInHead(head, state.releasedNote ?? refusal, seatsSig());
  state.releasedNote = refusal ? null : said.note;
  return `<div class="lu wk" id="sd-lineup-wk">${said.head}${slotsHtml(board)}${workingTotalsHtml(board)}${meterStripHtml()}${workingHintHtml(lastKey, board, state, state.confirm)}${fillAskHtml(lastKey, board)}</div>`;
}

/** The top of the panel: Lineups to make with the Build button beside it (tester F34; both "" off the live app). */
function topGoHtml(board) {
  return `<div class="topgo">${optimizerCountRowHtml(board)}<div class="act">${optimizerGoRowHtml(board)}</div></div>`;
}

/** The Save row, right under the working lineup. */
function actHtml() {
  const full = Boolean(state.cpt) && state.flex.every(Boolean); // Save waits for all six (tester F36)
  return `<div class="act">${saveRowHtml({ saving: state.saving, saveName: state.saveName, full })}</div>`;
}

// The status block under the slots and the click's message beside its pool row (standard A14): lineup-status.js.
const buildStatusHtml = (board, addInRow = false) => statusBlockHtml(board, state, addInRow);
const messageRowShown = (rows) => messageRowShownIn(state, rows);

/** Redraws only the status block, after the pool repainted with `rows` (a filter change can hide the row the message sits beside). */
function repaintBuildStatus(board, rows) {
  const el = lastContainer?.querySelector?.(`#${BUILD_STATUS_ID}`);
  if (el) el.innerHTML = buildStatusHtml(board, messageRowShown(rows));
}

function poolCtx(board) {
  return {
    board,
    placement: listPlacement,
    repaint: () => paintPool(lastContainer, poolCtx(board)), // a header click: only the pool's head and body
    onRepaint: (poolEl, rows) => {
      // a repainted pool's buttons are new; and the click's message follows the rows now shown (a filter can hide its row)
      wireRowButtons(poolEl, board);
      repaintBuildStatus(board, rows);
      saveView(); // A9: a filter, a sort or a column change is remembered for this game
    },
    onCount: (shown, total) => poolCount?.(shown, total),
    // A3: a typed-number box, and a Min % / Max % box, that is open when the rows are redrawn goes back into the new ones with its text and focus; the removal never reads as a click away.
    takeEdit: (poolEl) => ({ edit: takePoolEdit(poolEl), limit: takeOpenLimit() }),
    restoreEdit: (poolEl, carry) => {
      if (!carry) return;
      restorePoolEdit(poolEl, carry.edit, editCtx(board));
      restoreOpenLimit(poolEl, carry.limit);
    },
  };
}

/** A failed write for a pool row is said beside that row, in red (B12, B3); the star and the typed numbers: pool-edit-ctx.js. */
const rowError = (id, text) => rowErrorIn(state, commit, id, text);
const editCtx = (board) => editCtxFor({ board, state, commit, boardWrite: () => boardWrite });

/** Redraws the pool alone, for the filter bar above the builder (view.js): a chip or a typed filter never redraws the builder. */
export function repaintShowdownPool() {
  if (lastContainer && lastBoard) paintPool(lastContainer, poolCtx(lastBoard));
}

/** The player list over the swaps, as a click on `Players` (view.js: the filter bar above filters that list, so using it brings it up). */
export function showPlayersView() {
  if (!left || left.view === "players") return;
  left = pickLeftView(left, "players");
  paintLeftView(lastContainer, left.view);
}

// The saved card with the panel's rename box, delete prompt and PUT state (lineup-saved.js draws it); `numbers`: numberLineups of this game's saved lineups.
export function savedLineupCardHtml(lineup, board, figures = playerFigures, numbers = null, extra = {}) {
  // extra: { spotHtml, entries } (NBA parity batch 12, the Lineups tab's spot chip; entries false: no entries file, so no letter select unless one is set)
  return savedCardHtml(lineup, board, figures, {
    spotHtml: extra?.spotHtml ?? "",
    hintHtml: cardHintHtml(lastKey, board, lineup, state.confirm), // the GPP hint's quiet line (Adam 12:55 PM 12-24)
    renamingId: state.renamingId,
    deleteConfirmId: state.deleteConfirmId,
    numbers,
    busy: cardPuts.busy.has(lineup.id),
    error: cardPuts.errors[lineup.id] ?? null,
    deleteError: state.deleteErrors[lineup.id] ?? null,
    editableTag: canDeleteSaved(lineup.id, onSitePage()) && (extra?.entries !== false || Boolean(lineup.tag)),
    ticked: state.dkSelected.has(lineup.id),
    confirm: state.confirm,
    canDelete: canDeleteSaved(lineup.id, onSitePage()),
    justSaved: state.justSaved.has(lineup.id),
  });
}

// The saved cards are drawn on the Lineups tab now (lineups-screen.js); `lineupsHands` is what it reads and acts through, so their rename, Load, Download and Delete work as they did.
export function lineupsHands(board, key) {
  return {
    saved: { loaded: state.savedLoaded, error: state.savedError, lineups: state.savedLineups },
    setSaved: (list) => {
      state.savedLineups = list;
    },
    reread: () => rereadSavedLineups(key), // after an already-saved answer the list is read again, so the Saved view holds that lineup
    markJustSaved: (ids) => {
      state.justSaved = new Set(ids);
    }, // Saved marks what the last Save or Save all saved
    cardOf: (l, numbers, extra) => savedLineupCardHtml(l, board, undefined, numbers, extra),
    dk: { selected: state.dkSelected, status: state.dkStatus },
    confirm: state.confirm,
    busy: state.saving || optimizerState().generating,
    requestLoad: (uid) => requestLoad("result", uid),
    wireSaved: (root, shown) => wireLineupsSaved(root, board, key, shown),
    focus: (root) => {
      focusOpenConfirm(root);
      focusOpenRename(root, state.renamingId);
    },
  };
}

// `poolRows`: the pool's rows (pool.js poolVisibleRows), read once per draw so the filter bar's count is the same list.
function panelHtml(board, poolRows) {
  // The classic Optimizer screen (Adam 2026-11-13 10:11 AM, the approved mock-up): the ranked pool on the left (its filter bar is above the work area, view.js) and the Optimizer panel on the right: its head with the GPP | Cash
  // switch, Lineups to make and Build, the working lineup (Captain then five FLEX, the totals line, the meter strip), the Save row, the status line,
  // then the settings under the lineup (Adam 8:20 PM 12-27: opened above it they pushed the lineup off a laptop's screen), and the one button where the batch's cards were. The left column switches between the player list and the swaps with the Lineup read under them (left-view.js). Off the live app the Optimizer's pieces are empty and the panel is the lineup alone.
  const head = optimizerLive() ? optimizerBandHeadHtml(board) : `<div class="oh"><h3>Lineup</h3></div>`;
  return `
    <div class="work sd-work">
      ${leftColumnHtml({
        view: left.view,
        pool: poolHtml(board, listPlacement(), poolRows),
        swaps: swapsPanelHtml(),
        swapsLabel: swapsButtonHtml(swapsBetterCount()),
        read: lineupReadOf(board),
        filled: seatsFilled(state.cpt, state.flex),
      })}
      <aside class="opt sd-opt${panelOpen ? " phone-open" : ""}" id="sd-opt">
        <button type="button" class="opt-phone-toggle" data-sd-panel-toggle aria-expanded="${panelOpen}">${panelOpen ? "Close the Optimizer" : "Open the Optimizer · Build here"}<span>${panelOpen ? "▾" : "▸"}</span></button>
        ${head}
        <div class="opt-gl">${gameTileHtml(board?.game).replace(' id="sd-game-tile"', "")}</div>
        ${topGoHtml(board)}
        ${lineupHtml(board)}
        ${fillPanelHtml(lastKey, board, state.confirm)}
        ${actHtml()}
        <div id="${BUILD_STATUS_ID}" class="act-status">${buildStatusHtml(board, messageRowShown(poolRows))}</div>
        ${optimizerBandBoxesHtml(board)}
        <div class="opt-side">${optimizerResultsBlockHtml(board, state.savedLineups, state.confirm)}</div>
      </aside>
    </div>`;
}

// The Optimizer's hands into this panel: the redraw, the saved list (its Saved ✓ marks and its saves), and a repaint of the pool in place.
function optCtx(board, key) {
  return {
    container: lastContainer,
    board,
    key,
    commit,
    getSaved: () => state.savedLineups,
    setSaved: (list) => {
      state.savedLineups = list;
    },
    repaintPool: () => {
      if (lastContainer) paintPool(lastContainer, poolCtx(board));
    },
    onLock: (row, kind, on) => (on ? lockSeat(row, kind) : unlockSeat(row, kind)), // D3: Lock seats the man; Unlock takes out only a man his Lock seated
    loadResult: (uid) => requestLoad("result", uid), // A13: a generated card into the builder's seats
    boardWrite: (send, label) =>
      boardWrite
        ? boardWrite(send, label)
        : console.error("A Showdown board write was asked for, but view.js passed no board writer."), // the ± bump (Adam 2026-10-22)
    rowError, // B12: a failed write for a pool row is said beside that row, in red
  };
}

/** What the player card's controls act through (card-controls.js): the pool's own hands on the game drawn last, or null before one is; `messageFor(id)` is the message beside his pool row. */
export function cardPoolCtx() {
  if (!lastContainer || !lastBoard) return null;
  return {
    ...optCtx(lastBoard, lastKey),
    messageFor: (id) => (state.addErrorId === String(id) ? (state.addError ?? "") : ""),
  };
}

// `container`: the whole panel, or the pool's element when only the pool was repainted.
function wireRowButtons(container, board) {
  wirePoolControls(container, optCtx(board, lastKey));
  wirePoolEdits(container, editCtx(board)); // B2, B3: the star, the typed Proj and Own
  wirePickRows(container, POOL_PICK_SKIP, (id, action) => {
    // a click on a pool row (D39): the man goes in or out, and the panel is redrawn
    pickPoolRow(findRow(board, id), action, board);
    followCaptainPick(action);
    commit();
  });
}

/**
 * C22: a click on a swap makes it. The seat's man goes out and the swap's man goes in; the builder, the totals, the meter and the swaps follow, and
 * the swaps panel stays where it is: it keeps its height while its new answer is out and the page is scrolled back to put it under the pointer again. A swap that cannot be made here (the
 * lineup changed under the click, or the man is already in it) changes nothing; one that would take out a man who is locked in his seat is refused with the click rules' sentence beside the panel.
 */
function applySwap(swap, panelEl) {
  const next = seatsAfterSwap({ cpt: state.cpt, flex: state.flex }, swap);
  if (!next) return;
  // A swap is not a way round a lock: it says what the click rules say, beside the panel, and changes nothing (C22).
  const refusal = swapLockRefusal(findRow(lastBoard, next.outId), swap.seat);
  if (refusal) {
    setSwapsRefusal(refusal);
    return;
  }
  setSwapsRefusal("");
  const top = panelEl?.getBoundingClientRect?.().top;
  holdSwapsHeight(panelEl?.getBoundingClientRect?.().height);
  const gone = findRow(lastBoard, next.outId);
  state.cpt = next.cpt;
  state.flex = next.flex;
  releaseSeatLock(gone, swap.seat === "CPT" ? "cpt" : "flex");
  state.addError = null;
  state.addErrorId = null;
  commit();
  const after = lastContainer?.querySelector?.(".sd-swaps")?.getBoundingClientRect?.().top;
  if (typeof top === "number" && typeof after === "number" && typeof window !== "undefined")
    window.scrollBy(0, after - top);
}

/** The man a click on the Showdown panel is about (a row's Lock, In or Exclude, a filled seat, a pool row), as his board row id, or null. */
function clickedManId(target) {
  const seat = target?.closest?.("[data-action='clear-cpt'], [data-action='clear-flex'][data-flex]");
  const placed = seat
    ? seat.dataset.action === "clear-cpt"
      ? state.cpt
      : state.flex[Number(seat.dataset.flex)]
    : null;
  const id =
    target?.closest?.("[data-sd-opt][data-id]")?.dataset.id ??
    placed?.id ??
    target?.closest?.("#sd-pool tr[data-id]")?.dataset.id ??
    null;
  return id == null ? null : (findRow(lastBoard, id)?.id ?? null);
}
let moveToastOn = false;
/** NBA parity batch 5 (Adam 1:11 PM 11-29; NBA pick-clicks.js noteMove): `Moved to Out` / `Moved to In` when a click takes a man out of the view on show (toast.js). Once per page; the live app only. */
function installMoveToast() {
  if (moveToastOn || typeof document === "undefined" || !poolMarksLive()) return;
  moveToastOn = watchPoolMoves({
    scope: "#sd-lineup-panel",
    idOf: clickedManId,
    view: () => (poolMarksLive() ? poolViewFor(lastBoard) : "all"),
    isOut: (id) => poolOutIds(lastBoard).has(String(id)),
    nameOf: (id) => findRow(lastBoard, id)?.name ?? null,
  });
}

function wire(container, board, key) {
  installMoveToast();
  onHintLoad((id) => requestLoad("hint", id)); // a GPP hint's Load, on either tab (one page listener, installed once)
  onFillClicks((id) => requestLoad("fill", id)); // GPP fill the rest: its button and each step's Load (one page listener, installed once)
  wireSwaps(container, { apply: applySwap });
  wireConfirmDismiss();
  // B13, B6: Clear lineup asks `Clear the lineup?` beside itself when it would lose a man, as classic's does (confirm-inline.js); with nothing in the seats it just clears. It empties the seats and their locks only.
  container.querySelector("#sd-lineup-clear-all-btn")?.addEventListener("click", () => {
    if (!clearAllHasContent()) {
      clearAll();
      commit();
      return;
    }
    state.confirm = "clear";
    commit();
  });
  wireConfirms(container);
  // A click (or Enter / Space) on a filled slot card takes his man out (D39, Adam 4:45 PM 2026-10-29: no Clear buttons); his name keeps opening his card.
  const onSlot = (el, remove) =>
    wirePick(el, SLOT_PICK_SKIP, () => {
      remove();
      commit();
    });
  const cptSlot = container.querySelector("[data-action='clear-cpt']");
  if (cptSlot) onSlot(cptSlot, clearCaptain);
  container
    .querySelectorAll("[data-action='clear-flex']")
    .forEach((el) => onSlot(el, () => clearFlex(Number(el.dataset.flex))));
  wireRowButtons(container, board);
  const pool = container.querySelector("#sd-pool");
  if (pool) wirePool(pool, poolCtx(board)); // the Captain | FLEX switch and Columns are in the filter bar (filter-bar.js)
  container.querySelectorAll("[data-left-view]").forEach((button) => {
    button.addEventListener("click", () => {
      left = pickLeftView(left, button.getAttribute("data-left-view"));
      paintLeftView(container, left.view);
    });
  });
  container.querySelector("#sd-lineup-save-btn")?.addEventListener("click", () => {
    const nameInput = container.querySelector("#sd-lineup-save-name");
    doSaveLineup(key, nameInput ? nameInput.value : "");
  });
  // C27: Enter in the name box saves, as the Save lineup button does (with nothing in the seats it says so, the button's own refusal).
  const saveName = container.querySelector("#sd-lineup-save-name");
  saveName?.addEventListener("input", () => {
    state.saveName = saveName.value; // a redraw (a man added) keeps the typed name (tester F20)
  });
  saveName?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") doSaveLineup(key, saveName.value);
  });
  focusOpenConfirm(container);
  wireOptimizer(optCtx(board, key));
}

/** The inline confirms' Yes and No under `container` (Clear lineup, a Load over unsaved slots): the Optimizer tab's and the Lineups tab's alike. */
function wireConfirms(container) {
  container.querySelectorAll("[data-confirm]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const which = btn.dataset.confirmFor ?? "";
      if (btn.dataset.confirm !== "yes") {
        state.confirm = null;
        loadMode.undo();
        commit();
      } else if (which === "clear") {
        clearAll();
        commit();
      } else if (which.startsWith("load:")) {
        const [, kind, ...rest] = which.split(":");
        doLoadLineup(kind, rest.join(":"));
      }
    });
  });
}

/** The saved cards' wiring and Download DK CSV, on the Lineups tab (lineups-screen.js; lineups-saved-wire.js): `shown()` is the saved lineups the tab shows after its filters. */
function wireLineupsSaved(root, board, key, shown) {
  wireConfirms(root);
  wireSavedActions(root, board, key, shown, { state, commit, putCard, doDeleteLineup, requestLoad });
  observeHints(root); // each GPP card asks for its hint as it comes into view
}

/** Esc and a click outside close every open confirm alike: Clear all, Load over unsaved slots and a saved card's Delete (confirm-inline.js onConfirmDismiss). */
let dismissWired = false;
function wireConfirmDismiss() {
  if (dismissWired || typeof document === "undefined" || typeof document.addEventListener !== "function") return; // a test's stand-in page has none
  dismissWired = true;
  onConfirmDismiss(() => {
    if (!state.confirm && !state.deleteConfirmId) return false;
    state.confirm = null;
    state.deleteConfirmId = null;
    loadMode.undo();
    commit();
    return true;
  });
}

let focusedConfirm = null; // the confirm that last took the keyboard, so a redraw while it stays open does not take it again
/** A confirm that has just opened takes the keyboard on its safe button (No); Yes and No are in the tab order right after the control. */
function focusOpenConfirm(container) {
  const key = state.confirm ?? (state.deleteConfirmId ? `delete:${state.deleteConfirmId}` : null);
  const safe =
    key && key !== focusedConfirm
      ? container.querySelector(state.confirm ? "[data-confirm='no']" : "[data-action='sd-delete-no']")
      : null; // the confirm may hang in the Lineups tab's box, not this one: only a box that has the button takes it
  safe?.focus?.();
  if (safe || !key) focusedConfirm = key;
}

let left = null; // the left column: which view is on show and the lineup it was chosen for (left-view.js)
let loadedToPlayers = false; // set by a Load, read by the next draw
let lastValidatedKey = null;
let lastSeatBoard = null; // the board the seats were last checked against (a new one for the same game checks them again)
let rememberedNote = ""; // the sentence naming the men a remembered lineup lost, from a game's first draw to its stale-message pass
let lastMessageScope = null; // "game|optimizer mode" the one-shot messages were made under

/** Item 17 (round 3 fixes): the messages a click leaves (`Saved "..."`, the DK status, a refused pool click) belong to the game and mode they
 *  were made in; a different game or mode starts clean. */
function dropStaleMessages(key) {
  const scope = `${key}|${optimizerState().ks?.mode ?? ""}`;
  if (lastMessageScope !== null && scope !== lastMessageScope) {
    state.dkStatus = "";
    state.saveConfirm = null;
    state.saveError = null; // the other tab's Save refusal and swap refusal are not this tab's
    setSwapsRefusal("");
    state.addError = null;
    state.addErrorId = null;
    state.addTone = undefined;
  }
  lastMessageScope = scope;
}

// `onBoardWrite(send, label)`: view.js's runner of a write that answers this game's board, which it applies as a refresh's (the ± bump).
// `onPoolCount(shown, total)`: view.js's writer of the filter bar's count. `onDrawn()`: view.js's step after each draw (the pool's Expand
// bar and height, the sticky bar's height). `container` is the Optimizer tab's mount (#sd-lineup-mount): the game line and the filter bar
// sit outside it, so a redraw here never replaces a box Adam is typing in.
export function renderShowdownLineupPanel(
  container,
  board,
  key,
  { onBoardWrite = boardWrite, onPoolCount = poolCount, onDrawn = afterDraw } = {},
) {
  lastContainer = container;
  lastBoard = board;
  setSeatBoard(board);
  lastKey = key;
  setFillContext(key, board); // GPP fill the rest fills its holder in place on this board only
  boardWrite = onBoardWrite;
  poolCount = onPoolCount;
  afterDraw = onDrawn;
  if (key !== lastValidatedKey) {
    lastValidatedKey = key;
    state.savedLoaded = false;
    state.savedLineups = [];
    state.savedError = null;
    // A different showdown means a different player pool: the other game's ticked saved lineups and open rename/delete prompts must never carry over (🔵 review item 7). Its placed Captain/FLEX
    // are the game's own (A9): this game's remembered lineups (one for the GPP tab, one for Cash) come back, and the other game's were written as they changed, so a switch back finds them. A man who is gone from this board is dropped and named.
    loadTabSeats(key, board); // the tab on screen's seats are put in below, once its mode is known (showTabSeats)
    state.addError = null; // a refusal beside a row of the other game's pool is not this game's
    rememberedNote = ""; // what a remembered lineup lost is said once (set below, after the stale-message pass, which clears a game switch's messages)
    state.addErrorId = null;
    state.addTone = undefined;
    state.dkSelected.clear();
    state.dkStatus = "";
    state.deleteErrors = {};
    state.renamingId = null;
    state.deleteConfirmId = null;
    state.confirm = null;
    if (key) loadSavedLineups(key);
  } else if (board !== lastSeatBoard) {
    // The same game on a new board (a refresh, a re-upload): a man it no longer has (a new id, or he left the file) is taken out of both tabs' lineups and named from the memory, never blank (A9).
    rememberedNote = dropGoneFromTabs(key, board);
  }
  lastSeatBoard = board;
  syncOptimizer(key, board); // this showdown's Optimizer settings; another showdown's batch is dropped (first: the meter reads its excludes)
  rememberedNote = [rememberedNote, showTabSeats(optimizerState().ks?.mode === "cash" ? "cash" : "gpp")]
    .filter(Boolean)
    .join(" "); // the tab on screen's own seats (a tab switch swaps them here)
  dropStaleMessages(key);
  if (rememberedNote) state.addError = rememberedNote;
  rememberedNote = "";
  reseatStoredLocks(`${key}|${optimizerState().ks?.mode ?? ""}`); // stored locks get their seats (or are dropped, with a sentence) at a game's first draw and at a mode switch
  dropFullRefusal(board);
  wireStaleMessages(container, {
    hasAny: () => Boolean(state.dkStatus || state.saveConfirm || state.addError || limitRefusals().length),
    clear: () => {
      state.dkStatus = "";
      state.saveConfirm = null;
      state.addError = null;
      state.addErrorId = null;
      state.addTone = undefined;
      dropOlderLimitRefusals(container);
    }, // a refused Min % / Max % text made in this very press stays (limit-box.js)
    press: noteLimitPress,
    selector:
      ".dk-status, .row-msg-warn, .row-msg-notice, .lineup-status:not(.lineup-status-error):not(.lineup-status-warning)",
  });
  syncMeter({
    board,
    key,
    cpt: state.cpt,
    flex: state.flex,
    container,
    excludes: optimizerExcludes(),
    onModes: repaintSlotFigures,
    tab: optimizerTabFor(key),
    frontierBody: () => openFrontierBody(optimizerState().ks, board),
  }); // the meter (Part F: on the tab's own board) repaints only its own strip and the slots' notes; the on-screen mode's excludes, as a batch card's meter has them (🔵 866b0ce B1)
  syncSwaps({
    board,
    key,
    cpt: state.cpt,
    flex: state.flex,
    container,
    excludes: swapExcludes(board),
    locked: lockedSeatPositions(),
    tab: optimizerTabFor(key),
  }); // after the meter: the swaps exist while it has a complete live lineup; the meter's excludes and the NO men, so neither is offered
  left = nextLeftView(left, {
    sig: lineupKey(key, optimizerState().ks?.mode, state.cpt, state.flex),
    filled: seatsFilled(state.cpt, state.flex),
  });
  if (loadedToPlayers) left = pickLeftView(left, "players");
  loadedToPlayers = false;
  const poolRows = poolVisibleRows(board);
  const openEdit = takePoolEdit(container); // a typed-number box, or a Min % / Max % box, that he is typing in survives the redraw with its text and focus (A3)
  const openLimit = takeOpenLimit();
  if (!sdBar && typeof document !== "undefined") {
    sdBar = document.getElementById?.("sd-filterbar") ?? null;
    if (sdBar?.parentNode) sdBarHome = { parent: sdBar.parentNode, before: sdBar.nextSibling };
    else sdBar = null;
  }
  const barFocus = parkSdBar(sdBar, sdBarHome, container);
  const optTop = container.querySelector?.(".work > .opt")?.scrollTop ?? 0; // the Optimizer panel scrolls on its own: a press inside it must not throw it back to its top
  const listTop = container.querySelector?.(".work > :not(.opt)")?.scrollTop ?? 0; // so does the player list while he picks men for a rule (look/rules.css)
  const seatsTop = container.querySelector?.(".work > .opt > .lu.wk")?.scrollTop ?? 0; // and the working lineup inside the column (opt-column.js)
  container.innerHTML = panelHtml(board, poolRows);
  drawnKept = keptNow();
  seatListTop(container, barFocus);
  container.querySelector("[data-sd-panel-toggle]")?.addEventListener("click", () => {
    panelOpen = !panelOpen;
    commit();
  });
  wire(container, board, key);
  restorePoolEdit(container, openEdit, editCtx(board));
  if (optTop > 0) container.querySelector(".work > .opt")?.scrollTo?.(0, optTop);
  if (listTop > 0) container.querySelector(".work > :not(.opt)")?.scrollTo?.(0, listTop);
  if (seatsTop > 0) container.querySelector(".work > .opt > .lu.wk")?.scrollTo?.(0, seatsTop);
  restoreOpenLimit(container, openLimit);
  poolCount?.(poolRows.length, (board?.rows ?? []).length);
  afterDraw?.();
  saveTabSeats(key, board); // A9: each tab's lineup is remembered under its game as it changes (nothing is written when it did not)
  focusOpenRename(container, state.renamingId); // the rename box takes the keyboard when it opens, its name selected
  refreshBuildNotice(); // A15: the notice under the filter bar follows the build's state and where the Make row is
}
