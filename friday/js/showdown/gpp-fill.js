// GPP fill the rest (Adam 1:30 PM 12-24: "I could start with a shape... CPTN X + Flex Y and Flex Z and you could figure out
// what's +EV from there... not backtest +EV rather the right combination of optimal and unique"; "show the declining and
// increasing (in separate directions) tradeoffs of each"). On the GPP tab, once he has locked one to five seats, the working
// lineup carries a "Fill the rest" button; its answer (POST .../lineup/gpp-fill, server/showdown/gpp-fill.js) is drawn in the
// right-hand column directly under the working lineup, as NBA's "Suggested finishes" column is (Adam 12-24: the full-width
// cards were "spread out too wide... not attractive, not that helpful, not that intuitive... look to NBA for visual
// inspiration"). Adam 5:35 PM 12-24: "I want to see the optimal v unique tradeoffs of the lineup. Visually and clearly. No
// bullshit explanatory text keep it looking sleek... make it clear what I'm looking at... And # of copies per 100k". So: one
// small chart (projected points across, copies per 100,000 entries up on a log scale, fewer copies higher), each finish a
// numbered dot on the frontier line; under it, side by side, one whole vertical lineup card per finish with the same number
// (Adam 7:19 PM 12-24: "The rest button should SHOW ME LINEUPS. VERTICAL"): the Lineups tab's own card rows, Captain then the
// five FLEX, the men it adds marked "+", and a foot with its projection, points off the top, copies per 100k and Load. The top
// finish is amber (it is only the top projection; no other judgement is made). Hovering or focusing a card or its dot lights
// both and previews its men, ghosted, in the working lineup's empty seats; Load commits it.
// Every word says GPP (Adam 1:34 PM 12-24: "CLEARLY labeled under GPP so there's no confusion").
// The Cash tab has the same button (tester's crawl F18): its finishes are the highest projected, best first, with no chart and
// no copies, and every word says CASH (rule R102). Each card's "Off best" is percent off the slate's best lineup (crawl F23).
// Shown on the live app only: never on the public site (desktop only) or in sample mode.
// One request per lock set and board: answers are kept by the body and the board build, so a redraw asks nothing.
import { escapeHtml, money } from "../format.js?v=237ca287a4";
import { isSampleMode } from "../api.js?v=237ca287a4";
import { postShowdownGppFill } from "./api.js?v=237ca287a4";
import { optimizerState, optimizerLive, seatedNow } from "./optimizer.js?v=237ca287a4";
import { parseGppWithin, teamLimitsOf, teamLimitProblem, stacksSettings } from "./optimizer-state.js?v=237ca287a4";
import { stacksProblem } from "./stacks-view.js?v=237ca287a4"; // the tab's stacks: a box out of range, said as Build says it
import { requestRules } from "./rules-view.js?v=237ca287a4"; // the tab's group limits and if-then rules (Adam 8:22 PM 12-24)
import { copiesText, COPIES_FLOOR } from "./field-explain.js?v=237ca287a4";
import { stepOffBestWords, isBentLimitNote, bentLimitHtml } from "./meter-face.js?v=237ca287a4"; // percent off best, as the meter and the GPP build cards show it (crawl F23)
import { requestFailureText } from "./read-json.js?v=237ca287a4";
import { confirmHtml, anchorHtml, REPLACE_QUESTION } from "../confirm-inline.js?v=237ca287a4";
import { findRow, SALARY_CAP, savedLineupSlotHtml } from "./lineup-saved.js?v=237ca287a4";
import { showdownPalette } from "./lineup-look.js?v=237ca287a4";
import { slotPlayerHtml } from "./lineup-slots.js?v=237ca287a4";
import { SD_LOOK_ROWS } from "./card-rows.js?v=237ca287a4";

export const FILL_TITLE = "finishes"; // after the tab's label: "GPP finishes", "Cash finishes"
const HOLDER_ID = "sd-gpp-fill-holder";
const KEEP = 50; // answers kept; the oldest go first past this
const entries = new Map(); // sig -> { id, sig, key, body, status: "loading"|"ok"|"error", data, message }
const byId = new Map();
let nextId = 1;

