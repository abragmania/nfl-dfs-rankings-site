// Adam 11-27 (NBA parity batch 4): after text was typed in the player list's search box, the next click anywhere outside the box empties it and shows the full list; the click still does its own
// work first (the listener sits on the document, so it runs after the clicked element's own handlers). Typing alone never clears; with nothing typed a click changes nothing and redraws nothing.
// One listener per screen (classic Optimizer, Showdown Optimizer), installed once. The box is looked up at click time: the Showdown bar is rebuilt on tab switches and board answers, so a held
// element would go stale. Each screen's `clear` empties the box, drops the box's pending typed patch (filter-debounce.js cancel) and writes the empty search to its own store. Pure apart from the listener.

/** Whether a click on `target` clears the search: never on the box itself or inside it, never with no box on screen, otherwise only when text is there. */
export function shouldClearSearch(target, input, hasText) {
  if (!input) return false;
  if (target === input || (typeof input.contains === "function" && input.contains(target))) return false;
  return Boolean(hasText);
}

/**
 * Installs the one document click listener. `input()` answers the search box on screen now (null when that screen is not shown), `hasText()` whether a search is typed or applied,
 * `clear()` empties it. Returns the listener (for tests).
 */
export function installSearchClear({ doc, input, hasText, clear }) {
  const onClick = (e) => {
    const box = input();
    if (shouldClearSearch(e?.target, box, box ? hasText() : false)) clear();
  };
  doc.addEventListener("click", onClick);
  return onClick;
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
