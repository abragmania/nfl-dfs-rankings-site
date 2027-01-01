// The tablet and phone lineup strip (Adam 6:33 PM 12-24, iPad: taps men in the list and needs to see them land, with the salary left,
// without scrolling away): the slots as small chips with salary left and projection, in the sticky bar over the player list; a tap on
// a filled chip takes that man out. Pure markup plus its one click listener; both Optimizers hand it their own slots. look.css shows it
// only at the widths where the Optimizer panel is not beside the list.
import { escapeHtml, money, dec1 } from "./format.js?v=d78d63860d";
import { missingText } from "./look-adapter.js?v=d78d63860d";

const SUFFIX = /^(jr\.?|sr\.?|ii|iii|iv|v)$/i;

/** A chip has room for one word: the last name, a suffix left off ("Marvin Harrison Jr." reads "Harrison"). */
export function stripName(name) {
  const words = String(name ?? "")
    .trim()
    .split(/\s+/);
  if (words.length > 1 && SUFFIX.test(words.at(-1))) words.pop();
  return words.at(-1);
}

/** `chips`: [{ slot, key, name }] (name null = an empty seat); `left` and `proj` null read as how many men lack the figure
 *  (`missing`: missingCounts), or a dash when no man does (nobody seated, no board), never zero. */
export function lineupStripHtml({ chips, left, proj, missing, extra = "" }) {
  const total = (label, key, value, text, cls = "") =>
    `<span>${label} <b${cls}>${value === null ? (missingText(missing, key) ?? "—") : text(value)}</b></span>`;
  const chip = ({ slot, key, name }) =>
    name === null
      ? `<span class="lus-chip"><i>${escapeHtml(slot)}</i><b>—</b></span>`
      : `<button type="button" class="lus-chip on" data-strip-remove="${escapeHtml(String(key))}" title="Tap to remove ${escapeHtml(name)}" aria-label="Remove ${escapeHtml(name)}"><i>${escapeHtml(slot)}</i><b>${escapeHtml(stripName(name))}</b></button>`;
  return `<div class="lus-chips">${chips.map(chip).join("")}</div><div class="lus-figs">${total("Left", "salary", left, money, left < 0 ? ` class="over"` : "")}${total("Proj", "proj", proj, dec1)}${extra}</div>`;
}

/** Draws the strip into `el`; `remove(key)` takes the tapped chip's man out. The one listener is set again on each draw, never added. */
export function paintLineupStrip(el, data, remove) {
  if (!el) return;
  el.innerHTML = lineupStripHtml(data);
  el.onclick = (event) => {
    const chip = event.target?.closest?.("[data-strip-remove]");
    if (chip) remove(chip.getAttribute("data-strip-remove"));
    // Fill the rest from the bar: the page's fill listener asks; the folded panel opens so its finishes show.
    if (event.target?.closest?.("[data-open-panel]"))
      document.querySelector("[data-sd-panel-toggle][aria-expanded='false']")?.click();
  };
}

// ---- the Showdown filter bar's seat ----
// The Showdown filter bar is drawn outside the redrawn part, above the Optimizer panel. Where the panel is stacked over the list, or
// beside it on a tablet, that put the filters a screen away from the list they filter, so up to 1830 wide the one bar element moves
// onto the list; above that it stays where the page drew it.
const BAR_ON_LIST = "(max-width:1830px)";

/** Takes the bar back to its own place before `container` is redrawn (it would be destroyed with it); returns the focus to give back. */
export function parkSdBar(bar, home, container) {
  if (!bar || !home || !container?.contains?.(bar)) return null;
  const active = document.activeElement;
  const focus = bar.contains(active)
    ? { el: active, start: active.selectionStart ?? null, end: active.selectionEnd ?? null }
    : null;
  home.parent.insertBefore(bar, home.before);
  return focus;
}

export function seatSdBar(bar, container, focus) {
  const slot = container?.querySelector?.("[data-sd-bar-slot]");
  if (!bar || !slot || !globalThis.window?.matchMedia?.(BAR_ON_LIST).matches) return;
  slot.append(bar);
  focus?.el.focus?.({ preventScroll: true });
  if (focus && focus.start !== null) focus.el.setSelectionRange?.(focus.start, focus.end);
}

/** The Captain | FLEX switch sits last in the bar, directly over the list it switches (Adam 6:39 PM 12-24); the bar's rebuild puts it
 *  back first, so this runs after each one. */
export function switchOverList(bar) {
  const tabs = bar?.querySelector?.("#sd-pool-tabs");
  if (tabs && globalThis.window?.matchMedia?.(BAR_ON_LIST).matches) bar.append(tabs);
}

/** The window crossing 1830 moves the bar between its two places. */
export function watchBarWidth(redraw) {
  globalThis.window?.matchMedia?.(BAR_ON_LIST).addEventListener?.("change", redraw);
}
