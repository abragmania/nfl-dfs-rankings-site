// Classic Fill the rest (the tester's crawl F19; rules repo ruling 11:21 PM 12-24). Once he has seated or locked one to eight men on the Classic
// working lineup, the lineup carries a "Fill the rest" button, as Showdown's does; its answer (POST /api/lineup/fill, server/lineup/classic-fill.js)
// is drawn under the working lineup: the best finishes around his men, best first, by the tab's own Build score (projection; TwoGun's median on a
// Cash median board), each a whole vertical lineup card in the look of Showdown's fill cards (the same classes, public/style.css), one man per row,
// the men the finish adds marked "+", Load in its head, and a foot with its score, percent off the best lineup the tab's settings allow and its total ownership.
// The request is the Build's own (lineup-optimizer.js classicBuildRequest), so every finish obeys every setting a Build obeys. GPP and CASH are
// labelled apart (rule R102). Shown on the app and the public site (site-src/api.js postLineupFill); never in sample mode.
// One request per request body and board: answers are kept by both, so a redraw asks nothing; a change to his men or settings shows nothing old.
import { escapeHtml, money } from "./format.js?v=f66f9af479";
import { isSampleMode, postLineupFill } from "./api.js?v=f66f9af479";
import { lookMan, lookTotals, projText, ownText, missingText } from "./look-adapter.js?v=f66f9af479";
import { lookRowHtml } from "./look-row.js?v=f66f9af479";
import { paletteForRows } from "./team-palette.js?v=f66f9af479";
import { confirmHtml, anchorHtml, REPLACE_QUESTION } from "./confirm-inline.js?v=f66f9af479";
import { stepOffBestWords, isBentLimitNote, bentLimitHtml } from "./showdown/meter-face.js?v=f66f9af479"; // percent off best in Showdown's fill words: "Top", "−1.4%"; not via gpp-fill.js, which loops back through the Showdown optimizer
import { state, opt, LINEUP_SLOTS, SALARY_CAP, commit, boardRowMap, placeBySlotName } from "./lineup.js?v=f66f9af479";
import { classicBuildRequest, cashBasisInfo, lockedIds } from "./lineup-optimizer.js?v=f66f9af479";

export const FILL_COUNT = 8; // server/lineup/classic-fill.js FILL_COUNT (the browser cannot import server files)
const KEEP = 30; // answers kept; the oldest go first past this
const entries = new Map(); // sig -> { id, sig, mode, sent, status: "loading" | "ok" | "error", data, message }
const byId = new Map();
let nextId = 1;

const kindLabel = (mode) => (mode === "cash" ? "Cash" : "GPP");

/** True in a page with a board, outside sample mode (the public site answers the fill in the browser). */
function fillAllowed(board) {
  if (typeof window === "undefined" || !board) return false;
  return !isSampleMode();
}

/** The men his finishes are built around: seated men, then pool Locks (lockedIds, the ids Build sends as locks). */
const heldNow = () => lockedIds(state.slots, state.locks);

/** Whether a fill applies on this board: one to eight men held and, on Cash, a basis Cash can build on. Returns { mode, held } or null. */
export function fillApplies(board, held = heldNow(), mode = opt.mode) {
  if (!fillAllowed(board)) return null;
  if (held.length < 1 || held.length >= LINEUP_SLOTS.length) return null;
  if (mode === "cash" && cashBasisInfo(board).blocked) return null;
  return { mode, held };
}

const sigOf = (board, mode, sent) => JSON.stringify([mode, board?.generatedAt ?? null, sent]);

/** The answer for the request the page would send now, if it was asked for: the entry, or null. */
function currentEntry(board) {
  if (!fillApplies(board)) return null;
  const { sent } = classicBuildRequest(board);
  return entries.get(sigOf(board, opt.mode, sent)) ?? null;
}

