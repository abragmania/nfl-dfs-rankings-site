// The Showdown GPP hint (Adam 12:55 PM 12-24: "dont prevent me from building lineups you dont consider optimal, just dont spit
// them out yourself, and have a way of telling me -- you can be more optimal while still being unique"). On a GPP lineup Adam
// has (the working lineup once all six seats are filled, and each GPP saved card on the Lineups tab), one quiet line: the best
// lineup of the same shape that projects higher and is under the Max copies dial ("Same shape, +4.2 pts, 2.1 copies · Load"),
// from POST .../lineup/gpp-hint (server/showdown/gpp-hint.js). It only tells: Load is his click, through the page's own Load.
// Shown only while GPP build mode is switched on with readable dials (its Max copies is the limit), on the GPP tab, on the live
// app: never on the public site (desktop only), in sample mode or for a Cash lineup.
// One request per lineup and board: answers are kept by the lineup, the board build and the dials, so a redraw asks nothing;
// the working lineup asks when it fills, a card when it comes into view; one request is out at a time.
import { escapeHtml } from "../format.js?v=496b8f29aa";
import { isSampleMode } from "../api.js?v=496b8f29aa";
import { postShowdownGppHint } from "./api.js?v=496b8f29aa";
import { optimizerState, optimizerLive } from "./optimizer.js?v=496b8f29aa";
import { parseGppCopies, teamLimitsOf, teamLimitProblem } from "./optimizer-state.js?v=496b8f29aa";
import { copiesText } from "./field-explain.js?v=496b8f29aa";
import { requestFailureText } from "./read-json.js?v=496b8f29aa";
import { confirmHtml, anchorHtml, REPLACE_QUESTION } from "../confirm-inline.js?v=496b8f29aa";
import { lineupModeOf } from "../lineup-cash.js?v=496b8f29aa";
import { requestStacks, stacksProblem } from "./stacks-view.js?v=496b8f29aa";
import { requestRules } from "./rules-view.js?v=496b8f29aa"; // the GPP tab's group limits and if-then rules (Adam 8:22 PM 12-24)

const KEEP = 300; // answers kept; the oldest go first past this
const entries = new Map(); // sig -> entry { id, sig, key, body, status: "idle"|"loading"|"ok"|"error", data, message, place }
const byId = new Map(); // id -> entry
let nextId = 1;
const queue = [];
let inFlight = false;

const findRow = (board, id) =>
  (board?.rows ?? []).find((r) => String(r.id) === String(id)) ??
  (board?.rows ?? []).find((r) => r.cptId != null && r.cptId !== "" && String(r.cptId) === String(id));

/** True on the live app (not the site, not sample mode). */
function hintAllowed() {
  if (typeof window === "undefined") return false;
  if (isSampleMode()) return false;
  return optimizerLive();
}

/** The GPP tab's dials when the hint may show: { maxCopies (null: no limit), excludes, no, includes, locks, state (the GPP tab's settings, whose
 *  team limits the hint keeps: hintBody) }, or null (build mode off, a bad dial). */
export function hintDials(ks) {
  const g = ks?.gpp;
  if (!g?.gppOn) return null;
  const maxCopies = parseGppCopies(g.gppCopies);
  if (Number.isNaN(maxCopies)) return null;
  // A stack box out of range gives no hint, as a bad dial does: a suggestion without the stacks would break them.
  if (stacksProblem(g.stacks)) return null;
  return {
    maxCopies,
    excludes: [...(g.excludes ?? [])].map(String),
    no: [...(g.no ?? [])].map(String), // the GPP tab's NO men: the server leaves them out of a suggestion as Build does
    includes: [...(g.includes ?? [])].map(String), // so an included NO man is kept, as Build keeps him
    locks: [...(g.locks ?? [])].map(String),
    stacks: requestStacks(g.stacks), // the GPP tab's stacks, kept by a suggestion; null while none is on
    rules: requestRules(g), // the GPP tab's group limits and if-then rules, kept by a suggestion; null while none is on (Adam 8:22 PM 12-24)
    state: g,
  };
}

/**
 * The hint body for six men by their board row ids (or Captain ids) and the dials: { cpt, flex, locks, excludes, maxCopies },
 * or null when a man is off the board or the Captain has no Captain id. `locked`: true sends the dials' locks that sit in
 * this lineup in the same seat (the working lineup's); a saved card sends none.
 */
