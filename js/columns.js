// The player table's Columns list (optimizer standard A17, 2026-11-03): a `Columns` button opens a list of every column with a tick box
// and a drag handle; Adam ticks and orders them himself. Remembered per sport and mode in the browser (classic GPP, classic Cash,
// Showdown GPP, Showdown Cash: `scope`), `Reset columns` restores the standard's order, the name column cannot be unticked, and no
// ceiling column is offered (A21). The state helpers are pure (tests/columns.test.mjs); columnsControl wires the button and its list.
// One copy for the classic pool (lineup-view.js) and the Showdown pool (showdown/pool.js).
import { escapeHtml } from "./format.js?v=2d647e8540";
import { noteUnreadable, clearUnreadable } from "./storage-damage.js?v=2d647e8540";
import { remPx } from "./rem-scale.js?v=2d647e8540"; // G71: the margin under the list grows with the page's root size

/** Classic GPP, in NBA's player-list order (Adam 7:54 PM 12-24, "column order for player list"): the row controls first (star, thumbs, Lock, NO, Exclude), then the name
 *  (its cell carries the matchup and the position chip), Pos (off: the chip is in the name cell), Sal, Proj, Val beside it as NBA's, Own, then TwoGun's Med, Nuke, 3x% and 4x%
 *  (drawn only on a TwoGun board; Med is the one Adam reads, 12-29, so the other three are off until he ticks them), then Min % and Max % (NBA has none; they are the row's other inputs) and Tags (on by default: the tags he researched stay on screen). */
export const CLASSIC_GPP_COLUMNS = Object.freeze([
  { key: "star", label: "Star" },
  { key: "thumbs", label: "Thumbs" },
  { key: "lock", label: "Lock" },
  { key: "no", label: "NO" }, // Monday 11-23 item 4: NBA's NO, between Lock and Exclude (no-picks.js)
  { key: "exclude", label: "Exclude" },
  { key: "player", label: "Player", required: true },
  { key: "pos", label: "Pos" },
  { key: "salary", label: "Sal" },
  { key: "proj", label: "Proj" },
  { key: "value", label: "Val" },
  { key: "own", label: "Own" },
  { key: "tgMed", label: "Med" },
  { key: "tgNuke", label: "Nuke", off: true },
  { key: "tgP3x", label: "3x%", off: true },
  { key: "tgP4x", label: "4x%", off: true },
  { key: "min_pct", label: "Min %" },
  { key: "max_pct", label: "Max %" },
  { key: "tags", label: "Tags" }, // on by default: the tags he researched stay on screen, as the retired ranked list showed them
]);

/** The TwoGun columns of the classic pool: on a TwoGun board only (lineup-pool.js poolAvailableKeys). */
export const CLASSIC_TG_KEYS = Object.freeze(["tgMed", "tgNuke", "tgP3x", "tgP4x"]);

/** Classic Cash: NBA's row set, Lock, NO and Exclude, as GPP (Monday 11-23 item 4: the Lock / Want / Fine chips retired); no Min % or Max %, which a Cash build refuses. */
export const CLASSIC_CASH_COLUMNS = Object.freeze(
  CLASSIC_GPP_COLUMNS.filter((c) => !["min_pct", "max_pct"].includes(c.key)),
);

/** Showdown: classic's NBA order (star first, B2): the row controls, In beside Lock (D4, where a seat choice exists) and Captain (the Captain's lock and exclude on the FLEX list, C21)
 *  after Exclude, then the name, Sal, Proj, Val, Own (each the seat's own figure, CPT or FLEX), then the Min % and Max % boxes. */
