// Showdown Lineup Builder: the one-man swaps, the Swaps view of the left column (Adam 10:39 AM 12-28: "CLEARLY show when
// there's a better lineup that I can make from this (not by projection, the unique+projection combo type thing.....or at least
// have it show what the other options are and how they compare").
// When the meter has a complete lineup it asks POST /api/showdown/<key>/lineup/swaps once (same body as the meter's, so it
// reads this game's served board, its ticked sources) and draws: his lineup and up to three made from it as vertical lineup
// cards side by side (the better ones first, then trade-offs), and under them one table of every swap. A swap is better when
// its lineup has at least as many points and fewer copies (Cash: more points); no blended score. Pure helpers are exported
// for tests; lineup.js calls syncSwaps (before a draw), swapsPanelHtml (inside the draw) and wireSwaps (after it).
import { escapeHtml, money, dec1 } from "../format.js?v=1c76992042";
import { meterRequestBody, meterState, lineupSig, NOT_ON_BOARD_WORDS } from "./lineup-meter.js?v=1c76992042";
import { copiesText } from "./field-explain.js?v=1c76992042"; // copies written as the meter writes them
import { posPillHtml } from "./table.js?v=1c76992042";
import { logo, lookHeadRowHtml, fitNames, shortName, LOCK_ICON } from "../look-row.js?v=1c76992042";
import { sdCardRowHtml, sdGoneTag, SD_LOOK_ROWS } from "./card-rows.js?v=1c76992042"; // the one Showdown card row (suggested finishes, saved lineups)
import { shownTotal } from "../totals.js?v=1c76992042";
import { showdownPalette } from "./lineup-look.js?v=1c76992042";
import { findRow } from "./lineup-saved.js?v=1c76992042";
import { requestFailureText } from "./read-json.js?v=1c76992042"; // the one JSON reader's sentences (🔵 866b0ce B3, B4)
import { postShowdownLineupSwaps } from "./api.js?v=1c76992042"; // the request; on the public site its stand-in answers it in the browser (D71)
import { optimizerState, optimizerLive } from "./optimizer.js?v=1c76992042"; // the tab's stacks, read when a request is made
import { requestStacks, stacksProblem } from "./stacks-view.js?v=1c76992042";
import { requestRules } from "./rules-view.js?v=1c76992042"; // the tab's group limits and if-then rules (Adam 8:22 PM 12-24)

const MINUS = "−";
const DELAY_MS = 250; // after the meter's own pause, so a quick run of clicks asks once
const OPTION_CARDS = 3;
const TABLE_ROWS = 10;

// ---------- pure helpers ----------

/** True for a swaps answer ranked for the Cash tab (server/showdown/swaps.js findSwaps rank "proj"). */
export function isCashAnswer(d) {
  return d?.rank === "proj";
}

const finiteNum = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** "−2.4 pts" / "+1.2 pts" with a real minus sign; "0.0 pts" at zero; null when missing. */
export function projChangeText(pts) {
  if (typeof pts !== "number" || !Number.isFinite(pts)) return null;
  const abs = dec1(Math.abs(pts));
  if (abs === "0.0") return "0.0 pts";
  return `${pts < 0 ? MINUS : "+"}${abs} pts`;
}

/** "−$800" / "+$1,200" / "$0" (a zero change, so the column keeps one shape); null when missing. */
export function salaryChangeText(d) {
  if (typeof d !== "number" || !Number.isFinite(d)) return null;
  if (d === 0) return "$0";
  return `${d < 0 ? MINUS : "+"}${money(Math.abs(d))}`;
}

/** "40 → 22" from a swap's unrounded copies, or null when either is missing. */
function copiesPair(swap) {
  const a = copiesText(swap?.copiesBefore);
  const b = copiesText(swap?.copiesAfter);
  return a === null || b === null ? null : [a, b];
}

/** True when the two copies figures are both there and print differently. */
const copiesPrintDiffer = (swap) => {
  const pair = copiesPair(swap);
  return pair !== null && pair[0] !== pair[1];
};

/**
 * Whether the lineup a swap makes is better than his: at least as many points and fewer copies (points never lower, copies
 * strictly lower, judged on the unrounded figures, and never when the printed copies read the same). Cash: more points, by a
 * figure that prints. A missing figure is never better.
 */
