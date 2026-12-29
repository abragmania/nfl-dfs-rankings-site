// The NEW mark on freshly built lineups, both slates. Only the builds made by a Build pressed in this browser and not yet drawn on the Lineups page are kept (their
// ids, in the browser's storage), so everything older, loaded, saved or built on another computer counts as seen. A build's id is its own across slates and games.
export const NEW_KEY = "nfldfs.newLineups.v1";
const KEEP = 50; // newest first; older unopened builds have long been replaced or removed

let storageOf = () => globalThis.localStorage ?? null;
let memory = []; // stands in while the storage is blocked
const visit = new Map(); // build id -> the page ("classic" | "showdown") whose Lineups visit saw it first: its heading wears NEW until he leaves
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

/** A Build just made lineups. It also ends the NEW on any build seen earlier in this visit. */
export function markBuilt(id) {
  if (!id) return;
  visit.clear();
  write([id, ...read().filter((x) => x !== id)].slice(0, KEEP));
  changed();
}

/** Build `id` is drawn on `page`'s Recently generated. */
export function markSeen(id, page) {
  const list = read();
  if (!list.includes(id)) return;
  visit.set(id, page);
  write(list.filter((x) => x !== id));
  changed();
}

/** He left `page`'s Lineups. */
export function endVisit(page) {
  for (const [id, of] of visit) if (of === page) visit.delete(id);
}

export const isUnseen = (id) => Boolean(id) && read().includes(id);
/** Whether build `id`'s heading says NEW. */
export const wearsNew = (id) => visit.has(id) || isUnseen(id);

/** How many lineups of `builds` ([{id, lineups}]) have not been seen. */
export function unseenCount(builds) {
  const list = new Set(read());
  return builds.reduce((n, b) => n + (b && list.has(b.id) ? (b.lineups?.length ?? 0) : 0), 0);
}

/** A Lineups tab's count: `NEW n` while some are unseen (the phone bar copies it and its class), else the total, else nothing. */
export function countHtml(total, fresh, attr = "", cls = "") {
  if (!fresh && !(total > 0)) return "";
  const classes = [cls, fresh ? "new-mark" : ""].filter(Boolean).join(" ");
  return ` <b${attr ? ` ${attr}` : ""}${classes ? ` class="${classes}"` : ""}>${fresh ? `NEW ${fresh}` : total}</b>`;
}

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
  visit.clear();
}
