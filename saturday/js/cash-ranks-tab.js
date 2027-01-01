// The Cash ranks tab (Adam, NBA port 2, "Cash ranks"; NBA's public screen copied as an idea and layout, not its code). For the slate on screen it asks
// the Optimizer's own cash build for the best lineups (the request a Cash Build sends, with the count raised: cash-ranks.js cashRanksRequest), keeps
// those within 1.5% of the best and shows, for each man, the share of them he is in: the must-plays big across the top, then a column per position,
// and the best lineup right now on the right. Lock, Exclude and In / Out are the Cash Optimizer's own state and writers (the same calls its pool
// makes), so this tab and the Optimizer's Cash tab never differ. Opening this tab never changes the Optimizer: when the Optimizer is on GPP, the Cash build
// is read and written in the browser memory where the Cash tab keeps it (withCash), and the GPP state on screen is put back untouched. A change re-runs the build.
// No projection, floor or reason of its own: every figure is the board's or the build's. app.js draws it (renderCashRanks) and wires In / Out.
import { store, activeSlateRows } from "./state.js?v=d26e1d470e";
import { escapeHtml, money, dec1, dec2, pct1 } from "./format.js?v=d26e1d470e";
import { state, opt, commit, syncLineupState, dkIdentity, LINEUP_SLOTS } from "./lineup.js?v=d26e1d470e";
import { lockPool, unlockPool, removeSlot, toggleExclude } from "./lineup-slots.js?v=d26e1d470e";
import { restoreModeLineup, saveClassicMemory, currentMemoryKey } from "./lineup-memory-sync.js?v=d26e1d470e";
import { readMemory } from "./memory.js?v=d26e1d470e";
import { classicBuildRequest } from "./lineup-optimizer.js?v=d26e1d470e";
import { postLineupGenerate } from "./api.js?v=d26e1d470e";
import { LOOK_ONLY_PAGE } from "./look-only.js?v=d26e1d470e";
import { playerIdentityHtml, matchupPillText, teamLogoHtml } from "./player-row.js?v=d26e1d470e";
import { posPillHtml } from "./showdown/table.js?v=d26e1d470e";
import { statusSegHtml, statusSettingOf, statusSwitchHtml } from "./status-switch.js?v=d26e1d470e";
import { savedLineupSlotHtml, capShortHtml } from "./look-lineups.js?v=d26e1d470e";
import { lookHeadRowHtml, fitNames } from "./look-row.js?v=d26e1d470e";
import { lookTotals } from "./look-adapter.js?v=d26e1d470e";
import { paletteForRows } from "./team-palette.js?v=d26e1d470e";
import {
  cashRanksRequest,
  nearBest,
  nearBestCountText,
  shareText,
  shareOfText,
  playerShares,
  rankColumns,
  lineupTotal,
  stopNoteOf,
  CASH_RANK_POSITIONS,
} from "./cash-ranks.js?v=d26e1d470e";

/** The Cash build into `state` while the Optimizer is on GPP: the browser memory's copy for this slate (the one the Cash tab restores), else the page-only stash the
 *  mode switch keeps (swapModeStash), else empty. */
function loadCashBuild(board) {
  const entry = readMemory().classic?.slates?.[currentMemoryKey()];
  if (entry?.lineups?.cash) {
    restoreModeLineup(board, entry, "cash");
    return;
  }
  const s = opt.stash?.cash;
  state.slots =
    Array.isArray(s?.slots) && s.slots.length === LINEUP_SLOTS.length
      ? s.slots.map((x, i) => (x && x.id != null ? { id: String(x.id), slot: LINEUP_SLOTS[i] } : null))
      : new Array(LINEUP_SLOTS.length).fill(null);
  state.locks = new Set((s?.locks ?? []).map(String));
  state.lockSeated = new Set((s?.lockSeated ?? []).map(String));
  state.excludes = new Set((s?.excludes ?? []).map(String));
  state.includes = new Set();
}

