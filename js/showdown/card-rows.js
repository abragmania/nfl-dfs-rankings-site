// The Showdown Lineups cards' seat rows in classic's card row (NBA parity batch 2 items 5 and 6, rules repo 1:17 PM 11-29): look-row.js lookRowHtml, the row classic's built
// and saved cards draw (slot box, the 20px team logo before the name, salary, projection, ownership; no matchup on a Showdown card, Adam 4:11 PM 11-29), the one the Showdown builder's seats already use
// (lineup-slots.js). The slot box reads CPT or FLEX, so the row names his position (showPos), as the seats do. The rows sit in a `.nl sd-look` box: the look's row rules
// (board.css .nl .crow) and classic's card-row rules (look.css, lineups.css, scoped there too) apply. Markup only, pure.
import { lookRowHtml, lookEmptyRowHtml } from "../look-row.js";
import { lookMan } from "../look-adapter.js";

/** The box class the rows sit in (the look's scope and the Showdown card scope of classic's card-row rules). */
export const SD_LOOK_ROWS = "nl sd-look";

/**
 * One seat row. `p`: the seat's figures {id (his person id), name, pos, team, salary, proj, own}, the Captain's own (1.5x); `slot`: "CPT" or a FLEX slot; `live`: his board row
 * (the matchup and his status tag), or null for a man the board no longer has; `palette`: the game's team colours; `noteHtml`: the seat's notes beside the name; `note`: a
 * short word there (a man off the board: "not on board").
 */
export function sdCardRowHtml(p, slot, { live = null, palette = null, noteHtml = "", note = "" } = {}) {
  const isCpt = String(slot ?? "").toUpperCase() === "CPT";
  const cls = [isCpt ? "sd-cpt-slot" : "", live ? "" : "stale"].filter(Boolean).join(" ");
  // Adam 4:11 PM 11-29: a Showdown card row shows no matchup at all (one game, so it says nothing), nothing in its place.
  return lookRowHtml({ ...lookMan(p, live), matchup: null }, { slot: isCpt ? "CPT" : "FLEX", kind: "card", palette, cls, noteHtml, note, showPos: true });
}

/** An open seat: classic's card row with only the word Empty. */
export const sdEmptyCardRowHtml = (slot) => lookEmptyRowHtml(String(slot ?? "").toUpperCase() === "CPT" ? "CPT" : "FLEX", "Empty", { kind: "card", cls: String(slot ?? "").toUpperCase() === "CPT" ? "sd-cpt-slot" : "" });
