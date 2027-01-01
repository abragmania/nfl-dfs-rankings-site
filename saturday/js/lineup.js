// Optimizer tab (PROJECT.md D21/D32, D70, Part 4 Screens): the main screen since Optimizer-first step 4 (D21's
// "secondary section" wording is amended by step 6's documents). Top: the Optimizer band (its max-per-team and D73 QB-stack controls included). Left column: the
// nine DraftKings classic slots (D1), a salary bar, totals, Clear lineup and Save lineup. Right column: the same rows the ranked list
// below is showing — same store, same filters (the one filter bar above sets them, Optimizer-first step 4), same sort (its headers
// set it) — with per-row Lock and Exclude buttons; a click on a row puts the man in or takes him out (D81, 2026-10-29). app.js passes #lineup-mount as the container: only that part of
// #lineup-panel is redrawn here, never the filter bar, game strip or ranked list around it.
//
// State (locks, excludes, the nine slots, and the option controls) lives in this module for the life of
// the page load, independent of the app-level store in state.js (this tab never edits Proj/Own, and
// nothing else on the page needs to know about a lock or an exclude). It is optionally mirrored to
// localStorage, wrapped in try/catch, so a reload doesn't lose an in-progress build; if storage is
// unavailable the tab still works, it just starts empty on the next load.
//
// A slot holds only `{id, slot}` — never a name/salary/proj/own snapshot — so every render reads those
// fields from whatever board.rows currently says for that id. That is what makes an override show up in
// a placed slot without this module doing anything, and it's why the persisted state (slots, locks, excludes) is
// re-validated against the live board on every board load rather than trusted as-is (🔵 finding 1): an id
// with no row anymore (a stale localStorage entry, or last week's slate) is dropped instead of rendering
// stale data or throwing.
//
// Split in three (Adam 2026-10-18, moved not edited): this file keeps the state (`state`, `opt` and the module `let`s that
// only it assigns), storage, the entry points tabs.js imports, the builder and saved-lineup actions, and the wiring.
// lineup-view.js holds every piece of panel markup; lineup-optimizer.js holds cash mode, the request/validation helpers
// and the Optimizer actions. Every name this file exported before is still exported from here.
// Split again under the 600-line cap (RULES.md R87, moved not edited): the slot actions went to lineup-slots.js, the saved-lineup
// actions (Save, rename, letter, delete, Load, Clear lineup) to lineup-saved.js, the panel wiring to lineup-wire.js and the filter
// bar's chips to lineup-filter-chips.js; the state, storage, entry points and afterSave stay here, and every name is re-exported.
// The mutable `state` and `opt` are imported only by: app.js (opt), lineup-left-out-panel.js, lineup-memory-sync.js, lineup-pool.js, look-lineups.js, lineup-view.js, lineup-optimizer.js, lineup-slots.js, lineup-saved.js, lineup-wire.js, lineup-filter-chips.js (tests/lineup-state-importers.test.mjs fails on any other).
import { store, activeSlateRows } from "./state.js?v=fdba74898c";
import { storableClassicFilters } from "./memory.js?v=fdba74898c";
import { noteUnreadable, clearUnreadable } from "./storage-damage.js?v=fdba74898c"; // a saved setting the browser cannot read is named at the page's foot
import { noteStoredChange } from "./opt-sync-signal.js?v=fdba74898c";
import { focusOpenRename } from "./rename-focus.js?v=fdba74898c"; // the rename box: focused and selected on open, Enter saves
import { keepPoolHeadInView } from "./lineup-pool.js?v=fdba74898c"; // A15: a filter from far down puts the table back in view; NBA parity batch 5: the In / Out / All view
import {
  saveClassicMemory,
  syncLineupMemory,
  restoreForMode,
  migrateLegacyLineups,
  droppedMenSentence,
  currentMemoryKey,
} from "./lineup-memory-sync.js?v=fdba74898c"; // A9: the browser's memory of the settings and the working lineups, per slate
import { cleanSortState } from "./lineup-sort.js?v=fdba74898c"; // Adam 2026-10-17: sort options; the `Popularity` key is stored as "geo"
import {
  optExposureHtml,
  exposureLimit,
  minLimit,
  exposureMark,
  zeroMinRows,
  defaultExpState,
} from "./lineup-exposure.js?v=fdba74898c";
import { newQbState, listedQbs, pruneEntries, qbStacksPayload } from "./lineup-qb-stacks.js?v=fdba74898c";
import { getLineups } from "./api.js?v=fdba74898c";
import { renderEntriesSection, wireEntries } from "./entries-wire.js?v=fdba74898c";
import { snapPanelMaxHeight } from "./scroll-panels.js?v=fdba74898c";
import { defaultCashState, cleanCashState, swapModeStash, COUNT_DEFAULTS_VERSION } from "./lineup-cash.js?v=fdba74898c";
import { newClassicTabs, bindClassicTabFields, clearTabBuilds, clearTabFilters } from "./lineup-tabs.js?v=fdba74898c"; // Part F: GPP and Cash each keep their own batch, messages and filter
import { syncKeptBuilds } from "./classic-kept-builds.js?v=fdba74898c"; // NBA parity batch 11 (rules repo 1:17 PM 11-29): the recently generated builds kept on the server
import { newMarkHtml, unseenCount } from "./new-lineups.js?v=fdba74898c";
import { ruleOn } from "./lineup-settings.js?v=fdba74898c";
import { setPoolCallbacks, panelHtml, stripData, drawMorePoolRows } from "./lineup-view.js?v=fdba74898c";
import { paintLineupStrip } from "./lineup-strip.js?v=fdba74898c";
import { removeSlot as removeStripMan } from "./lineup-slots.js?v=fdba74898c";
import { fitNames } from "./look-row.js?v=fdba74898c"; // a row shows the short name only where the whole name does not fit
import { LOOK_SORT_KEYS } from "./lineup-sort.js?v=fdba74898c";
import { wirePoolEdits, takePoolEdit, restorePoolEdit } from "./lineup-pool-edit.js?v=fdba74898c"; // C9, C17: the pool's typed Proj and Own, taken over from the retired ranked list
import { takeOpenLimit, restoreOpenLimit, limitRefusals, dropOlderLimitRefusals, noteLimitPress } from "./limit-box.js?v=fdba74898c"; // A3: the Min % and Max % boxes survive a redraw; a refused text is held
import { wireStaleMessages } from "./stale-messages.js?v=fdba74898c"; // item 17: a one-shot message goes at the next click on any control
import {
  cleanPlayerMax,
  boardModeOf,
  slateKeyOf,
  lockedIds,
  refreshBuildNotice,
  resetBuildNotice,
  dropFullRefusal,
} from "./lineup-optimizer.js?v=fdba74898c";
import { isAlreadySavedAnswer, alreadySavedText } from "./save-outcome.js?v=fdba74898c"; // a Save of a lineup already saved says where it is, never refuses (Adam 6:30 PM 11-09)
import { parkPoolTop, seatPoolTop, syncStarredQbChip } from "./lineup-filter-chips.js?v=fdba74898c"; // R87: the filter bar's chips, moved out of this file
import { wire, focusOpenConfirm } from "./lineup-wire.js?v=fdba74898c"; // R87: the panel's wiring, moved out of this file