/**
 * Runs `fn` on the Cash Optimizer's build without switching the Optimizer. On Cash it runs on the state as it is (a write is committed as a pool click is). On GPP the
 * Cash build is loaded into `state` for the call only, under the Cash mode; a write is saved where the Cash tab keeps it (the memory and the stash); then the GPP
 * build, its messages and the mode are put back exactly, all before anything is drawn. A refusal the call left (a Lock that does not fit) is kept for this tab
 * (view.message). Returns what `fn` returns.
 */
function withCash(board, fn, { write = false } = {}) {
  const before = { id: state.addErrorId, text: state.addError };
  if (opt.mode === "cash") {
    const out = fn();
    if (write) {
      if (state.addError && (state.addErrorId !== before.id || state.addError !== before.text))
        view.message = { id: state.addErrorId, text: state.addError };
      commit();
    }
    return out;
  }
  const keep = {
    slots: state.slots,
    locks: state.locks,
    lockSeated: state.lockSeated,
    excludes: state.excludes,
    includes: state.includes,
    addError: state.addError,
    addErrorId: state.addErrorId,
    addTone: state.addTone,
  };
  const keepUndo = opt.cashUndo;
  const keepMode = opt.mode;
  opt.mode = "cash";
  try {
    loadCashBuild(board);
    state.addError = null;
    state.addErrorId = null;
    const out = fn();
    if (write) {
      if (state.addError) view.message = { id: state.addErrorId, text: state.addError };
      saveClassicMemory(); // under "cash", where the Cash tab's switch restores it from
      const stashed = opt.stash?.cash ?? {};
      opt.stash = {
        ...(opt.stash ?? {}),
        cash: {
          slots: state.slots.map((s) => (s ? { ...s } : null)),
          locks: [...state.locks],
          lockSeated: [...state.lockSeated],
          excludes: [...state.excludes],
          loadedId: stashed.loadedId ?? null,
          saveName: stashed.saveName ?? "",
        },
      };
    }
    return out;
  } finally {
    opt.mode = keepMode;
    opt.cashUndo = keepUndo;
    Object.assign(state, keep);
  }
}

/** How many men a position column shows before its "N more" button: the top one large, then this many compact. */
const COMPACT_SHOWN = 4;

// Page-only: the last run, what it was asked for, and which columns are opened past their first few.
const view = {
  running: false,
  queued: false,
  result: null,
  error: "",
  errorTone: "error",
  askedBoard: null,
  askedJson: null,
  slate: null, // the week and slate the answer on screen is for (slateOf)
  open: {},
  stale: false, // the last run failed, so the answer on screen is the one before it, from the earlier settings
  message: null, // {id, text}: the refusal his last Lock here left, beside that man's card
};
let panel = null;

const redraw = () => store.set({}); // renderDynamic draws the tab again (and starts a run when what it would ask has changed)

const LOOK_ONLY_LINE = "Look only: Cash ranks is not worked out in this view";

/** The answer of one run, in the tab's own terms. */
function resultOf(data, board, ms, askedCount) {
  const rowById = new Map((board?.rows ?? []).map((r) => [String(r.id), r]));
  const basis = data.basis ?? null;
  const lineups = Array.isArray(data.lineups) ? data.lineups : [];
  // Short of the count asked means "at least" only when the build was cut off; a build that finished short ran out of legal lineups,
  // so its count is the whole count.
  const near = nearBest(lineups, basis, stopNoteOf(data.notes) ? askedCount : null);
  const shares = playerShares(near.within, rowById, (row, id) => (row ? dkIdentity(row) : id));
  return {
    basis,
    near,
    columns: rankColumns(shares),
    best: near.within[0] ?? null,
    notes: Array.isArray(data.notes) ? data.notes : [],
    stopNote: stopNoteOf(data.notes), // a build ended early says so on the warning line
    rowById,
    ms,
  };
}

const slateOf = (board, asked) => `${board.slate?.season}-${board.slate?.week}-${asked.slate}`;

