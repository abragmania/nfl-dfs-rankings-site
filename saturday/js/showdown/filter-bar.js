// The Showdown Optimizer's filter bar (Adam 2026-10-26 3:22 PM, the retired Rankings tab's bar on the Optimizer tab; 3:26 PM: Min salary first, then Max, as classic's salary range):
// team chips, position chips, `Search players` (B1), the salary range and `Min Proj` (Adam kept it 2026-10-14; since round 4, C24, both compare the figures of the list on
// screen: the Captain list's price and Captain projection), `Starred only` (B2), the Showdown's own `Show all players` (C24), the count and Clear filters. It writes the pool's filters
// (pool.js poolState); view.js draws it above #sd-lineup-mount (sticky at the window's top, static on a phone) so a redraw of the Optimizer never replaces a box Adam is typing in.
// Markup and wiring only: the caller (view.js) passes the typed boxes' pause (classic's 150 ms one), the bar's own redraw and the pool's.
import { escapeHtml } from "../format.js?v=3e4227169d";
import {
  showAllToggleHtml,
  wireShowAllButtons,
  favoritesChipLabel,
  starredChipAttrs,
  RESET_ALL_QUESTION,
  showButtonError,
  FOLD_BUTTON_HTML,
  wireFold,
  paintFold,
} from "../filterbar.js?v=3e4227169d";
import { askInline, anchorHtml } from "../confirm-inline.js?v=3e4227169d";
import { columnsButtonHtml, wireColumns } from "../columns.js?v=3e4227169d";
import { installFullScreen, fullScreenButtonHtml } from "../full-screen-list.js?v=3e4227169d"; // NBA parity batch 13
import {
  poolState,
  resetPoolFilters,
  poolTabsHtml,
  wirePoolTabs,
  poolColumnSetup,
  setPoolOnly,
  poolOnlyView,
  setPoolView,
} from "./pool.js?v=3e4227169d";
import { POOL_VIEWS, poolSwitchHtml, paintPoolSwitch } from "../pool-view.js?v=3e4227169d"; // NBA parity batch 5, Adam 1:11 PM 11-29: the In / Out / All switch where the Excluded chip sat
import { sdShowAllFlag } from "./show-all.js?v=3e4227169d";
import { gameTileHtml } from "./game-tile.js?v=3e4227169d"; // the game's one line, in the bar's empty right half

// Position chips, same six positions the showdown board actually carries (server/showdown/board.js rows:
// QB/RB/WR/TE/K/DST — no FLEX chip here, unlike the classic filter bar, since a showdown pool has no FLEX
// position of its own to combine RB/WR/TE into). Colours match the sd-pos-<pos> pill classes (style.css).
export const SD_POSITION_CHIPS = ["All", "QB", "RB", "WR", "TE", "K", "DST"];

const everyText = (n = 0) => `${n} in every lineup`;

/** The bar's markup for the filters `f` (poolState.filters), the game's two teams and the Show all players state. `reset` (A6, round 3): {enabled} draws the
 *  one Reset all overrides button, off when no man has a typed number or a bump; null draws none (the public site cannot write overrides, D71, and sample mode
 *  refuses every write). `starred`: how many men on the board are starred (the chip's number, as classic's, D53). Pure. The two wrappers do nothing on a wide window
 *  (display: contents); under 600px each is one sideways-scrolling line (style.css). */
