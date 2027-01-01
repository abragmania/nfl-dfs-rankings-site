// The Log tab's pure half (Adam 12-14: the Log tab ported from NBA DFS, ruling L-1): the filters, the search, a change's size, the table's markup and the foot's lines. The lines come from GET /api/change-log
// (server/changelog/route.js), newest first; on the public site the same answer is the baked copy. Nothing here reads the page or the network; log-tab.js draws and listens.
// G71: no size is written here; log.css holds every size in rem.
import { escapeHtml } from "./format.js?v=cb78bbb7fa";
import { teamLogoHtml } from "./player-row.js?v=cb78bbb7fa";
import { FOLD_BUTTON_HTML } from "./filterbar.js?v=cb78bbb7fa";
import { STATUS_INFO } from "./table.js?v=cb78bbb7fa";

/** The By filter's choices: every line, or Adam's own edits. Which source or step delivered a change is kept in the log and never drawn. */
export const BY_FILTERS = Object.freeze([
  ["all", "All"],
  ["you", "You"],
]);
const KIND_WORD = Object.freeze({ out_in: "In / Out", status: "Status", projection: "Projection" });
/** The most lines drawn at once; the rest are counted at the foot (G62) and a search or filter narrows them. */
export const ROW_CAP = 1500;
/** A change's size (L-1, the NBA's rule with the 0.5 floor): big for an In or Out, or a projection that moved BIG_POINTS or more, or BIG_POINTS_FLOOR or more and BIG_POINTS_SHARE of its from; small under SMALL_MOVE. */
export const BIG_POINTS = 3.0;
export const BIG_POINTS_FLOOR = 1.5;
export const BIG_POINTS_SHARE = 0.1;
export const SMALL_MOVE = 1.0;
export const MOVE_MIN = 0.5; // the floor the recorder logs at (server/changelog/core.js MOVE_MIN, held equal by tests/change-log.test.mjs)

const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const diff = (a, b) => (isNum(a) && isNum(b) ? Math.round((b - a) * 100) / 100 : null); // to the hundredth, so a 3.0 move is 3.0 and not 2.9999

/** What changed, in words: "Projection", with GPP or Cash named only when the two differ ("Projection, GPP"). Pure. */
export const whatWord = (r) =>
  `${KIND_WORD[r.kind] ?? r.kind}${r.kind === "projection" && r.mode && r.mode !== "Both" ? `, ${r.mode}` : ""}`;
/** A from or to value as shown: a projection to one decimal, a word as it is, a missing one as an em dash. Pure. */
export function valueText(v) {
  if (isNum(v)) return v.toFixed(1);
  return v == null || v === "" ? "—" : String(v);
}
const SHORT_STATUS = Object.freeze({ questionable: "Q", doubtful: "D", probable: "P" });

/** A status word in the board's own label (STATUS_INFO, so "Injured Reserve" reads "IR" like everywhere else); any other word as written. Pure. */
const statusWord = (w) => STATUS_INFO[w.toLowerCase()]?.label ?? w;

/** One From or To cell: a status line with no word is "None" before and "Cleared" after, a status reads in the board's label, and every "OUT" reads "Out"; a long word carries its letter for a phone's narrow column (log.css). Display only, the logged line is unchanged. Pure. */
export function cellHtml(r, v, side = "from") {
  const status = r?.kind === "status";
  // An empty status before is "None"; an empty status after means he came off the report: "Cleared".
  const empty = side === "to" ? "Cleared" : "None";
  const word = valueText(v).replace(/^out$/i, "Out");
  const text = status && (v == null || v === "") ? empty : status ? statusWord(word) : word;
  const short = SHORT_STATUS[text.toLowerCase()];
  return short
    ? `<span class="lg-full">${escapeHtml(text)}</span><span class="lg-short">${short}</span>`
    : escapeHtml(text);
}

const ET_TIME = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" });
const ET_TIME_S = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  hour: "numeric",
  minute: "2-digit",
  second: "2-digit",
});
const ET_DAY = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short" });
const ET_DATE = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", month: "numeric", day: "numeric" });
/** Past this age a weekday no longer names one day of the log, so a row shows its date. */
const DATED_AFTER_MS = 6 * 86400000;
/**
 * A line's time in Eastern. A table row's: the weekday and the seconds ("Mon 8:10:42 PM", the week spans days and several lines land inside one minute, so the order reads true), or for a row more
 * than six days old at `now` its date, without seconds so it fits the column ("12/25 11:09 PM"); the foot's (`row` false): "6:12 PM". Pure.
 */
