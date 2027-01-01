// The mode row, the Showdown list and upload, and applyMode (moved out of public/app.js unchanged; app.js calls configureShowdown first).
import { store, slateKeyFromHashString } from "./state.js?v=5a5f76dfc5";
import { renderModeRow, sideSlateHrefs } from "./header.js?v=5a5f76dfc5";
import { getShowdowns, postShowdownUpload } from "./showdown/api.js?v=5a5f76dfc5";
import {
  renderShowdownView,
  showdownKeyFromHash,
  forceReloadShowdown,
  showUploadPills,
  openShowdownTab,
  setBoardShownHook,
  showdownGameLabel,
} from "./showdown/view.js?v=5a5f76dfc5";
import { uploadShowdownEntries, setShowdownEntriesUploadRouter } from "./showdown/entries.js?v=5a5f76dfc5";
import { renderShowdownTab } from "./showdown-tab.js?v=5a5f76dfc5";
import { shownTab, onSitePage } from "./tabs.js?v=5a5f76dfc5";
import { syncExpandUi } from "./expand.js?v=5a5f76dfc5";
import { setListedGames } from "./pull-now.js?v=5a5f76dfc5";
import { noteShowdownGames } from "./opt-sync.js?v=5a5f76dfc5";

// What the moved code used to close over in app.js: the element map and three app.js functions.
let el;
let renderFilterBarNow;
let renderDynamic;
let renderSlateChrome;
let syncPageLook;

export function configureShowdown(ctx) {
  ({ el, renderFilterBarNow, renderDynamic, renderSlateChrome, syncPageLook } = ctx);
  setBoardShownHook(() => renderModeRowNow());
}

// ---------------------------------------------------------------------------------------------------
// Mode row (Showdown, D39/D40): a tile per loaded showdown plus "Main slate" and "Upload Showdown CSV",
// always visible above the classic game strip. This module sets location.hash's "#sd=<key>" and applyMode
// below does the classic-vs-showdown visibility toggle (app.js only listens for hashchange); public/js/showdown/view.js
// owns everything drawn inside the showdown header/main once a key is active.
// ---------------------------------------------------------------------------------------------------
let showdownList = [];
let showdownPlayed = []; // GET /api/showdown's `played`: the played games of this week or a later one, which the live list leaves out (D30)
let showdownListError = null; // 🔵 2026-10-17: a failed list read is "unknown" (the message), never an empty list shown as "none loaded"
let showdownListRead = false; // 🔵 2026-10-17 (cold read is unknown): false until the first list read returns, so the tab says "reading", not "none loaded"

/** The loaded slate's first kickoff in ms, or null: where the main tile sits in the start-order tile row. */
function firstKickoffMs(games) {
  const ks = (games ?? []).map((g) => Date.parse(g?.kickoffUtc ?? g?.kickoffEt)).filter(Number.isFinite);
  return ks.length ? Math.min(...ks) : null;
}

function mainSlateLabel() {
  const board = store.get().board;
  // A side app's own slate is not the main one: its board carries the main slate's figures (`mainSlate`).
  const games = board?.mainSlate ? board.mainSlate.games : board?.slate?.games?.length;
  return games != null ? `Main slate · ${games} game${games === 1 ? "" : "s"}` : "Main slate";
}

// The showdown buttons take any DraftKings export (Adam 2026-10-18): the file goes through the header's routing, which
// calls uploadShowdownText below for a showdown file. Set when wireUpload runs.
let routeDkFile = null;
export function setRouteDkFile(fn) {
  routeDkFile = fn;
  setShowdownEntriesUploadRouter(fn); // the Showdown Entries tab's own Upload button takes any DraftKings export too (its instance has its own router)
}
async function uploadShowdownCsv(file) {
  await routeDkFile?.(file);
}

// The one showdown-CSV upload, used by the mode row's tile and the Showdown tab's button (ChatGPT wish t, Adam 2026-10-17).
// Answers { ok: true } when the showdown was saved, else { ok: false, message }; the header's handleFile writes the status line
// (setUploadStatus, 🔵 2026-10-18: one copy of the rule that puts it where Adam is looking).
// On the public site the cloud job takes the file (site-src/site-pull.js): it says each stage through opts.say, its answer is `message`, and the page loads the game itself.
export async function uploadShowdownText(text, opts) {
  try {
    const data = await postShowdownUpload(text, opts);
    if (data?.ok && data.cloudLine) return { ok: true, message: data.cloudLine };
    if (data?.ok) {
      await loadShowdownList();
      // The upload's own stale list is shown immediately, before any reload/navigation lands (same as
      // the classic header's wireUpload) — but only when the showdown just uploaded is the one already
      // on screen; otherwise the tile/hash switch below is about to load it fresh anyway.
      if (data.key === showdownKeyFromHash()) {
        showUploadPills(data.stale ?? []);
        await forceReloadShowdown(data.key);
      } else {
        window.location.hash = `sd=${encodeURIComponent(data.key)}`;
      }
      return { ok: true };
    }
    return { ok: false, message: `Showdown upload failed: ${data?.error?.message ?? "unknown error"}` };
  } catch (e) {
    return { ok: false, message: `Showdown upload failed: ${e.message}` };
  }
}