export function filterBarHtml(f, game, showAll, reset = null, starred = null, marks = null) {
  const g = game ?? {};
  const num = (v) => (v == null ? "" : escapeHtml(String(v)));
  const chip = (attrs, label, on) =>
    `<button type="button" class="chip pos-chip${on ? " active" : ""}" ${attrs}>${label}</button>`;
  const posChipsHtml = SD_POSITION_CHIPS.map((pos) =>
    chip(`data-pos-filter="${pos}" data-pos="${pos}"`, pos, pos === f.pos),
  ).join("");
  const teamChipsHtml = [
    ["both", "Both"],
    ["away", g.away ?? "Away"],
    ["home", g.home ?? "Home"],
  ]
    .map(([key, label]) => chip(`data-team-filter="${key}"`, escapeHtml(label), f.team === key))
    .join("");
  // The Locked chip (classic's) narrows the view on show to the locked men; beside it, where the Excluded chip sat, the In / Out / All switch (pool-view.js; NBA parity batch 5, Adam 1:11 PM 11-29).
  // Drawn where a lock or an exclude can be set (`marks` = poolMarkCounts plus `only`), their numbers kept by paintMarkChips.
  const marksHtml = marks
    ? `<button type="button" id="sd-locked-only-toggle" class="chip locked${marks.only === "locked" ? " on" : ""}" title="Show only the locked men">Locked<b id="sd-locked-count">${marks.locked}</b></button><span id="sd-pool-view-slot" class="pview-slot">${poolSwitchHtml(marks.view, marks.counts, marks.mode)}</span>`
    : "";
  // The classic filter bar's two rows (filterbar.js): the pool's Captain | FLEX switch, positions, teams, Locked / In Out All / Starred, search, the count and Columns; then salary, Min Proj, Clear filters, Show all players and Reset all overrides.
  return `
    ${FOLD_BUTTON_HTML}
    <div class="tools">
      ${poolTabsHtml()}
      <div class="tabs" id="sd-pos-chips">${posChipsHtml}</div>
      <div class="tabs" id="sd-team-chips">${teamChipsHtml}</div>
      <div class="chips">${marksHtml}<button type="button" id="sd-starred-toggle" class="chip starred toggle-chip${f.starredOnly ? " active" : ""}${starredChipAttrs(starred, f.starredOnly).zero ? " zero" : ""}" aria-pressed="${Boolean(f.starredOnly)}" title="${starredChipAttrs(starred, f.starredOnly).title}">${favoritesChipLabel(starred)}</button></div>
      <input id="sd-search" class="search" type="search" placeholder="Search players" aria-label="Search players" value="${num(f.search)}" />
      <span id="sd-filter-count" class="cnt filter-count"></span>
      <span id="sd-columns-slot" class="colslot">${columnsButtonHtml()}</span>
    </div>
    <div class="fil">
      <label>Min salary<input id="sd-min-salary" class="search salb" type="number" step="100" placeholder="min $" aria-label="Min salary" value="${num(f.minSalary)}" /></label>
      <label>Max salary<input id="sd-max-salary" class="search salb" type="number" step="100" placeholder="max $" aria-label="Max salary" value="${num(f.maxSalary)}" /></label>
      <label>Min Proj<input id="sd-min-proj" class="search salb" type="number" step="1" placeholder="min pts" aria-label="Min Proj" value="${num(f.minProj)}" /></label>
      <span id="sd-salary-note" class="sd-filter-note" role="status" hidden>Min is above Max</span>
      <button type="button" id="sd-clear-filters-btn" class="chip">Clear filters</button>
      ${marks ? `<span id="sd-every-count" class="sd-every-count${marks.every ? "" : " zero"}">${everyText(marks.every)}</span>` : ""}
      ${showAllToggleHtml(showAll, `data-action="show-all"`)}
      ${reset ? anchorHtml(`<button type="button" id="sd-reset-overrides-btn" class="chip ovr reset-btn"${reset.enabled ? "" : " disabled"}>Reset all overrides</button>`) : ""}
      ${gameTileHtml(game)}
      <span class="fsslot">${fullScreenButtonHtml()}</span><!-- NBA parity batch 13: the Full screen button, at the right of the second row -->
    </div>`;
}

/** The Locked chip's number and on look and the In / Out / All switch, after each draw of the pool (classic's paintPoolOnlyChips): `marks` = poolMarkCounts ({locked, view, counts, mode}),
 *  `only` "locked" when the Locked chip is on, else null. A bar with no such chips (off the live app) is left alone. */
