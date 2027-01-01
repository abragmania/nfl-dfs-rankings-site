// Tabs above the screen: Optimizer (the main-slate tab and the default, D70; since Optimizer-first step 4 it also holds the game strip and
// the filter bar, drawn by gamestrip.js/filterbar.js, and since optimizer standard C9 and C17 (round 5) the one player table, the pool, lineup-pool.js, which took over every column and control
// of the ranked list Rankings used to show; the Rankings and Favorites tabs are retired, RETIRED_TABS: their old keys, a remembered one included, open the Optimizer), Showdown, Entries (app and site alike, D71). Projections and Projected Ownership are not tabs here any more: the header's
// Sources link opens ONE Sources page (public/js/sources-page.js: which sources, their weights, when each was pulled), and the two
// per-player tables below it are this file's renderProjectionsPanel and renderOwnershipPanel, chosen by a Projections | Ownership
// switch on that page (Adam 2026-10-18; SOURCE_TABS keeps the two old tab keys, so "?tab=projections" and "?tab=ownership" still land there).
import { escapeHtml, dec1 } from "./format.js?v=6b2fabdb0f";
import { store, passesProjFloor, hasRealProjection, CLASSIC_PROJ_FLOOR, activeSlateRows, sortRows } from "./state.js?v=6b2fabdb0f";
import { showAllToggleHtml, wireShowAllButtons } from "./filterbar.js?v=6b2fabdb0f";
import { sourceFailedMarkerHtml, sortArrowHtml, sortArrowText, rowIsOut, lineupOutTagHtml } from "./table.js?v=6b2fabdb0f";
import { playerLineHtml } from "./player-row.js?v=6b2fabdb0f";
import { posPillHtml } from "./showdown/table.js?v=6b2fabdb0f"; // the coloured position badge the Showdown lists wear, on the classic Players tables too (mock B)
import { injuryUnmatchedHtml } from "./unmatched.js?v=6b2fabdb0f";
import { sourceIsTicked } from "./sources-page-html.js?v=6b2fabdb0f"; // the one tick predicate (the Sources page and the Showdown tables use it too)
import { newMarkHtml } from "./new-lineups.js?v=6b2fabdb0f";

// The classic projection floor (D52) as it applies to the two source tables: the same predicate and the same
// "Show all players" toggle as the Rankings table, nothing else from the filter bar. These tabs have no search
// box, so the Rankings search text is blanked here: a name typed on Rankings must not switch their floor off.
function floorRows(rows) {
  const filters = { ...store.get().filters, search: "" };
  return rows.filter((r) => passesProjFloor(r, filters));
}

// One line above a source table when the floor is hiding rows.
function floorNoteHtml(allRows, shownRows) {
  const hidden = allRows.length - shownRows.length;
  const showAll = Boolean(store.get().filters.showAllPlayers);
  if (hidden <= 0 && !showAll) return "";
  const text =
    hidden > 0
      ? `${shownRows.length} of ${allRows.length} shown` // item 7 (lead 3:10 PM 11-11): a few words; the floor is the hover
      : `All ${allRows.length} shown`;
  const why = `Hidden: projected for ${CLASSIC_PROJ_FLOOR.toFixed(1)} points or fewer, or no projection.`;
  return `<p class="tab-note" title="${escapeHtml(why)}">${escapeHtml(text)} ${showAllToggleHtml(showAll, `data-action="show-all"`)}</p>`;
}

/** The Cash ranks tab's key (cash-ranks-tab.js): it reads the Cash tab's board (app.js shownBoardTab). */
export const CASH_RANKS_TAB = "cashranks";

/** The GM tab's key (gm-tab.js). */
export const GM_TAB = "gm";

/** The Team by week tab's key (team-weeks-tab.js). */
export const MATCHUPS_TAB = "matchups";