// A Showdown entries file from any upload button (Showdown Entries plan 2026-10-20, step 4): the server matches it to a loaded game; the
// Showdown Entries instance posts it and reloads its list when that tab has been drawn, then the page shows that game's Entries tab
// (the hash first, so a game not on screen loads, with the tab already chosen). Answers as uploadEntriesText does: { ok, entries, contests } or { ok: false, message }.
export async function uploadShowdownEntriesText(text) {
  const r = await uploadShowdownEntries(text);
  if (!r.ok) return r;
  if (!r.key)
    return {
      ok: false,
      message: "The server saved the file but did not say which game it belongs to; open the game's Entries tab.",
    };
  if (r.key !== showdownKeyFromHash()) window.location.hash = `sd=${encodeURIComponent(r.key)}`;
  openShowdownTab("entries");
  return r;
}

/** Where the week's other copies of the app are, as { main, side(slate) }: the tiles' links and the page an upload lands on. */
export function slateHrefsNow() {
  const board = store.get().board;
  return sideSlateHrefs({
    sides: board?.sideSlates ?? [],
    onSite: onSitePage(),
    protocol: window.location.protocol,
    hostname: window.location.hostname,
    mainPort: board?.mainPort,
  });
}

export function renderModeRowNow() {
  const activeKey = showdownKeyFromHash();
  // The live list leaves out a played game (D30), and a game of an earlier week is in neither list, but the one on screen always has its tile in the switch, so the switch shows where he is.
  const onScreen =
    !activeKey || showdownList.some((s) => s.key === activeKey)
      ? []
      : [showdownPlayed.find((p) => p?.key === activeKey) ?? { key: activeKey, gameId: showdownGameLabel(activeKey) }];
  renderModeRow(el.modeRow, {
    mainLabel: mainSlateLabel(),
    showdowns: store.get().board?.mainSlate?.showdowns ?? [...showdownList, ...onScreen],
    activeKey,
    slates: store.get().board?.slates ?? [],
    sideSlates: store.get().board?.sideSlates ?? [],
    sideHrefs: slateHrefsNow(),
    mainFirstKickoffMs: store.get().board?.mainSlate
      ? store.get().board.mainSlate.firstKickoffMs
      : firstKickoffMs(store.get().board?.games),
    activeSlateKey: store.get().activeSlateKey,
    onSelectMain: () => {
      window.location.hash = "";
    },
    onSelectSlate: (key) => {
      window.location.hash = `slate=${encodeURIComponent(key)}`;
    },
    onSelectShowdown: (key) => {
      window.location.hash = `sd=${encodeURIComponent(key)}`;
    },
    onUploadShowdownCsv: uploadShowdownCsv,
  });
}

// The Showdown tab (ChatGPT wish t, Adam 2026-10-17): its games are the whole week's main-slate games (none before an upload,
// whichever slate is on screen; 🔵 2026-10-17) plus the loaded showdowns.
export function renderShowdownTabNow() {
  renderShowdownTab(
    el.showdownPanel,
    {
      games: store.get().board?.slate?.games ?? [],
      showdowns: showdownList,
      played: showdownPlayed,
      listError: showdownListError,
      listRead: showdownListRead,
    },
    {
      onOpen: (key) => {
        window.location.hash = `sd=${encodeURIComponent(key)}`;
      },
      onUpload: uploadShowdownCsv,
    },
  );
}

export async function loadShowdownList() {
  try {
    const data = await getShowdowns();
    if (data?.ok) {
      showdownList = data.showdowns ?? [];
      showdownPlayed = Array.isArray(data.played) ? data.played : []; // the played games of this week or a later one: off the list, named by the tab when all loaded ones are played
      showdownListError = null;
    } else {
      showdownList = [];
      showdownPlayed = [];
      showdownListError = data?.error?.message || "the server did not return the list"; // an empty message falls back too (🔵 low)
    }
  } catch (e) {
    showdownList = [];
    showdownPlayed = [];
    showdownListError = e?.message || "the server did not return the list"; // a thrown value with no message is still unknown, never "none loaded" (🔵 low)
  }
  noteShowdownGames(showdownList); // a game of another week: its Optimizer settings are compared too
  setListedGames(showdownList); //the freshness tag's game day counts the listed Showdown games' kickoffs
  showdownListRead = true; // 🔵 2026-10-17 (cold read is unknown): the first read has returned, by success or failure
  renderModeRowNow();
  if (shownTab(store.get().activeTab) === "showdown") renderShowdownTabNow(); // the list arrives after the first draw
}

// Switches the whole page between the classic slate and a showdown, driven entirely by location.hash so
// the mode survives a reload and is one click away from the mode row at any time.
export function applyMode() {
  const key = showdownKeyFromHash();
  const isShowdown = Boolean(key);
  // One top bar for both screens (2026-11-13): it stays; look.css hides each piece marked data-only for the other screen (body[data-view]). The Main slate / Showdown switch (#mode-row) is in it for both.
  document.body.dataset.view = isShowdown ? "showdown" : "classic";
  el.classicMain.hidden = isShowdown;
  el.showdownMain.hidden = !isShowdown;
  // Second slates (D57): "#slate=<key>" keeps the classic app on screen and picks which slate's players it
  // lists; any other hash (none, or a showdown's) is the main slate. A team or game filter names main-slate
  // games, so both are cleared on a switch rather than left hiding every player of the new slate.
  const slateKey = isShowdown ? null : slateKeyFromHashString(window.location.hash);
  if (slateKey !== store.get().activeSlateKey) {
    store.set({ activeSlateKey: slateKey, filters: { ...store.get().filters, teams: new Set(), gameId: null } });
    const board = store.get().board;
    if (board) {
      renderFilterBarNow(board);
      renderDynamic();
    }
  }
  renderSlateChrome();
  renderModeRowNow();
  syncPageLook();
  if (isShowdown) renderShowdownView(key);
  syncExpandUi(); // a showdown hides the classic page: a table expanded there must close, never leave the page locked
}
