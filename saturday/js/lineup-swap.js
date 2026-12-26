// A classic card's swap list (upgrade C item L1, Adam 2:48 PM 12-24): the swap button on every seat of a built or saved card opens, under that seat, the
// five best legal replacements the server lists (server/lineup/swap-list.js, POST /api/lineup/swaps), each with its salary and projection change, and a
// Pick that replaces the man on that card (look-lineups.js says what a pick does: a built card changes on the page, a saved one saves through PUT).
// One list is open at a time; its state is page-only and goes when the card or the board it was asked on goes. What the server passed over is counted
// at the list's foot (G62). Markup and the request only: look-lineups.js hands in what to send and what a pick does.
import { escapeHtml, money, dec1 } from "./format.js?v=4680a7ae71";
import { postLineupSwaps } from "./api.js?v=4680a7ae71";
import { logo } from "./look-row.js?v=4680a7ae71";

/** The open list: `key` "n:<card uid>" (a built card) or "s:<saved id>", `seat` 0-8, then loading, the answer or the error; `asked` the request's own stamp. */
export const swapState = {
  key: null,
  seat: null,
  loading: false,
  answer: null,
  error: null,
  asked: 0,
  picking: false,
  pickError: null,
};

export const isSwapOpen = (key, seat) => swapState.key === key && swapState.seat === seat;

/** Closes the list. */
export function closeSwap() {
  Object.assign(swapState, {
    key: null,
    seat: null,
    loading: false,
    answer: null,
    error: null,
    picking: false,
    pickError: null,
  });
}

const ARROWS = `<svg width="12" height="12" style="width:0.75rem;height:0.75rem" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><path d="M4 8h13l-3-3M20 16H7l3 3"/></svg>`;

/** A seat's swap button. `locked`: the man is locked in the Optimizer (or padlocked by the build), so his seat is not swapped; `busy`: the card is saving. */
export function swapButtonHtml(key, seat, { locked = false, busy = false, name = "" } = {}) {
  const open = isSwapOpen(key, seat);
  const title = locked
    ? `${name || "He"} is locked in the Optimizer, so his seat is not swapped`
    : `Swap ${name || "this man"}: the five best legal replacements`;
  return `<button type="button" class="swp${open ? " on" : ""}" data-action="lt-swap" data-swap-key="${escapeHtml(key)}" data-swap-seat="${seat}" title="${escapeHtml(title)}" aria-label="${escapeHtml(title)}" aria-expanded="${open}"${locked || busy ? " disabled" : ""}>${ARROWS}</button>`;
}

const signedMoney = (v) =>
  v === null || v === undefined ? "—" : v === 0 ? "$0" : `${v > 0 ? "+" : "−"}${money(Math.abs(v))}`;
const signedPts = (v) =>
  v === null || v === undefined ? "—" : v === 0 ? "0.0" : `${v > 0 ? "+" : "−"}${dec1(Math.abs(v))}`;

