// The page half of keeping the Optimizer's settings on the app (upgrade job D, Adam 2:48 PM 12-24: the same settings, locks, excludes, team limits and
// Min/Max % on every computer and the phone). The browser's own storage stays what every Optimizer module reads and writes (memory.js, lineup.js,
// showdown/optimizer-state.js); this module keeps it and the app's copy (/api/opt-settings) together, per slate and game:
//   at page load, before app.js reads anything, it asks the app for the copy (waiting through an app restart, opt-sync-core.js waitForApp), puts in
//   the browser each slate or game the app has newer, and sends each only this browser has changed;
//   after a write (opt-sync-signal.js) it sends what changed a moment later, and at once, with fetch keepalive, when the page is hidden or closed;
//   each write names the app's stamp it was made on, so a stale page never replaces newer settings: it loads them instead (a page reload, since the
//   Optimizer modules hold their settings in memory), as it does when it comes back on screen and finds the app's copy has moved on;
//   a board or Showdown list of another week runs the comparison again.
// The app unreachable and sample mode leave the browser's copy working as before; the public site takes a published copy newer than the last it took and sends nothing.
import { getOptSettings, postOptSettings } from "./api.js?v=78efef820d";
import { onStoredChange } from "./opt-sync-signal.js?v=78efef820d";
import {
  MEMORY_KEY,
  BUILDER_KEY,
  SHOWDOWN_KEY,
  SYNC_KEY,
  weekPrefixes,
  localScopes,
  applyScope,
  planMerge,
  newerPublished,
  changedScopes,
  writeBodies,
  dataHash,
  waitForApp,
} from "./opt-sync-core.js?v=78efef820d";

const DEBOUNCE_MS = 1200; // a burst of clicks goes as one write
let synced = null; // {season, week, showdownWeeks} of the app's copy, once it answered; null keeps every write in the browser only
let readOnly = false; // the public site: the published copy is read, nothing is sent
let timer = null;
let reloading = false; // newer settings are on their way in: nothing more is sent from this page
let failed = false; // the app's copy could not be read
let newerNote = false; // a change made here gave way to newer settings
let boardWeek = null; // "season-week" of the last board seen
const askedWeeks = new Set(); // Showdown weeks already compared for, so a week the app does not list is asked once
let merging = Promise.resolve();
const inflight = new Set();
const pending = new Map(); // scope key -> the write on the wire
const notKept = new Map(); // scope key -> why the app did not keep it: said at the page's foot

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const weekId = (season, week) => `${Number(season)}-${Number(week)}`;

function browserStorage() {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch (e) {
    return null; // blocked storage: nothing to keep in step
  }
}

function readJson(st, key) {
  try {
    const v = JSON.parse(st.getItem(key) ?? "null");
    return isObject(v) ? v : {};
  } catch (e) {
    return {}; // a damaged copy is named by its own reader at the page's foot; here it is only an empty one
  }
}

const readStores = (st) => ({
  memory: readJson(st, MEMORY_KEY),
  builder: readJson(st, BUILDER_KEY),
  sd: readJson(st, SHOWDOWN_KEY),
});

const scopesOf = (stores, w) => localScopes(stores, w.season, w.week, w.showdownWeeks);

/** The sync records of the loaded weeks only: older weeks' records go, so the key never grows. */
function readRecords(st, w) {
  const raw = readJson(st, SYNC_KEY);
  const all = isObject(raw.scopes) ? raw.scopes : {};
  const prefixes = [];
  if (w.week !== null) {
    const p = weekPrefixes(w.season, w.week);
    prefixes.push(`classic:${p.classic}`, `showdown:${p.showdown}`);
  }
  for (const s of w.showdownWeeks) prefixes.push(`showdown:${weekPrefixes(s.season, s.week).showdown}`);
  return Object.fromEntries(Object.entries(all).filter(([k]) => prefixes.some((p) => k.startsWith(p))));
}

