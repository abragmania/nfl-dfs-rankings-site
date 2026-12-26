// Showdown Lineup Builder: the uniqueness swaps, a full-width section below the two columns (Adam 2026-10-18: "show the
// tradeoffs for uniqueness....like replace this guy with another guy and X more unique.....comes with projection tradeoff").
// When the meter has a complete lineup it asks POST /api/showdown/<key>/lineup/swaps once (same body as the meter's, so it
// reads this game's served board, its ticked sources) and lists, in a grid of seat cards, the first three swaps of each seat's frontier
// (no other swap is both more unique and higher projected; highest projection first) with a "Show all N" button for the rest.
// Each swap is one line of aligned columns: the man in with his position and team chips, the salary change, the points change,
// the expected copies before and after in the "about" rounding, how many times more (or less) unique, and chips (a game-script
// tag, a man not on TwoGun's board);
// the seat's best-projection swap is the last card. Nothing is hidden by a tag. Pure helpers are exported
// for tests; lineup.js calls syncSwaps (before a draw), swapsPanelHtml (inside the draw) and wireSwaps (after it).
import { escapeHtml, money, dec1, ownLabel } from "../format.js?v=cd8b5454b5";
import { sigFig2, meterRequestBody, meterState, lineupSig, onMeterAnswer, NOT_ON_BOARD_WORDS } from "./lineup-meter.js?v=cd8b5454b5";
import { aboutCopies, aboutCopiesWords, bestWords, answerBasis } from "./field-explain.js?v=cd8b5454b5"; // the field model's words (D82)
import { posPillHtml } from "./table.js?v=cd8b5454b5";
import { teamChipHtml } from "../player-row.js?v=cd8b5454b5"; // this panel's own team chip: the swaps row draws no logo (D80 as amended 2026-10-25)
import { requestFailureText } from "./read-json.js?v=cd8b5454b5"; // the one JSON reader's sentences (🔵 866b0ce B3, B4)
import { postShowdownLineupSwaps } from "./api.js?v=cd8b5454b5"; // the request; on the public site its stand-in answers it in the browser (D71)
import { optimizerState, optimizerLive } from "./optimizer.js?v=cd8b5454b5"; // the tab's stacks, read when a request is made
import { requestStacks, stacksProblem } from "./stacks-view.js?v=cd8b5454b5";
import { requestRules } from "./rules-view.js?v=cd8b5454b5"; // the tab's group limits and if-then rules (Adam 8:22 PM 12-24)

const MINUS = "−";
const DELAY_MS = 250; // after the meter's own pause, so a quick run of clicks asks once
const SUBTITLE_HOVER =
  "Each seat lists its trades that no other swap beats on both uniqueness and projection (a swap is dropped when another for the same seat is at least as unique and at least as high projected, one strictly), highest projection first.";

const CASH_SUBTITLE_HOVER =
  "Each seat lists its legal swaps by projection gained, highest first; uniqueness plays no part in a cash lineup.";

// ---------- pure helpers ----------

/** True for a swaps answer ranked for the Cash tab (server/showdown/swaps.js findSwaps rank "proj"). */
export function isCashAnswer(d) {
  return d?.rank === "proj";
}

/**
 * "3.1× more unique", "1.4× less unique", "no copies expected" (zero copies); null when the swap has no ratio. A ratio under
 * 1.1 has two decimals ("1.03× more unique"), since every listed swap has strictly fewer copies and "same uniqueness" is
 * kept only for a ratio that rounds to 1.00.
 */
export function foldText(swap) {
  if (!swap) return null;
  if (swap.zeroCopies) return "no copies expected";
  const f = swap.fold;
  if (typeof f !== "number" || !Number.isFinite(f) || f <= 0) return null;
  const r = f >= 1 ? f : 1 / f;
  const word = f >= 1 ? "more" : "less";
  if (r < 1.1) {
    const t = r.toFixed(2);
    return t === "1.00" ? "same uniqueness" : `${t}× ${word} unique`;
  }
  return `${sigFig2(r)}× ${word} unique`;
}