export const LINEUP_SLOTS = ["QB", "RB", "RB", "WR", "WR", "WR", "TE", "FLEX", "DST"];
export const SALARY_CAP = 50000;
// The lineups maximise projection, the only objective, so the screen has no Build by control (optimizer standard A21 and A13, 2026-11-03:
// the Ceiling choice was removed and the control returns with a second objective). The Leverage and Projection-minus-ownership
// objectives are gone too (Adam 2026-10-15); the server builds any older request naming one on projection, with a note.
export const OBJECTIVES = [{ value: "proj", label: "Projection" }];

/** The objective a build uses: Projection, whatever was picked or remembered (a stale "ceil" falls back silently). */
export function effectiveObjective(picked) {
  return OBJECTIVES.some((o) => o.value === picked) ? picked : "proj";
}

/** The words a set of new lineups is labelled with: the board it was built on (board.mode.active: "twogun", "current" = Our sources, or
 *  "custom" = the Sources page ticks match neither), so a set made before a mode flip says so ("TwoGun mode, by projection"). */
export function builtInText(mode) {
  if (mode === "custom") return "custom sources, by projection";
  return `${mode === "twogun" ? "TwoGun" : "current"} mode, by projection`;
}

export { optExposureHtml, exposureLimit, minLimit, exposureMark, zeroMinRows }; // lineup-exposure.js
// Up to 8, the request's own limit: the GPP Apply-all box (Team and game limits, Adam 2:07 PM 12-24) takes any whole number to 8, and the Cash list offers the same.
export const MAX_TEAM_OPTIONS = ["", "1", "2", "3", "4", "5", "6", "7", "8"];
const STORAGE_KEY = "nfldfs.lineupBuilder.v1";

export const state = {
  slots: new Array(LINEUP_SLOTS.length).fill(null), // each: {id, slot} or null; row fields are read live
  locks: new Set(), // player ids (strings) the Optimizer must use (D70: a filled slot is always one)
  lockSeated: new Set(), // the locked men whose Lock put them in their seat: Unlock takes only these out. Read only for a man who is locked; lockPool decides again at each Lock
  includes: new Set(), // Every lineup (crawl F19): player ids every build holds at any slot he fits; never seated in this lineup, unlike a lock
  excludes: new Set(), // player ids (strings) that must never appear
  addError: null, // set when Add is blocked, or as a non-blocking warning after a successful Add
  addErrorId: null, // the pool row (board id) whose click made addError: the message is drawn beside that row (row-message.js, standard A14)
  addTone: undefined, // how addError is drawn: undefined is amber (a refusal); "error" for a write that failed (setPoolRowError)
  confirm: null, // the inline confirm that is open (confirm-inline.js): "clear" (Clear lineup) or "load:<saved lineup id>" (Load over an unsaved working lineup)
  memoryNote: "", // the sentence a remembered lineup that lost men leaves (A9): who is gone from this slate; one-shot, goes at the next click
  dkSelected: new Set(), // saved lineup ids ticked for Download DK CSV (dk-lineup-ui.js); page-only
  newTicked: new Set(), // Recently generated card uids ticked for Save, Download or Discard (upgrade C item L2); page-only
  labelPick: "", // the Saved list's Label filter (upgrade C item L3): "" all, lineup-tags.js NO_LABEL, or one label; page-only
  bulkStatus: "", // the sentence the last Label ticked or Move to top left when part of it did not hold
  dkStatus: "", // the sentence the last Download DK CSV left under its button

  // Saved lineups (Adam's "draw up a lineup, press Save, see it in a list").
  savedLineups: [], // server records: [{id, name, savedAt, slots:[{slot,playerId,name,team,pos,salary,proj,own}], salaryUsed, totalProj}]
  savedLoaded: false, // true once the current GET /api/lineups has resolved (success or failure)
  savedError: null, // the server's error.message from a failed GET (e.g. LINEUPS_UNREADABLE), else null
  saveName: "", // the name box's value, only read/committed at Save-click time so typing never re-renders
  loadedId: null, // id of the saved lineup the builder was loaded from (Save writes back to it), else null
  saving: false,
  saveError: null,
  saveTone: "error", // how saveError is drawn: "warn" for a refusal (nothing to save), "error" for a failure (row-message.js)
  saveConfirm: null, // a short "Saved ..." message shown once after a successful save
  releasedNote: null, // a Load's released-lock sentence {text, sig}, shown in the working lineup's head until the seats change
  renamingId: null, // id of the saved lineup currently showing its inline rename box, or null
  deleteConfirmId: null, // id of the saved lineup currently showing its inline "Delete this lineup?" prompt, or null
  lineupErrors: {}, // saved lineup id -> the server's message for a refused letter change; cleared by its next good PUT
  deleteErrors: {}, // saved lineup id -> why its delete did not happen (A12), one sentence on the card's Load and Delete row until the next try
  justSaved: new Set(), // the saved lineup ids the last Save or Save all saved: their Saved cards say "Just saved" (PROJECT.md Part 4 item 5); page-only
};

