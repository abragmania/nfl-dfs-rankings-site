// The classic Optimizer's saved-lineup actions: Save and Save as new (seated as DraftKings seats a full lineup), a saved
// card's rename, letter and delete (one guarded PUT per card, its busy set lineupBusy and its counters held here, the one
// copy), Load (asking first over unsaved work, C11) and Clear lineup. They read and write lineup.js's one `state` and
// `opt`, and read its lastSavedKey and lastContainer; lineup.js re-exports every name here, so no caller changed.
// Moved out of lineup.js unchanged when it passed the 600-line cap (RULES.md R87); afterSave stays in lineup.js.
import { store } from "./state.js?v=bac8383e3a";
import { showBand } from "./show-band.js?v=bac8383e3a"; // A15: a Load brings the whole band into view
import { currentMemoryKey } from "./lineup-memory-sync.js?v=bac8383e3a"; // A9: the browser's memory of the settings and the working lineups, per slate
import { handBuild } from "./lineup-builds.js?v=bac8383e3a";
import { postLineup, putLineup, deleteLineup } from "./api.js?v=bac8383e3a";
import { reseatClassic, kickoffLookup } from "./classic-seat.js?v=bac8383e3a";
import { lineupModeOf } from "./lineup-cash.js?v=bac8383e3a";
import { requestTab } from "./lineup-tabs.js?v=bac8383e3a"; // Part F: GPP and Cash each keep their own batch, messages and filter
import { savedOfActiveSlate, openSetops, FOLD_KEY } from "./lineup-view.js?v=bac8383e3a";
import { tabOfUid } from "./lineup-optimizer-saves.js?v=bac8383e3a";
import { slotsForSave } from "./lineup-optimizer-request.js?v=bac8383e3a";
import { clearLineupHasContent, clearedLineup } from "./lineup-clear.js?v=bac8383e3a"; // B6: Clear lineup empties the slots and their locks, never the excludes
import { notDeletedText } from "./delete-words.js?v=bac8383e3a"; // A12: the one sentence a failed delete leaves
import {
  boardModeOf,
  slateKeyOf,
  uniqueSavedName,
  savedSetKeys,
  lineupSetKey,
  rereadSavedLineups,
} from "./lineup-optimizer.js?v=bac8383e3a";
import { alreadySavedText, loadedText } from "./save-outcome.js?v=bac8383e3a"; // a Save of a lineup already saved says where it is, never refuses (Adam 6:30 PM 11-09)
import { placeBySlotName } from "./lineup-slots.js?v=bac8383e3a";
import {
  state,
  opt,
  LINEUP_SLOTS,
  commit,
  clearLoaded,
  afterSave,
  setMode,
  boardRowMap,
  lastSavedKey,
  lastContainer,
} from "./lineup.js?v=bac8383e3a";

// --------------------------------------------------------------------------------------------------------
// Saved lineups
// --------------------------------------------------------------------------------------------------------

/** The {slot, playerId} list sent for the filled slots (the server fills in the rest of the snapshot). */
export function savePayload(slots) {
  return slots.map((s, i) => (s ? { slot: LINEUP_SLOTS[i], playerId: String(s.id) } : null)).filter(Boolean);
}

/** Saves the placed players: a loaded lineup is edited in place (PUT); Copy and a save with nothing loaded POST a new
 *  one and load it (PROJECT.md Part 4 Lineups). Only a wholly empty lineup is refused here. */
