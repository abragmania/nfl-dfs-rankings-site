// The Showdown Optimizer's player pool (Adam 2026-10-26 3:22 PM: "make the optimizer LOOK LIKE THE RANKINGS SCREEN and we don't want the
// rankings screen anymore"; 3:27 PM: integrate the Rankings format's good parts into the Optimizer; D81, the counterpart of classic's
// Optimizer-first step 4, a58538d). ONE table drawn with the retired Rankings tab's columns and cells (table.js: the figures next to the
// names, the hovers, the graded Val, and the gold Captain columns), with the Optimizer's per-man controls at the row's end.
// Since 4:45 PM 2026-10-29 it has a Captain tab and a FLEX tab (each draws its seat's figures), and a click on a row adds the man to the
// lineup or takes him out (no Add buttons). Under the head, a totals row adds every man's Own FLEX and Own CPT (Adam 3:28 PM), so a bias
// in the ownership figures shows.
// The filter bar above the builder (view.js) writes poolState.filters; poolVisibleRows is the ONE call the pool's body and the bar's
// count both read, so the two always agree. lineup.js owns the lineup and draws this pool in its panel; this file draws, sorts and wires.
import { escapeHtml, pct1 } from "../format.js?v=8cb3e98a7d";
import { NO_OWN } from "../look-adapter.js?v=8cb3e98a7d";
import { rowMessageHtml, messageIsFor } from "../row-message.js?v=8cb3e98a7d";
import { statusSwitchHtml } from "../status-switch.js?v=8cb3e98a7d"; // the status mark as a plain label, never a switch in the pool (Adam 1:35 PM 11-16; the control is on the Injuries tab and the Sources page)
import { shortName, cardNameHtml } from "../lineup-card.js?v=8cb3e98a7d"; // the cards' one name shortener (👁 V-N1: a tagged row's name; 👁 V1: every name on a phone)
import { teamVars, fitListNames } from "../look-row.js?v=8cb3e98a7d"; // the classic pool's team tint (--t1, --t2); a long name steps its type down
import { sortableHeadHtml } from "../tabs.js?v=8cb3e98a7d"; // the classic pool's one sortable head cell
import { bandRowHtml, SHOWDOWN_BAND_OF } from "../column-bands.js?v=8cb3e98a7d"; // NBA parity batch 13: the band row over the column heads
import { showdownPalette } from "./lineup-look.js?v=8cb3e98a7d";
import { sdShowAll } from "./show-all.js?v=8cb3e98a7d";
import { SHOWDOWN_COLUMNS, loadColumns, shownKeys, colsHtml } from "../columns.js?v=8cb3e98a7d"; // A17
import { SD_COLUMNS, showdownRowHtml, shownRows, playerWhoHtml, gradedValueHtml } from "./table.js?v=8cb3e98a7d";
import { filterRows, sortRows, sortValue, defaultDirFor, joinWords } from "./board-shape.js?v=8cb3e98a7d";
import { playerFigures } from "./lineup-meter.js?v=8cb3e98a7d";
import { readingShortText, halfName, stampText } from "./figures-label.js?v=8cb3e98a7d";
import { noTagHtml } from "../no-picks.js?v=8cb3e98a7d"; // NBA parity batch 2 item 1: classic's NO tag by the name
import { sdNoChipHtml } from "./no-picks.js?v=8cb3e98a7d"; // and the red NO chip over the list
import {
  DEFAULT_POOL_VIEW,
  cleanPoolView,
  outIdsOf,
  inPoolView,
  poolCounts,
  sizerRowHtml,
  sizerRowsOf,
  holdRows,
  holdSig,
  sourceSig,
} from "../pool-view.js?v=8cb3e98a7d"; // NBA parity batch 5, Adam 1:11 PM 11-29: the In / Out / All switch
import { rowIsOut } from "../table.js?v=8cb3e98a7d"; // the Showdown's own out test (left-out.js, table.js shownRows): the men a Make leaves out as not playing

// ---------- the filter bar's state and the one call ----------

export const DEFAULT_POOL_FILTERS = Object.freeze({
  team: "both",
  pos: "All",
  minSalary: null,
  maxSalary: null,
  minProj: null,
  search: "",
  starredOnly: false,
});
const START_SORT = Object.freeze({ col: "proj", dir: "desc" }); // the Rankings tab's default: projection, highest first

/** The pool's filters (view.js's filter bar writes them), its sort (a header click) and its tab ("flex" or "cpt"; null until first read
 *  from the browser's storage), kept for the page view. */
export const poolState = {
  sort: { ...START_SORT },
  filters: { ...DEFAULT_POOL_FILTERS },
  tab: null,
  only: null,
  view: DEFAULT_POOL_VIEW,
  viewKey: null,
};

/** The Locked chip of the filter bar (classic's, lineup-pool.js poolOnly): "locked" narrows the view on show to the locked men, null is off. Page-only, never remembered. */
export const poolOnlyView = () => poolState.only;
export function setPoolOnly(next) {
  poolState.only = next === "locked" ? next : null;
}

/** The In / Out / All view (pool-view.js; NBA parity batch 5, Adam 1:11 PM 11-29): In each time the page or another game opens, never written to storage or the view memory. */
export function poolViewFor(board) {
  const key = board?.key ?? null;
  if (key !== poolState.viewKey) {
    poolState.viewKey = key;
    poolState.view = DEFAULT_POOL_VIEW;
  }
  return poolState.view;
}
export function setPoolView(next) {
  poolState.view = cleanPoolView(next);
}

/** Clear filters: every filter back to none, the Locked chip off (the sort and the In / Out / All view stay, as NBA's Clear filters leaves the view). */
export function resetPoolFilters() {
  poolState.filters = { ...DEFAULT_POOL_FILTERS };
  poolState.only = null;
}

/** Test hook: the start sort, no filters, the In view and the tab read afresh. */
export function resetPoolState() {
  poolState.sort = { ...START_SORT };
  poolState.tab = null;
  poolState.view = DEFAULT_POOL_VIEW;
  poolState.viewKey = null;
  held.sig = null;
  resetPoolFilters();
}

