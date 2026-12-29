// Static replacement for public/js/api.js on the published site (copied over out/js/api.js by tools/publish.mjs).
// Exports EXACTLY the same names as the real file. Reads fetch the files baked at publish time by RELATIVE url (the
// site lives under a sub-path). The Optimizer works (DECISIONS.md D69): it runs in the visitor's browser on the
// published board, and lineups saved here are kept only in this browser (site-lineups.js), each marked as saved on
// this device; the app's own saved lineups stay read-only. Stars, notes, typed numbers, the per-cell reset and Reset
// all work too (D71): the visitor's changes are kept in this browser (site-overrides.js) and merged over the baked
// board by the app's own remerge, and the board, the Optimizer and lineup saves all use the merged board. Every other
// write rejects with one plain message. Nothing here touches the network or the page at import time.
import {
  pageStorage,
  readDeviceLineups,
  buildDeviceLineup,
  saveDeviceLineup,
  deleteDeviceLineup,
  buildDevicePatch,
  updateDeviceLineup,
  weekKeys,
  sortedNewestFirst,
  STORAGE_UNAVAILABLE_MESSAGE,
  storageKey,
  spotDeviceList,
} from "./site-lineups.js?v=01bb536e5c";
import {
  boardWithEdits,
  putEdits,
  resetPlayerEdits,
  resetAllEdits,
  classicAdapter,
  effectiveStatus,
} from "./site-overrides.js?v=01bb536e5c";
import { findDuplicate } from "../server/lineups/duplicate.js?v=01bb536e5c";
import { FILL_COUNT } from "../server/lineup/classic-fill.js?v=01bb536e5c";
import { lineupModeOf } from "../server/lineups/validate.js?v=01bb536e5c";
import { readTab, tabOfMode } from "../server/showdown/override-tabs.js?v=01bb536e5c"; // the app routes' tab reading, one copy (optimizer standard Part F)
import { buildCard, precheck, identityOf } from "../server/playercard/build.js?v=01bb536e5c";
import { ndcAbbr, teamFileUrl, gamelogUrl, teamFileProblem, gamelogProblem } from "../server/playercard/ndc-files.js?v=01bb536e5c";
import {
  loadMainEngine,
  visitorMainBoard,
  readMainBody,
  changeMainBody,
  carryProjectionToMain,
  clearMainChoices,
  NOT_APPLIED_SENTENCE,
} from "./site-main-sources.js?v=01bb536e5c";
import { loadEngine, readBody, changeBody, applyAllBody, BOARD_URL } from "./site-sd-sources.js?v=01bb536e5c";
import { BAD_SLATE_MESSAGE } from "../server/sources/selection-core.js?v=01bb536e5c";
import {
  classicFullOf,
  hasCashLineup,
  listClassicEntries,
  uploadClassicEntries,
  exportClassicEntries,
} from "./site-entries.js?v=01bb536e5c";
import { createWorkerRunner, endedSiteResult } from "./site-worker.js?v=01bb536e5c";
import { sitePull, refreshThroughCloud, uploadThroughCloud } from "./site-pull.js?v=01bb536e5c"; // the header's Pull now, Refresh and the salary uploads: the cloud job through GitHub's API
import { getJson, publishMeta } from "./site-fetch.js?v=01bb536e5c"; // Part 4 item 7: every baked read revalidates

export const READ_ONLY_MESSAGE = "Read-only on the live site. Do this in the app on your computer.";

function readOnly() {
  return Promise.reject(new Error(READ_ONLY_MESSAGE));
}

export function isSampleMode() {
  return false;
}

// The site has no sample mode (isSampleMode is always false); a caller that still asks for the refusal gets the
// site's read-only refusal.
export function sampleRefusal() {
  return readOnly();
}

// The header's Current | TwoGun switch: both boards are baked. The visitor's last choice is kept in this browser, else
// the mode the app was in when published (meta.defaultMode), else Current.
const MODE_KEY = "nfldfs-site-mode";
const BOARD_FILE = { current: "baked/board.json", twogun: "baked/board-twogun.json" };
const BOARD_FILE_CASH = { current: "baked/board-cash.json", twogun: "baked/board-twogun-cash.json" }; // the Cash tab's own typed numbers, baked beside GPP's (optimizer standard Part F)
const boardFile = (mode, tab) => (tab === "cash" ? BOARD_FILE_CASH : BOARD_FILE)[mode];
let chosenMode = null;
async function activeMode() {
  if (chosenMode) return chosenMode;
  let mode = null;
  try {
    mode = pageStorage()?.getItem(MODE_KEY) ?? null;
  } catch {
    /* storage switched off: the published default shows */
  }
  if (!Object.hasOwn(BOARD_FILE, mode)) {
    const meta = await publishMeta(); // Part 4 item 7: the page load's one meta read (site-fetch.js)
    if (meta) mode = meta.defaultMode;
    else console.warn("site mode: baked/meta.json could not be read, so the Current board is shown");
  }
  chosenMode = Object.hasOwn(BOARD_FILE, mode) ? mode : "current";
  return chosenMode;
}