/** The open list's markup under seat `seat` of card `key`, or "" when it is not open there. */
export function swapListHtml(key, seat) {
  if (!isSwapOpen(key, seat)) return "";
  const close = `<button type="button" class="sm" data-action="lt-swap-close">Close</button>`;
  if (swapState.loading)
    return `<div class="swl" role="region" aria-label="Swaps"><div class="swh"><span>Finding the best swaps…</span>${close}</div></div>`;
  if (swapState.error)
    return `<div class="swl" role="region" aria-label="Swaps"><div class="swh"><span class="swbad">${escapeHtml(swapState.error)}</span>${close}</div></div>`;
  const a = swapState.answer;
  if (!a) return "";
  const outName = a.out?.name ?? "this man";
  const rows = (a.offers ?? [])
    .map((o) => {
      const sal = o.salaryChange;
      const pts = o.projChange;
      return `<div class="swr"><span class="swn">${logo(o.team)}<button type="button" class="pn player-name" data-card-id="${escapeHtml(o.id)}" title="Open ${escapeHtml(o.name)}'s card">${escapeHtml(o.name)}</button><span class="slt">${escapeHtml(o.pos ?? "")}</span></span><span class="sws" title="Salary ${escapeHtml(money(o.salary))}; the lineup's salary after: ${escapeHtml(money(o.salaryAfter))}">${escapeHtml(money(o.salary))} <em class="${sal > 0 ? "up" : sal < 0 ? "dn" : ""}">${escapeHtml(signedMoney(sal))}</em></span><span class="swp2" title="Projection ${escapeHtml(dec1(o.proj) ?? "—")}${o.projAfter == null ? "" : `; the lineup's projection after: ${escapeHtml(dec1(o.projAfter))}`}">${escapeHtml(dec1(o.proj) ?? "—")} <em class="${pts > 0 ? "up" : pts < 0 ? "dn" : ""}">${escapeHtml(signedPts(pts))}</em></span><button type="button" class="sm" data-action="lt-swap-pick" data-swap-id="${escapeHtml(o.id)}"${swapState.picking ? " disabled" : ""}>Pick</button></div>`;
    })
    .join("");
  const passed = (a.skipped ?? []).map((s) => `${s.count} ${s.words}`).join(", ");
  const more = Math.max(0, (a.passed ?? 0) - (a.offers ?? []).length);
  const foot = [
    more ? `${more} more legal swap${more === 1 ? "" : "s"} not shown` : "",
    passed ? `Passed over: ${passed}` : "",
  ]
    .filter(Boolean)
    .join(". ");
  return `<div class="swl" role="region" aria-label="Swaps for ${escapeHtml(outName)}"><div class="swh"><span>Swap <b>${escapeHtml(outName)}</b>${(a.offers ?? []).length ? "" : ": no legal replacement"}</span>${close}</div>${rows}${swapState.pickError ? `<div class="swbad">${escapeHtml(swapState.pickError)}</div>` : ""}${foot ? `<div class="swf">${escapeHtml(foot)}.</div>` : ""}</div>`;
}

/**
 * Wires the swap buttons, Close and Pick under `container`. `ctx`: {bodyFor(key, seat) (the request body, or null when the card is gone), pick(key, seat,
 * offer) (async; a sentence when the pick did not hold, else nothing), redraw()}. A second click on an open seat's button closes it; an answer for a list
 * no longer open is dropped.
 */
export function wireSwaps(container, ctx) {
  container.querySelectorAll("[data-action='lt-swap']").forEach((btn) =>
    btn.addEventListener("click", async () => {
      const key = btn.dataset.swapKey;
      const seat = Number(btn.dataset.swapSeat);
      if (isSwapOpen(key, seat)) {
        closeSwap();
        return ctx.redraw();
      }
      const body = ctx.bodyFor(key, seat);
      closeSwap();
      if (!body) return ctx.redraw();
      const asked = ++swapState.asked;
      Object.assign(swapState, { key, seat, loading: true });
      ctx.redraw();
      let data = null;
      let failure = null;
      try {
        data = await postLineupSwaps(body);
      } catch (e) {
        failure = `Could not reach the server: ${e.message}`;
      }
      if (swapState.asked !== asked || !isSwapOpen(key, seat)) return; // another list was opened, or this one closed
      swapState.loading = false;
      if (failure || !data || data.ok === false)
        swapState.error = failure ?? data?.error?.message ?? "Could not list the swaps.";
      else swapState.answer = data;
      ctx.redraw();
    }),
  );
  container.querySelectorAll("[data-action='lt-swap-close']").forEach((btn) =>
    btn.addEventListener("click", () => {
      closeSwap();
      ctx.redraw();
    }),
  );
  container.querySelectorAll("[data-action='lt-swap-pick']").forEach((btn) =>
    btn.addEventListener("click", async () => {
      const offer = (swapState.answer?.offers ?? []).find((o) => o.id === btn.dataset.swapId);
      if (!offer || swapState.picking) return;
      const { key, seat } = swapState;
      swapState.picking = true;
      swapState.pickError = null;
      ctx.redraw();
      let problem = null;
      try {
        problem = await ctx.pick(key, seat, offer);
      } catch (e) {
        problem = `The swap did not happen: ${e.message}`;
      }
      if (!isSwapOpen(key, seat)) return;
      swapState.picking = false;
      if (problem) swapState.pickError = problem;
      else closeSwap();
      ctx.redraw();
    }),
  );
}