export function timeText(iso, row = false, now = Date.now()) {
  const ms = Date.parse(iso ?? "");
  if (!Number.isFinite(ms)) return "—";
  if (row && now - ms > DATED_AFTER_MS) return `${ET_DATE.format(ms)} ${timeText(iso)}`;
  const t = (row ? ET_TIME_S : ET_TIME).format(ms).replace(/[  ]/g, " ");
  return row ? `${ET_DAY.format(ms)} ${t}` : t;
}

/** The line's own move, to one decimal with its sign ("+0.5", "−1.8"); a move too small for a decimal is "+<0.1" or "−<0.1", never rounded up or to zero; "—" for anything but a projection, or a missing figure. Pure. */
export function moveText(r) {
  const d = r?.kind === "projection" ? diff(r.from, r.to) : null;
  if (d === null) return "—";
  if (d === 0) return "0.0";
  const size = Math.abs(d).toFixed(1);
  return `${d > 0 ? "+" : "−"}${size === "0.0" ? "<0.1" : size}`;
}

/**
 * How big a change is: "big" for an In or Out, or a projection that moved BIG_POINTS or more, or BIG_POINTS_FLOOR or more and BIG_POINTS_SHARE or more of its from (a from of 0 or missing is judged on
 * BIG_POINTS alone); "small" for a projection that moved under SMALL_MOVE; otherwise "normal" (a status change, or a move of 1.0 to under the big line). Pure.
 */
export function changeSize(r) {
  if (r?.kind === "out_in") return "big";
  if (r?.kind !== "projection") return "normal";
  const d = diff(r.from, r.to);
  if (d === null) return "normal";
  const m = Math.abs(d);
  if (m >= BIG_POINTS) return "big";
  if (
    m >= BIG_POINTS_FLOOR &&
    isNum(r.from) &&
    r.from !== 0 &&
    m >= Math.round(BIG_POINTS_SHARE * Math.abs(r.from) * 100) / 100
  )
    return "big";
  return m < SMALL_MOVE ? "small" : "normal";
}

/** The words a search looks through for one change: what each column shows. Pure. */
const haystack = (r) =>
  [
    r.name,
    r.team,
    r.pos,
    whatWord(r),
    valueText(r.from),
    valueText(r.to),
    statusWord(valueText(r.from)),
    statusWord(valueText(r.to)),
    moveText(r),
    moveText(r).replace("−", "-"),
    r.reason,
  ]
    .join(" ")
    .toLowerCase();

/**
 * The change lines a view shows: rows (newest first), then the team filter (a Set of team codes; empty: every team), the By filter (BY_FILTERS key) and the search (every word must be found in the
 * player, team, position, what changed, the values or the reason). Order kept. Pure.
 */
export function filterRows(rows, { q = "", teams = new Set(), by = "all" } = {}) {
  const words = String(q ?? "")
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  return (rows ?? []).filter(
    (r) =>
      (!teams.size || teams.has(r.team)) &&
      (by !== "you" || r.by === "you") &&
      (!words.length || words.every((w) => haystack(r).includes(w))),
  );
}

/** The teams the chips offer: the slate's (its board), then any a line names that the board does not, sorted. Pure. */
export function chipTeams(slateTeams, rows) {
  const out = new Set(slateTeams ?? []);
  for (const r of rows ?? []) if (r.team) out.add(r.team);
  return [...out].sort();
}

/** The direction of a numeric move, for its colour: "up", "dn" or "". Pure. */
const dirOf = (r) => {
  if (isNum(r.from) && isNum(r.to)) return r.to > r.from ? "up" : r.to < r.from ? "dn" : "";
  return r.kind === "out_in" ? (r.to === "Out" ? "dn" : r.to === "In" ? "up" : "") : "";
};

const logo = (t) => teamLogoHtml(t, "logo", 16) || "";

/** What the folded Filters row says is narrowing the list: the picked teams and You, "" with neither. Pure. */
export const foldWords = (on = new Set(), by = "all") =>
  [...[...on].sort(), ...(by === "you" ? ["You"] : [])].join(" · ");

