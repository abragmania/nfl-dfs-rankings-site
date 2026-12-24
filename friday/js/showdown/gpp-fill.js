// GPP fill the rest (Adam 1:30 PM 12-24: "I could start with a shape... CPTN X + Flex Y and Flex Z and you could figure out
// what's +EV from there... not backtest +EV rather the right combination of optimal and unique"; "show the declining and
// increasing (in separate directions) tradeoffs of each"). On the GPP tab, once he has locked one to five seats, the working
// lineup carries a "Fill the rest" button; its answer (POST .../lineup/gpp-fill, server/showdown/gpp-fill.js) is drawn in the
// right-hand column directly under the working lineup, as NBA's "Suggested finishes" column is (Adam 12-24: the full-width
// cards were "spread out too wide... not attractive, not that helpful, not that intuitive... look to NBA for visual
// inspiration"): compact cards stacked from the highest-projected finish down to the most unique one within the Within % dial,
// each a title line (points given up in red, copies in green), a two-way bar (points lost to the left of a centre tick,
// uniqueness to the right) and one wrapped line of only the men the finish adds; his locked men are named once in the heading.
// The top card is outlined in amber like NBA's "Best fit" (it is only the top projection; no other judgement is made). Hovering
// or focusing a card previews its men, ghosted, in the working lineup's empty seats; Load commits it.
// Every word says GPP (Adam 1:34 PM 12-24: "CLEARLY labeled under GPP so there's no confusion").
// Shown only on the GPP tab, on the live app: never on the public site (desktop only), in sample mode or on Cash.
// One request per lock set and board: answers are kept by the body and the board build, so a redraw asks nothing.
import { escapeHtml, money } from "../format.js";
import { isSampleMode } from "../api.js";
import { onSitePage } from "../tabs.js";
import { postShowdownGppFill } from "./api.js";
import { optimizerState, optimizerLive } from "./optimizer.js";
import { parseGppWithin, teamLimitsOf, teamLimitProblem } from "./optimizer-state.js";
import { copiesText, COPIES_FLOOR } from "./field-explain.js";
import { requestFailureText } from "./read-json.js";
import { confirmHtml, anchorHtml, REPLACE_QUESTION } from "../confirm-inline.js";
import { findRow, SALARY_CAP } from "./lineup-saved.js";
import { showdownPalette } from "./lineup-look.js";
import { slotPlayerHtml } from "./lineup-slots.js";

export const FILL_TITLE = "GPP · suggested finishes: optimal → unique";
const HOLDER_ID = "sd-gpp-fill-holder";
const KEEP = 50; // answers kept; the oldest go first past this
const entries = new Map(); // sig -> { id, sig, key, body, status: "loading"|"ok"|"error", data, message }
const byId = new Map();
let nextId = 1;

/** True on the live app (not the site, not sample mode). */
function fillAllowed() {
  if (typeof window === "undefined") return false;
  if (onSitePage() || isSampleMode()) return false;
  return optimizerLive();
}

const onBoard = (board, id) =>
  (board?.rows ?? []).some((r) => String(r.id) === id || (r.cptId != null && String(r.cptId) === id));

/**
 * The fill body from the GPP tab's settings: { body } ({ locks, includes, excludes, withinPct }), { problem } (a sentence: the
 * Within % dial is not a number), or null when no fill applies (not the GPP tab, no lock, or all six seats locked). Locks are
 * the GPP tab's locks on this board.
 */
export function fillBody(ks, board) {
  if (ks?.mode !== "gpp") return null;
  const g = ks.gpp ?? {};
  const locks = [...(g.locks ?? [])].map(String).filter((id) => onBoard(board, id));
  if (locks.length < 1 || locks.length > 5) return null;
  const withinPct = parseGppWithin(g.gppWithin);
  if (Number.isNaN(withinPct))
    return { problem: "GPP fill the rest needs the GPP build mode's Within % of best as a number from 0 to 100." };
  // The GPP tab's team limits hold on every finish (sent only when a team has one); limits no lineup could keep say why.
  const limitProblem = teamLimitProblem(g, board);
  if (limitProblem) return { problem: `GPP fill the rest: ${limitProblem}` };
  const teamLimits = teamLimitsOf(g, board);
  return {
    body: {
      locks,
      includes: [...(g.includes ?? [])].map(String),
      excludes: [...(g.excludes ?? [])].map(String),
      withinPct,
      ...(teamLimits ? { teamLimits } : {}),
    },
  };
}

const sigOf = (key, board, body) =>
  JSON.stringify([key, board?.generatedAt ?? null, board?.figures?.key ?? null, body]);

