// The page's message toast (NBA parity batch 5, Adam 1:11 PM 11-29; adapted from NBA's toast.js): an amber notice beside the control just clicked (a pool row, a lineup
// slot or a button), at the page's bottom when that control is off screen; it ends by itself after 4 seconds. One element for the page (#toast in index.html, inside a .nl
// host so board.css's .nl .toast styles it). watchPoolMoves says `Out: <name> · Undo` / `In: <name>` off the rows when a click takes a man out of the pool view on show.
import { remPx } from "./rem-scale.js?v=389c872017"; // G71: the offsets are design px on the 1920 page
import { movedWord } from "./pool-view.js?v=389c872017";
import { lastName } from "./format.js?v=389c872017";

const CONTROL =
  "tr[data-id], [data-action='slot-remove'], [data-action='clear-cpt'], [data-action='clear-flex'], button";
const KEYS = ["data-id", "data-action", "data-slot", "data-flex", "data-sd-opt", "data-kind", "data-pview"];
const SHOW_MS = 4000;
let lastClick = null; // { el, rect, sel }: the clicked control, where it was, and a selector to find it again after a redraw
let hideTimer = null;
const tracked = new WeakSet();

const canListen = (doc) => typeof doc?.addEventListener === "function"; // a test's stand-in page may have none: nothing is watched there

function track(doc) {
  if (!canListen(doc) || tracked.has(doc)) return;
  tracked.add(doc);
  doc.addEventListener(
    "click",
    (e) => {
      const el = e.target?.closest?.(CONTROL) ?? null;
      if (!el) {
        lastClick = null;
        return;
      }
      const esc = (v) =>
        typeof CSS !== "undefined" && CSS.escape ? CSS.escape(v) : String(v).replace(/["\\]/g, "\\$&");
      const key = KEYS.filter((k) => el.hasAttribute(k))
        .map((k) => `[${k}="${esc(el.getAttribute(k))}"]`)
        .join("");
      lastClick = { el, rect: el.getBoundingClientRect(), sel: key ? `${el.tagName.toLowerCase()}${key}` : null };
    },
    true,
  );
}

/** A move's toast is placed off the rows: over the strip above the list on show while it is in sight, else at the top of the window (the sticky bars). */
function placeOffRows(t, doc) {
  const strip = [...(doc.querySelectorAll?.(".poolstrip") ?? [])].find((s) => {
    const r = s.getBoundingClientRect();
    if (!r.width || r.top < 0 || r.bottom > window.innerHeight) return false;
    return s.contains(doc.elementFromPoint(r.left + 1, r.top + r.height / 2)); // not behind a sticky bar
  });
  const r = strip?.getBoundingClientRect();
  const chip = strip?.querySelector(".nochip")?.getBoundingClientRect(); // the NO chip in the strip stays readable: the toast goes right of it
  const left = chip ? Math.min(chip.right + remPx(8), window.innerWidth - t.offsetWidth - remPx(12)) : r?.left;
  t.style.cssText = r
    ? `left:${left}px;top:${r.top}px;bottom:auto;transform:none;box-sizing:border-box;height:${r.height}px;padding-top:0;padding-bottom:0;display:flex;align-items:center;gap:${remPx(6)}px;white-space:nowrap`
    : `top:${remPx(4)}px;bottom:auto`;
}

/** Shows `msg` in the page's toast: beside the control clicked last when it is on screen, else at the bottom. `move` (a pool move): off the rows instead, with
 *  `Undo` when `move.undo` is given. A page with no #toast shows nothing and says so in the console. */
export function showToast(msg, doc = typeof document === "undefined" ? null : document, move = null) {
  const t = doc?.getElementById?.("toast");
  if (!t) {
    if (doc) console.error(`No #toast on the page for: ${msg}`);
    return;
  }
  track(doc);
  t.textContent = msg;
  t.className = "toast";
  t.style.cssText = "";
  t.hidden = false;
  clearTimeout(hideTimer);
  hideTimer = setTimeout(() => {
    t.hidden = true;
  }, SHOW_MS);
  if (move) {
    if (move.undo) {
      const btn = doc.createElement("button");
      btn.type = "button";
      btn.className = "toast-undo";
      btn.textContent = "Undo";
      btn.addEventListener("click", () => {
        t.hidden = true;
        move.undo();
      });
      t.append(" · ", btn);
    }
    placeOffRows(t, doc);
    return;
  }
  const live =
    lastClick && (lastClick.el.isConnected ? lastClick.el : lastClick.sel ? doc.querySelector(lastClick.sel) : null);
  const r = live ? live.getBoundingClientRect() : lastClick?.rect;
  const W = window.innerWidth,
    H = window.innerHeight;
  if (!r || !r.width || r.bottom < 0 || r.top > H) return; // no control on screen: the bottom position (board.css)
  const h = t.offsetHeight,
    w = Math.min(t.offsetWidth, W - remPx(24));
  const top = r.bottom + remPx(4) + h > H - remPx(8) ? Math.max(remPx(8), r.top - h - remPx(4)) : r.bottom + remPx(4);
  t.style.cssText = `left:${Math.max(remPx(12), Math.min(r.left + remPx(16), W - w - remPx(12)))}px;top:${top}px;bottom:auto;transform:none`;
}

/**
 * Watches one screen's Lock, Exclude and un-pick clicks (and Enter / Space on a row or slot) for a man they take out of the view on show. screen = {
 * scope (the screen's selector), idOf(target) (the man a click is about, or null), view() ("in", "out" or "all"), isOut(id), nameOf(id) }. The man's Out state is read
 * before the click's own handlers run and again once they have redrawn; when movedWord names a move, the toast says it. Installed once per screen.
 */
export function watchPoolMoves(screen, doc = typeof document === "undefined" ? null : document) {
  if (!canListen(doc)) return false;
  track(doc);
  const before = (e) => {
    if (e.type === "keydown" && e.key !== "Enter" && e.key !== " ") return;
    if (!e.target?.closest?.(screen.scope)) return;
    const id = screen.idOf(e.target);
    const view = screen.view();
    if (id == null || view === "all") return;
    const wasOut = screen.isOut(id);
    setTimeout(() => {
      const word = movedWord(view, wasOut, screen.isOut(id));
      if (!word) return;
      // Undo presses the same Exclude button again (it is still there: the man keeps his row); a move made any other way has none.
      const sel = lastClick?.sel; // kept now: the press on Undo becomes the last click itself
      const toggle = Boolean(sel) && /\[data-action="row-exclude"\]|\[data-sd-opt=/.test(sel);
      showToast(`${word.replace(/^Moved to /, "")}: ${lastName(screen.nameOf(id) ?? "he")}`, doc, {
        undo: toggle ? () => doc.querySelector(sel)?.click() : null,
      });
    }, 0);
  };
  doc.addEventListener("click", before, true);
  doc.addEventListener("keydown", before, true);
  return true;
}