/** True on the live app (not the site, not sample mode). */
function fillAllowed() {
  if (typeof window === "undefined") return false;
  if (isSampleMode()) return false;
  return optimizerLive();
}

const onBoard = (board, id) =>
  (board?.rows ?? []).some((r) => String(r.id) === id || (r.cptId != null && String(r.cptId) === id));

/** The tab a fill is for: "gpp" or "cash" (tester's crawl F18: Cash has the same button), or null for neither. */
export function fillKind(ks) {
  return ks?.mode === "gpp" || ks?.mode === "cash" ? ks.mode : null;
}

/** The tab's own label, every word of the panel carrying it (rule R102: GPP and CASH never pooled, always labelled). */
const kindLabel = (kind) => (kind === "cash" ? "Cash" : "GPP");

/**
 * The tab's rules as the fill route takes them, one copy for Fill the rest and the meter map's frontier (frontier-body.js):
 * { rules: { excludes, no?, teamLimits?, stacks?, lineupRules? } } (each sent only while it is on), or { problem }, a sentence:
 * team limits no lineup could keep, or a stack box out of range.
 */
export function tabRules(g, board) {
  // The tab's team limits hold on every finish; limits no lineup could keep say why.
  const limitProblem = teamLimitProblem(g, board);
  if (limitProblem) return { problem: limitProblem };
  const teamLimits = teamLimitsOf(g, board);
  // The tab's stacks hold on every finish; a stack box out of range says why, as for Build.
  const stackProblem = stacksProblem(g.stacks);
  if (stackProblem) return { problem: stackProblem };
  const stacks = stacksSettings(g.stacks);
  // The tab's NO men, obeyed by the server as Build obeys them (sent only when someone is on NO, as Build sends it); an
  // id this board lacks is named in the answer's foot by the server.
  const no = [...(g.no ?? [])].map(String);
  const lineupRules = requestRules(g); // the tab's group limits and if-then rules, every finish keeps them (Adam 8:22 PM 12-24)
  return {
    rules: {
      excludes: [...(g.excludes ?? [])].map(String),
      ...(no.length ? { no } : {}),
      ...(teamLimits ? { teamLimits } : {}),
      ...(stacks ? { stacks } : {}),
      ...(lineupRules ? { lineupRules } : {}),
    },
  };
}

/**
 * The fill body from the tab's settings: { kind, body } ({ locks, includes, excludes, no?, withinPct (GPP only), teamLimits?,
 * stacks? }), { kind, problem } (a sentence: the Within % dial is not a number, team limits no lineup could keep, or a stack
 * box out of range), or null when no fill
 * applies (neither tab, no lock, or all six seats locked). Locks are the tab's locks on this board. A Cash body has no Within
 * %: its finishes are ranked by projection alone.
 */
export function fillBody(ks, board, seated = []) {
  const kind = fillKind(ks);
  if (!kind) return null;
  const cash = kind === "cash";
  const g = (cash ? ks.cash : ks.gpp) ?? {};
  // A man put in a seat counts as held, as Build holds him: Fill the rest shows from the first man placed, locked or not (Adam 6:41 PM 12-24).
  const excluded = new Set([...(g.excludes ?? [])].map(String));
  const held = [...new Set([...(g.locks ?? []), ...seated].map(String))].filter((id) => !excluded.has(id));
  const locks = held.filter((id) => onBoard(board, id));
  if (locks.length < 1 || locks.length > 5) return null;
  const withinPct = cash ? null : parseGppWithin(g.gppWithin);
  if (Number.isNaN(withinPct))
    return { kind, problem: "Tracked players' shapes: Max % below best must be a number from 0 to 100." };
  const { rules, problem } = tabRules(g, board);
  if (problem) return { kind, problem: `${kindLabel(kind)} fill the rest: ${problem}` };
  return {
    kind,
    body: {
      locks,
      includes: [...(g.includes ?? [])].map(String),
      ...rules,
      ...(cash ? {} : { withinPct }),
    },
  };
}

