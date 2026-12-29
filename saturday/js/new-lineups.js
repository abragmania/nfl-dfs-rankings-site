// The NEW mark on the Lineups button, both slates; it goes when he opens the page, which wears no NEW of its own (Adam 12-29). Only the builds made by a Build pressed in this browser and not yet drawn on the Lineups page are kept (their
// ids, in the browser's storage), so everything older, loaded, saved or built on another computer counts as seen. A build's id is its own across slates and games.
export const NEW_KEY = "nfldfs.newLineups.v1";
const KEEP = 50; // newest first; older unopened builds have long been replaced or removed

let storageOf = () => globalThis.localStorage ?? null;
let memory = []; // stands in while the storage is blocked
const listeners = new Set();

function read() {
  try {
    const list = JSON.parse(storageOf().getItem(NEW_KEY) ?? "[]");
    return Array.isArray(list) ? list : [];
  } catch {
    return memory; // storage blocked or unreadable: this page still knows its own builds
  }
}

function write(list) {
  memory = list;
  try {
    storageOf().setItem(NEW_KEY, JSON.stringify(list));
  } catch (e) {
    console.warn("NEW lineups: the browser did not keep which builds are unseen", e);
  }
}

const changed = () => {
  for (const fn of [...listeners]) fn();
};

/** A Build just made lineups. */
export function markBuilt(id) {
  if (!id) return;
  write([id, ...read().filter((x) => x !== id)].slice(0, KEEP));
  changed();
}

/** Build `id` is drawn on Recently generated. */
export function markSeen(id) {
  const list = read();
  if (!list.includes(id)) return;
  write(list.filter((x) => x !== id));
  changed();
}

export const isUnseen = (id) => Boolean(id) && read().includes(id);

/** How many lineups of `builds` ([{id, lineups}]) have not been seen. */
export function unseenCount(builds) {
  const list = new Set(read());
  return builds.reduce((n, b) => n + (b && list.has(b.id) ? (b.lineups?.length ?? 0) : 0), 0);
}

/** The Lineups button's mark: NEW while some are unseen, else nothing. It never says how many (Adam 12-29); the phone bar copies it and its class. */
export const newMarkHtml = (fresh, attr = "", cls = "") =>
  fresh ? ` <b${attr ? ` ${attr}` : ""} class="${[cls, "new-mark"].filter(Boolean).join(" ")}">NEW</b>` : "";

/** The words of the button to the lineups while some are unseen. */
export const seeNewWords = (n) => `See ${n} new lineup${n === 1 ? "" : "s"}`;

export function onNewChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Test hook: the storage read and written, and nothing remembered. */
export function setNewStorage(getStorage) {
  storageOf = getStorage;
  memory = [];
}