/** Runs the cash build when what it would ask (the board on screen and the Cash Optimizer's request) changed since the last run, or when `force`. One at a time: a change made while one runs is asked once it ends. */
async function run(board, force = false) {
  if (!board) return;
  const asked = cashRanksRequest(withCash(board, () => classicBuildRequest(board).sent));
  const json = JSON.stringify(asked);
  const slate = slateOf(board, asked);
  if (slate !== view.slate) {
    // Another slate: the last one's men never stand in for it, not even when this run is refused.
    view.slate = slate;
    view.result = null;
    view.error = "";
    view.stale = false;
    view.message = null;
  }
  if (!force && board === view.askedBoard && json === view.askedJson) return;
  if (view.running) {
    view.queued = true;
    return;
  }
  view.askedBoard = board;
  view.askedJson = json;
  view.running = true;
  view.queued = false;
  const started = Date.now();
  try {
    const data = await postLineupGenerate(asked);
    if (slate !== view.slate) {
      // He went to another slate while this ran: its answer is dropped, and the queued run asks for the slate on screen.
    } else if (!data || data.ok === false) {
      const refused = data?.error?.code === "LOOK_ONLY";
      view.error = refused ? LOOK_ONLY_LINE : (data?.error?.message ?? "Could not make the cash lineups.");
      view.errorTone =
        refused || data?.error?.code === "GENERATE_BUSY" || data?.error?.code === "VALIDATION_ERROR" ? "warn" : "error";
      view.stale = Boolean(view.result);
    } else {
      const result = resultOf(data, board, Date.now() - started, asked.settings.count);
      view.result = result;
      view.stale = false;
      view.error = result.near.within.length
        ? (result.stopNote ?? "")
        : result.notes.join(" ") || "No lineups could be made from these locks and settings.";
      view.errorTone = "warn";
    }
  } catch (e) {
    // A look-only view can have this request stopped before it reaches the app, so there is no refusal to read.
    view.error = LOOK_ONLY_PAGE ? LOOK_ONLY_LINE : `Could not reach the server: ${e.message}`;
    view.errorTone = LOOK_ONLY_PAGE ? "warn" : "error";
    view.stale = Boolean(view.result);
  }
  view.running = false;
  if (view.queued) view.askedJson = null; // what changed meanwhile is asked at the next draw
  redraw();
}

const attr = (v) => escapeHtml(String(v ?? ""));

/** The Lock and Exclude buttons of one man, pressed as the Cash Optimizer's pool presses them. A man who is only seated is held too, so he reads Seated (a word as short as Locked: a longer one pushed the Out switch off the card), never as one the ranks picked. */
function lockExcludeHtml(id, name, held, small) {
  const how = held.get(id); // "lock", "in" or undefined (panelHtml)
  const title =
    how === "lock"
      ? `Unlock ${name}`
      : how === "in"
        ? `${name} is in every lineup here because he is in your Cash lineup. Click to take him out`
        : `Lock ${name} into every cash lineup`;
  const icon = how === "in" ? "IN" : "&#128274;";
  const word = how === "lock" ? "Locked" : how === "in" ? "Seated" : "Lock";
  const lock = `<button type="button" class="cr-btn cr-lock${how === "lock" ? " on" : ""}" data-cr="lock" data-id="${attr(id)}" aria-pressed="${Boolean(how)}" title="${attr(title)}">${small ? icon : word}</button>`;
  const excl = `<button type="button" class="cr-btn cr-excl" data-cr="exclude" data-id="${attr(id)}" title="${attr(`Exclude ${name} from every cash lineup`)}">${small ? "&#10005;" : "Exclude"}</button>`;
  return `${lock}${excl}`;
}

/** A refusal his last Lock left (the pool's own sentence: he does not fit), beside his card. */
function messageHtml(id) {
  return view.message?.id === id && view.message.text
    ? `<div class="cr-msg" role="status">${escapeHtml(view.message.text)}</div>`
    : "";
}

