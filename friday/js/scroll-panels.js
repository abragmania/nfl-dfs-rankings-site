// Sizes every ".scroll-panel" table to the room left below it (moved out of public/app.js unchanged; a leaf module that imports nothing from app.js).
import { phoneMinHeight } from "./expand.js?v=e8f5f9a0d9";
import { remPx } from "./rem-scale.js?v=e8f5f9a0d9"; // G71: the fixed reserves below grow with the page's root size

// Whole-row snapping by geometry rather than by one row's height (👁 visual-qa fourth/fifth pass): finds
// the last tbody row whose bottom edge actually fits within the available height and snaps the panel's
// max-height to that row's bottom, so a row that renders taller/shorter than another (wrapped text,
// badges, etc.) never leaves a partial row peeking out at the bottom. `panelEl.offsetHeight -
// panelEl.clientHeight` is added back on as the panel's own border/scrollbar allowance. Falls back to the
// previous head+available calc() only when the panel has no tbody rows yet (e.g. an empty table).
//
// The one copy: lineup.js re-exports it and showdown/tabs.js uses it. This module imports only expand.js, so no cycle.
export function snapPanelMaxHeight(panelEl, top, reserve) {
  // Layout round 2, 2026-10-17: a panel in a hidden tab reads every rect as 0 and would be sized to 0px: leave it alone.
  if (panelEl.getClientRects().length === 0) return;
  // Layout round 2, 2026-10-17: the room is measured from the panel's place in the document (docTop), not its place
  // in the window, so a page scrolled past the panel's top (a negative `top`) sizes it exactly as an unscrolled page
  // does; nothing is stored, so nothing goes stale (same as lineup.js).
  const docTop = top + window.scrollY;
  // On a phone (max-width 700px) the table gets at least 70% of the window's height, however much of the page
  // sits above it (Adam, 2026-10-10: the list showed about three rows); the page scrolls to reach it. Wider
  // windows size exactly as before. window.innerHeight is the dynamic viewport height (what dvh measures).
  const phoneMin = phoneMinHeight();
  const available = Math.max(window.innerHeight - docTop - reserve, phoneMin);
  const rows = panelEl.querySelectorAll("tbody tr");
  const borderAllowance = panelEl.offsetHeight - panelEl.clientHeight;
  if (rows.length === 0) {
    panelEl.style.maxHeight = phoneMin
      ? `${Math.max(Math.round(window.innerHeight - docTop - reserve), phoneMin)}px`
      : `calc(100vh - ${Math.round(docTop)}px - ${Math.round(reserve)}px)`;
    return;
  }
  let lastFitBottom = null;
  rows.forEach((row) => {
    const bottomOffset = row.getBoundingClientRect().bottom + window.scrollY - docTop; // the row's bottom below the panel's top
    if (bottomOffset <= available) lastFitBottom = bottomOffset;
  });
  if (lastFitBottom == null) {
    // Not even one body row fits: show through the header only rather than clip a partial row.
    const theadEl = panelEl.querySelector("thead");
    lastFitBottom = theadEl ? theadEl.getBoundingClientRect().bottom + window.scrollY - docTop : 0;
  }
  panelEl.style.maxHeight = `${Math.floor(lastFitBottom + borderAllowance)}px`;
}

// Keeps the table's own scroll area sized to whatever room is actually left below it, instead of a
// fixed CSS height that only fit one particular window size (👁 visual-qa: at 1366x768 a fixed height
// left just four rows visible). Every ".scroll-panel" (the rankings table plus the Projections/
// Ownership tabs' tables) gets the same treatment.
export function adjustScrollPanels() {
  document.querySelectorAll(".scroll-panel").forEach((panelEl) => {
    const top = panelEl.getBoundingClientRect().top;
    // A table's legend line can sit right below its .table-wrap; if its height isn't reserved here the table claims that room too,
    // slicing the legend and forcing a second page-level scrollbar (👁 visual-qa). The Optimizer's pools are no longer scroll panels (A15).
    let reserve = remPx(16);
    const legend = panelEl.parentElement?.querySelector(".table-legend");
    if (legend) reserve += legend.getBoundingClientRect().height + remPx(8);
    snapPanelMaxHeight(panelEl, top, reserve + sourcesPageBelow(panelEl));
  });
}

/**
 * The room the Sources page keeps below its per-player table (mock B): what follows the table inside its panel (the paste foot) and the page's
 * bottom row of cards (Data as of, Shown not chosen, Notes, which sit after the panel in the page's grid), so the table's height leaves them on
 * screen. 0 for any other table. The one copy: showdown/tabs.js fitScrollPanel reads it too.
 */
export function sourcesPageBelow(panelEl) {
  const panel = panelEl.closest?.("#projections-panel, #ownership-panel, #sd-projections-panel, #sd-ownership-panel");
  if (!panel) return 0;
  let below = 0;
  for (let el = panelEl; el && el !== panel; el = el.parentElement) {
    for (let s = el.nextElementSibling; s; s = s.nextElementSibling) below += s.getBoundingClientRect().height;
  }
  const row = [...panel.parentElement.querySelectorAll(".sp-asof, .sp-shown, .sp-notes")].filter(
    (c) => c.getClientRects().length > 0 && c.getBoundingClientRect().left < panel.getBoundingClientRect().right, // on a wide desktop they stand beside the table and take none of its room
  );
  if (row.length) below += Math.max(...row.map((c) => c.getBoundingClientRect().height)) + remPx(24); // + the grid's row gap and the page's bottom padding
  return below;
}
