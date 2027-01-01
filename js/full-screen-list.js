// NBA parity batch 13 (rules repo 1:17 PM 11-29), item 13: the full-screen player list and the compact optimizer strip, from NBA's board-fullscreen.js and opt-strip.js (pinned b430e7c).
// NBA's `Full screen` button in the list's tool row hides the optimizer column so the table takes the whole width and reads `Exit full screen` while it is on; the choice is remembered in the browser;
// and a one-row strip (OPTIMIZER, the mode switch, the lineup count, Build, `Exit full screen`) stands in for the panel. The strip holds no state of its own: it reads the hidden panel's
// controls and clicks them, so Build and the mode switch are exactly the panel's own, never a second path. Both screens (classic and Showdown) use it; the decisions are pure and tested
// (tests/full-screen-list.test.mjs). Where this differs from NBA: NBA starts on under 900 px wide with nothing stored; NFL's phone view has its own folded panel, so nothing is on until he turns it on, and the
// button and the strip are not drawn on a phone (list-look.css). The strip also carries a refusal's sentence and the Stop button while a build runs, so a build started here is never silent (G62, G64).
import { escapeHtml } from "./format.js?v=7e2807344b";

export const FULL_SCREEN_KEY = "nfldfs.fullscreen";

/** The remembered choice: "1" is on, anything else (nothing stored, "0", a damaged value) is off. */
export const fullScreenPref = (stored) => stored === "1";

/** The button's words: what a click does. */
export const fullScreenLabel = (on) => (on ? "Exit full screen" : "Full screen");

/** The button for the list's tool row (drawn beside Columns, classic and Showdown). */
export const fullScreenButtonHtml = (on = fullScreenIsOn()) =>
  `<button type="button" class="chip fs-btn" data-fs-toggle aria-pressed="${on}" title="${on ? "Bring the Optimizer panel back" : "Give the player list the whole width; a one-line Optimizer strip stays above it"}">${fullScreenLabel(on)}</button>`;

/**
 * The strip's markup from what the hidden panel shows now: { modes: [{ m, label, on }], count, label, busy, status, stop, error, built }.
 * `count` null is no count yet (a dash); `status` is the panel's own building sentence; `stop` the Stop button's words while one is on offer; `error` a refusal's sentence; `built` the panel's link to the lineups.
 */
export function stripHtml({
  modes = [],
  count = null,
  label = "",
  busy = false,
  status = "",
  stop = "",
  error = "",
  built = "",
} = {}) {
  const seg = modes.length
    ? `<span class="osseg">${modes.map((x) => `<button type="button" data-fs-act="mode" data-m="${escapeHtml(x.m)}" class="${x.on ? "on" : ""}">${escapeHtml(x.label)}</button>`).join("")}</span>`
    : "";
  const cnt =
    count === null
      ? `<span class="osmiss" title="the Optimizer panel has not drawn its count yet">Lineups &mdash;</span>`
      : `<span>Lineups <b>${escapeHtml(count)}</b></span>`;
  const note = error
    ? `<span class="osmsg oserr" role="alert">${escapeHtml(error)}</span>`
    : status
      ? `<span class="osmsg">${escapeHtml(status)}</span>`
      : "";
  const lineups = built
    ? `<button type="button" class="osbtn" data-fs-act="lineups">${escapeHtml(built)}</button>`
    : "";
  const stopBtn = stop ? `<button type="button" class="osbtn" data-fs-act="stop">${escapeHtml(stop)}</button>` : "";
  // Build stands right after the count with the show-lineups button beside it, as on the panel's own row; the strip's one way back is "Exit full screen" (the list's own button is hidden while it is on, list-look.css).
  return (
    `<b class="osh">OPTIMIZER</b>${seg}${cnt}<button type="button" class="osbtn osgo" data-fs-act="build"${busy ? " disabled" : ""}>${escapeHtml(label || "Build")}</button>${lineups}${stopBtn}${note}<span class="osgrow"></span>` +
    `<button type="button" class="osbtn oslu" data-fs-act="back" title="Show the Optimizer panel again, with the working lineup and the build settings">Exit full screen</button>`
  );
}

const text = (el) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();

/** What the panel under `root` shows now, for stripHtml. Both screens' panels draw the same controls: the GPP | Cash buttons (data-opt-mode), the Lineups box (`opt-count`, Cash's `opt-cash-count`, the Showdown's `sd-opt-count`), the Build button (`...opt-go-btn`) and its Stop. */
export function readPanel(root) {
  const q = (sel) => root?.querySelector?.(sel) ?? null;
  const go = q("#opt-go-btn, #sd-opt-go-btn");
  const now = go?.querySelector?.(".opt-go-now");
  const count = q("#opt-count, #opt-cash-count, #sd-opt-count")?.value?.trim() || null; // an empty box is no count: the strip shows a dash
  return {
    modes: [...(root?.querySelectorAll?.("[data-opt-mode]") ?? [])].map((b) => ({
      m: b.dataset.optMode,
      label: text(b),
      on: b.classList.contains("on"),
    })),
    count,
    label: text(now ?? go),
    busy: Boolean(go?.disabled),
    status: text(q(".opt-building .lineup-status")),
    stop: text(q(".opt-stop")),
    error: text(q(".opt-go-error, .opt-form-error, .opt-form-error-footer")),
    built: text(q('[data-action="opt-open-lineups"], [data-action="sd-open-lineups"]')),
  };
}