/** "40 → 6 copies" from the server's unrounded copies, in the "about" rounding (field-explain.js: under 1 reads "<1", 1 to 9.9
 *  whole numbers, 10 and up one significant figure); "copy" when the figure after is exactly 1. */
export function copiesChangeText(swap) {
  const a = aboutCopies(swap?.copiesBefore);
  const b = aboutCopies(swap?.copiesAfter);
  if (a === null || b === null) return null;
  const short = (s) =>
    s
      .replace(/^about /, "")
      .replace(/^under /, "<")
      .replace(/ cop(y|ies)$/, "");
  const after = short(aboutCopiesWords(swap.copiesAfter));
  return `${short(a)} → ${after} ${after === "1" ? "copy" : "copies"}`;
}

const finiteNum = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);

/**
 * Each side of a swap's salary left (dollars) and its points under the best, as the swap row carries them (`leftBefore`,
 * `leftAfter`, `gapPtsBefore`, `gapPtsAfter`; the gap is signed, negative under the field's best). A piece the row does not
 * carry is null. The gap is read as a size (points under the best lineup), never a sign.
 */
export function swapSides(w) {
  const side = (suffix) => {
    const g = finiteNum(w?.[`gapPts${suffix}`]);
    return { left: finiteNum(w?.[`left${suffix}`]), gap: g === null ? null : Math.abs(g) };
  };
  return { before: side("Before"), after: side("After") };
}

/** The row hover's added words: "salary left $300 → $800; 1.4 → 4.4 points under the best"; "" when the answer carries neither.
 *  `best`: whose best the gap is under (field-explain.js bestWords: " the best", or " the slate's best (104.2, before your excludes)"). */
export function swapSidesText(w, best = " the best") {
  const { before, after } = swapSides(w);
  const bits = [];
  if (before.left !== null && after.left !== null)
    bits.push(`salary left ${money(before.left)} → ${money(after.left)}`);
  if (before.gap !== null && after.gap !== null)
    bits.push(`${dec1(before.gap)} → ${dec1(after.gap)} points under${best}`);
  return bits.join("; ");
}

/** "−2.4 pts" / "+1.2 pts" with a real minus sign; "0.0 pts" at zero (short, so the figures column stays one width); null when missing. */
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

const slotLabel = (seat) => (seat === "CPT" ? "CPT" : "FLEX"); // the six slots' own labels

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

/** A man as the panel shows him: position chip, name, team chip, and his injury status when he has one. This row draws no logo, so it keeps its chip (Adam 2026-10-25: the chip goes only where a logo names the team). */
function manHtml(m) {
  const state = m.status ? `<span class="sd-swaps-state">${escapeHtml(m.status)}</span>` : "";
  const card = m.id != null ? ` data-card-id="${escapeHtml(String(m.id))}"` : ""; // A7: the name opens his player card (m.id is his person id, the board row's)
  return `${posPillHtml(m.pos)}<b class="sd-swaps-name player-name"${card}>${escapeHtml(m.name)}</b>${teamChipHtml(m.team)}${state}`;
}

/**
 * A man's ownership in words: "Own 12.3%", "(not on TwoGun's board, 0%)" for a man TwoGun's board has no row for (Q8: counted
 * at 0% and said so, in the slots' own words), "no ownership" when there is none (never a 0). `tail` follows the figure only.
 */
export function ownWords(m, tail = "") {
  if (m?.notOnBoard) return `(${NOT_ON_BOARD_WORDS})`;
  return typeof m?.ownPct === "number" && Number.isFinite(m.ownPct) ? `${ownLabel(m.ownPct)}${tail}` : "no ownership";
}

/** A tag's chip text: the server's sentence without its bracketed reason and the Captain's name for it ("breaks story"); the whole sentence is the chip's hover. */
export function tagChipText(tag) {
  return String(tag)
    .replace(/\s*\([^)]*\)\s*$/, "")
    .replace(" the Captain's", "")
    .replace("breaks story", "breaks stack");
}