export function paintMarkChips(
  bar,
  { locked = 0, every = 0, view = "in", counts = { in: 0, out: 0, all: 0 }, mode = "" } = {},
  only = null,
) {
  const everyEl = bar?.querySelector?.("#sd-every-count");
  if (everyEl) {
    everyEl.textContent = everyText(every);
    everyEl.classList?.toggle("zero", !every); // an iPad drops the count at none (look.css)
  }
  const chipEl = bar?.querySelector?.("#sd-locked-only-toggle");
  if (chipEl) {
    chipEl.classList?.toggle("on", only === "locked");
    const b = chipEl.querySelector("b");
    if (b) b.textContent = String(locked);
  }
  paintPoolSwitch(bar?.querySelector?.("#sd-pool-view-slot"), view, counts, mode);
  paintFold(bar);
}

/**
 * Wires the drawn bar. A chip click sets its filter, redraws the bar (its active chip) and the pool; a typed box (search, salary, Min Proj) goes through the pause
 * (`deps.typed`: one waiting change per box, the last value wins), which writes the filters and redraws the pool, never the bar, so the
 * box keeps its caret; Clear filters cancels anything waiting, resets every filter, turns Show all players off (`deps.clearShowAll`) and
 * redraws both. deps = { typed, rebuild(), repaint(), clearShowAll(), onResetOverrides(), resetQuestion()? }.
 */
export function wireFilterBar(bar, deps) {
  wireFold(bar);
  wireShowAllButtons(bar, sdShowAllFlag); // the Showdown's own switch (C24); it redraws the screen through show-all.js's listener (view.js)
  wirePoolTabs(bar, () => deps.repaint()); // the Captain | FLEX switch: the tab's figures and columns are drawn by the pool
  installFullScreen(); // NBA parity batch 13: the full-screen list's one install (idempotent); its button is beside Columns above
  wireColumns(bar, { ...poolColumnSetup(), onChange: () => deps.repaint() }); // A17: the Columns button; a tick or a move repaints the pool's head and body
  // Locked narrows the view on show to the locked men (or back); a deliberate click, so the bar is drawn again with the pool.
  bar.querySelector("#sd-locked-only-toggle")?.addEventListener("click", () => {
    setPoolOnly(poolOnlyView() === "locked" ? null : "locked");
    deps.rebuild();
    deps.repaint();
  });
  // The In / Out / All switch (NBA parity batch 5): the rows are drawn again and the switch is patched in place by the pool's draw (paintMarkChips), so the click keeps its focus.
  bar.querySelector("#sd-pool-view-slot")?.addEventListener("click", (e) => {
    const v = e.target?.closest?.("[data-pview]")?.dataset.pview;
    if (!POOL_VIEWS.includes(v) || v === poolState.view) return;
    setPoolView(v);
    deps.repaint();
  });
  bar.querySelectorAll("[data-team-filter]").forEach((btn) => {
    btn.addEventListener("click", () => {
      poolState.filters.team = btn.dataset.teamFilter;
      deps.rebuild();
      deps.repaint();
    });
  });
  bar.querySelectorAll("[data-pos-filter]").forEach((btn) => {
    btn.addEventListener("click", () => {
      poolState.filters.pos = btn.dataset.posFilter;
      deps.rebuild();
      deps.repaint();
    });
  });
  // Starred only (B2): a deliberate click, so the bar's chip is redrawn with the pool.
  bar.querySelector("#sd-starred-toggle")?.addEventListener("click", () => {
    poolState.filters.starredOnly = !poolState.filters.starredOnly;
    deps.rebuild();
    deps.repaint();
  });
  // Same as classic's "Clear filters": a deliberate click, so a full rebuild of the bar is fine; a value typed just before it never comes back.
  bar.querySelector("#sd-clear-filters-btn")?.addEventListener("click", () => clearShowdownFilters(deps));
  // A6 (round 3): the same question as classic's Reset all overrides, asked beside the button; Yes clears this game's typed numbers and bumps. Part F: on the Optimizer's tabs
  // `deps.resetQuestion()` names the tab it clears (only that tab's numbers go).
  const resetBtn = bar.querySelector("#sd-reset-overrides-btn");
  resetBtn?.addEventListener("click", () => {
    if (resetBtn.disabled) return;
    askInline(resetBtn, deps.resetQuestion?.() ?? RESET_ALL_QUESTION, async () => {
      const taken = await deps.onResetOverrides?.();
      if (!taken) showButtonError(resetBtn, "The reset was not saved. The message above says why.");
    });
  });
  const search = bar.querySelector("#sd-search");
  search?.addEventListener("input", () => deps.typed.schedule("search", { search: String(search.value ?? "") })); // B1: filters live; the pause keeps the caret
  const minSalary = bar.querySelector("#sd-min-salary");
  const maxSalary = bar.querySelector("#sd-max-salary");
  const note = bar.querySelector("#sd-salary-note");
  // 🔵 R3: a Min above the Max says so in the bar and is not applied; the pool keeps the last valid range instead of emptying.
  const salary = () => {
    const range = { minSalary: boxValue(minSalary), maxSalary: boxValue(maxSalary) };
    const crossed = salaryCrossed(range);
    if (note) note.hidden = !crossed;
    if (!crossed) deps.typed.schedule("salary", range);
  };
  minSalary?.addEventListener("input", salary);
  maxSalary?.addEventListener("input", salary);
  const minProj = bar.querySelector("#sd-min-proj");
  minProj?.addEventListener("input", () => deps.typed.schedule("minProj", { minProj: boxValue(minProj) }));
}

