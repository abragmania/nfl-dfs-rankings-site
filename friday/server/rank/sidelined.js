// Who is not expected to play. Pure (no node modules), so the Optimizer's engine (server/lineup/multi.js and
// dk-entries.js) can also run in a browser on the public site (DECISIONS.md D69; tools/publish.mjs copies the engine).
// value.js re-exports both functions, so every other caller is unchanged.

/** THE switch for Doubtful (Adam's ruling, 12-24: a Doubtful man is in, marked Doubtful, not hidden). False: Doubtful is a word that announces him back
 *  and never hides him. Flip to true and Doubtful counts as Out everywhere (isSidelined, the hold decision). The only place this is set. */
export const DOUBTFUL_IS_OUT = false;

// Not expected to play. "Questionable" is deliberately absent; "Doubtful" only by the switch above. "Reserve" is nflverse's roster word for a reserve list.
const SIDELINED = new Set([
  "OUT",
  "O",
  "INACTIVE",
  "IR",
  "INJURED RESERVE",
  ...(DOUBTFUL_IS_OUT ? ["DOUBTFUL", "D"] : []),
  "SUSPENDED",
  "SUSP",
  "SUSPENSION",
  "PUP",
  "PHYSICALLY UNABLE TO PERFORM",
  "NFI",
  "NON-FOOTBALL INJURY",
  "RESERVE",
]);

/** True when a status string means the player is not expected to play. Null or blank is never sidelined. */
export function isSidelined(status) {
  if (status === null || status === undefined) return false;
  return SIDELINED.has(String(status).trim().toUpperCase());
}

export function injuryReportState(card) {
  if (!card) return "missing";
  const status = String(card.status ?? "")
    .trim()
    .toLowerCase();
  const hasRecords = Number(card.recordCount) > 0;
  if (!hasRecords) return "missing";
  if (status === "stale") return "stale";
  if (status === "live" || status === "ok") return "ok";
  return "missing";
}

/** R82, G68: the injury report is judged per feed. `source` is the lead feed (ESPN while its live or saved entries exist, else Sleeper) and `state` that feed's own
 *  state; `parts` keeps both feeds' states, because ESPN's saved entries stand until ESPN is read again and Sleeper fills only the men ESPN has no word on
 *  (the board does the per-man merge). `ages`: { espn, sleeper } age sentences of a saved copy, carried for the note. */
export function pickInjuryReport(espnState, sleeperState, ages = {}) {
  const parts = { espn: espnState ?? "missing", sleeper: sleeperState ?? "missing" };
  const ageFor = (which) => (typeof ages?.[which] === "string" && ages[which] ? { [`${which}Age`]: ages[which] } : {});
  if (espnState === "ok")
    return { state: "ok", source: "ESPN injuries", parts, ...(sleeperState === "stale" ? ageFor("sleeper") : {}) };
  if (espnState === "stale")
    return { state: "stale", source: "ESPN injuries", parts, ...ageFor("espn"), ...ageFor("sleeper") };
  if (sleeperState === "ok") return { state: "ok", source: "Sleeper", parts };
  if (sleeperState === "stale") return { state: "stale", source: "Sleeper", parts, ...ageFor("sleeper") };
  return { state: "missing", source: null, parts };
}

// Sleeper's entries carry no date, so no game-day inactive can be read from them; its Out, Inactive and list words hide a man (statusHold) and its Questionable is a flag.
const SLEEPER_WORDS = "its Out and Inactive hide a man and its Questionable is a flag";
const SLEEPER_FLAG_NOTE =
  " Game-day inactives cannot be read; Sleeper's Out and Inactive hide a man and its Questionable is a flag.";

export function injuryReportNote({ state, source, parts = null, espnAge = null, sleeperAge = null }) {
  if (state === "missing")
    return "ESPN injury report and the Sleeper backup unavailable: injury status unknown, so no one is shown as healthy.";
  if (source === "Sleeper") {
    return (
      (state === "ok"
        ? "ESPN injury report unavailable: injury statuses are from Sleeper."
        : `ESPN injury report unavailable: injury statuses are from a saved Sleeper copy${sleeperAge ? ` (${sleeperAge})` : ""} and may be out of date.`) +
      SLEEPER_FLAG_NOTE
    );
  }
  // G68: ESPN's saved entries stand (with when they were saved) until ESPN is read again; Sleeper's part is named on its own, a saved Sleeper copy even beside a live ESPN.
  const sleeper =
    parts?.sleeper === "ok"
      ? "Sleeper fills only the men ESPN has no word on"
      : parts?.sleeper === "stale"
        ? `Sleeper fills only the men ESPN has no word on (from a saved Sleeper copy${sleeperAge ? `, ${sleeperAge}` : ""})`
        : null;
  if (state !== "stale") return parts?.sleeper === "stale" ? `${sleeper}; ${SLEEPER_WORDS}.` : null;
  const espn = `ESPN injury report is a saved copy${espnAge ? ` (${espnAge})` : ""} because the live fetch failed: injury statuses may be out of date.`;
  return sleeper ? `${espn} ${sleeper}; ${SLEEPER_WORDS}.` : espn;
}

/** G68, D45: Sleeper's sidelined word on a man ESPN holds a record on, when it differs from ESPN's word, as row.injury.otherFeed ({ source: "Sleeper", status });
 *  else null. Both words are kept: ESPN's stands on the row; whether Sleeper's holds him out is listHold's to say. Pure. */
export function otherFeedOf(espnWord, sleeperWord) {
  const s = typeof sleeperWord === "string" ? sleeperWord.trim() : "";
  if (!s || !isSidelined(s)) return null;
  if (feedMeaning(espnWord) === feedMeaning(s)) return null; // "IR" and "Injured Reserve" say the same: no conflict
  return { source: "Sleeper", status: s };
}

