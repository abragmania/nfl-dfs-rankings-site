// Filter bar: position chips, team multi-select chips (one per team on the slate, in team colours),
// salary range, search, the Starred only toggle, reset-all-overrides. Rendered once per board load; after
// that only class names are toggled (never innerHTML) so the salary/search inputs never lose focus
// or cursor position while Adam is typing. The "Starred only" chip carries the starred count of the slate on screen (Adam, 2026-10-21; D53).
import { escapeHtml, logoFor } from "./format.js?v=c59bfd6141";
import { TEAM_BY_ABBR } from "./teams-data.js?v=c59bfd6141";
import { POSITION_CHIPS, store } from "./state.js?v=c59bfd6141";
import { askInline, anchorHtml } from "./confirm-inline.js?v=c59bfd6141";
import { rowMessageHtml } from "./row-message.js?v=c59bfd6141";
import { bumpStepsOf } from "./bump-control.js?v=c59bfd6141";
import { fullScreenButtonHtml } from "./full-screen-list.js?v=c59bfd6141"; // NBA parity batch 13
import { DEFAULT_POOL_VIEW, POOL_VIEWS, poolSwitchHtml, paintPoolSwitch } from "./pool-view.js?v=c59bfd6141"; // NBA parity batch 5, Adam 1:11 PM 11-29: the In / Out / All switch where the Excluded chip sat

// `updateFilterSummary` is called on every filter change (app.js) to patch just the "N of M players"
// count and the removable active-game chip, without touching the rest of the bar — the position chips,
// search box and salary inputs are only fully re-rendered on a board load or an explicit "Clear
// filters", so a keystroke in the search box never loses focus.
/** The starred filter chip's markup (optimizer standard D5; NBA parity batch 5, the lead's ruling 11-29: drawn NBA's way, as the Locked chip, so the In / Out / All
 *  switch fits the bar's first row): "Starred<b>3</b>", 0 included (D53: every starred man of the slate on screen, no filter or floor). A missing or non-finite count
 *  gives the word alone. Pure; the one place the chip's label is built (classic's renderFilterBar and updateFilterSummary, the Showdown's filterBarHtml). */
export function favoritesChipLabel(count) {
  return Number.isFinite(count) ? `Starred<b>${count}</b>` : "Starred"; // no space before the count: the Locked chip's markup (the b's margin spaces it)
}

/** The Starred chip's hover and dim look (NBA board-views.js chipsHtml): dim at 0 (still clickable), and the hover says what a click does. Pure. */
export function starredChipAttrs(count, on) {
  return { zero: count === 0, title: on ? "Show everyone in this view again" : "Show only starred players" };
}

/** Paints the classic Starred chip: its label, its dim look at 0 and its hover for the state it is in. */
function paintStarredChip(chip, count) {
  if (!chip) return;
  const a = starredChipAttrs(count, chip.classList.contains("active"));
  chip.innerHTML = favoritesChipLabel(count);
  chip.classList.toggle("zero", a.zero);
  chip.title = a.title;
}

/** Paints the Starred QBs only chip and its note (optimizer standard C12: the box lives in the filter bar). `view` = {hidden, on, note: {text, warn} | null}
 *  from lineup-view.js starredQbChipView; the Optimizer's panel calls this after each draw, and renderFilterBar once as the bar is built. */
export function paintStarredQbChip(container, view) {
  const chip = container?.querySelector?.("#starred-qb-toggle");
  if (!chip || !view) return;
  chip.hidden = Boolean(view.hidden);
  chip.classList.toggle("active", Boolean(view.on));
  chip.setAttribute("aria-pressed", String(Boolean(view.on)));
  const note = container.querySelector("#starred-qb-note");
  if (!note) return;
  note.textContent = view.hidden || !view.on || !view.note ? "" : view.note.text;
  note.classList.toggle("opt-warn", Boolean(view.note?.warn));
}

/** The Locked chip's number and on look and the In / Out / All switch (NBA parity batch 5, Adam 1:11 PM 11-29; pool-view.js), after each draw of the pool:
 *  `view` the view on show, `counts` its {in, out, all}, `mode` "GPP" or "Cash" for the hovers. A bar with no such chips is left alone. */
