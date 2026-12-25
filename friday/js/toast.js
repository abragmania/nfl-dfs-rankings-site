// The page's message toast (NBA parity batch 5, Adam 1:11 PM 11-29; adapted from NBA's toast.js): an amber notice beside the control just clicked (a pool row, a lineup
// slot or a button), at the page's bottom when that control is off screen; it ends by itself after 4 seconds. One element for the page (#toast in index.html, inside a .nl
// host so board.css's .nl .toast styles it). watchPoolMoves says `Moved to Out: <name>` / `Moved to In: <name>` when a click takes a man out of the pool view on show.
import { remPx } from "./rem-scale.js?v=7e4a6873b4"; // G71: the offsets are design px on the 1920 page
import { movedWord } from "./pool-view.js?v=7e4a6873b4";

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

/** Shows `msg` in the page's toast: beside the control clicked last when it is on screen, else at the bottom. A page with no #toast shows nothing and says so in the console. */
export function showToast(msg, doc = typeof document === "undefined" ? null : document) {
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
      if (word) showToast(`${word}: ${screen.nameOf(id) ?? "he"}`, doc);
    }, 0);
  };
  doc.addEventListener("click", before, true);
  doc.addEventListener("keydown", before, true);
  return true;
}