/** The card's figures, always in the same cells (two to a line), so every card has one shape; a missing figure reads "no data", never 0 (Own only where published). */
function figuresHtml(row, basis) {
  const fig = (label, value) => `<span class="cr-fig">${label} <b>${value ?? "no data"}</b></span>`;
  return [
    fig("Proj", dec1(row?.proj)),
    basis === "median" ? fig("Median", dec1(row?.tg?.median)) : "",
    fig("Value", dec2(row?.value)),
    fig("Own", pct1(row?.own)),
  ].join("");
}

/** A long name is set smaller, never cut, so his position badge stays on the name line (as the Injuries tab's .inj-name-long); the class for his name's length. */
function nameSizeClass(name) {
  const n = String(name ?? "").length;
  if (n > 18) return "cr-name cr-name-longer";
  return n > 13 ? "cr-name cr-name-long" : "cr-name";
}

function subLineHtml(row) {
  const matchup = matchupPillText(row);
  return `<div class="cr-sub">${[escapeHtml(matchup), `<b>${escapeHtml(money(row?.salary))}</b>`].filter(Boolean).join(" · ")}</div>`;
}

/** The large card: the must-plays and the top man of each column. */
function bigCardHtml(s, r, held, { must = false, nameCls = null } = {}) {
  const row = s.row ?? { id: s.id, name: s.id };
  const id = String(s.id);
  return `<div class="cr-card${must ? " cr-must-card" : ""}" data-id="${attr(id)}">
    <div class="cr-who" data-card-id="${attr(id)}">${playerIdentityHtml(row, { tag: "main", pos: true, posHtml: posPillHtml, nameCls: nameCls ?? nameSizeClass(row.name) })}</div>
    ${subLineHtml(row)}
    <div class="cr-share"><b>${Math.round(s.share)}%</b> <span>${escapeHtml(shareOfText(r.near.within.length, r.near.capped, r.near.incomplete))}</span></div>
    <div class="cr-figs">${figuresHtml(row, r.basis)}</div>
    <div class="cr-ctl">${lockExcludeHtml(id, row.name ?? id, held, false)}${statusSegHtml(row, true)}</div>
    ${messageHtml(id)}
  </div>`;
}

/** The compact row's Auto state of the In / Out switch, drawn as its In and Out pills are (the pools' faint hover ring is a blank spot here). */
const AUTO_PILL = `<span class="st-pill st-pill-auto">AUTO</span>`;

/** The compact row: the men under a column's top card. */
function rowHtml(s, r, held) {
  const row = s.row ?? { id: s.id, name: s.id };
  const id = String(s.id);
  const own = pct1(row.own);
  return `<div class="cr-row" data-id="${attr(id)}">
    <div class="cr-row1"><span class="cr-rwho" data-card-id="${attr(id)}">${teamLogoHtml(row.team, "cr-logo", 20)}<span class="cr-rname">${escapeHtml(row.name ?? id)}</span></span><b class="cr-rshare" title="${attr(shareText(s.share, r.near.within.length, r.near.capped, r.near.incomplete))}">${Math.round(s.share)}%</b></div>
    <div class="cr-row2"><b>${escapeHtml(money(row.salary))}</b><span>${escapeHtml(dec1(row.proj) ?? "no data")}</span>${own ? `<span>${escapeHtml(own)}</span>` : ""}<span class="cr-rctl">${lockExcludeHtml(id, row.name ?? id, held, true)}${statusSwitchHtml(row, AUTO_PILL, { canWrite: true })}</span></div>
    ${messageHtml(id)}
  </div>`;
}

/** The compact rows a column shows: all of them once opened or when only one would be hidden (its button takes the room of the row), else the first few. */
function shownRest(pos, list) {
  const rest = list.slice(1);
  return view.open[pos] === true || rest.length === COMPACT_SHOWN + 1 ? rest : rest.slice(0, COMPACT_SHOWN);
}