/**
 * One swap, one line of aligned columns (the seat card's grid gives each its width), in the order Adam asked for (the plan
 * 2026-10-25 section 8, "minus $500 and minus 3 points ... make the lineup potentially unique"): the man in (→, position chip,
 * name, team chip), the salary change, the points change, the expected copies before and after ("about 40 → about 6 copies"),
 * how many times more or less unique, then chips: the Captain-story tag, and "not on TwoGun's board, 0%" for a man TwoGun's
 * board has no row for (Q8). The man out is the seat's head above; his figures, and the salary left and points under the best
 * before and after, are in the row's hover. `basis` is answerBasis of the placed lineup's own meter answer (its two bests):
 * the swaps answer carries none of it.
 */
function swapRowHtml(w, basis = null, cash = false) {
  const inn = w.in;
  // A Cash lineup's swap is judged on points alone (tester's crawl F22): its copies columns stay empty.
  const fold = cash ? null : foldText(w);
  const copies = cash ? null : copiesChangeText(w);
  const pts = projChangeText(w.projChange);
  const sal = salaryChangeText(w.salaryChange);
  const sides = swapSidesText(w, bestWords(basis?.fieldBestProj, basis?.bestProj));
  const title = `${inn.name}: ${money(inn.salary)}, ${dec1(inn.proj)} proj, ${ownWords(inn, " in this seat")}; ${w.out.name}: ${money(w.out.salary)}, ${dec1(w.out.proj)} proj, ${ownWords(w.out)}${sides ? `; ${sides}` : ""}`;
  const gain = typeof w.projChange === "number" && w.projChange >= 0.05 ? " sd-swaps-gain" : "";
  const chips =
    (w.tag ? `<span class="sd-swaps-tag" title="${escapeHtml(w.tag)}">${escapeHtml(tagChipText(w.tag))}</span>` : "") +
    (inn.notOnBoard
      ? `<span class="sd-swaps-tag sd-swaps-off" title="${escapeHtml(`${inn.name}: ${NOT_ON_BOARD_WORDS}`)}">${escapeHtml(NOT_ON_BOARD_WORDS)}</span>`
      : "");
  // C22 (round 5): a click on the row makes the swap in the builder's seats (wireSwaps); his name keeps opening his card.
  const pick = `data-swap-seat="${escapeHtml(String(w.seat ?? ""))}" data-swap-slot="${w.slot == null ? "" : escapeHtml(String(w.slot))}" data-swap-in="${escapeHtml(String(inn.id ?? ""))}" tabindex="0" role="button"`;
  return (
    `<div class="sd-swaps-row sd-swaps-pick" ${pick} title="${escapeHtml(`Click to make this swap. ${title}`)}"><span class="sd-swaps-in"><span class="sd-swaps-arrow" aria-hidden="true">→</span>${manHtml(inn)}</span>` +
    `<span class="sd-swaps-sal">${sal ? escapeHtml(sal) : ""}</span>` +
    `<span class="sd-swaps-pts${gain}">${pts ? escapeHtml(pts) : ""}</span>` +
    `<span class="sd-swaps-copies">${copies ? escapeHtml(copies) : ""}</span>` +
    `<span class="sd-swaps-fold">${fold ? escapeHtml(fold) : ""}</span>` +
    `<span class="sd-swaps-tags">${chips}</span></div>`
  );
}

