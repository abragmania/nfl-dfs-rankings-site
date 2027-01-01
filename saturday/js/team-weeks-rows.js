// The week columns of the "Team by week" screen under the chart: the head cards, the unit headers and the stat rows.
// Every row is drawn on the same grid, one cell a week, so a week is one block from its head to the last row.
import { escapeHtml } from "./format.js?v=d7fb32a546";
import { teamLogoHtml } from "./player-row.js?v=d7fb32a546";
import {
  MEASURE,
  barPosition,
  betterFor,
  cellFigure,
  measureScale,
  standings,
  versus,
  versusScale,
} from "./team-weeks-core.js?v=d7fb32a546";
import {
  UNITS,
  cellTitle,
  diffFigure,
  figure,
  panelHtml,
  place,
  sideName,
  statInfo,
  qbText,
  statName,
  tone,
} from "./team-weeks-parts.js?v=d7fb32a546";

// The quarterbacks under the score: a pair breaks after its slash. A man the data names in full (two in the league share
// his initial and last name) shows the initial, so each keeps to one line; the hover has the full name.
function qbHtml(qbs = []) {
  const label = (q) =>
    q.last === q.name && q.name.includes(" ") ? `${q.name[0]}.\u00a0${q.name.slice(q.name.indexOf(" ") + 1)}` : q.last;
  const long = qbs.some((q) => label(q).length > 9) ? " tw-long" : "";
  // Each name in its own span, so a desktop keeps each on one line and sets a long one smaller.
  const one = (q) => `<span class="tw-q${label(q).length > 8 ? " tw-q-long" : ""}">${escapeHtml(label(q))}`;
  return `<span class="tw-qb${long}">${qbs.map(one).join("/</span><wbr>")}${qbs.length ? "</span>" : ""}</span>`;
}

function headHtml(cell, side) {
  if (cell.kind === "bye")
    return `<div class="tw-c tw-head tw-bye"><span class="tw-wk">Wk ${cell.week}</span><span class="tw-byeword">Bye</span></div>`;
  const other = sideName(side === "def" ? "off" : "def");
  const qbs = (cell.kind === "next" ? cell.qbs : cell.row.qbs) ?? [];
  const said = qbText(cell);
  const logo = teamLogoHtml(cell.opp, "tw-logo tw-opp", 32) || escapeHtml(cell.opp);
  const week = `<button type="button" class="tw-wk" data-f="wk${cell.week}" data-pin="${cell.week}" title="Pin week ${cell.week}">Wk ${cell.week}</button>`;
  const jump = `<span class="tw-at">${cell.home ? "vs" : "@"}<button type="button" class="tw-jump" data-f="jump${cell.week}" data-jump="${escapeHtml(cell.opp)}" title="${escapeHtml(`Go to ${cell.opp} ${other}`)}">${logo}</button></span>`;
  if (cell.kind === "next")
    return `<div class="tw-c tw-head tw-next" data-w="${cell.week}"${said ? ` title="${escapeHtml(said)}"` : ""}>${week}${jump}<span class="tw-score">Next</span>${qbHtml(qbs)}</div>`;
  const { pointsFor: f, pointsAgainst: a } = cell;
  const result = f > a ? "W" : f < a ? "L" : "T";
  return `<div class="tw-c tw-head tw-${result}" data-w="${cell.week}" title="${escapeHtml(`Wk ${cell.week} ${place(cell)}, ${result} ${f}-${a}${said ? `. ${said}` : ""}`)}">${week}${jump}<span class="tw-score"><span class="tw-res">${result} </span>${f}-${a}</span>${qbHtml(qbs)}</div>`;
}

export function headsHtml(ctx) {
  const label = (text, cls) =>
    `<div class="tw-s tw-sumhead${cls}">${text}<span>${ctx.vs ? "raw rank" : "rank"}</span></div>`;
  return `<div class="tw-row tw-heads"><div class="tw-corner"></div>${ctx.cells.map((c) => headHtml(c, ctx.side)).join("")}<div class="tw-gap"></div>${label("Season", "")}${label("Last 3", " tw-s-last")}</div>`;
}