// G68: the feeds' spellings of one designation, read as one meaning before two feeds' words are compared.
const FEED_MEANING = Object.freeze({
  O: "OUT",
  OUT: "OUT",
  D: "DOUBTFUL",
  DOUBTFUL: "DOUBTFUL",
  IR: "IR",
  "INJURED RESERVE": "IR",
  SUSP: "SUSPENDED",
  SUSPENDED: "SUSPENDED",
  SUSPENSION: "SUSPENDED",
  PUP: "PUP",
  "PHYSICALLY UNABLE TO PERFORM": "PUP",
  NFI: "NFI",
  "NON-FOOTBALL INJURY": "NFI",
  Q: "QUESTIONABLE",
  QUESTIONABLE: "QUESTIONABLE",
});
/** One meaning for a feed's status word (the word itself, upper-cased, when it is not one of the spellings above). Pure. */
function feedMeaning(word) {
  const w = String(word ?? "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, " ");
  return FEED_MEANING[w] ?? w;
}

// The season-type lists: a man on one is not on the active roster, so he is out until a feed shows him activated. Every other injury word is a weekly one. The value is how a reason names the list.
const LIST_WORDS = Object.freeze({
  IR: "on injured reserve",
  PUP: "on the physically unable to perform list",
  NFI: "on the non-football injury list",
  SUSPENDED: "suspended",
});

/** "IR", "PUP", "NFI" or "SUSPENDED" when the feed's word is one of the season-type lists (any spelling above), else null. Pure. */
export function listMeaningOf(word) {
  const meaning = feedMeaning(word);
  return Object.hasOwn(LIST_WORDS, meaning) ? meaning : null;
}

/**
 * Whether a season-type list holds a man out: { list, status } (the list's meaning, and the holding feed's own word) or null. The one copy, for both boards.
 * `espn`: ESPN's record on him ({ status, date: ISO }) or null; `sleeper`: Sleeper's ({ status, newsUpdated: epoch ms }) or null. A record with a blank status is still a record.
 *  - ESPN has none: Sleeper's list word holds him.
 *  - ESPN has a list word: it holds him, unless Sleeper has him blank or Questionable in news later than ESPN's entry. A missing date never releases him: ESPN can list a man hours
 *    before Sleeper does.
 *  - ESPN has a weekly word that keeps him out (Out, Doubtful, Inactive): Sleeper's list word holds him, as neither feed shows him active.
 *  - ESPN has anything else (Active, Questionable, day-to-day): that is the activation sign, so nothing holds him.
 * Pure.
 */
export function listHold({ espn = null, sleeper = null } = {}) {
  const sleeperList = sleeper ? listMeaningOf(sleeper.status) : null;
  const bySleeper = sleeperList ? { list: sleeperList, status: String(sleeper.status).trim() } : null;
  if (!espn) return bySleeper;
  const espnList = listMeaningOf(espn.status);
  if (espnList) {
    const news = typeof sleeper?.newsUpdated === "number" ? sleeper.newsUpdated : NaN;
    const entry = typeof espn.date === "string" ? Date.parse(espn.date) : NaN;
    // A blank Sleeper word says nothing, so only a word announcing him back (newer than ESPN's entry) takes him off ESPN's list.
    const offTheList = Boolean(sleeper) && wordSays(sleeper.status) === "back";
    return offTheList && news > entry ? null : { list: espnList, status: String(espn.status).trim() }; // NaN compares false, so a missing date holds
  }
  return wordSays(espn.status) === "back" ? null : bySleeper;
}

// ---- The saved hold: a man held out stays out until a source announces him back (statusHold) ----

/** The feed words that announce a man back: In / Active, Questionable, Probable, day-to-day, and Doubtful unless the switch counts it as Out. */
const BACK_WORDS = new Set(["ACTIVE", "IN", "QUESTIONABLE", "PROBABLE", "P", "DAY-TO-DAY", "DTD"]);
/** The weekly feed words that hold a man out (beside the season lists). */
const OUT_WORDS = new Set(["OUT", "INACTIVE"]);

/** What a feed's word says: "out" (with its hold meaning), "back", or null for a blank or a word the app does not read (neither holds nor releases). Pure. */
export function wordSays(word, { doubtfulIsOut = DOUBTFUL_IS_OUT } = {}) {
  const meaning = feedMeaning(word);
  if (!meaning) return null;
  if (meaning === "DOUBTFUL") return doubtfulIsOut ? "out" : "back";
  // "Reserve" is no feed word the app reads (ESPN's unread "Reserve" holds no one); only nflverse's roster code makes a reserve hold, in statusHold.
  if (Object.hasOwn(LIST_WORDS, meaning) || OUT_WORDS.has(meaning)) return "out";
  return BACK_WORDS.has(meaning) ? "back" : null;
}

/** The hold meaning of a feed's out word: a season list ("IR", "PUP", "NFI", "SUSPENDED"), else "OUT". Pure. */
function holdMeaningOf(word) {
  const meaning = feedMeaning(word);
  return Object.hasOwn(LIST_WORDS, meaning) ? meaning : "OUT";
}

/** nflverse's roster status codes for a man off the active roster on a reserve or exempt list (roster_<season>.csv `status`). */
export const NFLVERSE_RESERVE_CODES = Object.freeze(["RES", "EXE"]);

const msOf = (v) => (typeof v === "number" ? v : typeof v === "string" ? Date.parse(v) : NaN);

/**
 * Whether a man is held out, and by what: the one decision, for both boards. Pure.
 *  saved:    his saved hold ({ list, status, source, since: ISO }) or null.
 *  released: his last saved release ({ source, word, at: ISO }) or null: it stands as a word announcing him back, dated `at`.
 *  espn:     ESPN's record ({ status, date }) or null; espnNoteOut: ESPN's note says officially out (officialOutNote).
 *  sleeper:  Sleeper's record ({ status, newsUpdated: epoch ms }) or null.
 *  roster:   nflverse's roster row ({ status: code }) or null.
 *  played:   the newest game he logged snaps in ({ at: ISO kickoff, game }) or null.
 * Out words: the saved hold, an out word from ESPN or Sleeper (a list, Out, Inactive), ESPN's note, nflverse's reserve code.
 * Back words: In / Active, Questionable, Probable, day-to-day, Doubtful (by the switch), a game he played, a saved release by a source.
 * ESPN's back word sets Sleeper's word aside (ESPN's word stands for a man it has a record on); Sleeper's back word never answers ESPN's weekly Out. He is held when any
 * out word stands, unless a back word is dated after every out word (an undated out word cannot be beaten). Adam's own In or typed number is not an input: it wins on his row
 * (rowIsSidelined, isRevived) and is never saved, so clearing it brings the hold back.
 * A blank word, a feed that omits him, or a feed that failed is no word at all, so it never releases him.
 * Returns { hold: { list, status, source, since, saved } | null, release: { source, word, at } | null (set only when out words were beaten) }.
 */
export function statusHold({
  saved = null,
  released = null,
  espn = null,
  espnNoteOut = false,
  sleeper = null,
  roster = null,
  played = null,
  now = null,
  doubtfulIsOut = DOUBTFUL_IS_OUT,
} = {}) {
  const outs = [];
  const backs = [];
  const add = (says, entry) => {
    if (says === "out") outs.push(entry);
    else if (says === "back") backs.push(entry);
  };
  const espnSays = espn ? wordSays(espn.status, { doubtfulIsOut }) : null;
  if (espn) {
    const word = String(espn.status ?? "").trim();
    add(espnSays, { list: holdMeaningOf(word), status: word, source: ESPN_FEED, word, at: msOf(espn.date) });
    if (espnNoteOut && espnSays !== "out")
      outs.push({ list: "OUT", status: "Out", source: ESPN_FEED, word: "note: officially out", at: msOf(espn.date) });
  }
  // ESPN's word stands for a man ESPN has a record on (Sleeper fills only the rest), so Sleeper's out word never holds a man ESPN announces back: Sleeper's news time dates its
  // latest story, not its status, and lags an activation ESPN already reports. Sleeper's back word answers a man ESPN has no record on, or ESPN's season list (as before);
  // never ESPN's weekly Out, Inactive or official-out note.
  if (sleeper && espnSays !== "back") {
    const word = String(sleeper.status ?? "").trim();
    const says = wordSays(word, { doubtfulIsOut });
    const espnList = espn ? listMeaningOf(espn.status) : null;
    if (says === "out" || !espn || espnList)
      add(says, { list: holdMeaningOf(word), status: word, source: "Sleeper", word, at: msOf(sleeper.newsUpdated) });
  }
  if (played)
    backs.push({ source: "nflverse snap counts", word: `played ${played.game ?? "a game"}`, at: msOf(played.at) });
  if (released) backs.push({ source: released.source, word: released.word, at: msOf(released.at) });
  if (saved) outs.push({ ...saved, word: saved.status, at: msOf(saved.since), saved: true });
  const nowMs = msOf(now);
  // nflverse republishes its roster file whenever it likes, so its reserve code is never dated by the file: by when the hold first saw him (the saved nflverse hold's since),
  // else by the oldest dated out word beside it, else as a first sighting (below). A republish never moves a hold's date.
  const code = String(roster?.status ?? "")
    .trim()
    .toUpperCase();
  if (NFLVERSE_RESERVE_CODES.includes(code)) {
    const others = outs.map((o) => o.at).filter(Number.isFinite);
    // On a first sighting with no other out word, when the code began is unknown: it is taken as the oldest word, so a source's dated word announcing him back answers it
    // (ESPN reporting an activation the weekly file has not caught up with), and a hold it makes is saved from now (its since), which no republish moves.
    const firstSighting = !(saved?.source === NFLVERSE_ROSTER && Number.isFinite(msOf(saved.since))) && !others.length;
    const at = firstSighting
      ? 0
      : saved?.source === NFLVERSE_ROSTER && Number.isFinite(msOf(saved.since))
        ? msOf(saved.since)
        : Math.min(...others);
    outs.push({ list: "RESERVE", status: "Reserve", source: NFLVERSE_ROSTER, word: code, at, firstSighting });
  }
  if (!outs.length) return { hold: null, release: null };
  const newestBack = backs
    .filter((b) => Number.isFinite(b.at))
    .reduce((best, b) => (best === null || b.at > best.at ? b : best), null);
  // An undated out word cannot be ordered against anything, so it is never beaten.
  const allDated = outs.every((o) => Number.isFinite(o.at));
  const newestOut = Math.max(...outs.map((o) => (Number.isFinite(o.at) && !o.firstSighting ? o.at : -Infinity)));
  // A game he played does not answer a reserve code first seen today: he may have been placed on the list after that game. Only a source's word announcing him back does.
  const firstSeen = outs.some((o) => o.firstSighting);
  const announced = backs.some((b) => Number.isFinite(b.at) && b.source !== "nflverse snap counts");
  if (newestBack && allDated && newestBack.at > newestOut && (!firstSeen || announced))
    return { hold: null, release: { source: newestBack.source, word: newestBack.word, at: iso(newestBack.at) } };
  // What holds him: today's feed word before the saved one, so the reason is what a source says now; a season list first (the lasting reason), then a reserve list, then an Out;
  // within each, ESPN, then Sleeper, then nflverse.
  const rank = (o) => (Object.hasOwn(LIST_WORDS, o.list) ? 0 : o.list === "RESERVE" ? 1 : 2);
  const current = outs.filter((o) => !o.saved);
  const by = current.length ? current.reduce((best, o) => (rank(o) < rank(best) ? o : best)) : outs[0];
  const since = Number.isFinite(newestOut) && newestOut > -Infinity ? newestOut : nowMs;
  return {
    hold: { list: by.list, status: by.status, source: by.source, since: iso(since), saved: Boolean(by.saved) },
    release: null,
  };
}

const iso = (ms) => (Number.isFinite(ms) ? new Date(ms).toISOString() : null);

/** nflverse's weekly roster, read as a list source. */
export const NFLVERSE_ROSTER = "nflverse roster";

// ESPN wording that officially rules a man out (status aside): forward, about him, and in no in-game sense.
const OFFICIAL_OUT =
  /\b(?:officially\s+(?:listed|ruled|declared)\s+(?:as\s+)?out|won't\s+play|will\s+not\s+play|has\s+been\s+ruled\s+out|has\s+been\s+declared\s+(?:out|inactive))\b/i;
const IN_GAME_EXIT = /\bcarted\b|\bexited\b|\bhelped\s+off\b|\brest\s+of\b|\bremainder\b/i;

/** Whether ESPN's note officially rules this man out ("officially listed as out", "won't play", "will not play", "has been ruled out"): the sentence is about him (`lastName`, a
 *  lastKey), has no hedge or past aux in the three words before the phrase and no in-game exit, and the note is dated after the team's previous game (previousGameUtc plus a game's
 *  length) or, with no previous game on file, within RULED_OUT_WINDOW_MS before this kickoff. Pure. */
export function officialOutNote({
  comment = null,
  commentLong = null,
  date = null,
  kickoffUtc = null,
  previousGameUtc = null,
  lastName = null,
} = {}) {
  const sentence =
    joinComments(comment, commentLong)
      .split(/(?<=[.!?])\s+(?=[A-Z])/)
      .find((s) => OFFICIAL_OUT.test(s)) ?? null;
  if (!sentence || IN_GAME_EXIT.test(sentence)) return false;
  const at = OFFICIAL_OUT.exec(sentence);
  const before = sentence.slice(0, at.index);
  const after = sentence.slice(at.index + at[0].length);
  if (!aboutHim(before, after, lastName)) return false;
  const lead = before.trim().split(/\s+/).slice(-3).join(" ");
  if (HEDGE.test(lead) || PAST_AUX.test(lead)) return false;
  const entry = msOf(date);
  const kickoff = msOf(kickoffUtc);
  const previous = msOf(previousGameUtc);
  if (!Number.isFinite(entry)) return false;
  if (Number.isFinite(previous)) return entry > previous + GAME_LENGTH_MS;
  return Number.isFinite(kickoff) && entry <= kickoff && kickoff - entry <= RULED_OUT_WINDOW_MS;
}

// The holds beyond the season lists: an official Out (ESPN or Sleeper, saved until he is announced back) and nflverse's reserve list.
const HOLD_WORDS = Object.freeze({ ...LIST_WORDS, OUT: "ruled out", RESERVE: "on a reserve list" });

/** What holds a board row's man out (row.injury.list, set only by the board builders' hold decision), else null: a season list, "OUT" or "RESERVE". A row kept from before the key existed has none and reads as it did. */
export function rowList(row) {
  const list = row?.injury?.list;
  return typeof list === "string" && Object.hasOwn(HOLD_WORDS, list) ? list : null;
}

/** The source whose word holds him ("ESPN injuries", "Sleeper" or "nflverse roster"), else null: the board's own record of it (row.injury.listFeed), else the row's own feed,
 *  unless only the other feed has the list word. */
export function listFeedOf(row) {
  const list = rowList(row);
  if (!list) return null;
  if (typeof row.injury.listFeed === "string" && row.injury.listFeed) return row.injury.listFeed;
  return listMeaningOf(row.injury.status) !== list && listMeaningOf(row.injury.otherFeed?.status) === list
    ? (row.injury.otherFeed.source ?? null)
    : (row.injury.source ?? null);
}

const FEED_NAME = Object.freeze({ "ESPN injuries": "ESPN", Sleeper: "Sleeper", [NFLVERSE_ROSTER]: "nflverse" });
const SHORT_DAY = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", month: "short", day: "numeric" });

/** "on injured reserve (ESPN)", "ruled out (ESPN)", "ruled out (ESPN, held since Dec 22)": what holds him and who says so, for the words a hide is said in; null for a man nothing
 *  holds. A hold kept from an earlier word (row.injury.held) names the day it began. Pure. */
export function listWordsOf(row) {
  const list = rowList(row);
  if (!list) return null;
  const feed = listFeedOf(row);
  const since = row.injury.held ? msOf(row.injury.since) : NaN;
  const held = Number.isFinite(since) ? `held since ${SHORT_DAY.format(new Date(since))}` : "";
  const who = [feed ? (FEED_NAME[feed] ?? feed) : "", held].filter(Boolean).join(", ");
  return `${HOLD_WORDS[list]}${who ? ` (${who})` : ""}`;
}

/** The sentence a Showdown row's projection note gains for a man a list holds (both the built and the served board add it), "" for anyone else. It stays true once Adam puts him back. Pure. */
export function listHoldHow(row) {
  const listed = listWordsOf(row);
  return listed ? ` ${row.name} is ${listed}, so he is out unless you mark him In or type a projection.` : "";
}

/** G68, D32: the injury note's count of men the two feeds disagree on, never their names, e.g. "Sleeper disagrees with ESPN on 3 men; ESPN's word stands (Injuries tab)."; null when none.
 *  The names show on the Injuries tab (row.injury.otherFeed). `conflicts`: [{ name, sleeper, espn, held }]; `held`: Sleeper's list word holds him out beside ESPN's weekly word, so there
 *  ESPN's does not stand alone; `espnStale`: ESPN's part is its saved copy. Pure. */
export function feedConflictNote(conflicts, espnStale) {
  const n = conflicts?.length ?? 0;
  if (!n) return null;
  const held = conflicts.filter((c) => c.held).length;
  const but = held ? `, except that Sleeper's injured reserve or other list holds ${held} of them out` : "";
  return `Sleeper disagrees with ${espnStale ? "ESPN's saved copy" : "ESPN"} on ${n} ${n === 1 ? "man" : "men"}; ESPN's word stands${but} (Injuries tab).`;
}

export function entriesInjuryProblem(report) {
  const state = report?.state;
  if (state === "ok" && report.source === "Sleeper") {
    return {
      warning:
        "Injury status comes from Sleeper: its Out and Inactive hide a man and its Questionable is a flag, but it dates no game-day inactive, so a man made inactive on game day would not show as sidelined; check the lineup's players before you submit.",
    };
  }
  if (state === "ok") return null;
  if (state === "stale") {
    const from = report.source === "Sleeper" ? "Sleeper" : "ESPN";
    return {
      warning: `Injury status comes from a saved ${from} copy because the live fetch failed, so a player ruled out since then would not show as sidelined.${from === "Sleeper" ? " Its Out and Inactive hide a man and its Questionable is a flag." : ""}`,
    };
  }
  if (state === "missing") {
    return {
      error:
        "Injury status could not be checked: no injury report is available (ESPN's and the Sleeper backup both failed), so nobody can be confirmed healthy.",
    };
  }
  return { error: "Injury status could not be checked: the board does not say whether it has an injury report." };
}

// ---- Who is out: the source order (Adam 2026-11-12; PROJECT.md D45 as amended) ----
// Adam 12-24: status is never guessed. A man held out (an official Out or Inactive from ESPN or Sleeper, ESPN's note saying so, a season list, nflverse's reserve list) stays out on
// every slate, saved across weeks, until a source announces him back or he plays (statusHold; the saved file is server/rank/status-holds.js); Adam's own In wins on his row.
// 1. Adam's own In / Out. 2. The hold above (row.injury.list); the game-day inactives and an ESPN note ruling him out of this game are said as such.
// 3. TwoGun sets the number; his OUT call counts where his numbers are in use. 4. Any other feed word (Questionable, Doubtful, a word the app does not read)
// is only a flag: row.injury.flagOnly, never a status, a zero or a hide. 5. The 11-02 outAfterStamp path hides only what rowIsInactive says: a game-day inactive, a weekday
// "ruled out" (isRuledOutForGame) or a man a list holds (row.injury.list).
// Adam 12:13 AM 11-26: only salaries come from the DraftKings upload; injuries come from injury sources. DraftKings' Status column is never read as a status.
// No imports: the browser loads this file as it is.
const ESPN_FEED = "ESPN injuries";
const ET_DAY = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** The Eastern calendar day ("2026-11-12") of an ISO instant, or null when it does not read. The NFL's game day (the DraftKings kickoff is the source). */
export function etDay(iso) {
  const ms = typeof iso === "string" ? Date.parse(iso) : NaN;
  if (!Number.isFinite(ms)) return null;
  const p = Object.fromEntries(ET_DAY.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}

/** A game-day inactive (the one copy; hide decision and self-check): an ESPN Out (or Inactive) whose comment says inactive and whose entry
 *  is dated within INACTIVE_WINDOW_MS before the DraftKings kickoff. An old "was inactive for Week 9" note, a Sleeper tag, an entry
 *  with no date and one posted days before or after the game are not. Pure. */
export function isGameDayInactive({
  source = null,
  status = null,
  comment = null,
  commentLong = null,
  date = null,
  kickoffUtc = null,
} = {}) {
  if (source !== ESPN_FEED) return false;
  const word = String(status ?? "")
    .trim()
    .toUpperCase();
  if (word !== "OUT" && word !== "INACTIVE") return false;
  // ESPN's short comment and its long one are both read: either may carry the word.
  const text = `${comment ?? ""} ${commentLong ?? ""}`;
  if (word !== "INACTIVE" && (!/\binactive\b/i.test(text) || OLD_INACTIVE.test(text))) return false;
  // The entry must be posted in the window before this game's kickoff: ESPN posts the inactives about 90 minutes before (the real WAS@NYG ones were 71 to 88).
  const entry = typeof date === "string" ? Date.parse(date) : NaN;
  const kickoff = typeof kickoffUtc === "string" ? Date.parse(kickoffUtc) : NaN;
  if (!Number.isFinite(entry) || !Number.isFinite(kickoff)) return false;
  return entry <= kickoff && kickoff - entry <= INACTIVE_WINDOW_MS;
}

/** How long before kickoff an ESPN inactive entry may be dated and still count (the real ones were 71 to 88 minutes before). */
export const INACTIVE_WINDOW_MS = 3 * 60 * 60 * 1000;
// "was inactive", "were inactive", "inactive for Week 9 / last week": a note about a past game, not tonight's list.
const OLD_INACTIVE =
  /\b(?:was|were|had been|been)\s+(?:a\s+)?(?:healthy\s+)?inactive\b|\binactive\s+(?:for|in|during|against|vs\.?)\s+(?:week\s*\d+|last\s+week|the\s+(?:previous|last)\b)/i;

/** How long before this game's kickoff a weekday "ruled out" entry may be dated (D45: the entry must also follow the team's previous game). */
export const RULED_OUT_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
/** A game is over this long after its kickoff: an entry inside it is about that game, never the next (conservative, 4 hours). Also the cycle's slates step's (tools/unattended_slates.mjs). */
export const GAME_LENGTH_MS = 4 * 60 * 60 * 1000;
// The weekday "ruled out" REQUIRES forward wording that names this game (D45), and refuses anything else: a negation or hedge, a past tense, an in-game exit, the rest of a game, a result, another week or weekday.
const PRACTICE = /\b(?:practice|walkthrough|workouts?|OTAs?|camp)\b/i; // "ruled out for practice" is no game
// DraftKings' team code -> nickname, frozen (the opponent is named in a note by either, case-sensitively: "NO" the code is never the word "no").
const NICKNAMES = Object.freeze({
  ARI: "Cardinals",
  ATL: "Falcons",
  BAL: "Ravens",
  BUF: "Bills",
  CAR: "Panthers",
  CHI: "Bears",
  CIN: "Bengals",
  CLE: "Browns",
  DAL: "Cowboys",
  DEN: "Broncos",
  DET: "Lions",
  GB: "Packers",
  HOU: "Texans",
  IND: "Colts",
  JAX: "Jaguars",
  JAC: "Jaguars",
  KC: "Chiefs",
  LAC: "Chargers",
  LAR: "Rams",
  LV: "Raiders",
  MIA: "Dolphins",
  MIN: "Vikings",
  NE: "Patriots",
  NO: "Saints",
  NYG: "Giants",
  NYJ: "Jets",
  PHI: "Eagles",
  PIT: "Steelers",
  SEA: "Seahawks",
  SF: "49ers",
  TB: "Buccaneers",
  TEN: "Titans",
  WAS: "Commanders",
});
const HEDGE = /\bnot\b|n't\b|\bnever\b|\bcould\b|\bmay\b|\bmight\b|\blikely\b|\bexpected\s+to\s+be\b/i; // within three words before "ruled"
const PAST_AUX = /\b(?:was|were|had|being)\b|'d\b/i; // within three words before "ruled"
const IN_GAME =
  /\bcarted\b|\bexited\b|\bhelped\s+off\b|\bleft\s+(?:the|Sunday|Monday|Thursday)\b|\brest\s+of\b|\bremainder\b|\breturn(?:s|ed|ing)?\b/i;
const RESULT = /\b(?:loss|win|defeat|victory)\b/i;
const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const ET_WEEKDAY = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "long" });

/** ESPN's short and long comment as one text: joined with ". " when the short one has no closing punctuation, so a sentence never runs into the next (the one copy; decision and row read it). */
export function joinComments(comment, commentLong) {
  const a = String(comment ?? "").trim();
  const b = String(commentLong ?? "").trim();
  if (!a || !b) return a || b;
  return /[.!?]["')\]]*$/.test(a) ? `${a} ${b}` : `${a}. ${b}`;
}

/** The injury object a board row carries for an ESPN record (the one builder: the hide decision reads the same object the row ends up with). `comment` is the short note (else the long one);
 *  `longComment` rides along only when both exist and differ. */
export function espnInjuryOf(rec, feedStatus) {
  return {
    status: feedStatus,
    comment: rec.shortComment ?? rec.longComment ?? null,
    source: ESPN_FEED,
    date: rec.date ?? null,
    ...(rec.shortComment && rec.longComment && rec.longComment !== rec.shortComment
      ? { longComment: rec.longComment }
      : {}),
  };
}

/** The sentence of `text` that says "ruled out", or null. */
function ruledOutSentence(text) {
  return (
    String(text ?? "")
      .split(/(?<=[.!?])\s+(?=[A-Z])/)
      .find((s) => /\bruled\s+out\b/i.test(s)) ?? null
  );
}

const plain = (s) =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

/** Whether the sentence is about THIS man (his last name, `lastName`, a lastKey): within the five words before "ruled", or in the words right after "ruled out" (before its "for"); and no other
 *  "Name (injury)" sits between his name and "ruled". Without a last name, never. */
function aboutHim(before, after, lastName) {
  const key = plain(lastName).replace(/[^a-z0-9]/g, "");
  if (!key) return false;
  const word = new RegExp(`\\b${key}\\b`);
  const forAt = after.search(/\bfor\b/i);
  const straightAfter = (forAt < 0 ? after : after.slice(0, forAt)).trim().split(/\s+/).slice(0, 2).join(" "); // "ruled out Yankoff", "ruled out Colson Yankoff": his name is the object, not a later one in a list
  if (word.test(plain(straightAfter))) return true;
  const lastFive = before.trim().split(/\s+/).slice(-5).join(" ");
  const p = plain(lastFive);
  const hit = word.exec(p);
  if (!hit) return false;
  const between = p.slice(hit.index + key.length).replace(/^\s*\([^)]*\)/, ""); // his own "(injury)" may follow his name; any other parenthesis is another man's
  return !/[()]/.test(between);
}

/** The wording half of the weekday "ruled out": the feed's comment says, going forward ("ruled out ... for <game>"), that THIS man (`lastName`, a lastKey) is ruled out AND the clause after "for" names
 *  this game (this game's weekday, "this week", "tonight", "Week <slate week>", or the opponent's nickname or uppercase code, case-sensitively). Only that clause is read for the game, and it may not be
 *  practice, a walkthrough, workouts, OTAs or camp. Refused: a negation or hedge or a past aux within three words before "ruled", an in-game exit, "rest of / remainder / return", a result, a
 *  "Week N" that is not `week`, a weekday that is not the kickoff's. Pure. */
export function ruledOutWording({
  comment = null,
  commentLong = null,
  kickoffUtc = null,
  week = null,
  opp = null,
  lastName = null,
} = {}) {
  const sentence = ruledOutSentence(joinComments(comment, commentLong));
  if (!sentence || IN_GAME.test(sentence) || RESULT.test(sentence)) return false;
  const at = /\bruled\s+out\b/i.exec(sentence);
  const before = sentence.slice(0, at.index);
  const after = sentence.slice(at.index + at[0].length);
  const forHit = /^[^.!?]{0,80}?\bfor\b/i.exec(after); // forward wording: "ruled out ... for"
  if (!forHit || !aboutHim(before, after, lastName)) return false;
  const lead = before.trim().split(/\s+/).slice(-3).join(" ");
  if (HEDGE.test(lead) || PAST_AUX.test(lead)) return false;
  const clause = after.slice(forHit[0].length).split(/[,;:–—]/)[0]; // the game: up to the first comma ("..., coach Y said Friday" is the announcement, not the game)
  if (PRACTICE.test(clause)) return false;
  const kickoff = typeof kickoffUtc === "string" ? Date.parse(kickoffUtc) : NaN;
  const weeks = [...clause.matchAll(/\bweek\s*(\d+)\b/gi)].map((m) => Number(m[1]));
  if (weeks.some((n) => n !== week)) return false;
  const gameDay = Number.isFinite(kickoff) ? ET_WEEKDAY.format(new Date(kickoff)).toLowerCase() : null;
  const named = WEEKDAYS.filter((d) => new RegExp(`\\b${d}\\b`, "i").test(clause));
  if (named.some((d) => d !== gameDay)) return false;
  const code = String(opp ?? "")
    .toUpperCase()
    .replace(/[^A-Z]/g, "");
  const nick = NICKNAMES[code];
  const namesOpp =
    Boolean(code) &&
    (new RegExp(`\\b${code}\\b`).test(clause) || (nick ? new RegExp(`\\b${nick}\\b`).test(clause) : false));
  return named.length > 0 || weeks.length > 0 || /\bthis\s+week\b|\btonight\b/i.test(clause) || namesOpp;
}

/** A weekday "ruled out" (D45): an ESPN Out whose comment passes ruledOutWording, dated after the team's previous game (previousGameUtc, from the DraftKings salary files, plus the game's
 *  length) and within RULED_OUT_WINDOW_MS before this game's DraftKings kickoff. No date, an unknown previous game (not guessed) and a Sleeper tag are not. The salary file's upload time
 *  no longer matters (Adam 12:13 AM 11-26: only salaries come from the DraftKings upload; injuries come from injury sources), so a DraftKings file newer than the note never overrules it. Pure. */
export function isRuledOutForGame({
  source = null,
  status = null,
  comment = null,
  commentLong = null,
  date = null,
  kickoffUtc = null,
  previousGameUtc = null,
  week = null,
  opp = null,
  lastName = null,
} = {}) {
  if (
    source !== ESPN_FEED ||
    String(status ?? "")
      .trim()
      .toUpperCase() !== "OUT"
  )
    return false;
  if (!ruledOutWording({ comment, commentLong, kickoffUtc, week, opp, lastName })) return false;
  const entry = typeof date === "string" ? Date.parse(date) : NaN;
  const kickoff = typeof kickoffUtc === "string" ? Date.parse(kickoffUtc) : NaN;
  const previous = typeof previousGameUtc === "string" ? Date.parse(previousGameUtc) : NaN;
  if (!Number.isFinite(entry) || !Number.isFinite(kickoff) || !Number.isFinite(previous)) return false;
  return entry <= kickoff && kickoff - entry <= RULED_OUT_WINDOW_MS && entry > previous + GAME_LENGTH_MS;
}

/** What a feed entry may hide a man by (the one copy): "inactive" (isGameDayInactive), "ruled-out" (isRuledOutForGame) or null. */
export function feedHideKind(entry) {
  if (isGameDayInactive(entry)) return "inactive";
  return isRuledOutForGame(entry) ? "ruled-out" : null;
}

/** Whether a feed rule hides this row (rowHideKind): the list on row.injury, else feedHideKind off the row (row.injury with its date, the DraftKings kickoff and the team's previous game,
 *  row.prevGameUtc). Hide decision and self-check read this. */
export function rowIsInactive(row) {
  return rowHideKind(row) !== null;
}

/** "list", "inactive", "ruled-out" or null: which feed rule hides this row (for the words a hide is said in). A season list comes first: it is the lasting reason; an Out hold
 *  that is also a game-day inactive or a note ruling him out of this game is said as that; any other hold (an Out, a reserve list) is "list". */
export function rowHideKind(row) {
  const held = rowList(row);
  if (held && Object.hasOwn(LIST_WORDS, held)) return "list";
  const i = row?.injury;
  const kind = i
    ? feedHideKind({
        source: i.source,
        status: i.status,
        comment: i.comment,
        commentLong: i.longComment,
        date: i.date,
        kickoffUtc: row.kickoffUtc,
        previousGameUtc: row.prevGameUtc ?? null,
        week: row.slateWeek ?? null,
        opp: row.opp ?? null,
        lastName: row.ruleName ?? null,
      })
    : null;
  return kind ?? (held ? "list" : null);
}

/** The outside feed's Out, IR, Doubtful or Inactive word on a man it does not hide (a flag only, injury.flagOnly) and whom nothing else rules out, else null.
 *  The Entries exports warn on it, never refuse (source order, step 4). */
export function flaggedWordOf(row) {
  const word = row?.injury?.flagOnly ? String(row.injury.status ?? "").trim() : "";
  return word && isSidelined(word) && !rowIsOut(row) ? word : null;
}

const UPLOAD_STAMP = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  weekday: "short",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

/** "Tue 11:02 AM" (Eastern) from an ISO instant, or null. */
export function uploadStampText(iso) {
  const ms = typeof iso === "string" ? Date.parse(iso) : NaN;
  if (!Number.isFinite(ms)) return null;
  const p = Object.fromEntries(UPLOAD_STAMP.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return `${p.weekday} ${p.hour}:${p.minute} ${String(p.dayPeriod).toUpperCase()}`;
}

/**
 * The foot-of-board sentence (G62) naming every man an outside feed lists Out, IR, Doubtful or Inactive whom nothing hides (a flag only), by feed word: neither a game-day
 * inactive nor a note ruling him out of this game. Null when there is none. Pure. (Adam 12:13 AM 11-26: only salaries come from the DraftKings upload; injuries come from
 * injury sources, so the salary file is no longer named here.)
 * Example: "Flag only (feed says Out; no game-day inactive or note ruling him out of this game): Colson Yankoff, Lucas Patrick."
 */
export function flagOnlyNote(rows) {
  const byWord = new Map();
  for (const r of rows ?? []) {
    const word = flaggedWordOf(r);
    if (!word) continue;
    if (!byWord.has(word)) byWord.set(word, []);
    byWord.get(word).push(r);
  }
  if (!byWord.size) return null;
  // A list word is only a flag when Sleeper's newer word took him off the list (listHold), so that is the reason given for it.
  const whyFlag = (word) =>
    listMeaningOf(word)
      ? "Sleeper's newer word has him off the list"
      : "no game-day inactive or note ruling him out of this game";
  const parts = [...byWord].map(
    ([word, list]) => `Flag only (feed says ${word}; ${whyFlag(word)}): ${list.map((r) => r.name).join(", ")}.`,
  );
  // G62: a weekday "ruled out" that could not be taken stays a flag, and the true reason is said (no previous game on file, or no date on the note).
  const reasons = new Map();
  for (const r of [...byWord.values()].flat()) {
    const why = ruledOutUnconfirmed(r);
    if (!why) continue;
    if (!reasons.has(why)) reasons.set(why, []);
    reasons.get(why).push(r.name);
  }
  for (const [why, names] of reasons) parts.push(`Ruled out in the feed but only a flag, ${why}: ${names.join(", ")}.`);
  return parts.join(" ");
}

/** Why a feed note that says, going forward, that the man is ruled out for this game could not hide him (the words of the foot note), else null: the team's previous game could not be found
 *  (row.prevGameWhy: none on file, or older than the lookback), or the note carries no date. */
export function ruledOutUnconfirmed(row) {
  const i = row?.injury;
  if (
    !i ||
    i.source !== ESPN_FEED ||
    String(i.status ?? "")
      .trim()
      .toUpperCase() !== "OUT"
  )
    return null;
  if (
    !ruledOutWording({
      comment: i.comment,
      commentLong: i.longComment,
      kickoffUtc: row.kickoffUtc,
      week: row.slateWeek ?? null,
      opp: row.opp ?? null,
      lastName: row.ruleName ?? null,
    })
  )
    return null;
  if (!row.prevGameUtc)
    return `since ${row.prevGameWhy ?? "the team's previous game is not in the salary files on hand"}`;
  return Number.isFinite(Date.parse(i.date ?? "")) ? null : "since the note carries no date";
}

/** What the injury sources let hide a man (steps 2 and 4): a season-type list (`hold`, listHold's answer), else the feed's word only for a game-day inactive or a weekday "ruled out" for
 *  this game. `flagOnly`: the feed has a word that hides no one. Returns { status, by: "list" | "inactive" | "ruled-out" | null, flagOnly }. DraftKings' Status column is never an input
 *  (Adam 12:13 AM 11-26: only salaries come from the DraftKings upload; injuries come from injury sources). */
export function injuryRuling({ feedStatus = null, inactive = false, ruledOut = false, hold = null } = {}) {
  if (hold) return { status: hold.status, by: "list", flagOnly: false };
  const word = typeof feedStatus === "string" && feedStatus.trim() ? feedStatus : null;
  if (word && inactive && isSidelined(word)) return { status: word, by: "inactive", flagOnly: false };
  if (word && ruledOut && isSidelined(word)) return { status: word, by: "ruled-out", flagOnly: false }; // a weekday "ruled out" (isRuledOutForGame)
  return { status: null, by: null, flagOnly: word !== null };
}

/** Whether TwoGun's OUT is in use on this row (step 3): his word set the status and src.status says so (classic: select.js applyCall, only while his calls are
 *  ticked; Showdown: his CSV lists him out). Served Showdown rows carry no tg.call, so the test is the status itself. A tg attached with his calls off is not. */
export function twogunCallsOut(row) {
  return row?.src?.status === "twogun" && isSidelined(row?.status);
}

/** The words for a man Adam marked In who has no number from any source and none typed (his In on a TwoGun-OUT man with no last figure and no backup number). */
export const TYPE_A_PROJECTION = "Type a projection to play him";

/** True when Adam marked him In but the board has no number for him: the switch's hover and the optimizer's skip reason say TYPE_A_PROJECTION. Pure. */
export function inNeedsNumber(row) {
  if (row?.override?.status !== "in") return false;
  const typed = row.override.proj;
  if (typeof typed === "number" && Number.isFinite(typed)) return false;
  return (
    !(typeof row.proj === "number" && Number.isFinite(row.proj)) || Boolean(row.flags?.includes?.("no projection"))
  );
}

/** Adam's own In / Out for this man (overrides.status, Adam 2026-11-12: "mark players in and out"), read off the merged row: "in", "out" or null (Auto). */
export function statusSetting(row) {
  const s = row?.override?.status;
  return s === "in" || s === "out" ? s : null;
}

/** True when the sources list him out, on IR or doubtful (the injury report's status or the board's injured flag), Adam's own setting aside. */
export function listedSidelined(row) {
  return isSidelined(row?.status) || Boolean(row?.flags?.includes?.("injured"));
}

/** True when a board row is out: Adam's In / Out when he set one, else the sources' word (listedSidelined). */
export function rowIsSidelined(row) {
  const set = statusSetting(row);
  if (set) return set === "out";
  return listedSidelined(row);
}

/** The status word a row is read with: none for a man Adam marked in, "Out" for one he marked out, else the sources' word. Entries' injury checks and the Hidden notes read it. */
export function statusWordOf(row) {
  const set = statusSetting(row);
  if (set === "in") return null;
  if (set === "out") return "Out";
  return row?.status ?? null;
}

// A projection above 0 that Adam typed on a man the sources list out puts him back in, in every mode (Adam 2026-10-16; 2026-11-12: a typed number always wins).
// His own Out wins over it; his own In needs no revive.
export function isRevived(row) {
  const typed = row?.override?.proj;
  return (
    statusSetting(row) === null &&
    listedSidelined(row) &&
    row?.override?.revive === true &&
    typeof typed === "number" &&
    Number.isFinite(typed) &&
    typed > 0
  );
}

/** The projection Adam typed on a man he has marked Out (D45: his Out beats a typed number): kept and shown, not used (the row counts 0). Null when he has no Out on him or typed nothing. */
export function unusedTypedProj(row) {
  const typed = row?.override?.proj;
  return statusSetting(row) === "out" && typeof typed === "number" && Number.isFinite(typed) ? typed : null;
}

/** The projection an out man (zeroed) would have without the Out, bump removed, for a box that opens on him: his typed number, else TwoGun's figure when the board counts his number for him (or there is
 *  no blend), else the blend (projBase) when above 0; null (a blank box) when none. Pure. */
export function projWithoutOut(row) {
  const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  const typed = num(row?.override?.proj);
  if (typed !== null) return typed;
  const his = num(row?.projBySource?.twogun);
  const base = num(row?.projBase);
  const usesHis = row?.src?.proj === "twogun" || (row?.srcUsed?.proj ?? []).includes("twogun"); // his number is the one the board counts for him (not merely on file)
  if (his !== null && his > 0 && (usesHis || !(base !== null && base > 0))) return his;
  return base !== null && base > 0 ? base : null; // a zero blend is no number to open on: blank
}

/** True when Adam has marked the man In or Out or typed a projection on him: the pools keep him listed (dimmed when out) so his edit is never out of reach. */
export function adamTouched(row) {
  const typed = row?.override?.proj;
  return statusSetting(row) !== null || (typeof typed === "number" && Number.isFinite(typed));
}

export function sidelinedIdsOf(rows) {
  return new Set((rows ?? []).filter((row) => rowIsSidelined(row)).map((row) => String(row.id)));
}

export function rowIsOut(row) {
  return rowIsSidelined(row) && !isRevived(row);
}

// Adam 2026-10-15: out = 0 projection and ceiling.
export function zeroOutRows(rows) {
  return rows.map((row) => {
    const had = Array.isArray(row.flags) && row.flags.includes("revived");
    const base = had ? { ...row, flags: row.flags.filter((f) => f !== "revived") } : row;
    if (!rowIsSidelined(base)) return base;
    if (isRevived(base)) return { ...base, flags: [...(base.flags ?? []), "revived"] };
    const zeroed = { ...base, proj: 0 };
    if (Object.prototype.hasOwnProperty.call(base, "ceiling")) zeroed.ceiling = 0;
    return zeroed;
  });
}