const TABS = [
  { key: "lineup", label: "Optimizer" }, // DECISIONS.md D70: "Optimizer" (was "Lineup Builder"); the first tab since Rankings folded into it (step 4)
  { key: "lineups", label: "Lineups" }, // Adam 2026-11-08: the Optimizer panel showing only its results (New and Saved lineups), app and site; app.js adds #lineup-panel.lineups-only
  { key: "entries", label: "Entries" }, // rules repo 2026-10-17: Entries is its own tab (was a section under the Optimizer); the site runs it in the browser (D71)
  { key: CASH_RANKS_TAB, label: "Cash ranks" }, // Adam, NBA port 2: each man's share of the near-best cash lineups (cash-ranks-tab.js); app and site alike; last, so every older tab keeps its place
  { key: GM_TAB, label: "GM" }, // Adam 12-24: one game's two offenses by depth chart (gm-tab.js); app and site alike
  { key: MATCHUPS_TAB, label: "Team by week" }, // Adam 12-29: a team's defense, or offense, week by week (team-weeks-tab.js); app and site alike
  { key: "log", label: "Log" }, // Adam 12-14: every projection-related change on the loaded main slate (public/js/log-tab.js); app and site alike (the site reads the baked log)
];

// The desktop bar's groups (Adam 12-29, as NBA's; look/topbar.css draws them, every other screen draws the tabs in one run). Log's group is joined by Sources and Injuries.
const TAB_GROUPS = [
  { cls: "big", label: "", keys: ["lineup", "lineups"] },
  { cls: "", label: "Lineups", keys: ["entries"] },
  { cls: "", label: "Research", keys: [CASH_RANKS_TAB, GM_TAB, MATCHUPS_TAB] },
  { cls: "log-grp", label: "Data", keys: ["log"] },
];

/** `tabs` ([{key}]) drawn by `html(tab)`, each group in its own span. Pure. */
export function groupedTabsHtml(tabs, html) {
  return TAB_GROUPS.map((g) => {
    const inside = tabs
      .filter((t) => g.keys.includes(t.key))
      .map(html)
      .join("");
    return inside ? `<span class="tab-grp${g.cls ? ` ${g.cls}` : ""}" data-label="${g.label}">${inside}</span>` : "";
  }).join("");
}

// The Showdown tab is no longer drawn (2026-11-13: the Main slate / Showdown switch in the one top bar is the door, the same order on both screens: Optimizer | Lineups | Entries | Sources);
// its page (showdown-tab.js) stays reachable by its key, a remembered one included.
const HIDDEN_TAB_KEYS = Object.freeze(["showdown"]);

// Tab keys that are no longer drawn, and the tab each one opens instead (Adam 2026-10-18, Optimizer-first step 3: the Favorites
// tab goes and its old key opens the Optimizer); step 4 retires "rankings" the same way, as Rankings folds into the Optimizer.
export const RETIRED_TABS = Object.freeze({ favorites: "lineup", rankings: "lineup" });

// The Sources page's Players switch; its keys stay the old tab keys, so "?tab=projections" and "?tab=ownership" still land on the page.
export const SOURCE_TABS = Object.freeze([
  Object.freeze({ key: "projections", label: "Projections" }),
  Object.freeze({ key: "ownership", label: "Ownership" }),
]);
export const isSourcesTab = (key) => SOURCE_TABS.some((t) => t.key === key);

/** The Injuries tab's key (injuries-tab.js): opened by the top bar's Injuries button beside Sources, on classic and Showdown alike. */
export const INJURIES_TAB = "injuries";

/** Which table the header's Sources link opens: the one already showing, else the one last shown, else Projections. */
export function sourcesTabToOpen(current, last) {
  if (isSourcesTab(current)) return current;
  return isSourcesTab(last) ? last : SOURCE_TABS[0].key;
}

// The public site marks the page `is-site` (tools/publish.mjs injectSite marks the html tag at publish time; site-src/site.js adds it too), the same signal filterbar.js reads.
export function onSitePage() {
  return typeof document !== "undefined" && Boolean(document.documentElement?.classList?.contains("is-site")); // a page stand-in with no documentElement is the app
}

/** The tabs to draw: all of them, in the app and on the public site alike (D71: the site runs Entries in the visitor's browser, site-src/site-entries.js). */
export function visibleTabs() {
  return [...TABS];
}

