// The Matchups tab: one table per position of coloured chips (matchup-grid-core.js), filters, and two players side
// by side. Read only and visual: it changes no projection. Every figure is a chip's title, which opens on a tap
// (tap-tip.js).
import { getMatchupGrid } from "./api.js?v=60946b4146";
import { escapeHtml, kickoffClockPart } from "./format.js?v=60946b4146";
import { activeSlateGames, activeSlateRows, passesProjFloor, sortRows } from "./state.js?v=60946b4146";
import { teamLogoHtml } from "./player-row.js?v=60946b4146";
import { outTagHtml, statusTagsHtml, sortArrowHtml } from "./table.js?v=60946b4146";
import { showAllToggleHtml } from "./filterbar.js?v=60946b4146";
import { POSITIONS, gridFor, columnsFor, betterSide, sortValue } from "./matchup-grid-core.js?v=60946b4146";

let panel = null;
let lastBoard = null;
const view = {
  pos: "QB",
  teams: new Set(),
  gameId: "",
  search: "",
  role: "",
  salMin: "",
  salMax: "",
  showAll: false,
  sort: { col: "role", dir: "desc" },
  compare: [],
};
const fetched = new Map(); // board time -> answer, or null while it is being read
// The game and team chips fold on a phone, where they would push the first player off the screen; open elsewhere.
let moreOpen = typeof window === "undefined" || !window.matchMedia?.("(max-width: 599px)").matches;
let foldOpen = false; // a phone's one Filters line over role, salary, sort, games and teams; every other screen shows them all

function gridData(board) {
  const key = `${board.slate?.season}/${board.slate?.week}/${board.generatedAt ?? ""}`;
  if (!fetched.has(key)) {
    fetched.set(key, null);
    getMatchupGrid()
      .then((r) => (r?.ok ? r : { ok: false, message: r?.error?.message ?? "no answer" }))
      .catch((e) => ({ ok: false, message: e.message }))
      .then((r) => {
        fetched.set(key, r);
        if (panel && !panel.hidden) draw();
      });
  }
  return fetched.get(key);
}

const floored = (rows) => rows.filter((r) => passesProjFloor(r, { showAllPlayers: false }));

function gridOf(pos, data, board, rows) {
  const atPos = rows.filter((r) => r.pos === pos);
  return gridFor(pos, { rows, pool: floored(atPos), data, board });
}

// `numbered`: every chip prints its figure (compare, where two chips of one colour must still differ to the eye).
function chipHtml(cell, numbered = false) {
  const tip = cell.hover ? ` title="${escapeHtml(cell.hover)}"` : "";
  const text = numbered ? cell.full || cell.text || "no data" : cell.text;
  // A phone has no room for a hover hunt: a chip that is only a colour elsewhere prints its figure there (a forecast its wind alone).
  const phone = text
    ? ""
    : `<span class="mg-num">${escapeHtml((cell.full || "no data").split(",")[0].replace(/ pts$/, ""))}</span>`;
  return `<span class="mg-chip mg-${cell.tone}${cell.hover ? " tap-tip" : ""}"${tip}${cell.hover ? ` aria-label="${escapeHtml(cell.hover)}"` : ""}>${escapeHtml(text)}${phone}</span>`;
}

function nameHtml(row) {
  return `<span class="mg-who">${teamLogoHtml(row.team, "mg-logo", 18)}<span class="mg-name" data-card-id="${escapeHtml(String(row.id))}">${escapeHtml(row.name)}</span>${outTagHtml(row) || statusTagsHtml(row)}<span class="mg-opp">${escapeHtml(row.team)} v ${escapeHtml(row.opp ?? "")}</span>${Number.isFinite(row.own) ? `<span class="mg-own">${row.own.toFixed(1)}% own</span>` : ""}</span>`;
}