export function isBetter(swap, cash = false) {
  const points = finiteNum(swap?.projChange);
  if (points === null) return false;
  if (cash) return points > 0 && projChangeText(points) !== "0.0 pts";
  const before = finiteNum(swap.copiesBefore);
  const after = finiteNum(swap.copiesAfter);
  return points >= 0 && before !== null && after !== null && after < before && copiesPrintDiffer(swap);
}

/** A lineup's points as a card shows them: the sum of the figures on its rows; null when a man has none. */
const sumOf = (men) => (men.every((m) => finiteNum(m?.proj) !== null) ? shownTotal(men.map((m) => m.proj)) : null);

/**
 * The answer with every swap's points as the screen shows them, so a difference is always that of the two totals he reads: projAfter the total its card shows,
 * projChange that less his own. With a raise or cut live the totals are the raised ones (before.adjProj). A swap with a missing figure keeps the answer's own.
 */
function withShownPoints(d) {
  const men = (d?.seats ?? []).map((s) => s.man);
  const raised = finiteNum(d?.before?.adjProj);
  const his = raised ?? (men.length ? sumOf(men) : null);
  if (his === null) return d;
  const mine = Number(dec1(his));
  const shown = (w) => {
    if (finiteNum(w?.projChange) === null) return w;
    const at = seatPosition(w);
    if (!men[at]) return w; // an answer without that seat's man has no total to compare
    const after = raised === null ? sumOf(men.map((m, i) => (i === at ? w.in : m))) : finiteNum(w.projAfter);
    if (after === null) return w;
    return { ...w, projAfter: after, projChange: Math.round((Number(dec1(after)) - mine) * 10) / 10 };
  };
  return {
    ...d,
    seats: d.seats.map((s) => ({ ...s, swaps: s.swaps?.map(shown), more: s.more?.map(shown) })),
    bestProjection: d.bestProjection ? shown(d.bestProjection) : d.bestProjection,
  };
}

const seatPosition = (w) => (w.seat === "CPT" ? 0 : Number(w.slot) + 1); // 0 the Captain, 1 to 5 the FLEX seats

const beats = (b, a) =>
  b.copiesAfter <= a.copiesAfter &&
  b.projChange >= a.projChange &&
  (b.copiesAfter < a.copiesAfter || b.projChange > a.projChange);

const byPoints = (a, b) =>
  (finiteNum(b.swap.projChange) ?? -Infinity) - (finiteNum(a.swap.projChange) ?? -Infinity) ||
  (finiteNum(a.swap.copiesAfter) ?? Infinity) - (finiteNum(b.swap.copiesAfter) ?? Infinity) ||
  String(a.swap.in?.name ?? "").localeCompare(String(b.swap.in?.name ?? ""));

/**
 * What the view shows of an answer `d`, `locked` the seat positions (0 to 5) whose man is locked:
 * `rows`, every swap the answer lists (each seat's, and the biggest points gain), once each, better first and then the
 * smallest points cost, as {swap, better, locked}; `better`, how many of them are better (a locked seat's swap cannot be
 * made, so it is never one); `options`, the swaps drawn as cards: of the unlocked seats' swaps that no other swap beats on
 * both points and copies, the better ones by most points (the table's order), then the biggest points gain that costs copies (`more`), then trade-offs by the smallest points cost (skipping one whose
 * printed copies match his). Cash: points only, so nothing is dropped as beaten.
 */