/** The tab to show: the stored one when it is drawn, a retired key's replacement (RETIRED_TABS) when that is drawn, else the
 *  Optimizer (an unknown key). */
export function shownTab(activeTab, tabs = visibleTabs()) {
  const key = Object.prototype.hasOwnProperty.call(RETIRED_TABS, activeTab) ? RETIRED_TABS[activeTab] : activeTab;
  return tabs.some((t) => t.key === key) || isSourcesTab(key) || key === INJURIES_TAB || HIDDEN_TAB_KEYS.includes(key)
    ? key
    : "lineup";
}

/** `lineupsNew`: how many built lineups he has not seen; above 0 the Lineups button says NEW. */
export function renderTabs(container, activeTab, onTabClick, { lineupsNew = 0 } = {}) {
  container.innerHTML = groupedTabsHtml(visibleTabs(), (t) => {
    const count = t.key === "lineups" ? newMarkHtml(lineupsNew, 'id="lineups-tab-count"') : "";
    return `<button type="button" class="tab-btn${t.key === activeTab ? " active" : ""}" data-tab="${t.key}">${escapeHtml(t.label)}${count}</button>`;
  });
  container.querySelectorAll(".tab-btn").forEach((el) => {
    el.addEventListener("click", () => onTabClick(el.dataset.tab));
  });
}

// The few board notes that exist (the scoring fallback, an unreadable overrides file) are shown as one quiet
// line inside the tab they belong to (board.tabNotes), never as header pills.
function tabNotesHtml(notes, board = null) {
  const list = (notes ?? []).filter((n) => Boolean(n) && n !== board?.injuryNote); // item 7: the injury note is the Data as of block's, above, never repeated here
  return list.length ? `<p class="tab-note">${escapeHtml(list.join(" "))}</p>` : "";
}

const PASTE_POSITIONS = ["QB", "RB", "WR", "TE", "DST"];

// A successful (or failed) paste's result text, kept at module level so it survives the board reload
// that follows a successful submit (that reload calls renderProjectionsPanel again with a fresh
// container, which would otherwise wipe out the message the user just triggered). Cleared at the start
// of every new submit so a stale result never lingers under a fresh "Submitting...".
let lastPasteResultText = null;

// The Projections table's sort, kept here (separate from ownSort) so it survives the re-render that follows a board
// reload. Default Proj high to low. Column keys: player, proj, cov, or "src:<id>".
let projSort = { col: "proj", dir: "desc" };

// A projection source is in the blend when it is ticked (switched on and not at weight 0; a card with no weight is on); otherwise it is not used.
const isProjectionNotUsed = (s) => !sourceIsTicked(s);

// A source column that is not in the blend: dimmed by its class (style.css .sv-unused), never a "(not used)" word in the header
// (👁 finding 7); its hover says it. Shared with the Showdown tables (showdown/tabs.js), which dim an unticked source the same way.
export const UNUSED_COL = Object.freeze({
  cls: "sv-unused",
  headTitle: "Not used: unticked on the Sources page, or at weight 0.",
});
export const unusedColumn = (key, label) => ({ key, label, ...UNUSED_COL });
// A missing figure in these tables: words, never a bare dash and never a zero.
export const NO_NUMBER = '<span class="sv-none">no number</span>';

// Projections table columns (Adam, 2026-10-10: like Projected Ownership): Player, Proj (the blend), the sources
// in the blend in config order, the sources not in the blend (dimmed), then Coverage. No Team column: the player line already shows
// the team (D80; Adam 2026-10-18 round 3, as Rankings did in round 1).
export function projectionColumns(sources, isNotUsed = isProjectionNotUsed) {
  return [
    { key: "player", label: "Player" },
    { key: "proj", label: "Proj" },
    ...sources.filter((s) => !isNotUsed(s)).map((s) => ({ key: `src:${s.id}`, label: s.label })),
    ...sources.filter(isNotUsed).map((s) => unusedColumn(`src:${s.id}`, s.label)),
    { key: "cov", label: "Coverage" },
  ].map(withShortHead);
}

