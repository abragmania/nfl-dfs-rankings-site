// "Data as of" (Adam 2:48 PM 11-11, PROJECT.md Part 4 item 5, item 7): where the board's provenance lives, at the top of the Sources page, classic and Showdown, app and
// site: the four stamps (Board, Injuries, Pulled, Lock) as a short table, then the Own coverage and the injury report's counts as terse lines (nothing dropped, G62). The
// main views carry at most one short line, and only when a feed is stale or missing ("Injuries: saved copy"). Pure: html and text builders only.
import { escapeHtml } from "./format.js?v=45c36b633e";
import { boardStamps } from "./stamps.js?v=45c36b633e";
import { sourceName } from "./source-labels.js?v=45c36b633e";

/** Classic Own coverage in one line (D29: published DraftKings numbers or blank, never an estimate). `rows`: the slate on screen's rows. */
export function ownCoverageLine(rows) {
  const list = rows ?? [];
  const published = list.filter((r) => r.ownKind === "quoted").length;
  return published === 0
    ? "Own: no published DraftKings numbers yet; blank until there are."
    : `Own: published DraftKings numbers for ${published} of ${list.length} players; the rest blank.`;
}

/** G65: the board's self-check failures (one plain line each), then its counts of what it set aside, for the Notes card at the foot of the Sources page (never the main view); [] when the board passes or carries none. */
export function selfCheckLines(board) {
  const failures = Array.isArray(board?.selfCheck?.failures) ? board.selfCheck.failures.map((f) => f?.line) : [];
  const notes = Array.isArray(board?.selfCheck?.notes) ? board.selfCheck.notes : [];
  return [...failures, ...notes]
    .map((l) =>
      String(l ?? "")
        .replace(/^Self-check: /, "")
        .replace(/^./, (c) => c.toUpperCase()),
    )
    .filter(Boolean);
}

/** The stale-source alarm (server/sources/freshness.js): one line per source past its window or with no copy this week, for the Notes card; [] when none. A check that could not run says so. */
export function sourceAlarmLines(board) {
  const a = board?.sourceAlarm;
  const items = Array.isArray(a?.items) ? a.items.map((i) => i?.line) : [];
  return [...items, a?.failed].map((l) => String(l ?? "")).filter(Boolean);
}

const ALARM_LINE = /^(Stale source|No copy this week): /;