// The Optimizer's own filter buttons (look.css: .nl .chip, filled amber when chosen).
const chip = (attr, value, on, html, cls = "") =>
  `<button type="button" class="chip${cls}${on ? " on" : ""}" ${attr}="${escapeHtml(value)}" aria-pressed="${on}">${html}</button>`;

/** How many of the folded choices narrow the list, for a phone's closed Filters line. */
const filtersOn = () =>
  [view.role, view.salMin || view.salMax, view.gameId, view.teams.size, view.showAll].filter(Boolean).length;

function filtersHtml(games) {
  const posTabs = POSITIONS.map((p) => chip("data-mg-pos", p, view.pos === p, p)).join("");
  const teams = [...new Set(games.flatMap((g) => [g.away, g.home]))]
    .sort()
    .map((t) =>
      chip("data-mg-team", t, view.teams.has(t), `${teamLogoHtml(t, "mg-logo", 18)}${escapeHtml(t)}`, " tchip"),
    )
    .join("");
  const gameChips = games
    .map((g) =>
      chip(
        "data-mg-game",
        g.id,
        view.gameId === g.id,
        `${escapeHtml(g.away)} at ${escapeHtml(g.home)} <small>${escapeHtml(kickoffClockPart(g.kickoffEt))}</small>`,
      ),
    )
    .join("");
  const roles = [
    ["", "Any role"],
    ["good", "Big role"],
    ["mid", "Middle role"],
    ["bad", "Small role"],
  ]
    .map(([v, label]) => chip("data-mg-role", v, view.role === v, label))
    .join("");
  return `<div class="mg-row mg-pos">${posTabs}<input type="search" class="mg-search" id="mg-search" name="mg-search" placeholder="Player name" value="${escapeHtml(view.search)}" /><button type="button" class="mg-ff" data-mg-fold aria-expanded="${foldOpen}">Filters${filtersOn() ? ` <b>${filtersOn()} on</b>` : ""}<span>${foldOpen ? "▾" : "▸"}</span></button><div class="mg-fold">${roles}
    <label class="mg-sal">Salary <input type="number" step="100" min="0" id="mg-sal-min" name="mg-sal-min" data-mg-sal="salMin" placeholder="min" value="${escapeHtml(view.salMin)}" /><input type="number" step="100" min="0" id="mg-sal-max" name="mg-sal-max" data-mg-sal="salMax" placeholder="max" value="${escapeHtml(view.salMax)}" /></label>
    ${showAllToggleHtml(view.showAll, "data-mg-all")}<button type="button" class="chip" data-mg-clear>Clear</button></div></div>
    <details class="mg-more"${moreOpen ? " open" : ""}><summary>Games and teams</summary><div class="mg-row">${gameChips}</div><div class="mg-row">${teams}</div></details>`;
}

function filteredRows(atPos, grid) {
  const q = view.search.trim().toLowerCase();
  const min = view.salMin === "" ? null : Number(view.salMin),
    max = view.salMax === "" ? null : Number(view.salMax);
  return atPos.filter((r) => {
    if (!passesProjFloor(r, { showAllPlayers: view.showAll, search: q })) return false;
    if (view.teams.size && !view.teams.has(r.team)) return false;
    if (view.gameId && r.gameId !== view.gameId) return false;
    if (q && !r.name.toLowerCase().includes(q)) return false;
    if (min !== null && !(r.salary >= min)) return false;
    if (max !== null && !(r.salary <= max)) return false;
    if (view.role && grid.cellsFor(r).role.tone !== view.role) return false;
    return true;
  });
}

