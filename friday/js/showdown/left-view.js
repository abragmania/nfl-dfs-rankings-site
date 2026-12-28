// The Showdown Optimizer's left column (Adam 2:48 PM 12-24): a `Players | Swaps` switch over the player list and the uniqueness swaps, so the
// trades sit beside the lineup. Swaps shows only when he clicks it, never by itself (Adam 10:39 AM 12-28), and stays while he makes swaps from it;
// it goes back to Players when a seat empties, so the next man can be picked. The Lineup read sits under the swaps. State and markup are pure; lineup.js owns them.

export const LEFT_VIEWS = Object.freeze(["players", "swaps"]);
export const LINEUP_SEATS = 6;

/** The lineup as one string: the game, the GPP or Cash tab, the Captain and the FLEX men (a man moving between FLEX seats is the same lineup). */
export function lineupKey(key, tab, cpt, flex) {
  const men = (flex ?? []).filter(Boolean).map((s) => String(s.id));
  return `${key ?? ""}|${tab ?? ""}|${cpt ? cpt.id : ""}|${men.sort().join(",")}`;
}

export const seatsFilled = (cpt, flex) => (cpt ? 1 : 0) + (flex ?? []).filter(Boolean).length;

/** The column's state after a draw: what is on show stays, and a lineup that changed to one with an empty seat shows Players. */
export function nextLeftView(prev, { sig, filled }) {
  if (prev && prev.sig === sig) return prev;
  return { sig, view: prev && filled >= LINEUP_SEATS ? prev.view : "players" };
}

/** A click on the switch: that view. */
export function pickLeftView(prev, view) {
  return prev && LEFT_VIEWS.includes(view) ? { ...prev, view } : prev;
}

export function leftSwitchHtml(view, swapsLabel = "Swaps") {
  const button = (key, label) =>
    `<button type="button" class="${view === key ? "active on" : ""}" data-left-view="${key}" aria-pressed="${view === key}">${label}</button>`;
  return `<div class="tabs sd-left-tabs" id="sd-left-tabs" role="group" aria-label="Players or swaps">${button("players", "Players")}${button("swaps", swapsLabel)}</div>`;
}

/** The words where the swaps would be when there are none to draw, so the Swaps view is never blank. */
export function noSwapsText(filled) {
  return filled >= LINEUP_SEATS
    ? "Swaps are not available for this lineup."
    : `Swaps show when all six seats are filled (${filled} of ${LINEUP_SEATS} now).`;
}

/** The left column: the switch, the player list, then the swaps with the Lineup read under them. Both views are always in the page; `data-view` shows one. */
export function leftColumnHtml({ view, pool, swaps, read, filled, swapsLabel }) {
  return `<div class="sd-left" id="sd-left" data-view="${view}">${leftSwitchHtml(view, swapsLabel)}
      <div data-sd-bar-slot></div>${pool}
      <div class="sd-left-swaps">${swaps || `<div class="sd-swaps-wait">${noSwapsText(filled)}</div>`}<div id="sd-read-holder">${read}</div></div>
    </div>`;
}

/** The filter bar's controls that are not about the player list: the game line, Full screen, and Reset all overrides with its question. */
const NOT_THE_LIST = ".sd-gl, [data-fs-toggle], #sd-reset-overrides-btn, .inline-confirm, .lus";

/**
 * A click on a button of the filter bar, or typing in one of its boxes, calls `show`: the player list it filters comes up over the swaps.
 * One listener on the bar's element, which outlives each redraw of its insides; in the capture phase, so a handler that redraws cannot hide it.
 */
export function wireBarShowsPlayers(bar, show) {
  if (!bar?.addEventListener) return;
  const on = (selector) => (event) => {
    const control = event.target?.closest?.(selector);
    if (control && !event.target.closest(NOT_THE_LIST)) show();
  };
  bar.addEventListener("click", on("button"), true);
  bar.addEventListener("input", on("input, select, textarea"), true);
}

/** Shows `view` in the drawn column in place: no redraw, so a typed number box in the player list keeps its text. */
export function paintLeftView(container, view) {
  const column = container?.querySelector?.("#sd-left");
  if (!column) return;
  column.setAttribute("data-view", view);
  column.querySelectorAll("[data-left-view]").forEach((button) => {
    const on = button.getAttribute("data-left-view") === view;
    button.classList.toggle("active", on);
    button.classList.toggle("on", on);
    button.setAttribute("aria-pressed", String(on));
  });
}