export function paintPoolOnlyChips(
  container,
  { locked = 0, every = 0, only = null, view = DEFAULT_POOL_VIEW, counts = { in: 0, out: 0, all: 0 }, mode = "" } = {},
) {
  const everyEl = container?.querySelector?.("#every-count"); // Every lineup's count (crawl F19), Showdown's words
  if (everyEl) {
    everyEl.textContent = everyCountText(every);
    everyEl.classList?.toggle("zero", !every); // an iPad drops the count at none (look.css)
  }
  const chip = container?.querySelector?.("#locked-only-toggle");
  if (chip) {
    chip.classList.toggle("on", only === "locked");
    chip.querySelector("b").textContent = String(locked);
  }
  paintPoolSwitch(container?.querySelector?.("#pool-view-slot"), view, counts, mode);
  paintFold(container);
}

/** The Every lineup count's words, as Showdown's filter bar says them: "2 in every lineup". */
const everyCountText = (n = 0) => `${n} in every lineup`;

/** The count line's words: "165 players" (the tester's D31). */
function filterCountText(shown) {
  return `${shown} player${shown === 1 ? "" : "s"}`;
}

/** The count line from the rows the pool drew (NBA parity batch 5: it follows the view on show), after each draw of the pool. */
export function paintPoolCount(container, shown, total, view) {
  const countEl = container?.querySelector?.("#filter-count");
  if (countEl) countEl.textContent = filterCountText(shown, total, view);
}

export function updateFilterSummary(
  container,
  { filteredCount, totalCount, activeGameLabel, onClearGame, starredCount },
) {
  // The starred count of the slate on screen, unfiltered and unfloored (D53). The label, dim look and hover only: the chip and its active class stay as they are.
  paintStarredChip(container.querySelector("#starred-toggle"), starredCount);
  const countEl = container.querySelector("#filter-count");
  if (countEl) countEl.textContent = filterCountText(filteredCount, totalCount);
  const slot = container.querySelector("#active-game-chip-slot");
  if (!slot) return;
  if (!activeGameLabel) {
    slot.innerHTML = "";
    return;
  }
  slot.innerHTML = `<button type="button" class="chip active-game-chip" id="active-game-chip">${escapeHtml(activeGameLabel)} &times;</button>`;
  slot.querySelector("#active-game-chip").addEventListener("click", () => onClearGame?.());
}

/** An upright phone's one Filters row, which opens and closes the bar (look.css; a wider screen never draws it). */
export const FOLD_BUTTON_HTML = `<button type="button" class="chip ffold" data-ffold aria-expanded="false"><b>Filters</b><span class="ffold-on"></span></button>`;

/** The Filters row's words and state: what is narrowing the list right now, read off the bar's own lit chips and filled boxes. */
export function paintFold(bar) {
  const words = bar?.querySelector?.("[data-ffold] .ffold-on");
  if (!words) return;
  const lit = [
    ".team-chip.active", // not the position: its own buttons always show under this row
    ".active-game-chip",
    ".locked.on",
    ".pv.on",
    ".starred.active",
    "[data-action='show-all'].active",
    "#show-all-toggle.active",
  ];
  const typed = [
    ["#search-input, #sd-search", "Search"],
    ["#salary-min, #sd-min-salary", "Min $"],
    ["#salary-max, #sd-max-salary", "Max $"],
    ["#sd-min-proj", "Min Proj"],
  ];
  const chips = [...bar.querySelectorAll(lit.join(","))]
    .map((el) => el.textContent.trim().replace(/(\D)(\d+)$/, "$1 $2"))
    .filter((word) => word !== "All" && word !== "Both");
  const boxes = typed.map(([sel, word]) => {
    const value = bar.querySelector(sel)?.value;
    return value ? `${word} ${value}` : null;
  });
  words.textContent = [...chips, ...boxes].filter(Boolean).join(" · ");
  words.parentElement.setAttribute("aria-expanded", String(bar.classList.contains("ffopen")));
}

export function wireFold(bar) {
  bar.querySelector("[data-ffold]")?.addEventListener("click", () => {
    bar.classList.toggle("ffopen");
    paintFold(bar);
  });
  paintFold(bar);
}

/** The position chips (All, QB, ... FLEX) of the filter bar, which since Optimizer-first step 4 filters the Optimizer pool and the
 *  ranked list alike (the pool's own chip row is gone). */
export function posChipsHtml(currentPos) {
  return POSITION_CHIPS.map(
    (pos) =>
      `<button type="button" class="chip pos-chip${pos === currentPos ? " active" : ""}" data-pos="${pos}">${pos}</button>`,
  ).join("");
}

