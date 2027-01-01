// After text was typed in the player list's search box, the next click outside the box (Adam 11-27, NBA parity batch 4) and outside the man he is working on empties it and shows the full list. A click
// in the list's rows (Adam in NBA, 12-01) or in the player card a name opens (Adam in NBA, 12-17) keeps it, whatever it does there: a typed number, a lock, a NO, a star, a pick. The same rule as NBA's
// server/board/filters.js. The click still does its own work first. Typing alone never clears; with nothing typed a click changes nothing and redraws nothing.
// Installed once per screen (classic Optimizer, Showdown Optimizer). The box is looked up at click time: the Showdown bar is rebuilt on tab switches and board answers, so a held
// element would go stale. Each screen's `clear` empties the box, drops the box's pending typed patch (filter-debounce.js cancel) and writes the empty search to its own store. Pure apart from the listeners.

/** Where a click keeps the search: the classic list's rows, the Showdown list's rows, the player card (the dimmed page round the card is outside it). */
const KEEPS_SEARCH = "#tbody, #sd-tbody, .pc-dialog";

/** Whether a click on `target` is an outside click, which clears a search: never on the box itself or inside it, never where KEEPS_SEARCH says, never with no box on screen. */
export function shouldClearSearch(target, input) {
  if (!input) return false;
  if (target === input || (typeof input.contains === "function" && input.contains(target))) return false;
  return !target?.closest?.(KEEPS_SEARCH);
}

/**
 * Installs the document's click listeners. `input()` answers the search box on screen now (null when that screen is not shown), `hasText()` whether a search is typed or applied, `clear()` empties it.
 * Where the click landed is read in the capture phase, before any handler runs: a handler that redraws the rows or the card detaches the clicked element, which then no longer finds them around it.
 * The clearing waits for the bubbling listener, after the click's own handlers.
 */
export function installSearchClear({ doc, input, hasText, clear }) {
  const outside = new WeakSet(); // the click events that landed outside
  doc.addEventListener(
    "click",
    (e) => {
      if (shouldClearSearch(e.target, input())) outside.add(e);
    },
    true,
  );
  doc.addEventListener("click", (e) => {
    if (outside.has(e) && input() && hasText()) clear();
  });
}

/**
 * A screen's `hasText` and `clear` for installSearchClear, the same on both screens: `input()` the box on screen, `typed` the screen's typed-box pause (filter-debounce.js), `applied()` the search its
 * store holds now, `writeEmpty()` writes the empty search to that store and redraws the list. The clear drops the box's pending patch first, so the pause never puts the old text back, and writes
 * to the store only when a search was applied or pending (an empty store with nothing pending redraws nothing).
 */
export function searchClearParts({ input, typed, applied, writeEmpty, key = "search" }) {
  return {
    input,
    hasText: () => String(input()?.value ?? "") !== "" || String(applied() ?? "") !== "",
    clear: () => {
      const pending = typed.cancel(key);
      const box = input();
      if (box) box.value = "";
      if (pending || String(applied() ?? "") !== "") writeEmpty();
    },
  };
}

/** The view filters a finished build takes off (Adam 11-27, NBA parity batch 4): `clear()` is the screen's own Clear filters. Fired once the build's request has ended, the screen's own call site decides. */
export function afterBuildClear(clear) {
  return () => {
    try {
      clear();
    } catch (e) {
      console.error("The filters could not be cleared after the build", e); // the lineups are already in place; the filters only stay as they were
    }
  };
}
