// NBA parity batch 10 (rules repo 1:17 PM 11-29): the Compare screen's wiring, for classic's Lineups tab and Showdown's. One delegated click
// listener per screen box (the box keeps it across redraws, which replace only its markup) routes every data-cmp control through
// lineup-compare.js compareClick; Escape goes back to the cards from whichever Compare screen is on show. Browser only.
import { compareClick, sortChoice } from "./lineup-compare.js?v=5aae76a5a1";
import { remPx } from "./rem-scale.js?v=5aae76a5a1"; // G71: the fixed gaps grow with the page's root size

const wired = new WeakSet();
const screens = new Set(); // { isOpen(), close() } of each screen that has a Compare view
let escHooked = false;

/** Wires `root` once: a click on a data-cmp control (never on a player's name, which opens his card) gives `set` the next state, then `redraw` runs.
 *  `get()` reads the screen's Compare state. True when it wired `root` now, false when `root` was wired already (or cannot be). */
export function wireCompare(root, { get, set, redraw }) {
  if (!root?.addEventListener || wired.has(root)) return false;
  wired.add(root);
  root.addEventListener("click", (ev) => {
    const t = ev.target;
    if (t?.closest?.(".player-name")) return;
    const el = t?.closest?.("[data-cmp]");
    if (!el || !root.contains(el)) return;
    const before = get();
    const next = compareClick({ cmp: el.dataset.cmp, v: el.dataset.v, k: el.dataset.k, key: el.dataset.key }, before);
    if (next === before) return;
    set(next);
    redraw();
  });
  root.addEventListener("change", (ev) => {
    const el = ev.target?.closest?.("[data-cmp-sort]");
    if (!el || !root.contains(el)) return;
    set(sortChoice(el.value, get()));
    redraw();
  });
  return true;
}

/** Stacked lineups (more than STACK_AT) still have Top two right of the Summary where both fit whole side by side (look.css .cp-beside). */
function placeTopTwo(root) {
  const cp = root.matches?.("[data-cmp-screen]") ? root : root.querySelector?.("[data-cmp-screen]");
  if (!cp) return;
  cp.classList.remove("cp-beside");
  if (!cp.querySelector(".cp-row.cp-stack")) return;
  const table = cp.querySelector(".cp-tbox"),
    two = cp.querySelector(".cp-hbox");
  if (!table || !two || table.scrollWidth > table.clientWidth + 1) return;
  if (table.offsetWidth + two.offsetWidth + remPx(20) <= cp.clientWidth) cp.classList.add("cp-beside");
}

/** Escape closes a Compare screen that is on show, unless a dialog (a player's card) or a typing box has the key. `isOpen()`: on show now; `close()`: back to the cards. */
export function escapeClosesCompare(screen) {
  screens.add(screen);
  if (escHooked || typeof document === "undefined" || typeof document.addEventListener !== "function") return; // a test's stand-in page has none (confirm-inline.js's guard)
  escHooked = true;
  document.addEventListener("keydown", (ev) => {
    if (ev.key !== "Escape" || ev.defaultPrevented) return;
    if (document.querySelector("dialog[open]")) return;
    const a = document.activeElement;
    if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.type !== "checkbox") return;
    for (const s of screens)
      if (s.isOpen()) {
        s.close();
        ev.preventDefault();
        return;
      }
  });
}

let resizeHooked = false;

/** A grid that scrolls ends on a whole lineup column and a whole row, never on a sliver of the next one. */
function endOnWholeCells(b) {
  b.style.width = "";
  const cell = b.querySelector?.("tbody td.g"),
    head = b.querySelector?.("thead");
  if (!cell || !head) return;
  const outer = b.getBoundingClientRect(),
    c = cell.getBoundingClientRect();
  if (!c.width || !c.height) return;
  const lead = c.left + b.scrollLeft - outer.left - b.clientLeft,
    edgeW = outer.width - b.clientWidth, // the borders and the box's own scrollbar
    edgeH = outer.height - b.clientHeight;
  if (b.scrollWidth > b.clientWidth + 1 && b.clientWidth > lead + c.width)
    b.style.width = `${lead + Math.floor((b.clientWidth - lead) / c.width) * c.width + edgeW}px`;
  const headH = head.getBoundingClientRect().height;
  if (b.scrollHeight > b.clientHeight + 1 && b.clientHeight > headH + c.height)
    b.style.maxHeight = `${headH + Math.floor((b.clientHeight - headH) / c.height) * c.height + edgeH}px`;
}

/** 👁 finding 7: the grid's box takes the room left below its top on the screen (NBA's sizeBoxes), so the grid's sideways scrollbar is in
 *  view with the page at the top; a box with less than 20rem left keeps the stylesheet's height (the screen less the page header) and is reached by scrolling the page.
 *  Sizes again when the window changes size. Browser only; a page with no window does nothing. */
export function sizeCompareBoxes(root) {
  if (typeof window === "undefined" || typeof root?.querySelectorAll !== "function") return;
  placeTopTwo(root); // first: it moves where the grid starts
  for (const b of root.querySelectorAll(".cp-gbox")) {
    // head to head is short (two lineups' men and three totals): the stylesheet's height holds it
    if (!b.getBoundingClientRect) continue;
    const room = Math.floor(window.innerHeight - (b.getBoundingClientRect().top + window.scrollY) - remPx(12));
    b.style.maxHeight = room >= remPx(320) ? `${room}px` : "";
    endOnWholeCells(b);
  }
  if (resizeHooked || typeof window.addEventListener !== "function" || typeof document === "undefined") return;
  resizeHooked = true;
  window.addEventListener("resize", () => {
    for (const s of document.querySelectorAll("[data-cmp-screen]")) sizeCompareBoxes(s);
  });
}

/** Whether `el` is drawn on the page now (a hidden tab's box is not). */
export const onScreen = (el) => Boolean(el && el.isConnected !== false && el.getClientRects?.().length);