/** The top bar: search, the phone's Filters row, team chips with logos (All first), the By filter. `open`: the phone's Filters row is open. Pure. */
export function barHtml({ q = "", teams = [], on = new Set(), by = "all", open = false }) {
  const chip = (t) =>
    `<button type="button" class="chip tchip${on.has(t) ? " on" : ""}" data-lgteam="${escapeHtml(t)}" title="Only ${escapeHtml(t)}'s changes (click again to drop)">${logo(t)}${escapeHtml(t)}</button>`;
  const byChip = ([k, label]) =>
    `<button type="button" class="lg-by${(by === "you" ? "you" : "all") === k ? " on" : ""}" data-lgby="${k}">${label}</button>`;
  return (
    `<div class="lg-bar${open ? " ffopen" : ""}"><input id="lgSearch" class="lg-search" type="search" placeholder="Search player, team or words" value="${escapeHtml(q)}" autocomplete="off" spellcheck="false">` +
    `${FOLD_BUTTON_HTML.replace('aria-expanded="false"', `aria-expanded="${open}"`)}<div class="lg-fold"><div class="lg-teams"><button type="button" class="chip tchip lg-all${on.size ? "" : " on"}" data-lgteam="" title="Every team">All</button>${teams.map(chip).join("")}</div>` +
    `<span class="lg-k">By</span><span class="lg-bys">${BY_FILTERS.map(byChip).join("")}</span></div></div>`
  );
}

/** A change whose From and To read the same as drawn ("IR" to "IR"): it is left off the page, never out of the log. Pure. */
export const readsSame = (r) => cellHtml(r, r.from, "from") === cellHtml(r, r.to, "to");

/** Whose change it is: the row's own player id; name, team and position only for a row with no id. null: it touched no player. Pure. */
export function playerKey(r) {
  if (r.dk_id != null && r.dk_id !== "") return `id:${r.dk_id}`;
  return r.name ? `nm:${r.name}|${r.team ?? ""}|${r.pos ?? ""}` : null;
}

/** Whether a teammate at `mate` going out or coming back moves the work of a man at `man`: RB with RB, WR and TE with each other, a QB for the whole offence. */
function sharesWork(man, mate) {
  if (mate === "QB") return ["QB", "RB", "WR", "TE"].includes(man);
  if (mate === "RB") return man === "RB";
  return ["WR", "TE"].includes(mate) && ["WR", "TE"].includes(man);
}

/**
 * Whether the figure moved the way that teammate's Out or return pushes it: work he leaves lifts the men who share it (and the next QB), a lost QB lowers the rest of the offence, and a return does
 * the opposite. A move the other way has some other cause, so he is not named for it. Pure.
 */
function pushedThatWay(r, e) {
  const lifts = e.pos !== "QB" || r.pos === "QB";
  return isNum(r.from) && isNum(r.to) && r.to > r.from === (lifts === (e.to === "Out"));
}

/** The ids of the men at their position's lowest DraftKings price on this board: such a man has no work to leave, so his Out is no reason. Pure. */
export function minimumPriced(boardRows) {
  const low = new Map();
  for (const b of boardRows ?? []) if (isNum(b.salary)) low.set(b.pos, Math.min(low.get(b.pos) ?? Infinity, b.salary));
  return new Set(
    (boardRows ?? []).filter((b) => isNum(b.salary) && b.salary === low.get(b.pos)).map((b) => String(b.id)),
  );
}

/** A status as the board words it, "Cleared" for none. */
const statusText = (to) => (to == null || to === "" ? "Cleared" : statusWord(String(to).replace(/^out$/i, "Out")));

/** His own status as a reason, from his status and In / Out changes of one update. */
function ownWord(events) {
  const flip = events.find((e) => e.kind === "out_in");
  const status = events.find((e) => e.kind === "status");
  if (flip?.to === "In") return "Back in";
  return status ? statusText(status.to) : "Out";
}

const addTo = (map, key, value) => (map.has(key) ? map.get(key).push(value) : map.set(key, [value]));

/**
 * The football reason of each change, or "": only a man's status is one. A projection move takes his own status, and a teammate (same team, a position that shares his work) the log holds going
 * Out or back In, when logged in the same update (the same `at`: one step writes all its lines with one time) or between this figure and the one before it. Failing that, Adam's own edit reads
 * "your change"; his edit looks no further back than its own update. A teammate is named only for a move his absence would make (pushedThatWay), and never one of `minimum` (minimumPriced).
 * Returns a Map of row -> { text (all of it, for the opened list), step (without his own status, for the line of a projection) }. Pure.
 */