export async function doSaveLineup(name, { asNew = false } = {}) {
  if (state.saving) return;
  let slotsPayload = savePayload(state.slots);
  if (slotsPayload.length === LINEUP_SLOTS.length) {
    // A complete hand-built lineup is seated as the DraftKings download seats it (the latest kickoff in FLEX), in the saved record and on the screen (classic-seat.js); a partly filled one is never moved.
    const board = store.get().board;
    const seated = reseatClassic(
      slotsPayload,
      boardRowMap(board),
      kickoffLookup(board),
      slateKeyOf(board),
      board?.slates,
    );
    if (seated !== slotsPayload) {
      slotsPayload = seated.map((s) => ({ slot: s.slot, playerId: s.playerId }));
      state.slots = placeBySlotName(seated.map((s) => ({ slot: s.slot, id: s.playerId })));
    }
  }
  if (slotsPayload.length === 0) {
    state.saveError = "Add at least one player to the lineup before saving.";
    state.saveTone = "warn"; // a refusal, not a failure: amber (row-message.js)
    state.saveConfirm = null;
    commit();
    return;
  }
  state.saving = true;
  state.saveError = null;
  state.saveConfirm = null;
  state.saveName = name;
  commit();
  const editId = !asNew && state.loadedId ? state.loadedId : null;
  const keyAtStart = lastSavedKey;
  const slateAtStart = currentMemoryKey();
  const loadedAtStart = state.loadedId;
  const modeAtStart = opt.mode;
  const slate = slateKeyOf(store.get().board);
  // A cash hand save records the board's Cash basis (board.mode.cashMode), as a cash batch does (code review of a9455a0, MUST 1
  // follow-up); a board naming none records no boardMode. A GPP hand save keeps the header's mode.
  const handMode = opt.mode === "cash" ? store.get().board?.mode?.cashMode : boardModeOf(store.get().board);
  let data = null;
  let failure = null;
  try {
    data = editId
      ? await putLineup(editId, { name, slots: slotsPayload, slate })
      : await postLineup({
          name: asNew
            ? uniqueSavedName(
                name,
                savedOfActiveSlate(null).map((l) => l.name),
              )
            : name,
          slots: slotsPayload,
          slate,
          ...(opt.mode === "cash" ? { mode: "cash" } : {}),
          build: handBuild(handMode),
        }); // Cash mode job 3b: names stay unique across both modes; a new lineup carries the mode on screen (Cash 3b fix round: only "cash" is sent, so GPP files keep their old shape)
  } catch (e) {
    failure = `Could not reach the server: ${e.message}`;
  }
  const savedNameOf = (id) => state.savedLineups.find((l) => l.id === id)?.name ?? null;
  const after = afterSave({
    data,
    name,
    editId,
    weekChanged: lastSavedKey !== keyAtStart,
    loadedAtStart,
    loadedNow: state.loadedId,
    slateChanged: currentMemoryKey() !== slateAtStart,
    modeChanged: opt.mode !== modeAtStart,
    savedNameOf,
  });
  if (!after.discard) {
    if (after.alreadySavedId && !savedNameOf(after.alreadySavedId)) {
      // saved from another tab or device: read the list again so the Saved tab shows it, and name it
      await rereadSavedLineups();
      if (savedNameOf(after.alreadySavedId)) after.saveConfirm = alreadySavedText(savedNameOf(after.alreadySavedId));
    }
    if (Array.isArray(data?.lineups)) state.savedLineups = data.lineups;
    if (after.dropId) state.savedLineups = state.savedLineups.filter((l) => l.id !== after.dropId);
    if ("loadedId" in after) state.loadedId = after.loadedId;
    if ("saveName" in after) state.saveName = after.saveName;
    state.saveError = failure ?? after.saveError ?? null;
    state.saveTone = "error"; // the server's answer or a lost connection: a failure
    state.saveConfirm = after.saveConfirm ?? null;
    if (!failure && data && data.ok !== false && data.lineup?.id) state.justSaved = new Set([data.lineup.id]); // Saved marks what was just saved
  }
  state.saving = false;
  commit();
}

export const lineupBusy = new Set(); // saved lineup ids with a card PUT in flight: their letter and rename Save are disabled
const lineupPutSeq = new Map(); // saved lineup id -> the number of its newest card PUT (busy and its refusal are per lineup)
let lineupPutLast = 0; // 🔵/👁 2026-10-17: one counter across all lineups' card PUTs
let lineupPutApplied = 0; // the newest card PUT whose answer set savedLineups; an older answer never replaces it

/** The one PUT of a saved card (letter, rename; 🔵 2026-10-17): busy until answered, only the newest answer per lineup
 *  and week counts; a refusal stays on the card until its next good PUT. True when the change held and its list is shown. */
async function putLineupGuarded(id, body) {
  const mine = ++lineupPutLast;
  lineupPutSeq.set(id, mine);
  lineupBusy.add(id);
  const keyAtStart = lastSavedKey;
  commit();
  let data = null;
  let failure = null;
  try {
    data = await putLineup(id, body);
  } catch (e) {
    failure = `Could not reach the server: ${e.message}`;
  } finally {
    if (lineupPutSeq.get(id) === mine) lineupBusy.delete(id);
  }
  if (lineupPutSeq.get(id) !== mine || lastSavedKey !== keyAtStart) return false;
  if (!failure && data && data.ok !== false && Array.isArray(data.lineups)) {
    delete state.lineupErrors[id];
    if (mine < lineupPutApplied) return false; // a newer card PUT's list (any lineup) is already shown
    lineupPutApplied = mine;
    state.savedLineups = data.lineups;
    return true;
  }
  state.lineupErrors[id] = failure ?? data?.error?.message ?? "Could not save that change.";
  return false;
}

export async function doRenameLineup(id, name) {
  state.renamingId = null;
  if ((await putLineupGuarded(id, { name })) && id === state.loadedId) {
    state.saveName = state.savedLineups.find((l) => l.id === id)?.name ?? state.saveName;
  }
  commit();
}

/** A saved card's letter (Adam 2026-10-17, entries fill plan 7a). */
export async function doLineupPut(id, payload) {
  await putLineupGuarded(id, payload);
  commit();
}

/** A12 (round 3): a delete that did not happen says so on the card (the badge the card keeps for a refused change), in red, until the next try or a good answer. */
export async function doDeleteLineup(id) {
  state.deleteConfirmId = null;
  delete state.deleteErrors[id];
  commit();
  try {
    const data = await deleteLineup(id);
    if (data && data.ok !== false && Array.isArray(data.lineups)) state.savedLineups = data.lineups;
    else state.deleteErrors[id] = notDeletedText({ data }); // one plain red sentence on the card's Load and Delete row, the same words as Showdown's (A12, item 16)
  } catch (e) {
    console.warn("Delete: the request did not come back", e);
    state.deleteErrors[id] = notDeletedText({ error: e });
  }
  commit();
}