function writeRecords(st, records) {
  try {
    st.setItem(SYNC_KEY, JSON.stringify({ v: 1, scopes: records }));
    return true;
  } catch (e) {
    console.warn("The browser refused the Optimizer settings' stamps.", e);
    return false;
  }
}

/** Writes the three browser values back after the app's copies went in; false when the browser refused one. */
function writeStores(st, stores) {
  try {
    st.setItem(MEMORY_KEY, JSON.stringify({ v: 1, classic: {}, showdown: {}, ...stores.memory }));
    st.setItem(BUILDER_KEY, JSON.stringify(stores.builder));
    st.setItem(SHOWDOWN_KEY, JSON.stringify(stores.sd));
    return true;
  } catch (e) {
    console.warn("The browser refused the app's copy of the Optimizer settings; this page uses the browser's own.", e);
    return false;
  }
}

/** The line at the page's foot: settings not synced (naming each slate or game the app did not keep, G62), or newer ones loaded, or nothing. */
function renderFoot() {
  if (typeof document === "undefined") return;
  const lines = [];
  if (failed) lines.push("Settings not synced");
  else if (notKept.size) lines.push(`Settings not synced for ${notKept.size} slate${notKept.size === 1 ? "" : "s"}`);
  if (newerNote) lines.push("Newer settings loaded");
  let el = document.getElementById("opt-sync-foot");
  if (!lines.length) {
    if (el) el.hidden = true;
    return;
  }
  if (!el) {
    el = document.createElement("footer");
    el.id = "opt-sync-foot";
    el.className = "storage-foot";
    const after = document.getElementById("storage-foot");
    if (after?.parentNode) after.parentNode.insertBefore(el, after.nextSibling);
    else document.body.appendChild(el);
  }
  el.textContent = lines.join(" · ");
  el.title = failed ? "" : [...notKept.entries()].map(([k, why]) => `${k} (${why})`).join("; "); // which slate, and why, on the hover
  el.hidden = false;
}

function setFailed(value) {
  failed = value;
  renderFoot();
}

/** Loads the app's newer copy: the page starts again and its boot puts the copy in before any module reads a setting. */
function loadNewer() {
  if (reloading) return;
  reloading = true;
  window.location.reload();
}

/** The app's answer to a write. Only what it took is recorded; a kept (moved-on) scope means this page is stale. */
function noteAnswer(answer, sent) {
  if (!answer || answer.ok === false) {
    noteNotSent(sent, answer?.error?.message ?? "no answer");
    return;
  }
  const st = browserStorage();
  if (st && synced) {
    const records = readRecords(st, synced);
    for (const key of answer.taken ?? []) {
      notKept.delete(key);
      if (sent[key])
        records[key] = { stamp: answer.scopes?.[key]?.stamp ?? sent[key].stamp, hash: dataHash(sent[key].data) };
    }
    if (!writeRecords(st, records)) {
      synced = null; // without the stamps every later write would look stale
      failed = true;
    }
  }
  for (const r of answer.refused ?? []) notKept.set(r.key, r.why);
  for (const key of answer.full ?? []) notKept.set(key, "the week holds as many slates and games as the app keeps");
  renderFoot();
  if (answer.kept?.length) loadNewer();
}

/** A write that did not get through: its records stay as they were, so the next flush sends it again. */
function noteNotSent(sent, why) {
  for (const key of Object.keys(sent)) notKept.set(key, why);
  renderFoot();
}

/** Notes what is about to be sent, before it goes: an answer that never comes back must not make the app's copy of our own write look like another device's. The app's answer replaces the record. */
function noteSending(scopes) {
  const st = browserStorage();
  if (!st || !synced) return;
  const records = readRecords(st, synced);
  for (const [key, entry] of Object.entries(scopes))
    records[key] = { ...records[key], sent: [...(records[key]?.sent ?? []), dataHash(entry.data)].slice(-5) };
  writeRecords(st, records); // a refusal is logged there; the write still goes
}