export const SHOWDOWN_COLUMNS = Object.freeze([
  { key: "star", label: "Star" },
  { key: "thumbs", label: "Thumbs" },
  { key: "in", label: "Every lineup" }, // on by default (Adam 8:09 PM 12-03: he could not find the button; the 11-13 mock-up had left it off until ticked); the Captain pair stays off until he ticks it
  { key: "lock", label: "Lock" },
  { key: "no", label: "NO" }, // NBA parity batch 2 item 1: classic's NO, between Lock and Exclude (showdown/no-picks.js)
  { key: "exclude", label: "Exclude" },
  { key: "captain", label: "CPT lock", off: true },
  { key: "player", label: "Player", required: true },
  { key: "pos", label: "Pos" },
  { key: "salary", label: "Sal" },
  { key: "proj", label: "Proj" },
  { key: "value", label: "Val" },
  { key: "own", label: "Own" },
  { key: "min_pct", label: "Min %" },
  { key: "max_pct", label: "Max %" },
  { key: "cpt_min_pct", label: "CPT Min %", off: true }, // C21: the Captain list's Min % and Max % boxes, reachable from the FLEX row (the same limits); off until Adam ticks them
  { key: "cpt_max_pct", label: "CPT Max %", off: true },
]);

/** The list's edition: a remembered choice from before NBA's order (12-24) has no `v`, keeps its ticks and takes the new order; one saved since keeps his own order.
 *  Edition 3 gave Pos its own column: a choice saved before it has Pos shown. Edition 4 turned Nuke, 3x% and 4x% off: a choice saved before it has them off once. */
export const COLUMNS_ORDER_V = 4;
const OWN_ORDER_SINCE_V = 2;
const POS_SINCE_V = 3;
const TG_OFF_SINCE_V = 4;
const TG_OFF = Object.freeze(["tgNuke", "tgP3x", "tgP4x"]);

/** The table's column widths: one `col` per drawn column, classed by its key (list-look.css sizes each), so a fixed-layout table keeps every column where it is. */
export const colsHtml = (keys) => keys.map((k) => `<col class="c-${escapeHtml(k)}">`).join("");

const keysOf = (defs) => defs.map((c) => c.key);
const byKey = (defs) => new Map(defs.map((c) => [c.key, c]));

/** The standard's order with every column ticked, except those a list marks `off` (offered, not shown until ticked). */
export const defaultColumns = (defs) => ({
  order: keysOf(defs),
  hidden: defs.filter((c) => c.off).map((c) => c.key),
  v: COLUMNS_ORDER_V,
});

/** A remembered state made safe: a column that no longer exists and a repeat are dropped, a column it does not know yet goes back after its
 *  standard neighbour, a required column is never hidden; anything that is not a state gives the standard's. A state from an older edition
 *  of the order (no `v`) keeps its ticks and takes the standard's order. */
export function cleanColumns(defs, saved) {
  if (!saved || typeof saved !== "object" || !Array.isArray(saved.order)) return defaultColumns(defs);
  const map = byKey(defs);
  const order = (
    saved.v >= OWN_ORDER_SINCE_V ? [...new Set(saved.order)] : keysOf(defs).filter((k) => saved.order.includes(k))
  ).filter((k) => typeof k === "string" && map.has(k));
  const added = [];
  keysOf(defs).forEach((k, i) => {
    if (order.includes(k)) return;
    const prev = i === 0 ? -1 : order.indexOf(keysOf(defs)[i - 1]);
    order.splice(prev + 1, 0, k);
    if (map.get(k).off) added.push(k); // a column the list gained since it was remembered comes back in its default state: an `off` one stays off
  });
  const hidden = Array.isArray(saved.hidden)
    ? [...new Set(saved.hidden)].filter(
        (k) => map.has(k) && !map.get(k).required && (k !== "pos" || saved.v >= POS_SINCE_V),
      )
    : [];
  if (!(saved.v >= TG_OFF_SINCE_V)) added.push(...TG_OFF.filter((k) => map.has(k)));
  return { order, hidden: [...new Set([...hidden, ...added])], v: COLUMNS_ORDER_V };
}

/** The stored text to a state; missing or unreadable text gives the standard's (a damaged remembered choice is only a lost convenience). */
export function parseColumns(defs, text) {
  if (typeof text !== "string") return defaultColumns(defs);
  try {
    return cleanColumns(defs, JSON.parse(text));
  } catch {
    return defaultColumns(defs);
  }
}

/** The keys the table draws, in order: ticked ones, and only those `available` (a Set, when given) at this moment. */
export const shownKeys = (st, available = null) =>
  st.order.filter((k) => !st.hidden.includes(k) && (!available || available.has(k)));

