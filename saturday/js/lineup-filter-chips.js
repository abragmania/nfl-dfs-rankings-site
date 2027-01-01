// The classic Optimizer's part of the sticky filter bar: the bar parked and re-seated across a redraw (so typing keeps
// its caret), the Locked chip, the In / Out / All switch (NBA parity batch 5), the Starred QBs only chip (standard C12)
// and the pool count, each repainted on every draw. They read and write lineup.js's one `state` and `opt`; lineup.js
// re-exports every name it exported before. Moved out of lineup.js unchanged when it passed the 600-line cap (RULES.md R87).
import { store, activeSlateRows } from "./state.js?v=64e0d0f4d6";
import {
  setPoolOnly,
  poolOnlyView,
  poolViewNow,
  setPoolView,
  classicPoolCounts,
  poolShownCount,
  installPoolMoveToast,
} from "./lineup-pool.js?v=64e0d0f4d6"; // NBA parity batch 5: the In / Out / All view
import { ruleOn } from "./lineup-settings.js?v=64e0d0f4d6";
import { paintStarredQbChip, paintPoolOnlyChips, paintPoolCount } from "./filterbar.js?v=64e0d0f4d6";
import { starredQbChipView } from "./lineup-view.js?v=64e0d0f4d6";
import { state, opt, commit } from "./lineup.js?v=64e0d0f4d6";

// The sticky filter bar (#pool-top, app.js and renderFilterBar's element) is moved into the pool column after each redraw, so it is one live element and typing keeps its caret. Before a redraw it is taken out of the mount.
export function parkPoolTop(container) {
  if (typeof document === "undefined" || typeof document.getElementById !== "function") return null;
  const top = document.getElementById("pool-top");
  if (!top) return null;
  const active = document.activeElement;
  const parked = {
    top,
    focus: top.contains(active)
      ? {
          el: active,
          start: "selectionStart" in active ? active.selectionStart : null,
          end: "selectionEnd" in active ? active.selectionEnd : null,
        }
      : null,
  };
  if (container.contains?.(top)) container.parentElement?.append?.(top);
  return parked;
}

export function seatPoolTop(container, parked) {
  if (!parked) return;
  // On the Lineups tab the work area is hidden, so the bar goes to the screen's own slot: look.css hides its filters there and the build notice stays in view (A15).
  const slot = container.querySelector?.(
    store.get().activeTab === "lineups" ? "[data-notice-slot]" : "[data-fbar-slot]",
  );
  if (slot) slot.replaceWith(parked.top);
  const f = parked.focus;
  if (f) {
    f.el.focus?.({ preventScroll: true });
    try {
      if (f.start !== null) f.el.setSelectionRange?.(f.start, f.end);
    } catch {
      /* a number box has no caret to put back */
    }
  }
}

/** The Locked chip: a click narrows the view on show to the locked men (or back), and Clear filters takes it off; the In / Out / All view stays (NBA's Clear filters, batch 5). */
export function togglePoolOnly(kind) {
  setPoolOnly(poolOnlyView() === kind ? null : kind);
  commit();
}
export function clearPoolOnly() {
  setPoolOnly(null);
}
/** A click on the In / Out / All switch (NBA parity batch 5, Adam 1:11 PM 11-29): the rows and the switch are drawn again; the view is never stored. The press takes the
 *  Locked chip off, the lit view's too, so the count on the pressed button never sits over a list the chip has emptied. */
export function choosePoolView(view) {
  if (view === poolViewNow() && poolOnlyView() === null) return;
  clearPoolOnly();
  setPoolView(view);
  commit();
}
export { poolViewNow }; // the filter bar draws the switch lit on the view on show (app.js filterCallbacks)

/** The Starred QBs only chip lives in the filter bar (standard C12); its look follows the rule, the mode and the board, so each draw repaints it. The Locked chip,
 *  the In / Out / All switch and the count line follow the same draw (NBA parity batch 5). */
export function syncStarredQbChip() {
  const bar = typeof document !== "undefined" ? document.querySelector?.("#filterbar") : null;
  if (!bar) return;
  paintStarredQbChip(bar, starredQbChipView(store.get().board));
  paintPoolOnlyChips(bar, {
    locked: state.locks.size,
    only: poolOnlyView(),
    view: poolViewNow(),
    counts: classicPoolCounts(activeSlateRows(store.get().board)),
    mode: opt.mode === "cash" ? "Cash" : "GPP",
  });
  const drawn = poolShownCount();
  if (drawn) paintPoolCount(bar, drawn.shown, drawn.total, poolViewNow());
  installPoolMoveToast();
}

/** The chip's view for the board on screen (renderFilterBar paints it as the bar is built). */
export const starredQbViewNow = () => starredQbChipView(store.get().board);

/** A click on the filter bar's Starred QBs only chip: flips the rule and redraws the panel (which repaints the chip). */
export function toggleStarredQbOnly() {
  opt.rules.starredQbOnly = !ruleOn(opt.rules, "starredQbOnly");
  commit();
}
