// The team list at the left of the "Team by week" screen: every team's weeks in small bars, its season and last-three
// ranks, and the change between them.
import { escapeHtml } from "./format.js?v=99fdf51928";
import { teamLogoHtml } from "./player-row.js?v=99fdf51928";
import {
  MEASURE,
  barPosition,
  betterFor,
  measureScale,
  standings,
  teamsOf,
  total,
  unitRows,
} from "./team-weeks-core.js?v=99fdf51928";
import { figure, rankTone, tone } from "./team-weeks-parts.js?v=99fdf51928";

// What the list ranks by.
const LIST_METRICS = {
  def: [
    { key: "allEpa", label: "All", title: "EPA a play allowed" },
    { key: "runEpa", label: "Run", title: "EPA a run allowed" },
    { key: "passEpa", label: "Pass", title: "EPA a dropback allowed" },
    { key: "pressure", label: "D-line", title: "Pressure rate" },
    { key: "lbYards", label: "LB", title: "Linebacker yards a target allowed" },
    { key: "dbYards", label: "Secondary", title: "Secondary yards a target allowed" },
  ],
  off: [
    { key: "allEpa", label: "All", title: "EPA a play" },
    { key: "runEpa", label: "Run", title: "EPA a run" },
    { key: "passEpa", label: "Pass", title: "EPA a dropback" },
    { key: "pressure", label: "O-line", title: "Pressure rate allowed" },
  ],
};

const SIDES = [
  { key: "def", label: "Defense" },
  { key: "off", label: "Offense" },
];

/** The listed teams in the chosen order. `slate` is the slate's teams. */
export function listData(data, view, slate) {
  const metric = view.metric[view.side];
  const table = standings(data, view.side, metric);
  const scale = measureScale(data, metric);
  const better = betterFor(MEASURE[metric], view.side);
  const rows = teamsOf(data)
    .filter((t) => view.showAll || !slate.size || slate.has(t))
    .map((team) => {
      const entry = table.get(team);
      const change =
        entry.season.rank == null || entry.last3.rank == null ? null : entry.season.rank - entry.last3.rank;
      const byWeek = new Map(unitRows(data, team, view.side).map((r) => [r.week, r]));
      const bars = Array.from({ length: data.throughWeek }, (_, i) => {
        const r = byWeek.get(i + 1);
        return r ? barPosition(total([r], MEASURE[metric]).value, scale, better) : null;
      });
      return { team, season: entry.season.rank, last3: entry.last3.rank, change, bars, entry };
    });
  const { col, dir } = view.sort;
  rows.sort((a, b) => {
    const x = a[col];
    const y = b[col];
    if (col === "team") return dir * a.team.localeCompare(b.team);
    if (x == null || y == null) return (x == null) - (y == null) || a.team.localeCompare(b.team);
    return dir * (x - y) || a.team.localeCompare(b.team);
  });
  return { rows, better, metric };
}

function sparkHtml(bars, better) {
  return `<span class="tw-spark" style="--tw-n:${bars.length}">${bars
    .map((pos) =>
      pos == null
        ? "<i></i>"
        : `<i><em class="${pos >= 0 ? "tw-up" : "tw-down"} ${tone(pos, better)}" style="height:${Math.max(6, Math.abs(pos) * 50)}%"></em></i>`,
    )
    .join("")}</span>`;
}

function topHtml(view) {
  const sides = SIDES.map(
    (s) =>
      `<button type="button" class="tw-chip${view.side === s.key ? " on" : ""}" data-f="side-${s.key}" data-side="${s.key}" aria-pressed="${view.side === s.key}">${s.label}</button>`,
  ).join("");
  return `<div class="tw-chips">${sides}</div><div class="tw-chips"><button type="button" class="tw-chip${view.showAll ? "" : " on"}" data-f="all0" data-all="0">Slate teams</button><button type="button" class="tw-chip${view.showAll ? " on" : ""}" data-f="all1" data-all="1">All 32</button></div>`;
}

export function listHtml(view, { rows, better, metric }) {
  const chips = LIST_METRICS[view.side]
    .map(
      (x) =>
        `<button type="button" class="tw-chip${metric === x.key ? " on" : ""}" data-f="metric-${x.key}" data-metric="${x.key}" title="${escapeHtml(x.title)}">${x.label}</button>`,
    )
    .join("");
  const head = [
    ["team", "Team"],
    [null, "By week"],
    ["season", "Season"],
    ["last3", "Last 3"],
    ["change", "Change"],
  ]
    .map(([col, label]) => {
      if (!col) return `<span>${label}</span>`;
      const arrow = view.sort.col === col ? (view.sort.dir > 0 ? "▲" : "▼") : "";
      // A number column's heading ends where its figures end, so its arrow goes before the word.
      const words = col === "team" ? `${label}${arrow}` : `${arrow}${label}`;
      return `<button type="button" data-f="sort-${col}" data-sort="${col}" class="${view.sort.col === col ? "on" : ""}">${words}</button>`;
    })
    .join("");
  const items = rows
    .map((r) => {
      const change =
        r.change == null ? "no data" : r.change === 0 ? "=" : `${r.change > 0 ? "▲" : "▼"}${Math.abs(r.change)}`;
      const changeTone = !better || !r.change ? "" : r.change > 0 ? " tw-good" : " tw-bad";
      const value = figure(r.entry.season.value, MEASURE[metric].kind);
      return `<button type="button" class="tw-item${r.team === view.team ? " on" : ""}" data-f="team-${r.team}" data-team="${r.team}" aria-pressed="${r.team === view.team}" title="${escapeHtml(`Season ${value}, last three ${figure(r.entry.last3.value, MEASURE[metric].kind)}`)}"><span class="tw-team">${teamLogoHtml(r.team, "tw-logo", 24)}<b>${r.team}</b></span>${sparkHtml(r.bars, better)}<span class="tw-n${rankTone(r.season, better)}">${r.season ?? "no data"}</span><span class="tw-n${rankTone(r.last3, better)}">${r.last3 ?? "no data"}</span><span class="tw-n${changeTone}">${change}</span></button>`;
    })
    .join("");
  return `<div class="tw-listtop">${topHtml(view)}<div class="tw-chips tw-metrics">${chips}</div></div><div class="tw-listhead">${head}</div><div class="tw-items">${items}</div>`;
}