export function reasonsFor(rows, minimum = new Set()) {
  const all = rows ?? [];
  const own = new Map(),
    flips = new Map(),
    moves = new Map();
  for (const r of all) {
    if (readsSame(r)) continue;
    if (r.kind === "projection") addTo(moves, playerKey(r), r);
    else {
      addTo(own, playerKey(r), r);
      if (r.kind === "out_in" && r.team && r.name) addTo(flips, r.team, r);
    }
  }
  const out = new Map();
  for (const r of all) {
    const key = playerKey(r),
      at = Date.parse(r.at);
    const found = new Map();
    if (r.kind === "projection" && key !== null) {
      let before = -Infinity;
      for (const p of moves.get(key) ?? []) {
        const t = Date.parse(p.at);
        if (t < at && t > before && (p.mode === r.mode || p.mode === "Both" || r.mode === "Both")) before = t;
      }
      const inWindow = (e) => {
        const t = Date.parse(e.at);
        return t === at || (r.by !== "you" && t > before && t < at);
      };
      const mine = (own.get(key) ?? []).filter(inWindow);
      if (mine.length) {
        const last = Math.max(...mine.map((e) => Date.parse(e.at)));
        found.set(key, { at: last, text: ownWord(mine.filter((e) => Date.parse(e.at) === last)) });
      }
      for (const e of flips.get(r.team) ?? []) {
        const mate = playerKey(e),
          t = Date.parse(e.at);
        if (mate === key || !sharesWork(r.pos, e.pos) || !inWindow(e) || found.get(mate)?.at > t) continue;
        if (!pushedThatWay(r, e) || minimum.has(String(e.dk_id))) continue;
        found.set(mate, { at: t, text: `${e.name} ${e.to === "Out" ? "out" : "back in"}` });
      }
    }
    const sorted = [...found].sort((a, b) => a[1].at - b[1].at);
    const said = sorted.map(([, f]) => f.text);
    const mates = sorted.filter(([k]) => k !== key).map(([, f]) => f.text);
    const yours = r.by === "you" ? "your change" : "";
    out.set(r, {
      text: said.length ? said.join(", ") : yours,
      step: mates.length ? mates.join(", ") : said.length ? "" : yours,
    });
  }
  return out;
}

/** The keys of the men who are Out now: his last In / Out, or status of Out or IR, has no later return. A man the log never shows playing or projected keeps his status as it is. Pure. */
function outNowKeys(rows) {
  const state = new Map(),
    played = new Set();
  // Oldest first, and of one moment the In / Out last, so it settles a status logged with it.
  const order = [...rows].sort(
    (a, b) => Date.parse(a.at) - Date.parse(b.at) || (a.kind === "out_in" ? 1 : 0) - (b.kind === "out_in" ? 1 : 0),
  );
  for (const r of order) {
    const key = playerKey(r);
    if (key === null) continue;
    if (r.kind !== "status") played.add(key);
    if (r.kind === "out_in") state.set(key, r.to === "Out");
    else if (r.kind === "status" && ["Out", "IR"].includes(statusText(r.to))) state.set(key, true);
  }
  return new Set([...state].filter(([key, out]) => out && played.has(key)).map(([key]) => key));
}

/** The reasons of changes of one moment, each said once; a football reason stands over "your change". */
function reasonOf(changes) {
  const said = [...new Set(changes.map((c) => c.reason).filter(Boolean))];
  const football = said.filter((s) => s !== "your change");
  return (football.length ? football : said).join(", ");
}

/** The figures one change moves. A projection said for GPP and Cash together moves both, so each can be followed on its own. */
function partsOf(r) {
  if (r.kind !== "projection") return [[r.kind, r]];
  if (r.mode === "Both")
    return [
      ["GPP", { ...r, mode: "GPP" }],
      ["Cash", { ...r, mode: "Cash" }],
    ];
  return [[r.mode ?? "projection", r]];
}

/**
 * Each figure from its first value to its current one over `changes` (oldest first). The figure changed last comes first (an In / Out ahead of its paired status); GPP and Cash that
 * started and ended alike are said as one. `back`: it reads as it did at the start. Pure.
 */