/** A must-play or locked man at the top of his position's column, as a small chip (NBA's "L1 Q. Grimes 99%"): LOCK when locked, IN when only his seat in the Cash lineup holds him, MUST otherwise. */
function chipHtml(s, held) {
  const row = s.row ?? { id: s.id, name: s.id };
  const id = String(s.id);
  const how = held.get(id);
  return `<span class="cr-chip${how === "lock" ? " cr-chip-lock" : ""}" data-card-id="${attr(id)}"${how === "in" ? ' title="Held because he is in your Cash lineup"' : ""}><i>${how === "lock" ? "LOCK" : how === "in" ? "IN" : "MUST"}</i>${teamLogoHtml(row.team, "cr-logo", 16)}<span>${escapeHtml(row.name ?? id)}</span><b>${Math.round(s.share)}%</b></span>`;
}

/**
 * One position's column. Every column has the same number of cells (heading, chips, top card, the compact rows' titles (an iPad on its side only), `depth` compact rows, the more button; an empty one is a blank cell),
 * so the columns share their rows (style.css: a subgrid) and a card is never taller than the cards beside it.
 */
function columnHtml(pos, list, chips, r, held, depth, topNameCls) {
  const rest = list.slice(1);
  const shown = shownRest(pos, list);
  const open = view.open[pos] === true;
  const toggle =
    rest.length > COMPACT_SHOWN + 1
      ? `<button type="button" class="cr-more" data-cr="more" data-pos="${attr(pos)}">${open ? "Fewer" : `${rest.length - shown.length} more`}</button>`
      : "";
  const cells = Array.from({ length: depth }, (_, i) =>
    shown[i] ? rowHtml(shown[i], r, held) : `<div class="cr-blank"></div>`,
  );
  return `<section class="cr-col" aria-label="${attr(pos)}" style="grid-row: span ${depth + 5}">
    <div class="cr-col-h">${posPillHtml(pos)} <b>${chips.length + list.length}</b></div>
    <div class="cr-chips">${chips.map((s) => chipHtml(s, held)).join("")}</div>
    ${list[0] ? bigCardHtml(list[0], r, held, { nameCls: topNameCls }) : `<div class="cr-blank"></div>`}
    <div class="cr-rh">${shown.length ? `<span>Sal</span><span>Proj</span><span>Own</span><span class="cr-rh-share">Of best</span>` : ""}</div>
    ${cells.join("")}
    <div class="cr-more-cell">${toggle}</div>
  </section>`;
}

/** The right side: the best lineup right now, drawn as the Lineups page's own card: a line a man, then what is left, the projection, the median it is ranked by, and the ownership. */
function bestHtml(r, board, running) {
  const best = r?.best;
  const rerun = `<button type="button" class="cr-rerun" data-cr="rerun"${running ? " disabled" : ""}>${running ? "Running..." : "Re-run"}</button>`;
  const head = `<div class="cr-side-h"><h3>Best lineup right now</h3>${rerun}</div>`;
  if (!best) return `<aside class="cr-side">${head}</aside>`;
  const men = best.ids.map((id) => {
    const row = r.rowById.get(String(id));
    return row ? { row } : { snap: { playerId: String(id), name: String(id) } };
  });
  const palette = paletteForRows(r.rowById);
  const rows = men.map((m, i) => savedLineupSlotHtml(LINEUP_SLOTS[i] ?? "", m, palette)).join("");
  const totals = lookTotals(
    men.map((m) => m.row ?? m.snap),
    { cap: board?.slate?.cap ?? board?.slate?.salaryCap ?? 50000 },
  );
  const median =
    r.basis === "median" ? `Median <b>${escapeHtml(dec1(lineupTotal(best, r.basis)) ?? "no data")}</b>` : "";
  return `<aside class="cr-side">${head}
    <div class="nl cr-look"><div class="lc">${lookHeadRowHtml()}${rows}${capShortHtml(totals, median)}</div></div>
  </aside>`;
}

/** The men excluded on the Cash tab and the men he marked Out, each a button that undoes it (neither is in any lineup, so no column shows him). The Out chip is the
 *  status switch's own press back to Auto, which app.js wires on this panel. */