/** The bar's Clear filters (and, Adam 11-27 (NBA parity batch 4), a finished Make): anything typed and waiting is dropped, the pool's filters and the Locked chip go back to their
 *  defaults, Show all players goes off, the bar and the pool are drawn again. The Captain | FLEX switch, the In / Out / All view (NBA's), the sort, the marks and the lineups are not filters and stay. deps as wireFilterBar's. */
export function clearShowdownFilters(deps) {
  deps.typed.cancelAll();
  resetPoolFilters();
  deps.clearShowAll();
  deps.rebuild();
  deps.repaint();
}

/** The box of the bar that has the keyboard, so a redraw of the bar (a board answer, a chip click) can give it back: {id, start, end}, or null when none of the bar's boxes has focus
 *  (round 4, item 9). `doc` is the page (a stand-in in tests). */
export function takeBarFocus(bar, doc = typeof document === "undefined" ? null : document) {
  const el = doc?.activeElement;
  if (
    !el ||
    !el.id ||
    typeof bar?.contains !== "function" ||
    !bar.contains(el) ||
    !/^(INPUT|SELECT|TEXTAREA)$/i.test(String(el.tagName ?? ""))
  )
    return null;
  return { id: el.id, start: el.selectionStart ?? null, end: el.selectionEnd ?? null };
}

/** Puts the keyboard back in the redrawn bar's box with the same caret or selection (what the visitor typed is already in the box: the pause had flushed it before the redraw). */
export function restoreBarFocus(bar, carry) {
  if (!carry) return;
  const el = bar?.querySelector?.(`#${carry.id}`);
  if (!el) return;
  el.focus?.({ preventScroll: true });
  // A number box has no selection to restore (setSelectionRange throws on it), a text or search box does.
  if (
    carry.start !== null &&
    typeof el.setSelectionRange === "function" &&
    !/^(number|email)$/i.test(String(el.type ?? ""))
  )
    el.setSelectionRange(carry.start, carry.end ?? carry.start);
}

/** A typed box's number: null when empty or not a finite number (🔵 R3: "1e999" or a stray "-" is no filter, never Infinity or NaN). */
export function boxValue(el) {
  const text = String(el?.value ?? "").trim();
  if (text === "") return null;
  const n = Number(text);
  return Number.isFinite(n) ? n : null;
}

/** Reset all's question on the Optimizer's `tab` ("gpp" or "cash", Part F): it clears that tab's typed numbers and bumps only. Pure. */
export function tabResetQuestion(tab) {
  const [mine, other] = tab === "cash" ? ["Cash", "GPP"] : ["GPP", "Cash"];
  return `Clear every typed projection, typed ownership and bump on the ${mine} tab? The ${other} tab's, and stars, stay.`;
}

/** True when both ends of the salary range are set and the Min is above the Max. */
export function salaryCrossed({ minSalary, maxSalary }) {
  return minSalary != null && maxSalary != null && minSalary > maxSalary;
}