export function figuresFrom(changes) {
  const figs = new Map();
  changes.forEach((c, i) => {
    for (const [key, r] of partsOf(c)) {
      const f = figs.get(key);
      if (f) Object.assign(f, { to: r.to, at: r.at, i, was: r.from });
      else figs.set(key, { kind: r.kind, mode: r.mode, from: r.from, to: r.to, at: r.at, i, was: r.from });
    }
  });
  const g = figs.get("GPP"),
    c = figs.get("Cash");
  if (g && c && g.from === c.from && g.to === c.to) {
    Object.assign(g, {
      mode: "Both",
      i: Math.max(g.i, c.i),
      at: g.i > c.i ? g.at : c.at,
      was: g.i > c.i ? g.was : c.was,
    });
    figs.delete("Cash");
  }
  const rank = (f) => (f.kind === "out_in" ? 0 : 1);
  return [...figs.values()]
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || rank(a) - rank(b) || b.i - a.i)
    .map(({ kind, mode, from, to, was }) => {
      const f = { kind, ...(mode ? { mode } : {}), from, to };
      // `was`: the value it had just before it went back, which From then reads; From as recorded would only repeat To.
      return readsSame(f) ? { ...f, back: true, was } : { ...f, back: false };
    });
}

/** A line's size, from where each figure started to where it is now; one that came back counts as no move. Pure. */
function lineSize(figures) {
  const sizes = figures.filter((f) => !f.back).map(changeSize);
  return sizes.includes("big") ? "big" : sizes.includes("normal") ? "normal" : "small";
}

/** A man's changes (oldest first) as the opened list shows them: one entry each, except a status and the In / Out made with it, which are one. Pure. */
function entriesOf(changes) {
  const out = [];
  for (const r of changes) {
    const pair =
      (r.kind === "status" || r.kind === "out_in") &&
      out.find(
        (e) =>
          e.length === 1 &&
          e[0].at === r.at &&
          e[0].by === r.by &&
          e[0].kind === (r.kind === "status" ? "out_in" : "status"),
      );
    if (pair) pair.push(r);
    else out.push([r]);
  }
  return out;
}

/** The one figure that stands in From, To and Move: the projection with the bigger move; with none that moved, his In / Out, then his status; with nothing that moved, the one that came back. Pure. */
function mainFigure(figures) {
  const moved = figures.filter((f) => !f.back);
  const size = (f) => Math.abs(diff(f.from, f.to) ?? 0);
  const [projection] = moved.filter((f) => f.kind === "projection").sort((a, b) => size(b) - size(a));
  return (
    projection ??
    moved.find((f) => f.kind === "out_in") ??
    moved[0] ??
    figures.find((f) => f.kind === "projection") ??
    figures[0]
  );
}

/** His own status word where the line or entry has a status change that From and To do not already say. Pure. */
function ownNote(figures, main) {
  const mine = figures.filter((f) => !f.back && f.kind !== "projection");
  if (!mine.length) return "";
  if (main.kind === "projection") return ownWord(mine);
  const status = mine.find((f) => f.kind === "status");
  if (main.kind !== "out_in" || !status) return "";
  const word = statusText(status.to);
  return word === main.to || (word === "Cleared" && main.to === "In") ? "" : word;
}

/**
 * The reason of a projection line: the one that moved him most in all the way the line went, first figure to current, the steps that share a reason added up (rules repo 12-27: five edits worth
 * +6.3 lost to one teammate step worth +1.6). It is said only when that total is at least half his biggest step with no reason. Pure.
 */
function biggestReason(changes, main) {
  // A figure that came back went no way, even where the unrounded ends differ.
  const way = main.back ? 0 : Math.sign(diff(main.from, main.to) ?? 0);
  const totals = new Map();
  let bare = 0;
  for (const c of changes) {
    if (c.kind !== "projection" || !(c.mode === main.mode || c.mode === "Both" || main.mode === "Both")) continue;
    const size = (diff(c.from, c.to) ?? 0) * way;
    if (!(size > 0)) continue;
    if (c.why?.step) totals.set(c.why.step, (totals.get(c.why.step) ?? 0) + size);
    else bare = Math.max(bare, size);
  }
  const [top] = [...totals].sort((x, y) => y[1] - x[1]);
  return top && top[1] * 2 >= bare ? top[0] : "";
}

/**
 * Changes into one line per player, newest first by his latest change; a change that touched no player keeps its own line. A man in `outNow` shows In to Out and no projection. Each line:
 * { key, player, latest, main (the figure drawn), reason, count, figures, size, entries (oldest first) }. Pure.
 */