let savedFetchInFlightKey = null; // the season-week key a GET is currently in flight for, else null

/** Forgets the message a pool-row click made, and the row it sits beside (row-message.js, standard A14). */
export function clearAddMessage() {
  state.addError = null;
  state.addErrorId = null;
  state.addTone = undefined;
}

/** A write for a pool row failed (the reset x): the sentence sits beside that row in red (the project's rule: a failed write is shown beside the row). */
export function setPoolRowError(id, text) {
  state.addErrorId = String(id);
  state.addError = text || "The change was not saved.";
  state.addTone = "error";
  commit();
}

/** Forgets the loaded saved lineup and its prefilled name together (PROJECT.md Part 4 Lineups). */
export function clearLoaded() {
  state.loadedId = null;
  state.saveName = "";
}

/** Fires a GET for the saved lineups of `key` (a "season-week" string). Guarded by a module-level flag
 *  (not state.savedLoaded) keyed to `key` itself, so a re-render before the fetch resolves never starts a
 *  second request for the same week, but a week change (a new CSV upload, no page reload) always re-fires
 *  (🔵 finding: the list was previously fetched once per page load and never again). */
function loadSavedLineups(key) {
  if (savedFetchInFlightKey === key) return;
  savedFetchInFlightKey = key;
  getLineups()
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
      redrawEntries();
    })
    .catch((e) => {
      state.savedLineups = [];
      state.savedError = `Could not reach the server: ${e.message}`;
      state.savedLoaded = true;
      commit();
      redrawEntries();
    });
}

/** The identity Add and "already placed" checks compare on (🔵 finding 6): a board row's DraftKings id
 *  when it has one, else its own board id. Two board rows can be the same DraftKings player. */
export function dkIdentity(row) {
  const v = row?.dkId ?? row?.id;
  return v == null ? null : String(v);
}

function loadPersisted() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed;
    noteUnreadable("Optimizer choices", STORAGE_KEY); // wrong shape: named at the page's foot
    return null;
  } catch (e) {
    if (e instanceof SyntaxError) noteUnreadable("Optimizer choices", STORAGE_KEY); // bad JSON; blocked storage (a different error) is not damage
    return null;
  }
}

/** What this key still carries of the Optimizer: the per-player Max % and Min % boxes (per slate key), the card lists' sort, the mode and Cash's Want lists (per slate key). The working lineup and every
 *  setting (how many lineups, the caps, the rules, the stack, Spread defenses, the per-QB panels, the avoided games, Cash's count and Max per team) are the browser memory's (lineup-memory-sync.js, A9), per slate. */
export function savePersisted() {
  saveClassicMemory();
  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        playerMax: opt.playerMax, // per slate key: {id: "typed text"} (the pool's Max % boxes)
        playerMin: opt.playerMin,
        mode: opt.mode, // Cash mode job 3b, 2026-10-17: the switch and Cash's Want lists
        cash: { want: opt.cash.want },
        sort: opt.sort,
        countsV: COUNT_DEFAULTS_VERSION, // D9: a saved state without it that remembers a count of 1 takes the new default once (hydrateFromStorage)
      }),
    );
    clearUnreadable(STORAGE_KEY); // saved again: the damaged copy is replaced
    noteStoredChange(); // upgrade job D: the Min % and Max % boxes and Want lists go on to the app's copy (opt-sync.js)
  } catch (e) {
    // localStorage unavailable (private mode, quota, disabled) — state just won't survive a reload.
  }
}

let hydrated = false;
/** The Optimizer's remembered state read before the first board is asked for, so a page opened on the Cash tab asks for that tab's board first (app.js). */
export function hydrateOptimizer() {
  hydrateFromStorage();
}

// Cash mode job 3b, 2026-10-17: hydrate's slot normalising, also run on the slots a mode switch restores; null when `raw` is no nine-slot list.
const normalSlots = (raw) =>
  Array.isArray(raw) && raw.length === LINEUP_SLOTS.length
    ? raw.map((s, i) => (s && s.id != null ? { id: String(s.id), slot: LINEUP_SLOTS[i] } : null))
    : null;

