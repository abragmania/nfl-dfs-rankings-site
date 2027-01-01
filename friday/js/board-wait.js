// A screen whose own board (GPP's or Cash's) is not there yet: it reads that board, and when the board was refused or its read failed it reads again by itself and has the words that say so.
// The words and the Retry button are NBA's first load of the board (server/board/load-retry.js there); the schedule is NBA's GM screen's (gm-view.js RECHECK_MS, RECHECKS).
// DOM-free: app.js says which screen waits, and draws the line.
import { escapeHtml } from "./format.js?v=ed65ab5dea";
import { tabWord } from "./showdown/tab-boards.js?v=ed65ab5dea";

export const RECHECK_MS = 3_000; // never a read by itself sooner than this after the last one
export const RECHECKS = 4; // the tries it makes by itself after the first read failed

/** `read(tab)`: the board read, which puts a good board on screen itself; `redraw()`: draws the page again; `open()`: false while another page covers this one. */
export function makeBoardWait({
  read,
  redraw,
  open = () => true,
  later = (f, ms) => setTimeout(f, ms),
  cancel = (t) => clearTimeout(t),
  now = () => Date.now(),
}) {
  let on = null; // the screen that waits: { key, tab, why, more, tries, timer }
  const readAt = {}; // tab -> when a read of its board, the page's own among them, last went out or came back (noteRead)

  function stop() {
    if (on) cancel(on.timer);
    on = null;
  }

  function ask(visit) {
    if (on !== visit) return;
    if (!open()) return stop();
    const rest = (readAt[visit.tab] ?? -Infinity) + RECHECK_MS - now();
    if (rest > 0) visit.timer = later(() => ask(visit), rest);
    else look(visit);
  }

  async function look(visit) {
    let raw = null;
    let thrown = null;
    try {
      raw = await read(visit.tab);
    } catch (e) {
      thrown = e;
    }
    if (on !== visit) return; // he left, or the board is on screen
    if (!raw?.ok) {
      visit.why = thrown?.message || raw?.error?.message || "the server did not return it";
      visit.more = visit.tries < RECHECKS && raw?.error?.code !== "NO_SLATE";
      if (visit.more) {
        visit.tries += 1;
        visit.timer = later(() => ask(visit), RECHECK_MS);
      }
    }
    redraw();
  }

  return {
    /** A read of `tab`'s board went out or came back: the page's one board read calls it both times, so no try follows any read sooner than RECHECK_MS. */
    noteRead(tab) {
      readAt[tab] = now();
    },
    /** The screen that waits now, `{ key, tab, why }`, or null for none. Another key (another screen or slate) ends the last one's tries and starts its own. `why`: the reason when the
     *  page's own read of this board has just failed: it is said at once and the first try follows that read. */
    follow(want) {
      if ((want?.key ?? null) === (on?.key ?? null)) return;
      stop();
      if (!want) return;
      const failed = Boolean(want.why);
      on = { key: want.key, tab: want.tab, why: want.why || null, more: failed, tries: failed ? 1 : 0, timer: null };
      ask(on);
    },
    /** The Retry button: one more read, then the reason and the button again. */
    retry() {
      if (!on || on.why === null || on.more) return;
      on.why = null;
      ask(on);
      redraw();
    },
    /** The failure in words (HTML), or "" while the first read, or a pressed Retry, is out. */
    failedHtml() {
      if (!on || on.why === null) return "";
      const end = /[.!?)…]$/.test(on.why) ? "" : ".";
      const next = on.more
        ? "Trying again…"
        : `<button type="button" class="saved-lineup-btn" data-board-retry>Retry</button>`;
      return `Could not load the ${tabWord(on.tab)} board: ${escapeHtml(on.why)}${end} ${next}`;
    },
  };
}