/** The Columns list's entries, in order; only those `available` (a Set, when given) at this moment are offered: a column the board cannot show is not listed, and a tick remembered for it stays harmless in the state. */
export const listedColumns = (defs, st, available = null) => {
  const map = byKey(defs);
  return st.order
    .filter((k) => !available || available.has(k))
    .map((k) => ({ ...map.get(k), on: !st.hidden.includes(k) }));
};

/** Ticks or unticks a column; a required one stays on. */
export function toggleColumn(defs, st, key) {
  const c = byKey(defs).get(key);
  if (!c || c.required) return st;
  return { ...st, hidden: st.hidden.includes(key) ? st.hidden.filter((k) => k !== key) : [...st.hidden, key] };
}

/** Moves `key` to the place of `over`: below it when dragged down, above it when dragged up. */
export function moveColumn(st, key, over) {
  const from = st.order.indexOf(key);
  const to = st.order.indexOf(over);
  if (from < 0 || to < 0 || from === to) return st;
  const order = [...st.order];
  order.splice(from, 1);
  order.splice(to, 0, key);
  return { ...st, order };
}

/** Which edge of the row under a drag the dropped column lands on: "bottom" dragging down, "top" dragging up, null over itself. */
export function dropEdge(st, key, over) {
  const from = st.order.indexOf(key);
  const to = st.order.indexOf(over);
  return from < 0 || to < 0 || from === to ? null : from < to ? "bottom" : "top";
}

/** The list's markup: a row per column (drag handle, tick box; the name column's box is disabled), then Reset columns and Done. */
export function columnsListHtml(defs, st, available = null) {
  const rows = listedColumns(defs, st, available)
    .map(
      (c) =>
        `<li class="colrow" data-col="${escapeHtml(c.key)}"><span class="hnd" draggable="true" tabindex="0" role="button" data-col-handle="${escapeHtml(c.key)}" title="Drag to move ${escapeHtml(c.label)}; the up and down arrow keys move it too" aria-label="Move ${escapeHtml(c.label)}">⠿</span>` +
        `<label><input type="checkbox" data-col-tick="${escapeHtml(c.key)}"${c.on ? " checked" : ""}${c.required ? ` disabled title="The name column stays on"` : ""}> ${escapeHtml(c.label)}</label></li>`,
    )
    .join("");
  return `<ul class="collist">${rows}</ul><button type="button" class="colreset" data-col-reset>Reset columns</button><button type="button" class="colreset" data-col-done>Done</button>`;
}

/** The button and its (closed) list, for the table's heading. */
export function columnsButtonHtml() {
  return `<span class="colsw"><button type="button" class="chip columns-btn" data-columns-btn aria-expanded="false" aria-haspopup="true">Columns</button><div class="colpop" data-columns-pop hidden></div></span>`;
}

/** The columns a narrow screen (a portrait iPad, 900px wide or less) starts without, so the table fits its width with no sideways scroll
 *  (Adam 12-24, iPad round 3); each comes back from Columns, and a narrow screen keeps its own choices apart from the desktop's. */
export const NARROW_OFF = Object.freeze(["thumbs", "min_pct", "max_pct", "tgMed", "tgNuke", "tgP3x", "tgP4x", "tags"]);
const NARROW_QUERY = "(max-width: 900px)";

/** Whether the page is on a narrow screen now; false with no window (a test) or no matchMedia. */
export function narrowScreen() {
  try {
    return typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia(NARROW_QUERY).matches
      : false;
  } catch {
    return false; // a browser that cannot answer the query keeps the desktop's columns
  }
}

/** The columns an upright phone's two-line rows never draw (list-look.css), so its Columns list does not offer them. */
const PHONE_NEVER = Object.freeze([...NARROW_OFF, "captain", "cpt_min_pct", "cpt_max_pct"]);

/** `available` less what a phone cannot draw, on a phone; unchanged elsewhere. */
function phoneListed(defs, available) {
  const phone = typeof window !== "undefined" && window.matchMedia?.("(max-width: 599px)").matches;
  if (!phone) return available;
  return new Set(defs.map((c) => c.key).filter((k) => !PHONE_NEVER.includes(k) && (!available || available.has(k))));
}