/** Reads localStorage exactly once per page load. Everything it accepts is still subject to
 *  validateAgainstBoard() once a board exists (🔵 finding 1), so a stale slate never survives here. The settings and the working lineups are the browser memory's, read per slate when a slate is drawn
 *  (lineup-memory-sync.js syncLineupMemory); an older browser's one global lineup, still in this key, is moved into that memory here, before the first save of this key drops it (A9). */
function hydrateFromStorage() {
  if (hydrated) return;
  hydrated = true;
  const persisted = loadPersisted();
  if (!persisted) return;
  migrateLegacyLineups(persisted);
  opt.mode = persisted.mode === "cash" ? "cash" : "gpp"; // Cash mode job 3b
  opt.cash = cleanCashState(persisted.cash, persisted.countsV ?? null); // null: a state saved before the count defaults changed (D9)
  opt.sort = cleanSortState(persisted.sort, LOOK_SORT_KEYS);
  opt.playerMax = cleanPlayerMax(persisted.playerMax);
  opt.playerMin = cleanPlayerMax(persisted.playerMin);
  // The per-QB panels, Spread defenses and Cash's count, Max per team and avoided games an older browser kept here are carried by migrateLegacyLineups to the first main slate; later saves of this key leave them out.
  // Older saved state may still carry the removed Build's objective / maxFromTeam / stackQbWith; they are ignored
  // and dropped on the next save.
}

let lastValidatedBoard = null;
export let lastSavedKey = null; // "season-week" the saved-lineups list was last requested for (read by lineup-saved.js; assigned only here)

/** The season-week the saved-lineups list is keyed to (🔵 finding: a new CSV upload changes the week
 *  without a page reload, and the saved list must follow it rather than keep showing last week's). */
export function seasonWeekKey(board) {
  return `${board?.slate?.season ?? ""}-${board?.slate?.week ?? ""}`;
}

/** Re-validates locks, excludes and slots against whatever board is current (🔵 finding 1). Runs whenever
 *  a fresh board object lands (compared by reference, not a one-time "loaded" flag), including the very
 *  first render, so a reload, a re-upload or a slate change never leaves a dangling id behind. Also
 *  re-fetches the saved-lineups list whenever the board's own season/week changed, not on a one-shot flag,
 *  so a new week's upload shows that week's saved lineups without a page reload. */
function validateAgainstBoard(board) {
  if (!board || board === lastValidatedBoard) return;
  const before = lastValidatedBoard; // the board the lineup was last checked against: where a man who is gone from this one can still be named
  lastValidatedBoard = board;
  opt.cashUndo = null; // Cash 3b fix round 2, 2026-10-17: a snapshot made on another board never comes back past this check
  const savedKey = seasonWeekKey(board);
  const sameWeek = savedKey === lastSavedKey;
  if (savedKey !== lastSavedKey) {
    lastSavedKey = savedKey;
    state.savedLoaded = false;
    state.savedLineups = [];
    state.savedError = null;
    clearLoaded();
    loadSavedLineups(savedKey);
    resetOptimizerResults(); // new lineups belong to the week they were made for
    clearMustHave(); // the players he filtered by belong to that week too
    opt.avoid.clear(); // avoid-game picks are games of that week
    opt.cash.avoid = []; // Cash mode job 3b: the same for cash's avoided games
    clearAddMessage(); // a refusal beside a row of last week's pool is not this week's
    state.dkSelected.clear(); // last week's ticked saved lineups, and the last download's sentence, are not this week's
    state.newTicked.clear();
    state.labelPick = "";
    state.bulkStatus = "";
    state.dkStatus = "";
  }
  const rowById = new Map((board.rows ?? []).map((r) => [String(r.id), r]));
  // A9: a re-upload or a refresh of the same week that no longer has a man (a new id, or he left the file) takes him out, and a sentence names him; his name is the old board's or the memory's, never blank.
  const lost = sameWeek
    ? [...new Set([...state.slots.filter(Boolean).map((s) => String(s.id)), ...state.locks, ...state.includes])].filter(
        (id) => !rowById.has(id),
      )
    : [];
  if (lost.length) state.memoryNote = droppedMenSentence(lost, before);
  for (const id of [...state.locks]) if (!rowById.has(id)) state.locks.delete(id);
  for (const id of [...state.includes]) if (!rowById.has(id)) state.includes.delete(id); // as locks go
  for (const id of [...state.excludes]) if (!rowById.has(id)) state.excludes.delete(id);
  for (const key of Object.keys(opt.cash.want)) opt.cash.want[key] = opt.cash.want[key].filter((id) => rowById.has(id)); // Cash mode job 3b: Want ids off the board go, as locks do
  for (const map of [...Object.values(opt.playerMax), ...Object.values(opt.playerMin)])
    for (const id of Object.keys(map)) if (!rowById.has(id)) delete map[id];
  state.slots = state.slots.map((s, i) => {
    if (!s) return null;
    if (!rowById.has(String(s.id))) return null; // no row on this board: drop it
    return { id: String(s.id), slot: LINEUP_SLOTS[i] }; // rebuilt fresh; nothing else is ever stored
  });
}

export let lastContainer = null;

/** The season-week the Entries section loads for, or null when no board or week is loaded yet. */
function entriesWeekKey(board) {
  return board?.slate?.season != null && board?.slate?.week != null ? seasonWeekKey(board) : null;
}

