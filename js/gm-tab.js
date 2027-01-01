// The GM tab: one game of the slate, the two offenses one above the other, each in six columns (gm-columns.js). Read
// only: a club's depth order is NFLDepthCharts' (GET /api/depth/<team>; the site reads the same file itself), and every
// salary, projection and Out is the board's. Any explanation is a hover that opens on a tap (tap-tip.js), never a line.
import { getDepth } from "./api.js?v=09ff983b88";
import { escapeHtml, dec1, logoFor, kickoffClockPart } from "./format.js?v=09ff983b88";
import { TEAM_BY_ABBR } from "./teams-data.js?v=09ff983b88";
import { activeSlateGames, activeSlateRows } from "./state.js?v=09ff983b88";
import { teamLogoHtml, playerIdentityHtml } from "./player-row.js?v=09ff983b88";
import { outTagHtml, statusTagsHtml } from "./table.js?v=09ff983b88";
import { gmColumns } from "./gm-columns.js?v=09ff983b88";

let panel = null;
let lastBoard = null;
let pickedGame = null;
const depth = new Map(); // season/team/board time -> {ok, team} or {ok:false, message}; null while it is being read

const money = (v) => (v == null ? "No salary" : `$${Number(v).toLocaleString("en-US")}`);
const hover = (text) => (text ? ` title="${escapeHtml(text)}"` : "");

function depthFor(board, abbr) {
  const key = `${board.slate?.season}/${abbr}/${board.generatedAt ?? ""}`;
  if (!depth.has(key)) {
    depth.set(key, null);
    getDepth(abbr)
      .then((r) => (r?.ok ? r : { ok: false, message: r?.error?.message ?? "no answer" }))
      .catch((e) => ({ ok: false, message: e.message }))
      .then((r) => {
        depth.set(key, r);
        if (panel && !panel.hidden) draw();
      });
  }
  return depth.get(key);
}

/** A starter's lines under his name: salary and projection, then last game's snap share; a man who is out reads Out and nothing else. */
function figuresHtml(man) {
  const bits = [`<b>${money(man.salary)}</b>`];
  const why = [];
  let snaps = "";
  if (man.out) bits.push("Out");
  else {
    // A man the salary file does not list has no projection either; "No salary" says it once.
    if (man.proj != null) bits.push(`Proj ${dec1(man.proj)}`);
    else if (man.row) bits.push("No projection");
    const s = man.snaps;
    if (s) {
      snaps = `<span class="gm-snaps">${Math.round(s.pct)}% snaps last game</span>`;
      why.push(
        `Snaps: week ${s.week}${s.opponent ? ` against ${s.opponent}` : ""}, share of the offense's (NFLDepthCharts).`,
      );
    }
  }
  return `<span class="gm-figs tap-tip"${hover(why.join(" "))}>${bits.join(" · ")}${snaps}</span>`;
}

// Unseen copies of the slate's longest names, in the card's and the backup row's type, so every column is as wide as they
// need (as the player list's name column is). Several, since letters differ in width.
function sizerHtml(names) {
  const longest = [...new Set(names)].sort((a, b) => b.length - a.length).slice(0, 8);
  const lines = longest
    .map(
      (n) =>
        `<div class="gm-size-card">${escapeHtml(n)}</div><div class="gm-size-row"><span>${escapeHtml(n)}</span><span>$10,000</span></div>`,
    )
    .join("");
  return `<div class="gm-size" aria-hidden="true">${lines}</div>`;
}

const outHover = (man) => (man.out ? hover(man.outWhy ?? "Out") : "");
const chipHtml = (man) =>
  man.fillInFor ? `<span class="gm-chip tap-tip"${hover(`${man.fillInFor} is out.`)}>Fill-in starter</span>` : "";
// data-card-id opens his player card on a click (player-card.js); a man the salary file does not list has none.
const cardAttr = (man) => (man.row ? ` data-card-id="${escapeHtml(String(man.row.id))}"` : "");
// His logo, name and injury tag, as the player list draws them; an out man is already struck through, so he takes no tag.
const nameHtml = (man, team) =>
  `<span class="gm-who">${teamLogoHtml(team, "gm-logo", 18)}<span class="gm-name${man.out ? " tap-tip" : ""}"${cardAttr(man)}${outHover(man)}>${escapeHtml(man.name)}</span>${!man.out && man.row ? outTagHtml(man.row) || statusTagsHtml(man.row) : ""}</span>`;

function columnHtml(col, sizer, team) {
  const s = col.starter;
  const card = s
    ? `<div class="gm-card${s.out ? " gm-out" : ""}">${nameHtml(s, team)}${figuresHtml(s)}${chipHtml(s)}</div>`
    : `<div class="gm-card"><span class="gm-figs">Nobody listed</span></div>`;
  const rows = col.backups
    .map(
      (m) =>
        `<li class="${m.out ? "gm-out" : ""}">${nameHtml(m, team)}<span class="gm-sal">${money(m.salary)}</span></li>`,
    )
    .join("");
  return `<section class="gm-col"><h4>${col.key}</h4>${card}<ul>${rows}</ul>${sizer}</section>`;
}