/** A seat's head: its slot (CPT in gold), the man being replaced with his chips, and his projection and ownership in this seat. */
function seatHeadHtml(s, locked = false) {
  const m = s.man;
  const own = m.notOnBoard || typeof m.ownPct === "number" ? ownWords(m) : "";
  const proj = typeof m.proj === "number" ? `${dec1(m.proj)} proj` : "";
  const figs = [proj, own].filter(Boolean).join(" · ");
  const title = `${m.name}: ${money(m.salary)} in this seat${s.legal !== undefined ? `; ${s.legal} legal swaps for this seat` : ""}`;
  const lock = locked
    ? `<span class="sd-swaps-locked" title="${escapeHtml(`${m.name} is locked in this seat: a swap here is refused until you unlock him`)}">Locked</span>`
    : ""; // C22: a swap does not go round a lock
  return (
    `<div class="sd-swaps-seat-head${locked ? " sd-swaps-seat-locked" : ""}" title="${escapeHtml(title)}"><span class="sd-swaps-slot${s.seat === "CPT" ? " sd-swaps-slot-cpt" : ""}">${slotLabel(s.seat)}</span>` +
    `<span class="sd-swaps-in">${manHtml(m)}</span>${lock}<span class="sd-swaps-seat-figs">${escapeHtml(figs)}</span></div>`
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
 * The panel's inner html for one answer of the swaps route (`d`), or the words saying why there are no swaps. `open` is the
 * set of seat positions (0 to 5) whose whole frontier is shown; any other seat shows its first few and a "Show all N" button.
 */
export function swapsBodyHtml(d, { open = new Set(), basis = null, locked = new Set() } = {}) {
  if (d.available === false)
    return `<div class="sd-meter-none">${escapeHtml(d.message || "Swaps are not available for this lineup.")}</div>`;
  const cash = isCashAnswer(d);
  const seats = (d.seats ?? [])
    .map((s, i) => {
      const more = Array.isArray(s.more) ? s.more : [];
      const expanded = open.has(i);
      const shown = expanded ? [...s.swaps, ...more] : s.swaps;
      const rows = s.swaps.length
        ? shown.map((w) => swapRowHtml(w, basis, cash)).join("")
        : `<div class="sd-meter-none sd-swaps-empty">${s.legal === 0 || cash ? "No legal swap for this seat." : "No legal swap here makes the lineup more unique."}</div>`;
      const toggle = more.length
        ? `<button type="button" class="sd-swaps-more" data-swaps-toggle="${i}" aria-expanded="${expanded}">${expanded ? `Show top ${s.swaps.length}` : `Show all ${s.swaps.length + more.length}`}</button>`
        : "";
      return `<div class="sd-swaps-seat">${seatHeadHtml(s, locked.has(i))}${rows}${toggle}</div>`;
    })
    .join("");
  const b = d.bestProjection;
  const best = b
    ? `<div class="sd-swaps-seat"><div class="sd-swaps-seat-head"><b class="sd-swaps-best">Most projection gained</b><span class="sd-swaps-seat-figs">replaces ${slotLabel(b.seat)} ${escapeHtml(b.out.name)}</span></div>${swapRowHtml(b, basis, cash)}</div>`
    : `<div class="sd-swaps-seat"><div class="sd-meter-none sd-swaps-empty">No single swap raises this lineup's projection.</div></div>`;
  return `<div class="sd-swaps-grid">${seats}${best}</div>${stackLineHtml(d.stacks)}${skippedHtml(d.skipped, d.stacks)}`;
}

/** The whole panel for one state ({status: "loading"|"error"|"ok", data, message}); "" when no state (no complete lineup). */
export function swapsHtml(st, opts = {}) {
  if (!st || !st.status) return "";
  const cash = st.status === "ok" && isCashAnswer(st.data);
  const head = `<div class="sd-swaps-title" title="${escapeHtml(cash ? CASH_SUBTITLE_HOVER : SUBTITLE_HOVER)}"><b>${cash ? "CASH swaps" : "Swaps"}</b></div>`;
  let body;
  if (st.status === "loading") body = `<div class="sd-meter-none">Working out swaps…</div>`;
  else if (st.status === "error")
    body = `<div class="sd-meter-error">${escapeHtml(st.message || "Could not work out the swaps.")}</div>`;
  else
    body = swapsBodyHtml(st.data, {
      open: opts.open ?? st.open ?? new Set(),
      basis: opts.basis ?? null,
      locked: st.locked ?? new Set(),
    });
  const hold = st.status === "loading" && st.holdH ? ` style="min-height:${st.holdH}px"` : ""; // a swap just made: the panel keeps its height while the new answer is out (holdSwapsHeight)
  const refusal = st.refusal
    ? `<div class="row-msg row-msg-warn sd-swaps-refusal" role="alert">${escapeHtml(st.refusal)}</div>`
    : ""; // C22: a swap that would take out a locked man says so beside the panel's head
  return `<div class="sd-swaps" aria-live="polite"${hold}>${head}${refusal}${body}</div>`; // not .sd-meter: the meter's repaint looks that class up, and the box look is shared in the stylesheet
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
  open: new Set(),
  holdH: null,
  locked: new Set(),
  refusal: "",
}; // open: the seats (0 to 5) showing their whole frontier; holdH: the height to keep while an answer is out (C22); locked: the seats whose man is locked; refusal: the sentence a refused swap leaves
let last = null; // the last syncSwaps arguments, so an exclude toggle asks again without a panel draw
const wired = new WeakSet();

function reset() {
  if (st.timer) clearTimeout(st.timer);
  st.timer = null;
  st.sig = null;
  st.status = null;
  st.data = null;
  st.message = null;
  st.open = new Set(); // another lineup or board: every seat starts at its first three
  st.refusal = ""; // and a refusal belongs to the lineup it was made on
}

/** C22: the sentence a refused swap leaves beside the panel's head ("" takes it away); only the panel is repainted. */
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
    open: [...st.open],
    refusal: st.refusal,
    locked: [...st.locked],
  };
}

