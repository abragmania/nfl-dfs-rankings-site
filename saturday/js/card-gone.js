// What a lineup card says about a man's game and his standing on the board now (NBA parity batch 7, rules repo 1:17 PM 11-29; NBA's card-row.js gameStampHtml and lineupTag,
// lineups-tab.js badTag and chipWhen, read at NBA commit b430e7c). Three pure answers, each with a direct test (tests/card-gone.test.mjs):
//   gameStamp: the kickoff time on a card row ("1:00pm", Eastern) and whether that game has started (the time is then drawn dimmed);
//   goneTag: "now Out" (Out on the board now, not Out when the card was made), "Out" (already Out then), "off the slate" (no longer on the board), or null;
//   bannerHtml: kept for its callers and always empty since 12-24 (an Out man has only his row's tag; a man missing from the board is our fault, logged).
// Kickoff times are the DraftKings salary file's own (RULES.md D13, D30), read through classic-seat.js kickoffLookup, never re-derived. Whether a man is Out is the build's own
// test (out.js outForBuild, R82), so the In / Out switch, the optimizer and the cards agree. The card's own figures stay as they were; only these read the live board.
import { outForBuild } from "./out.js?v=c7495aa745";

export const TAG_NOW_OUT = "now Out";
export const TAG_OUT = "Out";
export const TAG_OFF = "off the slate";

/** The hover for each tag (what it means). */
export const TAG_TITLE = Object.freeze({
  [TAG_NOW_OUT]: "Out on the board now; he was not known to be Out when this lineup was made",
  [TAG_OUT]: "Out on the board, and he already was when this lineup was made",
  [TAG_OFF]: "No longer on this slate's board",
});

/**
 * "2026-11-29T18:00:00Z" to "1:00" (Eastern, printed as the game strip prints it: an afternoon or evening time has no "pm"; a morning one keeps "am" so a London game
 * is not read as an afternoon one); null when the text is not a readable time. Only the printing differs from the salary file's time, never the value.
 */
export function chipTime(iso) {
  const ms = Date.parse(iso ?? "");
  if (!Number.isFinite(ms)) return null;
  const text = new Date(ms).toLocaleTimeString("en-US", {
    timeZone: "America/New_York",
    hour: "numeric",
    minute: "2-digit",
  });
  return text.replace(/\s*PM$/i, "").replace(/\s*AM$/i, "am");
}

/**
 * A row's game stamp: { time, started, why }. `kickoffIso`: the game's kickoff from the salary file (null when it has none); `nowMs`: the clock. A game whose kickoff is at or
 * before now has started. No readable kickoff is time null with the reason for the dash's hover, never a made-up time (G62).
 */
export function gameStamp({ kickoffIso, nowMs }) {
  const time = chipTime(kickoffIso);
  if (time === null)
    return {
      time: null,
      started: false,
      why: kickoffIso ? "the kickoff time in this slate file cannot be read" : "no kickoff time in this slate file",
    };
  return { time, started: Date.parse(kickoffIso) <= nowMs, why: "" };
}

/**
 * What has become of a man on a card, from the board now; null when nothing has. `boardKnown`: the board's rows are loaded (without them nothing can be said, so nothing is);
 * `live`: his row on the board now (null: no longer there); `wasOut`: the card's own record holds him Out when it was made (no card records that yet, so false: NBA's saved card
 * does the same, lineups-tab.js 365); `isOut`: the one out-test.
 */
export function goneTag({ boardKnown, live, wasOut = false, isOut = outForBuild }) {
  if (!boardKnown) return null;
  // Nobody leaves a slate (Adam 3:07 PM 12-24): a saved man the board no longer holds is the app losing him (a dropped pull, a name that stopped
  // matching), a fault of ours, so his card row stays exactly as saved with no tag; the console names him for the lead to trace.
  if (!live) {
    logLostMan();
    return null;
  }
  if (!isOut(live)) return null;
  return wasOut ? TAG_OUT : TAG_NOW_OUT;
}

/** A man a card's banner names: his name and tag as one sentence ("Jalen Smith is Out", "Jalen Smith is off the board", NBA's unavailableLabel). */
export const bannerLabel = (name, tag) => `${name} is ${tag === TAG_OFF ? "off the board" : "Out"}`;

/** The red banner under a card's heading: the men (each { name, tag }) who are Out or off the board, joined with " · "; "" when none. */
// eslint-disable-next-line no-unused-vars
export function bannerHtml(men) {
  // No banner at all (Adam 2:59 and 3:07 PM 12-24): an Out man has only his own tag, and a man missing from the board is our fault to fix, not his to read.
  return "";
}

let lostLogged = 0;
/** One console line per page load, at most five, when a saved man is missing from the board (goneTag); the lead's trace, never shown to Adam. */
function logLostMan() {
  if (lostLogged >= 5 || typeof console === "undefined") return;
  lostLogged += 1;
  console.warn(
    "card-gone: a saved lineup holds a man the board does not have; the board lost him (pull or name match). Find the cause.",
  );
}

/**
 * The card row's extras for one man, added to look-adapter.js lookMan's answer: `stamp` (gameStamp's, only for a man on the board) and `tag`. `live`: his row on the board now;
 * `ctx`: { boardKnown, kickoffOf (classic-seat.js kickoffLookup), nowMs, stamp (false draws no stamp: a Showdown card is one game) }.
 */
export function cardExtras(live, ctx) {
  const tag = goneTag({ boardKnown: ctx.boardKnown, live });
  // An Out man's game time is moot and the row has no room for it beside his name and the red tag (the longest name on the board fills the name cell at 1920), so he gets the tag and no stamp.
  const stamp =
    ctx.stamp !== false && live && ctx.kickoffOf && tag !== TAG_NOW_OUT && tag !== TAG_OUT
      ? gameStamp({ kickoffIso: ctx.kickoffOf(live.gameId), nowMs: ctx.nowMs })
      : null;
  return { tag, stamp };
}