function headlineHtml(game, abbr) {
  const home = game.home === abbr;
  const opp = home ? game.away : game.home;
  const logo = logoFor(TEAM_BY_ABBR[abbr]);
  const facts = [];
  if (game.total != null && game.lineParsed !== false) facts.push(`O/U ${game.total.toFixed(1)}`);
  if (game.favorite && game.spread != null) facts.push(`${game.favorite} -${Math.abs(game.spread)}`);
  else if (game.spread === 0) facts.push("Pick'em");
  const implied = game.impliedTotal?.[home ? "home" : "away"];
  if (implied != null) facts.push(`implied ${implied.toFixed(1)}`);
  return `<h3 class="gm-head">${logo ? `<img src="${logo}" alt="" />` : ""}<b>${escapeHtml(abbr)}</b><span>${home ? "vs" : "at"} ${escapeHtml(opp)}</span>${facts.map((f) => `<span>${escapeHtml(f)}</span>`).join("")}</h3>`;
}

function footHtml(unplaced, file) {
  const bits = [];
  // Salary-file men the depth chart puts in no column: named, never dropped.
  if (unplaced.length)
    bits.push(
      `<b>Others</b>${unplaced.map((r) => `<span class="gm-who">${playerIdentityHtml(r, { tag: "main" })}</span>`).join("")}`,
    );
  // Its own line, so it never reads as one more man; the day is the stamp's own (UTC), worded as other screens word a date.
  if (file.stale)
    bits.push(
      `<span class="gm-saved">Saved depth chart from ${escapeHtml(new Date(file.fetchedAt.slice(0, 10)).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric" }))}</span>`,
    );
  return bits.length ? `<div class="gm-foot">${bits.join("")}</div>` : "";
}

function teamHtml(board, game, abbr, rows) {
  const answer = depthFor(board, abbr);
  let body;
  if (!answer) body = `<div class="gm-wait">Reading the depth chart...</div>`;
  else if (!answer.ok) body = `<div class="gm-wait">No depth chart: ${escapeHtml(answer.message)}</div>`;
  else {
    const { columns, unplaced } = gmColumns(
      answer.team.data,
      rows.filter((r) => r.team === abbr),
    );
    // The whole slate's names, so the columns keep one width from game to game; plus this club's depth-only names.
    const sizer = sizerHtml([
      ...rows.filter((r) => r.pos !== "DST").map((r) => r.name),
      ...columns.flatMap((c) => [c.starter, ...c.backups].filter(Boolean).map((m) => m.name)),
    ]);
    body = `<div class="gm-cols">${columns.map((c) => columnHtml(c, sizer, abbr)).join("")}</div>${footHtml(unplaced, answer.team)}`;
  }
  return `<section class="gm-team">${headlineHtml(game, abbr)}${body}</section>`;
}

function draw() {
  const board = lastBoard;
  const games = activeSlateGames(board) ?? [];
  const game = games.find((g) => g.id === pickedGame) ?? games[0];
  if (!game) {
    panel.innerHTML = `<div class="gm-wait">No games on this slate.</div>`;
    return;
  }
  const picker = games
    .map(
      (g) =>
        `<button type="button" class="gm-game${g === game ? " on" : ""}" data-gm-game="${escapeHtml(g.id)}" aria-pressed="${g === game}"><b>${escapeHtml(g.away)} at ${escapeHtml(g.home)}</b><span>${escapeHtml(kickoffClockPart(g.kickoffEt))}</span></button>`,
    )
    .join("");
  const rows = activeSlateRows(board);
  panel.innerHTML = `<div class="gm-wrap"><div class="gm-games">${picker}</div>${[game.away, game.home].map((t) => teamHtml(board, game, t, rows)).join("")}</div>`;
  fitColumns();
}

// Six columns when six fit their longest name, else three, else two; the chosen columns then share the full width.
function fitColumns() {
  for (const cols of panel?.querySelectorAll(".gm-cols") ?? []) {
    const measure = () => {
      cols.style.gridTemplateColumns = "repeat(6, max-content)";
      return cols.firstElementChild?.getBoundingClientRect().width ?? 0;
    };
    const gapNow = () => parseFloat(getComputedStyle(cols).columnGap) || 0;
    const avail = cols.parentElement.clientWidth;
    const six = (width) => avail >= 6 * width + 5 * gapNow();
    cols.classList.remove("gm-tight");
    let w = measure();
    // A step smaller type when that alone lets six columns fit (an iPad held sideways).
    if (!six(w)) {
      cols.classList.add("gm-tight");
      const tight = measure();
      if (six(tight)) w = tight;
      else {
        cols.classList.remove("gm-tight");
        w = measure();
      }
    }
    const gap = gapNow();
    const n = six(w) ? 6 : avail >= 3 * w + 2 * gap ? 3 : 2;
    cols.style.gridTemplateColumns = `repeat(${n}, minmax(0, 1fr))`;
    // Cards may grow a little past their name, never stretch across a wide screen.
    cols.style.maxWidth = n === 2 ? "" : `${Math.ceil(n * w * 1.4 + (n - 1) * gap)}px`;
  }
}

if (typeof window !== "undefined") window.addEventListener("resize", () => fitColumns());

/** Draws the tab into `container` for the board on screen. */
export function renderGm(container, board) {
  if (panel !== container) {
    panel = container;
    container.addEventListener("click", (e) => {
      const b = e.target?.closest?.("[data-gm-game]");
      if (!b) return;
      pickedGame = b.dataset.gmGame;
      draw();
    });
  }
  lastBoard = board;
  draw();
}