// A fresh copy of the baked board (the app may adjust what it is handed) with this browser's override changes merged
// in, so a reload keeps them. `tab` "cash": the Cash tab's board and typed numbers; absent is GPP's (optimizer standard Part F).
export async function getBoard(tab) {
  const asked = readTab(tab);
  if (asked.error) return siteError("VALIDATION_ERROR", asked.error);
  return visitorBoard(await getJson(boardFile(await activeMode(), asked.tab)), asked.tab);
}

export async function getSlate() {
  return getJson("baked/slate.json");
}

// The player card (D6): the app's own builder, run in the browser on his baked row and his club's two NFLDepthCharts files.
const ndcFiles = new Map();
function ndcFile(url, problem, check) {
  if (!ndcFiles.has(url)) {
    const p = getJson(url).then((data) => {
      const bad = problem(data, check);
      if (bad) throw new Error(bad);
      return { data, fetchedAt: new Date().toISOString(), stale: false };
    });
    p.catch(() => ndcFiles.delete(url));
    ndcFiles.set(url, p);
  }
  return ndcFiles.get(url);
}

/** The GM tab's depth chart, read straight from NFLDepthCharts as the card's files are. */
export async function getDepth(dkTeam) {
  const board = await baked("baked/board.json");
  const season = board?.slate?.season;
  const abbr = ndcAbbr(dkTeam);
  if (!abbr) return siteError("UNKNOWN_TEAM", "That is not one of the 32 clubs.");
  if (!Number.isInteger(season)) return siteError("NO_SLATE", "The published slate carries no season.");
  try {
    const team = await ndcFile(teamFileUrl(abbr), teamFileProblem, { abbr, season });
    return { ok: true, generatedAt: new Date().toISOString(), stale: [], team };
  } catch (e) {
    return siteError("SOURCE_UNAVAILABLE", `NFLDepthCharts' team file for ${abbr} could not be read: ${e.message}`);
  }
}

/** The Matchups tab's figures, baked at publish (tools/publish.mjs). */
export async function getMatchupGrid() {
  try {
    return await baked("baked/matchup-grid.json");
  } catch (e) {
    return siteError("NOT_PUBLISHED", "not published with this copy of the site.");
  }
}

/** The week-by-week team numbers, baked at publish (tools/publish.mjs). */
export async function getTeamWeeks() {
  try {
    return await baked("baked/team-weeks.json");
  } catch (e) {
    return siteError("NOT_PUBLISHED", "not published with this copy of the site.");
  }
}

export async function getPlayerCard(id, sd = null) {
  const board = await baked(sd ? `baked/showdown/${encodeURIComponent(sd)}/board.json` : "baked/board.json");
  const found = Array.isArray(board?.rows)
    ? board.rows.find((r) => String(r.id) === String(id) || (r.cptId != null && String(r.cptId) === String(id)))
    : null;
  if (!found) return siteError("UNKNOWN_PLAYER", "That player is not on the published slate.");
  const season = board.slate?.season;
  if (!Number.isInteger(season)) return siteError("NO_SLATE", "The published slate carries no season.");
  const row = identityOf(found);
  const done = (body) => ({ ok: true, generatedAt: new Date().toISOString(), stale: [], ...body });
  const early = precheck(row);
  if (early) return done({ ...early, source: null });
  const abbr = ndcAbbr(row.team);
  const [team, gamelog] = await Promise.allSettled([
    ndcFile(teamFileUrl(abbr), teamFileProblem, { abbr, season }),
    ndcFile(gamelogUrl(abbr), gamelogProblem, { abbr, season }),
  ]);
  // G68: a team file that cannot be read drops only its own part; with the game log also unreadable there is nothing to show.
  if (team.status === "rejected" && gamelog.status === "rejected")
    return siteError(
      "SOURCE_UNAVAILABLE",
      `NFLDepthCharts' team file for ${abbr} could not be read: ${team.reason.message}`,
    );
  return done(
    buildCard(row, {
      team: team.status === "fulfilled" ? team.value : null,
      teamError:
        team.status === "rejected"
          ? `NFLDepthCharts' team file for ${abbr} could not be read: ${team.reason.message}`
          : null,
      gamelog: gamelog.status === "fulfilled" ? gamelog.value : null,
      gamelogError:
        gamelog.status === "rejected"
          ? `NFLDepthCharts' game-log file for ${abbr} could not be read: ${gamelog.reason.message}`
          : null,
    }),
  );
}