let lastMessageScope = null; // "slate|optimizer mode|board mode" the one-shot messages were made under
/** Item 17 (round 3 fixes): the messages a click leaves (`Saved "..."`, the DK status, a refused pool click) belong to the slate and mode they
 *  were made in; a different slate or mode starts clean. */
function dropStaleMessages(board) {
  const scope = `${slateKeyOf(board)}|${opt.mode}|${boardModeOf(board)}`;
  if (lastMessageScope !== null && scope !== lastMessageScope) {
    state.dkStatus = "";
    state.saveConfirm = null;
    clearAddMessage();
  }
  lastMessageScope = scope;
}

/** The Optimizer's state brought up to the board without drawing its panel: the player card reads and writes it from any tab, before the panel was ever drawn too (a write there must not save over the remembered choices with empty ones). */
export function syncLineupState(board) {
  hydrateFromStorage();
  validateAgainstBoard(board);
  syncLineupMemory(board);
}

let lastFiltersJson = null; // the filters as of the last draw: a draw after a filter changed puts the table back in view (keepPoolHeadInView)

export function renderLineupPanel(container, callbacks) {
  const filtersNow = JSON.stringify(storableClassicFilters(store.get().filters));
  const filtersChanged = lastFiltersJson !== null && filtersNow !== lastFiltersJson;
  lastFiltersJson = filtersNow;
  lastContainer = container;
  if (callbacks) setPoolCallbacks(callbacks);
  hydrateFromStorage();
  validateAgainstBoard(store.get().board);
  syncLineupMemory(store.get().board); // A9: after the board check (a new week clears the avoided games), so the remembered ones are the slate's own
  dropStaleMessages(store.get().board);
  if (state.loadedId && state.savedLoaded && !state.savedLineups.some((l) => l.id === state.loadedId)) clearLoaded();
  pruneQbStacks(store.get().board);
  syncOptimizerSlate();
  dropFullRefusal();
  syncKeptBuilds(store.get().board, slateKeyOf(store.get().board), opt.tabs, commit); // NBA parity batch 11: the slate's builds kept on the server come onto the tabs
  wirePoolEdits(container, { rowOf: (id) => store.get().board?.rows.find((r) => String(r.id) === String(id)) }); // C9, C17: the pool's typed Proj and Own (one listener on the mount)
  wireStaleMessages(container, {
    hasAny: () =>
      Boolean(
        state.dkStatus ||
        state.bulkStatus ||
        state.saveConfirm ||
        state.addError ||
        state.memoryNote ||
        limitRefusals().length,
      ),
    clear: () => {
      state.dkStatus = "";
      state.bulkStatus = "";
      state.saveConfirm = null;
      state.memoryNote = "";
      clearAddMessage();
      dropOlderLimitRefusals(container);
    }, // a refused Min % / Max % text made in this very press stays (limit-box.js)
    press: noteLimitPress,
    selector:
      ".dk-status, .row-msg-warn, .row-msg-notice, .lineup-status:not(.lineup-status-error):not(.lineup-status-warning)", // a notice such as `Saved "..."`, the DK status, an amber refusal
  });
  const openLimit = takeOpenLimit(); // a Min % or Max % box he is typing in survives the redraw with its text and focus (A3)
  const openEdit = takePoolEdit(container); // so does a typed Proj or Own box
  const optTop = container.querySelector?.(".work > .opt")?.scrollTop ?? 0; // the Optimizer panel scrolls on its own: a press inside it must not throw it back to its top
  const listTop = container.querySelector?.(".work > :not(.opt)")?.scrollTop ?? 0; // so does the player list while he picks men for a rule (look/rules.css)
  const seatsTop = container.querySelector?.(".work > .opt > .lu.wk")?.scrollTop ?? 0; // and the working lineup inside the column (opt-column.js)
  // The sticky filter bar stays one element across redraws. It is parked only after the reads above and the markup below (which reads
  // scroll positions too): a layout forced with the bar gone lets scroll anchoring move a scrolled-down page up by the bar's height.
  const html = panelHtml();
  const parkedTop = parkPoolTop(container);
  container.innerHTML = html;
  seatPoolTop(container, parkedTop);
  paintLineupStrip(container.querySelector?.("#lineup-strip"), stripData(), (key) => {
    removeStripMan(Number(key));
    commit();
  });
  wire(container);
  restoreOpenLimit(container, openLimit);
  restorePoolEdit(container, openEdit, {
    rowOf: (id) => store.get().board?.rows.find((r) => String(r.id) === String(id)),
  });
  if (optTop > 0) container.querySelector(".work > .opt")?.scrollTo?.(0, optTop);
  if (listTop > 0) container.querySelector(".work > :not(.opt)")?.scrollTo?.(0, listTop);
  if (seatsTop > 0) container.querySelector(".work > .opt > .lu.wk")?.scrollTo?.(0, seatsTop);
  focusOpenConfirm(container);
  focusOpenRename(container, state.renamingId); // the rename box takes the keyboard when it opens, its name selected
  syncStarredQbChip();
  fitNames(container);
  if (filtersChanged) keepPoolHeadInView(); // a filter from far down that shrank the table leaves him at the table, not past it
  refreshBuildNotice(); // A15: the notice under the filter bar follows the build's state and where the Build row is
  const tabCount = typeof document !== "undefined" ? document.querySelector?.("button[data-tab='lineups']") : null; // not the page's body, which carries data-tab too
  if (tabCount) tabCount.innerHTML = `Lineups${newMarkHtml(lineupsNewNow(), 'id="lineups-tab-count"')}`; // the NEW on the Lineups tab follows a build without a whole-page redraw
}