// The Optimizer's additions (optimizer.js poolControls): {live(), mode(), available(tab), rows(all, shown), capCell(row, kind, which) (Min % or Max %),
// button(row, kind, action) ("lock", "include" or "exclude"), lockIcon(row), thumbs(row, isCpt), rowClass(row, tab), projCell(row, proj, isCpt), ownCell(row, own, isCpt, text),
// starCell(row), marked(row, "locked" | "excluded") (the Locked and Excluded chips), readTab(), writeTab(tab)}, each optional; none set (or not live) leaves the pool its own rows with no controls.
let controls = null;
export function setPoolControls(next) {
  controls = next && typeof next === "object" ? next : null;
}

// ---------- the Captain | FLEX tabs (Adam 4:45 PM 2026-10-29; D39, D81) ----------

/** The two lists of the pool, Captain and FLEX (Adam: "a CPTN list and a FLEX list ... separated with a tab thingy"). */
export const POOL_TABS = Object.freeze([
  Object.freeze({ key: "cpt", label: "Captain" }),
  Object.freeze({ key: "flex", label: "FLEX" }),
]);

// The figure each tab draws for the Columns list's Sal, Proj and Own, by SD_COLUMNS key: FLEX the FLEX-seat figures, Captain the Captain-seat ones
// (one Val for both: the Captain's price and points are both 1.5x, so his value is the FLEX value, table.js).
const TAB_FIGURES = Object.freeze({
  flex: Object.freeze({ salary: "salary", proj: "proj", own: "ownFlex" }),
  cpt: Object.freeze({ salary: "cptSalary", proj: "cptProj", own: "ownCpt" }),
});
// A sort on one tab's column moves to the other tab's twin of it when the tab changes, so "highest projection first" survives the switch.
const TWIN_COLUMNS = Object.freeze({ salary: "cptSalary", proj: "cptProj", ownFlex: "ownCpt" });
const twinOf = (col) => TWIN_COLUMNS[col] ?? Object.keys(TWIN_COLUMNS).find((k) => TWIN_COLUMNS[k] === col) ?? col;

/** The tab on screen: "flex" unless the browser remembered "cpt" (controls.readTab; the choice never goes to the server). */
export function poolTab() {
  if (poolState.tab !== "flex" && poolState.tab !== "cpt")
    poolState.tab = controls?.readTab?.() === "cpt" ? "cpt" : "flex";
  return poolState.tab;
}

/** Switches the tab, keeps it in the browser and moves the sort to the twin column; false when it was the tab already. */
export function setPoolTab(tab) {
  const next = tab === "cpt" ? "cpt" : "flex";
  if (next === poolTab()) return false;
  poolState.tab = next;
  poolState.sort = { ...poolState.sort, col: twinOf(poolState.sort.col) };
  controls?.writeTab?.(next);
  return true;
}

const startSortFor = (tab) => ({ ...START_SORT, col: tab === "cpt" ? "cptProj" : START_SORT.col });

/** A Captain picked from the list moves the switch to FLEX, where the next five come from. The buttons sit in the filter bar, which the pick does not redraw, so they are marked here. */
export function followCaptainPick(action, doc = typeof document === "undefined" ? null : document) {
  if (action !== "add-cpt" || !setPoolTab("flex")) return;
  doc?.querySelectorAll?.("#sd-pool-tabs [data-pool-tab]").forEach(markPoolTab);
}

function markPoolTab(btn) {
  const on = btn.dataset.poolTab === poolTab();
  btn.classList.toggle("active", on);
  btn.classList.toggle("on", on);
  btn.setAttribute("aria-pressed", String(on));
}

// ---------- a click on a row (Adam 4:45 PM 2026-10-29: "if I click a player's row he goes into the lineup, if I click it again he's out") ----------

/** What a click on his row does on `tab`, from what lineup.js keeps placed ({ cptId, flexIds }): "add-flex" or "remove-flex" on the FLEX tab, "add-cpt"
 *  (another Captain is replaced and goes to FLEX, C19; a FLEX man's Captain row swaps him with the Captain) or "remove-cpt" on the Captain tab; null for the
 *  Captain on the FLEX tab, whose row is greyed (A18, round 3). Pure. */
export function poolPickAction(placement, id, tab) {
  const key = String(id);
  const isCaptain = String(placement?.cptId ?? "") === key;
  const isFlex = (placement?.flexIds ?? new Set()).has(key);
  if (tab === "cpt") return isCaptain ? "remove-cpt" : "add-cpt";
  if (isCaptain) return null;
  return isFlex ? "remove-flex" : "add-flex";
}

const PICK_TITLES = Object.freeze({
  "add-flex": "Click to add to FLEX",
  "remove-flex": "Click to remove",
  "add-cpt": "Click to make Captain",
  "remove-cpt": "Click to remove as Captain",
});

/** A click inside one of these is that control's own (the ± bump, a Min / Max box, lock, In, exclude, the name's card popup) or the padding
 *  around it, not a pick (lineup.js passes it to the shared pick-rows.js wirePickRows). */
export const POOL_PICK_SKIP =
  "button, a, input, select, textarea, label, .player-name, .bump-ctl, .ctl, .bmp, .lim, [data-sd-edit]"; // classic's own list (lineup-pool.js CLASSIC_POOL_PICK_SKIP) plus the Showdown's typed-number cell

const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** The browser's copy of server/rank/value-core.js valueOf (the browser cannot import server files; the pool's own test file holds the
 *  two identical): projection per $1,000 of salary, null when either is missing. */
export function valuePer1k(proj, salary) {
  if (proj === null || proj === undefined || proj === "") return null;
  const p = Number(proj);
  const s = Number(salary);
  if (!Number.isFinite(p) || !Number.isFinite(s) || s <= 0) return null;
  return p / (s / 1000);
}

/** His Val as the pool shows it (🔵 R5): the FLEX projection the Proj cell shows per $1,000 of his FLEX salary. */
export function poolValue(row, figures = playerFigures) {
  return valuePer1k(num(figures(row, false).proj), row?.salary);
}

/** The Val cell: poolValue, wearing the board's grade (D33) only while the board's value and the shown one agree (a modes answer's
 *  projection can differ from the row's, and then the board's grade no longer describes the figure). */
export function poolValueHtml(row, figures = playerFigures) {
  const v = poolValue(row, figures);
  const board = num(row?.value);
  const agree = v !== null && board !== null && Math.abs(board - v) < 1e-6;
  return gradedValueHtml({ value: v, valueGrade: agree ? (row.valueGrade ?? null) : null });
}

