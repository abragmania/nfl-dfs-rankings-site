// The short names the classic Ownership box shows so its Posted column has the room for a full stamp (👁 round 5, V5): the browser's
// copy, read by the public site's Sources page (sources-page-board.js); the source's own label is the name's hover (labelFull).
// The browser cannot import server files; server/sources/selection-view.js holds the app's copy (SHORT_LABEL) and
// tests/site-source-labels.test.mjs compares them. Plain constants only: no import, no DOM, no Node module.

export const SHORT_LABEL = Object.freeze({ footballguys: "Footballguys", rotowire: "RotoWire", twogun: "TwoGun" });

// A Showdown's choices can name a source its board has no card for, which left the bare id on screen.
const NAMES = Object.freeze({ fantasypros: "FantasyPros", twogun: "TwoGun" });

/** The source's label, or its name when the only label is its id. */
export const sourceName = (id, label) => (label && label !== id ? label : (NAMES[id] ?? id));