// A source's head in a word for an iPad, where the full names stacked four and five lines deep (Adam's walk of 12-24):
// the letters in its brackets ("One Week Season (FTN)" is FTN), else its first word; the full name stays the head's text and hover.
export function shortHead(label) {
  const text = String(label ?? "");
  const bracket = /\(([^)]+)\)\s*$/.exec(text);
  if (bracket) return bracket[1];
  return text.split(/\s+/)[0] || text;
}
export function withShortHead(c) {
  if (!c.key.startsWith("src:")) return c;
  const short = shortHead(c.label);
  if (short === c.label) return c;
  return { ...c, short, headTitle: c.headTitle ? `${c.label}. ${c.headTitle}` : c.label };
}

/**
 * A source's column is left out when no player on the slate has a number in it (upgrade F3: four of six ownership columns were all dashes). The source itself
 * stays on the Sources page's cards above, with its own status. Player, blend and coverage columns always stay; with no rows at all nothing is dropped. Pure.
 */
export function dropEmptySourceColumns(cols, rows, valueOf) {
  if (!rows?.length) return cols;
  return cols.filter((c) => !c.key.startsWith("src:") || rows.some((r) => valueOf(r, c.key) != null));
}

// The Projections table under the Sources page's Players heading: the paste box, the floor note and the sortable table. Which
// sources feed it and their weights are the Sources page above (sources-page.js), not cards here.
export function renderProjectionsPanel(container, board, callbacks) {
  const sources = (board.sources ?? []).filter((s) => s.kind === "projection");
  const pasteOptions = PASTE_POSITIONS.map((p) => `<option value="${p}">${p}</option>`).join("");

  container.innerHTML = `
    ${tabNotesHtml(board.tabNotes?.projections, board)}
    ${injuryUnmatchedHtml(board.unmatched?.bySource?.["espn-injuries"], escapeHtml)}
    ${floorNoteHtml(activeSlateRows(board), floorRows(activeSlateRows(board)))}
    <div class="tab-table-group"><div class="tab-table-wrap scroll-panel"><table class="source-value-table sv-classic"><thead></thead><tbody></tbody></table></div></div>
    <details class="paste-box">
      <summary>Paste a FantasyPros table</summary>
      <div class="paste-box-controls">
        <select id="paste-position" class="chip">${pasteOptions}</select>
        <button type="button" id="paste-submit" class="chip">Submit</button>
      </div>
      <textarea id="paste-text" rows="8" placeholder="Paste the whole FantasyPros page for this position here"></textarea>
      <div id="paste-result" class="paste-result">${lastPasteResultText ? escapeHtml(lastPasteResultText) : ""}</div>
    </details>
  `;

  wireShowAllButtons(container);

  // The player table sorts like the Projected Ownership table (Adam, 2026-10-10): the wrapper and <table> are
  // rendered once above; a header click rebuilds only thead and tbody.
  const valueOf = (r, col) => {
    if (col === "player") return r.name ?? null;
    if (col === "proj") return hasRealProjection(r) ? r.proj : null; // a listed-out man's 0 with no source number is missing, not 0.0
    if (col === "cov") return r.coverage ?? null;
    return r.projBySource?.[col.slice(4)] ?? null;
  };
  const cols = dropEmptySourceColumns(projectionColumns(sources, isProjectionNotUsed), activeSlateRows(board), valueOf);
  // A sort left over from a source that is no longer a column falls back to Proj high to low.
  if (!cols.some((c) => c.key === projSort.col)) projSort = { col: "proj", dir: "desc" };

  const theadEl = container.querySelector(".source-value-table thead");
  const tbodyEl = container.querySelector(".source-value-table tbody");
  const shownRows = floorRows(activeSlateRows(board));
  const draw = () => {
    theadEl.innerHTML = sortableHeadHtml(cols, projSort, true);
    // A1: a player blended without a source that failed for his position says so beside his coverage.
    tbodyEl.innerHTML = sortableBodyHtml(shownRows, cols, projSort, valueOf, (r) =>
      sourceFailedMarkerHtml(r, board.sources),
    );
    theadEl.querySelectorAll("th[data-col]").forEach((th) => {
      th.addEventListener("click", () => {
        const col = th.dataset.col;
        projSort =
          projSort.col === col
            ? { col, dir: projSort.dir === "asc" ? "desc" : "asc" }
            : { col, dir: sortDefaultDir(col) };
        draw();
      });
    });
  };
  draw();

  const pasteBox = container.querySelector(".paste-box");
  const inBox = (sel) => container.querySelector(sel) ?? pasteBox?.querySelector(sel);
  inBox("#paste-submit").addEventListener("click", async () => {
    const pos = inBox("#paste-position").value;
    const text = inBox("#paste-text").value;
    const resultEl = inBox("#paste-result");
    lastPasteResultText = null;
    resultEl.textContent = "Submitting...";
    try {
      const data = await callbacks.onPaste({ pos, text });
      if (data.ok) {
        const rowCount = Array.isArray(data.rows) ? data.rows.length : 0;
        lastPasteResultText = `Parsed ${rowCount} rows, dropped ${data.dropped ?? 0}, unmatched ${(data.unmatched ?? []).length}.`;
      } else {
        lastPasteResultText = `Paste failed: ${data.error?.message ?? "unknown error"}`;
      }
    } catch (e) {
      lastPasteResultText = `Paste failed: ${e.message}`;
    }
    // A successful paste triggers a board reload (callbacks.onPaste in app.js), which re-renders this
    // whole panel with a fresh container before this await resolves; the original resultEl reference can
    // already be detached from the document by then, so it's re-queried here rather than reused.
    const freshResultEl =
      (typeof document !== "undefined" && document.getElementById?.("paste-result")) || inBox("#paste-result");
    if (freshResultEl) freshResultEl.textContent = lastPasteResultText;
  });
  placePasteFold("sources-panel", pasteBox);
  container.addEventListener?.("mouseover", titleCutName);
}