/** What a Load's id names: a saved lineup, or a generated card ("new:<uid>"), which goes in as a lineup not yet saved (no id, no name). */
function loadable(id) {
  if (!String(id).startsWith("new:")) return state.savedLineups.find((l) => l.id === id);
  const uid = String(id).slice(4);
  const results = opt.tabs[tabOfUid(uid)]?.results;
  const made = results?.lineups.find((l) => l.uid === uid);
  return made && { id: null, name: "", mode: results.mode, slots: slotsForSave(made.players) };
}

/** Puts a saved or generated lineup's players back into the builder's slots, replacing whatever is there, via
 *  placeBySlotName() — so an off-slate player (dropped by validateAgainstBoard on the next render) and
 *  totals/locks behave exactly as they do after any other slot change. C11 (round 3): the old locks go with the old lineup, and the slots come into
 *  view (A12), since a saved card can be far below them. */
export function doLoadLineup(id) {
  const lineup = loadable(id);
  if (!lineup) return;
  state.confirm = null;
  const mode = lineupModeOf(lineup);
  if (mode !== opt.mode) {
    // Part F: a lineup loads into its own mode's working lineup, on its own board; a Save then writes back to it
    requestTab(mode, () => {
      setMode(mode);
      placeLoadedLineup(lineup);
    });
    return;
  }
  placeLoadedLineup(lineup);
}

function placeLoadedLineup(lineup) {
  openSetops.delete(FOLD_KEY); // D70: the lineup he loaded is in view, not under open Build settings
  const board = store.get().board;
  const seated = reseatClassic(
    lineup.slots ?? [],
    boardRowMap(board),
    kickoffLookup(board),
    slateKeyOf(board),
    board?.slates,
  ); // an older record is seated as DraftKings seats it, here and wherever it is drawn (classic-seat.js)
  state.slots = placeBySlotName(seated.map((s) => ({ slot: s.slot, id: s.playerId })));
  // A lock on a man the loaded lineup holds stays; any other is released, and the Load says so.
  const held = new Set(state.slots.filter(Boolean).map((s) => String(s.id)));
  const released = [...state.locks].filter((id) => !held.has(String(id)));
  for (const id of released) state.locks.delete(id);
  const rowById = boardRowMap(board);
  state.loadedId = lineup.id;
  state.saveName = lineup.name ?? "";
  state.saveError = null;
  // a Load says where the lineup went (walkthrough friction, PROJECT.md Part 4 item 5); one that released a lock says so in the working lineup's head, not under Save
  const said = loadedText(
    released.map((id) => ({ name: rowById.get(String(id))?.name ?? "A player", why: "he is not in this lineup" })),
  );
  state.saveConfirm = released.length ? null : said;
  const seats = JSON.stringify([opt.mode, state.slots.map((s) => s?.id ?? null)]);
  state.releasedNote = released.length ? { text: said, sig: seats } : null;
  state.addError = null;
  opt.cashUndo = null; // Cash 3b fix round 2, 2026-10-17: Undo never replaces a loaded lineup
  commit();
  if (store.get().activeTab === "lineups") store.set({ activeTab: "lineup" }); // the working lineup is hidden on the Lineups tab: Load shows the Optimizer first, as Showdown does
  scrollToSlots();
}

/** A12: brings the working lineup's band into view, whole under the sticky layers (a Load from a card far below it; show-band.js). */
function scrollToSlots() {
  showBand(lastContainer, "lineup-panel");
}

/** C11: whether the working lineup holds men that no saved lineup of this slate has as its set: loading over it would lose them, so Load asks first. */
export function workingLineupUnsaved(slots, saved, rowById) {
  const ids = slots.filter(Boolean).map((s) => s.id);
  if (!ids.length) return false;
  return !savedSetKeys(saved, rowById).has(lineupSetKey(ids, rowById));
}

/** Load: straight away, or after `Replace your working lineup?` when the working lineup is not saved (C11). */
export function requestLoad(id) {
  const rowById = boardRowMap(store.get().board);
  if (workingLineupUnsaved(state.slots, savedOfActiveSlate(null), rowById)) {
    state.confirm = `load:${id}`;
    commit();
    return;
  }
  doLoadLineup(id);
}

/** B13, B6: what Clear lineup would lose (a man or a lock; never the excludes or, in Cash, the Wants): the question is asked only when there is something to lose. */
export function clearAllHasContent() {
  return clearLineupHasContent({ slots: state.slots, locks: state.locks });
}

export function doClearAll() {
  state.confirm = null;
  Object.assign(state, clearedLineup(LINEUP_SLOTS.length)); // B6: the slots and the locks go; the excludes and, in Cash, the Wants stay (lineup-clear.js)
  opt.cashUndo = null; // the Undo goes: it restores a build that is no longer on the slots, so it would be a button that does nothing (removeSlot's rule)
  state.addError = null;
  clearLoaded();
  commit();
}
