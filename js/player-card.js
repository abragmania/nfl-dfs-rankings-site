// The player card popup (D6 amended 2026-10-18): a click on a player's NAME on any list opens his card, built from
// NFLDepthCharts' published files by GET /api/player-card/<id>. One delegated click handler on the document, so the
// lists need no wiring of their own and survive every re-render. Every name opens it, the exposure tables' and the swaps' included
// (optimizer standard A7, 2026-11-03: the exposure tables' only-lineups-with filter is the small Filter button beside the name).
//
// The controller (createPlayerCardController) is DOM-free: it takes a `view` and the data calls as arguments, so
// tests/player-card-ui.test.mjs drives it with stand-ins. initPlayerCard builds the real dialog and wires the page.
import { getPlayerCard } from "./api.js?v=518e74c6fd";
import { cardHtml, initialsBadgeHtml } from "./player-card-body.js?v=518e74c6fd";
import { wireLimitBox, takeOpenLimit, restoreOpenLimit } from "./limit-box.js?v=518e74c6fd";
import { crossedNoteHtml } from "./limit-cross.js?v=518e74c6fd";

// What counts as a player's name: the Player cell of the Rankings, Favorites, Showdown and Optimizer-pool rows
// (.player-name, inside a <tr data-id>), the other lists' names (each inside an element carrying data-card-id), and
// Showdown's Projections and Ownership name cells (.pc-name; classic's use the shared .player-name).
// The slots', cards' and saved rows' names are all .opt-p-name (the one lineup row, A5); the old per-list slot-name classes are gone.
export const NAME_SELECTOR =
  ".player-name, .pc-name, .opt-p-name, .qbs-pname, .qbs-head-name, .qbs-name, .gm-name, .inj-name";
const INTERACTIVE = "button, a, input, select, textarea";

/** {id, name} of the player whose name `el` is (or sits inside), or null when it is not a name or has no id. */
export function cardTargetOf(el) {
  const hit = el?.closest?.(NAME_SELECTOR);
  if (!hit) return null;
  const inner = el.closest(INTERACTIVE);
  if (inner && inner !== hit && hit.contains(inner)) return null; // a button or link inside a name keeps its own job; a name that is itself a button (the look's row) opens the card
  const holder = hit.closest("[data-card-id]");
  const id = holder ? holder.dataset.cardId : hit.closest("tr[data-id]")?.dataset?.id;
  if (id == null || id === "") return null;
  const full = hit.querySelector?.(".nm-full");
  return { id: String(id), name: String((full ?? hit).textContent ?? "").trim() };
}

/**
 * Makes every name under `root` (or `root` itself) a keyboard stop that Enter opens: tabindex 0 and a button role (not on a
 * table cell, whose role stays). Run on the page at start and on everything a list draws afterwards. Returns how many it marked.
 */
export function markNames(root) {
  const els = [...(root.querySelectorAll?.(NAME_SELECTOR) ?? [])];
  if (root.matches?.(NAME_SELECTOR)) els.push(root);
  let n = 0;
  for (const el of els) {
    if (!cardTargetOf(el)) continue;
    el.setAttribute("tabindex", "0");
    el.setAttribute("aria-haspopup", "dialog");
    if (el.tagName?.toLowerCase() !== "td") el.setAttribute("role", "button");
    n++;
  }
  return n;
}

/**
 * The card's behaviour apart from the page. `getCard(id, sd)` answers the route's body; `findRow(id, sd)` is the list
 * row on screen (or null); `sdKey()` is the open showdown's key or null; `boardAsOf(sd)` is when that board was built;
 * `view` = { show(html, who), hide(), isShown() }.
 */