// The typed limit columns: which box each sorts by (no seat = the list on show's).
const LIMIT_COLUMNS = Object.freeze({
  min_pct: { which: "min" },
  max_pct: { which: "max" },
  cpt_min_pct: { seat: "cpt", which: "min" },
  cpt_max_pct: { seat: "cpt", which: "max" },
});

/** The value a column sorts by: the figure its cell shows (figures(row, isCpt), the slots' own) for Proj, CPT proj, Own FLEX, Own CPT
 *  and Val, the board row's for the rest (board-shape.js sortValue). */
export function poolSortValue(row, col, figures = playerFigures) {
  if (col === "proj") return num(figures(row, false).proj);
  if (col === "cptProj") return num(figures(row, true).proj);
  if (col === "ownFlex") return num(figures(row, false).own);
  if (col === "ownCpt") return num(figures(row, true).own);
  if (col === "value") return poolValue(row, figures);
  const limit = LIMIT_COLUMNS[col];
  if (limit) return controls?.capValue?.(row, limit.seat ?? poolTab(), limit.which) ?? null; // what he typed; a blank box goes last
  return sortValue(row, col);
}

/** The sort a header click leaves (the Rankings tab's onSortClick): the same column flips, another starts in its natural direction. */
export function nextPoolSort(sort, col) {
  return sort.col === col ? { col, dir: sort.dir === "asc" ? "desc" : "asc" } : { col, dir: defaultDirFor(col) };
}

/** The sort the pool draws with for `board`: a sort left on a column the tab does not draw (the other tab's column, or a column
 *  that no longer exists) goes back to the tab's start sort, and the kept sort with it, so the next
 *  click starts from there (the old lists' rule). */
export function poolSort(board) {
  if (!poolColumns(board).some((c) => c.key === poolState.sort.col)) poolState.sort = startSortFor(poolTab());
  return poolState.sort;
}

/**
 * THE rows the pool shows, in order, and so the filter bar's count: the board's rows (Out men hidden unless the Showdown's Show all players is on, or a name is
 * being searched: typing a name always finds the man), plus on the live app any man locked, included or excluded (so he can be undone, classic's rule), through the
 * filter bar's filters (team, position, search, Starred only, and the salary range and `Min Proj` on the figures of the list on screen: the Captain list's price and
 * Captain projection, C24; board-shape.js filterRows), sorted by the pool's sort on the figures the cells show.
 */
export function poolVisibleRows(board, options = {}) {
  const {
    filters = poolState.filters,
    sort = poolSort(board),
    figures = playerFigures,
    tab = poolTab(),
    only = poolState.only,
    view = poolMarksLive() ? poolViewFor(board) : "all",
  } = options;
  const all = board?.rows ?? [];
  const searching = String(filters.search ?? "").trim() !== "";
  const shown = searching ? all : shownRows(all, undefined, { keepTouched: true });
  const isCpt = tab === "cpt";
  // NBA parity batch 5: the In / Out / All view first (off the live app the list is as it was: "all"), then the filters inside it. The Out view lists every Out man, Show all players or not.
  const out = view === "all" ? null : poolOutIds(board, tab);
  const listed = view === "out" ? all : controls?.rows ? controls.rows(all, shown) : shown;
  const inView = out ? inPoolView(listed, view, out) : listed;
  const base = only === "locked" && controls?.marked ? inView.filter((r) => controls.marked(r, "locked")) : inView; // the Locked chip narrows the view on show
  const filtered = (rows) =>
    filterRows(
      rows,
      filters,
      board?.game,
      (r) => num(figures(r, isCpt).proj),
      (r) => num(isCpt ? r.cptSalary : r.salary),
    );
  let drawn = filtered(base);
  if (out && options.view === undefined) {
    // the list on screen only (a caller asking for another view is drawing that view's rows): a man a click took out of the view keeps his row until the filters change
    const sig = holdSig([board?.key, sourceSig(board), tab, view, only, filters, sdShowAll(), controls?.mode?.()]);
    drawn = holdRows(held, sig, drawn, filtered(all));
  }
  return sortRows(drawn, sort.col, sort.dir, (r, c) => poolSortValue(r, c, figures));
}
const held = { sig: null, ids: new Set() };

/** The Showdown's Out set (pool-view.js outIdsOf) for the list on show (`tab`): the men excluded on that list, and every man a Make leaves out as not playing (rowIsOut), never a man locked
 *  in either seat or In (a Make takes him as he is). Empty off the live app. */
export function poolOutIds(board, tab = poolTab()) {
  if (!poolMarksLive() || !controls?.marked) return new Set();
  return outIdsOf(board?.rows ?? [], {
    dropped: (r) => Boolean(controls.excluded?.(r, tab)) || rowIsOut(r),
    kept: (r) => controls.marked(r, "locked") || controls.marked(r, "included"),
  });
}

/** The Locked chip's number and the switch's state for the list on show: {locked, every (men in every lineup), view, counts: {in, out, all}, mode ("GPP", "Cash" or "")}. In counts the men the In view lists
 *  with no filter set (Show all players as it is), Out every Out man. */
export function poolMarkCounts(board) {
  const rows = board?.rows ?? [];
  const locked = controls?.marked ? rows.filter((r) => controls.marked(r, "locked")).length : 0;
  const every = controls?.marked ? rows.filter((r) => controls.marked(r, "included")).length : 0;
  const listed = controls?.rows ? controls.rows(rows, shownRows(rows, undefined, { keepTouched: true })) : rows;
  const mode = controls?.mode?.();
  return {
    locked,
    every,
    view: poolViewFor(board),
    counts: poolCounts(rows, poolOutIds(board), listed),
    mode: mode === "cash" ? "Cash" : mode === "gpp" ? "GPP" : "",
  };
}

/** Whether the Locked chip and the In / Out / All switch are drawn: the live app, where a lock or an exclude can be set. */
export const poolMarksLive = () => controls?.live?.() === true;

/** The filter bar's count: "49 of 55 players". */
export function poolCountText(shown, total) {
  return `${shown} of ${total} player${total === 1 ? "" : "s"}`;
}

// ---------- the ownership totals (Adam 2026-10-26 3:28 PM) ----------

/** The seats a lineup has: five FLEX and one Captain, so the field's FLEX ownership adds to 500% and its Captain ownership to 100%. */
export const OWN_EXPECTED = Object.freeze({ flex: 500, cpt: 100 });

