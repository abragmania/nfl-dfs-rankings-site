// The Log tab's pure half (Adam 12-14: the Log tab ported from NBA DFS, ruling L-1): the filters, the search, a change's size, the table's markup and the foot's lines. The lines come from GET /api/change-log
// (server/changelog/route.js), newest first; on the public site the same answer is the baked copy. Nothing here reads the page or the network; log-tab.js draws and listens.
// G71: no size is written here; log.css holds every size in rem.
import { escapeHtml } from "./format.js?v=3845cfa362";
import { teamLogoHtml } from "./player-row.js?v=3845cfa362";
import { FOLD_BUTTON_HTML } from "./filterbar.js?v=3845cfa362";
import { STATUS_INFO } from "./table.js?v=3845cfa362";

/** The By filter's choices, in order: key -> label (each is the writer of that name; "all" is every line). */
export const BY_FILTERS = Object.freeze([
  ["all", "All"],
  ["you", "You"],
  ["news", "News"],
  ["pull", "Pull"],
  ["paste", "Pasted projections"],
  ["sync", "Outside the app"],
]);
const BY_LABEL = Object.freeze({
  you: "You",
  news: "News",
  pull: "Pull",
  paste: "Pasted projections",
  sync: "Outside the app",
});
const KIND_WORD = Object.freeze({ out_in: "In / Out", status: "Status", projection: "Projection" });
const MODE_WORD = Object.freeze({ GPP: "GPP", Cash: "Cash", Both: "GPP+Cash" });
/** The most rows drawn at once; the rest are counted at the foot (G62) and a search or filter narrows them. */
export const ROW_CAP = 1500;
/** A change's size (L-1, the NBA's rule with the 0.5 floor): big for an In or Out, or a projection that moved BIG_POINTS or more, or BIG_POINTS_FLOOR or more and BIG_POINTS_SHARE of its from; small under SMALL_MOVE. */
export const BIG_POINTS = 3.0;
export const BIG_POINTS_FLOOR = 1.5;
export const BIG_POINTS_SHARE = 0.1;
export const SMALL_MOVE = 1.0;
export const MOVE_MIN = 0.5; // the floor the recorder logs at (server/changelog/core.js MOVE_MIN, held equal by tests/change-log.test.mjs)

const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const diff = (a, b) => (isNum(a) && isNum(b) ? Math.round((b - a) * 100) / 100 : null); // to the hundredth, so a 3.0 move is 3.0 and not 2.9999

/** What changed, in words: "Projection (GPP)". Pure. */
export const whatWord = (r) =>
  `${KIND_WORD[r.kind] ?? r.kind}${r.kind === "projection" && r.mode ? ` (${MODE_WORD[r.mode] ?? r.mode})` : ""}`;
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

const WHY_WORDS = Object.freeze([
  [/^Refresh: /, ""],
  [/ moved(?=;|$)/g, " updated"],
  [/ joined the blend/g, " added"],
  [/ left the blend/g, " dropped"],
  [/^the sources' weights or the blend's inputs changed$/, "Source weights or inputs changed"],
  [/^TwoGun board: no tag$/, "TwoGun shows no injury tag"],
  [/^TwoGun board: out$/i, "TwoGun has him out"],
  [/^TwoGun board: /, "TwoGun lists him as "],
  [/^TwoGun board's OUT call$/, "TwoGun's injury call"], // the writer says OUT for a call either way
]);

/** A logged reason in plain words. Pure. */
export const whyText = (why) => WHY_WORDS.reduce((t, [re, to]) => t.replace(re, to), String(why ?? ""));

/** The writer as shown. Pure. */
export const byWord = (by) => BY_LABEL[by] ?? String(by ?? "");

const ET_TIME = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" });
const ET_TIME_S = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  hour: "numeric",
  minute: "2-digit",
  second: "2-digit",
});
const ET_DAY = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short" });
/**
 * A line's time in Eastern. A table row's: the weekday and the seconds ("Mon 8:10:42 PM", the week spans days and several lines land inside one minute, so the order reads true); the foot's
 * (`row` false): "6:12 PM". Pure.
 */