// The Notes lines that only count something: nothing to do about them, so they fold behind one line. Listed by their wording, so a line not named here stays in view.
const COUNT_LINES = [
  /^TwoGun covers \d+ players;/,
  /^Own: published DraftKings numbers for \d+ of \d+ players/,
  /injury report: \d+ entries not used \(/,
  /^TwoGun's own file puts the ceiling below the projection for \d+ /,
];
// A failed, stale or missing source is never folded, whatever else its line says.
const NEVER_FOLD = /saved|stale|failed|unavailable|could not|no copy|missing|out of date/i;
const isCount = (l) => !NEVER_FOLD.test(l) && COUNT_LINES.some((re) => re.test(l));

// The injury note's stale sentences in a few words (lead 3:10 PM 11-11): the board's own wording is matched, and anything else is kept as written.
const SHORTER = [
  [
    /^ESPN injury report is a saved copy because the live fetch failed\b.*$/,
    "Injuries: saved copy (live fetch failed).",
  ],
  [
    /^ESPN injury report unavailable: injury statuses are from a saved Sleeper copy\b.*$/,
    "Injuries: saved Sleeper copy (ESPN unavailable).",
  ],
  [
    /^ESPN injury report unavailable: injury statuses are from Sleeper\b.*$/,
    "Injuries: from Sleeper (ESPN unavailable).",
  ],
];

/** A note of several sentences as one line each (the board's injury note), so nothing reads as a paragraph; a stale sentence in a few words.
 *  A sentence ends at ". " before a capital, never after a word of one or two letters (an initial or abbreviation: "A. J. Brown", "Amon-Ra St. Brown", "Jr."). */
export function noteLines(text) {
  return String(text ?? "")
    .split(/(?<!\b[A-Za-z]{1,2}\.)(?<=\.)\s+(?=[A-Z])/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => SHORTER.reduce((t, [re, short]) => (re.test(t) ? short : t), s))
    .map((s) => s.replaceAll("with a designation (no match)", "with an injury tag but no matching player"));
}

/** "Nov 11 14:46 ET" as the app writes times elsewhere: "Nov 11, 2:46 PM ET". Any other text is kept. */
export function clock12(text) {
  return String(text ?? "").replace(
    /^([A-Z][a-z]{2} \d{1,2}) (\d{1,2}):(\d{2}) ET/,
    (m, day, h, mm) => `${day}, ${Number(h) % 12 || 12}:${mm} ${Number(h) < 12 ? "AM" : "PM"} ET`,
  );
}

/** The Showdown header's old chips in one line: which sources serve a saved copy ("Saved copies: 8 (Sleeper, CBS, …)"); "" when none. */
export function savedCopiesLine(board) {
  const ids = Array.isArray(board?.stale) ? board.stale : [];
  if (!ids.length) return "";
  const label = (id) => sourceName(id, (board.sources ?? []).find((s) => s?.id === id)?.label);
  return `Saved copies: ${ids.length} (${[...new Set(ids.map(label))].join(", ")}).`;
}

/** The block: the stamps as label | time rows (a stamp's hover keeps its long reading), then `lines` one per row. `games`: the slate on screen's games (classic). */
export function dataAsOfHtml(board, { games = null, lines = [] } = {}) {
  if (!board) return "";
  const stamps = boardStamps(board, { games });
  const rows = stamps
    .map(
      (s) =>
        `<tr${s.missing ? ` class="stamp-missing"` : ""} title="${escapeHtml(s.title)}"><th>${escapeHtml(s.label)}</th><td>${escapeHtml(clock12(s.text))}</td></tr>`,
    )
    .join("");
  const all = lines.flatMap(noteLines);
  const list = (ls) =>
    ls.length
      ? `<ul class="sp-asof-notes">${ls.map((l) => `<li${ALARM_LINE.test(l) ? ` class="sp-alarm"` : ""}>${escapeHtml(l)}</li>`).join("")}</ul>`
      : "";
  const counts = all.filter(isCount);
  const fold = counts.length
    ? `<details class="sp-notes-more"><summary>${counts.length} count${counts.length === 1 ? "" : "s"}</summary>${list(counts)}</details>`
    : "";
  const notes = `${list(all.filter((l) => !isCount(l)))}${fold}`;
  // The notes stay closed; the stale and missing sources in them are counted on the closed line, so none is hidden.
  const alarms = all.filter((l) => ALARM_LINE.test(l)).length;
  // Mock B (Adam 12:44 PM 11-12): two cards in the page's bottom row, the stamps and the notes (counts, coverage, injury lines).
  return `<section class="sp-asof" aria-label="Data as of"><div class="sp-ch"><h3 class="sp-asof-title">Data as of</h3></div><table class="sp-asof-stamps"><tbody>${rows}</tbody></table></section>${notes ? `<details class="sp-notes"><summary class="sp-ch"><h3 class="sp-asof-title">Notes</h3>${alarms ? `<span class="sp-alarm">${alarms} to check</span>` : ""}</summary>${notes}</details>` : ""}`;
}

const STALE_WORDS = Object.freeze({
  Injuries: { saved: "Injury report is from an earlier pull", missing: "Injury report: missing" },
  Pulled: { saved: "Projections are from an earlier pull", missing: "Projections: missing" },
});

/** The main view's one short line: the injury report or the figures' pull when it is a saved copy or missing, else "". */
export function staleLineText(board, { games = null } = {}) {
  if (!board) return "";
  return boardStamps(board, { games })
    .filter((s) => (s.label === "Injuries" || s.label === "Pulled") && (s.missing || /saved copy/.test(s.text)))
    .map((s) => STALE_WORDS[s.label][s.missing ? "missing" : "saved"])
    .join(" · ");
}

const NEWER_WARNING = "Newer projections are available";

/** The line without its saved-projections words when the header already says newer ones are waiting: one message, not two. */
export function withoutSaid(banner, warning) {
  if (!banner || !String(warning ?? "").startsWith(NEWER_WARNING)) return banner;
  return banner
    .split(" · ")
    .filter((part) => part !== STALE_WORDS.Pulled.saved)
    .join(" · ");
}

/** An upright phone's one notice line: the main view's stale line with the header's TwoGun warning, when both apply. */
export function oneNoticeText(banner, warning) {
  if (!banner || !warning) return banner;
  const saved = STALE_WORDS.Pulled.saved;
  if (warning.startsWith(NEWER_WARNING) && banner.includes(saved))
    return banner.replace(saved, "Newer projections are available: press Pull now");
  return `${warning} · ${banner}`;
}