/** "+12.4 over", "−8.0 under" (a real minus sign), or "on the mark" when the difference rounds to 0.0. */
export function ownDiffText(diff) {
  const r = Math.round(diff * 10) / 10;
  if (r === 0) return "on the mark";
  return r > 0 ? `+${r.toFixed(1)} over` : `−${(-r).toFixed(1)} under`;
}

/**
 * The totals row's figures over `rows` (the whole board, never the filtered rows): for FLEX and Captain the sum of every man's figure
 * (row.ownFlex / row.ownCpt, the figures every Showdown screen shows), how many men have none (missing, left out of the sum, never 0),
 * the expected sum, the difference and its words. A side where every man is blank has no sum (null) and no difference. Pure.
 */
export function ownTotals(rows) {
  const list = Array.isArray(rows) ? rows : [];
  const side = (key, expected) => {
    let sum = 0;
    let missing = 0;
    for (const r of list) {
      const v = num(r?.[key]);
      if (v === null) missing++;
      else sum += v;
    }
    if (list.length === 0 || missing === list.length) return { sum: null, expected, missing, diff: null, diffText: "" };
    const diff = sum - expected;
    return { sum, expected, missing, diff, diffText: ownDiffText(diff) };
  };
  return { players: list.length, flex: side("ownFlex", OWN_EXPECTED.flex), cpt: side("ownCpt", OWN_EXPECTED.cpt) };
}

/** The totals as one line for the Sources page's Notes (item 7: the row is gone from the pool), in plain words: "Ownership adds to: FLEX 502.3% (2.3 over 500%), Captain 100.2% (0.2 over 100%). All 60 players have an ownership figure." */
export function ownTotalsLine(rows) {
  const t = ownTotals(rows);
  const side = (name, s) => {
    if (s.sum === null) return `${name} no figures`;
    const off = Math.round(s.diff * 10) / 10;
    const words =
      off === 0
        ? `on the ${s.expected}% mark`
        : `${Math.abs(off).toFixed(1)} ${off > 0 ? "over" : "under"} ${s.expected}%`;
    return `${name} ${pct1(s.sum)} (${words})`;
  };
  const without = (n) => `${n} player${n === 1 ? " has" : "s have"} no ownership figure`;
  const { flex, cpt } = t;
  let cover = `All ${t.players} player${t.players === 1 ? " has" : "s have"} an ownership figure.`;
  if (flex.missing !== cpt.missing)
    cover = `Of ${t.players} players: for FLEX ${without(flex.missing)}, for Captain ${without(cpt.missing)}.`;
  else if (flex.missing) cover = `Of ${t.players} players, ${without(flex.missing)}.`;
  const line = `Ownership adds to: ${side("FLEX", flex)}, ${side("Captain", cpt)}. ${cover}`;
  return line.replace(/ /g, " ");
}

/** The totals row's label: "Own total, all 55 players · 3 blank" (each side's count when they differ; "none blank" when none is). */
export function ownTotalsLabel(t) {
  const b = " blank"; // a no-break space: "1 blank" never splits across lines (👁 V5)
  const blanks =
    t.flex.missing === t.cpt.missing
      ? t.flex.missing
        ? `${t.flex.missing}${b}`
        : `none${b}`
      : `FLEX ${t.flex.missing}${b}, CPT ${t.cpt.missing}${b}`;
  return `Own total, all ${t.players} player${t.players === 1 ? "" : "s"} · ${blanks}`;
}

function ownTotalCellHtml(s, role, seats, gold) {
  if (s.sum === null)
    return `<th class="sd-own-total${gold ? " sd-cpt-col" : ""}" title="No man on the board has a ${role} ownership figure.">${NO_OWN}</th>`;
  const title = `Every man's ${role} ownership on the board adds to ${pct1(s.sum)}; ${seats} make ${s.expected}%, so it is ${s.diffText}.${s.missing ? ` ${s.missing} with no ${role} figure are left out of the sum.` : ""}`;
  const cls = s.diff > 0.05 ? " is-over" : s.diff < -0.05 ? " is-under" : "";
  return `<th class="sd-own-total${gold ? " sd-cpt-col" : ""}" title="${escapeHtml(title)}">${pct1(s.sum)}<span class="sd-own-diff${cls}">${escapeHtml(s.diffText)}</span></th>`;
}

/** The totals row under the head: the label in the Player column, the two sums under Own FLEX and Own CPT, the rest blank. */
export function ownTotalsRowHtml(t, cols) {
  const cells = cols
    .map((c) => {
      if (c.key === "player") return `<th class="sd-own-total-label">${escapeHtml(ownTotalsLabel(t))}</th>`;
      if (c.key === "ownFlex") return ownTotalCellHtml(t.flex, "FLEX", "five FLEX seats", false);
      if (c.key === "ownCpt") return ownTotalCellHtml(t.cpt, "Captain", "one Captain seat", true);
      if (c.key === "star") return `<th class="lineup-star-col"></th>`; // the star column's blank, sticky like the head's
      return "<th></th>";
    })
    .join("");
  return `<tr class="sd-own-total-row">${cells}${FILL_HEAD}</tr>`;
}

/** The pool's last column (style.css .sd-fill): empty, it takes the width the other columns leave, so the columns pack beside the names, the head band reaches the panel's edge and the panel is one width on both lists. */
const FILL_HEAD = `<th class="sd-fill"></th>`;

// ---------- the markup ----------

const live = () => controls?.live?.() === true;

// ---------- the columns: Adam's own ticks and order (A17, columns.js), the standard's order until he changes it (A1) ----------