/** Whether Escape should leave full screen now: it is on, the key is unhandled, no dialog (a player's card) is open, no list (Columns) is open and no typing box has focus. Pure. */
export function escapeLeaves({
  on,
  key,
  defaultPrevented = false,
  dialogOpen = false,
  popOpen = false,
  typing = false,
}) {
  return Boolean(on) && key === "Escape" && !defaultPrevented && !dialogOpen && !popOpen && !typing;
}

// ---- the page's one copy of the choice ----

let on = false;
let storage = null;
let installed = false;
const paints = new Set(); // functions that draw the choice again (the buttons, the strips)

export const fullScreenIsOn = () => on;

function browserStorage() {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null; // blocked storage: the choice holds for this page view only
  }
}

function setOn(next) {
  on = Boolean(next);
  try {
    storage?.setItem(FULL_SCREEN_KEY, on ? "1" : "0");
  } catch {
    // Storage full or blocked: full screen works for this page view, it is just not remembered.
  }
  paint();
}

/** Draws the choice everywhere: the body's class, every button's words, every strip. */
function paint() {
  if (typeof document === "undefined") return;
  document.body.classList.toggle("fs-list", on);
  document.querySelectorAll("[data-fs-toggle]").forEach((b) => {
    b.textContent = fullScreenLabel(on);
    b.setAttribute("aria-pressed", String(on));
  });
  for (const p of paints) p();
}

/** Wires a strip: `host` shows the strip and `root` is the panel's mount, which it reads and whose controls it clicks. Redraws when the panel does. */
function wireStrip(host, root) {
  let last = null;
  const draw = () => {
    const html = on ? stripHtml(readPanel(root)) : "";
    if (html !== last) {
      host.innerHTML = html;
      last = html;
    }
  };
  paints.add(draw);
  if (typeof MutationObserver === "function")
    new MutationObserver(draw).observe(root, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["class", "disabled", "value", "hidden"],
      characterData: true,
    });
  host.addEventListener("click", (e) => {
    const b = e.target.closest?.("[data-fs-act]");
    if (!b || b.disabled) return;
    const act = b.dataset.fsAct;
    const press = (sel) => root.querySelector(sel)?.click();
    if (act === "back") setOn(false);
    else if (act === "build") press("#opt-go-btn, #sd-opt-go-btn");
    else if (act === "stop") press(".opt-stop");
    else if (act === "lineups") press('[data-action="opt-open-lineups"], [data-action="sd-open-lineups"]');
    else if (act === "mode") press(`[data-opt-mode="${CSS.escape(b.dataset.m)}"]`);
  });
}

/** Installs the choice on the page (app.js, once): reads the remembered choice, wires the buttons (a click anywhere on a [data-fs-toggle]), Escape and each [data-fs-strip] host (its [data-fs-root] names the mount it reads). */
export function installFullScreen(doc = typeof document === "undefined" ? null : document) {
  if (installed || !doc || typeof doc.addEventListener !== "function") return;
  installed = true;
  storage = browserStorage();
  try {
    on = fullScreenPref(storage?.getItem(FULL_SCREEN_KEY));
  } catch {
    on = false; // unreadable storage: the list starts as it always has
  }
  doc.addEventListener("click", (e) => {
    if (e.target.closest?.("[data-fs-toggle]")) setOn(!on);
  });
  doc.addEventListener("keydown", (e) => {
    const a = doc.activeElement;
    const onScreen = on && [...doc.querySelectorAll("[data-fs-strip]")].some((h) => h.offsetParent !== null); // the Optimizer is the screen shown: not the Lineups tab, not Compare
    const leave = escapeLeaves({
      on: onScreen,
      key: e.key,
      defaultPrevented: e.defaultPrevented,
      dialogOpen: Boolean(doc.querySelector("dialog[open]")),
      popOpen: Boolean(doc.querySelector("[data-columns-pop]:not([hidden])")),
      typing: Boolean(a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.type !== "checkbox"),
    });
    if (leave) {
      setOn(false);
      e.preventDefault();
    }
  });
  doc.querySelectorAll("[data-fs-strip]").forEach((host) => {
    const root = doc.getElementById(host.dataset.fsRoot ?? "");
    if (root) wireStrip(host, root);
  });
  paint();
}