/** A state with the narrow screen's columns left out (only those the list has). */
export const withNarrowOff = (defs, st) => ({
  ...st,
  hidden: [...new Set([...st.hidden, ...NARROW_OFF.filter((k) => defs.some((c) => c.key === k))])],
});

const storeKey = (scope, narrow = false) => `nfldfs.columns.${scope}${narrow ? ".narrow" : ""}`;

/** The browser's storage, or null: reading `window.localStorage` itself throws when storage is blocked, so it is read inside the try. */
function browserStorage() {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null; // blocked storage: the choice holds for this page view only
  }
}

/** Reads the remembered state for `scope` (the browser's storage; none or unreadable gives the standard's). `storage` is for tests; left out, the browser's is read inside the try.
 *  On a narrow screen (`narrow`) its own remembered state is read; with none yet, the desktop's (or the standard's) minus NARROW_OFF. */
export function loadColumns(defs, scope, storage, narrow = narrowScreen()) {
  try {
    const store = storage === undefined ? browserStorage() : storage;
    const read = (key) => {
      const text = store?.getItem(key);
      if (typeof text === "string" && !columnsReadable(text)) noteUnreadable("Column choices", key); // a value is there but unusable: named at the page's foot
      return text;
    };
    if (narrow) {
      const own = read(storeKey(scope, true));
      if (typeof own === "string" && columnsReadable(own)) return parseColumns(defs, own);
      return withNarrowOff(defs, parseColumns(defs, read(storeKey(scope))));
    }
    return parseColumns(defs, read(storeKey(scope)));
  } catch {
    return narrow ? withNarrowOff(defs, defaultColumns(defs)) : defaultColumns(defs); // storage can throw (private browsing)
  }
}

/** Whether stored text is a column state (JSON with an order list); anything else is damage. */
function columnsReadable(text) {
  try {
    const p = JSON.parse(text);
    return p !== null && typeof p === "object" && Array.isArray(p.order);
  } catch {
    return false;
  }
}

function saveColumns(scope, st, storage, narrow = narrowScreen()) {
  try {
    const key = storeKey(scope, narrow);
    if (st === null) storage?.removeItem(key);
    else storage?.setItem(key, JSON.stringify(st));
    clearUnreadable(key); // saved again: the damaged copy is replaced
  } catch {
    // Storage unavailable: the choice holds for this page view only.
  }
}

const openScopes = new Set(); // a redraw of the panel keeps an open list open

/**
 * Wires the Columns button and list under `root` (called after each draw). `defs`, `scope`: the column set and its remembered place;
 * `onChange(state)` redraws the table. Dragging moves a column on the drop only (a redraw during a drag would end it); the up and down
 * arrow keys move the focused handle too. Returns nothing; the state is read again from storage by the next draw's loadColumns.
 */