/** The row controls, as head cells: thumbs, In (where a seat choice exists, D4), Lock, Exclude, Min %, Max %, and on the FLEX list the Captain's own lock and exclude (C21). */
const CONTROL_COLUMNS = Object.freeze({
  star: { key: "star", ctl: true, label: "★", title: "Star: mark a man; Starred only shows the men starred" },
  thumbs: { key: "thumbs", ctl: true, label: "Thumbs", title: "Thumbs: raise or lower his projection 5% a press" },
  in: {
    key: "in",
    ctl: true,
    label: "Every lineup",
    title: "Every lineup: he is in all of them, at Captain or FLEX (the optimizer picks the role)",
  },
  lock: { key: "lock", ctl: true, label: "Lock", title: "Lock him in the seat of this list in every lineup" },
  no: { key: "no", ctl: true, label: "NO", title: "NO: builds in this mode leave him out, as Captain and at FLEX" }, // NBA parity batch 2 item 1 (classic's NO, between Lock and Exclude)
  pos: { key: "pos", ctl: true, label: "Pos", title: "Position" },
  exclude: {
    key: "exclude",
    ctl: true,
    label: "Excl",
    title: "Exclude: removes him, no lineup can use him (on the Captain list, as Captain only)",
  },
  min_pct: {
    key: "min_pct",
    ctl: true,
    label: "Min %",
    flexLabel: "Total Min %", // the FLEX view's box bounds the man in both seats together, and says so (in-use pass 12-31: a FLEX Min of 40 read as missed at 23% FLEX though his total was 70%)
    title: "Fewest of the new lineups he must be in, Captain and FLEX together; blank = none",
    cptTitle: "Fewest of the new lineups he must be in as Captain; blank = none",
  },
  max_pct: {
    key: "max_pct",
    ctl: true,
    label: "Max %",
    flexLabel: "Total Max %",
    title: "Most of the new lineups he may be in, Captain and FLEX together; blank = no cap",
    cptTitle: "Most of the new lineups he may be in as Captain; blank = no cap",
  },
  cpt_min_pct: {
    key: "cpt_min_pct",
    ctl: true,
    label: "CPT Min %",
    gold: true,
    title:
      "Fewest of the new lineups he must be in as Captain; blank = none (the Captain list's Min % box, the same limit)",
  },
  cpt_max_pct: {
    key: "cpt_max_pct",
    ctl: true,
    label: "CPT Max %",
    gold: true,
    title:
      "Most of the new lineups he may be in as Captain; blank = no cap (the Captain list's Max % box, the same limit)",
  },
  captain: {
    key: "captain",
    ctl: true,
    label: "CPT",
    gold: true,
    title: "Captain: lock him at Captain, or exclude him as Captain, from the FLEX list",
  },
});
const SD_BY_KEY = new Map(SD_COLUMNS.map((c) => [c.key, c]));
const FIGURE_KEYS = new Set(["salary", "proj", "own"]);

/** The Columns list's keys the pool can draw now: the figures always, the row controls on the live app, Min % and Max % in GPP, the Captain pair on the FLEX list. */
export function poolAvailableKeys(tab = poolTab()) {
  return new Set(["player", "pos", "salary", "proj", "own", "value", ...(controls?.available?.(tab) ?? [])]);
}

/** The column set and the browser's place for Adam's choice: per mode (GPP, Cash) of this showdown screen. */
export function poolColumnSetup(tab = poolTab()) {
  // The Columns list names Min % and Max % as the heads on this list do (the FLEX list's say Total).
  const defs =
    tab === "cpt"
      ? SHOWDOWN_COLUMNS
      : SHOWDOWN_COLUMNS.map((c) => {
          const label = CONTROL_COLUMNS[c.key]?.flexLabel;
          return label ? { ...c, label } : c;
        });
  return { defs, scope: `showdown.${controls?.mode?.() === "cash" ? "cash" : "gpp"}` };
}

/** The pool's columns on `tab`, in Adam's order: the Rankings columns of that seat (the Captain list's the CPT ones) and the row controls. */
export function poolColumns(board, tab = poolTab()) {
  const { defs, scope } = poolColumnSetup();
  return shownKeys(loadColumns(defs, scope), poolAvailableKeys(tab)).map((k) =>
    FIGURE_KEYS.has(k) ? SD_BY_KEY.get(TAB_FIGURES[tab][k]) : (SD_BY_KEY.get(k) ?? CONTROL_COLUMNS[k]),
  );
}

// The classic pool's head classes (look.css `#thead th.k-*` sets each column's width): one per Columns key.
const HEAD_CLS = Object.freeze({
  player: "pl",
  salary: "num k-sal",
  cptSalary: "num k-sal",
  proj: "num k-proj",
  cptProj: "num k-proj",
  ownFlex: "num k-own",
  ownCpt: "num k-own",
  value: "num k-val",
});
const CTL_HEAD_CLS = Object.freeze({
  pos: "k-pos",
  star: "ctl k-star",
  thumbs: "bmp k-thumbs",
  in: "ctl k-lock",
  lock: "ctl k-lock",
  no: "ctl k-no",
  exclude: "ctl k-excl",
  min_pct: "lim k-lim",
  max_pct: "lim k-lim",
  cpt_min_pct: "lim k-lim",
  cpt_max_pct: "lim k-lim",
  captain: "ctl k-excl",
});

/** The head, the classic pool's (lineup-pool.js poolHeadHtml): the sortable figure heads, plain heads for the controls. */
export function poolHeadHtml(board, sort = poolSort(board), tab = poolTab()) {
  const cols = poolColumns(board, tab);
  // NO is the open mode's list only, so its head names the mode: it is the other button that leaves a man out, and Exclude is the one that removes him.
  const mode = controls?.mode?.() === "cash" ? "Cash" : "GPP";
  const titleOf = (c) => {
    if (c.key === "no") return `NO: only ${mode} builds skip him; you can still add him by hand`;
    return tab === "cpt" && c.cptTitle ? c.cptTitle : c.title;
  };
  // The list's source line is the table's hover; a touch screen has none, so it opens from this mark by "Player".
  const sourceTip = `<span class="tap-tip tap-only" title="${escapeHtml(poolLegendText(board))}">ⓘ</span>`;
  const labelOf = (c) => (tab !== "cpt" && c.flexLabel ? c.flexLabel : c.label);
  const headOf = (c) =>
    c.ctl
      ? { key: c.key, label: labelOf(c), cls: CTL_HEAD_CLS[c.key], headTitle: titleOf(c) }
      : { key: c.key, label: c.label, cls: HEAD_CLS[c.key] };
  const cells = cols
    .map((c) =>
      c.ctl && !LIMIT_COLUMNS[c.key]
        ? `<th class="${CTL_HEAD_CLS[c.key] ?? "ctl"}" title="${escapeHtml(titleOf(c))}">${escapeHtml(labelOf(c))}</th>`
        : sortableHeadHtml([headOf(c)], sort)
            .replace(/^<tr>|<\/tr>$/g, "")
            .replace(/ (?=[▲▼])/, " ")
            .replace(/<\/th>$/, c.key === "player" ? `${sourceTip}</th>` : "</th>"),
    )
    .join(""); // a no-break space before the arrow: the pool's heads wrap at their spaces, never before it
  return `${bandRowHtml(
    cols.map((c) => c.key),
    SHOWDOWN_BAND_OF,
  )}<tr>${cells}</tr>`; // NBA parity batch 13: the Projections band over Proj, Own and Val (column-bands.js); item 7 (G64, lead 3:10 PM 11-11): the Own totals row is the Sources page's Data as of line now (ownTotalsLine)
}