export function createPlayerCardController({
  getCard = getPlayerCard,
  findRow,
  sdKey = () => null,
  boardAsOf = () => null,
  boardOf = () => null,
  controls = null, // player-card-controls.js: the classic list's Lock, Exclude, Min % and Max %
  sdControls = null, // showdown/card-controls.js: the same four for a Showdown's FLEX and Captain
  view,
}) {
  let seq = 0;
  let card = null; // what is on the card, so a press on one of its controls draws it again
  const readControls = (who, sd) => (sd ? sdControls?.read(who.id, sd) : controls?.read(who.id)) ?? null;
  function draw() {
    const { who, sd } = card;
    const row = findRow(who.id, sd) ?? null;
    view.show(cardHtml({ ...card, row, controls: row ? readControls(who, sd) : null }), who);
  }
  async function open(target) {
    const mine = ++seq;
    const sd = sdKey() || null;
    const row = findRow(target.id, sd) ?? null;
    const asOf = boardAsOf(sd) ?? null;
    const board = boardOf(sd) ?? null; // the board the row came from: its sources and their as-of times name where the figures come from (A8)
    const who = { id: target.id, name: row?.name ?? target.name, team: row?.team ?? "", pos: row?.pos ?? "" };
    card = { who, sd, asOf, board, state: "loading" };
    draw();
    let result;
    try {
      const data = await getCard(target.id, sd);
      result =
        data && data.ok !== false
          ? { state: "ready", data }
          : { state: "error", message: data?.error?.message ?? "The player card could not be loaded." };
    } catch (e) {
      result = { state: "error", message: `Could not reach the app: ${e.message}` };
    }
    if (mine !== seq || !view.isShown()) return; // an answer for a card that was closed or replaced is dropped
    card = { ...card, ...result };
    draw();
  }
  return {
    /** A press on the card's Lock or Exclude: the list's own toggle, then the card drawn from the new state. */
    act(kind, seat) {
      if (!card) return;
      if (card.sd) sdControls?.[kind](card.who.id, card.sd, seat);
      else controls?.[kind](card.who.id);
      draw();
    },
    /** A Min % or Max % box closed with a good text. Only the Min-above-Max line changes: redrawing the card would swallow the press that closed the box. Answers the limits now held. */
    limit(field, text, seat) {
      if (!card) return null;
      if (card.sd) {
        sdControls?.limit(field, card.who.id, card.sd, seat, text);
        return readControls(card.who, card.sd)?.seats.find((s) => s.kind === seat) ?? null;
      }
      if (!controls) return null;
      controls.limit(field === "min" ? "playerMin" : "playerMax", card.who.id, text);
      return controls.read(card.who.id);
    },
    /** True when Enter or Space was pressed on a focused name (and the card is opening). */
    handleKey(event) {
      if (event?.key !== "Enter" && event?.key !== " ") return false;
      return this.handleClick(event);
    },
    /** True when the click was on a player's name (and the card is opening). */
    handleClick(event) {
      const target = cardTargetOf(event?.target);
      if (!target) return false;
      open(target).catch((e) => console.error("player card: could not draw the card", e));
      return true;
    },
    close() {
      seq++;
      view.hide();
    },
  };
}

// ---- the page ------------------------------------------------------------------------------------------------------
function buildView() {
  const backdrop = document.createElement("div");
  backdrop.className = "pc-backdrop";
  backdrop.id = "player-card";
  backdrop.hidden = true;
  backdrop.innerHTML = `<div class="pc-dialog" role="dialog" aria-modal="true" aria-labelledby="pc-title" tabindex="-1">
    <button type="button" class="pc-close" aria-label="Close player card" title="Close (Esc)">&times;</button>
    <div class="pc-content"></div>
  </div>`;
  document.body.appendChild(backdrop);
  const dialog = backdrop.querySelector(".pc-dialog");
  const content = backdrop.querySelector(".pc-content");
  const closeBtn = backdrop.querySelector(".pc-close");
  let whoNow = null;
  let returnTo = null; // the name that opened the card, and its player id for when a list redraw has replaced the element
  let returnId = null;
  // The older games stay open through a redraw of the same card, and close with it.
  content.addEventListener("click", (e) => {
    if (!e.target?.closest?.("[data-card-log]")) return;
    dialog.classList.add("pc-all");
    dialog.focus({ preventScroll: true });
  });
  // A photo that does not load becomes the initials badge (error does not bubble, so it is caught on the way down).
  content.addEventListener(
    "error",
    (e) => {
      if (e.target?.matches?.("img.pc-shot")) {
        const holder = document.createElement("span");
        holder.innerHTML = initialsBadgeHtml(whoNow);
        e.target.replaceWith(holder.firstElementChild);
      }
    },
    true,
  );
  return {
    backdrop,
    dialog,
    closeBtn,
    show(html, who) {
      whoNow = who;
      const wasShown = !backdrop.hidden;
      if (!wasShown) {
        dialog.classList.remove("pc-all");
        returnTo = document.activeElement;
        returnId = who?.id ?? null;
      }
      content.innerHTML = html;
      backdrop.hidden = false;
      document.body.classList.add("pc-open");
      // The dialog itself, not the ✕: a focus ring shows only once he tabs to a control.
      if (!wasShown) dialog.focus({ preventScroll: true });
    },
    hide() {
      backdrop.hidden = true;
      content.innerHTML = "";
      document.body.classList.remove("pc-open");
      const back =
        returnTo && returnTo !== document.body && document.contains(returnTo)
          ? returnTo
          : [...document.querySelectorAll(NAME_SELECTOR)].find((el) => cardTargetOf(el)?.id === returnId);
      back?.focus({ preventScroll: true });
      returnTo = null;
      returnId = null;
    },
    isShown: () => !backdrop.hidden,
  };
}

