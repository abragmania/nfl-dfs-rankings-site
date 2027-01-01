// The inside of the player card: pure functions from the answer of GET /api/player-card/<id> and the clicked list row to
// HTML. The initials fallback, the colour-scaled rating box, the height and draft text are adapted from NFLDepthCharts
// public/js/panel.js (initials, ratingTier, gradeBoxHtml, heightFromInches, draftLine, bioRowHtml), a read-only copy
// under D6 as amended 2026-10-18; the markup and class names are this app's own. Every figure here is either from
// this app's board row or from NFLDepthCharts, and the source line says which and as of when (router, Data rules).
import { escapeHtml, money, dec1, dec2, pct1, localStamp, textColourFor, logoFor } from "./format.js?v=7e94cf2576";
import { TEAM_BY_ABBR } from "./teams-data.js?v=7e94cf2576";
import { opponentLabel, statusTagsHtml, lineupOutTagHtml, TG_COLUMNS } from "./table.js?v=7e94cf2576";
import { LOCK_ICON, EXCLUDE_ICON } from "./look-row.js?v=7e94cf2576";
import { refusalNoteHtml } from "./limit-box.js?v=7e94cf2576";
import { crossedNoteHtml } from "./limit-cross.js?v=7e94cf2576";
import { gameLogTableHtml } from "./player-card-log.js?v=7e94cf2576";
import { twogunCallsOut } from "./out.js?v=7e94cf2576";
import { bumpStepsOf, bumpPctText } from "./bump-control.js?v=7e94cf2576";

/** A missing figure's place: two plain words, never a bare dash. */
const none = (words = "no number") => `<span class="pc-none">${words}</span>`;