function entryFor(key, board, body) {
  const sig = sigOf(key, board, body);
  let e = entries.get(sig);
  if (!e) {
    e = { id: `f${nextId++}`, sig, key, body, status: "loading", data: null, message: null };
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

/** The current settings' answer, if it was asked for: the entry, or null. */
function currentEntry(key, board) {
  if (!fillAllowed()) return null;
  const b = fillBody(optimizerState().ks, board);
  if (!b?.body) return null;
  return entries.get(sigOf(key, board, b.body)) ?? null;
}

function ask(key, board) {
  const b = fillBody(optimizerState().ks, board);
  if (!b?.body) return;
  const known = entries.has(sigOf(key, board, b.body));
  const e = entryFor(key, board, b.body);
  repaint(key, board, true);
  if (known && e.status !== "error") return;
  e.status = "loading";
  postShowdownGppFill(e.key, e.body)
    .then((data) => {
      if (!data || typeof data !== "object") return fail(e, "The server's answer could not be read.");
      if (data.error || data.ok === false) return fail(e, data.error?.message || "The server refused the request.");
      e.status = "ok";
      e.data = data;
    })
    .catch((err) => fail(e, requestFailureText(err)))
    .finally(() => repaint(key, board, false));
}

function fail(e, message) {
  e.status = "error";
  e.message = message;
}

/** The working lineup's one GPP line: how many seats are locked and the Fill the rest button; "" when no fill applies. */
export function fillAskHtml(key, board) {
  if (!fillAllowed()) return "";
  const b = fillBody(optimizerState().ks, board);
  if (!b) return "";
  if (b.problem) return `<div class="sd-gpp-fill-ask sd-gpp-hint-error">${escapeHtml(b.problem)}</div>`;
  const n = b.body.locks.length;
  return `<div class="sd-gpp-fill-ask"><span>GPP · ${n} locked</span><button type="button" class="sd-gpp-fill-btn" data-action="sd-fill-ask" title="Around your locked seats: the highest-projected finish, then the best finish at each lower copies level, to see what each step of uniqueness costs in points">Fill the rest</button></div>`;
}

const copiesWords = (c) => {
  const t = copiesText(c);
  return t === null ? "copies unknown" : `${t} ${t === "1" ? "copy" : "copies"}`;
};

/** How many times more unique `c` is than `first` (copies, floored at the meter's smallest figure), as "9.2× more unique"
 *  (the swaps panel's wording), or "". */
function timesWords(c, first) {
  if (typeof c !== "number" || typeof first !== "number") return "";
  if (c < COPIES_FLOOR) return ""; // under the meter's smallest figure the ratio is not a real number; "<0.01 copies" says it
  const x = Math.max(first, COPIES_FLOOR) / Math.max(c, COPIES_FLOOR);
  if (x < 1.05) return "";
  return `${x >= 10 ? Math.round(x) : x.toFixed(1)}× more unique`;
}

/** A man's opponent as the working slots name it: "@PHI" away, "v HOU" at home; "" when the game is not known. */
function oppWords(team, game) {
  if (!team || !game?.away || !game?.home) return "";
  if (team === game.away) return `@${game.home}`;
  if (team === game.home) return `v ${game.away}`;
  return "";
}

/** Only the men a finish adds (his locks are named once in the heading), as one wrapped line: the seat label where it changes,
 *  then "Name POS @OPP" each, then the salary the finish leaves and its projection. */
function addsHtml(step, board) {
  let seat = null;
  const men = step.slots
    .filter((s) => !s.locked)
    .map((s) => {
      const label = s.slot === "CPT" ? "CPT" : "FLEX";
      const lead = label !== seat ? `<span class="sd-gpp-fill-seat">${label}</span> ` : "";
      seat = label;
      const opp = oppWords(s.team, board?.game);
      return `<span class="sd-gpp-fill-man">${lead}<b>${escapeHtml(s.name ?? "")}</b> <span class="sd-gpp-fill-pos">${escapeHtml(s.pos ?? "")}${opp ? ` ${escapeHtml(opp)}` : ""}</span></span>`;
    })
    .join(`<span class="sd-gpp-fill-dot"> · </span>`);
  const left = typeof step.salary === "number" ? `${money(SALARY_CAP - step.salary)} left` : "salary unknown";
  return `${men}<span class="sd-gpp-fill-dot"> · </span><span class="sd-gpp-fill-left">${escapeHtml(left)} · ${escapeHtml(step.proj.toFixed(2))} pts</span>`;
}

function loadHtml(e, i, confirm) {
  const id = `${e.id}:${i}`;
  const key = `load:fill:${id}`;
  const btn = `<button type="button" class="sd-gpp-hint-load sd-gpp-fill-load" data-action="sd-fill-load" data-fill="${escapeHtml(id)}" title="Fill in this GPP finish">Load</button>`;
  return anchorHtml(btn, confirm === key ? confirmHtml(REPLACE_QUESTION, { data: key }) : "", { align: "right" });
}

/** A step's points-given-up words, read from its figure, not its place: "top" only when it gives nothing up (when the top
 *  finish has no copies figure the first step is lower than it and says by how much). */
export function stepLostWords(step) {
  return typeof step?.lost === "number" && step.lost > 0 ? `−${step.lost.toFixed(2)} pts` : "top";
}

/** The two-way bar: points given up grow left from the centre tick in red, uniqueness grows right in green. */
const twoWayHtml = (lostPct, uniqPct) =>
  `<div class="sd-gpp-fill-two" aria-hidden="true"><span class="sd-gpp-fill-half sd-gpp-fill-half-lost"><span class="sd-gpp-fill-bar sd-gpp-fill-bar-lost" style="width:${lostPct.toFixed(1)}%"></span></span><span class="sd-gpp-fill-tick"></span><span class="sd-gpp-fill-half"><span class="sd-gpp-fill-bar sd-gpp-fill-bar-uniq" style="width:${uniqPct.toFixed(1)}%"></span></span></div>`;

/** One step's compact card: the title line with Load, the two-way bar, the men it adds. The top card carries the amber outline. */
function stepHtml(e, board, step, i, scale, confirm) {
  const lostPct = scale.maxLost > 0 ? Math.min(100, (step.lost / scale.maxLost) * 100) : 0;
  const uniq =
    scale.span > 0 && typeof step.copies === "number"
      ? Math.min(100, (Math.log(scale.first / Math.max(step.copies, COPIES_FLOOR)) / scale.span) * 100)
      : 0;
  const lostWords = stepLostWords(step);
  const times = timesWords(step.copies, scale.firstCopies);
  const pts =
    lostWords === "top"
      ? `<span class="sd-gpp-fill-top">Top · ${escapeHtml(step.proj.toFixed(2))} pts</span>`
      : `<span class="sd-gpp-fill-lost">${escapeHtml(lostWords)}</span>`;
  const dot = `<span class="sd-gpp-fill-dot"> · </span>`;
  const title = `${pts}${dot}<span class="sd-gpp-fill-copies">${escapeHtml(copiesWords(step.copies))}</span>${times ? `${dot}<span class="sd-gpp-fill-times">${escapeHtml(times)}</span>` : ""}`;
  const id = `${e.id}:${i}`;
  return `<div class="sd-gpp-fill-card${i === 0 ? " sd-gpp-fill-best" : ""}" data-fill-card="${escapeHtml(id)}" tabindex="0" title="Hover to preview this GPP finish in your empty seats">
    <div class="sd-gpp-fill-head"><span class="sd-gpp-fill-title">${title}</span>${loadHtml(e, i, confirm)}</div>
    ${twoWayHtml(lostPct, uniq)}
    <div class="sd-gpp-fill-adds">${addsHtml(step, board)}</div>
  </div>`;
}

function footHtml(d, withinPct) {
  const lines = [];
  const found = d.frontierSize ?? 0;
  const shown = d.steps?.length ?? 0;
  lines.push(
    `Each GPP step is the highest projection with fewer estimated copies than the step before it (each at most 90% of its copies); ${shown === found ? `${shown} found` : `${shown} of ${found} found, spread evenly by copies`}, down to within ${withinPct}% of the top${typeof d.floor === "number" ? ` (${d.floor.toFixed(2)} pts)` : ""}. Points are tonight's board projections; copies are the lineup meter's estimate. The amber card is the top projection, nothing more.`,
  );
  if (d.stoppedBy === "time")
    lines.push("The search stopped at its time limit: finishes more unique than the last step were not searched.");
  if (d.stoppedBy === "steps") lines.push("The search stopped at its step limit: more unique finishes may exist.");
  for (const n of Array.isArray(d.notes) ? d.notes : []) if (typeof n === "string" && n) lines.push(n); // a team limit his locked men passed, lifted for these finishes
  const blanks = Array.isArray(d.blanks) ? d.blanks : [];
  if (blanks.length) {
    const names = blanks.map((b) => `${b.name} (${b.seat === "CPT" ? "Captain" : "FLEX"})`).join(", ");
    lines.push(
      `<span title="${escapeHtml(names)}">${blanks.length} seat${blanks.length === 1 ? "" : "s"} with no ownership or no projection never appear on the ladder (no copies figure).</span>`,
    );
  }
  return `<div class="sd-gpp-fill-foot">${lines.map((l) => (l.startsWith("<span") ? l : escapeHtml(l))).join("<br>")}</div>`;
}

function panelInner(e, board, confirm) {
  const lockedNames = e.body.locks
    .map((id) => {
      const r = (board?.rows ?? []).find((x) => String(x.cptId) === id) ?? null;
      if (r) return `${r.name} (CPT)`;
      return (board?.rows ?? []).find((x) => String(x.id) === id)?.name ?? id;
    })
    .join(", ");
  const head = `<div class="sd-gpp-fill-heading"><b>${escapeHtml(FILL_TITLE)}</b><span class="sd-gpp-fill-around">around ${escapeHtml(lockedNames)}</span></div>`;
  if (e.status === "loading") return `${head}<div class="sd-gpp-fill-note">Searching the GPP finishes…</div>`;
  if (e.status === "error")
    return `${head}<div class="sd-gpp-hint-error">GPP fill the rest: ${escapeHtml(e.message ?? "")}</div>`;
  const d = e.data ?? {};
  const steps = Array.isArray(d.steps) ? d.steps : [];
  if (!steps.length) {
    const unknown = d.unknownTop ? unknownHtml(e, board, d.unknownTop, confirm) : "";
    return `${head}<div class="sd-gpp-fill-note">GPP: ${escapeHtml(d.reason ?? "No finish was found.")}</div>${unknown}`;
  }
  const firstCopies = steps[0].copies;
  const last = steps[steps.length - 1];
  const first = Math.max(firstCopies ?? COPIES_FLOOR, COPIES_FLOOR);
  const scale = {
    maxLost: Math.max(...steps.map((s) => s.lost)),
    firstCopies,
    first,
    span: Math.log(first / Math.max(last.copies ?? first, COPIES_FLOOR)),
  };
  const cards = steps.map((s, i) => stepHtml(e, board, s, i, scale, confirm)).join("");
  const unknown = d.unknownTop ? unknownHtml(e, board, d.unknownTop, confirm) : "";
  return `${head}<div class="sd-gpp-fill-cards">${cards}</div>${unknown}${footHtml(d, e.body.withinPct)}`;
}

/** The words after the set-apart top finish's men: why it has no copies estimate (the server's `why`, naming the seats). */
export function unknownWhyWords(step) {
  const why = typeof step?.why === "string" && step.why !== "" ? `: ${step.why}` : "";
  return `has no copies estimate${why}, so it is not on the ladder.`;
}

function unknownHtml(e, board, step, confirm) {
  return `<div class="sd-gpp-fill-unknown"><span>The highest-projected GPP finish (${step.proj.toFixed(2)} pts: ${addsHtml(step, board)}) ${escapeHtml(unknownWhyWords(step))}</span>${loadHtml(e, "top", confirm)}</div>`;
}

/** The GPP fill panel's holder under the working lineup: empty until Fill the rest is pressed for these settings. */
export function fillPanelHtml(key, board, confirm = null) {
  const e = currentEntry(key, board);
  return `<div id="${HOLDER_ID}">${e ? `<div class="sd-gpp-fill">${panelInner(e, board, confirm)}</div>` : ""}</div>`;
}

let lastKey = null;
let lastBoard = null;
/** An answer landed or the ask was made: the holder is filled in place (no panel redraw, so a typed name survives); the first
 *  draw of an ask brings the panel into view. */
function repaint(key, board, scroll) {
  if (typeof document === "undefined") return;
  const el = document.getElementById(HOLDER_ID);
  if (!el || key !== lastKey || board !== lastBoard) return;
  endPreview();
  el.outerHTML = fillPanelHtml(key, board, null);
  if (scroll) document.getElementById(HOLDER_ID)?.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
}

function stepOf(id) {
  const [eid, which] = String(id ?? "").split(":");
  const e = byId.get(eid);
  if (e?.status !== "ok") return null;
  return (which === "top" ? e.data?.unknownTop : e.data?.steps?.[Number(which)]) ?? null;
}

/** The finish `id` ("<entry>:<step index>" or "<entry>:top") as a lineup the page's Load reads, or null when it is gone. */
export function fillLineup(id) {
  const step = stepOf(id);
  if (!step) return null;
  return {
    name: "the GPP fill",
    slots: step.slots.map((s) => ({ slot: s.slot, playerId: s.id, personId: s.personId })),
  };
}

/** True when loading finish `id` keeps every man now seated in the same seat (his locks and anything else he placed), so no
 *  man is lost and the replace question is not needed. `seats`: { cpt, flex } as seats.js keeps them (board row ids). */
export function fillKeepsSeats(id, seats) {
  const l = fillLineup(id);
  if (!l) return false;
  const cpt = l.slots.find((s) => s.slot === "CPT");
  const flex = new Set(l.slots.filter((s) => s !== cpt).map((s) => String(s.personId)));
  if (seats?.cpt && String(seats.cpt.id) !== String(cpt?.personId)) return false;
  return (seats?.flex ?? []).every((s) => !s || flex.has(String(s.id)));
}

// The hover preview: the card's men are drawn, ghosted, into the working lineup's empty seats by swapping each empty seat's
// element for a ghost row; leaving the card swaps the original elements back (their click wiring untouched). A redraw that
// replaced the lineup meanwhile leaves nothing to restore.
let preview = null; // { card, swaps: [{ orig, ghost }] }

function ghostOf(row, isCpt, palette) {
  const t = document.createElement("template");
  t.innerHTML = slotPlayerHtml(row, isCpt, palette, "", lastBoard?.game ?? null).trim();
  const ghost = t.content.firstElementChild;
  if (!ghost) return null;
  ghost.classList.remove("hand");
  ghost.classList.add("sd-gpp-ghost");
  ghost.setAttribute("aria-hidden", "true");
  ghost.removeAttribute("data-card-id");
  return ghost;
}

function startPreview(card) {
  endPreview();
  const step = stepOf(card.dataset.fillCard);
  const wk = document.getElementById("sd-lineup-wk");
  if (!step || !wk || !lastBoard) return;
  const seated = new Set([...wk.querySelectorAll(".sd-slot[data-card-id]")].map((el) => el.dataset.cardId));
  const isSeated = (s) => seated.has(String(s.personId)) || seated.has(String(s.id));
  const men = step.slots.filter((s) => !isSeated(s));
  const palette = showdownPalette(lastBoard);
  const swaps = [];
  const put = (el, s, isCpt) => {
    const row = findRow(lastBoard, s.id);
    const ghost = row ? ghostOf(row, isCpt, palette) : null;
    if (!ghost) return;
    el.replaceWith(ghost);
    swaps.push({ orig: el, ghost });
  };
  const cptMan = men.find((s) => s.slot === "CPT");
  const cptEl = wk.querySelector(".sd-cpt-slot.empty");
  if (cptEl && cptMan) put(cptEl, cptMan, true);
  const flexMen = men.filter((s) => s.slot !== "CPT");
  [...wk.querySelectorAll(".sd-slot.empty[data-flex-index]")].forEach((el, i) => {
    if (flexMen[i]) put(el, flexMen[i], false);
  });
  card.classList.add("sd-gpp-fill-previewing");
  preview = { card, swaps };
}

function endPreview() {
  if (!preview) return;
  for (const { orig, ghost } of preview.swaps) if (ghost.isConnected) ghost.replaceWith(orig);
  preview.card.classList.remove("sd-gpp-fill-previewing");
  preview = null;
}

const cardAt = (node) => node?.closest?.(".sd-gpp-fill-card[data-fill-card]") ?? null;

function onEnter(ev) {
  const card = cardAt(ev.target);
  if (card && preview?.card !== card) startPreview(card);
}

function onLeave(ev) {
  if (!preview || !preview.card.contains(ev.target)) return;
  if (ev.relatedTarget && preview.card.contains(ev.relatedTarget)) return;
  endPreview();
}

let wired = false;
/** The page's one listener for Fill the rest, each step's Load (`onLoad(id)`) and the cards' hover preview; `setFillContext`
 *  keeps the board drawn. */
export function onFillClicks(onLoad) {
  if (wired || typeof document === "undefined" || typeof document.addEventListener !== "function") return;
  wired = true;
  document.addEventListener("click", (ev) => {
    const askBtn = ev.target?.closest?.("[data-action='sd-fill-ask']");
    if (askBtn && lastBoard) return ask(lastKey, lastBoard);
    const load = ev.target?.closest?.("[data-action='sd-fill-load']");
    if (load) {
      endPreview();
      onLoad(load.dataset.fill);
    }
  });
  document.addEventListener("mouseover", onEnter);
  document.addEventListener("mouseout", onLeave);
  document.addEventListener("focusin", onEnter);
  document.addEventListener("focusout", onLeave);
}

/** The board and game the panel is drawing (lineup.js sets it on every draw). */
export function setFillContext(key, board) {
  lastKey = key;
  lastBoard = board;
}