/** Where he sits in the lineup, whichever list is on screen: "cpt", "flex" or null (lineup.js keeps the placement as { cptId, flexIds }, strings). C21: both lists mark the whole lineup. */
export function placedSeat(placement, id) {
  const key = String(id);
  if (String(placement?.cptId ?? "") === key) return "cpt";
  return (placement?.flexIds ?? new Set()).has(key) ? "flex" : null;
}

/** The seat tag in the name cell: `CPT` (gold) or `FLEX` for a man in the lineup, "" for one who is not. */
export function seatTagHtml(seat) {
  if (!seat) return "";
  return `<span class="sd-seat${seat === "cpt" ? " sd-seat-cpt" : ""}" title="${seat === "cpt" ? "In your lineup as Captain" : "In your lineup at FLEX"}">${seat === "cpt" ? "CPT" : "FLEX"}</span>`;
}

/** One control cell of a row, by Columns key, for the list on screen (`tab`). */
function controlCellHtml(row, key, tab) {
  const btn = (kind, action) => controls?.button?.(row, kind, action) ?? "";
  switch (key) {
    case "pos":
      return `<td class="k-pos">${escapeHtml(row.pos ?? "")}</td>`;
    case "thumbs":
      return `<td class="bmp">${controls?.thumbs?.(row, tab === "cpt") ?? ""}</td>`;
    case "in":
      return `<td class="ctl">${btn("flex", "include")}</td>`;
    case "lock":
    case "exclude":
      return `<td class="ctl">${btn(tab, key)}</td>`;
    case "no":
      return `<td class="ctl">${btn("flex", "no")}</td>`; // NBA parity batch 2 item 1: one NO per man, either list
    case "min_pct":
    case "max_pct":
      return controls?.capCell?.(row, tab, key === "min_pct" ? "min" : "max") ?? "<td></td>";
    case "cpt_min_pct": // C21: the Captain list's own boxes (the same limits), on the FLEX list
    case "cpt_max_pct":
      return controls?.capCell?.(row, "cpt", key === "cpt_min_pct" ? "min" : "max") ?? "<td></td>";
    case "captain":
      return `<td class="ctl">${btn("cpt", "lock")}${btn("cpt", "exclude")}</td>`;
    default:
      return "<td></td>";
  }
}

/** What a click on a row does and why not (A18): lineup.js passes `placement.pickOf(row, tab, base)` (seat-picker.js: the fit and the other seat's greying);
 *  without it the click is poolPickAction's and a row greyed for the other seat says why. Returns {action, reason}. */
function pickOf(placement, row, tab) {
  const base = poolPickAction(placement, String(row.id), tab);
  if (placement?.pickOf) return placement.pickOf(row, tab, base);
  return {
    action: base,
    reason: base ? "" : "He is already in your lineup in the other seat. Take him out there first.",
  };
}

/** A row's click attributes (D39): the pick its click makes, a keyboard stop and its words as the hover and the label (no button role:
 *  the row holds buttons of its own). A row that cannot be clicked has no pick and no keyboard stop; its reason is the hover and it is greyed. */
function pickAttrsHtml({ action, reason, full }) {
  if (full) return ` data-pick="${action}" tabindex="0" title="${escapeHtml(reason)}"`;
  if (action)
    return ` data-pick="${action}" tabindex="0" title="${PICK_TITLES[action]}" aria-label="${PICK_TITLES[action]}"`;
  return reason ? ` title="${escapeHtml(reason)}" aria-disabled="true"` : "";
}

/** What an empty pool says: with Starred only on, whether nobody is starred or the starred are hidden by the other filters (classic's words, lineup-view.js poolEmptyRowHtml; item 20), else the plain sentence. Pure. */
export function emptyPoolText(board, filters = poolState.filters) {
  if (!filters?.starredOnly) return "No player matches these filters.";
  const hidden = (board?.rows ?? []).filter((r) => r?.starred).length;
  return hidden > 0
    ? `${hidden} starred ${hidden === 1 ? "is" : "are"} hidden by other filters (Show all players is off, team, position, salary, Min Proj or search)`
    : "No starred players";
}

/** The body rows (`rows`: poolVisibleRows), each the Rankings row with the slots' figures and the row controls, in Adam's column order;
 *  a click on a row picks or drops him (poolPickAction). `palette`: the game's team colours (the light tint and stripe of A20). */