function initialsOf(name) {
  const parts = String(name ?? "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!parts.length) return "?";
  return ((parts[0][0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

/** Team-coloured initials in the headshot's place (no photo on file, or the photo did not load). */
export function initialsBadgeHtml(who) {
  const t = TEAM_BY_ABBR[who?.team];
  const primary = t?.colourPrimary ?? "#333333";
  const text = textColourFor(primary, t?.colourSecondary ?? "#ffffff");
  return `<span class="pc-shot pc-shot-initials" aria-hidden="true" style="background:${escapeHtml(primary)};color:${escapeHtml(text)}">${escapeHtml(initialsOf(who?.name))}</span>`;
}

function headshotHtml(who, headshot) {
  // A defense has no face: its team's logo stands in the circle.
  const logo = who?.pos === "DST" ? logoFor(TEAM_BY_ABBR[who.team]) : null;
  if (logo) return `<img class="pc-shot pc-shot-logo" src="${escapeHtml(logo)}" alt="" width="72" height="72" />`;
  if (!headshot) return initialsBadgeHtml(who);
  return `<img class="pc-shot" src="${escapeHtml(headshot)}" alt="" width="72" height="72" loading="lazy" referrerpolicy="no-referrer" />`;
}

export function heightText(inches) {
  const n = Number(inches);
  return inches == null || !Number.isFinite(n) ? null : `${Math.floor(n / 12)}'${n % 12}"`;
}

export function draftText(draft) {
  if (!draft || draft.year == null) return null;
  const where =
    draft.round != null
      ? `R${draft.round}${draft.pick != null ? ` #${draft.pick}` : ""}`
      : draft.pick != null
        ? `#${draft.pick}`
        : "";
  return where ? `${draft.year} · ${where}` : String(draft.year);
}

export function bioLineHtml(bio, rating = null) {
  const madden = ratingHtml(rating);
  if (!bio) return madden ? `<div class="pc-bio">${madden}</div>` : "";
  const college = bio.college ?? (bio.collegeNote === "international" ? "No college (international)" : null);
  const exp =
    bio.exp == null
      ? null
      : Number.isFinite(Number(bio.exp))
        ? `${Number(bio.exp)} yr${Number(bio.exp) === 1 ? "" : "s"}`
        : String(bio.exp);
  const parts = [
    ["Height", heightText(bio.heightIn)],
    ["Weight", bio.weight != null ? `${bio.weight} lbs` : null],
    ["Age", bio.age != null ? `${bio.age} yo` : null],
    ["College", college],
    ["Experience", exp],
    ["Draft", draftText(bio.draft) === null ? null : `Drafted ${draftText(bio.draft)}`],
  ];
  const held = parts.filter(([, v]) => v != null); // a fact the file does not hold is left out, not marked
  if (!held.length && !madden) return "";
  return `<div class="pc-bio">${held.map(([label, v]) => `<span title="${label}">${escapeHtml(v)}</span>`).join("")}${madden}</div>`;
}

/** The Madden rating (D64) as plain words for the height line: the number, the rank among his position, and on hover which weekly update it is. */
function ratingHtml(rating) {
  if (!rating || rating.current == null) return "";
  const pos = rating.maddenPos === "HB" ? "RB" : (rating.maddenPos ?? ""); // Madden's HB is the RB everywhere else on the card
  const rank = rating.posRank && rating.posCount ? ` (#${rating.posRank} of ${rating.posCount} ${pos})`.trimEnd() : "";
  const week = /week-(\d+)/.exec(rating.iteration ?? "");
  return `<span class="pc-rating" title="Madden ratings, from NFLDepthCharts${week ? `, week ${week[1]} update` : ""}">Madden ${escapeHtml(rating.current)}${escapeHtml(rank)}</span>`;
}

/** A card line's "15:05 ET" as the header writes a time, "3:05 PM ET". The stored form stays 24-hour, because stamps are ordered by it. */
const twelveHour = (text) =>
  String(text).replace(
    /\b(\d{2}):(\d{2}) ET\b/g,
    (_, h, m) => `${Number(h) % 12 || 12}:${m} ${Number(h) >= 12 ? "PM" : "AM"} ET`,
  );

function stampText(iso) {
  const s = localStamp(iso);
  return s ? twelveHour(`${s.monthDay} ${s.clock} ET`) : "an unknown time";
}

const labelOf = (board, id, kind) =>
  (board?.sources ?? []).find((s) => s && s.id === id && s.kind === kind)?.label ?? id;
const fetchedOf = (board, id, kind) =>
  (board?.sources ?? []).find((s) => s && s.id === id && s.kind === kind)?.fetchedAt ?? null;
const sayList = (names) =>
  names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : (names[0] ?? "");

/**
 * One time style on the card, Eastern, "Nov 1 11:52 ET" (format.js localStamp for an ISO stamp; TwoGun's own text "Sun, Nov 1, 11:52 AM ET" is
 * re-read into the same form). null when the stamp is missing or unreadable: the card then says `as-of missing`, never a time the source did not have.
 */
export function whenShort(raw) {
  if (typeof raw !== "string" || raw.trim() === "") return null;
  if (/^\d{4}-\d{2}-\d{2}T/.test(raw)) {
    const s = localStamp(raw);
    return s ? `${s.monthDay} ${s.clock} ET` : null;
  }
  // The text must say Eastern: "8:03 PM CT" is not an ET time, and reading it as one would print a time the source never had.
  const m = /(?:^|,\s*)([A-Z][a-z]{2}) (\d{1,2}),? (\d{1,2}):(\d{2})\s*(AM|PM)\s*ET\b/.exec(raw);
  if (!m) return null;
  const hour = (Number(m[3]) % 12) + (m[5] === "PM" ? 12 : 0);
  return `${m[1]} ${Number(m[2])} ${String(hour).padStart(2, "0")}:${m[4]} ET`;
}

/** The oldest of the stamps as one time, or null when any of them is unknown (a figure is only as dated as its least dated source). ISO stamps sort; TwoGun's text is read the same way. */
function oldestShort(shorts) {
  if (!shorts.length || shorts.some((s) => s === null)) return null;
  return [...shorts].sort((a, b) => shortSortKey(a) - shortSortKey(b))[0];
}

/** A time in whenShort's form ("Nov 3 13:00 ET") as a number that orders times of one week: month, day and clock as printed, in season order (September first), since the stamps of one week never span a year. */
export function shortSortKey(s) {
  const MONTHS = ["Sep", "Oct", "Nov", "Dec", "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug"];
  const [m, d, hm] = s.split(" ");
  return MONTHS.indexOf(m) * 1e6 + Number(d) * 1e4 + Number(hm.replace(":", ""));
}
const asOf = (when, word = "as of") => (when ? `${word} ${when}` : "as-of missing");

/** A source's stamp ({ asOf, asOfFrom } or null) as the one time style: null (as-of missing) for no stamp, an unreadable one, or the board's own build time, which no source ever had. */
const stampWhen = (s) => (s && s.asOfFrom !== "board built" ? whenShort(s.asOf) : null);

/**
 * The words after a figure's name for ONE figure: `ids` are the sources that made it (row.srcUsed: select.js classicRow, select-showdown.js), null for a board that did not record them.
 * `nameOf(id)` and `stampOf(id)` ({ asOf, asOfFrom } or null) say who and when for each; `own` words TwoGun's stamp "updated" (ownership) rather than "board updated".
 * Any source with no stamp makes the whole figure `as-of missing`.
 */
function figureLineOf(what, ids, { nameOf, stampOf, own = false }) {
  if (ids === null) return `${what}: sources not recorded on this board`;
  if (ids.length === 0) return `${what}: no source`;
  const stamps = ids.map(stampOf);
  const whens = stamps.map(stampWhen);
  const fileTime = (s) => s?.asOfFrom === "file time";
  if (ids.length === 1 && ids[0] === "twogun")
    return `${what}: TwoGun, ${asOf(whens[0], fileTime(stamps[0]) ? "file saved" : own ? "updated" : "board updated")}`;
  if (ids.length === 1)
    return `${what}: ${nameOf(ids[0])}, ${asOf(whens[0], fileTime(stamps[0]) ? "file saved" : "as of")}`;
  return `${what}: a blend of ${sayList(ids.map(nameOf))}, ${asOf(oldestShort(whens))}`;
}

/** A classic row's line: names from board.sources, stamps from each card's pull and TwoGun's own posted times (board.mode.twogun, or the man's own on row.tg when his game had started at the pull). */
function classicFigureLine(what, ids, board, kind, tg = null) {
  const twogun = board?.mode?.twogun;
  return figureLineOf(what, ids, {
    own: kind === "ownership",
    nameOf: (id) => (id === "twogun" ? "TwoGun" : labelOf(board, id, kind)),
    stampOf: (id) => ({
      asOf:
        id === "twogun"
          ? kind === "ownership"
            ? (tg?.ownershipFiledEt ?? twogun?.ownershipUpdated)
            : (tg?.boardFiledEt ?? twogun?.boardUpdated)
          : fetchedOf(board, id, kind),
      asOfFrom: null,
    }),
  });
}

/** A Showdown man's line: projection names from the cards (a kicker's from his kicker card), ownership names from the week's ownership files, each source's stamp from board.figures.stamps (board-view.js boardFigures). */
function showdownFigureLine(what, ids, board, half) {
  const own = half === "ownership";
  const projCard = (id) =>
    (board?.sources ?? []).find((s) => s && s.kind === "projection" && s.id === id) ??
    (board?.sources ?? []).find((s) => s && s.kind === "kicker" && s.sourceId === id);
  const file = (id) => (board?.ownershipSources ?? []).find((s) => s && s.id === id);
  return figureLineOf(what, ids, {
    own,
    nameOf: (id) =>
      id === "twogun"
        ? "TwoGun"
        : String((own ? file(id)?.label : projCard(id)?.label) ?? id).replace(/\s*\(our estimate\)\s*$/, ""),
    stampOf: (id) => board?.figures?.stamps?.[half]?.[id] ?? null,
  });
}

/** `Projection: set to 0: listed out by <the injury source>` for a man the board zeroed (listed out) whose figure was not 0 before: no source gave him 0 (sidelined.js zeroOutRows). A published 0 (before === 0) is not this. null otherwise. */
function zeroedLine(row) {
  const before = row?.override?.proj ?? row?.projBase;
  if (!(row?.proj === 0 && before !== 0)) return null;
  const by = twogunCallsOut(row) ? "TwoGun" : (row.injury?.source ?? (row.src?.status === "twogun" ? "TwoGun" : null));
  return `Projection: set to 0: listed out${by ? ` by ${by}` : ""}`;
}

/**
 * Where the clicked row's Proj and Own really come from (optimizer standard A8): a classic row names only the sources that made THIS figure
 * (row.srcUsed, set by select.js classicRow and the site's re-blend; projBySource and ownBySource hold every source's number, ticked or not, and are never read); a
 * figure that is missing reads `no source`; a bump and a typed number are named; a man the board zeroed reads `set to 0: listed out by <the injury source>`. A Showdown row does
 * the same from row.srcUsed { proj, ownFlex, ownCpt } (select-showdown.js), each source dated by board.figures.stamps. Any unknown stamp, a time that is not Eastern, or the
 * board's own build time reads `as-of missing`. Returns { sal, proj, own } as plain text, one short line each (a Showdown row also ownCpt).
 */
export function figureSources(row, board) {
  const showdown = row?.cptSalary !== undefined && row?.ownFlex !== undefined;
  const sal = `Salary: the DraftKings salary file, ${asOf(whenShort(board?.slate?.uploadedAt), "uploaded")}.`;
  const bump = bumpStepsOf(row);
  // What follows a figure's line: a typed number replaces the sources' (named), and a bump scales whichever figure is shown, but only a figure that exists (a bump on a man with no Proj moves nothing).
  const typed = (v) => (v != null ? " Your typed number replaces it." : "");
  const bumped = typeof row?.proj === "number" && bump ? ` Bumped ${bumpPctText(bump)}.` : "";
  const used = row?.srcUsed ?? null;
  const zeroed = zeroedLine(row);
  // A man the board zeroed (listed out) is not credited to the sources that gave him a number: nothing said 0 but the injury report, and a bump or a typed number moved nothing.
  const projWith = (line) =>
    zeroed
      ? `${zeroed}.`
      : `${row?.proj == null && row?.override?.proj == null ? "Projection: no source" : line()}.${typed(row?.override?.proj)}${bumped}`;
  if (showdown) {
    const ownWith = (value, typedValue, ids) =>
      `${value == null && typedValue == null ? "Ownership: no source" : showdownFigureLine("Ownership", ids, board, "ownership")}.${typed(typedValue)}`;
    return {
      sal,
      proj: projWith(() => showdownFigureLine("Projection", used ? (used.proj ?? null) : null, board, "projection")),
      own: ownWith(row.ownFlex, row.override?.own, used ? (used.ownFlex ?? null) : null),
      ownCpt: ownWith(row.ownCpt, row.override?.ownCpt, used ? (used.ownCpt ?? null) : null),
    };
  }
  const own =
    row?.own == null && row?.override?.own == null
      ? "Ownership: no source"
      : classicFigureLine("Ownership", used ? (used.own ?? null) : null, board, "ownership", row?.tg);
  return {
    sal,
    proj: projWith(() =>
      classicFigureLine("Projection", used ? (used.proj ?? null) : null, board, "projection", row?.tg),
    ),
    own: `${own}.${typed(row?.override?.own)}`,
  };
}

const isShowdownRow = (row) => row?.cptSalary !== undefined && row?.ownFlex !== undefined;

const cell = (label, value, title = "") =>
  `<div class="pc-fig"${title ? ` title="${escapeHtml(twelveHour(title))}"` : ""}><span class="pc-fig-label">${label}</span><span class="pc-fig-value">${value}</span></div>`;

const numText = (v, text) => (typeof v === "number" && Number.isFinite(v) ? text(v) : none());
const salText = (v) => (v == null || Number.isNaN(v) ? none() : money(v));
const valueCell = (row) => cell("Val", numText(row.value, dec2), "Val: projection per $1,000 of salary");

/** A classic row's TwoGun figures as the pool prints them; a figure the board does not hold reads `no number`, never 0. */
function extraFigures(row) {
  return TG_COLUMNS.map((c) =>
    cell(c.key === "tgMed" ? "Median" : c.label, numText(row.tg?.[c.field], dec1), c.title),
  ).join("");
}

const tenth = (v) => numText(v, (n) => String(Math.round(n * 10) / 10));
const spreadText = (v) => (v > 0 ? `+${tenth(v)}` : v === 0 ? "pk" : tenth(v));

/**
 * The clicked row's figures. The four Adam decides from come first and largest (design review C1): Proj, Sal, Val and Own. A Showdown man has
 * them as two blocks side by side, FLEX and Captain, in one order, so the two read straight across (C3). Under them, smaller: the team total
 * and spread, then on classic Median, Nuke, 3x% and 4x%.
 */
function figuresHtml(row, src) {
  const showdown = isShowdownRow(row);
  const own = showdown ? row.ownFlex : row.own;
  const lead = [
    cell("Proj", row.proj == null ? none("no proj") : dec1(row.proj), row.projNote || src.proj),
    cell("Sal", salText(row.salary), src.sal), // optimizer standard D1: Sal, Proj, Own; the Captain seat's wear CPT
    showdown ? "" : valueCell(row),
    cell("Own", pct1(own) ?? none(), own == null ? "No source has published ownership for him" : src.own),
  ].join("");
  const captain = showdown
    ? `<div class="pc-lead pc-lead-cpt">${[
        cell(
          "CPT Proj",
          row.cptProj == null ? none("no proj") : dec1(row.cptProj),
          `Captain: 1.5x his projection. ${src.proj}`,
        ),
        cell("CPT Sal", salText(row.cptSalary), src.sal),
        row.ownCpt != null ? cell("CPT Own", pct1(row.ownCpt), `Captain ownership. ${src.ownCpt}`) : "",
      ].join("")}</div>`
    : "";
  const more = [
    cell("Team total", tenth(row.impliedTotal)),
    cell("Spread", numText(row.spread, spreadText)),
    showdown ? valueCell(row) : extraFigures(row),
  ].join("");
  return `<div class="pc-leads"><div class="pc-lead">${lead}</div>${captain}</div><div class="pc-strip">${more}</div>`;
}

/** Out, Questionable or another tag beside his name, its source on hover; nothing for a man with none. */
function statusHtml(row) {
  const tag = lineOutTagOrStatus(row);
  if (!tag) return "";
  const from = row.injury?.source ?? (row.src?.status === "twogun" ? "TwoGun" : "a source the board does not name");
  return ` <span class="pc-status" title="${escapeHtml(`Injury status from ${from}`)}">${tag}</span>`;
}

/** Each shown figure's real source and as-of (figureSources), one line each. */
function stampsHtml(row, src) {
  const showdown = isShowdownRow(row);
  // A Showdown man whose Captain ownership is shown and says something else than his FLEX ownership gets both, named; otherwise one Ownership line.
  const cptShown = showdown && row.ownCpt != null && src.ownCpt !== src.own;
  const lines = cptShown
    ? [
        src.sal,
        src.proj,
        src.own.replace(/^Ownership/, "FLEX ownership"),
        src.ownCpt.replace(/^Ownership/, "Captain ownership"),
      ]
    : [src.sal, src.proj, src.own];
  return `<div class="pc-strip-source">${lines
    .filter(Boolean)
    .map((line) => escapeHtml(twelveHour(line)))
    .join("<br>")}</div>`;
}

/** The figures with their stamps under them (the card itself puts the stamps at its foot). */
export function stripHtml(row, asOf = null, board = null) {
  if (!row) return "";
  const src = figureSources(row, board); // asOf (the board's build time) is no longer a stand-in for a source's own time
  return `${figuresHtml(row, src)}
    ${stampsHtml(row, src)}`;
}

/** The note the injury report holds on him, as written, with who and when; "" when he has none. */
export function newsHtml(row) {
  const note = String(row?.injury?.comment ?? "").trim();
  if (!note) return "";
  const from = row.injury.source === "ESPN injuries" ? "ESPN" : (row.injury.source ?? "unnamed source");
  const when = twelveHour(whenShort(row.injury.date) ?? "date missing");
  return `<div class="pc-note pc-news"><span class="pc-news-src">${escapeHtml(from)} note, ${escapeHtml(when)}</span> ${escapeHtml(note)}</div>`;
}

/**
 * Lock, Exclude, Min % and Max %, the pool row's own state; "" when the card has none. `c` is the classic list's read
 * (player-card-controls.js) or a Showdown's (showdown/card-controls.js), whose `seats` draw one line each for FLEX and Captain.
 */
export function controlsHtml(c) {
  if (!c) return "";
  const id = escapeHtml(c.id);
  const line = (s, seat) => {
    const seatAttr = seat ? ` data-card-seat="${seat}"` : "";
    const button = (act, on, label, icon, disabled, title) =>
      `<button type="button" class="pc-ctl pc-ctl-${act}${on ? " on" : ""}" data-card-act="${act}"${seatAttr} aria-pressed="${on}"${title ? ` title="${title}"` : ""}${disabled ? " disabled" : ""}>${icon}<span>${label}</span></button>`;
    // Which lineups this Lock reaches: the Optimizer's mode on screen, never the Cash ranks tab's when that mode is GPP.
    const builds = `every ${c.mode === "cash" ? "cash" : "GPP"} lineup${seat ? ` at ${seat === "cpt" ? "Captain" : "FLEX"}` : ""}`;
    const lockTitle = s.locked ? `Locked into ${builds}. Click to unlock him` : `Locks him into ${builds}`;
    // A box wears its pool row box's own attributes, so a refused text is one refusal in both places.
    const box = (field, label, text) => {
      const poolField = `${seat}${field === "min" ? "Min" : "Max"}`;
      const selector = seat ? `[data-sd-cap="${poolField}"][data-id="${c.id}"]` : `[data-player-${field}="${c.id}"]`;
      const own = seat ? `data-sd-cap="${poolField}" data-id="${id}"` : `data-player-${field}="${id}"`;
      const bad = Number.isNaN(c.parse(text));
      return `<label class="pc-limit-cell">${label} <input type="text" inputmode="decimal" maxlength="5" class="pc-limit${bad ? " invalid" : ""}" data-card-limit="${field}"${seatAttr} ${own} value="${escapeHtml(text)}" />${refusalNoteHtml(selector)}</label>`;
    };
    const limits = s.showLimits
      ? `${box("min", "Min %", s.min)}${box("max", "Max %", s.max)}<span class="pc-limit-note">${(s.held ?? s.locked) ? "" : crossedNoteHtml(s.min, s.max, c.parse)}</span>`
      : "";
    const name = seat ? `<span class="pc-ctl-seat">${s.label}</span>` : "";
    // `Add to a rule` is the man's, not a seat's: on a Showdown it stands on the first line only, and the other line holds its place unseen so the boxes line up.
    const rule =
      c.rule && (!seat || seat === c.seats[0].kind)
        ? `<button type="button" class="pc-ctl pc-ctl-rule${c.rule.on ? " on" : ""}" data-card-act="rule" aria-pressed="${c.rule.on}" title="${c.rule.on ? "In the rule. Click to take him out" : "Add to a rule"}"><span>Add to a rule</span></button>`
        : c.rule
          ? `<span class="pc-ctl pc-ctl-ghost" aria-hidden="true">Add to a rule</span>`
          : "";
    return `${name}${button("lock", s.locked, s.locked ? "Locked" : "Lock", LOCK_ICON, s.lockOff ?? s.excluded, lockTitle)}${button("exclude", s.excluded, s.excluded ? "Excluded" : "Exclude", EXCLUDE_ICON, s.excludeOff)}${rule}${limits}`;
  };
  const message = c.message ? `<span class="pc-ctl-msg" role="status">${escapeHtml(c.message)}</span>` : "";
  // Where `Add to a rule` put him, and the way back out.
  const added = c.rule?.on
    ? `<div class="pc-controls pc-rule-note" role="status"><span title="In the rule form (Build settings, Lineup rules) as ${c.rule.tested ? "the &quot;If&quot; player" : "a player to raise or cut"}. It becomes a rule when you press Raise or Cut there.">${c.rule.tested ? 'Added as the "If" player' : "Added to the rule form"}: press Raise or Cut in Build settings.</span> <button type="button" class="pc-ctl" data-card-act="rule">Take him out</button></div>`
    : "";
  if (!c.seats) return `<div class="pc-controls">${line(c, "")}${message}</div>${added}`;
  return `${c.seats.map((s) => `<div class="pc-controls">${line(s, s.kind)}</div>`).join("")}${message ? `<div class="pc-controls">${message}</div>` : ""}${added}`;
}

/** A Showdown row with its game's line (board.game, as the game tile shows it), for the matchup block; a missing figure stays missing. */
function withGameLine(row, game) {
  const spread = typeof game?.spread === "number" ? game.spread : null;
  const favorite = game?.favorite ?? null;
  return {
    ...row,
    total: game?.total ?? null,
    impliedTotal: game?.implied?.[row.team] ?? null,
    spread: spread === null || !favorite ? spread : favorite === row.team ? -Math.abs(spread) : Math.abs(spread),
  };
}

/** This week's matchup for a row: the board's opponent and line, and what his opponent's defense has allowed his position (`m`: server/playercard/matchup.js). A missing figure says so in words. */
export function matchupHtml(row, m) {
  if (!row) return "";
  const figs = [
    cell("Opp", escapeHtml(opponentLabel(row)) || none("no opponent")),
    cell("Game total", tenth(row.total)),
  ];
  if (m && !m.missing) {
    figs.push(
      cell(`DK pts a game ${escapeHtml(m.opp)} allows ${escapeHtml(m.pos)}`, tenth(m.ptsPerGame)),
      cell(
        "Rank (1 = most allowed)",
        m.rank == null ? none("no rank") : `${escapeHtml(m.rank)} of ${escapeHtml(m.teams)}`,
        "Raw, not opponent-adjusted",
      ),
    );
  }
  const week = m?.week != null ? `Week ${escapeHtml(m.week)} matchup` : "Matchup";
  const source = m && !m.missing ? `<span class="pc-src">Stats through week ${escapeHtml(m.throughWeek)}</span>` : "";
  // The server names the computer the file is missing from; the card says only what is missing.
  const missing = m?.missing?.replace(
    /^No week (\d+) matchup stats on this machine\.$/,
    "No matchup stats for week $1",
  );
  const why = missing ? `<div class="pc-empty">${escapeHtml(missing)}</div>` : "";
  return `<section class="pc-matchup"><h3 class="pc-matchup-title">${week} ${source}</h3><div class="pc-strip">${figs.join("")}</div>${why}</section>`;
}

/** The sources of everything on the card, folded into one line at its foot; a saved copy that could not be refreshed is marked on that line, so folding hides no stale figure. */
function sourcesHtml(line, stamps) {
  if (!line && !stamps) return "";
  const stale = line.includes("pc-stale") ? ` <span class="pc-stale">saved copy, not refreshed</span>` : "";
  return `<details class="pc-sources"><summary>Sources${stale}</summary>${line}${stamps}</details>`;
}

const lineOutTagOrStatus = (row) => lineupOutTagHtml(row) || statusTagsHtml(row);

/** "Source: NFLDepthCharts team file as of ..., game log as of ..." with the stale marker and the link to his page there. */
export function sourceLineHtml(data, stale = []) {
  const s = data?.source;
  if (!s) return `<div class="pc-source">Source: NFLDepthCharts.</div>`;
  const staleMark = (flag, words = "saved copy, not refreshed") =>
    flag
      ? ` <span class="pc-stale" title="NFLDepthCharts could not be reached, so the last saved copy is shown">${words}</span>`
      : "";
  // Two saved copies are said once, naming both.
  const both = Boolean(s.teamFile?.stale && s.gamelog?.stale);
  const team = s.teamFile
    ? `team file as of ${escapeHtml(stampText(s.teamFile.asOf))}${staleMark(s.teamFile.stale && !both)}`
    : "team file not available"; // G68
  const log = s.gamelog
    ? `, game log as of ${escapeHtml(stampText(s.gamelog.asOf))}${staleMark(s.gamelog.stale && !both)}`
    : "";
  const link = s.link
    ? ` <a class="pc-link" href="${escapeHtml(s.link)}" target="_blank" rel="noopener noreferrer">His page there</a>`
    : "";
  return `<div class="pc-source">Source: NFLDepthCharts ${team}${log}.${staleMark(both, "team file and game log: saved copy, not refreshed")}${link}</div>`;
}

function headHtml(who, row, data) {
  const player = data?.found ? data.player : null;
  const t = TEAM_BY_ABBR[who.team];
  const logo = logoFor(t);
  const number = player?.number ? `<span class="pc-num">#${escapeHtml(player.number)}</span>` : "";
  const matchup = row ? opponentLabel(row) : "";
  const tier =
    player?.matchTier === "B"
      ? `<span class="pc-tier" title="${escapeHtml(`NFLDepthCharts lists him as ${player.ndcName ?? "a similar name"}; matched on last name and a first-name nickname`)}">matched by last name</span>`
      : "";
  const subParts = [
    who.team
      ? `${logo ? `<img class="pc-logo" src="${escapeHtml(logo)}" alt="" width="18" height="18" />` : ""}${escapeHtml(who.team)}`
      : "",
    who.pos ? escapeHtml(who.pos) : "",
    matchup ? escapeHtml(matchup) : "",
    tier,
  ].filter(Boolean);
  return `<header class="pc-head">
    ${headshotHtml(who, player?.headshot ?? null)}
    <div class="pc-id">
      <h2 class="pc-name-title" id="pc-title">${escapeHtml(who.name)} ${number}${row ? statusHtml(row) : ""}</h2>
      <div class="pc-sub">${subParts.join('<span class="pc-dot">·</span>')}</div>
    </div>
  </header>`;
}

/**
 * The whole card. `ctx` = { who: {id, name, team, pos}, row (the clicked list row or null), state: "loading" | "error" |
 * "ready", data (the route's answer), message (for "error"), asOf (the board's generatedAt), controls (controlsHtml) }.
 */
export function cardHtml(ctx) {
  const { who, row, state, data } = ctx;
  const src = row ? figureSources(row, ctx.board ?? null) : null;
  const lined = row && isShowdownRow(row) ? withGameLine(row, ctx.board?.game) : row;
  // The figures and the Lock / Exclude row are one block, which a tablet keeps in view while the log scrolls (player-card.css).
  const pin = `${row ? figuresHtml(lined, src) : ""}${controlsHtml(ctx.controls)}`;
  const top = `${headHtml(who, row, state === "ready" ? data : null)}${pin ? `<div class="pc-pin">${pin}</div>` : ""}${newsHtml(row)}`;
  const stamps = row ? stampsHtml(row, src) : ""; // the figures' source stamps sit at the card's foot
  if (state === "loading")
    return `${top}<div class="pc-note" role="status">Loading his page from NFLDepthCharts…</div>${sourcesHtml("", stamps)}`;
  if (state === "error")
    return `${top}<div class="pc-note pc-note-error" role="alert">${escapeHtml(ctx.message ?? "The player card could not be loaded.")}</div>${sourcesHtml("", stamps)}`;
  const matchup = matchupHtml(lined, data.matchup);
  if (!data.found)
    return `${top}<div class="${who.pos === "DST" ? "pc-empty" : "pc-note"}">${escapeHtml(data.message ?? "No player card.")}</div>${matchup}${sourcesHtml(data.source ? sourceLineHtml(data) : "", stamps)}`;
  const log = data.gameLog
    ? `<section class="pc-log"><h3 class="pc-log-title">${escapeHtml(data.gameLog.season)} game log <span class="pc-src">NFLDepthCharts</span></h3><div class="pc-log-wrap">${gameLogTableHtml(data.gameLog)}</div></section>`
    : `<div class="pc-note pc-note-error">${escapeHtml(data.gameLogMissing ?? "The game log is not available.")}</div>`;
  return `${top}${matchup}${log}${bioLineHtml(data.player.bio, data.player.rating)}${sourcesHtml(sourceLineHtml(data), stamps)}`;
}