function excludedHtml(board, excludes) {
  const rowById = new Map((board?.rows ?? []).map((r) => [String(r.id), r]));
  const ids = [...excludes].filter((id) => rowById.has(id));
  const out = activeSlateRows(board).filter((r) => statusSettingOf(r) === "out");
  if (!ids.length && !out.length) return "";
  const excluded = ids
    .map(
      (id) =>
        `<button type="button" class="cr-btn cr-unexcl" data-cr="exclude" data-id="${attr(id)}" title="${attr(`Take the exclude off ${rowById.get(id).name}`)}">${escapeHtml(rowById.get(id).name ?? id)} &#10005;</button>`,
    )
    .join("");
  const markedOut = out
    .map(
      (r) =>
        `<button type="button" class="cr-btn cr-unexcl" data-action="player-status" data-id="${attr(r.id)}" data-next="auto" title="${attr(`Put ${r.name} back to Auto`)}">${escapeHtml(r.name ?? r.id)} &#10005;</button>`,
    )
    .join("");
  return `<div class="cr-excluded">${ids.length ? "<b>Excluded</b>" : ""}${excluded}${out.length ? "<b>Out</b>" : ""}${markedOut}</div>`;
}

/** The count line's hover: the basis and the build's own notes (what it left out and why), never a line of grey text on the page. */
function countTitle(r) {
  const basis = r.basis === "median" ? "Ranked by TwoGun's median." : "Ranked by projection.";
  const skipped = r.near.skipped
    ? ` ${r.near.skipped} lineup${r.near.skipped === 1 ? " has" : "s have"} no total and ${r.near.skipped === 1 ? "is" : "are"} not counted.`
    : "";
  const bent = r.near.bent?.count
    ? ` ${r.near.bent.count} lineup${r.near.bent.count === 1 ? "" : "s"} broke a setting to be made (${r.near.bent.labels.join("; ")}) and ${r.near.bent.count === 1 ? "is" : "are"} not counted.`
    : "";
  return [basis + skipped + bent, ...r.notes].join(" ");
}

const WAIT_HTML = `<div class="cr-wait">Finding the best cash lineups...</div>`;

/** The tab before Cash's board is there: its heading and the line a first run shows, or why the board is not there; no figure. */
const waitingPanelHtml = (failedHtml) =>
  `<div class="cr-panel"><div class="cr-head"><h2 class="cr-title">Cash ranks</h2></div>${failedHtml ? `<div class="cr-err cr-err-error" role="status">${failedHtml}</div>` : WAIT_HTML}</div>`;