// The player list draws its next rows before he reaches the end of the drawn ones; a capture listener also hears a tablet's list, which scrolls in its own box.
let growing = false;
if (typeof document !== "undefined" && document.addEventListener)
  document.addEventListener(
    "scroll",
    () => {
      if (growing) return;
      growing = true;
      requestAnimationFrame(() => {
        growing = false;
        const more = document.getElementById("pool-more");
        if (!more || !more.offsetParent || more.getBoundingClientRect().top > window.innerHeight * 2) return;
        drawMorePoolRows();
        renderLineupPanel(lastContainer);
      });
    },
    { passive: true, capture: true },
  );

/** The Lineups count beside its tab: every built lineup on the page, both modes (each mode's newest build, Adam's Monday orders item 1). */
export const lineupsCountNow = () => opt.tabs[opt.mode === "cash" ? "cash" : "gpp"].results?.lineups.length ?? 0; // the mode on show, as the Lineups page counts it

/** How many of those the Lineups page has not shown him yet (new-lineups.js). */
export function lineupsNewNow() {
  const r = opt.tabs[opt.mode === "cash" ? "cash" : "gpp"].results;
  return unseenCount([r && { id: r.buildId, lineups: r.lineups }]);
}

// A15 (round 5): there is no sticky Build footer. The Build row (the summary and the button) sits under the settings, the pool and then the results run down the page, and a build that ends with its
// button off screen says `Build finished.` with a link to the results (build-notice.js, lineup-optimizer.js doGenerate).

let entriesContainer = null; // the Entries tab's panel, once drawn (rules repo 2026-10-17)

/** The Entries tab (rules repo 2026-10-17: its own tab, it was a section under the Optimizer). It reads the saved lineups
 *  this module holds, so it does the same first steps as renderLineupPanel (storage read once, then the board check that
 *  starts the saved-lineups load); nothing of the Optimizer's own DOM is needed. */
export function renderEntriesPanel(container) {
  entriesContainer = container;
  const board = store.get().board;
  hydrateFromStorage();
  validateAgainstBoard(board);
  container.innerHTML = renderEntriesSection(state.savedLineups, board?.slates ?? [], entriesWeekKey(board));
  wireEntries(container, {
    weekKey: entriesWeekKey(board),
    getSaved: () => state.savedLineups,
    getFileContext: () => store.get().board?.slates ?? [],
  });
}

// The saved-lineups list arrives after the first draw; the Entries tab, when it is the one on screen, is drawn again then.
function redrawEntries() {
  if (entriesContainer && !entriesContainer.hidden) renderEntriesPanel(entriesContainer);
}

export { snapPanelMaxHeight }; // scroll-panels.js holds the one copy (a leaf: it imports only expand.js)

export function commit() {
  savePersisted();
  if (lastContainer) renderLineupPanel(lastContainer);
}

/** What a finished save changes (PROJECT.md Part 4 Lineups): {discard} for a week changed under the request; a Load or
 *  Clear lineup made during the save keeps its loadedId and name; NOT_FOUND and READ_ONLY unload the edited lineup. */
export function afterSave({
  data,
  name,
  editId,
  weekChanged,
  loadedAtStart,
  loadedNow,
  slateChanged = false,
  modeChanged = false,
  savedNameOf = () => null,
}) {
  if (weekChanged) return { discard: true };
  const moved = slateChanged || modeChanged || loadedNow !== loadedAtStart; // a slate or a tab switched under the request: the list is updated, but the new lineup is not loaded (nor its name put in the box) on a slate or tab it was not made on (Part F)
  // Men already saved (Adam 6:30 PM 11-09), a new lineup or a loaded one edited into another's twin: no refusal, no second copy, a plain notice naming
  // where they are. Nothing else moves: the loaded lineup and the name box stay as they were (the server wrote nothing).
  if (isAlreadySavedAnswer(data))
    return { saveConfirm: alreadySavedText(savedNameOf(data.duplicateOf)), alreadySavedId: data.duplicateOf ?? null };
  if (!data || data.ok === false) {
    const code = data?.error?.code;
    const unload = editId && (code === "NOT_FOUND" || code === "READ_ONLY");
    const out = {
      saveError: data?.error?.message ?? "Could not save the lineup.",
      dropId: editId && code === "NOT_FOUND" ? editId : null,
    };
    return moved ? out : { ...out, loadedId: unload ? null : loadedNow };
  }
  const shown = data.lineup?.name;
  const out = { saveConfirm: editId ? `Updated "${shown ?? name}".` : `Saved "${shown ?? ""}".` };
  return moved ? out : { ...out, loadedId: editId ?? data.lineup?.id ?? null, saveName: shown ?? name };
}

// --------------------------------------------------------------------------------------------------------
// Optimizer (PROJECT.md Part 4 "Optimizer"; DECISIONS.md D55 as amended 2026-10-10, D43, D32, D57).
// "Make N more lineups from these locks": the slots Adam has filled (a pool Lock places the player in a slot, then locks him) are the locks, the D55
// rules are toggle chips (all on), and the per-position maximum exposure boxes are his own (blank = no cap).
// POST /api/lineup/generate returns lineups that are NOT saved; each card is saved through the existing
// save-lineup route or discarded. The form's values live in `opt` (typed text is kept as typed), so the whole
// panel can re-render without losing a box; only the pool's per-player Max % boxes go to localStorage (with the
// locks). The results are two tabs, New and Saved, each with its own exposure (D74).
// --------------------------------------------------------------------------------------------------------

