// The "Team by week" tab: every team in a list at the left, the chosen team's defense (or offense) week by week at
// the right, the chart and all rows on one set of week columns. Read only. The figures are team-weeks-core.js's; the
// pieces are team-weeks-list.js, -matchup.js, -chart.js and -rows.js. This file keeps what is chosen and what acts on it.
import { getTeamWeeks } from "./api.js?v=8b54b9438f";
import { outForBuild } from "./out.js?v=8b54b9438f";
import { activeSlateGames } from "./state.js?v=8b54b9438f";
import { boardQuarterback, weekCells } from "./team-weeks-core.js?v=8b54b9438f";
import { UNITS } from "./team-weeks-parts.js?v=8b54b9438f";
import { listData, listHtml } from "./team-weeks-list.js?v=8b54b9438f";
import { readoutHtml, titleHtml } from "./team-weeks-matchup.js?v=8b54b9438f";
import { chartHtml } from "./team-weeks-chart.js?v=8b54b9438f";
import { headsHtml, unitsHtml } from "./team-weeks-rows.js?v=8b54b9438f";

// Kept for the visit.
const view = {
  side: "def",
  team: null,
  showAll: false,
  metric: { def: "allEpa", off: "allEpa" },
  sort: { col: "season", dir: 1 },
  stat: { def: null, off: null }, // the big chart's stat; null is run and pass EPA
  folded: new Set(), // "side:unit"
  vs: false,
  pinned: null, // a week
  back: [], // where an opponent's logo was clicked from
};
let panel = null;
let lastBoard = null;
let keysWired = false;
let listOrder = [];
let hovered = null;
let ctx = null;
let charted = ""; // what the chart last showed, so it only grows in when that changes
const fetched = new Map(); // board time -> answer, or null while it is being read

function weeksData(board) {
  const key = `${board.slate?.season}/${board.slate?.week}/${board.generatedAt ?? ""}`;
  if (!fetched.has(key)) {
    fetched.set(key, null);
    getTeamWeeks()
      .then((r) => (r?.ok ? r : { ok: false, code: r?.error?.code }))
      .catch(() => ({ ok: false }))
      .then((r) => {
        fetched.set(key, r);
        if (panel && !panel.hidden) draw();
      });
  }
  return fetched.get(key);
}

/** Lights the hovered and pinned weeks and writes the line under the title; nothing is redrawn. */
function light() {
  for (const el of panel.querySelectorAll("[data-w]")) {
    const week = Number(el.dataset.w);
    el.classList.toggle("tw-lit", week === hovered);
    el.classList.toggle("tw-pinned", week === view.pinned);
  }
  const readout = panel.querySelector(".tw-readout");
  if (readout && ctx) readout.innerHTML = readoutHtml(ctx, hovered, view.pinned);
}

function draw() {
  const data = weeksData(lastBoard);
  if (!data?.ok) {
    const words = !data
      ? "Loading…"
      : data.code === "TEAM_WEEKS_NOT_BUILT" || data.code === "NOT_PUBLISHED"
        ? "Not built yet"
        : "Could not load";
    panel.innerHTML = `<p class="tw-none">${words}</p>`;
    return;
  }
  const slate = new Set((activeSlateGames(lastBoard) ?? []).flatMap((g) => [g.away, g.home]));
  const list = listData(data, view, slate);
  listOrder = list.rows.map((r) => r.team);
  if (!view.team) view.team = listOrder[0];

  const focus = panel.contains(document.activeElement) ? document.activeElement.dataset.f : null;
  const scrolled = panel.querySelector(".tw-items")?.scrollTop ?? 0;
  const across = panel.querySelector(".tw-scroll")?.scrollLeft ?? null;
  const down = window.scrollY;

  let detail = "";
  if (view.team) {
    ctx = {
      data,
      team: view.team,
      side: view.side,
      vs: view.vs,
      stat: view.stat[view.side],
      folded: view.folded,
      cells: weekCells(data, view.team, view.side),
    };
    for (const cell of ctx.cells.filter((c) => c.kind === "next")) {
      const offense = view.side === "def" ? cell.opp : view.team;
      const qb = boardQuarterback(lastBoard, offense, data.season, cell.week, outForBuild);
      if (qb) cell.qbs = [qb];
    }
    const chart = `${view.team}:${view.side}:${ctx.stat}:${view.vs}`;
    const animate = chart !== charted;
    charted = chart;
    detail = `${titleHtml(ctx, view.back.length > 0)}<div class="tw-readout" aria-live="polite"></div><div class="tw-scroll"><div class="tw-grid" style="--tw-weeks:${ctx.cells.length}">${headsHtml(ctx)}${chartHtml(ctx, animate)}${unitsHtml(ctx)}</div></div>`;
  }
  panel.innerHTML = `<div class="tw-body"><aside class="tw-list">${listHtml(view, list)}</aside><section class="tw-detail">${detail}</section></div>`;
  light();
  panel.querySelector(".tw-items").scrollTop = scrolled;
  const box = panel.querySelector(".tw-scroll");
  if (box) box.scrollLeft = across ?? latestWeeks(box);
  if (window.scrollY !== down) window.scrollTo(window.scrollX, down);
  if (focus) panel.querySelector(`[data-f="${focus}"]`)?.focus({ preventScroll: true });
}