/** The view whose every draw wires the card's Min % and Max % boxes as the pool's are (limit-box.js: Enter or a click away saves, Esc cancels), an open box carried across a redraw. */
function withLimitBoxes(view, parse, save) {
  return {
    ...view,
    show(html, who) {
      const carry = takeOpenLimit();
      view.show(html, who);
      for (const el of view.dialog.querySelectorAll(".pc-limit")) {
        const field = el.dataset.cardLimit;
        const seat = el.dataset.cardSeat; // a Showdown's "flex" or "cpt"; none on classic
        let now = null; // the state after the save
        wireLimitBox(el, {
          // the row box's own, so a refused text is one refusal in both places
          selector: seat
            ? `[data-sd-cap="${el.dataset.sdCap}"][data-id="${el.dataset.id}"]`
            : `[data-player-${field}="${who.id}"]`,
          refusalText: (typed) =>
            `${who.name}'s ${field === "max" ? "Max %" : "Min %"}${seat ? ` (${seat === "cpt" ? "Captain" : "FLEX"})` : ""} was not saved: "${String(typed).trim()}" is not a percent from 0 to 100, so his old limit stays. Fix the box or clear it.`,
          doc: document,
          parse,
          save: (text) => {
            now = save(field, text, seat);
          },
          afterSave: () => {
            const note = el.closest(".pc-controls")?.querySelector(".pc-limit-note");
            // A locked man's limits are ignored, so they never clash.
            if (note && now) note.innerHTML = (now.held ?? now.locked) ? "" : crossedNoteHtml(now.min, now.max, parse);
          },
        });
        el.addEventListener("keydown", (e) => {
          if (e.key === "Escape") e.stopPropagation();
        });
      }
      restoreOpenLimit(view.dialog, carry);
    },
  };
}

let wired = false;

/** Builds the dialog once and wires the page: the delegated name click, the backdrop and × to close, Esc, and Tab kept inside. */
export function initPlayerCard({ findRow, sdKey, boardAsOf, boardOf, controls = null, sdControls = null }) {
  if (wired) return;
  wired = true;
  const view = buildView();
  const controller = createPlayerCardController({
    findRow,
    sdKey,
    boardAsOf,
    boardOf,
    controls,
    sdControls,
    view: controls
      ? withLimitBoxes(view, controls.parse, (field, text, seat) => controller.limit(field, text, seat))
      : view,
  });
  if (controls) {
    view.dialog.addEventListener("click", (e) => {
      const pressed = e.target.closest?.("[data-card-act]")?.dataset;
      if (!pressed) return;
      const { cardAct: act, cardSeat: seat } = pressed;
      controller.act(act, seat);
      const again = seat ? `[data-card-seat="${seat}"]` : "";
      view.dialog.querySelector(`[data-card-act="${act}"]${again}`)?.focus({ preventScroll: true });
    });
  }
  // Names are keyboard stops: marked now, and again on whatever a list draws later (innerHTML redraws add new nodes).
  markNames(document.body);
  new MutationObserver((records) => {
    for (const r of records) for (const node of r.addedNodes) if (node.nodeType === 1) markNames(node);
  }).observe(document.body, { childList: true, subtree: true });
  document.addEventListener("keydown", (e) => {
    if (!view.isShown() && controller.handleKey(e)) e.preventDefault();
  });
  document.addEventListener("click", (e) => {
    if (view.dialog.contains(e.target)) return;
    controller.handleClick(e);
  });
  view.backdrop.addEventListener("click", (e) => {
    if (e.target === view.backdrop) controller.close();
  });
  view.closeBtn.addEventListener("click", () => controller.close());
  // Capture phase, and stopped: expand.js listens for Escape on the document too and must not also minimize a table.
  document.addEventListener(
    "keydown",
    (e) => {
      if (!view.isShown()) return;
      if (e.key === "Escape" && e.target?.matches?.(".pc-limit")) return; // the box's own Esc puts its old text back (limit-box.js)
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        controller.close();
      } else if (e.key === "Tab") {
        const stops = [...view.dialog.querySelectorAll("button:not([disabled]), a[href], input, summary")].filter(
          (el) => el.tagName === "SUMMARY" || !el.closest?.("details:not([open])"),
        );
        if (!stops.length) return;
        const first = stops[0];
        const last = stops[stops.length - 1];
        const atStart = document.activeElement === first || document.activeElement === view.dialog;
        if (e.shiftKey && (atStart || !view.dialog.contains(document.activeElement))) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    },
    true,
  );
}