// A name cut with dots (style.css gives it a fixed column beside a badge) carries the whole of it on its hover. One function, so a redraw adds no second listener.
export function titleCutName(event) {
  const name = event.target?.closest?.(".player-name");
  if (name && name.scrollWidth > name.clientWidth) name.title = name.textContent;
}

/** The paste fold stands in the Sources page's right-hand column, under Other sources; a null `box` empties it (the Ownership tab has none). */
export function placePasteFold(panelId, box) {
  const host = typeof document !== "undefined" ? document.querySelector?.(`#${panelId} .sp-paste-host`) : null;
  host?.replaceChildren(...(box ? [box] : []));
}

// The Projected Ownership table's sort, kept here so it survives the re-render that follows a board reload or a
// floor toggle. Default Own% high to low, as on Rankings. Column keys: player, own, cov, or "src:<id>".
let ownSort = { col: "own", dir: "desc" };

// Player starts A to Z; every number column starts high to low (the Rankings pattern, state.js). No Opp or Team column (Adam 2026-10-18 Q1, round 3).
export function sortDefaultDir(col) {
  return col === "player" ? "asc" : "desc";
}

// Projected Ownership table (Adam, 2026-10-10: Own% close to the left, every column sortable). Columns: Player,
// Own% (the blend), the sources that feed the blend in config order, the sources not in the blend
// (weight 0 or switched off; dimmed, UNUSED_COL), then Quoted coverage. Header clicks reuse the Rankings pattern
// (sortable/sorted classes, ▲/▼ arrow, blanks last either way via state.js sortRows). The scroll wrapper and
// <table> are rendered once by renderOwnershipPanel; only the thead and tbody are rebuilt on a sort click, so
// the wrapper keeps the height app.js's adjustScrollPanels gave it and its scroll position.
// A head too long for one line is shortened, its full words staying in the hover.
const ownershipHead = (s) =>
  /percent rostered$/i.test(s.label) ? { label: "FBG rostered", headTitle: s.label } : { label: s.label };

