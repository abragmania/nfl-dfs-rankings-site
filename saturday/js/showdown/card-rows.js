// The Showdown Lineups cards' seat rows in classic's card row (NBA parity batch 2 items 5 and 6, rules repo 1:17 PM 11-29): look-row.js lookRowHtml, the row classic's built
// and saved cards draw (slot box, the 20px team logo before the name, salary, projection, ownership; no matchup on a Showdown card, Adam 4:11 PM 11-29), the one the Showdown builder's seats already use
// (lineup-slots.js). The slot box reads CPT or FLEX, so the row names his position (showPos), as the seats do. The rows sit in a `.nl sd-look` box: the look's row rules
// (board.css .nl .crow) and classic's card-row rules (look.css, lineups.css, scoped there too) apply. Markup only, pure.
import { lookRowHtml, lookEmptyRowHtml } from "../look-row.js?v=0e65ed3f0c";
import { lookMan } from "../look-adapter.js?v=0e65ed3f0c";
import { goneTag, bannerHtml } from "../card-gone.js?v=0e65ed3f0c"; // NBA parity batch 7
import { rowIsOut } from "../out.js?v=0e65ed3f0c";
import { escapeHtml } from "../format.js?v=0e65ed3f0c";
import { NOT_ON_BOARD_WORDS, reasonHtml } from "./lineup-meter.js?v=0e65ed3f0c";

/** NBA parity batch 7: what has become of a Showdown card's man on the board now ("now Out", "off the slate", or null), by the Showdown's own out test (rowIsOut, as its Make drops a man). `live`: his row on the board now or null. */
export const sdGoneTag = (board, live) =>
  goneTag({ boardKnown: (board?.rows ?? []).length > 0, live, isOut: rowIsOut });

/** The red banner of a Showdown card: `men` = [{ name, live }] (his board row or null). A Showdown is one game, so a card row carries no game stamp, only the tag and this line. */
export const sdBannerHtml = (board, men) =>
  bannerHtml(men.map((m) => ({ name: m.name, tag: sdGoneTag(board, m.live) })));

/**
 * NBA parity batch 7 (coordinator revision 1): a card row's notes in short words, so the row stays one line with his name whole. The builder's seat says "(not on TwoGun's board, 0%)" beside him
 * (lineup-slots.js notesHtml); a card (a third of the page wide) says "not on board" with that whole sentence on hover; a missing-figure reason is cut short with its whole text on hover (reasonHtml);
 * TwoGun's figure note stays the word "note" with its hover. `f`: playerFigures' answer plus `projNote`, as notesHtml reads it.
 */
export function cardNotesHtml({ notOnBoard, missingReason, projNote }, { tagged = false } = {}) {
  if (tagged) return projNote ? `<span title="${escapeHtml(projNote)}">note</span>` : ""; // beside the red tag there is no room for the rest: cardNoteText carries it on the tag's hover
  return (
    (notOnBoard ? `<span title="${escapeHtml(NOT_ON_BOARD_WORDS)}">not on board</span>` : "") +
    (missingReason ? reasonHtml(missingReason, 14) : "") +
    (projNote ? `<span title="${escapeHtml(projNote)}">note</span>` : "")
  );
}

/** The sentences a tagged row's notes would have said ("not on TwoGun's board, 0%", the missing-figure reason), for the red tag's hover; "" when none. */
export const cardNoteText = ({ notOnBoard, missingReason }) =>
  [notOnBoard ? NOT_ON_BOARD_WORDS : "", missingReason ? String(missingReason) : ""].filter(Boolean).join(". ");

/** The box class the rows sit in (the look's scope and the Showdown card scope of classic's card-row rules). */
export const SD_LOOK_ROWS = "nl sd-look";

/**
 * One seat row. `p`: the seat's figures {id (his person id), name, pos, team, salary, proj, own}, the Captain's own (1.5x); `slot`: "CPT" or a FLEX slot; `live`: his board row
 * (the matchup and his status tag), or null for a man the board no longer has; `palette`: the game's team colours; `noteHtml`: the seat's notes beside the name; `note`: a
 * short word there (a man off the board: "not on board").
 */
export function sdCardRowHtml(
  p,
  slot,
  { live = null, palette = null, noteHtml = "", note = "", tag = null, tagNote = "" } = {},
) {
  const isCpt = String(slot ?? "").toUpperCase() === "CPT";
  const cls = [isCpt ? "sd-cpt-slot" : "", live ? "" : "stale", live?.starred === true ? "starred" : ""]
    .filter(Boolean)
    .join(" "); // NBA parity batch 8: a starred man's row is lit gold (the board's star now)
  // Adam 4:11 PM 11-29: a Showdown card row shows no matchup at all (one game, so it says nothing), nothing in its place.
  return lookRowHtml(
    { ...lookMan(p, live), matchup: null, tag, tagNote },
    { slot: isCpt ? "CPT" : "FLEX", kind: "card", palette, cls, noteHtml, note, showPos: true },
  );
}

/** An open seat: classic's card row with only the word Empty. */
export const sdEmptyCardRowHtml = (slot) =>
  lookEmptyRowHtml(String(slot ?? "").toUpperCase() === "CPT" ? "CPT" : "FLEX", "Empty", {
    kind: "card",
    cls: String(slot ?? "").toUpperCase() === "CPT" ? "sd-cpt-slot" : "",
  });