export function showAllToggleHtml(active, extraAttrs = "") {
  return `<button type="button"${extraAttrs ? ` ${extraAttrs}` : ""} class="chip toggle-chip${active ? " active" : ""}">Show all players</button>`;
}

/** Wires every `Show all players` button under `container`. `flag` {get(), set(on)}: a screen with its own switch (the Showdown's, C24); left out, it is classic's (the store's). */
export function wireShowAllButtons(container, flag = null) {
  container.querySelectorAll("[data-action='show-all']").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (flag) {
        flag.set(!flag.get());
        return;
      }
      const on = !store.get().filters.showAllPlayers;
      if (typeof document !== "undefined") document.querySelector("#show-all-toggle")?.classList.toggle("active", on);
      store.setFilters({ showAllPlayers: on });
    });
  });
}

export function renderFilterBar(container, teamAbbrs, filters, callbacks, hasOverrides = true) {
  const chipsHtml = posChipsHtml(filters.pos);

  const teamChipsHtml = teamAbbrs
    .map((abbr) => {
      const t = TEAM_BY_ABBR[abbr];
      const logo = logoFor(t);
      const active = filters.teams.has(abbr) ? " active" : "";
      return `<button type="button" class="chip tchip team-chip${active}" data-team="${abbr}" title="Only ${escapeHtml(t?.name ?? abbr)}">${logo ? `<img class="logo xs" src="${escapeHtml(logo)}" alt="" />` : ""}${escapeHtml(abbr)}</button>`;
    })
    .join("");

  // The approved look's row order (PROJECT.md Part 4 item 5): positions, Locked / In Out All / Starred, search, Columns (#columns-slot, filled at each draw by lineup.js); then the count, salary, Clear filters, Starred QBs only, Show all, Reset all; then the team chips.
  // The first row is the one that stays pinned over the list, so it holds only what fits on one line (the count rides the second).
  container.innerHTML = `
    ${FOLD_BUTTON_HTML}
    <div class="tools">
      <div class="tabs" id="pos-chips">${chipsHtml}</div>
      <div class="chips">
        <button type="button" id="locked-only-toggle" class="chip locked" title="Show only the locked men">Locked<b id="locked-count">0</b></button>
        <span id="pool-view-slot" class="pview-slot">${poolSwitchHtml(callbacks.poolView?.() ?? DEFAULT_POOL_VIEW, { in: 0, out: 0, all: 0 })}</span>
        <button type="button" id="starred-toggle" class="chip starred toggle-chip${filters.starredOnly ? " active" : ""}" title="${starredChipAttrs(null, filters.starredOnly).title}">${favoritesChipLabel()}</button>
      </div>
      <input id="search-input" class="search" type="search" placeholder="Search" value="${escapeHtml(filters.search ?? "")}" />
      <span id="columns-slot" class="colslot"></span>
    </div>
    <div class="fil">
      <span id="filter-count" class="cnt filter-count"></span>
      <label>Min salary<input id="salary-min" class="search salb" type="number" step="100" placeholder="min $" value="${filters.salaryMin ?? ""}" /></label>
      <label>Max salary<input id="salary-max" class="search salb" type="number" step="100" placeholder="max $" value="${filters.salaryMax ?? ""}" /></label>
      <button type="button" id="clear-filters-btn" class="chip">Clear filters</button>
      <span id="every-count" class="sd-every-count">${everyCountText(0)}</span>
      <button type="button" id="starred-qb-toggle" class="chip starred toggle-chip" aria-pressed="false">Starred QBs only</button>
      <span id="starred-qb-note" class="filter-qb-note"></span>
      ${showAllToggleHtml(filters.showAllPlayers, `id="show-all-toggle"`)}
      ${anchorHtml(`<button type="button" id="reset-overrides-btn" class="chip ovr reset-btn"${hasOverrides ? "" : " disabled"}>Reset all overrides</button>`)}
      <span class="fsslot">${fullScreenButtonHtml()}</span><!-- NBA parity batch 13: the Full screen button, at the right of the second row -->
      <span id="active-game-chip-slot"></span>
      <div class="tchips" id="team-chips">${teamChipsHtml}</div>
    </div>
  `;

  const posChips = container.querySelectorAll(".pos-chip");
  posChips.forEach((el) => {
    el.addEventListener("click", () => {
      posChips.forEach((c) => c.classList.remove("active"));
      el.classList.add("active");
      callbacks.onPosChange(el.dataset.pos);
    });
  });

  container.querySelectorAll(".team-chip").forEach((el) => {
    el.addEventListener("click", () => {
      el.classList.toggle("active");
      callbacks.onTeamToggle(el.dataset.team);
    });
  });

  container.querySelector("#search-input").addEventListener("input", (e) => {
    callbacks.onSearchChange(e.target.value);
  });

  const minInput = container.querySelector("#salary-min");
  const maxInput = container.querySelector("#salary-max");
  const emitSalary = () => {
    const min = minInput.value === "" ? null : Number(minInput.value);
    const max = maxInput.value === "" ? null : Number(maxInput.value);
    callbacks.onSalaryChange({ min, max });
  };
  minInput.addEventListener("input", emitSalary);
  maxInput.addEventListener("input", emitSalary);

  const starredToggle = container.querySelector("#starred-toggle");
  starredToggle.addEventListener("click", () => {
    starredToggle.classList.toggle("active");
    starredToggle.title = starredChipAttrs(null, starredToggle.classList.contains("active")).title; // the hover says what the next click does (NBA's)
    callbacks.onStarredToggle(starredToggle.classList.contains("active"));
  });

  // Locked narrows the view on show to the locked men; the In / Out / All switch picks the view (lineup-pool.js). Their numbers and look follow each draw of the pool (paintPoolOnlyChips).
  container
    .querySelector("#locked-only-toggle")
    .addEventListener("click", () => callbacks.onPoolOnlyToggle?.("locked"));
  container.querySelector("#pool-view-slot").addEventListener("click", (e) => {
    const v = e.target?.closest?.("[data-pview]")?.dataset.pview;
    if (POOL_VIEWS.includes(v)) callbacks.onPoolView?.(v);
  });

  // Starred QBs only is an Optimizer rule (lineup.js owns it): a click flips it there, and the panel's redraw repaints this chip.
  container.querySelector("#starred-qb-toggle").addEventListener("click", () => callbacks.onStarredQbToggle?.());
  paintStarredQbChip(container, callbacks.starredQbView?.());

  const showAllToggle = container.querySelector("#show-all-toggle");
  showAllToggle.addEventListener("click", () => {
    showAllToggle.classList.toggle("active");
    callbacks.onShowAllToggle(showAllToggle.classList.contains("active"));
  });

  container.querySelector("#clear-filters-btn").addEventListener("click", () => {
    callbacks.onClearFilters();
  });

  wireFold(container);

  // A6 (round 3): the one question, asked beside the button, the same on the app and on the site. D72: the reset clears typed numbers and bumps only;
  // stars stay. On the public site it puts back the published numbers (D71; site-src/site-overrides.js).
  const resetBtn = container.querySelector("#reset-overrides-btn");
  resetBtn.addEventListener("click", () => {
    if (resetBtn.disabled) return;
    askInline(resetBtn, callbacks.resetQuestion?.() ?? RESET_ALL_QUESTION, () => callbacks.onResetOverrides()); // floats right-aligned under the button, so the bar does not grow; on the Optimizer's tabs the question names the tab it clears (Part F)
  });
}