export function groupLines(rows, outNow = new Set()) {
  const newest = [...(rows ?? [])].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  const groups = new Map();
  newest.forEach((r, i) => {
    const key = playerKey(r) ?? `ev:${i}`;
    if (groups.has(key)) groups.get(key).push(r);
    else groups.set(key, [r]);
  });
  return [...groups].map(([key, changes]) => {
    const oldest = [...changes].reverse();
    const figures = figuresFrom(oldest);
    let main = outNow.has(key) ? { kind: "out_in", from: "In", to: "Out", back: false } : mainFigure(figures);
    // Out and back, or listed and cleared: first to last reads "None" to "Cleared", so his last real change stands there instead.
    if (main.kind !== "projection" && (main.back || (!main.from && !main.to))) {
      const states = changes.filter((c) => c.kind !== "projection" && c.from !== c.to);
      const last = states.find((c) => c.kind === "out_in") ?? states[0];
      if (last) main = { kind: last.kind, from: last.from, to: last.to, back: false };
    }
    const step =
      main.kind === "projection"
        ? biggestReason(changes, main)
        : reasonOf(changes.filter((c) => c.at === changes[0].at && c.kind !== "projection"));
    return {
      key,
      player: playerKey(changes[0]) !== null,
      latest: changes[0],
      main,
      reason: [ownNote(figures, main), step].filter(Boolean).join(", "),
      count: changes.length,
      figures,
      size: lineSize(outNow.has(key) ? [main] : figures),
      entries: entriesOf(oldest),
    };
  });
}

/**
 * What the page draws for the filters on show: { lines, shown (changes on them), hidden (changes in the log that read the same) }. A line is made of the changes that match; `all` is how many
 * he has in all. Pure.
 */
export function logView(rows, filters = {}, minimum = new Set()) {
  const reasons = reasonsFor(rows, minimum); // from the whole log, so a filter never hides the teammate a reason names
  const seen = (rows ?? [])
    .filter((r) => !readsSame(r))
    .map((r) => ({ ...r, why: reasons.get(r), reason: reasons.get(r).text }));
  const totals = new Map();
  for (const r of seen) totals.set(playerKey(r), (totals.get(playerKey(r)) ?? 0) + 1);
  const matched = filterRows(seen, filters);
  const outNow = outNowKeys(seen); // from the whole log: a filter does not bring a man back
  const lines = groupLines(matched, outNow).map((l) => ({ ...l, all: l.player ? totals.get(l.key) : l.count }));
  return { lines, shown: matched.length, hidden: (rows ?? []).length - seen.length };
}

function timeHtml(iso, now) {
  const [day, ...clock] = timeText(iso, true, now).split(" ");
  // The seconds stand in a span of their own: a phone and an iPad leave them off, so a row is one line.
  return clock.length
    ? `${escapeHtml(day)} <span class="lg-clk">${escapeHtml(clock.join(" ")).replace(/^(\d+:\d+)(:\d+)/, '$1<span class="lg-sec">$2</span>')}</span>`
    : escapeHtml(day);
}

const toHtml = (f) =>
  `<span class="lg-to ${f.back ? "" : dirOf(f)}">${f.back ? '<span class="lg-back">back to </span>' : ""}${cellHtml(f, f.to, "to")}</span>`;

/** The What changed, From, To and Move cells of one figure. */
function figureCells(f) {
  // Only a projection moves by a figure, so any other line's Move is blank.
  const p = f.kind === "projection";
  const mv = p ? (f.back && isNum(f.to) ? "0.0" : moveText(f)) : "";
  // A move under a tenth has its exact figures on the hover.
  const exact = mv.includes("<") ? ` title="${escapeHtml(`${f.from} to ${f.to}`)}"` : "";
  return (
    `<td class="lg-wh">${escapeHtml(whatWord(f))}</td>` +
    `<td class="lg-fr"><span class="lg-f">${cellHtml(f, f.back ? f.was : f.from)}</span></td>` +
    `<td class="lg-tt">${toHtml(f)}</td>` +
    `<td class="lg-n lg-mv ${p && !f.back && mv !== "—" ? dirOf(f) : ""}"${exact}>${escapeHtml(mv)}</td>`
  );
}

/** The Why cell: the football reason, blank when there is none; a filtered line's count follows it. Under By You every line is his, so "your change" is not said. */
function whyCell(reason, note = "", by = "all") {
  const said = String(reason ?? "")
    .split(", ")
    .filter((s) => by !== "you" || s !== "your change")
    .join(", ");
  const why = escapeHtml(said);
  const tag = note ? `<span class="lg-flt">${escapeHtml(note)}</span>` : "";
  return `<td class="lg-why"${why ? ` title="${why}"` : ""}>${why}${why && tag ? " " : ""}${tag}</td>`;
}