/** Where the week columns start when they do not all fit: a tablet at the far end, a phone at the newest weeks, just short of the season's figures. */
function latestWeeks(box) {
  const end = box.scrollWidth - box.clientWidth;
  if (end <= 0 || box.clientWidth > 600) return end;
  const last = [...box.querySelectorAll(".tw-head[data-w]")].at(-1);
  return last ? end - (box.scrollWidth - (last.getBoundingClientRect().right - box.getBoundingClientRect().left)) : end;
}

function chooseTeam(team) {
  view.team = team;
  view.pinned = null;
}

function jumpTo(opp) {
  view.back.push({ team: view.team, side: view.side });
  view.side = view.side === "def" ? "off" : "def";
  chooseTeam(opp);
}

/** A click in a week's column pins it (in a stat row it charts that stat too); again lets go. */
function clickWeek(week, stat) {
  const same = view.pinned === week && (!stat || view.stat[view.side] === stat);
  view.pinned = same ? null : week;
  if (stat) view.stat[view.side] = stat;
  if (!stat) light();
  else draw();
}

function onClick(e) {
  const hit = e.target.closest(
    "[data-jump], [data-back], [data-side], [data-all], [data-metric], [data-sort], [data-team], [data-vs], [data-fold], [data-pair], [data-epa], [data-pin]",
  );
  if (!hit) {
    const week = e.target.closest("[data-w]")?.dataset.w;
    const stat = e.target.closest("[data-stat]")?.dataset.stat;
    if (week) clickWeek(Number(week), stat);
    else if (stat) {
      view.stat[view.side] = stat;
      draw();
    } else return;
    return;
  }
  const { jump, back, side, all, metric, sort, team, vs, fold, pair, epa, pin } = hit.dataset;
  if (pin) return clickWeek(Number(pin));
  if (jump) jumpTo(jump);
  else if (back) {
    const from = view.back.pop();
    view.side = from.side;
    chooseTeam(from.team);
  } else if (side) {
    view.side = side;
    view.pinned = null;
  } else if (all !== undefined) view.showAll = all === "1";
  else if (metric) view.metric[view.side] = metric;
  else if (sort) view.sort = { col: sort, dir: view.sort.col === sort ? -view.sort.dir : sort === "change" ? -1 : 1 };
  else if (team) chooseTeam(team);
  else if (vs) view.vs = vs === "1";
  else if (fold) {
    const id = `${view.side}:${fold}`;
    if (!view.folded.delete(id)) view.folded.add(id);
  } else if (pair) {
    view.stat[view.side] = pair;
    const unit = UNITS[view.side].find((u) => u.rows.includes(pair));
    view.folded.delete(`${view.side}:${unit.id}`);
  } else if (epa) view.stat[view.side] = null;
  draw();
}

function onOver(e) {
  const at = e.target.closest?.("[data-w]");
  const week = at ? Number(at.dataset.w) : null;
  // The gaps between columns and rows keep the last week lit, so the line does not flicker as the mouse crosses them.
  if (week === null && e.target.closest?.(".tw-grid") && !e.target.closest(".tw-name, .tw-uname, .tw-cname, .tw-s"))
    return;
  if (week === hovered) return;
  hovered = week;
  light();
}

function onLeave() {
  if (hovered === null) return;
  hovered = null;
  light();
}

function walkTeams(step) {
  if (!listOrder.length) return;
  const at = listOrder.indexOf(view.team);
  chooseTeam(listOrder[at < 0 ? 0 : Math.max(0, Math.min(listOrder.length - 1, at + step))]);
  draw();
  const items = panel.querySelector(".tw-items");
  const item = items.querySelector(".tw-item.on");
  if (!item) return;
  item.focus({ preventScroll: true });
  // A list drawn full length (a desktop) moves the page, not itself.
  if (items.scrollHeight <= items.clientHeight) return item.scrollIntoView({ block: "nearest" });
  const box = items.getBoundingClientRect();
  const own = item.getBoundingClientRect();
  if (own.top < box.top) items.scrollTop -= box.top - own.top;
  else if (own.bottom > box.bottom) items.scrollTop += own.bottom - box.bottom;
}

function walkWeeks(step) {
  const weeks = ctx.cells.filter((c) => c.kind !== "bye").map((c) => c.week);
  const to = weeks[weeks.indexOf(view.pinned) + step];
  if (to === undefined) return;
  view.pinned = to;
  light();
  panel.querySelector(`.tw-head[data-w="${to}"]`)?.scrollIntoView({ block: "nearest", inline: "nearest" });
}

/** Up and down walk the list; left and right walk the weeks while one is pinned; Esc lets it go. */
function onKey(e) {
  if (!panel || panel.hidden || !ctx || e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.target !== document.body && !panel.contains(e.target)) return;
  if (e.key === "ArrowUp" || e.key === "ArrowDown") {
    e.preventDefault();
    walkTeams(e.key === "ArrowDown" ? 1 : -1);
  } else if ((e.key === "ArrowLeft" || e.key === "ArrowRight") && view.pinned !== null) {
    e.preventDefault();
    walkWeeks(e.key === "ArrowRight" ? 1 : -1);
  } else if (e.key === "Escape" && view.pinned !== null) {
    view.pinned = null;
    light();
  }
}

export function renderTeamWeeks(container, board) {
  if (panel !== container) {
    panel = container;
    panel.addEventListener("click", onClick);
    panel.addEventListener("mouseover", onOver);
    panel.addEventListener("mouseleave", onLeave);
  }
  if (!keysWired) {
    keysWired = true;
    document.addEventListener("keydown", onKey);
  }
  lastBoard = board;
  draw();
}
