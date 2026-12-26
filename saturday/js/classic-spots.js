// The classic Saved view's spots adapter (NBA parity batch 12, rules repo 1:17 PM 11-29): what saved-spots.js needs of the classic page, the slate on
// screen's saved lineups (lineup.js's state, the server's file), its POST and the Entries tab's file for this slate. On the public site the same calls
// are answered in the browser (site-src/api.js postLineupSpots, getEntries): the visitor's own lineups take spots there, the published ones keep theirs.
import { store } from "./state.js?v=d4a14bd98b";
import { state, commit } from "./lineup.js?v=d4a14bd98b";
import { slateKeyOf } from "./lineup-optimizer.js?v=d4a14bd98b";
import { slateLineups } from "./entries.js?v=d4a14bd98b";
import { numberLineups } from "./lineup-tags.js?v=d4a14bd98b";
import { cardTitleParts } from "./look-lineups.js?v=d4a14bd98b";
import { ENTRIES_STORAGE_NS } from "./entries-plan.js?v=d4a14bd98b";
import { postLineupSpots, getEntries } from "./api.js?v=d4a14bd98b";
import { entriesSpotCounts } from "./saved-spots.js?v=d4a14bd98b";

/** The adapter for the slate on screen now (made at each draw: its key follows the board). */
export function classicSpots() {
  const board = store.get().board;
  const slate = slateKeyOf(board);
  const lineups = () => slateLineups(state.savedLineups, slate);
  return {
    kind: "classic",
    key: `${board?.slate?.season ?? ""}-${board?.slate?.week ?? ""}-${slate}`,
    writable: true,
    lineups,
    nameOf: (l) => {
      if (!l) return null;
      const t = cardTitleParts(l, numberLineups(lineups()));
      return t.prefix ? `${t.prefix} · ${t.name}` : t.name;
    }, // as the card's own title reads
    post: (change) => postLineupSpots({ slate, ...change }),
    setLineups: (list) => {
      state.savedLineups = list;
    },
    redraw: () => commit(),
    // 🔵 review of batch 12, finding 3: the answer holds the whole week's saved lineups (every slate), so it is applied while the same week is loaded; after a
    // new week is loaded it is dropped (that week's list is the page's own read).
    stillOn: () => {
      const b = store.get().board;
      return (
        `${b?.slate?.season ?? ""}-${b?.slate?.week ?? ""}` ===
        `${board?.slate?.season ?? ""}-${board?.slate?.week ?? ""}`
      );
    },
    reread: () => commit(),
    readEntries: async () =>
      entriesSpotCounts(await getEntries(), (f) => (f.slate?.key ?? null) === slate, ENTRIES_STORAGE_NS),
  };
}
