// The big chart at the top of the "Team by week" screen: run and pass EPA a play, or the one stat clicked below.
import { escapeHtml } from "./format.js?v=1170acd395";
import {
  MEASURE,
  barPosition,
  betterFor,
  cellFigure,
  epaScale,
  leagueAverage,
  measureScale,
  standings,
  versus,
  versusScale,
} from "./team-weeks-core.js?v=1170acd395";
import { badge, cellTitle, diffFigure, figure, panelHtml, statInfo, statName, tone } from "./team-weeks-parts.js?v=1170acd395";

const EPA_SERIES = [
  { key: "runEpa", cls: "tw-run" },
  { key: "passEpa", cls: "tw-pass" },
];

/** One bar of one week, its figure past the end of it (and past the opponent's mark when that reaches further). */
function lane(ctx, cell, series, scale) {
  const { data, side, vs } = ctx;
  const m = MEASURE[series.key];
  const better = betterFor(m, side);
  const fig = cellFigure(data, side, cell, series.key);
  const next = cell.kind === "next";
  const value = next ? fig.usual.value : vs ? versus(fig.game.value, fig.usual.value, better) : fig.game.value;
  const diff = vs && !next;
  const pos = next && vs ? null : barPosition(value, scale, diff ? "high" : better);
  if (pos == null) return `<span class="tw-lane"></span>`;
  const usualPos = vs ? null : barPosition(fig.usual.value, scale, better);
  const up = pos >= 0;
  // The next column has no bars to hold its two figures apart: run is written over the line, pass under it.
  const labelUp = next && series.cls ? series.cls === "tw-run" : up;
  const reach = usualPos != null && usualPos >= 0 === up ? Math.max(Math.abs(pos), Math.abs(usualPos)) : Math.abs(pos);
  const bar = next
    ? ""
    : `<i class="tw-cbar ${up ? "tw-up" : "tw-down"} ${series.cls ?? tone(pos, better)}" style="height:${Math.abs(pos) * 50}%"></i>`;
  const dot = usualPos == null ? "" : `<i class="tw-dot" style="bottom:${50 + usualPos * 50}%"></i>`;
  const edge = labelUp === up ? 50 + reach * 50 : 50;
  const label = `<span class="tw-cval" style="${labelUp ? "bottom" : "top"}:calc(${edge}% + 0.3125rem)">${diff ? diffFigure(value, m.kind) : figure(value, m.kind)}</span>`;
  return `<span class="tw-lane tap-tip" title="${cellTitle(series.key, side, cell, fig)}"><span class="tw-plot">${bar}${dot}${label}</span></span>`;
}

export function chartHtml(ctx, animate) {
  const { data, side, team, vs, stat, cells } = ctx;
  const series = stat ? [{ key: stat }] : EPA_SERIES;
  const scale = stat ? (vs ? versusScale(data, side, stat, 0.95) : measureScale(data, stat, 0.95)) : epaScale(data);
  // Run and pass share one scale in the difference view too.
  const shared =
    !stat && vs
      ? { middle: 0, span: Math.max(...EPA_SERIES.map((s) => versusScale(data, side, s.key, 0.95).span)) }
      : scale;
  const body = cells
    .map((cell) => {
      if (cell.kind === "bye") return `<div class="tw-c tw-chart tw-bye"></div>`;
      return `<div class="tw-c tw-chart${cell.kind === "next" ? " tw-next" : ""}" data-w="${cell.week}">${series.map((s) => lane(ctx, cell, s, shared)).join("")}</div>`;
    })
    .join("");

  const better = betterFor(MEASURE[series[0].key], side);
  const good = better ? `▲ good for ${side === "def" ? "defense" : "offense"}` : "▲ means more";
  const usual = vs
    ? ""
    : `<span class="tw-key tw-usual-key" title="What that opponent does in its other games">Opp. usual</span>`;
  let name;
  let panel;
  if (stat) {
    const m = MEASURE[stat];
    const info = statInfo(stat, side);
    const hint = info.hint ? `<span class="tw-info tap-tip tip-press" title="${escapeHtml(info.hint)}">i</span>` : "";
    const line = vs ? "Line: opp. usual" : `Line: league ${figure(leagueAverage(data, stat), m.kind)}`;
    name = `<b>${escapeHtml(statName(stat, side))}${hint}</b><span class="tw-mu">${line}</span>${usual}<span class="tw-mu">${good}</span><button type="button" class="tw-chip" data-f="epa" data-epa="1">Run and pass EPA</button>`;
    panel = panelHtml(standings(data, side, stat).get(team), stat, side, true);
  } else {
    name = `<b>EPA a play</b><span class="tw-key tw-run-key">Run</span><span class="tw-key tw-pass-key">Pass</span>${usual}<span class="tw-mu">${good}</span>`;
    const column = (span, cls) =>
      `<div class="tw-s ${cls}">${EPA_SERIES.map((s) => {
        const entry = standings(data, side, s.key).get(team)[span];
        return `<span class="tw-pair ${s.cls}"><b>${figure(entry.value, "epa")}</b>${badge(entry.rank, betterFor(MEASURE[s.key], side))}</span>`;
      }).join("")}</div>`;
    panel = `<div class="tw-gap"></div>${column("season", "")}${column("last3", "tw-s-last")}`;
  }
  return `<div class="tw-row tw-hero${stat ? " tw-single" : ""}${animate ? " tw-grow" : ""}"><div class="tw-cname">${name}</div>${body}${panel}</div>`;
}
