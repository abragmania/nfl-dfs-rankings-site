// The top of the chosen team's side of the "Team by week" screen: who it is, this week's matchup pairs, and the line
// under them that says a hovered week in plain figures, or the card of a pinned one.
import { escapeHtml } from "./format.js?v=6e12ecb4ab";
import { teamLogoHtml } from "./player-row.js?v=6e12ecb4ab";
import { TEAM_BY_ABBR } from "./teams-data.js?v=6e12ecb4ab";
import { MEASURE, betterFor, cellFigure, matchups, standings, unitRows, versus } from "./team-weeks-core.js?v=6e12ecb4ab";
import { UNITS, badge, diffFigure, figure, ordinal, place, qbLine, qbText, statInfo } from "./team-weeks-parts.js?v=6e12ecb4ab";

function thisWeekHtml(ctx) {
  const week = matchups(ctx.data, ctx.team, ctx.side);
  if (!week) return `<div class="tw-vsweek"><span class="tw-mu">No next game</span></div>`;
  const { next, pairs } = week;
  const rank = (entry, lit) =>
    entry.rank == null
      ? `<span class="tw-badge">no data</span>`
      : `<span class="tw-badge${lit}">${ordinal(entry.rank)}</span>`;
  const items = pairs
    .map((p) => {
      const mine = p.lit && p.edge > 0 ? " tw-good" : "";
      const theirs = p.lit && p.edge < 0 ? " tw-bad" : "";
      const lit = p.lit ? (p.edge > 0 ? " tw-edge-mine" : " tw-edge-theirs") : "";
      const said = p.edge == null ? "no data" : `rank gap ${Math.abs(p.edge)}`;
      return `<button type="button" class="tw-pairbox${lit}" data-f="pair-${p.key}" data-pair="${p.key}" title="${escapeHtml(`${ctx.team} ${p.unit} against ${next.opp} ${p.their}, ${said}. Season ranks, 1st is best`)}"><span class="tw-pairname"><span>${p.unit}</span><span>${p.their}</span></span><span class="tw-pairranks">${rank(p.mine, mine)}<i>v</i>${rank(p.theirs, theirs)}</span></button>`;
    })
    .join("");
  return `<div class="tw-vsweek"><div class="tw-vshead"><small>Week ${next.week}</small><span>${next.home ? "vs" : "@"} ${teamLogoHtml(next.opp, "tw-logo", 32) || escapeHtml(next.opp)}</span></div>${items}</div>`;
}

export function titleHtml(ctx, canGoBack) {
  const { data, side, team, vs } = ctx;
  const back = canGoBack ? `<button type="button" class="tw-chip" data-f="back" data-back="1">← Back</button>` : "";
  const mode = [
    ["0", "Raw"],
    ["1", "Vs opponent"],
  ]
    .map(
      ([v, label]) =>
        `<button type="button" class="tw-chip${vs === (v === "1") ? " on" : ""}" data-f="vs${v}" data-vs="${v}" aria-pressed="${vs === (v === "1")}">${label}</button>`,
    )
    .join("");
  const label = side === "def" ? "Defense" : "Offense";
  return `<div class="tw-title">${teamLogoHtml(team, "tw-logo tw-logo-big", 48)}<div class="tw-who"><h2>${escapeHtml(TEAM_BY_ABBR[team]?.name ?? team)}</h2><span>${label} · ${recordText(data, team, side)}</span></div><div class="tw-controls">${back}<div class="tw-chips">${mode}</div></div>${thisWeekHtml(ctx)}</div>`;
}

function recordText(data, team, side) {
  const record = unitRows(data, team, side).reduce(
    (acc, r) => {
      const [f, a] = side === "def" ? [r.pa, r.pf] : [r.pf, r.pa];
      acc[f > a ? 0 : f < a ? 1 : 2]++;
      return acc;
    },
    [0, 0, 0],
  );
  return `${record[0]}-${record[1]}${record[2] ? `-${record[2]}` : ""}`;
}

/** Nothing hovered: where the unit stands on the season. */
function seasonLine(ctx) {
  const { data, side, team } = ctx;
  const items = UNITS[side].map((u) => {
    const m = MEASURE[u.head];
    const entry = standings(data, side, u.head).get(team).season;
    return `<span class="tw-fact"><span class="tw-mu">${u.short}</span> <b>${figure(entry.value, m.kind)}</b> ${badge(entry.rank, betterFor(m, side))}</span>`;
  });
  return `<div class="tw-readline"><span class="tw-fact"><b>Season</b></span>${items.join("")}</div>`;
}