function panelHtml(board) {
  const r = view.result;
  // The Cash build's locks and excludes, read without switching the Optimizer (withCash).
  // `held`: id to "lock" (padlocked) or "in" (only seated in the Cash lineup); the build holds both (lineup-optimizer.js lockedIds).
  const { held, excludes } = withCash(board, () => ({
    held: new Map([
      ...state.slots.filter(Boolean).map((s) => [String(s.id), "in"]),
      ...[...state.locks].map((id) => [String(id), "lock"]),
    ]),
    excludes: [...state.excludes],
  }));
  const count = r
    ? `<span class="cr-count tap-tip" title="${attr(countTitle(r))}"><b>${escapeHtml(nearBestCountText(r.near.within.length, r.near.capped, r.near.incomplete))}</b></span>`
    : "";
  const basis = r ? `<span class="cr-basis">by ${r.basis === "median" ? "TwoGun's median" : "projection"}</span>` : "";
  const errText = view.error
    ? `${view.error}${view.stale ? " The ranks below are from the earlier settings." : ""}`
    : "";
  const err = errText ? `<div class="cr-err cr-err-${view.errorTone}" role="status">${escapeHtml(errText)}</div>` : "";
  const waiting = !r && view.running ? WAIT_HTML : "";
  const must = r?.columns.must ?? [];
  // One name size across a row of large cards, the one its longest name needs, so the share figures line up.
  const rowNameCls = (list) =>
    nameSizeClass(list.map((s) => String(s.row?.name ?? s.id)).reduce((a, b) => (b.length > a.length ? b : a), ""));
  const mustNameCls = rowNameCls(must);
  // On a desktop the Excluded and Out chips sit under the Must play heading, not under the best lineup.
  const out = excludedHtml(board, excludes);
  const outUp = Boolean(globalThis.window?.matchMedia?.("(min-width: 1400px) and (pointer: fine)").matches);
  const mustHtml = must.length
    ? `<section class="cr-must"><div class="cr-sec-h"><b>Must play</b> <span>${must.length}</span></div>${outUp ? out : ""}<div class="cr-must-grid">${must.map((s) => bigCardHtml(s, r, held, { must: true, nameCls: mustNameCls })).join("")}</div></section>`
    : outUp
      ? out
      : "";
  const depth = r ? Math.max(0, ...CASH_RANK_POSITIONS.map((p) => shownRest(p, r.columns.byPos[p] ?? []).length)) : 0;
  const chipsOf = (p) => must.filter((s) => String(s.row?.pos ?? "").toUpperCase() === p);
  const topNameCls = rowNameCls(CASH_RANK_POSITIONS.map((p) => r?.columns.byPos[p]?.[0]).filter(Boolean));
  const cols = r
    ? `<div class="cr-cols">${CASH_RANK_POSITIONS.map((p) => columnHtml(p, r.columns.byPos[p] ?? [], chipsOf(p), r, held, depth, topNameCls)).join("")}</div>`
    : "";
  return `<div class="cr-panel">
    <div class="cr-head"><h2 class="cr-title">Cash ranks</h2>${basis}${count}</div>
    ${err}${waiting}
    <div class="cr-body">
      <div class="cr-main">${mustHtml}${cols}</div>
      <div class="cr-right">${bestHtml(r, board, view.running)}${outUp ? "" : out}</div>
    </div>
  </div>`;
}

/** An exclude redraws the columns, and the next man's Exclude slides under the pointer: nothing is focused or outlined until he moves the mouse (style: .cr-still). */
function holdStill(btn) {
  btn.blur?.();
  panel.classList?.add("cr-still");
  panel.addEventListener("mousemove", () => panel.classList?.remove("cr-still"), { once: true });
}

function onClick(e) {
  const btn = e.target?.closest?.("[data-cr]");
  if (!btn || btn.disabled) return;
  const board = store.get().board;
  const what = btn.dataset.cr;
  if (what === "more") {
    view.open[btn.dataset.pos] = !view.open[btn.dataset.pos];
    redraw();
    return;
  }
  if (what === "rerun") {
    run(board, true);
    redraw();
    return;
  }
  const id = String(btn.dataset.id ?? "");
  if (!id) return;
  if (what !== "lock" && what !== "exclude") return;
  syncLineupState(board); // a board pulled since the draw must not load over what he just pressed
  view.message = null;
  if (what === "exclude") holdStill(btn);
  withCash(
    board,
    () => {
      const seat = state.slots.findIndex((s) => s && String(s.id) === id);
      if (what === "exclude") toggleExclude(id);
      else if (state.locks.has(id)) unlockPool(id);
      else if (seat !== -1) removeSlot(seat);
      else lockPool(id);
    },
    { write: true }, // saved where the Cash tab keeps it; the next draw asks the build again
  );
  redraw();
}

/** Draws the tab into `container` for the Cash tab's board, starting a run when what it would ask changed. `board` is null until Cash's own board is on screen (app.js
 *  ownBoardMissing): GPP's carries GPP's typed numbers and bumps, so nothing is run or drawn from it. `failedHtml`: why Cash's board could not be read (board-wait.js). */
export function renderCashRanks(container, board, failedHtml = "") {
  if (panel !== container) {
    panel = container;
    container.addEventListener("click", onClick);
  }
  if (!board) {
    container.innerHTML = waitingPanelHtml(failedHtml);
    return;
  }
  syncLineupState(board);
  run(board); // sets `running` before its first wait, so this draw already shows it
  container.innerHTML = panelHtml(board);
  fitNames(container);
}