function ownershipColumns(sources, isNotUsed) {
  return [
    { key: "player", label: "Player" },
    { key: "own", label: "Own%" },
    ...sources.filter((s) => !isNotUsed(s)).map((s) => ({ key: `src:${s.id}`, ...ownershipHead(s) })),
    ...sources.filter(isNotUsed).map((s) => {
      const head = ownershipHead(s);
      const col = unusedColumn(`src:${s.id}`, head.label);
      return head.headTitle ? { ...col, headTitle: `${head.headTitle}. ${col.headTitle}` } : col;
    }),
    { key: "cov", label: "Coverage", headTitle: "Quoted coverage" },
  ].map(withShortHead);
}

/**
 * When one source alone feeds a merged column and its figure is the merged one on every row, its own column is not drawn; the merged
 * column's hover names it. `feeds`: the keys of the sources in use for that column. A differing figure (a typed override) keeps both. Pure.
 */
export function foldSoleSource(cols, rows, valueOf, mergedKey, feeds) {
  const only = feeds.length === 1 ? cols.find((c) => c.key === feeds[0]) : null;
  const shown = (v) => (v == null ? null : dec1(v));
  if (!only || !rows.length || rows.some((r) => shown(valueOf(r, only.key)) !== shown(valueOf(r, mergedKey))))
    return cols;
  return cols
    .filter((c) => c !== only)
    .map((c) => (c.key === mergedKey ? { ...c, headTitle: `From ${only.headTitle ?? only.label}` } : c));
}

// `reserveArrow`: the Projections and Projected Ownership tables draw the (hidden) arrow span on every header so a sort click moves no column (D80);
// the Optimizer pool keeps plain text. Both take the arrow from table.js, the one copy.
export function sortableHeadHtml(cols, sort, reserveArrow = false) {
  const head = cols
    .map((c) => {
      const active = sort.col === c.key;
      const arrow = reserveArrow ? sortArrowHtml(active, sort.dir, true) : active ? sortArrowText(sort.dir) : "";
      const extra = c.cls ? ` ${escapeHtml(c.cls)}` : ""; // a column's own class (the Optimizer pool's lineup-star-col)
      const hover = c.headTitle ? ` title="${escapeHtml(c.headTitle)}"` : ""; // an unused source column says why it is dimmed (UNUSED_COL)
      const short = c.short && c.short !== c.label ? ` data-short="${escapeHtml(c.short)}"` : ""; // the shorter head an iPad shows (style.css), the full one stays the text
      return `<th data-col="${escapeHtml(c.key)}" class="sortable${sort.col === c.key ? " sorted" : ""}${extra}"${hover}${short}>${escapeHtml(c.label)}${arrow}</th>`;
    })
    .join("");
  return `<tr>${head}</tr>`;
}

// A hidden man's grey-red "O" and TwoGun's red OUT say one thing here, so both are drawn as the red OUT (its hover says whose word).
const oneOutTag = (row, tag) => (tag.includes("status-out") && rowIsOut(row) ? lineupOutTagHtml(row) : tag);

// `covMark(row)`: optional extra HTML after the Coverage number (the Projections tab's A1 marker).
export function sortableBodyHtml(rows, cols, sort, valueOf, covMark = () => "") {
  return sortRows(rows, sort.col, sort.dir, valueOf)
    .map((r) => {
      const cells = cols
        .map((c) => {
          const v = valueOf(r, c.key);
          // D80: the shared row; "main" keeps the red OUT tag (Adam 2026-10-15). The cell carries data-card-id so the name opens his card (2026-10-18).
          // Adam 2026-10-18 Q10: the full matchup pill shows here too (the shared row's default).
          if (c.key === "player")
            return `<td data-card-id="${escapeHtml(String(r.id))}"><span class="player-cell">${playerLineHtml(r, { tag: "main", tagWrap: (tag) => oneOutTag(r, tag), pos: true, posHtml: posPillHtml })}</span></td>`;
          if (c.key === "cov") return `<td>${v == null ? NO_NUMBER : `${Math.round(v * 100)}%`}${covMark(r)}</td>`;
          return `<td${c.cls ? ` class="${escapeHtml(c.cls)}"` : ""}>${v == null ? NO_NUMBER : dec1(v)}</td>`;
        })
        .join("");
      return `<tr>${cells}</tr>`;
    })
    .join("");
}