const gameHead = (cell) => {
  if (cell.kind === "next") return `Wk ${cell.week} ${place(cell)} · next`;
  const { pointsFor: f, pointsAgainst: a } = cell;
  const cls = f > a ? "tw-good" : f < a ? "tw-bad" : "";
  return `Wk ${cell.week} ${place(cell)} · <span class="tw-result ${cls}">${f > a ? "W" : f < a ? "L" : "T"} ${f}-${a}</span>`;
};

// The plain figures of one game, unit by unit, on one row.
const LINE = {
  def: ["runEpa", "runYards", "passEpa", "passYards", "pressure", "sack", "lbYards", "dbYards", "dk"],
  off: ["runEpa", "runYards", "passEpa", "passYards", "pressure", "sack", "bad", "drops", "dk"],
};
const SHORT = {
  pressure: "pressure",
  runEpa: "run EPA",
  runYards: "a carry",
  passEpa: "pass EPA",
  passYards: "a dropback",
  lbYards: "LB a target",
  dbYards: "DB a target",
  bad: "bad throws",
  drops: "drops",
  dk: "points",
};
// The pinned card's name over each unit's headline figure.
const CARD = {
  runEpa: "EPA",
  passEpa: "EPA",
  pressure: "pressure",
  lbYards: "a target",
  dbYards: "a target",
  bad: "bad throws",
};

/** A hovered week in one line. */
function gameLine(ctx, cell) {
  const { data, side } = ctx;
  const facts = LINE[side].map((key) => {
    const fig = cellFigure(data, side, cell, key);
    const m = MEASURE[key];
    const { game } = fig;
    const value = game ? game.value : fig.usual.value;
    if (value == null) return `<span class="tw-fact"><span class="tw-mu">${SHORT[key] ?? key} no data</span></span>`;
    if (game && key === "sack")
      return `<span class="tw-fact"><b>${game.top}</b> <span class="tw-mu">${statInfo(key, side).count}</span></span>`;
    return `<span class="tw-fact"><b>${figure(value, m.kind)}</b> <span class="tw-mu">${SHORT[key]}</span></span>`;
  });
  const usual = cell.kind === "next" ? `<span class="tw-fact tw-mu">${escapeHtml(cell.opp)} usually</span>` : "";
  return `<div class="tw-readline"><span class="tw-fact"><b>${gameHead(cell)}</b></span>${usual}${facts.join("")}</div>`;
}

/** A pinned week: the score, then each unit against what that opponent usually does. */
function gameCard(ctx, cell) {
  const { data, side } = ctx;
  const boxes = UNITS[side].map((u) => {
    const m = MEASURE[u.head];
    const better = betterFor(m, side);
    const fig = cellFigure(data, side, cell, u.head);
    const value = fig.game?.value ?? null;
    const diff = versus(value, fig.usual.value, better);
    let body;
    if (cell.kind === "next")
      body = `<b>${figure(fig.usual.value, m.kind)}</b> <span class="tw-mu">${escapeHtml(cell.opp)} usually</span>`;
    else
      body = `<b>${figure(value, m.kind)}</b>${diff == null ? "" : `<span class="tw-badge${!better ? "" : diff > 0 ? " tw-good" : diff < 0 ? " tw-bad" : ""}">${diffFigure(diff, m.kind)}</span>`}`;
    // "Usual" under the figures, so the six boxes keep to one row.
    const usual = cell.kind === "next" ? "" : `<small>usual ${figure(fig.usual.value, m.kind)}</small>`;
    return `<div class="tw-box" title="${escapeHtml(u.over)}"><small>${u.short}${CARD[u.head] ? ` ${CARD[u.head]}` : ""}</small><span>${body}</span>${usual}</div>`;
  });
  const qbs = cell.kind === "next" ? qbText(cell) && [qbText(cell)] : (cell.row.qbs ?? []).map(qbLine);
  const qbLines = (qbs || []).map((line) => `<small>${escapeHtml(line)}</small>`).join("");
  return `<div class="tw-gamecard"><div class="tw-box tw-box-game" title="Pinned, Esc lets go"><span><b>${gameHead(cell)}</b></span>${qbLines || "<small>Pinned, Esc lets go</small>"}</div>${boxes.join("")}</div>`;
}

export function readoutHtml(ctx, hovered, pinned) {
  const at = (week) => ctx.cells.find((c) => c.week === week && c.kind !== "bye");
  const pin = pinned == null ? null : at(pinned);
  if (pin) return gameCard(ctx, pin);
  const over = hovered == null ? null : at(hovered);
  return over ? gameLine(ctx, over) : seasonLine(ctx);
}
