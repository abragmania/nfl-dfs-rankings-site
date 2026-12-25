// How the Optimizer reaches the Lineups tab without importing the page controller (view.js registers the opener): the "N lineups built: open Lineups" button and a Load back to the Optimizer.
let opener = null;
let wantedView = null; // the Lineups tab's switch ("recent" or "saved") the next draw starts on

export function setTabOpener(fn) {
  opener = typeof fn === "function" ? fn : null;
}

/** Opens a Showdown tab by its key ("lineup", "lineups"); nothing when the page controller has not registered. */
export function openShowdownTabKey(tab, options = undefined) {
  opener?.(tab, options);
}

/** Opens Lineups on Recently generated, at the top: after a build the strip and its controls must be in view, not the tab's old scroll place. */
export function openLineupsRecent() {
  wantedView = "recent";
  openShowdownTabKey("lineups", { top: true });
}

/** The view a button asked for, once. */
export function takeWantedView() {
  const v = wantedView;
  wantedView = null;
  return v;
}