export const OPT_MAX_COUNT = 500; // upgrade C item O5 (Adam 2:48 PM 12-24): server/lineup/generate-request.js GENERATE_MAX_COUNT
export const OPT_MAX_UNIQUE = 8;
export const OPT_DEFAULT_COUNT = 5;
export const OPT_DEFAULT_UNIQUE = 1;
// D73: the QB stack's choices (server/lineup/multi.js STACK_OWN_MAX / STACK_OPP_MAX). The request's slate-wide numbers are always "0 or more", no stack rule:
// each quarterback's own numbers are set in QB stacks, and a number saved earlier is never read back.
export const OPT_STACK_OWN_MAX = 4;
export const OPT_STACK_OPP_MAX = 3;
export const OPT_DEFAULT_STACK = { stackOwn: 0, stackOwnOrMore: true, stackOpp: 0, stackOppOrMore: true };
export const OPT_BUSY_TEXT = "Another set of lineups is still being made. Try again in a moment.";

/** The four D55 rules, in the server's rule keys (server/lineup/multi.js RULE_KEYS), with Adam's chip words. The QB
 *  stack is set per quarterback in QB stacks instead (D73). */
export const OPT_RULES = [
  { key: "starredQbOnly", label: "Starred QBs only" },
  { key: "noSameTeamRbs", label: "no same-team RBs" },
  { key: "noSameGameRbs", label: "no same-game RBs" },
  { key: "noDstVsOwnPlayers", label: "no DST vs own players" },
];

// 🔵 2026-10-17: the rule keys named once; each OPT_RULES key sits in exactly one group (Pool or Build) of the panel.
export const RULE_GROUPS = Object.freeze({
  pool: ["starredQbOnly"],
  build: ["noSameTeamRbs", "noSameGameRbs", "noDstVsOwnPlayers"],
});

export const opt = {
  mode: "gpp", // Cash mode job 3b, 2026-10-17: "gpp" | "cash"; the slots, locks and excludes in `state` belong to this mode
  cash: defaultCashState(), // cash's own settings and Want lists (lineup-cash.js)
  stash: {}, // the other mode's slots, locks, excludes, loadedId and name for this page view only (swapModeStash); the browser memory holds them per slate and mode (lineup-memory-sync.js), the stash is the fallback of a browser with no storage
  cashUndo: null, // {slots, locks, after, names}: the build before the last "Make them Must and rebuild" and the one it left (after); page-only
  count: String(OPT_DEFAULT_COUNT),
  minUnique: String(OPT_DEFAULT_UNIQUE),
  maxTotalOwn: "", // R88 Max total own, GPP only: percent text as typed; blank = none (remembered per slate, as minUnique is)
  fast: false, // the Fast build (Adam 2:25 PM 12-26), GPP only: false is the exact build (remembered per slate, as minUnique is)
  maxExp: { QB: "", RB: "", WR: "", TE: "", DST: "" }, // percent text as typed; blank = no cap
  rules: Object.fromEntries(OPT_RULES.map((r) => [r.key, ruleOn({}, r.key)])), // Starred QBs only starts off (C12); the others on
  objective: "proj", // one of OBJECTIVES' values (effectiveObjective decides what a build uses)
  maxPerTeam: "", // "" (no limit) or "1".."8", set by Apply all in the Team and game limits grid
  ...OPT_DEFAULT_STACK, // D73: stackOwn / stackOpp numbers and their "or more" ticks
  avoid: new Set(), // game ids such as "DET@ARI"
  // Per-player Max % from the pool's boxes, per slate key ("main" or a second slate's key): {id: text as typed}.
  // Mirrored to localStorage with the locks (savePersisted); Clear lineup leaves it, as it leaves every Optimizer setting.
  playerMax: {},
  playerMin: {}, // the Min % boxes, shaped like playerMax (PROJECT.md Part 4 Optimizer (Min % and soft rules, Adam 2026-10-17))
  qb: newQbState(), // per-QB stack settings (lineup-qb-stacks.js), keyed by player id, persisted with the locks
  spreadDst: false, // "Spread defenses", per slate in the browser memory
  variancePos: { QB: "", RB: "", WR: "", TE: "", DST: "" }, // GPP Variance % per position, text as typed; blank = none (variance-pos.js), per slate in the browser memory
  exp: defaultExpState("classic"), // the one exposure table's sort and Pos filter {col, dir, filter} (lineup-exposure.js, A10), kept in the browser
  sort: cleanSortState(null, LOOK_SORT_KEYS), // the card lists' sort, per tab: {new: {key, dir}, saved: {key, dir}}, persisted (lineup-sort.js)
  generating: false,
  stopping: false, // Stop was pressed and the build is ending: the button reads "Stopping..." (lineup-stop.js)
  stopError: "", // the sentence under Stop when the server did not hear it (optimizer standard D18)
  saving: false,
  // Part F: each tab's own batch, messages and filter (lineup-tabs.js): resultsTab, mustHave, mustHaveNames, doneNote, error, errorTone, saveError, saveTone, formError and results (results: {slateKey,
  // lineups: [{uid, ids, salary, proj, players, saved?}], notes, builtIn} or null; mustHave: Adam 2026-10-11, "only lineups with" these players, page-only, cleared when the slate or week changes) are properties
  // of `opt` that read and write the tab on screen.
  tabs: newClassicTabs(),
};
bindClassicTabFields(opt);

