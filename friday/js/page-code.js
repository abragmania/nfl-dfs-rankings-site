// An open page ends on the app's newest code by itself: GET /api/pull-status carries `code`, a stamp that changes when the code a page runs on changes
// (server/sync/app-sync.js codeStamp). The first one seen is remembered; when a later answer carries another, the page reloads itself, once nothing on it would be lost.
// Until then each look of the Pull now button (pull-now.js refresh) asks again and its status line says NEW_VERSION. A hidden page waits too, and reloads at the look it
// makes when it comes back into view. The public site's status has no `code`, so nothing happens there (site-src/site-boot.js reloads the site).
import { opt as classicOpt, state as classicLineup } from "./lineup.js?v=19fa873d42";
import { optimizerState } from "./showdown/optimizer.js?v=19fa873d42";
import { state as showdownLineup } from "./showdown/seats.js?v=19fa873d42";
import { writesOut } from "./write-runner.js?v=19fa873d42";
import { flushOptSync } from "./opt-sync.js?v=19fa873d42";

export const NEW_VERSION = "New version ready: the page reloads when you finish this.";

/** Whether he is in a box he types in. */
export const isTyping = (doc = globalThis.document) =>
  Boolean(
    doc?.activeElement?.matches?.(
      "input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=file]), textarea",
    ),
  );

/** Whether a reload now would lose something: a lineup build or a lineup's save under way, a box he is in, a pasted table not submitted, or a typed number, star or In / Out the app has not answered. */
export function pageBusy(doc = globalThis.document) {
  const sd = optimizerState();
  return (
    [classicOpt, sd].some((o) => o.generating || o.saving) ||
    [classicLineup, showdownLineup].some((s) => s.saving) ||
    writesOut() > 0 ||
    isTyping(doc) ||
    [...(doc?.querySelectorAll?.("textarea") ?? [])].some((box) => box.value.trim() !== "")
  );
}

/** Sends the Optimizer's settings and waits for the answers; twice, because a change made while a write is on the wire goes only after it. */
async function flushSettings() {
  await flushOptSync();
  await flushOptSync();
}

/** The page's one watch on the stamp: { look(status), waiting() }. The defaults are the real page's; a test gives its own. */
export function makeCodeWatch({
  busy = pageBusy,
  hidden = () => globalThis.document?.visibilityState === "hidden",
  flush = flushSettings,
  reload = () => globalThis.location.reload(),
} = {}) {
  let first = null,
    newer = false,
    leaving = false;
  const held = () => hidden() || busy();

  async function leave() {
    leaving = true;
    try {
      await flush();
      if (newer && !held()) reload(); // he may have begun something while the settings were on their way
    } catch (e) {
      console.warn("The page could not reload onto the new version; the next look tries again.", e);
    } finally {
      leaving = false;
    }
  }

  return {
    /** One status answer. A stamp that is missing or null says nothing: what was known stands. */
    look(status) {
      const code = status?.code;
      if (code) {
        first ??= code;
        newer = code !== first;
      }
      if (newer && !leaving && !held()) leave();
    },
    /** Whether a new version waits for him to finish. */
    waiting: () => newer,
  };
}

export const pageCode = makeCodeWatch(); // both headers' buttons share it: the main slate's status carries the stamp, whichever slate is on screen