// The baked board and slate for the Optimizer and device saves, fetched once per page and kept apart from what
// getBoard hands the app, which may adjust its copy. Adam can publish again while a page is open: a board fetched
// later whose slate (season, week, upload time) is not the cached slate's is refused with SITE_UPDATED (sameSlate),
// so the visitor's changes are never merged onto a slate the page did not load.
const bakedCache = new Map();
function baked(url) {
  if (!bakedCache.has(url)) {
    const p = getJson(url);
    p.catch(() => bakedCache.delete(url)); // a failed fetch is tried again next time
    bakedCache.set(url, p);
  }
  return bakedCache.get(url);
}

function siteError(code, message) {
  return { ok: false, generatedAt: new Date().toISOString(), stale: [], error: { code, message } };
}

const builtRefusal = (built) =>
  built.code
    ? { ...siteError(built.code, built.error), duplicateOf: built.duplicateOf }
    : siteError("VALIDATION_ERROR", built.error);

/** The published week, or null when the baked slate cannot say. */
async function publishedWeek() {
  const pub = await publishedSlate();
  return pub ? { season: pub.season, week: pub.week } : null;
}

/** The baked board of `tab` with this browser's override changes, for the Optimizer and device saves (D55: a star made here counts). */
async function bakedVisitorBoard(tab = "gpp") {
  return visitorBoard(await baked(boardFile(await activeMode(), tab)), tab);
}

/** The published week and the baked slate (its games, for the remerge), or null when the slate cannot say. */
async function publishedSlate() {
  const slate = await baked("baked/slate.json");
  if (!slate || slate.ok === false || slate.season == null || slate.week == null) return null;
  return { season: slate.season, week: slate.week, slate };
}

const SITE_UPDATED = () => siteError("SITE_UPDATED", "The site was updated; reload the page.");

/** Whether `board` was built from the cached baked slate (a publish since the page loaded makes them differ). */
function sameSlate(board, slate) {
  const b = board?.slate ?? {};
  return b.season === slate.season && b.week === slate.week && (b.uploadedAt ?? null) === (slate.uploadedAt ?? null);
}

/** `board` with this browser's source choices and override changes for `tab` of the published week (site-main-sources.js, site-overrides.js). `mode`: the side `board` is (the active one by default). */
async function visitorBoard(board, tab = "gpp", mode = null) {
  if (!board || board.ok === false || !Array.isArray(board.rows)) return board;
  let pub;
  try {
    pub = await publishedSlate();
  } catch (e) {
    console.warn("site overrides: the baked slate could not be read, so the published board is shown", e);
    return board;
  }
  if (!pub) return board;
  if (!sameSlate(board, pub.slate)) return SITE_UPDATED();
  return boardWithEdits(
    await sourcedBoard(board, pub, tab, mode),
    pub.slate,
    pageStorage(),
    pub.season,
    pub.week,
    classicAdapter(tab),
  );
}

/**
 * `board` (as baked, for the side `mode` and `tab`) made again from the slate's engine inputs for this browser's source choices, by the app's own code
 * (site-main-sources.js); as baked when the visitor has none, or when the inputs were not published (the Sources page then says the choices are made in the app).
 */
async function sourcedBoard(board, pub, tab = "gpp", mode = null) {
  try {
    const storage = pageStorage();
    // The In / Out in force (Adam's with this browser's) goes into the board: a man TwoGun calls OUT whom the visitor marks In keeps his figure (select.js dropsHisFigure).
    const status = effectiveStatus(board, storage, pub.season, pub.week, classicAdapter(tab));
    return visitorMainBoard({
      storage,
      season: pub.season,
      week: pub.week,
      mode: mode ?? (await activeMode()),
      tab,
      bakedBoard: board,
      engine: await loadMainEngine(getJson),
      status,
    });
  } catch (e) {
    // G62: a board that cannot be made leaves the published figures, and the board says so (the Sources page foot), not only the console.
    console.warn("site sources: the visitor's source choices were not applied", e);
    return board && board.ok !== false
      ? { ...board, siteNotes: [...(board.siteNotes ?? []), NOT_APPLIED_SENTENCE] }
      : board;
  }
}

// The override writes (PUT /api/overrides, DELETE /api/overrides/:id, DELETE /api/overrides, each with a `tab`) on a fresh copy of the
// baked board of that tab. Answers as the routes do: the whole merged board, or {ok:false, error} (storage switched off, or a
// value the app would refuse), leaving the board and the saved changes as they were.
async function overrideWrite(tab, change) {
  const asked = readTab(tab);
  if (asked.error) return siteError("VALIDATION_ERROR", asked.error);
  const [board, pub] = await Promise.all([getJson(boardFile(await activeMode(), asked.tab)), publishedSlate()]);
  if (!board || board.ok === false || !Array.isArray(board.rows) || !pub) {
    return board?.ok === false ? board : siteError("NO_SLATE", "No slate has been uploaded yet.");
  }
  if (!sameSlate(board, pub.slate)) return SITE_UPDATED();
  const result = change(
    pageStorage(),
    pub.season,
    pub.week,
    await sourcedBoard(board, pub, asked.tab),
    pub.slate,
    classicAdapter(asked.tab),
  );
  return result.error ? siteError(result.error.code, result.error.message) : result.board;
}

