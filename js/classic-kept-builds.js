// The classic Lineups tab's recently generated builds kept on the server (NBA parity batch 11, rules repo 1:17 PM 11-29: "Builds and saved lineups kept on the server,
// not the browser"). Before this batch each GPP and Cash tab held its last build on the page only (lineup-tabs.js `results`), lost on a reload; now a finished
// build is kept on the server per slate (kept-builds.js, server/lineups/builds-routes.js), so it shows in another browser and after a reload, and a Discard or
// Remove build is kept there too. The page's tab state stays the page's: this module turns a tab's `results` into the kept record and back, and lays the
// server's list on the tabs when the slate on screen is read. On the public site the stand-in answers keptInBrowser and nothing changes (page-only, as before).
// Classic builds were never in the browser's storage, so there is nothing to copy up.
import { createKeptBuilds } from "./kept-builds.js?v=8c26e513a1";
import { classicSlateId, BUILD_MODES, shownTime } from "./kept-builds-core.js?v=8c26e513a1";

const client = createKeptBuilds();
let shownId = null; // the slate on screen
let hooks = { tabs: null, redraw: null };
let uidSeq = 0;
let lastNote = "";
const nextUid = () => `k${++uidSeq}`; // a restored card's page id (a fresh build's are lineup-optimizer.js's n1, n2, ...): never the same

/** The slate id of the board's season and week and `slateKey` (main or a second slate), or null. */
export const classicSlateIdOf = (board, slateKey) =>
  classicSlateId(board?.slate?.season, board?.slate?.week, slateKey || "main");

/** A tab's `results` as the server keeps it: the build's id, mode and time named as every kept build is (kept-builds-core.js), each lineup with its place in the build; the page-only card id and Saved flag left out. Pure. */
export function toRecord(results) {
  const { lineups, buildId, builtAt, mode, ...rest } = results;
  return {
    ...rest,
    id: buildId,
    mode: mode === "cash" ? "cash" : "gpp",
    at: builtAt,
    lineups: lineups.map((l, i) => {
      const { uid, saved, ...kept } = l;
      return { ...kept, index: Number.isInteger(l.index) ? l.index : i };
    }),
  };
}

/** A kept record as a tab's `results`: GPP's carries no mode (as a fresh GPP build), each card a new page id from `uid()`; its time is the server's stamp when it
 *  has one (batch 11 review: a fast browser clock never shows in a kept build's header), else the browser's. Pure. */
export function fromRecord(r, uid) {
  const { id, at, mode, lineups, ...rest } = r;
  return {
    ...rest,
    buildId: id,
    builtAt: shownTime(r),
    ...(mode === "cash" ? { mode: "cash" } : {}),
    lineups: lineups.map((l) => ({ ...l, uid: uid() })),
  };
}

/**
 * The server's list laid on the tabs (`tabs` = opt.tabs, changed in place): a tab showing the build the server keeps for its mode keeps its cards less any
 * discarded elsewhere; a tab showing another build (or none) shows the kept one (or none). A tab whose results made no lineups (its notes only) is the page's
 * alone and is left. Returns whether anything changed. Pure but for `tabs`.
 */
export function tabsFromList(tabs, list, uid) {
  let changed = false;
  for (const mode of BUILD_MODES) {
    const tab = tabs?.[mode];
    if (!tab || (tab.results && !(tab.results.lineups ?? []).length)) continue;
    const rec = list.find((b) => b.mode === mode) ?? null;
    const r = tab.results;
    if (rec && r && r.buildId === rec.id) {
      const held = new Set(rec.lineups.map((l) => l.index));
      const lineups = r.lineups.filter((l) => !Number.isInteger(l.index) || held.has(l.index));
      if (lineups.length !== r.lineups.length) {
        r.lineups = lineups;
        changed = true;
      }
      if (rec.keptAt && r.builtAt !== rec.keptAt) {
        r.builtAt = rec.keptAt;
        changed = true;
      } // this page's build, now kept: its header shows the server's stamp
      continue;
    }
    if (!rec && !r) continue;
    tab.results = rec ? fromRecord(rec, uid) : null;
    changed = true;
  }
  return changed;
}