function compareHtml(data, board, rows) {
  const picked = view.compare.map((id) => rows.find((r) => String(r.id) === id)).filter(Boolean);
  if (!picked.length) return "";
  const close = `<button type="button" class="chip" data-mg-unpick>Close compare</button>`;
  if (picked.length < 2)
    return `<div class="mg-compare"><b>${escapeHtml(picked[0].name)}</b> <span>Pick one more</span> ${close}</div>`;
  const cells = picked.map((r) => gridOf(r.pos, data, board, rows).cellsFor(r));
  const labels = new Map();
  for (const r of picked) for (const c of columnsFor(r.pos)) if (!labels.has(c.key)) labels.set(c.key, c.label);
  if (picked[0].pos !== picked[1].pos && labels.has("vsPos")) labels.set("vsPos", "vs position");
  const body = [...labels]
    .map(([key, label]) => {
      const [a, b] = cells.map((c) => c[key]);
      const better = betterSide(a, b);
      const side = (c, mine) => `<td class="${better === mine ? "mg-better" : ""}">${c ? chipHtml(c, true) : ""}</td>`;
      return `<tr><th>${escapeHtml(label)}</th>${side(a, "a")}${side(b, "b")}</tr>`;
    })
    .join("");
  return `<div class="mg-compare">${close}<table class="mg-table mg-vs"><thead><tr><th></th>${picked.map((r) => `<th>${nameHtml(r)}</th>`).join("")}</tr></thead><tbody>${body}</tbody></table></div>`;
}