/** The app's saved lineups (baked, read-only) plus this device's, newest first, as GET /api/lineups answers. A device lineup the app also holds (same men, mode and slate) is
 *  left out of the list, so Saved shows and counts one set once; the device's copy stays in its storage. */
async function lineupsWithDevice(appLineups) {
  const wk = await publishedWeek();
  const device = wk ? readDeviceLineups(pageStorage(), wk.season, wk.week) : [];
  const app = appLineups ?? [];
  return sortedNewestFirst([...app, ...device.filter((d) => !findDuplicate(d.slots, lineupModeOf(d), d.slate, app))]);
}

async function appLineups() {
  const data = await baked("baked/lineups.json");
  return data && data.ok !== false && Array.isArray(data.lineups) ? data.lineups : [];
}

export async function getLineups() {
  const data = await getJson("baked/lineups.json");
  if (!data || data.ok === false) return data;
  return { ...data, lineups: await lineupsWithDevice(Array.isArray(data.lineups) ? data.lineups : []) };
}

// NBA parity batch 11: the app keeps the recently generated builds on its server (/api/builds); the site has no server, so it answers keptInBrowser and the
// pages keep them exactly as before (the Showdown builds in this browser's storage, showdown/lineups-store.js; classic's on the page).
export async function getKeptBuilds() {
  return { ok: true, keptInBrowser: true, builds: [] };
}

export async function postKeptBuilds() {
  return { ok: true, keptInBrowser: true, builds: [] };
}

// Upgrade job D: the app keeps the Optimizer's settings on its server (/api/opt-settings) for every computer. The site has no server: it serves what was saved
// in the app when it was published, read-only (opt-sync.js puts it into this browser), and a visitor's changes stay in the browser (D71).
export async function getOptSettings() {
  try {
    return { ...(await getJson("baked/opt-settings.json")), keptInBrowser: true };
  } catch (e) {
    console.warn("site mode: the published Optimizer settings could not be read", e);
    return { ok: false, keptInBrowser: true };
  }
}

export async function postOptSettings() {
  return { ok: true, keptInBrowser: true, scopes: {} };
}

// POST /api/refresh: the cloud pull, which refreshes the main slate and the Showdowns (site-pull.js). A slate with its own page (Saturday, say) is refreshed only by the computer
// that runs its app, so its page says that and starts nothing.
export async function postRefresh(opts) {
  const board = await baked("baked/board.json").catch(() => null);
  const own = (board?.sideSlates ?? []).find((s) => s?.current);
  if (own)
    return siteError(
      "SIDE_SLATE",
      `the ${own.label} slate is refreshed only by the computer that makes its page. Refresh on the main slate's page covers the main slate and the Showdowns.`,
    );
  return refreshThroughCloud(opts);
}

// Pull now (D71 as amended 12-04): the button starts the cloud job on GitHub with the visitor's own key and follows it (site-pull.js); nothing runs at import time.
export function postPullNow() {
  return sitePull().press();
}

export async function getPullStatus() {
  return sitePull().status();
}

/** The site makes no TwoGun read, so a hidden page changes nothing (public/js/api.js's twin). */
export const pageIsHidden = () => false;

export async function getMode() {
  return { ok: true, mode: await activeMode() };
}

// The header's Current | TwoGun switch is a preset over every source choice, as in the app, so this browser's source choices for the week go with it:
// after a change the board reads as its own choices and a click on either side must land on that side's own board.
async function clearSourceChoices() {
  try {
    const pub = await publishedSlate();
    const cleared = pub ? clearMainChoices(pageStorage(), pub.season, pub.week) : { ok: true };
    if (cleared.error)
      console.warn(
        "site sources: the saved source choices could not be cleared by the mode switch",
        cleared.error.message,
      );
  } catch (e) {
    console.warn("site sources: the saved source choices could not be cleared by the mode switch", e);
  }
}

// POST /api/mode: answers the board in the new mode, as the route does; nothing leaves the browser. A board that cannot
// be read or merged leaves the mode as it was.
export async function postMode(mode) {
  if (!Object.hasOwn(BOARD_FILE, mode)) return siteError("VALIDATION_ERROR", "mode must be one of current, twogun");
  const file = await getJson(BOARD_FILE[mode]);
  if (file && file.ok !== false && Array.isArray(file.rows)) await clearSourceChoices();
  const board = await visitorBoard(file, "gpp", mode);
  if (!board || board.ok === false || !Array.isArray(board.rows))
    return board?.ok === false ? board : siteError("NO_SLATE", "No slate has been uploaded yet.");
  chosenMode = mode;
  try {
    pageStorage()?.setItem(MODE_KEY, mode);
  } catch {
    /* storage switched off: the choice lasts until the page is closed */
  }
  return board;
}