/** Sends scopes ({key: {stamp, base, data}}) to the app. */
function send(scopes, keepalive = false) {
  noteSending(scopes);
  for (const body of writeBodies(scopes)) {
    const sent = JSON.parse(body).scopes;
    for (const [key, entry] of Object.entries(sent)) pending.set(key, entry);
    const run = postOptSettings(body, keepalive)
      .then((answer) => noteAnswer(answer, sent))
      .catch((e) => {
        console.warn("The Optimizer settings were not sent; they stay in this browser and go with the next write.", e);
        noteNotSent(sent, "not sent");
      })
      .finally(() => {
        for (const [key, entry] of Object.entries(sent)) if (pending.get(key) === entry) pending.delete(key);
        inflight.delete(run);
      });
    inflight.add(run);
  }
}

/** Sends what changed since the app last confirmed it; `keepalive` when the page is going away. Resolves when the writes on the wire have been answered (or have failed). */
export function flushOptSync(keepalive = false) {
  sendChanged(keepalive);
  return Promise.allSettled([...inflight]);
}

function sendChanged(keepalive) {
  if (timer !== null) {
    clearTimeout(timer);
    timer = null;
  }
  const st = browserStorage();
  if (!st || !synced || reloading) return;
  if (!keepalive && inflight.size) return schedule(); // one write at a time, each on the stamp the last one left
  const changed = changedScopes(scopesOf(readStores(st), synced), readRecords(st, synced), Date.now(), pending);
  for (const [key, entry] of Object.entries(changed)) {
    const onWire = pending.get(key);
    if (!onWire) continue;
    // a closing page cannot wait for the write on the wire: the same data goes as that write, newer data is built on it
    changed[key] =
      dataHash(onWire.data) === dataHash(entry.data)
        ? onWire
        : { stamp: Math.max(entry.stamp, onWire.stamp + 1), base: onWire.stamp, data: entry.data };
  }
  if (Object.keys(changed).length) send(changed, keepalive);
}

function schedule() {
  if (!synced) return;
  if (timer !== null) clearTimeout(timer);
  timer = setTimeout(() => flushOptSync(false), DEBOUNCE_MS);
}

/** The status line while the app restarts (#status, the line the board's load clears when it lands). */
function sayStatus(text) {
  const el = typeof document !== "undefined" ? document.getElementById("status") : null;
  if (!el) return;
  if (text) {
    el.textContent = text;
    el.dataset.optSyncWait = "1";
  } else if (el.dataset.optSyncWait) {
    el.textContent = "";
    delete el.dataset.optSyncWait;
  }
}

/**
 * Compares the app's copy (`answer`) with the browser's and puts them in step. At boot (`late` false) the app's newer copies go into the browser; on a
 * page already drawn they need the page started again, so nothing is written here.
 */
function merge(answer, late) {
  if (!answer || answer.ok === false) {
    if (answer?.error?.code !== "NO_SLATE") setFailed(true);
    return;
  }
  readOnly = Boolean(answer.keptInBrowser);
  if (!isObject(answer.scopes)) return; // sample mode: nothing is kept anywhere but here
  const w = {
    season: Number.isInteger(answer.season) ? answer.season : null,
    week: Number.isInteger(answer.week) ? answer.week : null,
    showdownWeeks: Array.isArray(answer.showdownWeeks) ? answer.showdownWeeks : [],
  };
  if (w.week !== null) boardWeek = weekId(w.season, w.week);
  const st = browserStorage();
  if (!st) return;
  const stores = readStores(st);
  const records = readRecords(st, w);
  const local = scopesOf(stores, w);
  // on the public site only a publish newer than the one a slate's or game's record names is compared: with no newer one, what was built on this device stays
  const theirs = readOnly ? newerPublished(local, records, answer.scopes) : answer.scopes;
  const plan = planMerge(local, records, theirs);
  // the public site sends nothing, so at load a newer published copy goes in wherever this browser's would have been sent; a page already drawn keeps its own
  if (readOnly && !late) for (const key of Object.keys(plan.push)) if (theirs[key]) plan.apply[key] = theirs[key];
  const applied = Object.entries(plan.apply);
  if (late && applied.length) return loadNewer();
  for (const [key, entry] of applied) applyScope(stores, key, entry.data);
  if (applied.length && !writeStores(st, stores)) return setFailed(true);
  for (const [key, entry] of applied) records[key] = { stamp: entry.stamp, hash: dataHash(entry.data) };
  for (const key of plan.same) records[key] = { stamp: answer.scopes[key].stamp, hash: dataHash(local[key]) };
  if (!writeRecords(st, records)) return setFailed(true);
  newerNote = newerNote || (!readOnly && plan.lost.length > 0);
  setFailed(false);
  if (readOnly) return;
  synced = w;
  const now = Date.now();
  const push = {};
  for (const [key, entry] of Object.entries(plan.push))
    push[key] = { stamp: Math.max(now, entry.base + 1), base: entry.base, data: entry.data };
  if (Object.keys(push).length) send(push);
}