/** What a line says it was narrowed by: "2 of 5 · “out”", "" with no By filter or search. The lit By button already says You. Pure. */
export function filterNote(line, { q = "", by = "all" } = {}) {
  const words = String(q ?? "").trim();
  if (by === "all" && !words) return "";
  return [`${line.count} of ${line.all ?? line.count}`, words ? `“${words}”` : ""].filter(Boolean).join(" · ");
}

/** An opened line's rows, newest first like the table. Pure. */
export const subRowsHtml = (line, now, by = "all") =>
  line.entries
    .toReversed()
    .map((e) => {
      const figures = figuresFrom(e);
      const main = mainFigure(figures);
      const why = [ownNote(figures, main), reasonOf(e)].filter(Boolean).join(", ");
      return (
        `<tr class="lg-sub lg-${lineSize(figures)}"><td class="lg-at">${timeHtml(e[0].at, now)}</td><td class="lg-tm"></td><td class="lg-nm"></td><td class="lg-ps"></td>` +
        `${figureCells(main)}${whyCell(why, "", by)}</tr>`
      );
    })
    .join("");

/** One player's line, with his changes under it when open. A change that touched no player has nothing to open. Pure. */
export function rowHtml(line, { open = false, note = "", by = "all", now } = {}) {
  const r = line.latest;
  const arrow = line.player
    ? `<button type="button" class="lg-open" aria-expanded="${open}" title="His changes">${open ? "▾" : "▸"}</button>`
    : "";
  const attrs = line.player ? ` data-lgline="${escapeHtml(line.key)}" data-id="${escapeHtml(r.dk_id ?? "")}"` : "";
  return (
    `<tr class="lg-line lg-${line.size}"${attrs}><td class="lg-at">${arrow}${timeHtml(r.at, now)}</td>` +
    `<td class="lg-tm">${r.team ? `${logo(r.team)}<b>${escapeHtml(r.team)}</b>` : "—"}</td>` +
    `<td class="lg-nm"><span class="player-name">${escapeHtml(r.name ?? r.dk_id ?? "—")}</span></td><td class="lg-ps">${escapeHtml(r.pos ?? "—")}</td>` +
    `${figureCells(line.main)}${whyCell(line.reason, note, by)}</tr>${open && line.player ? subRowsHtml(line, now, by) : ""}`
  );
}

/** The table of players' lines (at most ROW_CAP); only an open one's changes are drawn. Pure. */
export function linesHtml(lines, { open = new Set(), q = "", by = "all", tips = {}, now } = {}) {
  if (!lines.length) return `<div class="lg-empty">No change matches.</div>`;
  const th = (label, key, cls = "") => {
    const tip = tips[key];
    const names = [cls, tip ? "tap-tip" : ""].filter(Boolean).join(" ");
    return `<th${names ? ` class="${names}"` : ""}${tip ? ` title="${escapeHtml(tip)}"` : ""}>${label}</th>`;
  };
  return (
    `<table class="lg-t"><colgroup><col class="c-at"><col class="c-tm"><col class="c-nm"><col class="c-ps"><col class="c-wh"><col class="c-fr"><col class="c-to"><col class="c-mv"><col class="c-why"></colgroup>` +
    `<thead><tr>${th("Time (ET)", "time")}<th>Team</th>${th("Player", "player")}<th class="h-ps">Pos</th>${th("What changed", "what", "h-wh")}${th("From", "from")}${th("To", "to")}${th("Move", "move", "lg-n")}${th("Why", "why", "h-why")}</tr></thead>` +
    `<tbody>${lines
      .slice(0, ROW_CAP)
      .map((l) => rowHtml(l, { open: open.has(l.key), note: filterNote(l, { q, by }), by, now }))
      .join("")}</tbody></table>`
  );
}

/** The table for a set of change rows and the filters on show. Pure. */
export const tableHtml = (rows, filters = {}) => linesHtml(logView(rows, filters).lines, filters);

const cap = (s) => String(s ?? "").replace(/^./, (c) => c.toUpperCase());
const n1 = (v) => v.toFixed(1);
const pct = (v) => `${Math.round(v * 100)}%`;