// Each takes the app's `tab` (absent: GPP); a star or a note is kept once for both tabs (site-overrides.js).
export function putOverrides(patch, tab) {
  return overrideWrite(tab, (storage, season, week, board, slate, adapter) =>
    putEdits(storage, season, week, board, slate, patch, adapter),
  );
}

export function deleteAllOverrides(tab) {
  return overrideWrite(tab, (storage, season, week, board, slate, adapter) =>
    resetAllEdits(storage, season, week, board, slate, adapter),
  );
}

export function deleteOverride(playerId, tab) {
  return overrideWrite(tab, (storage, season, week, board, slate, adapter) =>
    resetPlayerEdits(storage, season, week, board, slate, String(playerId), adapter),
  );
}

// A Showdown game's Sources page on the site (site-sd-sources.js): `patch` is { showdown: <game key>, op: "probe" | "read" | "change" | "apply-all", change? }, the page's own
// calls (public/js/sources-page-board.js makeSiteShowdownApi). Answers { ok: true, body } (the page body), { ok: true } for a probe, or the site's refusal with the app's sentence.
// Kept in this browser; nothing is sent anywhere. "apply-all" also copies the game's Projections section onto the main slate's choices, as the app copies it.
async function showdownSourcesCall({ showdown: gameKey, op, change }) {
  try {
    if (typeof gameKey !== "string" || !/^[A-Za-z0-9_.-]+$/.test(gameKey) || gameKey.includes(".."))
      return siteError("BAD_SLATE", BAD_SLATE_MESSAGE);
    const engine = await loadEngine(gameKey, getJson);
    if (op === "probe") return engine.payload ? { ok: true } : siteError("ENGINE_INPUTS_MISSING", engine.problem);
    const bakedBoard = await getJson(BOARD_URL(gameKey)); // read afresh each time, so inputs read before a newer publish are noticed (engineFresh)
    const storage = pageStorage();
    const answer = (r) => (r.error ? siteError(r.error.code, r.error.message) : { ok: true, body: r.body });
    if (op === "read") return answer(readBody({ storage, gameKey, engine, bakedBoard }));
    if (op === "change") return answer(changeBody({ storage, gameKey, engine, bakedBoard, change }));
    if (op === "apply-all") {
      const index = await getJson("baked/showdown/index.json");
      const gameKeys = (Array.isArray(index?.showdowns) ? index.showdowns : [])
        .map((s) => s?.key)
        .filter((k) => typeof k === "string");
      // The main slate takes the game's Projections section as the app copies it (carryProjectionToMain); with no main slate published nothing is carried, and that is said.
      const mainStep = async (projection) => {
        const step = await mainSourcesStep((ctx) => carryProjectionToMain({ ...ctx, projection }));
        return step.error?.code === "NO_SLATE"
          ? { changed: false, notes: ["No main slate is published, so nothing was carried to it."] }
          : step;
      };
      const r = await applyAllBody({ storage, gameKey, engine, bakedBoard, gameKeys, getJson, mainStep });
      return r.error ? siteError(r.error.code, r.error.message) : { ok: true, body: r.body };
    }
    return siteError("VALIDATION_ERROR", "Say what to do: read, change or apply to every game.");
  } catch (e) {
    console.error("showdown sources: failed", e);
    return siteError("SOURCES_FAILED", "Could not read or keep the source choices on this device.");
  }
}

/**
 * One step on the main slate's source choices (site-main-sources.js), on the GPP board of the side on show as published: `work(ctx)` gets { storage, season, week,
 * mode, engine, bakedBoard } and answers as the step does. A slate published since the page loaded is refused, as every other write is.
 */
async function mainSourcesStep(work) {
  const first = await mainSourcesStepOnce(work);
  if (first?.error?.code !== "SITE_UPDATED") return first;
  // Right after a publish GitHub Pages can answer one file new and another old for a moment, so the inputs and the board disagree on
  // the first read (Adam's walk of 12-24: the Sources tables gone until reopened). The refusal comes before anything is kept, and the
  // stale inputs were dropped (forgetMainEngine), so one fresh read of both is taken; a slate that really changed is still refused.
  return mainSourcesStepOnce(work);
}

async function mainSourcesStepOnce(work) {
  const mode = await activeMode();
  const [pub, bakedBoard, engine] = await Promise.all([
    publishedSlate(),
    getJson(BOARD_FILE[mode]),
    loadMainEngine(getJson),
  ]);
  if (!pub || !bakedBoard || bakedBoard.ok === false || !Array.isArray(bakedBoard.rows))
    return { error: bakedBoard?.error ?? { code: "NO_SLATE", message: "No slate has been uploaded yet." } };
  if (!sameSlate(bakedBoard, pub.slate)) return { error: SITE_UPDATED().error };
  return work({ storage: pageStorage(), season: pub.season, week: pub.week, mode, engine, bakedBoard });
}

