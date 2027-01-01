// The Log tab's place on the page (Adam 12-14), kept out of app.js (at its size cap): the panel, its slate key and the pull-finished reload. app.js calls syncLogPanel on every redraw.
// "?tab=log" opens the page on the Log tab (the one URL form the app has for a tab; the Log tab is also the fourth button of the top bar).
import { store, activeSlateGames } from "./state.js?v=e7a95eea8e";
import { uniqueTeams } from "./classic-view-memory.js?v=e7a95eea8e";
import { createLogTab, PULL_FINISHED_EVENT } from "./log-tab.js?v=e7a95eea8e";
import { minimumPriced } from "./log-view.js?v=e7a95eea8e";

const panel = typeof document === "undefined" ? null : document.getElementById("log-panel");
const tab = panel
  ? createLogTab({
      el: panel,
      teams: () => uniqueTeams(activeSlateGames(store.get().board, null)),
      minimum: () => minimumPriced(store.get().board?.rows),
    })
  : null;
if (tab) window.addEventListener(PULL_FINISHED_EVENT, () => tab.refresh()); // reloads after a pull finishes (pull-now.js)
if (tab && new URLSearchParams(window.location.search).get("tab") === "log") store.set({ activeTab: "log" });

/** The slate's key as the log keeps it: the week and the salary file's upload time (a new upload reloads the tab). */
export const slateKeyOf = (board) =>
  board?.slate ? `${board.slate.season}-w${board.slate.week}-${board.slate.uploadedAt ?? ""}` : null;

/** Shows the panel when the Log tab is on and a board is loaded; reads the log when it comes on or the slate changes. */
export function syncLogPanel(activeTab, board) {
  if (!tab) return;
  const on = activeTab === "log" && Boolean(board);
  panel.hidden = !on;
  tab.sync(on, slateKeyOf(board));
}