export function hintBody(board, cptId, flexIds, dials, locked = false) {
  if (!dials || !cptId || !Array.isArray(flexIds) || flexIds.length !== 5) return null;
  const cptRow = findRow(board, cptId);
  if (!cptRow || cptRow.cptId == null || cptRow.cptId === "") return null;
  const flex = [];
  for (const id of flexIds) {
    const row = id == null ? null : findRow(board, id);
    if (!row) return null;
    flex.push(String(row.id));
  }
  const cpt = String(cptRow.cptId);
  const mine = new Set([cpt, ...flex]);
  // The GPP tab's team limits hold in a suggestion (sent only when a team has one); limits no lineup could keep give no hint, as a bad dial does.
  if (dials.state && teamLimitProblem(dials.state, board)) return null;
  const teamLimits = dials.state ? teamLimitsOf(dials.state, board) : null;
  return {
    cpt,
    flex,
    locks: locked ? dials.locks.filter((id) => mine.has(id)) : [],
    excludes: dials.excludes,
    ...(dials.no?.length ? { no: dials.no } : {}),
    ...(dials.no?.length && dials.includes?.length ? { includes: dials.includes } : {}),
    maxCopies: dials.maxCopies,
    ...(teamLimits ? { teamLimits } : {}),
    ...(dials.stacks ? { stacks: dials.stacks } : {}),
    ...(dials.rules ? { lineupRules: dials.rules } : {}),
  };
}

/** The line's words for an answer: "GPP hint: same shape, +4.2 pts, 2.1 copies"; null without a hint. Led by GPP so it is
 *  never read as a Cash figure (Adam 1:34 PM 12-24). */
export function hintWords(data) {
  const h = data?.hint;
  if (!h || typeof h.gain !== "number") return null;
  const copies = copiesText(h.copies);
  // A rule's raise or cut changed the suggestion: its gain is on the raised totals, so the line says which rules (Adam 8:22 PM 12-24).
  const raised =
    Array.isArray(h.boost?.rules) && h.boost.rules.length
      ? `, raised by ${h.boost.rules.map((r) => `"${r}"`).join(", ")}`
      : "";
  return `GPP hint: same shape, +${h.gain.toFixed(1)} pts${raised}, ${copies === null ? "copies unknown" : `${copies} ${copies === "1" ? "copy" : "copies"}`}`;
}

function entryFor(key, board, body, place) {
  const sig = JSON.stringify([key, board?.generatedAt ?? null, board?.figures?.key ?? null, body]);
  let e = entries.get(sig);
  if (!e) {
    e = { id: `h${nextId++}`, sig, key, body, status: "idle", data: null, message: null, place };
    entries.set(sig, e);
    byId.set(e.id, e);
    while (entries.size > KEEP) {
      const [oldSig, old] = entries.entries().next().value;
      entries.delete(oldSig);
      byId.delete(old.id);
    }
  }
  return e;
}

function pump() {
  if (inFlight || !queue.length) return;
  const e = queue.shift();
  inFlight = true;
  postShowdownGppHint(e.key, e.body)
    .then((data) => {
      if (!data || typeof data !== "object") return fail(e, "The server's answer could not be read.");
      if (data.error || data.ok === false) return fail(e, data.error?.message || "The server refused the request.");
      e.status = "ok";
      e.data = data;
    })
    .catch((err) => fail(e, requestFailureText(err)))
    .finally(() => {
      inFlight = false;
      repaintEntry(e);
      pump();
    });
}

function fail(e, message) {
  e.status = "error";
  e.message = message;
}

function start(e) {
  if (e.status !== "idle") return;
  e.status = "loading";
  queue.push(e);
  pump();
}

/** The line inside a hint holder: the hint with its Load (and the replace question beside it when open), the reason on the
 *  working lineup only, an error said plainly; nothing while it is out or for a card with no hint. */
function innerHtml(e, place, confirm) {
  if (e.status === "error") return `<span class="sd-gpp-hint-error">GPP hint: ${escapeHtml(e.message ?? "")}</span>`;
  if (e.status !== "ok") return "";
  const words = hintWords(e.data);
  if (!words) return place === "wk" && e.data?.reason ? `GPP hint: ${escapeHtml(e.data.reason)}` : "";
  const key = `load:hint:${e.id}`;
  const btn = `<button type="button" class="sd-gpp-hint-load" data-action="sd-hint-load" data-hint="${escapeHtml(e.id)}">Load</button>`;
  return `${escapeHtml(words)} · ${anchorHtml(btn, confirm === key ? confirmHtml(REPLACE_QUESTION, { data: key }) : "", { align: "left" })}`;
}

function holderHtml(e, place, confirm) {
  return `<div class="sd-gpp-hint" data-hint-id="${escapeHtml(e.id)}" data-hint-place="${place}">${innerHtml(e, place, confirm)}</div>`;
}