// The main slate's Sources page on the site (site-main-sources.js): `patch` is { slate: "main", op: "probe" | "read" | "change", change? }, the page's own calls
// (public/js/sources-page-board.js makeSiteMainApi). Answers { ok: true, body } (the page body), { ok: true } for a probe, or the site's refusal with the app's sentence.
// Kept in this browser; nothing is sent anywhere. A Showdown game's calls carry { showdown: <game key> } instead (showdownSourcesCall).
export async function postSources(patch) {
  if (patch && typeof patch === "object" && !Array.isArray(patch) && Object.hasOwn(patch, "showdown"))
    return showdownSourcesCall(patch);
  if (!patch || typeof patch !== "object" || patch.slate !== "main")
    return siteError("VALIDATION_ERROR", "Say which slate's source choices: the main slate or a Showdown game.");
  try {
    if (patch.op === "probe") {
      const engine = await loadMainEngine(getJson);
      return engine.payload ? { ok: true } : siteError("ENGINE_INPUTS_MISSING", engine.problem);
    }
    if (patch.op !== "read" && patch.op !== "change")
      return siteError("VALIDATION_ERROR", "Say what to do: read or change.");
    const r = await mainSourcesStep((ctx) =>
      patch.op === "read" ? readMainBody(ctx) : changeMainBody({ ...ctx, change: patch.change }),
    );
    return r.error ? siteError(r.error.code, r.error.message) : { ok: true, body: r.body };
  } catch (e) {
    console.error("main sources: failed", e);
    return siteError("SOURCES_FAILED", "Could not read or keep the source choices on this device.");
  }
}

export function postProjectionsPaste() {
  return readOnly();
}

// POST /api/slate/upload: the salary file goes to the private data repo and the cloud job saves it through the app's own route, then pulls and publishes (site-pull.js).
export function uploadCsv(text, opts) {
  return uploadThroughCloud("main", text, opts);
}

/** GET /api/slate/side: the slate as the published board lists it (its page is made by a computer, so there is no set-up to follow here). */
export async function getSideSlate(key) {
  const board = await baked("baked/board.json");
  const side = (board?.sideSlates ?? []).find((s) => s?.key === key);
  return side ? { ok: true, sideSlate: side } : siteError("NO_SLATE", "There is no such slate for the loaded week.");
}

// The Optimizer's work runs in a module worker (opt-worker.js) when the browser allows one, else on the page's thread
// (site-worker.js, the one copy of the runner, which the Showdown Optimizer uses too).
const GENERATE_FAILED = () => siteError("LINEUP_GENERATE_FAILED", "Could not make lineups.");

const runGenerate = createWorkerRunner({
  kind: "classic",
  failed: GENERATE_FAILED,
  busy: () => siteError("GENERATE_BUSY", "Lineups are already being made; try again when that finishes."), // the route's own 409, so a Build waits out the quiet Left out build (lineup-left-out-panel.js)
  finish: async (args, partial, reason) =>
    (await import("./site-generate.js?v=01bb536e5c")).classicResponse({
      ...args,
      partial: endedSiteResult(partial, reason, args.fill ? FILL_COUNT : (args.body?.settings?.count ?? 1)),
    }),
  onPage: async (args, deadline) => (await import("./site-generate.js?v=01bb536e5c")).classicResponse({ ...args, deadline }),
});

// Body and answer as POST /api/lineup/fill (Classic Fill the rest), on the Build's own runner: one search at a time, as the
// app's one build slot, and Stop ends it. Nothing is stored.
export async function postLineupFill(payload) {
  const failed = () => siteError("LINEUP_FILL_FAILED", "Could not fill the rest of this lineup.");
  try {
    const answer = await runGenerate(async () => {
      const [board, slate] = await Promise.all([
        bakedVisitorBoard(tabOfMode(payload?.settings?.mode)),
        baked("baked/slate.json"),
      ]);
      return { board, slate, body: payload, fill: true };
    });
    return answer.error?.code === "LINEUP_GENERATE_FAILED" ? failed() : answer;
  } catch (e) {
    console.error("lineup fill: failed", e);
    return failed();
  }
}

/** Ends the build in hand with the lineups finished so far (the Stop button). */
export function stopLineupGenerate() {
  return runGenerate.stop();
}

/** False on the page-thread fallback, where nothing can answer a click until the build is done. */
export const canStopLineupGenerate = () => runGenerate.canStop();

// POST /api/lineup-spots (NBA parity batch 12, Spots on Saved) in the browser: the visitor's own lineups of the slate take spots in this browser's storage, by the
// route's own rules (site-lineups.js spotDeviceList); the published app lineups keep theirs. Answers as the route: {lineups}, or a refusal carrying them.
export async function postLineupSpots(body) {
  const [wk, app] = await Promise.all([publishedWeek(), appLineups()]);
  if (!wk) return siteError("NO_SLATE", "No slate has been uploaded yet.");
  const slate = typeof body?.slate === "string" && body.slate ? body.slate : "main";
  const r = spotDeviceList(
    pageStorage(),
    storageKey(wk.season, wk.week, slate),
    app.filter((l) => (l.slate || "main") === slate),
    body,
  );
  const lineups = await lineupsWithDevice(app);
  if (r.code) return { ...siteError(r.code, r.error), lineups };
  if (r.status === "refused")
    return { ...siteError("DEVICE_STORAGE_UNAVAILABLE", STORAGE_UNAVAILABLE_MESSAGE), lineups };
  return { ok: true, generatedAt: new Date().toISOString(), stale: [], lineups };
}