export function poolBodyHtml(
  board,
  rows,
  placement,
  figures = playerFigures,
  tab = poolTab(),
  palette = showdownPalette(board),
) {
  const cols = poolColumns(board, tab);
  // NBA parity batch 5 rule 8: the men of the other In / Out / All views, under the same filters, are drawn after the rows as unseen sizer rows, so the columns never move with the view.
  const sizers = poolMarksLive()
    ? sizerRowsOf(
        [...poolVisibleRows(board, { tab, view: "all" }), ...poolVisibleRows(board, { tab, view: "out" })],
        rows,
      )
    : [];
  const picks = new Map([...rows, ...sizers].map((r) => [String(r.id), pickOf(placement, r, tab)]));
  const hooks = {
    figures,
    projCell: controls?.projCell ? (row, proj, isCpt) => controls.projCell(row, proj, isCpt) : null,
    ownCell: controls?.ownCell ? (row, own, isCpt, text) => controls.ownCell(row, own, isCpt, text) : null, // B3: the typed-Own editor
    starCell: controls?.starCell ? (row) => controls.starCell(row) : null, // B2
    // The Player cell names him in full and, for a phone, the cards' short name too (style.css shows one; 👁 V1: no name cut mid-word); then the seat tag of a man in
    // the lineup on either list (C21), a lock icon for a man locked in either seat (C20). A click's refusal (placement.message, lineup.js) is drawn under the name of the
    // row that was clicked (row-message.js, standard A14).
    playerCell: (row) => {
      // a greyed row's badge (seat-picker.js `short`), the sentence on hover, as classic's pool does; a seated or locked man already wears his seat tag or padlock
      const p = picks.get(String(row.id));
      const seat = placedSeat(placement, row.id);
      const lock = controls?.lockIcon?.(row) ?? "";
      const short = !p.action && p.short ? String(p.short) : "";
      // "no projection" is not repeated beside the name while the Proj column already says it
      const noProj = /no projection/i.test(short);
      const projDrawn = cols.some((c) => c.key === "proj" || c.key === "cptProj");
      const why = noProj ? (projDrawn ? "" : short) : seat || lock ? "" : short;
      const every = controls?.marked?.(row, "included")
        ? `<span class="sd-every" title="In every lineup">Every</span>`
        : "";
      // one chip on a locked Captain: the padlock's CPT says the seat; a seated man has no "+" rule box
      const seatTag = seat === "cpt" && lock.includes("sd-lock-seat") ? "" : seatTagHtml(seat);
      const extra = `<span class="sd-seat-slot">${every}${seatTag}${lock}</span>`;
      return `${playerWhoHtml(row, { nameHtml: cardNameHtml(row), tail: seat ? "" : (controls?.addRule?.(row) ?? ""), tagWrap: (tag) => `${noTagHtml(Boolean(controls?.marked?.(row, "no")))}${statusSwitchHtml(row, tag, { canWrite: false })}`, extra, why, game: board?.game })}${messageIsFor(placement?.message, row.id) ? rowMessageHtml(placement.message.text, placement.message.tone) : ""}`;
    },
    valueCell: (row) => poolValueHtml(row, figures),
    // A man seated in the lineup, on either list, has his row tinted (the classic pool's `inl`), kept apart from a lock (the icon, C20), beside the Optimizer's own look (excluded: `excl`), each class once.
    // A row that cannot be clicked is greyed (`blk`) instead of a pick row (`pk`, A18); the lookup is made once per row and shared by the class and the attributes.
    // A locked man is not greyed: he is available, held, and wears his padlock badge on a normal row (his click still does nothing, the reason on hover).
    rowClass: (row) =>
      [
        ...new Set(
          [
            placedSeat(placement, row.id) ? "inl" : "",
            picks.get(String(row.id)).full
              ? ""
              : picks.get(String(row.id)).action
                ? "pk"
                : placedSeat(placement, row.id) || controls?.marked?.(row, "locked")
                  ? "" // a seated man is never dimmed, seated by hand or by a Load
                  : "blk",
            ...String(controls?.rowClass?.(row, tab) ?? "")
              .trim()
              .split(/\s+/),
          ].filter(Boolean),
        ),
      ].join(" "),
    rowAttrs: (row) => `${pickAttrsHtml(picks.get(String(row.id)))} style="${teamVars(row.team, palette)}"`,
    ctlCell: (row, key) => controlCellHtml(row, key, tab),
  };
  const sized = sizers.map((r) => sizerRowHtml(showdownRowHtml(r, hooks, cols))).join("");
  if (!rows.length) {
    const noneOut = poolMarksLive() && poolViewFor(board) === "out" && poolOutIds(board, tab).size === 0; // NBA parity batch 5: an Out view with nobody Out says so; one emptied by filters keeps the no-match words
    return `<tr class="sd-pool-empty-row"><td class="lineup-pool-empty" colspan="${cols.length}">${escapeHtml(noneOut ? `No man is excluded or out on the ${tab === "cpt" ? "Captain" : "FLEX"} list.` : emptyPoolText(board, poolState.filters))}</td></tr>${sized}`;
  }
  return rows.map((r) => showdownRowHtml(r, hooks, cols)).join("") + sized;
}

/** The words beside the heading: the board's reading in a few words ("Figures: TwoGun only"); "" for a board with no figures. */
export function poolNoteText(board) {
  const reading = readingShortText(board, ", ");
  return reading ? `Figures: ${reading}` : "";
}

const HOVER_WORDS = "on a computer, hover any Proj or Own cell for exactly how that number was made"; // read on a tap too, where a tap on the cell adds the player

// One half's words in the legend (🔵 R2): figures-label.js halfName's "none ticked" and "none for this game" become clauses of their own
// ("no ownership source ticked"), never "own from none ticked"; `what` names the half ("projection", "ownership", "FLEX ownership").
function halfClause(what, text) {
  if (text === "none ticked") return `no ${what} source ticked`;
  if (text === "none for this game") return `no ${what} figures for this game`;
  return `${what === "projection" ? "proj" : what === "ownership" ? "own" : what} from ${text}`;
}

/** The legend's sentence for the two halves (halfName's words): "Proj and own from TwoGun" when they name the same sources, else the
 *  projection clause and the ownership clause, a FLEX / Captain split read as one clause ("FLEX ownership from A and Captain ownership from B"). */
export function figuresSentence(proj, own) {
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  if (proj === own && !/^none /.test(proj)) return `Proj and own from ${proj}`;
  const split = /^FLEX (.+); CPT (.+)$/.exec(own);
  const ownClause = split
    ? `${halfClause("FLEX ownership", split[1])} and ${halfClause("Captain ownership", split[2])}`
    : halfClause("ownership", own);
  return `${cap(halfClause("projection", proj))}; ${ownClause}`;
}

/**
 * The line under the table (moved from the retired Rankings tab, D40): the sources that fed the numbers, read off the board, never a
 * fixed sentence. A board that names its reading (board.figures and board.mode.ticked, the figures label's facts: figures-label.js
 * halfName and stampText) is named from them with their as-of, so a TwoGun board reads "Proj and own from TwoGun" (Phase B item 1: the
 * old sentence said no source had published ownership while the pool showed his figures). A board without them (an older one, the dev
 * sample) keeps the old sentence: R85, only the sources in board.ownershipUsedIds fed the numbers (a set-aside source is not named); an
 * older board without the list names them all.
 */
export function poolLegendText(board) {
  const proj = halfName(board, "projection");
  const own = halfName(board, "ownership");
  if (proj !== null && own !== null) {
    const stamp = stampText(board.figures);
    return `${figuresSentence(proj, own)}${stamp ? ` (as of ${stamp})` : ""}. A dash means no figure · ${HOVER_WORDS}`;
  }
  const sources = board?.sources ?? [];
  const projLabels = joinWords(sources.filter((s) => s.kind === "projection").map((s) => s.label));
  const hasKickerCard = sources.some((s) => s.kind === "kicker");
  const ownSources = board?.ownershipSources ?? [];
  const usedIds = board?.ownershipUsedIds;
  const usedOwn = Array.isArray(usedIds) ? ownSources.filter((s) => usedIds.includes(s.id)) : ownSources;
  const ownLabels = joinWords(usedOwn.map((s) => s.label));
  const projText = projLabels ? `Proj from ${projLabels}${hasKickerCard ? " (kickers as consolidated)" : ""}` : "";
  const ownText = ownLabels
    ? `Own from ${ownLabels}; a dash where nobody has published one`
    : ownSources.some((s) => (s.rows ?? []).length)
      ? "Own: no source in use names enough of the main players"
      : "Own: no source has published showdown ownership yet";
  const sourceSentence = [projText, ownText].filter(Boolean).join("; ");
  return [sourceSentence, HOVER_WORDS].filter(Boolean).join(" · ");
}