/** The panel's current html (call inside the panel draw, right after the meter strip and after syncSwaps). */
export function swapsPanelHtml() {
  return swapsHtml(st, { open: st.open, basis: answerBasis(meterState().data) }); // the labels' bands and the two bests: the placed lineup's meter answer (the swaps answer has none)
}

/** Repaints the swaps panel alone: the six slots, the meter strip and a typed lineup name are not touched. */
function repaint() {
  const el = last?.container?.querySelector?.(".sd-swaps");
  if (el) el.outerHTML = swapsPanelHtml();
}

// The labels read the meter's model when the panel draws, and the swaps answer can land before the meter's: the meter's repaint
// tells this panel, which redraws itself only once it has an answer on show.
onMeterAnswer(() => {
  if (st.status === "ok") repaint();
});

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

/** The swap a clicked row describes ({seat, slot, inId}), or null when the click was on the man's name (his card) or not on a swap row. */
export function swapOfClick(target) {
  if (target?.closest?.(".player-name, a, button")) return null;
  const row = target?.closest?.("[data-swap-in]");
  if (!row) return null;
  return {
    seat: row.dataset.swapSeat,
    slot: row.dataset.swapSlot === "" ? null : Number(row.dataset.swapSlot),
    inId: row.dataset.swapIn,
  };
}

/** Keeps the panel as tall as it was while its next answer is out (`px`), so a swap made from it does not pull the page up under the pointer; the answer ends the hold. */
export function holdSwapsHeight(px) {
  st.holdH = Number.isFinite(px) && px > 0 ? Math.round(px) : null;
}

/**
 * After a panel draw: a click on a seat's "Show all N" / "Show top 3" button opens or closes that seat's whole frontier (the
 * panel alone is repainted); a click on a swap row (or Enter or Space on it) makes the swap through `apply({seat, slot, inId})` and the panel stays where it is (C22). One listener per panel
 * element, however often the panel is redrawn.
 */
export function wireSwaps(container, { apply = null } = {}) {
  if (!container?.addEventListener || wired.has(container)) return;
  wired.add(container);
  const make = (target) => {
    const swap = swapOfClick(target);
    if (swap && apply) apply(swap, container.querySelector?.(".sd-swaps"));
  };
  container.addEventListener("click", (e) => {
    const toggle = e.target?.closest?.("[data-swaps-toggle]");
    if (!toggle) return make(e.target);
    if (!last) return;
    const seat = Number(toggle.dataset?.swapsToggle);
    if (!Number.isInteger(seat)) return;
    if (st.open.has(seat)) st.open.delete(seat);
    else st.open.add(seat);
    repaint();
  });
  container.addEventListener("keydown", (e) => {
    if ((e.key === "Enter" || e.key === " ") && e.target?.matches?.(".sd-swaps-pick")) {
      e.preventDefault();
      make(e.target);
    }
  });
}