// Body and answer as POST /api/lineup/generate. Existing lineups (uniqueness and exposure) are this device's saved
// lineups of the week; the app's own saved lineups are never counted (D69). Never throws: there is no server on the
// site, so a failure is answered as the route's own LINEUP_GENERATE_FAILED, never as an unreachable server.
export async function postLineupGenerate(payload) {
  try {
    return await runGenerate(async () => {
      const [board, slate, wk] = await Promise.all([
        bakedVisitorBoard(tabOfMode(payload?.settings?.mode)),
        baked("baked/slate.json"),
        publishedWeek(),
      ]); // a Cash build on Cash's own typed numbers, as the route
      const saved = wk ? readDeviceLineups(pageStorage(), wk.season, wk.week) : [];
      return { board, slate, body: payload, saved };
    });
  } catch (e) {
    console.error("lineup generate: failed", e);
    return GENERATE_FAILED();
  }
}

// Body and answer as POST /api/lineup/swaps (upgrade C item L1): a card's swap list on the published board of the card's tab, by the route's own pure
// function (server/lineup/swap-list.js swapAnswer). Nothing is stored.
export async function postLineupSwaps(payload) {
  try {
    const [board, slate] = await Promise.all([bakedVisitorBoard(tabOfMode(payload?.mode)), baked("baked/slate.json")]);
    if (!board || board.ok === false)
      return board?.ok === false ? board : siteError("NO_SLATE", "No slate has been uploaded yet.");
    const { swapAnswer } = await import("../server/lineup/swap-list.js?v=01bb536e5c");
    const answer = swapAnswer(payload, {
      rows: board.rows ?? [],
      secondSlates: Array.isArray(board.slates) ? board.slates : [],
      cap: slate?.cap ?? slate?.salaryCap ?? undefined,
    });
    if (answer.error) return siteError("VALIDATION_ERROR", answer.error);
    return { ok: true, generatedAt: new Date().toISOString(), stale: [], ...answer };
  } catch (e) {
    console.error("lineup swaps: failed", e);
    return siteError("LINEUP_SWAPS_FAILED", "Could not list the swaps.");
  }
}

// Body and answer as POST /api/lineups, but the lineup is kept in this browser only (site-lineups.js).
export async function postLineup(payload) {
  const [board, wk, app] = await Promise.all([
    bakedVisitorBoard(tabOfMode(payload?.mode)),
    publishedWeek(),
    appLineups(),
  ]); // saved on its own mode's tab, as the route
  if (!board || board.ok === false || !wk)
    return board?.ok === false ? board : siteError("NO_SLATE", "No slate has been uploaded yet.");
  const storage = pageStorage();
  const others = [...app, ...readDeviceLineups(storage, wk.season, wk.week)];
  const built = buildDeviceLineup(payload, board, others);
  if (built.error) return builtRefusal(built);
  if (!saveDeviceLineup(storage, wk.season, wk.week, built.slateKey, built.entry)) {
    return siteError("DEVICE_STORAGE_UNAVAILABLE", STORAGE_UNAVAILABLE_MESSAGE);
  }
  return {
    ok: true,
    generatedAt: new Date().toISOString(),
    stale: [],
    lineup: built.entry,
    lineups: await lineupsWithDevice(app),
  };
}

// Only a lineup saved on this device can be deleted; the app's saved lineups are read-only here.
export async function deleteLineup(id) {
  const [wk, app] = await Promise.all([publishedWeek(), appLineups()]);
  if (!wk) return siteError("NO_SLATE", "No slate has been uploaded yet.");
  const result = deleteDeviceLineup(pageStorage(), wk.season, wk.week, id);
  if (result === "refused")
    return siteError(
      "DEVICE_STORAGE_UNAVAILABLE",
      "This browser is not letting the site change its saved lineups (storage is switched off).",
    );
  if (result === "missing") {
    return app.some((l) => l.id === id)
      ? siteError("READ_ONLY", READ_ONLY_MESSAGE)
      : siteError("NOT_FOUND", "No saved lineup with that id.");
  }
  return { ok: true, generatedAt: new Date().toISOString(), stale: [], lineups: await lineupsWithDevice(app) };
}

