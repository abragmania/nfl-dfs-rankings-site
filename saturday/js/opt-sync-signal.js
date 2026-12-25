// The one signal the browser's Optimizer storage writers give after a write (memory.js updateMemory, lineup.js savePersisted, showdown/optimizer-state.js
// writeKeyState), so opt-sync.js can send what changed to the app (upgrade job D). A leaf with no imports: the writers stay free of any network code, and
// with no listener (the tests, the public site before its boot) a write does nothing more than it did.
let listener = null;

/** Sets the one listener a stored change calls (null to clear it). */
export function onStoredChange(fn) {
  listener = typeof fn === "function" ? fn : null;
}

/** Called by a writer after its write succeeded. A listener that throws is said in the console; the write itself already happened. */
export function noteStoredChange() {
  if (!listener) return;
  try {
    listener();
  } catch (e) {
    console.warn("The Optimizer settings could not be queued for the app; they are kept in this browser.", e);
  }
}