/** The entry for a request; `slateNotes`: what the request itself left out (classicBuildRequest), shown first in the panel's foot (G62). */
function entryFor(board, mode, sent, slateNotes = []) {
  const sig = sigOf(board, mode, sent);
  let e = entries.get(sig);
  if (e) e.slateNotes = [...slateNotes];
  if (!e) {
    e = {
      id: `c${nextId++}`,
      sig,
      mode,
      sent,
      slateNotes: [...slateNotes],
      status: "loading",
      data: null,
      message: null,
    };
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

/** Fill the rest pressed: the request is the Build's own; one already answered is shown again without asking. */
export function askFill(board) {
  if (!fillApplies(board)) return;
  const { sent, slateNotes } = classicBuildRequest(board);
  const mode = opt.mode;
  const known = entries.has(sigOf(board, mode, sent));
  const e = entryFor(board, mode, sent, slateNotes);
  if (known && e.status !== "error") return commit();
  e.status = "loading";
  commit();
  postLineupFill(sent)
    .then((data) => {
      if (!data || typeof data !== "object") return fail(e, "The server's answer could not be read.");
      if (data.ok === false || data.error) return fail(e, data.error?.message || "The server refused the request.");
      e.status = "ok";
      e.data = data;
    })
    .catch((err) => fail(e, `Could not reach the server: ${err?.message ?? err}`))
    .finally(() => commit());
}

function fail(e, message) {
  e.status = "error";
  e.message = message;
}

/** The working lineup's Fill the rest line: the tab's label, how many men are in, and the button; "" when no fill applies. */
export function fillAskHtml(board) {
  const f = fillApplies(board);
  if (!f) return "";
  const label = kindLabel(f.mode);
  const title = `Around the men in your lineup: the ${FILL_COUNT} best ${label} finishes that keep every setting a Build keeps, best first`;
  const why = refusedWhy(currentEntry(board));
  return `<div class="cl-fill-ask"><span>${label} · ${f.held.length} in</span><button type="button" class="sd-gpp-fill-btn" data-action="cl-fill-ask" title="${escapeHtml(title)}">Fill the rest</button>${why === null ? "" : refusalHtml(why)}</div>`;
}

const closeHtml = `<button type="button" class="sd-gpp-fill-close" data-action="cl-fill-close" title="Close these finishes and go back to your lineup; nothing in it changes">✕ Close</button>`;

/** The sentence that refused a fill (the request failed, or no finish keeps the settings); null for an entry that refused nothing. */
function refusedWhy(e) {
  if (e?.status === "error") return e.message ?? "The server refused the request.";
  if (e?.status !== "ok" || e.data?.finishes?.length) return null;
  return e.data?.reason ?? "No legal lineup.";
}

const lastName = (name) =>
  name
    .replace(/(\s+(Jr\.?|Sr\.?|II|III|IV|V))+$/, "")
    .split(" ")
    .at(-1);

/** A refusal sentence as the one line the Fill the rest row shows (`line`), what else it says (`rest`) and its first sentence whole. Pure; exported for the tests. */
export function refusalLine(reason) {
  const text = String(reason).trim();
  const cut = text.search(/(?<!\b(?:Jr|Sr|St|[A-Z]))\.\s+(?=[A-Z])/);
  const first = cut === -1 ? text : text.slice(0, cut + 1);
  const rest = cut === -1 ? "" : text.slice(cut + 1).trim();
  const pair =
    /^No legal lineup: (.+?) and (.+?) play (in the same game|for the same team) and your rule "no two running backs/.exec(
      first,
    );
  let line = pair
    ? `No lineup: ${lastName(pair[1])} and ${lastName(pair[2])} share a ${pair[3].endsWith("team") ? "team" : "game"} (RB rule).`
    : first.replace(/^No legal lineup/, "No lineup");
  // The whole sentence is drawn and wraps onto a second line when it is long: a cut with dots hid who was blocking (the 👁 look, 12-31).
  return { line, rest, first };
}

/** A refused fill, on the Fill the rest row: Close, the one line, and what to do behind the "i" (a press opens it under the row). */
function refusalHtml(why) {
  const { line, rest, first } = refusalLine(why);
  const info = rest
    ? `<details class="cl-fill-why"><summary aria-label="What to do">i</summary><div class="cl-fill-why-text">${escapeHtml(rest)}</div></details>`
    : "";
  return `${closeHtml}<b class="cl-fill-no" role="status" title="${escapeHtml(first)}">${escapeHtml(line)}</b>${info.replace("Take one out of the lineup, or ", "Take one out, or ")}`;
}

/** The card's score label: "Median" on a Cash median board (the answer's basis), else "Proj". */
export function fillScoreLabel(data) {
  return data?.basis === "median" ? "Median" : "Proj";
}

/** One finish's nine rows, DraftKings slot order, as the Classic cards draw them (look-row.js); a man the finish adds carries `sd-gpp-fill-added` (the "+"). */
function rowsHtml(finish, rowById, palette, held) {
  return (finish.players ?? [])
    .map((p, i) => {
      const live = rowById.get(String(p.id)) ?? null;
      return lookRowHtml(lookMan(live ? { ...p, id: p.id } : p, live), {
        slot: LINEUP_SLOTS[i] ?? p.pos ?? "",
        kind: "card",
        palette,
        cls: held.has(String(p.id)) ? "" : "sd-gpp-fill-added",
      });
    })
    .join("");
}

const figHtml = (label, valueHtml, title = "") =>
  `<span class="sd-gpp-fill-fig"${title ? ` title="${escapeHtml(title)}"` : ""}><span class="sd-gpp-fill-fig-l">${escapeHtml(label)}</span>${valueHtml}</span>`;

/** One finish as a whole vertical card: its number, the salary it leaves and Load, the nine men, then its score, percent off best and total ownership. The first is amber. */
function cardHtml(e, finish, i, rowById, palette, held) {
  const id = `${e.id}:${i}`;
  const t = lookTotals(
    (finish.players ?? []).map((p) => ({ salary: p.salary, proj: p.proj, own: p.own })),
    { cap: SALARY_CAP },
  );
  const left = typeof finish.salary === "number" ? `${money(SALARY_CAP - finish.salary)} left` : "";
  const best = e.data?.best;
  const offWords = stepOffBestWords(finish);
  const plain = e.data?.basis === "median" ? finish.median : finish.proj; // off best reads the plain figure, as the server does
  const under = typeof best === "number" && typeof plain === "number" ? best - plain : null;
  const offTitle =
    under === null
      ? "No best lineup to compare with"
      : `${under > 0 ? `${under.toFixed(1)} pts under` : "Level with"} the slate's best legal lineup, your excludes and NO men apart (${best.toFixed(1)})`;
  const off =
    offWords === null
      ? `<span class="sd-gpp-fill-lost">—</span>`
      : `<span class="${offWords === "Top" ? "sd-gpp-fill-top" : "sd-gpp-fill-lost"}">${escapeHtml(offWords)}</span>`;
  const scoreTitle = finish.boost
    ? `Raised or cut by ${(finish.boost.rules ?? []).join(", ")}; plain projection ${projText(finish.proj)}`
    : "";
  const score = `<span class="sd-gpp-fill-proj">${escapeHtml(projText(finish.score))}</span>`;
  const own = `<span class="sd-gpp-fill-proj">${escapeHtml(missingText(t.missing, "own") ?? ownText(t.own))}</span>`;
  const confirmKey = `fill:${id}`;
  const load = anchorHtml(
    `<button type="button" class="sd-gpp-hint-load sd-gpp-fill-load" data-action="cl-fill-load" data-fill="${escapeHtml(id)}" title="${escapeHtml(`Put this ${kindLabel(e.mode)} finish in the working lineup`)}">Load</button>`,
    state.confirm === confirmKey ? confirmHtml(REPLACE_QUESTION, { data: confirmKey }) : "",
    { align: "right" },
  );
  // Load stands in the card's head, so the first finish's is on screen with a full lineup above it.
  const head = `<div class="sd-gpp-fill-card-head"><span class="sd-gpp-fill-n">${i + 1}</span>${left ? `<span class="sd-gpp-fill-left">${escapeHtml(left)}</span>` : ""}${load}</div>`;
  const foot = `<div class="sd-gpp-fill-card-foot">${figHtml(fillScoreLabel(e.data), score, scoreTitle)}${figHtml("Off top proj", off, offTitle)}${figHtml("Own", own, t.own === null ? "A man in this finish has no published ownership" : "")}</div>`;
  return `<div class="sd-gpp-fill-card${i === 0 ? " sd-gpp-fill-best" : ""}" data-cl-fill-card="${escapeHtml(id)}">${head}<div class="sd-gpp-fill-rows nl sd-look">${rowsHtml(finish, rowById, palette, held)}</div>${foot}</div>`;
}

/** The foot: what applies, each a short muted line (fewer finishes than asked, a search ended early, the server's notes). */
/** The foot's lines: the request's own notes first (`slateNotes`: men off a second slate, an unfinished rule, the QB stack notes), then
 *  fewer finishes than asked, a search ended early, and the server's notes. Pure; exported for the tests. */
export function fillFootLines(d, n, slateNotes = []) {
  const lines = (Array.isArray(slateNotes) ? slateNotes : []).filter((s) => typeof s === "string" && s);
  if (d.stoppedBy === "all" && n > 0 && n < FILL_COUNT)
    lines.push(`Only ${n} finish${n === 1 ? "" : "es"} keep${n === 1 ? "s" : ""} your settings.`);
  if (d.stoppedBy === "time") lines.push("The search ended early: more finishes may exist.");
  for (const note of Array.isArray(d.notes) ? d.notes : [])
    if (typeof note === "string" && note && !isBentLimitNote(note)) lines.push(note); // a bent team limit is said above the cards
  return lines;
}

function footHtml(d, n, slateNotes) {
  const lines = fillFootLines(d, n, slateNotes);
  return lines.length ? `<div class="sd-gpp-fill-foot">${lines.map(escapeHtml).join("<br>")}</div>` : "";
}

function panelInner(e, board) {
  const label = kindLabel(e.mode);
  const head = `<div class="sd-gpp-fill-heading"><b>${escapeHtml(`${label} finishes`)}</b>${closeHtml}</div>`;
  if (e.status === "loading") return `${head}<div class="sd-gpp-fill-note">Searching the ${label} finishes…</div>`;
  const d = e.data ?? {};
  const finishes = d.finishes ?? [];
  const rowById = boardRowMap(board);
  const palette = paletteForRows(rowById);
  const held = new Set((e.sent?.settings?.locks ?? []).map(String));
  const cards = finishes.map((f, i) => cardHtml(e, f, i, rowById, palette, held)).join("");
  const bent = bentLimitHtml(d.notes, [...state.locks].map((id) => rowById.get(String(id))?.team).filter(Boolean));
  return `${head}${bent}<div class="sd-gpp-fill-cards">${cards}</div>${footHtml(d, finishes.length, e.slateNotes)}`;
}

/** The panel's holder under the working lineup: empty until Fill the rest is pressed for this lineup and these settings. */
export function fillPanelHtml(board) {
  const e = currentEntry(board);
  // A refusal is said on the Fill the rest row, so no panel (and no "finishes" heading) is drawn for it.
  const panel = e && refusedWhy(e) === null;
  return `<div id="cl-fill-holder">${panel ? `<div class="sd-gpp-fill">${panelInner(e, board)}</div>` : ""}</div>`;
}

/** The finish `id` ("<entry>:<index>"), or null when it is gone. */
function finishOf(id) {
  const [eid, which] = String(id ?? "").split(":");
  const e = byId.get(eid);
  if (e?.status !== "ok") return null;
  return e.data?.finishes?.[Number(which)] ?? null;
}

/** Load: the finish's nine men go into the working lineup's seats as DraftKings seats them; his Locks stay locked. */
export function loadFill(id) {
  const f = finishOf(id);
  state.confirm = null;
  if (!f) return commit();
  state.slots = placeBySlotName((f.players ?? []).map((p, i) => ({ slot: LINEUP_SLOTS[i], id: String(p.id) })));
  state.addError = null;
  state.saveError = null;
  state.saveConfirm = null;
  opt.cashUndo = null; // the Undo restores a build that is no longer on the slots (removeSlot's rule)
  commit();
}

/** Load pressed: straight in when every man now seated is in the finish (nothing is lost), else the replace question beside the button. */
function requestFillLoad(id) {
  const f = finishOf(id);
  if (!f) return;
  const ids = new Set((f.players ?? []).map((p) => String(p.id)));
  const seated = state.slots.filter(Boolean).map((s) => String(s.id));
  if (seated.every((s) => ids.has(s))) return loadFill(id);
  state.confirm = `fill:${id}`;
  commit();
}

/** Close: forget this answer, so the column is his lineup again; nothing in it changes. */
export function closeFill(board) {
  const e = currentEntry(board);
  if (!e) return;
  entries.delete(e.sig);
  byId.delete(e.id);
  state.confirm = null;
  commit();
}

/** The panel's buttons after each draw (lineup-wire.js wire): Fill the rest, Close and each card's Load; the replace question's Yes is wired with the panel's other confirms. */
export function wireFill(container, board) {
  container.querySelectorAll("[data-action='cl-fill-close']").forEach((btn) => {
    btn.addEventListener("click", () => closeFill(board()));
  });
  container.querySelectorAll("[data-action='cl-fill-ask']").forEach((btn) => {
    btn.addEventListener("click", () => askFill(board()));
  });
  container.querySelectorAll("[data-action='cl-fill-load']").forEach((btn) => {
    btn.addEventListener("click", () => requestFillLoad(btn.dataset.fill));
  });
}