// PUT /api/lineups/<id> for a device lineup (D69; PROJECT.md Part 4 Lineups); the app's own lineups are read-only.
export async function putLineup(id, payload) {
  const [wk, app] = await Promise.all([publishedWeek(), appLineups()]);
  const storage = pageStorage();
  const stored = wk ? readDeviceLineups(storage, wk.season, wk.week).find((l) => l.id === id) : null;
  const board = await bakedVisitorBoard(tabOfMode(stored?.mode)); // re-snapshotted on its own mode's board, as the route
  if (!board || board.ok === false || !wk)
    return board?.ok === false ? board : siteError("NO_SLATE", "No slate has been uploaded yet.");
  const unavailable = () =>
    siteError(
      "DEVICE_STORAGE_UNAVAILABLE",
      "This browser is not letting the site change its saved lineups (storage is switched off).",
    );
  if (!storage || !weekKeys(storage, wk.season, wk.week)) return unavailable(); // unlistable storage is not "no such lineup"
  const device = readDeviceLineups(storage, wk.season, wk.week);
  const existing = device.find((l) => l.id === id);
  if (!existing) {
    return app.some((l) => l.id === id)
      ? siteError(
          "READ_ONLY",
          "App lineups cannot be changed here; change a man and Save lineup keeps a version on this device.",
        )
      : siteError("NOT_FOUND", "No saved lineup with that id.");
  }
  const built = buildDevicePatch(payload, board, existing, [...app, ...device]);
  if (built.error) return builtRefusal(built);
  const result = updateDeviceLineup(storage, wk.season, wk.week, id, built.patch);
  if (result.status === "refused") return unavailable();
  if (result.status === "missing") return siteError("NOT_FOUND", "No saved lineup with that id.");
  return {
    ok: true,
    generatedAt: new Date().toISOString(),
    stale: [],
    lineup: result.entry,
    lineups: await lineupsWithDevice(app),
  };
}

// The Entries tab (D71, D55, D56, D75): the visitor's DraftKings entries export is read, matched to a slate, proposed saved lineups and written back in the browser
// (site-entries.js, the routes' own pure checks). The file stays in this browser's storage and goes nowhere. The lineups offered are the ones the Lineups tab lists
// (the app's baked lineups and this device's); the kickoff that locks a slate is the published slate's (D13, D30).
async function entriesContext() {
  const [board, slate] = await Promise.all([bakedVisitorBoard("gpp"), baked("baked/slate.json")]);
  if (
    !board ||
    board.ok === false ||
    !Array.isArray(board.rows) ||
    !slate ||
    slate.ok === false ||
    slate.season == null ||
    slate.week == null
  ) {
    return { refusal: board?.ok === false ? board : siteError("NO_SLATE", "No slate has been uploaded yet.") };
  }
  return { board, full: classicFullOf(board, slate), secondSlates: Array.isArray(board.slates) ? board.slates : [] };
}

/** Runs one Entries call; a failure nobody planned for is the page's own sentence, never "could not reach the server" (there is none). */
async function entriesCall(name, work) {
  try {
    const ctx = await entriesContext();
    return ctx.refusal ?? (await work(ctx));
  } catch (e) {
    console.error(`entries ${name}: failed`, e);
    return siteError("ENTRIES_FAILED", "Could not read the entries on this device.");
  }
}

export function getEntries() {
  return entriesCall("list", ({ full, secondSlates }) =>
    listClassicEntries({ storage: pageStorage(), full, secondSlates }),
  );
}

export function postEntriesUpload(csv) {
  return entriesCall("upload", ({ full, secondSlates }) =>
    uploadClassicEntries({ storage: pageStorage(), csv, full, secondSlates, nowMs: Date.now() }),
  );
}

export function postEntriesExport(payload) {
  return entriesCall("export", async ({ board, full, secondSlates }) => {
    // Fail closed: a missing or unreadable baked lineups file is not "no saved lineups", and a Cash board that cannot be read is not a board with no revives.
    let app = null;
    try {
      const data = await baked("baked/lineups.json");
      app = data && data.ok !== false && Array.isArray(data.lineups) ? data.lineups : null;
    } catch (e) {
      console.warn("entries export: baked lineups unreadable", e);
    }
    if (!app) return siteError("LINEUPS_UNREADABLE", "The app's saved lineups could not be read; nothing was written.");
    const lineups = await lineupsWithDevice(app);
    let cashBoard = null;
    if (hasCashLineup(lineups)) {
      try {
        cashBoard = await bakedVisitorBoard("cash"); // a Cash lineup's revives are the Cash tab's own typed numbers (optimizer standard Part F)
      } catch (e) {
        console.warn("entries export: baked Cash board unreadable", e);
      }
      if (!cashBoard || cashBoard.ok === false || !Array.isArray(cashBoard.rows))
        return siteError(
          "BOARD_BUILD_FAILED",
          "Could not read the Cash board, so injury statuses cannot be checked; nothing was written.",
        );
    }
    return exportClassicEntries({
      storage: pageStorage(),
      payload,
      full,
      secondSlates,
      lineups,
      board,
      cashBoard,
      nowMs: Date.now(),
    });
  });
}
