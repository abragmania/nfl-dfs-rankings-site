// NBA parity batch 10 (rules repo 1:17 PM 11-29): the Compare screen's markup, after NBA's server/board/lineups-compare.js (commit b430e7c) compareHtml,
// for classic's Lineups tab and Showdown's alike. The figures and orders are lineup-compare.js's; this file only draws them. Every control carries
// data-cmp (show | sort | pick | col | clear) and lineup-compare-wire.js routes it. The sentences that explain the screen sit at its foot (G64).
import { escapeHtml, money, dec1, pct1 } from "./format.js?v=a232ca0984";
import { NO_FIGURE, MISSING_WHY } from "./look-adapter.js?v=a232ca0984";
import { logo } from "./look-row.js?v=a232ca0984";
import { copiesText } from "./showdown/field-explain.js?v=a232ca0984";
import {
  shownCols,
  sortedRows,
  bestMarks,
  shownValue,
  playerGrid,
  h2hLineups,
  headToHead,
  inEvery,
  tagsOf,
  freshCompare,
  SORT_REVERSE,
} from "./lineup-compare.js?v=a232ca0984";

const num = (x) => typeof x === "number" && Number.isFinite(x);
const dash = (why) => `<span class="miss" title="${escapeHtml(why)}">${NO_FIGURE}</span>`;
const noOwn = (why) => `<span class="miss" title="${escapeHtml(why)}">no own</span>`; // a missing ownership says so in words
const sgn = (v) => (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v).toFixed(1);
const nameBtn = (name, cardId) =>
  cardId != null
    ? `<span class="cp-nm" data-card-id="${escapeHtml(cardId)}"><button type="button" class="pn player-name" title="Open ${escapeHtml(name)}'s card">${escapeHtml(name)}</button></span>`
    : `<span class="cp-nm">${escapeHtml(name ?? "")}</span>`;

/** The Cards | Compare switch for a screen's bar (NBA's lt-show). `cls`: the bar's own button class and its lit class. */
export function compareSwitchHtml(state, { wrap = "lt-tabs lt-show", btn = "", on = "on" } = {}) {
  const show = state?.show === "compare" ? "compare" : "cards";
  const b = (v, label, title) =>
    `<button type="button" class="${[btn, show === v ? on : ""].filter(Boolean).join(" ")}" data-cmp="show" data-v="${v}" aria-pressed="${show === v}" title="${title}">${label}</button>`;
  return `<span class="${wrap}" role="group" aria-label="Cards or Compare">${b("cards", "Cards", "The lineups as cards, with the exposure table (Esc comes back here)")}${b("compare", "Compare", "Every lineup shown side by side: a table, a grid of who is in which, head to head")}</span>`;
}

// The table's cells, by column key; v: the value (never null here), s: the lineup's stats.
const FMT = {
  name: (v, s, l, tag) => `<b class="cp-tag">${escapeHtml(tag)}</b>${escapeHtml(v)}`,
  mode: (v) => escapeHtml(v),
  proj: (v) => dec1(v),
  copies: (v) => escapeHtml(copiesText(v)),
  left: (v) => (v < 0 ? `<span class="over">−${money(-v)}</span>` : money(v)),
  own: (v) => pct1(v),
  lo: (v, s) => `${s.lo.team ? logo(s.lo.team) : ""}${nameBtn(s.lo.name, s.lo.cardId)}<b class="cp-pc">${pct1(v)}</b>`,
  q: String, // upgrade C item L5: men listed Questionable
  diff: String,
  stack: (v) => escapeHtml(v),
};

