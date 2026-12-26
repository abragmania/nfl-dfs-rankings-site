// The classic Optimizer panel's wiring after each redraw: the confirms' Esc and click-outside close (one registration
// for the page) and their keyboard focus, then every button, row, header and box of the panel (wire), handing the
// Optimizer band to lineup-optimizer.js and the Lineups screen to look-lineups.js. It reads and writes lineup.js's one
// `state` and `opt`; renderLineupPanel calls wire and focusOpenConfirm. Moved out of lineup.js unchanged when it passed
// the 600-line cap (RULES.md R87).
import { store, defaultDirFor } from "./state.js?v=a2bcdd89f9";
import { wireRenameEnter } from "./rename-focus.js?v=a2bcdd89f9"; // the rename box: focused and selected on open, Enter saves
import { poolAvailableKeys } from "./lineup-pool.js?v=a2bcdd89f9";
import { wireNoPicks, noListKey } from "./no-picks.js?v=a2bcdd89f9"; // Monday 11-23 item 4: NBA's NO
import { poolStarClick, poolColumnSetup, CLASSIC_POOL_PICK_SKIP, shownSavedLineups } from "./lineup-view.js?v=a2bcdd89f9";
import { wireColumns, columnsButtonHtml } from "./columns.js?v=a2bcdd89f9";
import { installFullScreen } from "./full-screen-list.js?v=a2bcdd89f9"; // NBA parity batch 13
import { wireLineupsScreen } from "./look-lineups.js?v=a2bcdd89f9";
import { wireDkDownload } from "./dk-lineup-ui.js?v=a2bcdd89f9"; // A12: Download DK CSV for the saved lineups ticked
import { onConfirmDismiss } from "./confirm-inline.js?v=a2bcdd89f9"; // B13: Esc and a click outside close an open confirm
import { wirePick, wirePickRows, SLOT_PICK_SKIP } from "./pick-rows.js?v=a2bcdd89f9"; // click-to-pick, the one wiring the Showdown Optimizer shares (D81)
import { slateKeyOf, wireOptimizer } from "./lineup-optimizer.js?v=a2bcdd89f9";
import { unlockPool, lockPool, removeSlot, pickPoolRow, toggleExclude } from "./lineup-slots.js?v=a2bcdd89f9";
import {
  doSaveLineup,
  doRenameLineup,
  doDeleteLineup,
  doLoadLineup,
  requestLoad,
  clearAllHasContent,
  doClearAll,
} from "./lineup-saved.js?v=a2bcdd89f9";
import { state, opt, commit, boardRowMap, toggleInclude } from "./lineup.js?v=a2bcdd89f9";
import { wireFill, loadFill } from "./lineup-fill.js?v=a2bcdd89f9"; // Classic Fill the rest (crawl F19)

// --------------------------------------------------------------------------------------------------------
// Wiring
// --------------------------------------------------------------------------------------------------------

/** Esc and a click outside close every open confirm alike (Clear lineup, Load over unsaved work, a saved card's Delete): one registration for the page; the
 *  panel's markup is redrawn on every change, the state is what survives (confirm-inline.js onConfirmDismiss). */
let dismissWired = false;
function wireConfirmDismiss() {
  if (dismissWired || typeof document === "undefined" || typeof document.addEventListener !== "function") return; // a test's stand-in page has none
  dismissWired = true;
  onConfirmDismiss(() => {
    if (!state.confirm && !state.deleteConfirmId) return;
    state.confirm = null;
    state.deleteConfirmId = null;
    commit();
  });
}

let focusedConfirm = null; // the confirm that last took the keyboard, so a redraw while it stays open does not take it again
/** A confirm that has just opened takes the keyboard on its safe button (No); Yes and No are in the tab order after the control. */
export function focusOpenConfirm(container) {
  const key = state.confirm ?? (state.deleteConfirmId ? `delete:${state.deleteConfirmId}` : null);
  if (key && key !== focusedConfirm)
    container.querySelector(state.confirm ? "[data-confirm='no']" : "[data-action='lineup-delete-no']")?.focus?.();
  focusedConfirm = key;
}