export function wireColumns(root, { defs, scope, onChange, storage = browserStorage(), available = null }) {
  const btn = root.querySelector?.("[data-columns-btn]");
  const pop = root.querySelector?.("[data-columns-pop]");
  if (
    !btn ||
    !pop ||
    typeof document === "undefined" ||
    typeof document.addEventListener !== "function" ||
    typeof btn.closest !== "function"
  )
    return; // no page behind it (a test's stand-in container)
  let st = loadColumns(defs, scope, storage);
  let dragging = null;
  const draw = () => {
    pop.innerHTML = columnsListHtml(defs, st, phoneListed(defs, available?.() ?? null));
  }; // `available()`: the columns the board can show now (classic: no TwoGun columns on a board with no TwoGun figures)
  const fit = () => {
    // the list never runs past the window's bottom: it is capped to the room below its top and scrolls inside
    if (!pop.style || typeof pop.getBoundingClientRect !== "function") return; // a test's stand-in list has no layout
    pop.style.maxHeight = "";
    pop.style.top = "";
    pop.style.bottom = "";
    const box = pop.getBoundingClientRect();
    let room = Math.floor(window.innerHeight - box.top - remPx(8));
    // By touch, a button low on the screen opens its list upward when more of it fits there.
    const above = Math.floor((btn.getBoundingClientRect?.().top ?? 0) - remPx(12));
    if (box.height > room && above > room && window.matchMedia?.("(pointer: coarse)").matches) {
      pop.style.top = "auto";
      pop.style.bottom = "calc(100% + 0.25rem)";
      room = above;
    }
    if (room > 0) {
      pop.style.maxHeight = `${Math.max(room, remPx(120))}px`;
      pop.style.overflowY = "auto";
    }
  };
  const open = () => {
    draw();
    pop.hidden = false;
    btn.setAttribute("aria-expanded", "true");
    openScopes.add(scope);
    fit();
  };
  const close = () => {
    pop.hidden = true;
    btn.setAttribute("aria-expanded", "false");
    openScopes.delete(scope);
  };
  const set = (next, saved = next) => {
    st = next;
    saveColumns(scope, saved, storage);
    draw();
    onChange(st);
  };
  if (openScopes.has(scope)) open();
  btn.addEventListener("click", () => (pop.hidden ? open() : close()));
  const outside = (e) => {
    if (!btn.isConnected) return document.removeEventListener("click", outside); // the draw that made this button has been replaced
    if (e.target?.isConnected === false) return; // a click on something its own handler already replaced (Reset columns redraws the list) is not a click outside
    if (!pop.hidden && !e.composedPath().includes(btn.closest(".colsw"))) close();
  };
  document.addEventListener("click", outside);
  pop.addEventListener("change", (e) => {
    const k = e.target.dataset?.colTick;
    if (k) set(toggleColumn(defs, st, k));
  });
  pop.addEventListener("click", (e) => {
    if (e.target.closest?.("[data-col-done]")) return close();
    if (e.target.closest?.("[data-col-reset]"))
      set(narrowScreen() ? withNarrowOff(defs, defaultColumns(defs)) : defaultColumns(defs), null);
  });
  const clearOver = () => pop.querySelectorAll(".colrow.over").forEach((r) => r.classList.remove("over", "down"));
  pop.addEventListener("dragstart", (e) => {
    const k = e.target.dataset?.colHandle;
    if (!k) return e.preventDefault();
    dragging = k;
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", k);
  });
  pop.addEventListener("dragover", (e) => {
    const row = e.target.closest?.(".colrow");
    if (!dragging || !row) return;
    e.preventDefault();
    clearOver();
    const edge = dropEdge(st, dragging, row.dataset.col);
    if (edge) row.classList.add("over", ...(edge === "bottom" ? ["down"] : []));
  });
  pop.addEventListener("drop", (e) => {
    const row = e.target.closest?.(".colrow");
    if (!dragging || !row) return;
    e.preventDefault();
    const k = dragging;
    dragging = null;
    clearOver();
    set(moveColumn(st, k, row.dataset.col));
  });
  pop.addEventListener("dragend", () => {
    dragging = null;
    clearOver();
  });
  pop.addEventListener("keydown", (e) => {
    const k = e.target.dataset?.colHandle;
    if (!k || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
    e.preventDefault();
    const avail = available?.() ?? null;
    const list = avail ? st.order.filter((x) => avail.has(x)) : st.order; // the neighbour is the one he sees
    const next = list[list.indexOf(k) + (e.key === "ArrowUp" ? -1 : 1)];
    if (next) {
      set(moveColumn(st, k, next));
      // The redraw may have replaced this whole panel (classic's), so `pop` can be the detached old list: the handle is found again in the document.
      const handle =
        (typeof document.querySelector === "function"
          ? document.querySelector(`[data-columns-pop]:not([hidden]) [data-col-handle="${k}"]`)
          : null) ?? pop.querySelector(`[data-col-handle="${k}"]`);
      handle?.focus({ preventScroll: true });
    }
  });
  // On the document: a tapped button or a redrawn list leaves the focus outside the Columns box, where its own keys never arrive.
  const escape = (e) => {
    if (!btn.isConnected) return document.removeEventListener("keydown", escape);
    if (e.key === "Escape" && !pop.hidden) {
      e.stopPropagation();
      close();
      btn.focus();
    }
  };
  document.addEventListener("keydown", escape);
}