export function timeText(iso, row = false) {
  const ms = Date.parse(iso ?? "");
  if (!Number.isFinite(ms)) return "—";
  const t = (row ? ET_TIME_S : ET_TIME).format(ms).replace(/[  ]/g, " ");
  return row ? `${ET_DAY.format(ms)} ${t}` : t;
}

/** The line's own move, to one decimal with its sign ("+0.5", "−1.8"); "—" for anything but a projection, or a missing figure. Pure. */
export function moveText(r) {
  const d = r?.kind === "projection" ? diff(r.from, r.to) : null;
  return d === null ? "—" : d > 0 ? `+${d.toFixed(1)}` : d < 0 ? `−${(-d).toFixed(1)}` : "0.0";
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

/** The words a search looks through for one line: what each column shows and the why. Pure. */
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
    byWord(r.by),
    r.by,
    r.why,
    whyText(r.why),
  ]
    .join(" ")
    .toLowerCase();

/**
 * The change lines a view shows: rows (newest first), then the team filter (a Set of team codes; empty: every team), the By filter (BY_FILTERS key) and the search (every word must be found in the
 * player, team, position, what changed, the values, the writer or the why). Order kept. Pure.
 */
export function filterRows(rows, { q = "", teams = new Set(), by = "all" } = {}) {
  const words = String(q ?? "")
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  return (rows ?? []).filter(
    (r) =>
      (!teams.size || teams.has(r.team)) &&
      (by === "all" || r.by === by) &&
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

/** What the folded Filters row says is narrowing the list: the picked teams and the writer, "" with neither. Pure. */
export const foldWords = (on = new Set(), by = "all") =>
  [...[...on].sort(), ...(by === "all" ? [] : [byWord(by)])].join(" · ");

/** The top bar: search, the phone's Filters row, team chips with logos (All first), the By filter. `open`: the phone's Filters row is open. Pure. */
export function barHtml({ q = "", teams = [], on = new Set(), by = "all", open = false }) {
  const chip = (t) =>
    `<button type="button" class="chip tchip${on.has(t) ? " on" : ""}" data-lgteam="${escapeHtml(t)}" title="Only ${escapeHtml(t)}'s changes (click again to drop)">${logo(t)}${escapeHtml(t)}</button>`;
  const byChip = ([k, label]) =>
    `<button type="button" class="lg-by${by === k ? " on" : ""}" data-lgby="${k}">${label}</button>`;
  return (
    `<div class="lg-bar${open ? " ffopen" : ""}"><input id="lgSearch" class="lg-search" type="search" placeholder="Search player, team or words" value="${escapeHtml(q)}" autocomplete="off" spellcheck="false">` +
    `${FOLD_BUTTON_HTML.replace('aria-expanded="false"', `aria-expanded="${open}"`)}<div class="lg-fold"><div class="lg-teams"><button type="button" class="chip tchip lg-all${on.size ? "" : " on"}" data-lgteam="" title="Every team">All</button>${teams.map(chip).join("")}</div>` +
    `<span class="lg-k">By</span><span class="lg-bys">${BY_FILTERS.map(byChip).join("")}</span></div></div>`
  );
}

/** One line's table row. Pure. */
export function rowHtml(r) {
  const d = dirOf(r),
    mv = moveText(r);
  const name = escapeHtml(r.name ?? r.dk_id);
  const [day, ...clock] = timeText(r.at, true).split(" ");
  const at = clock.length
    ? `${escapeHtml(day)} <span class="lg-clk">${escapeHtml(clock.join(" "))}</span>`
    : escapeHtml(day);
  return (
    `<tr class="lg-${changeSize(r)}" data-id="${escapeHtml(r.dk_id)}"><td class="lg-at">${at}</td>` +
    `<td class="lg-tm">${r.team ? `${logo(r.team)}<b>${escapeHtml(r.team)}</b>` : "—"}</td>` +
    `<td class="lg-nm"><span class="player-name">${name}</span></td><td class="lg-ps">${escapeHtml(r.pos ?? "—")}</td>` +
    `<td class="lg-wh">${escapeHtml(whatWord(r))}</td>` +
    `<td class="lg-fr"><span class="lg-f">${cellHtml(r, r.from)}</span></td>` +
    `<td class="lg-tt"><span class="lg-to ${d}">${cellHtml(r, r.to, "to")}</span></td>` +
    // Only a projection moves by a figure, so any other line's Move is blank.
    `<td class="lg-n lg-mv ${mv === "—" ? "" : d}">${r.kind === "projection" ? escapeHtml(mv) : ""}</td>` +
    // A sync row's reason is always the same sentence, so its Why is left blank.
    `<td class="lg-bw"><span class="lg-tag b-${escapeHtml(r.by)}">${escapeHtml(byWord(r.by))}</span></td>${r.by === "sync" ? `<td class="lg-why"></td>` : `<td class="lg-why" title="${escapeHtml(whyText(r.why))}">${escapeHtml(whyText(r.why))}</td>`}</tr>`
  );
}

/** The table of change lines (at most ROW_CAP). Pure. */
export function tableHtml(rows) {
  if (!rows.length) return `<div class="lg-empty">No change matches.</div>`;
  return (
    `<table class="lg-t"><colgroup><col class="c-at"><col class="c-tm"><col class="c-nm"><col class="c-ps"><col class="c-wh"><col class="c-fr"><col class="c-to"><col class="c-mv"><col class="c-bw"><col class="c-why"></colgroup>` +
    `<thead><tr><th>Time (ET)</th><th>Team</th><th>Player</th><th class="h-ps">Pos</th><th class="h-wh">What changed</th><th>From</th><th>To</th><th class="lg-n">Move</th><th class="h-bw">By</th><th class="h-why">Why</th></tr></thead>` +
    `<tbody>${rows
      .slice(0, ROW_CAP)
      .map((r) => rowHtml(r))
      .join("")}</tbody></table>`
  );
}

const cap = (s) => String(s ?? "").replace(/^./, (c) => c.toUpperCase());
const n1 = (v) => v.toFixed(1);
const pct = (v) => `${Math.round(v * 100)}%`;

/**
 * The foot's lines (G64): rows shown of all, what was not drawn, older lines the answer left out, bad lines with their places, a file that could not be read, when logging began, and the last problem
 * the app kept; then the two explanations (Logged, Highlighted). Pure. data: the route's answer; shown: the rows after the filters.
 */
export function footLines({ shown, data = {} }) {
  const total = data.total ?? 0,
    bad = data.bad ?? 0,
    older = data.older ?? 0,
    retired = data.retired ?? 0;
  const lines = [`${shown} of ${total} change${total === 1 ? "" : "s"} shown.`];
  if (shown > ROW_CAP)
    lines.push(
      `Only the newest ${ROW_CAP} are drawn; ${shown - ROW_CAP} more match. Search or pick a team to see them.`,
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
  else if (data.since)
    lines.push(
      `Logging began ${timeText(data.since)} ET (${new Date(data.since).toLocaleDateString("en-US", { timeZone: "America/New_York", month: "short", day: "numeric" })}): the figures as they stood then are the base.`,
    );
  if (data.problem) lines.push(`${timeText(data.problem.at)} ET: ${cap(data.problem.why)}.`);
  if (Number.isInteger(data.week))
    lines.push(
      `This is the log for ${Number.isInteger(data.season) ? `the ${data.season} season, ` : ""}week ${data.week} only; each week keeps its own.`,
    );
  lines.push(
    "Logged: each change to a player's projection (GPP, and Cash where it differs) of 0.5 DK point or more, every In or Out and every injury status change, by the step that made it (You, News, Pull or Paste; Sync is what changed outside the app's own writes, such as a sync or rebuild).",
  );
  lines.push(
    `Highlighted: a big change (In or Out, or the projection moved ${n1(BIG_POINTS)} points or more, or ${n1(BIG_POINTS_FLOOR)} or more and ${pct(BIG_POINTS_SHARE)} or more of what it was). Muted: a small one (the projection moved under ${n1(SMALL_MOVE)} point).`,
  );
  return lines;
}

/** The foot. The two explanations sit last, apart from the counts. Pure. */
export const footHtml = (lines) =>
  `<div class="lg-foot">${lines.map((l) => `<div>${escapeHtml(l)}</div>`).join("")}</div>`;