function tableHtml(grid, shown) {
  const cells = new Map(shown.map((r) => [r.id, grid.cellsFor(r)]));
  if (view.sort.col !== "player" && !grid.columns.some((c) => c.key === view.sort.col))
    view.sort = { col: "role", dir: "desc" };
  const sorted = sortRows(shown, view.sort.col, view.sort.dir, (r, col) => sortValue(col, cells.get(r.id)[col], r));
  const th = (key, label, cls = "") => {
    const active = view.sort.col === key;
    return `<th class="sortable${active ? " sorted" : ""}${cls}" data-mg-sort="${key}">${escapeHtml(label)}${sortArrowHtml(active, view.sort.dir, true)}</th>`;
  };
  const head =
    `<th class="mg-cmp">Compare</th>` +
    th("player", "Player", " mg-player-h") +
    grid.columns.map((c) => th(c.key, c.label)).join("");
  const body = sorted
    .map((r) => {
      const id = String(r.id);
      const on = view.compare.includes(id);
      const tds = grid.columns
        .map(
          (c) =>
            `<td${c.key === "own" ? ' class="mg-own-cell"' : ""} data-label="${escapeHtml(c.label)}">${chipHtml(cells.get(r.id)[c.key])}</td>`,
        )
        .join("");
      // "vs" under its Compare heading; on a phone's card there is no heading, so the button says it.
      const pick = `<button type="button" class="chip mg-pick${on ? " on" : ""}" data-mg-pick="${escapeHtml(id)}" aria-pressed="${on}" title="Compare"><span class="mg-pick-vs">vs</span><span class="mg-pick-word">Compare</span></button>`;
      return `<tr><td class="mg-cmp">${pick}</td><td class="mg-player">${nameHtml(r)}</td>${tds}</tr>`;
    })
    .join("");
  if (!sorted.length) return `<div class="mg-none">No players match.</div>`;
  return `<table class="mg-table"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
}

// A phone's one control for the order, in place of the column titles.
function sortSelectHtml(grid) {
  const options = [{ key: "player", label: "Player" }, ...grid.columns]
    .map((c) => `<option value="${c.key}"${view.sort.col === c.key ? " selected" : ""}>${escapeHtml(c.label)}</option>`)
    .join("");
  return `<label class="mg-sort">Sort <select id="mg-sort" name="mg-sort">${options}</select></label>`;
}

/** The counts of what could not be used, and the files left out: the foot of the tab (G62, G64). */
function footHtml(data, atPos) {
  const ids = new Set(atPos.map((r) => String(r.id)));
  const lost = (data.unmatched ?? []).filter((u) => ids.has(u.id));
  const bits = [];
  if (lost.length)
    bits.push(
      `<span class="tap-tip" title="${escapeHtml(lost.map((u) => `${u.name}: ${u.reason}`).join("\n"))}">No season stats: ${lost.length} ${view.pos}</span>`,
    );
  for (const n of data.notes ?? []) bits.push(`<span>${escapeHtml(n)}</span>`);
  return bits.length ? `<div class="mg-foot">${bits.join("")}</div>` : "";
}

function body() {
  const board = lastBoard;
  const data = gridData(board);
  if (!data) return `<div class="mg-none">Reading matchups...</div>`;
  if (!data.ok) return `<div class="mg-none">No matchups: ${escapeHtml(data.message)}</div>`;
  const rows = activeSlateRows(board).filter((r) => r.pos !== "DST");
  const atPos = rows.filter((r) => r.pos === view.pos);
  const grid = gridOf(view.pos, data, board, rows);
  const shown = filteredRows(atPos, grid);
  const table = tableHtml(grid, shown); // first: it settles a sort left over from another position
  return `${compareHtml(data, board, rows)}${sortSelectHtml(grid)}<div class="mg-scroll">${table}</div>${footHtml(data, floored(atPos))}`;
}

function draw() {
  const games = activeSlateGames(lastBoard) ?? [];
  // Choices for a team or game no longer on the slate are dropped, or they would hide every row.
  const onSlate = new Set(games.flatMap((g) => [g.away, g.home]));
  for (const t of view.teams) if (!onSlate.has(t)) view.teams.delete(t);
  if (view.gameId && !games.some((g) => g.id === view.gameId)) view.gameId = "";
  panel.innerHTML = `<div class="mg-wrap${foldOpen ? " ffopen" : ""}"><div class="mg-filters">${filtersHtml(games)}</div><div class="mg-body">${body()}</div></div>`;
}

// Typing redraws only what is under the filters, so the box keeps its caret.
function drawBody() {
  const el = panel.querySelector(".mg-body");
  if (el) el.innerHTML = body();
}

function onClick(e) {
  if (e.target?.closest?.(".mg-more summary")) {
    moreOpen = !e.target.closest("details").open; // the click has not turned it yet
    return;
  }
  const hit = (attr) => e.target?.closest?.(`[${attr}]`)?.getAttribute(attr) ?? null;
  let v;
  if ((v = hit("data-mg-pos")) !== null) view.pos = v;
  else if ((v = hit("data-mg-team")) !== null) view.teams.has(v) ? view.teams.delete(v) : view.teams.add(v);
  else if ((v = hit("data-mg-game")) !== null) view.gameId = view.gameId === v ? "" : v;
  else if ((v = hit("data-mg-role")) !== null) view.role = v;
  else if (hit("data-mg-fold") !== null) foldOpen = !foldOpen;
  else if (hit("data-mg-all") !== null) view.showAll = !view.showAll;
  else if (hit("data-mg-unpick") !== null) view.compare = [];
  else if (hit("data-mg-clear") !== null)
    Object.assign(view, { teams: new Set(), gameId: "", search: "", role: "", salMin: "", salMax: "" });
  else if ((v = hit("data-mg-pick")) !== null)
    view.compare = view.compare.includes(v) ? view.compare.filter((id) => id !== v) : [...view.compare, v].slice(-2);
  else if ((v = hit("data-mg-sort")) !== null)
    view.sort =
      view.sort.col === v
        ? { col: v, dir: view.sort.dir === "asc" ? "desc" : "asc" }
        : { col: v, dir: v === "player" ? "asc" : "desc" };
  else return;
  draw();
}

function onInput(e) {
  const el = e.target;
  if (el.classList?.contains("mg-search")) view.search = el.value;
  else if (el.dataset?.mgSal) view[el.dataset.mgSal] = el.value;
  else if (el.id === "mg-sort") view.sort = { col: el.value, dir: el.value === "player" ? "asc" : "desc" };
  else return;
  drawBody();
}

/** Draws the tab into `container` for the board on screen. */
export function renderMatchupGrid(container, board) {
  if (panel !== container) {
    panel = container;
    container.addEventListener("click", onClick);
    container.addEventListener("input", onInput);
  }
  lastBoard = board;
  draw();
}