// "Reset all overrides" (D28) clears only typed projection and ownership numbers, never stars or notes (D72), so
// it has nothing to do while no row carries a typed number; it starts muted and inert rather than reading as a
// live destructive action (👁 visual-qa third pass). On the public site the board says whether the visitor typed
// any number (site-src/site-overrides.js), since there Reset all puts back the published numbers (D71, D72).
// Optimizer standard A6 (round 3): a ± bump is a number change too, so a board with only bumps enables it (the reset clears them with the typed numbers).
export function hasAnyOverride(rows, siteTypedNumbers) {
  if (typeof siteTypedNumbers === "boolean") return siteTypedNumbers;
  return (rows ?? []).some(
    (r) => r.override && (r.override.proj != null || r.override.own != null || bumpStepsOf(r) !== 0),
  );
}

export const RESET_ALL_QUESTION = "Clear every typed projection, typed ownership and bump? Stars stay.";

/** A write that failed beside the button it came from (the project's rule: a failed write is shown beside what was clicked), in red; the next one replaces it. */
export function showButtonError(btn, text) {
  btn?.parentNode?.querySelectorAll(".button-error").forEach((el) => el.remove());
  btn?.insertAdjacentHTML(
    "afterend",
    rowMessageHtml(text, "error").replace('class="row-msg', 'class="button-error row-msg'),
  );
}