/**
 * The foot's lines (G64), only what is wrong or left out: lines past the cap, older lines the answer left out, bad lines with their places, salary lines, a file that could not be read, nothing
 * logged yet, and the last problem the app kept. Usually none. Pure. data: the route's answer; lines: the lines the filters make.
 */
export function footLines({ lines: players = null, data = {} }) {
  const total = data.total ?? 0,
    bad = data.bad ?? 0,
    older = data.older ?? 0,
    retired = data.retired ?? 0;
  const lines = [];
  if (players > ROW_CAP)
    lines.push(
      `Only the newest ${ROW_CAP} lines are drawn; ${players - ROW_CAP} more match. Search or pick a team to see them.`,
    );
  if (older)
    lines.push(
      `${older} older line${older === 1 ? " is" : "s are"} in the log file but not sent to this page (it carries the newest ${total - older}).`,
    );
  if (bad)
    lines.push(
      `${bad} line${bad === 1 ? "" : "s"} of the log could not be read and ${bad === 1 ? "is" : "are"} left out${data.bad_at?.length ? ` (line${data.bad_at.length === 1 ? "" : "s"} ${data.bad_at.join(", ")} in the file)` : ""}.`,
    );
  if (retired)
    lines.push(
      `${retired} salary line${retired === 1 ? "" : "s"} an earlier version logged ${retired === 1 ? "is" : "are"} left out: salary changes are no longer logged (DraftKings prices do not move within a week).`,
    );
  if (data.state === "unreadable") lines.push(`The change log could not be read: ${data.reason ?? "no reason given"}.`);
  if (data.state === "none")
    lines.push(
      "Nothing has been logged on this slate yet: the first state the app sees sets the base, and only changes after it are logged.",
    );
  if (data.problem) lines.push(`${timeText(data.problem.at)} ET: ${cap(data.problem.why)}.`);
  return lines;
}

/**
 * The words behind each column head, opened by a hover or a tap: the counts (Player), when logging began and the week (Time), what is logged (What changed, From), Out men (To), the highlight (Move)
 * and Why's rule. Pure. shown: the changes after the filters; lines: the lines they make; hidden: changes that read the same.
 */
export function headTips({ shown, lines: players = null, hidden = 0, data = {} }) {
  const total = data.total ?? 0;
  const on = players === null ? "" : ` on ${players} line${players === 1 ? "" : "s"}`;
  const counts = [`${shown} of ${total} change${total === 1 ? "" : "s"} shown${on}.`];
  if (hidden)
    counts.push(
      `${hidden} change${hidden === 1 ? " that reads" : "s that read"} the same before and after (IR to IR) ${hidden === 1 ? "is" : "are"} not drawn; the log keeps ${hidden === 1 ? "it" : "them"}.`,
    );
  const time = [];
  if (data.state !== "none" && data.since)
    time.push(
      `Logging began ${timeText(data.since)} ET (${new Date(data.since).toLocaleDateString("en-US", { timeZone: "America/New_York", month: "short", day: "numeric" })}): the figures as they stood then are the base.`,
    );
  if (Number.isInteger(data.week))
    time.push(
      `This is the log for ${Number.isInteger(data.season) ? `the ${data.season} season, ` : ""}week ${data.week} only; each week keeps its own.`,
    );
  const logged =
    "Logged: each change to a player's projection (GPP, and Cash where it differs) of 0.5 DK point or more, every In or Out and every injury status change.";
  return {
    time: time.join(" "),
    player: counts.join(" "),
    what: logged,
    from: logged,
    to: "A man who is Out now shows In to Out; his projection steps are in his opened list.",
    move: `Highlighted: a line is judged by where each figure started and where it is now. A big change (In or Out, or the projection moved ${n1(BIG_POINTS)} points or more, or ${n1(BIG_POINTS_FLOOR)} or more and ${pct(BIG_POINTS_SHARE)} or more of what it was). Muted: a small one (the projection moved under ${n1(SMALL_MOVE)} point).`,
    why: 'Why holds a football reason only: his own status word, and for the biggest step his projection took the way it went, a teammate who shares his work going out or back in (logged in the same update or since his figure before) or "your change" for your own edit; a biggest step with no reason passes to the next if at least half its size; otherwise it is blank.',
  };
}

/** The foot; empty (and not drawn) when there is nothing to say. Pure. */
export const footHtml = (lines) =>
  `<div class="lg-foot">${lines.map((l) => `<div>${escapeHtml(l)}</div>`).join("")}</div>`;