/** Asks the app once more and compares, one comparison at a time. */
function compareAgain() {
  merging = merging
    .then(async () => merge(await getOptSettings(), true))
    .catch((e) => {
      console.warn("The Optimizer settings could not be compared with the app's copy.", e);
      setFailed(true);
    });
  return merging;
}

/** Each board that lands names its week; a week other than the compared one (an upload, or a boot with no slate) is compared again. */
export function noteBoardWeek(season, week) {
  if (!Number.isInteger(Number(season)) || !Number.isInteger(Number(week)) || week === null) return merging;
  const id = weekId(season, week);
  if (id === boardWeek) return merging;
  boardWeek = id;
  return compareAgain();
}

/** The same for the Showdown games listed: a game of a week not yet compared for. */
export function noteShowdownGames(games) {
  const known = new Set((synced?.showdownWeeks ?? []).map((w) => weekId(w.season, w.week)));
  if (boardWeek) known.add(boardWeek);
  let fresh = false;
  for (const g of games ?? []) {
    if (!Number.isInteger(g?.season) || !Number.isInteger(g?.week)) continue;
    const id = weekId(g.season, g.week);
    if (known.has(id) || askedWeeks.has(id)) continue;
    askedWeeks.add(id);
    fresh = true;
  }
  return fresh ? compareAgain() : merging;
}

/** The page is back on screen: the app's copy is read again, and one that moved on is loaded. */
export async function refreshOptSync() {
  if (readOnly || reloading) return;
  await Promise.allSettled([...inflight]);
  if (!synced) return compareAgain();
  let answer = null;
  try {
    answer = await getOptSettings();
  } catch (e) {
    console.warn("The app's copy of the Optimizer settings could not be read again.", e);
  }
  if (!answer || answer.ok === false || !isObject(answer.scopes)) return setFailed(true);
  setFailed(false);
  const st = browserStorage();
  if (!st) return;
  const records = readRecords(st, synced);
  const local = scopesOf(readStores(st), synced);
  let newer = false;
  for (const [key, theirs] of Object.entries(answer.scopes)) {
    if (records[key]?.stamp === theirs.stamp) continue;
    if (local[key] && dataHash(local[key]) === dataHash(theirs.data))
      records[key] = { stamp: theirs.stamp, hash: dataHash(theirs.data) };
    else newer = true;
  }
  if (newer) return loadNewer();
  writeRecords(st, records);
  flushOptSync(false); // anything that did not get through goes now
}

/**
 * Runs once per page load, before app.js reads any setting (opt-sync-boot.js). Never throws and never blocks past the restart wait: whatever fails leaves
 * the browser's own copy in use.
 */
export async function bootOptSync() {
  try {
    onStoredChange(schedule);
    window.addEventListener("pagehide", () => flushOptSync(true));
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") flushOptSync(true);
      else refreshOptSync();
    });
    const answer = await waitForApp({
      ask: getOptSettings,
      sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
      now: () => Date.now(),
      say: sayStatus,
    });
    merge(answer, false);
  } catch (e) {
    console.warn(
      "The Optimizer settings could not be compared with the app's copy; this page uses the browser's own.",
      e,
    );
    setFailed(true);
  }
}
