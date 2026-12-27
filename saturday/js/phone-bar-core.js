// The phone's bottom bar and More sheet (phone-bar.js), the pure parts: what is in each, which button is lit, and what a greyed entry says.
// Every entry names the header's own control; a press clicks that control, so there is no second copy of any action.

export const PHONE_QUERY = "(max-width:599px)";

const BUTTON = (key, label, icon) => Object.freeze({ key, label, icon });
const CLASSIC_BAR = Object.freeze([
  BUTTON("build", "Build", "⚙"),
  BUTTON("players", "Players", "☰"),
  BUTTON("lineups", "Lineups", "▤"),
  BUTTON("injuries", "Injuries", "✚"),
  BUTTON("log", "Log", "▥"),
  BUTTON("more", "More", "⋯"),
]);
const SHOWDOWN_BAR = Object.freeze([...CLASSIC_BAR.slice(0, 4), BUTTON("entries", "Entries", "▣"), CLASSIC_BAR[5]]);

export const barButtons = (showdown) => (showdown ? SHOWDOWN_BAR : CLASSIC_BAR);

/** The header control a bar button clicks; Build and Players are the one Optimizer tab, split by the page's own class. */
export function barTarget(key, showdown) {
  const sd = showdown ? "sd-" : "";
  if (key === "build" || key === "players") return `#${sd}tabs [data-tab="lineup"]`;
  if (key === "injuries") return `#${sd}injuries-btn`;
  return `#${sd}tabs [data-tab="${key}"]`;
}

/** The bar button lit for the app's tab on screen. `tab`: the header's active tab key ("sources" and "injuries" for those two buttons);
 *  `split`: which half of the Optimizer tab shows. Every screen with no button of its own is one More opened. */
export function litButton({ showdown, tab, split, moreOpen }) {
  if (moreOpen) return "more";
  if (tab === "lineup") return split;
  const own = barButtons(showdown).some((b) => b.key === tab && b.key !== "more");
  return own ? tab : "more";
}

const ENTRY = (key, label, selector, group) => Object.freeze({ key, label, selector, group });
const CLASSIC_MORE = Object.freeze([
  ENTRY("entries", "Entries", '#tabs [data-tab="entries"]', "screens"),
  ENTRY("cashranks", "Cash ranks", '#tabs [data-tab="cashranks"]', "screens"),
  ENTRY("gm", "GM", '#tabs [data-tab="gm"]', "screens"),
  ENTRY("matchups", "Matchup grid", '#tabs [data-tab="matchups"]', "screens"),
  ENTRY("matchups-page", "Matchups page ↗", "#tabs .site-matchups-tab", "screens"),
  ENTRY("sources", "Sources", "#sources-btn", "screens"),
  ENTRY("tracked", "Tracked", "#tracked-btn", "tools"),
  ENTRY("refresh", "Refresh", "#refresh-btn", "tools"),
  ENTRY("upload", "Upload DraftKings CSV", "#csv-input", "tools"),
  ENTRY("upload-showdown", "Upload Showdown", "#sd-csv-input", "tools"),
]);
const SHOWDOWN_MORE = Object.freeze([
  ENTRY("matchups-page", "Matchups page ↗", "#sd-tabs .site-matchups-tab", "screens"),
  ENTRY("sources", "Sources", "#sd-sources-btn", "screens"),
  ENTRY("tracked", "Tracked", "#sd-tracked-btn", "tools"),
  ENTRY("salary", "Salary used", "#sd-salary-btn", "tools"),
  ENTRY("refresh", "Refresh", "#sd-refresh-btn", "tools"),
  ENTRY("upload-showdown", "Upload Showdown", "#sd-csv-input", "tools"),
]);

/** The More sheet's entries for this page. `probe(selector)` answers null when the page has no such control or can never run it
 *  (it is left out), else { disabled, reason }: one that is off for now stays listed, greyed, with its own sentence. */
export function moreEntries(showdown, probe) {
  return (showdown ? SHOWDOWN_MORE : CLASSIC_MORE).flatMap((entry) => {
    const found = probe(entry.selector);
    if (!found) return [];
    return [{ ...entry, disabled: Boolean(found.disabled), reason: found.disabled ? (found.reason ?? "") : "" }];
  });
}