export function renderOwnershipPanel(container, board, callbacks) {
  const sources = (board.sources ?? []).filter((s) => s.kind === "ownership");

  // Coverage here must describe ownership coverage, not the projection blend's coverage field that
  // board rows also carry. Same definition as the projection blend (server/rank/blend.js): the covering
  // sources' weight as a share of the total weight of the sources that count, where a source counts when it is
  // switched on, its weight is above 0 and it produced records. A source kept at weight 0 is shown in its own
  // column but never counts here (D35). A player none of the counting sources published a number for is 0%,
  // as the Projections tab says it; a table with no counting source at all has no coverage to report.
  const isKeptOnly = (s) => !sourceIsTicked(s);
  const usedSources = sources.filter((s) => !isKeptOnly(s) && Number(s.weight) > 0 && Number(s.recordCount) > 0);
  const usedWeight = usedSources.reduce((sum, s) => sum + Number(s.weight), 0);
  const coverageFn = (r) => {
    if (!usedSources.length || !(usedWeight > 0)) return null;
    const covering = usedSources.reduce((sum, s) => sum + (r.ownBySource?.[s.id] != null ? Number(s.weight) : 0), 0);
    return covering / usedWeight;
  };

  const rows = activeSlateRows(board); // the whole board, or the active second slate's players (D57)

  container.innerHTML = `
    ${tabNotesHtml(board.tabNotes?.ownership, board)}
    ${floorNoteHtml(rows, floorRows(rows))}
    <div class="tab-table-group"><div class="tab-table-wrap scroll-panel"><table class="source-value-table sv-classic"><thead></thead><tbody></tbody></table></div></div>
  `;

  wireShowAllButtons(container);
  placePasteFold("sources-panel", null);
  container.addEventListener?.("mouseover", titleCutName);

  const valueOf = (r, col) => {
    if (col === "player") return r.name ?? null;
    if (col === "own") return r.own ?? null;
    if (col === "cov") return coverageFn(r);
    return r.ownBySource?.[col.slice(4)] ?? null;
  };
  const drawn = dropEmptySourceColumns(ownershipColumns(sources, isKeptOnly), rows, valueOf);
  const feeds = drawn.filter((c) => c.key.startsWith("src:") && c.cls !== UNUSED_COL.cls).map((c) => c.key);
  const cols = foldSoleSource(drawn, rows, valueOf, "own", feeds);
  // A sort left over from a source that is no longer a column (a different week's sources) falls back to Own% high to low.
  if (!cols.some((c) => c.key === ownSort.col)) ownSort = { col: "own", dir: "desc" };

  const theadEl = container.querySelector(".source-value-table thead");
  const tbodyEl = container.querySelector(".source-value-table tbody");
  const shownRows = floorRows(rows);
  const draw = () => {
    theadEl.innerHTML = sortableHeadHtml(cols, ownSort, true);
    tbodyEl.innerHTML = sortableBodyHtml(shownRows, cols, ownSort, valueOf);
    theadEl.querySelectorAll("th[data-col]").forEach((th) => {
      th.addEventListener("click", () => {
        const col = th.dataset.col;
        ownSort =
          ownSort.col === col
            ? { col, dir: ownSort.dir === "asc" ? "desc" : "asc" }
            : { col, dir: sortDefaultDir(col) };
        draw();
      });
    });
  };
  draw();
}

// The Optimizer tab's real implementation lives in lineup.js (its own state: locks, excludes, the
// nine slots and the option controls); re-exported here so app.js's existing
// `import { renderLineupPanel } from "./tabs.js?v=6b2fabdb0f"` keeps working unchanged. The Entries tab (rules repo 2026-10-17) is
// drawn by lineup.js too, because it reads the same saved lineups.
export { renderLineupPanel, renderEntriesPanel } from "./lineup.js?v=6b2fabdb0f";