function apply(id) {
  const s = client.slot(id);
  if (s.backend === "browser" || !hooks.tabs) return;
  const changed = tabsFromList(hooks.tabs, s.list, nextUid);
  const words = client.words(id);
  const drawn = `${client.blocking(id)}|${words}`;
  if (words && drawn !== lastNote) {
    const shown = Object.values(hooks.tabs).filter((tab) => tab.results?.lineups?.length);
    const notKept = shown.filter((tab) => client.notKept(id, tab.results.buildId)); // finding 1: a build not kept on the server says so on its own line
    for (const tab of notKept.length ? notKept : shown) Object.assign(tab, { saveError: words, saveTone: "warn" });
  }
  if (!changed && drawn === lastNote) return; // a read tried again that found the same: nothing to draw
  lastNote = drawn;
  hooks.redraw?.();
}
client.onChange((id) => {
  if (id === shownId) apply(id);
});

/** Every draw of the classic Optimizer and Lineups tab (lineup.js renderLineupPanel): when the slate on screen changed, its kept builds are read and shown. */
export function syncKeptBuilds(board, slateKey, tabs, redraw) {
  hooks = { tabs, redraw };
  const id = classicSlateIdOf(board, slateKey);
  if (id === shownId) return;
  shownId = id;
  if (id)
    client.read(id).then(() => {
      if (shownId === id) apply(id);
    });
}

/** A finished build (lineup-optimizer.js doGenerate) kept on the server; each card gets its place in the build first. One that made no lineups keeps nothing. */
export function keepClassicBuild(results, board) {
  if (!results?.buildId || !(results.lineups ?? []).length) return;
  results.lineups.forEach((l, i) => {
    if (!Number.isInteger(l.index)) l.index = i;
  });
  if (results.boardAt === undefined)
    results.boardAt = typeof board?.generatedAt === "string" ? board.generatedAt : null; // finding 7: the board it was built on, kept with it
  const id = classicSlateIdOf(board, results.slateKey);
  if (!id) return;
  client.read(id);
  client.change(id, { put: toRecord(results) });
}

/** Cards taken off a build on the page (Discard, Remove build), kept so on the server: `gone` the cards taken, `emptied` when none is left. */
export function discardClassicLineups(results, gone, board, emptied) {
  const id = classicSlateIdOf(board, results?.slateKey);
  if (!id || !results?.buildId) return;
  const index = gone.map((l) => l.index).filter(Number.isInteger);
  client.read(id); // the change waits for the first read to say where builds are kept
  if (emptied) client.change(id, { remove: results.buildId });
  else if (index.length) client.change(id, { discard: { id: results.buildId, index } });
}

/** What Recently generated says instead of "No new lineups" when it has no build: the kept builds being read or a failed read (tried again), else builds the
 *  server's file could not use (finding 2); "" when there is nothing to say. */
export const keptBuildsWords = () =>
  !shownId ? "" : client.blocking(shownId) ? client.words(shownId) : client.droppedText(shownId);

/**
 * Finding 7 (lead's call 11-30): a kept classic build made on an earlier board than the one served now is NOT refused (classic saves never were), but its
 * header says so in one short line: "made on an earlier board, 9:18 PM ET"; "" when it was made on this board or the board it was made on is not known. Pure.
 */
export function earlierBoardText(results, board) {
  const then = results?.boardAt;
  if (typeof then !== "string" || !then || typeof board?.generatedAt !== "string" || board.generatedAt === then)
    return "";
  const d = new Date(then);
  const clock = Number.isNaN(d.getTime())
    ? ""
    : d.toLocaleString("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" });
  return clock ? `made on an earlier board, ${clock} ET` : "made on an earlier board";
}

/** Test hook: a fresh client state. */
export function resetClassicKeptBuilds() {
  client.reset();
  shownId = null;
  lastNote = "";
}