/** An answer landed: every holder of this entry on the page is filled in place (no panel redraw, so a typed name survives). */
function repaintEntry(e) {
  if (typeof document === "undefined") return;
  document.querySelectorAll(`[data-hint-id="${e.id}"]`).forEach((el) => {
    el.innerHTML = innerHtml(e, el.dataset.hintPlace, null);
  });
}

/** True when a hint asked with request `body` no longer fits the tab settings `ks`: no hint applies now (a bad dial or stack box)
 *  or its stacks are not the GPP tab's stacks now. Pure. */
export function hintStale(body, ks) {
  const dials = hintDials(ks);
  if (!dials || !body) return true;
  return (
    JSON.stringify(body.stacks ?? null) !== JSON.stringify(dials.stacks ?? null) ||
    JSON.stringify(body.lineupRules ?? null) !== JSON.stringify(dials.rules ?? null)
  );
}

/** The GPP tab's stacks changed with no redraw (stacks-view.js wireStacks): every hint line on the page asked under other stacks,
 *  or under stacks that can no longer be read, is emptied in place, so no Load is left that would break the new ones; the next
 *  draw asks again under the new stacks. */
export function clearStaleHints() {
  if (typeof document === "undefined") return;
  const ks = optimizerState().ks;
  document.querySelectorAll("[data-hint-id]").forEach((el) => {
    if (!hintStale(byId.get(el.dataset.hintId)?.body, ks)) return;
    el.innerHTML = "";
    el.removeAttribute("data-hint-id"); // an answer still out for the old stacks does not fill it back in
  });
}

/** The working lineup's hint holder (GPP tab, six seats filled, build mode on); asks once for a new lineup. `seats`: { cpt, flex }
 *  as seats.js keeps them ({ id } each, board row ids). "" when no hint applies. */
export function workingHintHtml(key, board, seats, confirm = null) {
  if (!hintAllowed()) return "";
  const ks = optimizerState().ks;
  if (ks?.mode !== "gpp") return "";
  const body = hintBody(
    board,
    seats?.cpt?.id,
    (seats?.flex ?? []).map((s) => s?.id),
    hintDials(ks),
    true,
  );
  if (!body) return "";
  const e = entryFor(key, board, body, "wk");
  start(e);
  return holderHtml(e, "wk", confirm);
}

/** A saved card's hint holder (a GPP lineup of six on the board, build mode on); asked for once the card comes into view
 *  (observeHints). "" when no hint applies. */
export function cardHintHtml(key, board, lineup, confirm = null) {
  if (!hintAllowed() || lineupModeOf(lineup) === "cash") return "";
  const slots = lineup?.slots ?? [];
  const cpt = slots.find((s) => String(s.slot ?? "").toUpperCase() === "CPT");
  const flex = slots.filter((s) => s !== cpt).map((s) => s.playerId);
  const body = hintBody(board, cpt?.playerId, flex, hintDials(optimizerState().ks), false);
  if (!body) return "";
  const e = entryFor(key, board, body, "card");
  return holderHtml(e, "card", confirm);
}

/** The cards' holders under `root` ask for their hint as they come into view (all at once where the browser has no observer). */
export function observeHints(root) {
  const idle = [...(root?.querySelectorAll?.("[data-hint-place='card']") ?? [])].filter(
    (el) => byId.get(el.dataset.hintId)?.status === "idle",
  );
  if (!idle.length) return;
  if (typeof IntersectionObserver !== "function") {
    for (const el of idle) start(byId.get(el.dataset.hintId));
    return;
  }
  const io = new IntersectionObserver((seen) => {
    for (const s of seen) {
      if (!s.isIntersecting) continue;
      io.unobserve(s.target);
      const e = byId.get(s.target.dataset.hintId);
      if (e) start(e);
    }
  });
  for (const el of idle) io.observe(el);
}

/** The suggestion of hint `id` as a lineup the page's Load reads ({ name, slots: [{ slot, playerId, personId }] }) and where it
 *  was shown ("wk" or "card"), or null when the answer is gone or had none. */
export function hintLineup(id) {
  const e = byId.get(id);
  const h = e?.status === "ok" ? e.data?.hint : null;
  if (!h) return null;
  return {
    place: e.place,
    lineup: {
      name: "the same-shape lineup",
      slots: h.slots.map((s) => ({ slot: s.slot, playerId: s.id, personId: s.personId })),
    },
  };
}

let loadWired = false;
/** A click on any hint's Load calls `fn(id)` (one listener for the page: the lines are filled in place, so they carry no wiring). */
export function onHintLoad(fn) {
  if (loadWired || typeof document === "undefined" || typeof document.addEventListener !== "function") return;
  loadWired = true;
  document.addEventListener("click", (ev) => {
    const btn = ev.target?.closest?.("[data-action='sd-hint-load']");
    if (btn) fn(btn.dataset.hint);
  });
}