function tableHtml(lineups, state, tags, opts) {
  const cols = shownCols(lineups, opts);
  const rows = sortedRows(lineups, state);
  const { best, zero } = bestMarks(rows, cols);
  const tagOf = new Map(lineups.map((l, i) => [l.key, tags[i]]));
  const head = cols
    .map(
      (c) =>
        `<th class="${c.text ? "tx" : "n"}${state.sort === c.k ? " on" : ""}${zero.has(c.k) ? " zero" : ""}" aria-sort="${state.sort === c.k ? (state.dir < 0 ? "descending" : "ascending") : "none"}"><button type="button" data-cmp="sort" data-k="${c.k}" title="Sort by ${escapeHtml(c.label)}; click again to reverse">${escapeHtml(c.label)}${state.sort === c.k ? `<i>${state.dir < 0 ? "▼" : "▲"}</i>` : ""}</button></th>`,
    )
    .join("");
  const body = rows
    .map((r) => {
      const picked = state.picks.includes(r.l.key);
      const tds = cols
        .map((c) => {
          const v = c.v(r.s, r.l);
          if (c.gpp && r.l.mode === "Cash")
            return `<td class="${c.text ? "tx" : "n"} na"><span title="A GPP figure: a Cash lineup has none">GPP only</span></td>`;
          const cell =
            v == null
              ? (c.k === "own" || c.k === "lo" ? noOwn : dash)(
                  `no ${c.label.toLowerCase()}: a figure is missing for this lineup`,
                )
              : FMT[c.k](v, r.s, r.l, tagOf.get(r.l.key));
          return `<td class="${c.text ? "tx" : "n"} c-${c.k}${best.get(c.k) === shownValue(c, v) && v != null ? " best" : ""}${zero.has(c.k) ? " zero" : ""}">${cell}</td>`;
        })
        .join("");
      return `<tr class="${state.col === r.l.key ? "hl" : ""}${picked ? " pk-on" : ""}" data-cmp="col" data-key="${escapeHtml(r.l.key)}"><td class="pk"><input type="checkbox" data-cmp="pick" data-key="${escapeHtml(r.l.key)}"${picked ? " checked" : ""} aria-label="Pick ${escapeHtml(r.l.name)} for head to head" title="Pick for head to head"></td>${tds}</tr>`;
    })
    .join("");
  // A phone shows this in place of the row of sort words (look-phone.css).
  const options = cols
    .map(
      (c) =>
        `<option value="${c.k}"${state.sort === c.k ? " selected" : ""}>${escapeHtml(c.label)}${state.sort === c.k ? (state.dir < 0 ? " ▼" : " ▲") : ""}</option>`,
    )
    .join("");
  const sortBox = `<label class="cp-sort">Sort <select data-cmp-sort>${options}<option value="${SORT_REVERSE}">Reverse order</option></select></label>`;
  return `${sortBox}<div class="cp-scroll cp-tbox"><table class="cp-t cp-l"><thead><tr><th class="pk"></th>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
}

/** The man's cells shared by the grid and head to head: logo and name (sticky), then his Salary, Proj and Own (a dash with its reason when missing). */
function manCells(m) {
  const f = m.fig ?? m;
  const fig = (v, text, why) => `<td class="n">${num(v) ? text(v) : dash(why)}</td>`;
  return (
    `<td class="tx mn"><span class="cp-man">${logo(m.team)}${nameBtn(m.name, m.cardId)}${m.pos ? `<small>${escapeHtml(m.pos)}</small>` : ""}</span></td>` +
    fig(f.salary, money, MISSING_WHY.salary) +
    fig(f.proj, dec1, MISSING_WHY.proj) +
    (num(f.own) ? `<td class="n">${pct1(f.own)}</td>` : `<td class="n">${noOwn(MISSING_WHY.own)}</td>`)
  );
}
const MAN_HEADS = `<th class="tx mn">Man</th><th class="n">Salary</th><th class="n">Proj</th><th class="n">Own</th>`;

/** The men every lineup holds, on one line in place of a row each (design review 12-25, K2); "" when there are none. */
const everyHtml = (rows, label) =>
  rows.length
    ? `<div class="cp-all"><b>${label}</b>${rows.map((r) => `<span>${logo(r.man.team)}${nameBtn(r.man.name, r.man.cardId)}${r.cpt ? "<small>CPT</small>" : ""}</span>`).join("")}</div>`
    : "";

function gridHtml(lineups, state, tags, { showdown = false } = {}) {
  const n = lineups.length;
  const men = playerGrid(lineups);
  const every = everyHtml(
    men.filter((r) => inEvery(r, n)),
    `In all ${n}`,
  );
  const rows = men.filter((r) => !inEvery(r, n));
  if (!rows.length) return `${every}<div class="cp-none">Every lineup holds the same men.</div>`;
  const head = lineups
    .map(
      (l, i) =>
        `<th class="g${state.col === l.key ? " hl" : ""}${l.mode === "Cash" ? " gc" : ""}"><button type="button" data-cmp="col" data-key="${escapeHtml(l.key)}" title="${escapeHtml(l.name)}: click to highlight its column">${escapeHtml(tags[i])}</button></th>`,
    )
    .join("");
  const counts = showdown
    ? `<th class="n ct" title="Lineups holding him as Captain">CPT</th><th class="n ct" title="Lineups holding him at FLEX">FLEX</th>`
    : `<th class="n ct" title="Lineups holding him">In</th>`;
  const body = rows
    .map((r) => {
      const cnt = showdown
        ? `<td class="n ct">${r.cpt || ""}</td><td class="n ct">${r.flex || ""}</td>`
        : `<td class="n ct">${r.count}</td>`;
      const cells = lineups
        .map((l, i) => {
          const m = r.seats[i];
          const hl = state.col === l.key ? " hl" : "";
          return m
            ? `<td class="g in${m.cpt ? " c" : ""}${hl}" title="${escapeHtml(`${tags[i]}: ${m.name} at ${m.seat ?? ""}`)}">${m.cpt ? "C" : ""}</td>`
            : `<td class="g${hl}"></td>`;
        })
        .join("");
      return `<tr>${manCells(r.man)}${cnt}${cells}</tr>`;
    })
    .join("");
  return `${every}<div class="cp-scroll cp-gbox"><table class="cp-t cp-g"><thead><tr>${MAN_HEADS}${counts}${head}</tr></thead><tbody>${body}</tbody></table></div>`;
}

function h2hHtml(lineups, state, tags) {
  const sel = h2hLineups(lineups, state);
  if (sel.length < 2) return `<div class="cp-none">Head to head needs two lineups.</div>`;
  const { rows, tots, diffs, shared, differ } = headToHead(sel);
  const tag = new Map(lineups.map((l, i) => [l.key, tags[i]]));
  const head = sel
    .map(
      (l) =>
        `<th class="n hd" title="${escapeHtml(l.name)}">${escapeHtml(tag.get(l.key))}<small>${escapeHtml(l.name)}</small></th>`,
    )
    .join("");
  const every = everyHtml(
    rows.filter((r) => r.shared),
    sel.length === 2 ? "In both" : `In all ${sel.length}`,
  );
  const body = rows
    .filter((r) => !r.shared)
    .map((r) => {
      const cells = sel
        .map((l, i) => {
          const m = r.seats[i];
          return `<td class="n cp-st${m ? " in" : ""}${m?.cpt ? " c" : ""}">${m ? escapeHtml(m.seat ?? "●") : ""}</td>`;
        })
        .join("");
      return `<tr class="diff">${manCells(r.man)}${cells}</tr>`;
    })
    .join("");
  const word = {
    proj: (d) => sgn(d),
    salary: (d) => `${d > 0 ? "+" : "−"}${money(Math.abs(d))}`,
    own: (d) => `${sgn(d)}%`,
  };
  const foot = (label, key, fmt, dkey) =>
    `<tr class="tot"><td class="tx mn">${label}</td><td colspan="3"></td>${sel
      .map((l, i) => {
        const v = tots[i][key],
          d = diffs[i][dkey];
        if (v == null)
          return `<td class="n">${(key === "own" ? noOwn : dash)(`a figure is missing in ${l.name}`)}</td>`;
        return `<td class="n">${fmt(v)}${i > 0 && d != null ? `<em class="${d > 0 ? "up" : d < 0 ? "dn" : ""}">${d === 0 ? "same" : word[dkey](d)}</em>` : ""}</td>`;
      })
      .join("")}</tr>`;
  // The table counts per lineup ("Different from top"), so two lineups are counted the same way here; more than two count men.
  const each = sel.map((l) => l.men.filter(Boolean).length - shared);
  const apart =
    sel.length === 2 && each[0] === each[1] ? `<b>${each[0]}</b> different in each` : `<b>${differ}</b> not in all`;
  const caption = `<div class="cp-cap"><b>${shared}</b> shared · ${apart}</div>`;
  return `${caption}${every}<div class="cp-scroll cp-hbox"><table class="cp-t cp-h"><thead><tr>${MAN_HEADS}${head}</tr></thead><tbody>${body}${foot("Projection", "proj", dec1, "proj")}${foot("Salary", "salary", money, "salary")}${foot("Total own", "own", pct1, "own")}</tbody></table></div>`;
}

/** The sentences that explain the screen, on one mark's hover or tap. `figures`: where the figures come from (as built, or the live board). */
function helpHtml({ showdown, figures }) {
  const bits = [
    "Click a heading to sort, click it again to reverse; click a row or a lineup's number to highlight its column. Tick two or more lineups for head to head.",
    "The best figure in a column is shaded when it tells the lineups apart. Men in every lineup are on one line above the grid: they do not separate the lineups.",
    `G1, G2 are GPP lineups and C1, C2 Cash ones, by lineup number.${showdown ? " C in the grid marks a Captain seat; his row shows his FLEX figures. Copies are the expected copies on the lineup's card." : ""}`,
    figures ? `Figures: ${figures}.` : "",
  ].filter(Boolean);
  return `<span class="tap-tip cp-help" title="${escapeHtml(bits.join("\n"))}">ⓘ</span>`;
}

/** Above this many lineups the grid cannot show them all beside head to head at 1920 (about 33 lineup columns fit there), so the two stack. */
export const STACK_AT = 30;

/**
 * The whole Compare screen. lineups: lineup-compare.js's shape; state: freshCompare()'s; opts: { showdown, figures (words for the foot), empty (html when none) }.
 * The table on top; the grid and head to head side by side where the page is wide, stacked where it is not (NBA's cp-row).
 */
export function compareHtml(lineups, state = freshCompare(), opts = {}) {
  if (!lineups?.length)
    return `<div class="cp"><div class="cp-none">${opts.empty ?? "No lineups to compare."}</div></div>`;
  const tags = tagsOf(lineups);
  const picks = state.picks.filter((k) => lineups.some((l) => l.key === k)).length;
  const clear = picks ? `<button type="button" class="ol sm cp-clear" data-cmp="clear">Clear ticks</button>` : "";
  const many = lineups.length > STACK_AT; // 👁 finding 1: with many lineups the grid takes the whole width and head to head goes under it
  return (
    `<div class="cp" data-cmp-screen>` +
    `<section class="cp-tsec"><div class="cp-h3"><h3>Summary</h3><span class="cp-n">${lineups.length} lineup${lineups.length === 1 ? "" : "s"}${picks ? ` · ${picks} ticked` : ""}</span>${helpHtml(opts)}${clear}</div>${tableHtml(lineups, state, tags, opts)}</section>` +
    `<div class="cp-row${many ? " cp-stack" : ""}"><section class="cp-gsec"><div class="cp-h3"><h3>Grid</h3></div>${gridHtml(lineups, state, tags, opts)}</section>` +
    `<section class="cp-hsec"><div class="cp-h3"><h3>Top two</h3></div>${h2hHtml(lineups, state, tags)}</section></div>` +
    `</div>`
  );
}