export function resetOptimizerResults() {
  clearTabBuilds(opt);
  resetBuildNotice(); // what the last build left under the filter bar belongs to the slate it was made for
}

export function clearMustHave() {
  clearTabFilters(opt);
}

export const boardRowMap = (board) => new Map((board?.rows ?? []).map((r) => [String(r.id), r]));
export const listedQbIds = (rows) =>
  new Set(listedQbs(rows, lockedIds(state.slots, state.locks)).map((r) => String(r.id)));

function pruneQbStacks(board) {
  if (board && pruneEntries(opt.qb.entries, boardRowMap(board))) savePersisted();
}

export function qbStacksForRequest(board, notes) {
  return qbStacksPayload(
    opt.qb.entries,
    boardRowMap(board),
    listedQbIds(activeSlateRows(board)),
    notes,
    lockedIds(state.slots, state.locks),
  );
}

const includeStash = {}; // mode -> the Every lineup ids it had when the page last left it (page-only)

/** The mode switch: the build on screen goes under its mode and the other mode's comes back, through hydrate's slot
 *  normalising and the board check (🔵 on 3a). */
export function setMode(next) {
  if ((next !== "gpp" && next !== "cash") || next === opt.mode) return;
  const wrote = saveClassicMemory(); // the mode on screen goes under its own name in this slate's memory before the other mode's comes back
  const swapped = swapModeStash(
    {
      slots: state.slots,
      locks: [...state.locks],
      lockSeated: [...state.lockSeated],
      excludes: [...state.excludes],
      loadedId: state.loadedId,
      saveName: state.saveName,
      stash: opt.stash,
    },
    opt.mode,
    next,
  );
  state.slots = normalSlots(swapped.slots) ?? new Array(LINEUP_SLOTS.length).fill(null);
  state.locks = new Set(swapped.locks.map(String));
  state.lockSeated = new Set(swapped.lockSeated.map(String));
  // Every lineup is each tab's own, as its locks are: the page-only copy here, the memory's (restoreForMode below) when there is one.
  includeStash[opt.mode] = [...state.includes];
  state.includes = new Set(includeStash[next] ?? []);
  state.excludes = new Set(swapped.excludes.map(String));
  state.loadedId = swapped.loadedId;
  state.saveName = swapped.saveName;
  opt.stash = swapped.stash;
  opt.mode = next;
  state.memoryNote = restoreForMode(store.get().board, next, wrote); // A9: the build the new mode remembered for this slate (the page-only copy above when nothing is remembered, or when the write was refused: the memory is then behind this page); a man off the slate on screen never passes
  opt.cashUndo = null;
  state.addError = null;
  lastValidatedBoard = null; // validateAgainstBoard runs again on the restored build
  validateAgainstBoard(store.get().board);
  resetBuildNotice(); // the notice under the filter bar is the last build's, which may be the other tab's
  commit();
}

let lastOptSlateKey;
/** New lineups belong to the slate they were made for (D57): switching the active slate clears them. */
function syncOptimizerSlate() {
  const key = store.get().activeSlateKey ?? null;
  if (key !== lastOptSlateKey) {
    if (lastOptSlateKey !== undefined) {
      resetOptimizerResults();
      clearMustHave(); // Adam 2026-10-11: the "only lineups with" players are cleared when the slate changes
      clearAddMessage();
    }
    lastOptSlateKey = key;
  }
}

// Re-exports: every name this module exported before the split is still importable from here (tabs.js, the tests and the site build import them).
export {
  setPoolCallbacks,
  slotPlayerHtml,
  savedLineupSlotHtml,
  savedLineupCardHtml,
  savedLineupPlayers,
  savedLineupFigures,
  saveControlsHtml,
  poolStarClick,
  rightColumnHtml,
  lineupTotalsOf,
  ruleRowsHtml,
  starredQbQualifiers,
  starredQbNote,
  avoidChipsHtml,
  optLineupCardHtml,
  optNotesHtml,
  bendsLineHtml,
  unmetLineHtml,
  cardIsSaved,
} from "./lineup-view.js?v=fdba74898c";
export {
  parseWhole,
  parsePct,
  parseMaxTotalOwn,
  maxTotalOwnProblem,
  exposureProblem,
  exposureOfLineups,
  lineupSetKey,
  savedSetKeys,
  savedForSlate,
  uniqueSavedName,
  playerMaxProblem,
  playerMinProblem,
  minSlotsFull,
  minSlotWords,
  dkKeyOfRow,
  minRowOut,
  pairClash,
  lockStackRefuses,
  minLockSkips,
  playerMinPositionProblem,
  lockedIds,
  requestCount,
  minProblemFor,
  buildGenerateSettings,
  buildGeneratePayload,
  slotsForSave,
} from "./lineup-optimizer.js?v=fdba74898c";
// R87: the names moved to lineup-slots.js, lineup-saved.js and lineup-filter-chips.js, still importable from here.
export { computeTotals, unlockPool, lockPool, removeSlot, pickPoolRow, placeBySlotName } from "./lineup-slots.js?v=fdba74898c";
export { savePayload, lineupBusy, doLoadLineup, workingLineupUnsaved, clearAllHasContent } from "./lineup-saved.js?v=fdba74898c";
export {
  togglePoolOnly,
  clearPoolOnly,
  choosePoolView,
  poolViewNow,
  syncStarredQbChip,
  starredQbViewNow,
  toggleStarredQbOnly,
} from "./lineup-filter-chips.js?v=fdba74898c";