const sigOf = (key, board, body, kind = "gpp") =>
  JSON.stringify([key, kind, board?.generatedAt ?? null, board?.figures?.key ?? null, body]);

function entryFor(key, board, body, kind = "gpp") {
  const sig = sigOf(key, board, body, kind);
  let e = entries.get(sig);
  if (!e) {
    e = { id: `f${nextId++}`, sig, key, kind, body, status: "loading", data: null, message: null };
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
  const b = fillBody(optimizerState().ks, board, seatedNow(board));
  if (!b?.body) return null;
  return entries.get(sigOf(key, board, b.body, b.kind)) ?? null;
}

function ask(key, board) {
  const b = fillBody(optimizerState().ks, board, seatedNow(board));
  if (!b?.body) return;
  const known = entries.has(sigOf(key, board, b.body, b.kind));
  const e = entryFor(key, board, b.body, b.kind);
  repaint(key, board, true);
  if (known && e.status !== "error") return;
  e.status = "loading";
  postShowdownGppFill(e.key, e.body, undefined, e.kind === "cash" ? "cash" : undefined)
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
  const b = fillBody(optimizerState().ks, board, seatedNow(board));
  if (!b) return "";
  if (b.problem) return `<div class="sd-gpp-fill-ask sd-gpp-hint-error">${escapeHtml(b.problem)}</div>`;
  const n = b.body.locks.length;
  const title =
    b.kind === "cash"
      ? "Around the men in your seats: the highest-projected Cash finishes, best first"
      : "Around the men in your seats: the highest-projected finish, then the best finish at each lower copies level, to see what each step of uniqueness costs in points";
  return `<div class="sd-gpp-fill-ask"><span>${kindLabel(b.kind)} · ${n} in</span><button type="button" class="sd-gpp-fill-btn" data-action="sd-fill-ask" title="${escapeHtml(title)}">Fill the rest</button></div>`;
}

/** A copies figure as the rows show it: "42 / 100k", "<0.01 / 100k", or "—" when there is none. The fill body sends no field,
 *  so the server counts copies in its default field of 100,000 entries (server/lineup/sd-uniqueness.js DEFAULT_FIELD): the
 *  figure already is copies per 100,000 and is shown as it comes. */
export function per100kText(c) {
  const t = copiesText(c);
  return t === null ? "—" : `${t} / 100k`;
}

/** A finish's six men as the Showdown Lineups tab's saved card draws them (lineup-saved.js savedLineupSlotHtml: one man per
 *  row, his position, salary, projection and ownership, the Captain's own figures), Captain first. The men the finish adds
 *  carry `sd-gpp-fill-added` (a "+" before the name); the men Adam already put in are drawn plain. */
function sixRowsHtml(step, board) {
  const palette = showdownPalette(board);
  const slots = [...step.slots].sort((a, b) => (a.slot === "CPT" ? 0 : 1) - (b.slot === "CPT" ? 0 : 1));
  return slots
    .map((s) => {
      const slot = s.slot === "CPT" ? "CPT" : "FLEX";
      const row = findRow(board, s.id) ?? findRow(board, s.personId) ?? null;
      const snap = { playerId: s.id, name: s.name, pos: s.pos, team: s.team, salary: null };
      const html = savedLineupSlotHtml({ slot, row, snap }, palette, undefined, board);
      // The row's own element is the first class attribute in its markup.
      return s.locked ? html : html.replace(`class="`, `class="sd-gpp-fill-added `);
    })
    .join("");
}

/** A row's hover title: the salary the finish leaves and the full names of the men it adds. */
function rowTitle(step) {
  const left = typeof step.salary === "number" ? `${money(SALARY_CAP - step.salary)} left` : "salary unknown";
  const names = step.slots
    .filter((s) => !s.locked)
    .map((s) => `${s.name ?? ""}${s.slot === "CPT" ? " (CPT)" : ""}`)
    .join(", ");
  return `${names} · ${left}`;
}

function loadHtml(e, i, confirm) {
  const id = `${e.id}:${i}`;
  const key = `load:fill:${id}`;
  const btn = `<button type="button" class="sd-gpp-hint-load sd-gpp-fill-load" data-action="sd-fill-load" data-fill="${escapeHtml(id)}" title="${escapeHtml(`Fill in this ${kindLabel(e.kind)} finish`)}">Load</button>`;
  return anchorHtml(btn, confirm === key ? confirmHtml(REPLACE_QUESTION, { data: key }) : "", { align: "right" });
}

/** A step's points-off-the-top words, read from its figure, not its place: "top" only when it gives nothing up (when the top
 *  finish has no copies figure the first step is lower than it and says by how much), else "−3.1". The card's hover. */
export function stepLostWords(step) {
  return typeof step?.lost === "number" && step.lost > 0 ? `−${step.lost.toFixed(1)}` : "top";
}

export { stepOffBestWords } from "./meter-face.js?v=237ca287a4"; // its one copy lives there, so Classic's fill need not load this file

/** The card's score label: "Median" for a TwoGun Cash fill, which ranks by TwoGun's median (the answer's `basis`), else "Proj". */
export function fillFigureLabel(data) {
  return data?.basis === "median" ? "Median" : "Proj";
}

/** One labelled figure in a card's foot. */
const figHtml = (label, valueHtml) =>
  `<span class="sd-gpp-fill-fig"><span class="sd-gpp-fill-fig-l">${escapeHtml(label)}</span>${valueHtml}</span>`;

/** One finish as a whole vertical lineup card (Adam 7:19 PM 12-24: "SHOW ME LINEUPS. VERTICAL"): its number (the chart dot's)
 *  the salary it leaves and Load, the six men one per row, then the foot: projection, percent off best (plain on GPP, where far off is no fault by itself, Adam 12-29) and copies
 *  per 100k. The top card is amber; `n` is the number shown ("?" for the set-apart top with no copies figure). */
function finishCardHtml(e, step, which, n, confirm, board, extraCls, title = rowTitle(step)) {
  // Percent off the slate's best, never raw points (crawl F23); the points off this fill's own top are on hover.
  const lostWords = stepLostWords(step);
  const offWords = stepOffBestWords(step);
  const offTitle = ` title="${escapeHtml(lostWords === "top" ? "The top finish here" : `${lostWords} pts under the top finish here`)}"`;
  const off =
    offWords === null
      ? `<span class="sd-gpp-fill-lost"${offTitle}>—</span>`
      : offWords === "Top"
        ? `<span class="sd-gpp-fill-top"${offTitle}>Top</span>`
        : `<span class="${e.kind === "cash" ? "sd-gpp-fill-lost" : "sd-gpp-fill-proj"}"${offTitle}>${escapeHtml(offWords)}</span>`;
  const id = `${e.id}:${which}`;
  const left = typeof step.salary === "number" ? `${money(SALARY_CAP - step.salary)} left` : "";
  // Load stands in the card's head, so the first finish's is on screen with a full lineup above it.
  const head = `<div class="sd-gpp-fill-card-head"><span class="sd-gpp-fill-n">${escapeHtml(String(n))}</span>${left ? `<span class="sd-gpp-fill-left">${escapeHtml(left)}</span>` : ""}${loadHtml(e, which, confirm)}</div>`;
  // A Cash finish carries no copies figure: it is ranked by projection alone (rule R102).
  const copies =
    e.kind === "cash"
      ? ""
      : figHtml("Copies", `<span class="sd-gpp-fill-copies">${escapeHtml(per100kText(step.copies))}</span>`);
  // A rule's raise or cut changed this finish (Adam 8:22 PM 12-24): its raised total beside Proj, the rules on hover (the server ranked it by this total).
  const b = step.boost;
  const adj =
    b && typeof b.proj === "number" && Array.isArray(b.rules) && b.rules.length
      ? figHtml(
          "Adj",
          `<span class="sd-gpp-fill-proj" title="${escapeHtml(`Raised or cut by ${b.rules.map((r) => `"${r}"`).join(", ")}`)}">${escapeHtml(b.proj.toFixed(1))}</span>`,
        )
      : "";
  const foot = `<div class="sd-gpp-fill-card-foot">${figHtml(fillFigureLabel(e.data), `<span class="sd-gpp-fill-proj">${escapeHtml(step.proj.toFixed(1))}</span>`)}${adj}${figHtml("Off top proj", off)}${copies}</div>`;
  return `<div class="sd-gpp-fill-card${extraCls}" data-fill-card="${escapeHtml(id)}" tabindex="0" title="${escapeHtml(title)}">${head}<div class="sd-gpp-fill-rows ${SD_LOOK_ROWS}">${sixRowsHtml(step, board)}</div>${foot}</div>`;
}

function stepHtml(e, step, i, confirm, board) {
  return finishCardHtml(e, step, i, i + 1, confirm, board, i === 0 ? " sd-gpp-fill-best" : "");
}

/** Tick values for the copies axis (log10 bounds lo..hi): whole decades when the range spans two or more, else 1, 2 and 5 of
 *  each decade; at most five. */
function copiesTicks(lo, hi) {
  const decades = Math.floor(hi) - Math.ceil(lo) + 1;
  const mults = decades >= 2 ? [1] : [1, 2, 5];
  const out = [];
  for (let k = Math.floor(lo); k <= Math.ceil(hi); k++)
    for (const m of mults) {
      const v = m * 10 ** k;
      const l = Math.log10(v);
      if (l >= lo - 1e-9 && l <= hi + 1e-9) out.push(v);
    }
  if (out.length <= 5) return out;
  const every = Math.ceil(out.length / 5);
  return out.filter((_, i) => i % every === 0);
}

const tickText = (v) => (v >= 1000 ? `${Number((v / 1000).toPrecision(2))}k` : String(Number(v.toPrecision(2))));

function niceStep(span, n) {
  const raw = span / n;
  const p = 10 ** Math.floor(Math.log10(raw));
  const m = raw / p;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p;
}

// The chart's drawing box in its own units (the SVG scales with the panel's width, so its text scales with it).
const CH = { w: 360, h: 118, l: 30, r: 10, t: 16, b: 24 };

/** The trade-off chart: projected points across (higher right), copies per 100,000 up on a log scale (fewer copies higher),
 *  each step a numbered dot on the frontier line; the top step amber. Hover a dot to light its row. */
function chartHtml(e, d, steps) {
  const pw = CH.w - CH.l - CH.r;
  const ph = CH.h - CH.t - CH.b;
  const projs = steps.map((s) => s.proj);
  const logs = steps.map((s) => Math.log10(Math.max(s.copies, COPIES_FLOOR)));
  let xLo = Math.min(...projs);
  let xHi = Math.max(...projs);
  const xPad = Math.max((xHi - xLo) * 0.08, 0.5);
  xLo -= xPad;
  xHi += xPad;
  let yLo = Math.min(...logs);
  let yHi = Math.max(...logs);
  const yPad = Math.max((yHi - yLo) * 0.12, 0.15);
  yLo -= yPad;
  yHi += yPad;
  const x = (p) => CH.l + ((p - xLo) / (xHi - xLo)) * pw;
  const y = (l) => CH.t + ((l - yLo) / (yHi - yLo)) * ph;
  const f = (n) => n.toFixed(1);
  const ticks = copiesTicks(yLo, yHi);
  // A narrow range can hold no 1, 2 or 5: the highest and lowest figures are marked instead.
  const marks = ticks.length ? ticks : [...new Set([Math.max(...logs), Math.min(...logs)])].map((l) => 10 ** l);
  const grid = marks
    .map((v) => {
      const yy = f(y(Math.log10(v)));
      return `<line class="sd-gpp-fill-grid" x1="${CH.l}" x2="${CH.w - CH.r}" y1="${yy}" y2="${yy}"/><text class="sd-gpp-fill-tk" x="${CH.l - 4}" y="${yy}" text-anchor="end" dominant-baseline="middle">${escapeHtml(tickText(v))}</text>`;
    })
    .join("");
  const step = niceStep(xHi - xLo, 5);
  const xTicks = [];
  for (let v = Math.ceil(xLo / step) * step; v <= xHi + 1e-9; v += step) xTicks.push(v);
  const base = CH.t + ph;
  const xAxis = `<line class="sd-gpp-fill-axis" x1="${CH.l}" x2="${CH.w - CH.r}" y1="${base}" y2="${base}"/>${xTicks
    .map(
      (v) =>
        `<text class="sd-gpp-fill-tk" x="${f(x(v))}" y="${base + 10}" text-anchor="middle">${escapeHtml(v.toFixed(step < 1 ? 1 : 0))}</text>`,
    )
    .join("")}`;
  const labels = `<text class="sd-gpp-fill-ax" x="${CH.l - 4}" y="8" text-anchor="start">Copies per 100k</text><text class="sd-gpp-fill-ax" x="${CH.w - CH.r}" y="${CH.h - 2}" text-anchor="end">Proj pts</text>`;
  const pts = steps.map((s, i) => [x(s.proj), y(logs[i])]);
  const line = `<polyline class="sd-gpp-fill-line" points="${pts.map(([a, b]) => `${f(a)},${f(b)}`).join(" ")}"/>`;
  const dots = steps
    .map((s, i) => {
      const id = `${e.id}:${i}`;
      const [cx, cy] = pts[i];
      return `<g class="sd-gpp-fill-pt${i === 0 ? " sd-gpp-fill-best" : ""}" data-fill-dot="${escapeHtml(id)}"><title>${escapeHtml(`${i + 1} · ${s.proj.toFixed(1)} pts · ${per100kText(s.copies)}`)}</title><circle cx="${f(cx)}" cy="${f(cy)}" r="5.5"/><text x="${f(cx)}" y="${f(cy)}" text-anchor="middle" dominant-baseline="central">${i + 1}</text></g>`;
    })
    .join("");
  // How the steps were found goes to the chart's hover only (Adam 5:35 PM 12-24: no explanatory text on the face).
  const found = d.frontierSize ?? steps.length;
  const how = `Each step is the highest projection with at most 90% of the copies of the step before it; ${steps.length === found ? `${found} found` : `${steps.length} of ${found} shown, spread evenly by copies`}, down to within ${e.body.withinPct}% of the top${typeof d.floor === "number" ? ` (${d.floor.toFixed(2)} pts)` : ""}. Copies are the lineup meter's estimate in a field of 100,000 entries.`;
  return `<svg class="sd-gpp-fill-chart" viewBox="0 0 ${CH.w} ${CH.h}" role="img" aria-label="GPP finishes: projected points against copies per 100,000 entries"><title>${escapeHtml(how)}</title>${grid}${xAxis}${labels}${line}${dots}</svg>`;
}

/** The foot: only what applies, each one short muted line (search stopped early, a team limit lifted); "" when nothing
 *  applies. The seats with no ownership are no longer a line here (Adam 7:19 PM 12-24 had it cut): the heading's hover names
 *  them (blanksTitle). */
function footHtml(d) {
  const lines = [];
  if (d.stoppedBy === "time") lines.push(escapeHtml("Search hit its time limit: more unique finishes may exist."));
  if (d.stoppedBy === "steps") lines.push(escapeHtml("Search hit its step limit: more unique finishes may exist."));
  for (const n of Array.isArray(d.notes) ? d.notes : [])
    if (typeof n === "string" && n && !isBentLimitNote(n)) lines.push(escapeHtml(n)); // a bent team limit is said above the cards (bentHtml)
  return lines.length ? `<div class="sd-gpp-fill-foot">${lines.join("<br>")}</div>` : "";
}

/** The seats no finish could use (no ownership or no projection), named for the heading's hover; "" when none. */
function blanksTitle(d) {
  const blanks = Array.isArray(d?.blanks) ? d.blanks : [];
  if (!blanks.length) return "";
  const names = blanks.map((b) => `${b.name} (${b.seat === "CPT" ? "Captain" : "FLEX"})`).join(", ");
  return `${blanks.length} seat${blanks.length === 1 ? "" : "s"} left out, no ownership or projection: ${names}`;
}

/** A team limit his men bent, as the warning under the finishes' heading. */
function bentHtml(e, board) {
  const ks = optimizerState().ks;
  const ids = (e.kind === "cash" ? ks?.cash : ks?.gpp)?.locks ?? [];
  return bentLimitHtml(e.data?.notes, [...ids].map((id) => findRow(board, id)?.team).filter(Boolean));
}

function panelInner(e, board, confirm) {
  // His men are in every card (unmarked), so the heading names nobody (rule R97: a lineup's men are never a sentence).
  const d = e.data ?? {};
  const hover = e.status === "ok" ? blanksTitle(d) : "";
  const label = kindLabel(e.kind);
  const head = `<div class="sd-gpp-fill-heading"${hover ? ` title="${escapeHtml(hover)}"` : ""}><b>${escapeHtml(`${label} ${FILL_TITLE}`)}</b><button type="button" class="sd-gpp-fill-close" data-action="sd-fill-close" title="Close these finishes and go back to your lineup; nothing in it changes">✕ Close</button></div>`;
  if (e.status === "loading") return `${head}<div class="sd-gpp-fill-note">Searching the ${label} finishes…</div>`;
  if (e.status === "error")
    return `${head}<div class="sd-gpp-hint-error">${label} fill the rest: ${escapeHtml(e.message ?? "")}</div>`;
  const steps = Array.isArray(d.steps) ? d.steps : [];
  const unknown = d.unknownTop ? unknownHtml(e, d.unknownTop, confirm, board) : "";
  if (!steps.length) {
    const rows = unknown ? `<div class="sd-gpp-fill-cards">${unknown}</div>` : "";
    return `${head}${bentHtml(e, board)}<div class="sd-gpp-fill-note">${escapeHtml(d.reason ?? "No finish was found.")}</div>${rows}${footHtml(d)}`;
  }
  const cards = steps.map((s, i) => stepHtml(e, s, i, confirm, board)).join("");
  // A Cash fill has no copies, so no optimal-to-unique chart: its cards are simply best first.
  const chart = e.kind === "cash" ? "" : chartHtml(e, d, steps);
  return `${head}${bentHtml(e, board)}${chart}<div class="sd-gpp-fill-cards">${cards}${unknown}</div>${footHtml(d)}`;
}

/** The words after the set-apart top finish's men: why it has no copies estimate (the server's `why`, naming the seats). */
export function unknownWhyWords(step) {
  const why = typeof step?.why === "string" && step.why !== "" ? `: ${step.why}` : "";
  return `has no copies estimate${why}, so it is not on the ladder.`;
}

/** The set-apart top finish (no copies figure) as one muted card after the others: "?" for its number, no dot on the chart; why
 *  it has no figure is its hover. */
function unknownHtml(e, step, confirm, board) {
  const title = `${rowTitle(step)} · The highest-projected GPP finish ${unknownWhyWords(step)}`;
  return finishCardHtml(e, { ...step, copies: null }, "top", "?", confirm, board, " sd-gpp-fill-unknown", title);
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

/** The tab's stacks changed with no redraw (stacks-view.js wireStacks): the working lineup's Fill the rest line and the panel are
 *  drawn again in place for the new settings. The answers are kept by the body, which holds the stacks, so a panel asked under
 *  other stacks empties (no Load is left that would break the new ones) until he asks again; a bad stack box is said on the line. */
export function repaintFillHolder() {
  if (typeof document === "undefined" || lastKey === null || !lastBoard) return;
  const ask = document.querySelector(".sd-gpp-fill-ask");
  if (ask) ask.outerHTML = fillAskHtml(lastKey, lastBoard);
  repaint(lastKey, lastBoard, false);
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
  const e = byId.get(String(id ?? "").split(":")[0]);
  return {
    name: `the ${kindLabel(e?.kind)} fill`,
    slots: step.slots.map((s) => ({ slot: s.slot, playerId: s.id, personId: s.personId })),
  };
}

/** The mode tab a finish was asked under, "gpp" or "cash": its Load goes to that tab's working lineup (a Cash finish went to the GPP
 *  lineup until 12-31). Unknown ids answer "gpp". */
export function fillModeOf(id) {
  return byId.get(String(id ?? "").split(":")[0])?.kind === "cash" ? "cash" : "gpp";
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

// The hover preview: a hovered row or chart dot lights both, and the finish's men are drawn, ghosted, into the working lineup's
// empty seats by swapping each empty seat's element for a ghost row; leaving swaps the original elements back (their click
// wiring untouched). A redraw that replaced the lineup meanwhile leaves nothing to restore.
let preview = null; // { id, lit: [row and dot elements], swaps: [{ orig, ghost }] }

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

function startPreview(id) {
  endPreview();
  const step = stepOf(id);
  if (!step) return;
  // Step ids are "f<n>:<index>" or "f<n>:top": safe inside a quoted attribute selector.
  const lit = [...document.querySelectorAll(`[data-fill-card="${id}"],[data-fill-dot="${id}"]`)];
  for (const el of lit) el.classList.add("sd-gpp-fill-previewing");
  const swaps = [];
  preview = { id, lit, swaps };
  const wk = document.getElementById("sd-lineup-wk");
  if (!wk || !lastBoard) return;
  const seated = new Set([...wk.querySelectorAll(".sd-slot[data-card-id]")].map((el) => el.dataset.cardId));
  const isSeated = (s) => seated.has(String(s.personId)) || seated.has(String(s.id));
  const men = step.slots.filter((s) => !isSeated(s));
  const palette = showdownPalette(lastBoard);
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
}

function endPreview() {
  if (!preview) return;
  for (const { orig, ghost } of preview.swaps) if (ghost.isConnected) ghost.replaceWith(orig);
  for (const el of preview.lit) el.classList.remove("sd-gpp-fill-previewing");
  preview = null;
}

/** The step id of the row or chart dot `node` is in, or null. */
function fillIdAt(node) {
  const el = node?.closest?.("[data-fill-card],[data-fill-dot]");
  return el ? (el.dataset.fillCard ?? el.dataset.fillDot ?? null) : null;
}

function onEnter(ev) {
  const id = fillIdAt(ev.target);
  if (id && preview?.id !== id) startPreview(id);
}

function onLeave(ev) {
  if (!preview || fillIdAt(ev.target) !== preview.id) return;
  if (fillIdAt(ev.relatedTarget) === preview.id) return;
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
    // The one way back from the finishes (Adam 6:55 PM 12-31): Close forgets this answer, so the column is his lineup again.
    if (ev.target?.closest?.("[data-action='sd-fill-close']") && lastBoard) {
      const cur = currentEntry(lastKey, lastBoard);
      if (cur) {
        entries.delete(cur.sig);
        byId.delete(cur.id);
      }
      return repaint(lastKey, lastBoard, false);
    }
    const load = ev.target?.closest?.("[data-action='sd-fill-load']");
    if (load) {
      endPreview();
      return onLoad(load.dataset.fill);
    }
    // A tapped chart dot lights its row (no hover on a touch screen) and brings the row into view.
    const dot = ev.target?.closest?.("[data-fill-dot]");
    if (dot) {
      const id = dot.dataset.fillDot;
      if (preview?.id !== id) startPreview(id);
      document.querySelector(`[data-fill-card="${id}"]`)?.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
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