/** The Captain | FLEX switch, first in the filter bar (classic's `.tabs` segment), the tab on screen marked active. */
export function poolTabsHtml(active = poolTab()) {
  const btns = POOL_TABS.map(
    (t) =>
      `<button type="button" class="${t.key === active ? "active on" : ""}" data-pool-tab="${t.key}" aria-pressed="${t.key === active}">${t.label}</button>`,
  ).join("");
  return `<div class="tabs sd-pool-tabs" id="sd-pool-tabs" role="group" aria-label="Player pool list" title="Pool">${btns}</div>`;
}

/** NBA parity batch 2 item 1: the red NO chip over the list (classic's), naming the open mode's NO men on this board; "" off the live app or with nobody on NO. */
export function poolNoChipHtml(board) {
  if (!live() || !controls?.marked) return "";
  return sdNoChipHtml({ mode: controls?.mode?.(), men: (board?.rows ?? []).filter((r) => controls.marked(r, "no")) });
}

/** The whole pool, the classic pool's markup (lineup-pool.js rightColumnHtml): the table in its box (no scroll box since A15: the page scrolls and the head sticks under the filter bar), the legend.
 *  `rows`: poolVisibleRows(board), computed once by the caller so the filter bar's count reads the same list. */
export function poolHtml(board, placement, rows) {
  return `
    <section id="sd-pool" class="sd-pool pool">
      <div id="sd-no-holder" class="poolstrip">${poolNoChipHtml(board)}</div>
      <div class="tbl" id="sd-pool-tbl" title="${escapeHtml(poolLegendText(board))}">
        <table id="sd-table" class="lineup-pool-table sd-pool-table">
          <colgroup>${colsHtml(poolColumns(board).map((c) => c.key))}</colgroup>
          <thead id="sd-thead">${poolHeadHtml(board)}</thead>
          <tbody id="sd-tbody">${poolBodyHtml(board, rows, placement)}</tbody>
        </table>
      </div>
      ${board?.deviceNote ? `<div class="table-legend sd-device-note" role="note">${escapeHtml(board.deviceNote)}</div>` : ""}
      ${board?.siteEditsNote ? `<div class="table-legend sd-device-note" role="note">${escapeHtml(board.siteEditsNote)}</div>` : ""}
    </section>`;
}

// ---------- wiring ----------

/**
 * Wires the drawn pool (`poolEl`, #sd-pool): a header click sorts it (only its head and body are redrawn, through ctx.repaint), and each
 * name carries its whole self on hover, a tagged row showing the cards' short name. ctx = { board, repaint() }. The rows' click
 * (pick-rows.js wirePickRows, with POOL_PICK_SKIP) and the Optimizer's row controls are lineup.js's to wire.
 */
export function wirePool(poolEl, ctx) {
  poolEl.querySelectorAll("th[data-col]").forEach((th) => {
    th.addEventListener("click", () => {
      poolState.sort = nextPoolSort(poolState.sort, th.dataset.col);
      ctx.repaint();
    });
  });
  const rowOf = (id) => (ctx.board?.rows ?? []).find((r) => String(r.id) === String(id));
  poolEl.querySelectorAll("tr[data-id]").forEach((tr) => {
    const n = tr.querySelector?.(".player-name");
    if (!n) return;
    const full = rowOf(tr.dataset.id)?.name ?? (n.title || n.textContent); // the row's name: the cell holds both the full and the short name
    n.title = full; // Adam 1:45 PM 11-16: full names, never shortened (a tagged row no longer swaps in the short form)
  });
}

/** Wires the Captain | FLEX switch in the filter bar (filter-bar.js calls it once per draw of the bar): a click picks the tab, marks the buttons and repaints the pool (`repaint`). */
export function wirePoolTabs(barEl, repaint) {
  const buttons = [...barEl.querySelectorAll("[data-pool-tab]")];
  buttons.forEach((btn) => {
    btn.addEventListener("click", () => {
      if (!setPoolTab(btn.dataset.poolTab)) return;
      buttons.forEach(markPoolTab);
      repaint();
    });
  });
}

/**
 * Redraws the pool's head and body in place (a filter, a sort, a lock or the modes answer's notes), keeping its scroll box and its
 * place. ctx = { board, placement(), repaint(), onRepaint?(poolEl, rows), onCount?(shown, total), takeEdit?(poolEl), restoreEdit?(poolEl, carry) }: a
 * typed-number box that is open is taken out before the body is replaced and put back in the new one with its text and focus (A3), never read as a click away.
 * Returns the rows shown, or null when no pool is drawn.
 */
export function paintPool(container, ctx) {
  const pool = container?.querySelector?.("#sd-pool");
  const head = pool?.querySelector?.("thead");
  const body = pool?.querySelector?.("tbody");
  if (!pool || !head || !body) return null;
  const rows = poolVisibleRows(ctx.board);
  const openEdit = ctx.takeEdit?.(pool) ?? null;
  const cols = pool.querySelector?.("colgroup");
  if (cols) cols.innerHTML = colsHtml(poolColumns(ctx.board).map((c) => c.key));
  head.innerHTML = poolHeadHtml(ctx.board);
  body.innerHTML = poolBodyHtml(ctx.board, rows, ctx.placement());
  const noHolder = pool.querySelector?.("#sd-no-holder");
  if (noHolder) noHolder.innerHTML = poolNoChipHtml(ctx.board); // NBA parity batch 2 item 1: the NO chip follows a NO press (its buttons are new, wired with the rows)
  wirePool(pool, ctx);
  fitListNames(pool);
  ctx.onRepaint?.(pool, rows);
  ctx.restoreEdit?.(pool, openEdit);
  ctx.onCount?.(rows.length, (ctx.board?.rows ?? []).length);
  return rows;
}