export function wire(container) {
  wireConfirmDismiss();
  // An empty pool offers the filter bar's own Clear filters (lineup-pool.js NO_MATCH_TEXT): the one button does the one reset, search and salary boxes included.
  container.querySelectorAll("[data-action='pool-clear-filters']").forEach((btn) => {
    btn.addEventListener("click", () => document.getElementById("clear-filters-btn")?.click());
  });
  // B13 (round 3): Clear lineup asks first when it would lose something; the question sits beside the button (confirm-inline.js).
  container.querySelector("#lineup-clear-all-btn")?.addEventListener("click", () => {
    if (!clearAllHasContent()) return doClearAll();
    state.confirm = "clear";
    commit();
  });
  container.querySelectorAll("[data-confirm]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const which = btn.dataset.confirmFor ?? "";
      const yes = btn.dataset.confirm === "yes";
      if (!yes) {
        state.confirm = null;
        commit();
      } else if (which === "clear") doClearAll();
      else if (which.startsWith("load:")) doLoadLineup(which.slice(5));
      else if (which.startsWith("fill:")) loadFill(which.slice(5));
    });
  });
  wireFill(container, () => store.get().board); // Classic Fill the rest: its button and each finish's Load
  wireDkDownload(container, {
    selected: state.dkSelected,
    shown: () => shownSavedLineups(boardRowMap(store.get().board)),
    kind: "classic",
    board: () => store.get().board,
    slateKey: () => slateKeyOf(store.get().board),
    slateLabel: () => slateKeyOf(store.get().board),
    setStatus: (text) => {
      state.dkStatus = text;
    },
    redraw: () => commit(),
    deleteOne: (id) => doDeleteLineup(id),
  });

  // A click (or Enter / Space) on a filled slot card takes his man out (D81 counterpart of 336c1f5: no Clear buttons); his name keeps opening his card.
  container.querySelectorAll("[data-action='slot-remove']").forEach((el) => {
    wirePick(el, SLOT_PICK_SKIP, () => {
      removeSlot(Number(el.dataset.slot));
      commit();
    });
  });

  container.querySelectorAll("[data-action='row-lock']").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.id;
      if (state.locks.has(id)) unlockPool(id);
      else lockPool(id);
      commit();
    });
  });
  // Every lineup (crawl F19): sets or clears the man for every build of this tab; the hand lineup is left as it is.
  container.querySelectorAll("[data-action='row-include']").forEach((btn) => {
    btn.addEventListener("click", () => {
      toggleInclude(btn.dataset.id);
      commit();
    });
  });
  // Monday 11-23 item 4: NBA's NO button, the chip's ✕ and clear all (no-picks.js), on the open mode's list for this week and slate.
  wireNoPicks(container, {
    mode: () => opt.mode,
    key: () => noListKey(store.get().board, slateKeyOf(store.get().board)),
    commit,
  });
  // The pool's sortable headers write the store's global sort, exactly what the ranked list's headers write (app.js
  // onSortClick); its filters come from the one filter bar above (Optimizer-first step 4: the pool's own chip row and
  // search chip are gone, and with them its Show all players button). The store change re-renders this panel (keeping the pool's scroll position).
  container.querySelectorAll("[data-action='toggle-star']").forEach((btn) => {
    btn.addEventListener("click", () => poolStarClick(btn.dataset.id));
  });
  container.querySelectorAll("#thead th[data-col]").forEach((th) => {
    th.addEventListener("click", () => {
      const col = th.dataset.col;
      const sort = store.get().sort;
      if (sort.col === col) store.setSort({ dir: sort.dir === "asc" ? "desc" : "asc" });
      else store.setSort({ col, dir: defaultDirFor(col) });
    });
  });
  container.querySelectorAll("[data-action='row-exclude']").forEach((btn) => {
    btn.addEventListener("click", () => {
      toggleExclude(btn.dataset.id);
      commit();
    });
  });
  // A click (or Enter / Space) on a pool row puts the man in or takes him out (D81 counterpart of 336c1f5: no Add button); his name, the
  // star, the bump, the boxes, the Cash chips, Lock and Exclude keep their own jobs (CLASSIC_POOL_PICK_SKIP).
  wirePickRows(container, CLASSIC_POOL_PICK_SKIP, (id, action) => {
    const rowById = boardRowMap(store.get().board);
    const row = rowById.get(String(id));
    if (!row) return;
    pickPoolRow(row, action, rowById);
    commit();
  });

  // Save lineup: the name box is read here, at click time, rather than tracked in state on every
  // keystroke — that would re-render the whole panel on every character and steal the input's focus.
  for (const [btnId, asNew] of [
    ["#lineup-save-btn", false],
    ["#lineup-save-new-btn", true],
  ]) {
    container.querySelector(btnId)?.addEventListener("click", () => {
      const nameInput = container.querySelector("#lineup-save-name");
      doSaveLineup(nameInput ? nameInput.value : "", { asNew });
    });
  }

  container.querySelectorAll("[data-action='lineup-rename-start']").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.renamingId = btn.dataset.id;
      state.deleteConfirmId = null;
      commit();
    });
  });
  container.querySelectorAll("[data-action='lineup-rename-cancel']").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.renamingId = null;
      commit();
    });
  });
  container.querySelectorAll("[data-action='lineup-rename-save']").forEach((btn) => {
    btn.addEventListener("click", () => {
      // Only one card is ever in rename mode at a time, so a single data-rename-input is on the page.
      const input = container.querySelector("[data-rename-input]");
      doRenameLineup(btn.dataset.id, input ? input.value : "");
    });
  });

  wireRenameEnter(container, "[data-action='lineup-rename-save']", (id, text) => doRenameLineup(id, text)); // Enter saves the new name, as Save does (and as Showdown's box does)

  // The saved card's label box (upgrade C item L3, in place of the letter select) is wired with the Lineups screen (look-lineups.js wireSavedLabels).

  container.querySelectorAll("[data-action='lineup-delete-start']").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.deleteConfirmId = btn.dataset.id;
      state.renamingId = null;
      delete state.deleteErrors[btn.dataset.id]; // a new try clears the last delete's failure sentence (A12)
      commit();
    });
  });
  container.querySelectorAll("[data-action='lineup-delete-no']").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.deleteConfirmId = null;
      commit();
    });
  });
  container.querySelectorAll("[data-action='lineup-delete-yes']").forEach((btn) => {
    btn.addEventListener("click", () => doDeleteLineup(btn.dataset.id));
  });

  container.querySelectorAll("[data-action='lineup-load']").forEach((btn) => {
    btn.addEventListener("click", () => requestLoad(btn.dataset.id));
  });

  const setup = poolColumnSetup();
  const columnsSlot = typeof document !== "undefined" ? document.getElementById?.("columns-slot") : null; // the Columns button sits at the end of the filter bar's first row (the approved look)
  if (columnsSlot) {
    installFullScreen(); // NBA parity batch 13: the full-screen list's one install (idempotent)
    columnsSlot.innerHTML = columnsButtonHtml();
    wireColumns(columnsSlot, { ...setup, available: () => poolAvailableKeys(setup.defs), onChange: () => commit() }); // A17: the TwoGun columns are offered on a TwoGun board only
  }

  wireOptimizer(container);
  wireLineupsScreen(container);
}
