// What the page last learned from GET /api/pull-status (NBA parity batch 8, rules repo 1:17 PM 11-29): the header's Pull now wiring (pull-now.js wirePullNow) records each answer here, and a Lineups
// screen reads it to say a build is older than the last pull (lineup-card-marks.js buildStale). One entry per screen kind ("classic", "showdown"); the public site records "not known" (its status
// says site: true), so the note never shows there. A screen subscribes to be redrawn when the facts change, never on every poll.
import { pullFactsOf } from "./lineup-card-marks.js?v=ace19934fb";

const facts = new Map();
const listeners = new Set();
const NONE = Object.freeze({ known: false, lastMs: null, lightChanged: false });

/** The facts of the last answer for `kind`; "not known" before any answer. */
export const pullFacts = (kind) => facts.get(kind) ?? NONE;

/** Records a status answer for `kind` and calls the subscribers when the facts differ from the last. */
export function rememberPull(kind, status) {
  const next = pullFactsOf(status);
  const was = pullFacts(kind);
  facts.set(kind, next);
  if (was.known !== next.known || was.lastMs !== next.lastMs || was.lightChanged !== next.lightChanged) {
    for (const fn of [...listeners]) {
      try {
        fn(kind);
      } catch (e) {
        console.error("pull-known: a subscriber failed", e);
      } // a screen's redraw failing is not a pull status problem
    }
  }
}

/** A status that could not be read: the facts become "not known" (a note based on an old answer would be a guess). */
export const forgetPull = (kind) => rememberPull(kind, null);

/** Subscribes `fn(kind)`; returns the unsubscribe. */
export function onPullFacts(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