export function swapOptions(answer, locked = new Set()) {
  const d = withShownPoints(answer);
  const cash = isCashAnswer(d);
  const listed = (d?.seats ?? []).flatMap((s) => [...(s.swaps ?? []), ...(s.more ?? [])]);
  const seen = new Set();
  const rows = [];
  for (const swap of d?.bestProjection ? [...listed, d.bestProjection] : listed) {
    const key = `${seatPosition(swap)}:${swap.in?.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const isLocked = locked.has(seatPosition(swap));
    rows.push({ swap, locked: isLocked, better: !isLocked && isBetter(swap, cash) });
  }
  rows.sort((a, b) => Number(b.better) - Number(a.better) || byPoints(a, b));
  const open = listed.filter((w) => !locked.has(seatPosition(w)) && finiteNum(w.projChange) !== null);
  const kept = (cash ? open : open.filter((a) => !open.some((b) => b !== a && beats(b, a)))).map((swap) => ({
    swap,
    better: isBetter(swap, cash),
  }));
  const better = kept.filter((o) => o.better).sort(byPoints);
  // The most points one change can add, when it is more than any better swap adds: he weighs it against the copies it costs.
  const top = cash ? null : rows.filter((r) => !r.locked && finiteNum(r.swap.projChange) !== null).sort(byPoints)[0];
  const gain =
    top && !top.better && top.swap.projChange > 0 && projChangeText(top.swap.projChange) !== "0.0 pts"
      ? [{ swap: top.swap, better: false, more: true }]
      : [];
  const tradeOffs = kept
    .filter((o) => !o.better && (cash || (o.swap.projChange < 0 && copiesPrintDiffer(o.swap))))
    .sort(byPoints);
  // One card of each kind first (a panel with room for two shows the first two), a second of a kind only where a kind has none. Cash has one kind: points.
  const kinds = [better.slice(0, 1), gain, tradeOffs.slice(0, 1), better.slice(1), tradeOffs.slice(1)].flat();
  const picks = cash ? [...better, ...tradeOffs] : kinds;
  const order = (o) => (o === better[0] ? 0 : o.more ? 1 : o.better ? 2 : 3);
  return {
    rows,
    better: rows.filter((r) => r.better).length,
    options: picks.slice(0, OPTION_CARDS).sort((a, b) => order(a) - order(b)),
  };
}

/** The lineup's own game-script line (information only), or null when no rule applies to its Captain. The names are in scriptTitle (hover). */
export function scriptText(script) {
  if (!script) return null;
  const n = Array.isArray(script.partners) ? script.partners.length : 0;
  if (script.rule === "qb")
    return script.broken || n === 0 ? "QB Captain with none of his receivers" : `QB Captain with ${n} of his receivers`;
  return script.broken ? "Receiver Captain without his QB" : "Receiver Captain with his QB";
}

/** The hover for the game-script line: the partners' names, or what a missing partner means; null when no rule applies. */
export function scriptTitle(script) {
  if (!script) return null;
  const names = Array.isArray(script.partners) ? script.partners.join(", ") : "";
  if (script.rule === "qb")
    return script.broken || !names
      ? "A QB Captain's story needs one of his own WR or TE in the lineup; none is placed"
      : `His receivers in the lineup: ${names}`;
  return script.broken
    ? "A WR or TE Captain's story needs his own QB in the lineup; he is not placed"
    : `His QB in the lineup: ${names}`;
}

/** A tag's chip text: the server's sentence without its bracketed reason and the Captain's name for it ("breaks story"); the whole sentence is the chip's hover. */
export function tagChipText(tag) {
  return String(tag)
    .replace(/\s*\([^)]*\)\s*$/, "")
    .replace(" the Captain's", "")
    .replace("breaks story", "breaks stack");
}

// ---------- the view ----------

/** The hooks a click reads to make a swap (swapOfClick). */
const swapHooks = (w) =>
  `data-swap-seat="${escapeHtml(String(w.seat ?? ""))}" data-swap-slot="${w.slot == null ? "" : escapeHtml(String(w.slot))}" data-swap-in="${escapeHtml(String(w.in.id ?? ""))}"`;

/** "Jacob Saylors" to "Saylors"; a one-word name (a defense) stays whole. */
const lastName = (name) => shortName(name).replace(/^\S\. /, "");

/** One man's row on a card: the Showdown's card row. `replaced`: the man he came in for, when he is the change. */
function cardManHtml(m, position, { board, palette, replaced = null }) {
  const live = board ? (findRow(board, m.id) ?? null) : null;
  const notes = [
    replaced ? `<span title="${escapeHtml(replaced.name)}">for ${escapeHtml(lastName(replaced.name))}</span>` : "",
    m.notOnBoard ? `<span title="${escapeHtml(NOT_ON_BOARD_WORDS)}">not on board</span>` : "",
  ].join("");
  const html = sdCardRowHtml(
    { id: String(m.id), name: m.name, pos: m.pos, team: m.team, salary: m.salary, proj: m.proj, own: null },
    position === 0 ? "CPT" : "FLEX",
    { live, palette, noteHtml: notes, tag: board ? sdGoneTag(board, live) : null },
  );
  return replaced ? html.replace(`class="`, `class="sd-swap-new `) : html; // the row's own element is the first class in its markup
}

const figureHtml = (value, label) =>
  `<span class="sd-swap-fig"><b>${escapeHtml(value ?? "—")}</b><i>${label}</i></span>`;

/** One lineup card: its head (`Yours`, or what kind of option), points and copies large, the difference from his, six rows. */
function cardHtml({ head, kind, points, copies, diff, men, swap, ctx }) {
  const at = swap ? seatPosition(swap) : -1;
  const rows = men
    .map((m, i) => cardManHtml(i === at ? swap.in : m, i, { ...ctx, replaced: i === at ? m : null }))
    .join("");
  const use = swap
    ? `<button type="button" class="sd-swap-use" ${swapHooks(swap)} aria-label="${escapeHtml(`Use this: ${swap.in.name} for ${swap.out.name}`)}">Use this</button>`
    : "";
  return (
    `<div class="sd-gpp-fill-card sd-swap-card sd-swap-${kind}"><div class="sd-swap-card-head">${head}</div>` +
    `<div class="sd-swap-figs">${figureHtml(points, "points")}${ctx.cash ? "" : figureHtml(copies, "copies / 100k")}</div>` +
    `<div class="sd-swap-diff">${diff}</div>` +
    `<div class="sd-gpp-fill-rows ${SD_LOOK_ROWS}">${lookHeadRowHtml()}${rows}</div>${use}</div>`
  );
}

function cardsHtml(d, options, { board }) {
  const cash = isCashAnswer(d);
  const men = (d.seats ?? []).map((s) => s.man);
  const ctx = { board, palette: board ? showdownPalette(board) : null, cash };
  const before = d.before ?? {};
  // With no raise or cut live, a card's points are the sum of the figures on its rows, as the working lineup's total beside it is.
  const raised = finiteNum(before.adjProj);
  const points = raised ?? sumOf(men);
  const yours = cardHtml({
    head: "Yours",
    kind: "yours",
    points: points === null ? null : dec1(points),
    copies: copiesText(before.copies),
    diff: "&nbsp;",
    men,
    swap: null,
    ctx,
  });
  const others = options
    .map(({ swap, better, more }) => {
      const diff = `<span>${escapeHtml(projChangeText(swap.projChange) ?? "")}</span>`;
      const after = finiteNum(swap.projAfter);
      return cardHtml({
        head: better ? "Better" : more ? "More points" : cash ? "Next best" : "More unique",
        kind: better ? "better" : "trade",
        points: after === null ? null : dec1(after),
        copies: copiesText(swap.copiesAfter),
        diff,
        men,
        swap,
        ctx,
      });
    })
    .join("");
  return `<div class="sd-swap-cards">${yours}${others}</div>`;
}

/** A man in the table: position chip, team logo, name (opens his card), injury mark. */
function tableManHtml(m) {
  const state = m.status ? `<span class="sd-swaps-state">${escapeHtml(m.status)}</span>` : "";
  const card = m.id != null ? ` data-card-id="${escapeHtml(String(m.id))}"` : "";
  return `<span class="sd-swaps-man">${posPillHtml(m.pos)}${logo(m.team)}<b class="sd-swaps-name player-name"${card}>${escapeHtml(m.name)}</b>${state}</span>`;
}

function tableRowHtml({ swap: w, better, locked }, cash) {
  const chips = [
    w.seat === "CPT" ? `<span class="sd-swaps-cpt">CPT</span>` : "",
    w.tag ? `<span class="sd-swaps-tag" title="${escapeHtml(w.tag)}">${escapeHtml(tagChipText(w.tag))}</span>` : "",
    w.in.notOnBoard ? `<span class="sd-swaps-tag" title="${escapeHtml(NOT_ON_BOARD_WORDS)}">not on board</span>` : "",
  ].join("");
  const pair = cash ? null : copiesPair(w);
  const cls = `sd-swaps-pick${better ? " sd-swaps-better" : ""}${locked ? " sd-swaps-locked" : ""}`;
  const lock = locked ? `<span class="sd-swaps-lock" title="Locked">${LOCK_ICON}</span>` : "";
  return (
    `<tr class="${cls}" ${swapHooks(w)} tabindex="0">` +
    `<td>${lock}${tableManHtml(w.out)}</td><td>${tableManHtml(w.in)}${chips}</td>` +
    `<td class="sd-swaps-num sd-swaps-pts">${escapeHtml(projChangeText(w.projChange) ?? "—")}</td>` +
    (cash ? "" : `<td class="sd-swaps-num">${pair ? escapeHtml(`${pair[0]} → ${pair[1]}`) : "—"}</td>`) +
    `<td class="sd-swaps-num">${escapeHtml(salaryChangeText(w.salaryChange) ?? "—")}</td></tr>`
  );
}

function tableHtml(rows, cash, open) {
  if (!rows.length) return "";
  const shown = open ? rows : rows.slice(0, TABLE_ROWS);
  const toggle =
    rows.length > TABLE_ROWS
      ? `<button type="button" class="sd-swaps-more" data-swaps-toggle aria-expanded="${open}">${open ? `Show ${TABLE_ROWS}` : `Show all ${rows.length}`}</button>`
      : "";
  return (
    `<h4 class="sd-swaps-all">All swaps</h4><div class="sd-swaps-scroll"><table class="sd-swaps-table"><thead><tr><th>Out</th><th>In</th><th class="sd-swaps-num">Points</th>` +
    `${cash ? "" : `<th class="sd-swaps-num">Copies</th>`}<th class="sd-swaps-num">Salary</th></tr></thead>` +
    `<tbody>${shown.map((r) => tableRowHtml(r, cash)).join("")}</tbody></table></div>${toggle}`
  );
}

/** The stacks' one quiet line (server/showdown/swaps.js findSwaps `stacks`): "Stack not kept: <rule>" for a lineup he made that does not keep
 *  them (its swaps are all still offered); "" while they are off or kept. */
export function stackLineHtml(stacks) {
  if (!stacks || stacks.kept !== false) return "";
  return `<div class="sd-swaps-line">Stack not kept: ${escapeHtml(stacks.name ?? "")}</div>`;
}

/** What was left out and why, in one line (the names are on hover); "" when nothing was. `stacks`: the answer's, whose swaps that
 *  would break a kept stack are counted here. */
function skippedHtml(skipped, stacks = null) {
  const parts = [];
  if (stacks?.kept && stacks.notOffered > 0)
    parts.push(
      `<span title="${escapeHtml(`Each would break the stack rule ${stacks.name ?? ""}`)}">${stacks.notOffered} that break the stack</span>`,
    );
  const add = (list, text) => {
    if (Array.isArray(list) && list.length)
      parts.push(`<span title="${escapeHtml(list.join(", "))}">${list.length} ${text}</span>`);
  };
  add(skipped?.noCaptainOwnership, "with no Captain ownership"); // a man's Captain and FLEX ownership are separate figures (D29), listed apart
  add(skipped?.noFlexOwnership, "with no FLEX ownership");
  add(skipped?.notRosterable, "projected 0 or not at all");
  return parts.length ? `<div class="sd-swaps-line">Not offered: ${parts.join(", ")}</div>` : "";
}

/**
 * The panel's inner html for one answer of the swaps route (`d`), or the words saying why there are no swaps. `open`: the
 * whole table is shown. `board`: the game's board, for the cards' team colours and status tags.
 */
export function swapsBodyHtml(d, { open = false, locked = new Set(), board = null } = {}) {
  if (d.available === false)
    return `<div class="sd-meter-none">${escapeHtml(d.message || "Swaps are not available for this lineup.")}</div>`;
  const cash = isCashAnswer(d);
  const { rows, options } = swapOptions(d, locked);
  const none = options.some((o) => o.better)
    ? ""
    : `<div class="sd-swaps-none">${cash ? "No one-man swap scores more points." : "No one-man swap beats this lineup on both points and copies."}</div>`;
  return `${none}${cardsHtml(d, options, { board })}${tableHtml(rows, cash, open)}${stackLineHtml(d.stacks)}${skippedHtml(d.skipped, d.stacks)}`;
}

/** The whole panel for one state ({status: "loading"|"error"|"ok", data, message}); "" when no state (no complete lineup). */
export function swapsHtml(st, opts = {}) {
  if (!st || !st.status) return "";
  let body;
  if (st.status === "loading") body = `<div class="sd-meter-none">Working out swaps…</div>`;
  else if (st.status === "error")
    body = `<div class="sd-meter-error">${escapeHtml(st.message || "Could not work out the swaps.")}</div>`;
  else
    body = swapsBodyHtml(st.data, {
      open: st.open === true,
      locked: st.locked ?? new Set(),
      board: opts.board ?? null,
    });
  const hold = st.status === "loading" && st.holdH ? ` style="min-height:${st.holdH}px"` : ""; // a swap just made: the panel keeps its height while the new answer is out (holdSwapsHeight)
  const refusal = st.refusal
    ? `<div class="row-msg row-msg-warn sd-swaps-refusal" role="alert">${escapeHtml(st.refusal)}</div>`
    : ""; // C22: a swap that would take out a locked man says so at the panel's head
  return `<div class="sd-swaps" aria-live="polite"${hold}>${refusal}${body}</div>`; // not .sd-meter: the meter's repaint looks that class up, and the box look is shared in the stylesheet
}

/** The request body: the meter's (the board path, lineup-meter.js meterRequestBody), for the same lineup and Optimizer excludes
 *  (so an excluded man is never offered as the man in). Null until all six are placed and on the board. */
export function swapsRequestBody(board, cpt, flex, excludes = [], stacks = null) {
  const body = meterRequestBody(board, cpt, flex, excludes);
  // The tab's stacks, only while one is on (requestStacks), so a body without them is the meter's exactly.
  return body && stacks ? { ...body, stacks } : body;
}

/** The stacks of the Optimizer tab `tab` ("gpp" or "cash") for showdown `key`, as a request carries them, or null (none on, a bad
 *  box, another showdown, or no live Optimizer). */
export function tabStacks(key, tab) {
  return requestStacks(tabStacksRaw(key, tab));
}

/** The sentence when a switched-on stack box of that tab is out of range (stacks-view.js stacksProblem), else null: the swaps then
 *  say it and ask nothing, since swaps measured without the stacks could break them. */
export function tabStackProblem(key, tab) {
  return stacksProblem(tabStacksRaw(key, tab));
}

/** The group limits and if-then rules of the Optimizer tab `tab` for showdown `key`, as a request carries them (rules-view.js requestRules), or null. */
export function tabRules(key, tab) {
  if (!optimizerLive()) return null;
  const o = optimizerState();
  if (o.key !== key) return null;
  return requestRules(o.ks?.[tab === "cash" ? "cash" : "gpp"]);
}

function tabStacksRaw(key, tab) {
  if (!optimizerLive()) return null;
  const o = optimizerState();
  if (o.key !== key) return null;
  return o.ks?.[tab === "cash" ? "cash" : "gpp"]?.stacks ?? null;
}

// ---------- the request: ./api.js's, which the public site's stand-in answers in the browser (RULES.md D71) ----------

/** POST /api/showdown/<key>/lineup/swaps; resolves to the parsed answer, never throws for a server-side refusal; a non-JSON
 *  answer throws read-json.js's NOT_JSON error. */
export async function postLineupSwaps(key, body, fetchImpl = fetch, tab = undefined) {
  return postShowdownLineupSwaps(key, body, fetchImpl, tab); // `tab` (Part F): the Cash tab's lineup on the Cash board
}

// ---------- state and trigger ----------

const st = {
  sig: null,
  status: null,
  data: null,
  message: null,
  timer: null,
  open: false,
  holdH: null,
  locked: new Set(),
  refusal: "",
}; // open: the table shows every swap; holdH: the height to keep while an answer is out (C22); locked: the seats whose man is locked; refusal: the sentence a refused swap leaves
let last = null; // the last syncSwaps arguments, so an exclude toggle asks again without a panel draw
const wired = new WeakSet();

function reset() {
  if (st.timer) clearTimeout(st.timer);
  st.timer = null;
  st.sig = null;
  st.status = null;
  st.data = null;
  st.message = null;
  st.open = false; // another lineup or board: the table starts short
  st.refusal = ""; // and a refusal belongs to the lineup it was made on
}

/** C22: the sentence a refused swap leaves at the panel's head ("" takes it away); only the panel is repainted. */
export function setSwapsRefusal(text) {
  st.refusal = String(text ?? "");
  repaint();
}

/** Test hook: the current state. */
export function swapsState() {
  return {
    sig: st.sig,
    status: st.status,
    data: st.data,
    message: st.message,
    open: st.open,
    refusal: st.refusal,
    locked: [...st.locked],
  };
}

/** How many better swaps the answer on show holds, for the Swaps button; 0 while there is none. */
export function swapsBetterCount() {
  if (st.status !== "ok" || st.data?.available === false) return 0;
  return swapOptions(st.data, st.locked).better;
}

/** The panel's current html (call inside the panel draw, right after the meter strip and after syncSwaps). */
export function swapsPanelHtml() {
  return swapsHtml(st, { board: last?.board ?? null });
}

/** Brings long names on the cards to their short form (look-row.js; it also refits a card when it comes into view). */
function fitCards(el) {
  if (el?.querySelectorAll) fitNames(el);
}

/** Repaints the swaps panel and the Swaps button's count alone: the six slots, the meter strip and a typed lineup name are not touched. */
function repaint() {
  const el = last?.container?.querySelector?.(".sd-swaps");
  if (el) el.outerHTML = swapsPanelHtml();
  const button = last?.container?.querySelector?.('[data-left-view="swaps"]');
  if (button) button.innerHTML = swapsButtonHtml(swapsBetterCount());
  fitCards(last?.container?.querySelector?.(".sd-swaps"));
}

/**
 * Called before every panel draw (after syncMeter). The swaps follow the meter: they exist only while it has a complete
 * live lineup (`enabled`, which is false in sample mode and on a site that does not run the meter, where the meter itself is off). A lineup
 * or board that differs from the one last asked about shows "working out" and sends one request after a short pause;
 * an answer for a lineup that has since changed is dropped. `excludes`: the Optimizer's for the mode on screen, as the meter
 * gets them (optimizer.js optimizerExcludes); none by default.
 */
export function syncSwaps({
  board,
  key,
  cpt,
  flex,
  container = null,
  post = postLineupSwaps,
  delayMs = DELAY_MS,
  enabled = meterState().sig !== null,
  excludes = [],
  locked = new Set(),
  tab = undefined,
  stacks = tabStacks(key, tab),
  stackProblem = tabStackProblem(key, tab),
}) {
  last = { board, key, cpt, flex, container, post, delayMs, enabled, excludes, locked, tab }; // no stacks: each call reads the tab's afresh
  st.locked = locked; // the seats whose man is locked, marked on the panel (C22)
  const plainBody = enabled && key ? swapsRequestBody(board, cpt, flex, excludes, stacks) : null;
  // The tab's group limits and if-then rules ride beside it, only while a finished one is on (Adam 8:22 PM 12-24), read afresh each call as the stacks are.
  const rules = tabRules(key, tab);
  const body = plainBody && rules ? { ...plainBody, lineupRules: rules } : plainBody;
  if (!body) {
    if (st.sig !== null || st.status !== null) reset();
    st.holdH = null; // no complete lineup, no swaps to wait for
    return;
  }
  // A stack box out of range: the panel says it and nothing is asked (swaps without the stacks could break them).
  if (stackProblem) {
    const problemSig = JSON.stringify(["stacks", stackProblem]);
    if (st.sig !== problemSig) {
      reset();
      st.sig = problemSig;
      st.status = "error";
      st.message = `Swaps: ${stackProblem}`;
    }
    st.holdH = null;
    return;
  }
  const sig = lineupSig(key, board, body, cpt, flex, tab); // the meter's own signature: a typed number that changes a placed man's figures re-asks both
  if (sig === st.sig) return;
  reset();
  st.sig = sig;
  st.status = "loading";
  st.timer = setTimeout(async () => {
    st.timer = null;
    let next;
    try {
      const data = await (tab === undefined ? post(key, body) : post(key, body, undefined, tab)); // `tab` (Part F): the Cash tab's lineup on the Cash board
      if (!data || typeof data !== "object")
        next = { status: "error", message: "The server's answer could not be read." };
      else if (data.error) next = { status: "error", message: data.error.message || "Could not work out the swaps." };
      else next = { status: "ok", data };
    } catch (e) {
      next = { status: "error", message: requestFailureText(e) };
    }
    if (st.sig !== sig) return; // the lineup (or the board) changed while this was out
    st.status = next.status;
    st.data = next.data ?? null;
    st.message = next.message ?? null;
    st.holdH = null;
    repaint();
  }, delayMs);
}

/** The words on the Swaps button: plain, or with how many better lineups a swap makes, in the look's green. */
export function swapsButtonHtml(better) {
  return better > 0 ? `Swaps · <span class="sd-swaps-count">${better} better</span>` : "Swaps";
}

/** The Optimizer's excludes changed (a pool row's exclude): the swaps ask again with them for the last draw's lineup, after
 *  the meter has (lineup-meter.js resyncMeterExcludes), and only the swaps panel is repainted. Nothing before a first draw. */
export function resyncSwapsExcludes(excludes) {
  if (!last) return;
  syncSwaps({ ...last, excludes, enabled: meterState().sig !== null });
  repaint();
}

/**
 * C22: the seats after one swap is made, or null when it cannot be made here. `picked` = {cpt, flex} (the builder's seats, `{id}` or null); `swap` = {seat: "CPT" | "FLEX", slot (the FLEX seat's
 * index, 0 to 4; null for the Captain), inId (the man going in, his person id)}. Only the one seat changes: the Captain's, or the FLEX seat `slot`; a man already in the lineup cannot go in again.
 * Returns {cpt, flex, outId} (outId: the man the swap took out, whose lock goes with him), never changing `picked`. Pure.
 */
export function seatsAfterSwap(picked, swap) {
  const inId = String(swap?.inId ?? "");
  if (!inId) return null;
  const flex = [...(picked?.flex ?? [])];
  const placed = [picked?.cpt, ...flex].filter(Boolean).map((s) => String(s.id));
  if (placed.includes(inId)) return null;
  if (swap.seat === "CPT") {
    if (!picked?.cpt) return null;
    return { cpt: { id: inId }, flex, outId: String(picked.cpt.id) };
  }
  const slot = Number(swap.slot);
  if (swap.seat !== "FLEX" || !Number.isInteger(slot) || slot < 0 || slot >= flex.length || !flex[slot]) return null;
  const outId = String(flex[slot].id);
  flex[slot] = { id: inId };
  return { cpt: picked.cpt, flex, outId };
}

/** The swap a click describes ({seat, slot, inId}): a table row or a card's `Use this`; null on a man's name (his card) or anywhere else. */
export function swapOfClick(target) {
  if (target?.closest?.(".player-name, a")) return null;
  const hit = target?.closest?.("[data-swap-in]");
  if (!hit) return null;
  return {
    seat: hit.dataset.swapSeat,
    slot: hit.dataset.swapSlot === "" ? null : Number(hit.dataset.swapSlot),
    inId: hit.dataset.swapIn,
  };
}

/** Keeps the panel as tall as it was while its next answer is out (`px`), so a swap made from it does not pull the page up under the pointer; the answer ends the hold. */
export function holdSwapsHeight(px) {
  st.holdH = Number.isFinite(px) && px > 0 ? Math.round(px) : null;
}

/**
 * After a panel draw: the cards' names are fitted; a click on "Show all N" opens or closes the whole table (the panel alone
 * is repainted); a click on a table row (or Enter or Space on it) or on `Use this` makes the swap through `apply({seat, slot, inId})`
 * and the panel stays where it is (C22). One listener per panel element, however often the panel is redrawn.
 */
export function wireSwaps(container, { apply = null } = {}) {
  fitCards(container?.querySelector?.(".sd-swaps"));
  if (!container?.addEventListener || wired.has(container)) return;
  wired.add(container);
  const make = (target) => {
    const swap = swapOfClick(target);
    if (swap && apply) apply(swap, container.querySelector?.(".sd-swaps"));
  };
  container.addEventListener("click", (e) => {
    if (!e.target?.closest?.("[data-swaps-toggle]")) return make(e.target);
    if (!last) return;
    st.open = !st.open;
    repaint();
  });
  container.addEventListener("keydown", (e) => {
    if ((e.key === "Enter" || e.key === " ") && e.target?.matches?.(".sd-swaps-pick")) {
      e.preventDefault();
      make(e.target);
    }
  });
}
