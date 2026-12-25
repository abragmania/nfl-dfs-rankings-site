// The Showdown Saved view's spots adapter (NBA parity batch 12, rules repo 1:17 PM 11-29): what ../saved-spots.js needs of the game on screen, its saved
// lineups (lineup.js's state through lineupsHands), their POST and the game's Showdown entries file. On the public site the same calls are answered in the
// browser (site-src/showdown-api.js postShowdownLineupSpots, getShowdownEntries): the visitor's own lineups take spots there, the published ones keep theirs.
import { numberLineups, lineupLabel } from "../lineup-tags.js?v=3783b092c5";
import { postShowdownLineupSpots, getShowdownEntries } from "./api.js?v=3783b092c5";
import { entriesSpotCounts } from "../saved-spots.js?v=3783b092c5";
import { SHOWDOWN_ENTRIES_NS } from "./entries.js?v=3783b092c5";

/** `hands`: lineup.js lineupsHands (saved, setSaved); `key`: the game; `redraw()`: the tab's body draw; `onScreen()`: the game on screen now and
 *  `rereadOnScreen()` reads its saved list again (🔵 review of batch 12, finding 3: an answer for another game is dropped, never shown on this one). */
export function showdownSpots(hands, key, redraw, onScreen = () => key, rereadOnScreen = () => {}) {
  const lineups = () => hands.saved.lineups ?? [];
  return {
    kind: "showdown",
    key: String(key ?? ""),
    writable: true,
    lineups,
    nameOf: (l) => (l ? lineupLabel(l, numberLineups(lineups())) : null),
    post: (change) => postShowdownLineupSpots(key, change),
    setLineups: (list) => hands.setSaved(list),
    redraw,
    stillOn: () => onScreen() === key,
    reread: rereadOnScreen,
    readEntries: async () => entriesSpotCounts(await getShowdownEntries(key), () => true, SHOWDOWN_ENTRIES_NS), // the newest upload of this game
  };
}