/** One week of one stat: the tint behind the figure says how far from the line and whether that is good. */
function statCell(ctx, key, cell, scale) {
  if (cell.kind === "bye") return `<div class="tw-c tw-bye"></div>`;
  const { data, side, vs } = ctx;
  const m = MEASURE[key];
  const better = betterFor(m, side);
  const fig = cellFigure(data, side, cell, key);
  const title = cellTitle(key, side, cell, fig);
  const open = (cls) => `<div class="tw-c${cls} tap-tip" data-w="${cell.week}" title="${title}">`;
  if (cell.kind === "next") {
    const usual = fig.usual.value;
    return `${open(" tw-next")}<span class="tw-v">${usual == null ? "" : figure(usual, m.kind)}</span></div>`;
  }
  const value = fig.game.value;
  // A game with the figures but nothing to divide by (no targets at a group) is not a missing one.
  if (value == null)
    return m.bottom(cell.row) === 0
      ? `${open("")}<span class="tw-v tw-mu">none</span></div>`
      : `${open(" tw-hatch")}<span class="tw-v">no data</span></div>`;
  const shown = vs ? versus(value, fig.usual.value, better) : value;
  if (shown == null) return `${open("")}</div>`;
  // A difference is already signed up-is-good, so it is never flipped again.
  const pos = barPosition(shown, scale, vs ? "high" : better);
  const size = Math.abs(pos);
  const bar =
    size < 0.08
      ? ""
      : `<i class="tw-bar ${pos >= 0 ? "tw-up" : "tw-down"} ${tone(pos, better)}${size > 0.7 ? " tw-cap" : ""}" style="height:${size * 46}%;--a:${Math.round(14 + size * 36)}"></i>`;
  return `${open("")}${bar}<span class="tw-v">${vs ? diffFigure(shown, m.kind) : figure(value, m.kind)}</span></div>`;
}

function statRow(ctx, key) {
  const { data, side, team } = ctx;
  const info = statInfo(key, side);
  const scale = ctx.vs ? versusScale(data, side, key) : measureScale(data, key);
  const on = ctx.stat === key ? " on" : "";
  return `<div class="tw-row tw-stat${on}" data-stat="${key}"><button type="button" class="tw-name" data-f="stat-${key}" aria-pressed="${on !== ""}" title="${escapeHtml(info.hint ?? `Chart ${statName(key, side)}`)}">${escapeHtml(info.label)}</button>${ctx.cells.map((c) => statCell(ctx, key, c, scale)).join("")}${panelHtml(standings(data, side, key).get(team), key, side)}</div>`;
}

function unitHtml(ctx, unit) {
  const { data, side, team } = ctx;
  const folded = ctx.folded.has(`${side}:${unit.id}`);
  const key = unit.head; // the header is the headline stat's own row, figures and all, so the stat is not drawn again under it
  const scale = ctx.vs ? versusScale(data, side, key) : measureScale(data, key);
  const hint = unit.hint
    ? `<span class="tw-info tap-tip tip-press" title="${escapeHtml(unit.hint)}" aria-label="${escapeHtml(unit.hint)}">i</span>`
    : "";
  const head = `<div class="tw-row tw-unit${ctx.stat === key ? " on" : ""}" data-stat="${key}" title="${escapeHtml(`Headline: ${statName(key, side)}`)}"><div class="tw-uname"><button type="button" data-f="fold-${unit.id}" data-fold="${unit.id}" aria-expanded="${!folded}" title="${folded ? "Open" : "Fold"}"><i>${folded ? "▸" : "▾"}</i><span><small>${escapeHtml(unit.over)}</small><b>${escapeHtml(unit.name)}</b></span></button>${hint}</div>${ctx.cells.map((c) => statCell(ctx, key, c, scale)).join("")}${panelHtml(standings(data, side, key).get(team), key, side, true)}</div>`;
  return `<div class="tw-card">${head}${
    folded
      ? ""
      : unit.rows
          .filter((r) => r !== key)
          .map((r) => statRow(ctx, r))
          .join("")
  }</div>`;
}

export const unitsHtml = (ctx) => UNITS[ctx.side].map((u) => unitHtml(ctx, u)).join("");
