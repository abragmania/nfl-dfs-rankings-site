// What stays on screen while the player list scrolls with the page (look.css): a few rows pinned one under another, and the column titles
// under them. Each pinned row's offset is its own --pin-at, set here from the heights above it. A list too wide for its column swipes sideways
// in its own box, where CSS cannot pin the titles to the page, so those titles are moved by this file as the page scrolls.

const watched = new WeakSet();
let watcher = null;

function watch(el, onResize) {
  if (!onResize || typeof ResizeObserver === "undefined" || watched.has(el)) return;
  watcher ??= new ResizeObserver((entries) => {
    for (const fn of new Set(entries.map((e) => e.target.pinResize))) fn?.();
  });
  watched.add(el);
  el.pinResize = onResize;
  watcher.observe(el);
}

/** Stacks `rows` (top to bottom) and returns their summed height. A row that is not sticky at this width, or is not drawn, takes no room. */
export function stackPins(rows, onResize) {
  let height = 0;
  for (const row of rows) {
    if (!row || getComputedStyle(row).position !== "sticky") continue;
    watch(row, onResize);
    row.style.setProperty("--pin-at", `${height}px`);
    height += row.getBoundingClientRect().height;
  }
  return height;
}

/** Keeps the CSS variable `name` on `host` at the height of `bar`, so a row pinned under it starts where it ends. */
export function heightVar(bar, host, name) {
  if (!bar?.getBoundingClientRect || !host?.style?.setProperty) return;
  const set = () => host.style.setProperty(name, `${bar.getBoundingClientRect().height}px`);
  watch(bar, set);
  set();
}

/** True for a bar that draws no box of its own (look.css: its rows pin one by one). */
export const isUnboxed = (el) => Boolean(el) && getComputedStyle(el).display === "contents";

/** How far a swiping list's titles move down to stay under the pinned rows: never above its top, never past its last row. */
export function headShift(pinTop, boxTop, boxHeight, headHeight) {
  return Math.round(Math.max(0, Math.min(pinTop - boxTop, boxHeight - headHeight)));
}

/** The width a swiping list's box takes so that, scrolled to the start, it ends on a column's edge: no number is cut in half at rest. */
function columnEdgeWidth(box, table) {
  const frame = box.offsetWidth - box.clientWidth; // borders (and a scrollbar) around the visible columns
  const room = box.clientWidth;
  const row = table.tHead.rows[table.tHead.rows.length - 1];
  let edge = 0;
  for (const cell of row?.cells ?? []) {
    const right = cell.offsetLeft + cell.offsetWidth;
    if (right <= room + 0.5) edge = Math.max(edge, right);
  }
  return edge ? edge + frame : box.offsetWidth;
}

/** Marks each player list too wide for its column (`swipes`) and keeps its titles under the pinned rows. */
export function pinHeads() {
  if (typeof document === "undefined" || typeof document.querySelectorAll !== "function") return;
  // The Optimizer panel's height, for a tablet's sticky panel (look.css): it may be taller than the window.
  for (const panel of document.querySelectorAll(".work > .opt")) heightVar(panel, panel, "--opt-h");
  for (const box of document.querySelectorAll(".work .tbl")) {
    const table = box.querySelector("table");
    const head = table?.tHead;
    if (!head) continue;
    // Rows, columns and fonts can widen the table after this pass; without the recheck it stays unmarked and runs under the Optimizer panel.
    watch(box, pinHeads);
    watch(table, pinHeads);
    box.style.maxWidth = ""; // measured at its natural width, so the trim below never feeds on itself
    if (!box.clientWidth) continue;
    box.classList.toggle("swipes", table.offsetWidth > box.clientWidth + 1);
    if (box.classList.contains("swipes")) box.style.maxWidth = `${columnEdgeWidth(box, table)}px`;
    let shift = 0;
    if (box.classList.contains("swipes") && getComputedStyle(box).position === "static") {
      const pinTop = parseFloat(box.closest("[style*='--filterbar-h']")?.style.getPropertyValue("--filterbar-h")) || 0;
      const rect = table.getBoundingClientRect(); // the table, not its box: the box's border would leave a gap over the titles
      shift = headShift(pinTop, rect.top, rect.height, head.offsetHeight);
    }
    head.style.transform = shift ? `translateY(${shift}px)` : "";
  }
}

if (typeof window !== "undefined" && typeof window.addEventListener === "function")
  window.addEventListener("scroll", pinHeads, { passive: true });
