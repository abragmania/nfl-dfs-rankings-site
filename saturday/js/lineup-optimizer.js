// The Optimizer's logic (split out of lineup.js, Adam 2026-10-18, moved not edited): cash mode's basis and summary, the
// pure request and validation helpers (percent boxes, Min % checks, the generate payload, the saved-set keys), and the actions
// (Build, Save all, Discard, the Optimizer band's event wiring). `state`, `opt` and the page-level variables are owned by
// lineup.js; this file imports them and holds only its own build counter. Panel markup is in lineup-view.js.
// R87 split (2026-11-30, moved not edited): the pure request and validation helpers are in lineup-optimizer-request.js, the
// cards' Save, Discard and Remove build in lineup-optimizer-saves.js, the exposure panel's sort and pick buttons in
// lineup-optimizer-picks.js; this file keeps cash mode's basis and summary, Build, Stop, the notice and wireOptimizer, and
// re-exports the moved public names so every caller still imports from here.
import { store, activeSlate, activeSlateRows, activeSlateGames, slateDisplayName } from "./state.js?v=ca0268bfbc";
import { newBuildId } from "./lineup-builds.js?v=ca0268bfbc";
import { revealBuilt } from "./look-lineups.js?v=ca0268bfbc";
import { markBuilt } from "./new-lineups.js?v=ca0268bfbc";
import { nextSort, LOOK_SORT_KEYS } from "./lineup-sort.js?v=ca0268bfbc"; // Adam 2026-10-17: sort options; the `Popularity` key is stored as "geo"
import { compareState } from "./lineup-filter.js?v=ca0268bfbc";
import { wireQbStacks } from "./lineup-qb-stacks.js?v=ca0268bfbc";
import { postLineupGenerate, stopLineupGenerate, canStopLineupGenerate } from "./api.js?v=ca0268bfbc";
import { afterBuildingDelay, goSitsBelow, stopFailure, goWordsFor } from "./lineup-stop.js?v=ca0268bfbc";
import { createNoticeController } from "./build-notice.js?v=ca0268bfbc"; // A15: `Building...`, `Build finished.` and a failure under the filter bar while the Build row is off screen
import { ruleOn, countBelowMin, syncCountNote, COUNT_MIN_SENTENCE, fullLineupText } from "./lineup-settings.js?v=ca0268bfbc";
import { answerTone } from "./row-message.js?v=ca0268bfbc";
import { wireLimitBox, flushOpenLimit, limitRefusals } from "./limit-box.js?v=ca0268bfbc"; // A3: the Min % and Max % boxes
import { limitsCrossed } from "./limit-cross.js?v=ca0268bfbc"; // item 18: the row says `Min is above Max`
import { boardHasMedians, buildCashSettings, CASH_NO_MEDIAN_TEXT, CASH_UNKNOWN_BASIS_TEXT } from "./lineup-cash.js?v=ca0268bfbc";
import {
  state,
  opt,
  LINEUP_SLOTS,
  OPT_MAX_COUNT,
  OPT_STACK_OWN_MAX,
  OPT_STACK_OPP_MAX,
  OPT_BUSY_TEXT,
  builtInText,
  effectiveObjective,
  commit,
  savePersisted,
  seasonWeekKey,
  lastContainer,
  resetOptimizerResults,
  clearMustHave,
  qbStacksForRequest,
  qbGlobals,
  setMode,
} from "./lineup.js?v=ca0268bfbc";
import {
  heldSplit,
  optSummaryText,
  stackDefaultsApply,
  stackSummary,
  varianceLine,
  STACK_INERT_TITLE,
  openSetops,
} from "./lineup-view.js?v=ca0268bfbc";
import { requestTab } from "./lineup-tabs.js?v=ca0268bfbc"; // Part F: the GPP | Cash click's gate
import { variancePosProblem, CLASSIC_VARIANCE_POSITIONS } from "./variance-pos.js?v=ca0268bfbc"; // GPP variance per position (Adam 2026-11-11)
import { slateParts, splitLive, wireCountRules } from "./lineup-count-rules.js?v=ca0268bfbc"; // GPP team, game and ownership rules (items 8 and 9, Adam 2026-11-16)
import {
  usableLineupRules,
  incompleteNotes,
  wireLineupRules,
  playerView,
  markRulesOff,
  lrUi,
} from "./lineup-if-rules.js?v=ca0268bfbc"; // GPP group limits and if-then rules (Adam 2:13 PM 12-24)
import { noForRequest, noNamesOf } from "./no-picks.js?v=ca0268bfbc"; // Monday 11-23 item 4: NBA's NO; NBA parity batch 3: the batch keeps its NO names
import { keepClassicBuild } from "./classic-kept-builds.js?v=ca0268bfbc"; // NBA parity batch 11 (rules repo 1:17 PM 11-29): builds kept on the server
// The R87 split's three files (see the head): imported last, so every module above loads in the order it did before the split.
import {
  parsePct,
  maxTotalOwnProblem,
  exposureProblem,
  boardModeOf,
  playerMaxFor,
  playerMinFor,
  playerMaxProblem,
  dkKeyOfRow,
  minRowOut,
  minLockSkips,
  playerMinPositionProblem,
  lockedIds,
  includeIds,
  requestCount,
  minProblemFor,
  pctsOf,
  buildGeneratePayload,
  slateKeyOf,
} from "./lineup-optimizer-request.js?v=ca0268bfbc";
import { saveGenerated, discardGenerated } from "./lineup-optimizer-saves.js?v=ca0268bfbc";
import { wireExposureSort, wirePickButtons, currentRowById } from "./lineup-optimizer-picks.js?v=ca0268bfbc";
export {
  parseWhole,
  parsePct,
  parseMaxTotalOwn,
  maxTotalOwnProblem,
  exposureProblem,
  exposureOfLineups,
  identityOf,
  lineupSetKey,
  savedSetKeys,
  savedForSlate,
  uniqueSavedName,
  boardModeOf,
  slateKeyOf,
  playerMaxFor,
  playerMinFor,
  cleanPlayerMax,
  playerMaxProblem,
  playerMinProblem,
  minSlotsFull,
  minSlotWords,
  dkKeyOfRow,
  upperOf,
  minRowOut,
  pairClash,
  lockStackRefuses,
  minLockSkips,
  playerMinPositionProblem,
  lockedIds,
  requestCount,
  minProblemFor,
  buildGenerateSettings,
  buildGeneratePayload,
  slotsForSave,
} from "./lineup-optimizer-request.js?v=ca0268bfbc";
export { tabOfUid, removeBuild, saveGeneratedUids, rereadSavedLineups } from "./lineup-optimizer-saves.js?v=ca0268bfbc";
export { currentRowById };

// ---- Cash mode job 3b, 2026-10-17 (PROJECT.md Part 4 "Cash mode"; the pure pieces are in lineup-cash.js) ----

// Monday 11-23 item 4: Cash's Lock / Want / Fine chips are retired for NBA's Lock, NO and Exclude; a Want list a browser still stores (opt.cash.want) is kept and ignored.

/** What a cash build is made by: {basis "median" | "proj" | null, blocked, text, why (blocked only: the summary's words)}. The
 *  board's own Cash basis decides (board.mode.cashMode, server/rank/select.js modeOf; code review of a9455a0, MUST 1, so a custom
 *  board agrees with the server): "twogun" builds by TwoGun's median and cannot build with no medians (CQ5), "current" by
 *  projection, and a board naming neither is blocked with the server's own refusal (cash.js cashBasis). */
export function cashBasisInfo(board) {
  const cashMode = board?.mode?.cashMode;
  if (cashMode === "current") return { basis: "proj", blocked: false, text: "Projection" };
  if (cashMode !== "twogun")
    return { basis: null, blocked: true, text: CASH_UNKNOWN_BASIS_TEXT, why: "the board names no Cash basis" };
  if (!boardHasMedians(activeSlateRows(board)))
    return { basis: null, blocked: true, text: CASH_NO_MEDIAN_TEXT, why: "no TwoGun medians" };
  const when = board?.mode?.twogun?.boardUpdated;
  return { basis: "median", blocked: false, text: `TwoGun's median${when ? ` (board updated ${when})` : ""}` };
}

/** The footer sentence in cash: "2 cash lineups by TwoGun's median · 1 Lock · max 3 per team" (no minimum-unique clause: Adam 2026-10-17). */
export function cashSummaryText(board) {
  const s = buildCashSettings(opt.cash);
  const info = cashBasisInfo(board);
  const rowById = currentRowById();
  const by = info.blocked ? `no basis (${info.why})` : info.basis === "median" ? "TwoGun's median" : "projection";
  const held = heldSplit(rowById); // D3 (round 3 fixes): a clicked-in man counts as in the lineup, a padlock only as Lock; both are kept by the Build
  const parts = [
    `${s.count} cash lineup${s.count === 1 ? "" : "s"} by ${by}`,
    ...(held.inLineup.length ? [`${held.inLineup.length} in the lineup`] : []),
    `${held.padlocked.length} Lock`,
  ];
  if (s.maxPerTeam !== null) parts.push(`max ${s.maxPerTeam} per team`);
  return parts.join(" · ");
}

// ---- Actions ----

let optSeq = 0;
let buildFinished = () => {}; // Adam 11-27 (NBA parity batch 4): app.js's Clear filters, run once a sent Build has ended (lineups or an error), never on a pre-flight refusal
export const setBuildFinishedHook = (fn) => {
  buildFinished = typeof fn === "function" ? fn : () => {};
};

/** Cash 3b fix round 2, 2026-10-17: true only when a new batch was put in place; false on every other exit. */
async function doGenerate() {
  if (opt.generating || opt.saving) return false;
  flushOpenLimit(); // a Min % or Max % box still open is read as a click away reads it, before the request is made (A3)
  const refused = limitRefusals(); // a text a box refused (this press's blur included) is not silently built around: the Build stops and names him (item 7)
  if (refused.length) {
    opt.formError = refused[0].sentence;
    commit();
    buildNotice.finish({ error: opt.formError, tone: "warn" });
    return false;
  }
  const padlockedIds = [...state.locks]; // C6: the men padlocked, apart from those only clicked in
  const board = store.get().board;
  const slate = activeSlate(board);
  const slateKey = slate ? slate.key : "main";
  const nameById = new Map((board?.rows ?? []).map((r) => [String(r.id), r.name]));
  // The per-player Max % boxes of this slate, for players still in its pool (D57).
  const slateRowIds = new Set(activeSlateRows(board).map((r) => String(r.id)));
  const playerMax = Object.fromEntries(Object.entries(playerMaxFor(slateKey)).filter(([id]) => slateRowIds.has(id)));
  const pickSlate = (map) => Object.fromEntries(Object.entries(map).filter(([id]) => slateRowIds.has(id)));
  const playerMin = pickSlate(playerMinFor(slateKey));
  const nameOf = (id) => nameById.get(id) ?? id;
  const rowOf = new Map((board?.rows ?? []).map((r) => [String(r.id), r]));
  const cash = opt.mode === "cash"; // Cash mode job 3b, 2026-10-17: a cash build sends buildCashSettings and none of the GPP-only boxes
  const basis = cashBasisInfo(board);
  const countText = cash ? opt.cash.count : opt.count;
  const heldNow = new Set(lockedIds(state.slots, state.locks));
  const heldAll = heldNow.size >= LINEUP_SLOTS.length; // every seat held: nothing to build around (item 11)
  // A locked man is in every lineup whatever his Min % and Max % say (Adam 12-27), so only a text that is no percent is still said of him.
  const freeMin = Object.fromEntries(
    Object.entries(playerMin).filter(([id, text]) => !heldNow.has(id) || Number.isNaN(parsePct(text))),
  );
  opt.formError = countBelowMin(countText)
    ? COUNT_MIN_SENTENCE
    : heldAll
      ? fullLineupText(LINEUP_SLOTS.length)
      : cash
        ? basis.blocked
          ? basis.text
          : null
        : (exposureProblem(opt.maxExp) ??
          variancePosProblem(opt.variancePos, CLASSIC_VARIANCE_POSITIONS) ??
          maxTotalOwnProblem(opt.maxTotalOwn, LINEUP_SLOTS.length) ??
          playerMaxProblem(playerMax, nameOf) ??
          minProblemFor(opt.count, freeMin, playerMax, state.excludes, nameOf));
  if (opt.formError) {
    commit();
    buildNotice.finish({ error: opt.formError, tone: "warn" }); // a refusal says so where he pressed, even from far down (Make them Must, Undo and a blank count box reach here too)
    return false;
  }
  // The week and the slate on screen when Go was pressed: a response that arrives after either changed belongs to
  // something no longer shown and is dropped.
  const madeForWeek = seasonWeekKey(board);
  const madeForSlate = store.get().activeSlateKey ?? null;
  const { sent, form, slateNotes, locks, includes, avoid, noList } = classicBuildRequest(board);
  if (!cash) {
    // The pre-Go Min % checks read the request as built: only the locks that stay in this slate count (the route sees those alone).
    const rowAt = (id) => rowOf.get(String(id));
    const pool = {
      excludes: new Set(form.excludes.map(String)),
      avoid: new Set(avoid.map((g) => String(g).toUpperCase())),
      starredQbOnly: sent.settings.rules.starredQbOnly === true, // buildGenerateSettings always sends every rule explicitly
    };
    opt.formError = playerMinPositionProblem(
      playerMin,
      {
        posOf: (id) => String(rowAt(id)?.pos ?? "").toUpperCase(),
        locked: new Set([...locks, ...includes]), // a man in every lineup takes a slot in each, as a lock does
        posMax: opt.maxExp,
        asked: sent.settings.count,
        keyOf: (id) => dkKeyOfRow(rowAt(id), id),
        outOf: (id) => !rowAt(id) || minRowOut(rowAt(id), id, pool),
        ...minLockSkips(rowAt, sent.settings),
      },
      nameOf,
    );
    if (opt.formError) {
      commit();
      buildNotice.finish({ error: opt.formError, tone: "warn" });
      return false;
    }
  }
  let built = false;
  const tab = opt.tabs[opt.mode]; // Part F: a build that ends after a tab switch writes to the tab it was made on
  opt.generating = true;
  opt.stopping = false;
  opt.stopError = "";
  opt.canStop = canStopLineupGenerate();
  tab.error = null;
  tab.saveError = null;
  tab.doneNote = false;
  buildNotice.reset(); // the last build's notice goes when the next one starts
  tab.resultsTab = "new"; // D74: a Go shows the New lineups tab
  commit();
  const cancelShow = afterBuildingDelay(() => {
    if (!opt.generating) return;
    opt.buildingBelow = goSitsBelow(
      lastContainer?.querySelector("#opt-go-btn"),
      lastContainer?.querySelector(".opt-summary"),
    );
    opt.buildingShown = true;
    commit();
  });
  try {
    const data = await postLineupGenerate(sent);
    if (seasonWeekKey(store.get().board) !== madeForWeek || (store.get().activeSlateKey ?? null) !== madeForSlate) {
      opt.generating = false;
      commit();
      return false;
    }
    if (!data || data.ok === false) {
      const busy = data?.error?.code === "GENERATE_BUSY";
      tab.error = busy ? data.error.message || OPT_BUSY_TEXT : (data?.error?.message ?? "Could not make lineups.");
      tab.errorTone = answerTone(data?.error?.code); // a refusal (bad settings, a build already running) is amber; a build that failed outright is red
    } else {
      const lineups = (Array.isArray(data.lineups) ? data.lineups : []).map((l) => ({ ...l, uid: `n${++optSeq}` }));
      const notes = [...slateNotes, ...(Array.isArray(data.notes) ? data.notes : [])];
      if (!lineups.length && !notes.length) notes.push("No lineups could be made from these locks and settings.");
      // Each set is labelled with the mode and objective it was built in, so a set made before a mode flip says so
      // (package C review item 9: labelled, not cleared, so a flip never throws away lineups).
      // Only where the mode switch exists (board.mode): a board with no mode reads exactly as before, no label.
      const builtIn = board?.mode ? builtInText(board.mode.active) : "";
      // The response's own exposure (saved plus new) is not shown: each tab computes its own (D74).
      const bends = Array.isArray(data.bends) ? data.bends : [];
      markRulesOff(lrUi, sent.settings.lineupRules, data.rulesOff); // the rules this Build switched off as impossible, marked on their headers
      // A locked man's Min % and Max % were ignored (Adam 12-27), so his row is never marked over or under them.
      const sentLocks = new Set((sent.settings.locks ?? []).map(String));
      const unlocked = (map) => Object.fromEntries(Object.entries(pctsOf(map)).filter(([id]) => !sentLocks.has(id)));
      const marks = {
        asked: sent.settings.count,
        min: unlocked(sent.settings.playerMinExposure),
        max: unlocked(sent.settings.playerMaxExposure),
      };
      // ChatGPT wish g, Adam 2026-10-17: what a save from this batch records on each lineup (lineup-builds.js batchBuild). A cash
      // batch records the board's Cash basis (board.mode.cashMode, the one the server built by; code review of a9455a0, MUST 1), so
      // its saved records name the basis used; GPP keeps the header's mode.
      const build = {
        buildId: newBuildId(Date.now(), Math.random()),
        boardMode: cash ? board.mode.cashMode : boardModeOf(board),
        objective: form.objective,
        no: noNamesOf(noList, board?.rows),
      }; // no: NBA parity batch 3 (Adam 4:50 PM 11-19 on NBA; rules repo 11-29)
      tab.results = {
        slateKey,
        lineups,
        notes,
        builtIn,
        bends,
        made: lineups.length,
        marks,
        builtAt: new Date().toISOString(),
        lockedIds: sent.settings.locks ?? [],
        padlockedIds,
        ...build,
      };
      // Cash mode job 3b: the batch keeps the mode and basis the answer names, and the limits its cards' swap search must respect.
      if (cash) {
        tab.results.mode = "cash";
        tab.results.basis = data.basis ?? null;
        tab.results.cash = {
          lockedIds: sent.settings.locks,
          excludedIds: sent.settings.excludes,
          maxPerTeam: sent.settings.maxPerTeam,
          avoidGames: sent.settings.avoidGames,
        };
      }
      if (lineups.length) markBuilt(build.buildId); // NEW until the Lineups page draws it
      keepClassicBuild(tab.results, board); // NBA parity batch 11 (rules repo 1:17 PM 11-29): kept on the server per slate, one per mode
      tab.mustHave = []; // a new Build starts the batch unfiltered, Compare off (the Showdown Optimizer does the same, D77)
      tab.mustHaveNames = {};
      tab.without = []; // NBA parity batch 1 (rules repo 1:17 PM 11-29): a new Build clears the Without side too
      compareState.on = false;
      built = true;
    }
  } catch (e) {
    tab.error = `Could not reach the server: ${e.message}`;
    tab.errorTone = "error";
  } finally {
    cancelShow();
    opt.buildingShown = false;
  }
  opt.generating = false;
  opt.stopping = false;
  opt.stopError = "";
  // A15: the page does not move by itself (the results are far below the pool). The Build button's own row says `Build finished.` with a link; with the button off screen the notice under the
  // filter bar says it (or the failure) where he is looking (build-notice.js).
  tab.doneNote = built;
  commit();
  if (built) revealBuilt(lastContainer); // Adam 12-25: the new lineups are under the panel's settings; off screen, they are brought up
  buildNotice.finish({ built, error: tab.error ?? "", tone: tab.errorTone === "warn" ? "warn" : "error" });
  buildFinished(); // Adam 11-27 (NBA parity batch 4): the view filters come off, the full list shows (a build for a slate no longer on screen returned above)
  return built;
}

/**
 * The Build request for the tab on screen, as Build sends it: { sent ({slate, settings}), form (the GPP form; in cash only its objective), slateNotes (what
 * was left out of it, said in the batch's notes), locks (seated men, then pool Locks, on this slate), includes, avoid, noList }. Classic Fill the rest
 * (lineup-fill.js) sends the same request, so a finish obeys every setting a Build obeys. Reads the page's state; changes nothing but qbStacksForRequest's notes.
 */
export function classicBuildRequest(board) {
  const slate = activeSlate(board);
  const slateKey = slate ? slate.key : "main";
  const cash = opt.mode === "cash";
  // The per-player Max % and Min % boxes of this slate, for players still in its pool (D57).
  const slateRowIds = new Set(activeSlateRows(board).map((r) => String(r.id)));
  const pickSlate = (map) => Object.fromEntries(Object.entries(map).filter(([id]) => slateRowIds.has(id)));
  const playerMax = pickSlate(playerMaxFor(slateKey));
  const playerMin = pickSlate(playerMinFor(slateKey));
  let locks = lockedIds(state.slots, state.locks);
  let includes = includeIds(state.includes, locks, state.excludes); // Every lineup (crawl F19): a man already seated or locked is held once, as a lock
  const slateNotes = [];
  let avoid = cash ? [...opt.cash.avoid] : [...opt.avoid];
  if (slate) {
    // D57: the server builds from the second slate's games only and refuses a lock outside them, so those locks are
    // left out of this request and said so, as the single Build does.
    const inSlate = new Set(activeSlateRows(board).map((r) => String(r.id)));
    const kept = locks.filter((id) => inSlate.has(id));
    const leftOut = locks.length - kept.length;
    locks = kept;
    if (leftOut > 0) {
      slateNotes.push(
        `${leftOut} locked player${leftOut === 1 ? " is" : "s are"} not in the ${slateDisplayName(slate)}'s games and ${leftOut === 1 ? "was" : "were"} left out of these lineups.`,
      );
    }
    const keptIn = includes.filter((id) => inSlate.has(id));
    const inOut = includes.length - keptIn.length;
    includes = keptIn;
    if (inOut > 0) {
      slateNotes.push(
        `${inOut} Every lineup player${inOut === 1 ? " is" : "s are"} not in the ${slateDisplayName(slate)}'s games and ${inOut === 1 ? "was" : "were"} left out of these lineups.`,
      );
    }
  }
  const gameIds = new Set(activeSlateGames(board).map((g) => String(g.id)));
  avoid = avoid.filter((g) => gameIds.has(g));
  let form; // the GPP request's form; in cash only its objective is read (none: the head uses builtInTextCash)
  let sent;
  if (cash) {
    form = { objective: null };
    sent = {
      slate: slateKey,
      settings: {
        ...buildCashSettings(opt.cash, { locks, excludes: [...state.excludes], avoidGames: avoid }),
        ...(includes.length ? { includes } : {}), // Every lineup holds in Cash too, as a lock does
      },
    };
  } else {
    form = {
      count: opt.count,
      minUnique: opt.minUnique,
      maxTotalOwn: opt.maxTotalOwn, // R88
      fast: opt.fast === true, // the Fast build
      maxExposure: opt.maxExp,
      rules: opt.rules,
      avoid,
      locks,
      includes,
      excludes: [...state.excludes],
      objective: effectiveObjective(opt.objective),
      maxPerTeam: opt.maxPerTeam,
      stackOwn: opt.stackOwn,
      stackOwnOrMore: opt.stackOwnOrMore,
      stackOpp: opt.stackOpp,
      stackOppOrMore: opt.stackOppOrMore,
      playerMax,
      playerMin,
      qbStacks: qbStacksForRequest(board, slateNotes),
      spreadDst: opt.spreadDst,
      variancePos: opt.variancePos,
      countRules: splitLive(opt.countRules ?? [], slateParts(activeSlateRows(board), activeSlateGames(board))).live,
    };
    // Group limits and if-then rules: the finished ones switched on are sent; an unfinished one is kept on the page and named in this Build's notes (never left out silently).
    const lineupRules = usableLineupRules(opt.lineupRules ?? []);
    form.lineupRules = lineupRules.live;
    slateNotes.push(...incompleteNotes(lineupRules.incomplete));
    sent = buildGeneratePayload(form, slateKey);
  }
  const noList = noForRequest(opt.mode, board, slateKey); // Monday 11-23 item 4: the open mode's NO men (no-picks.js); the engine applies NBA's rule (server/lineup/no-list.js)
  if (noList.length) sent.settings.no = noList;
  return { sent, form, slateNotes, locks, includes, avoid, noList };
}

const filterBarBottom = () =>
  typeof document === "undefined" ? 0 : (document.getElementById?.("filterbar")?.getBoundingClientRect?.().bottom ?? 0);

/** The classic Optimizer's notice under the filter bar (build-notice.js): its Build button, its results and the Stop it shares with the Build row. */
const buildNotice = createNoticeController({
  noticeEl: () => (typeof document === "undefined" ? null : (document.getElementById?.("build-notice") ?? null)),
  barBottom: filterBarBottom,
  // After a build the `Show N lineups` button under Build says it: the notice waits until that one is off screen too, so the two never show together (tester's D39).
  buildButton: () =>
    lastContainer?.querySelector("button.seelu[data-action='opt-open-lineups']") ??
    lastContainer?.querySelector("#opt-go-btn"),
  resultsEl: () => lastContainer?.querySelector("#lineups"),
  building: () =>
    opt.generating && opt.buildingShown
      ? { canStop: opt.canStop, stopping: opt.stopping, stopError: opt.stopError }
      : null,
  jumpResults: () => jumpToResults(),
  jumpBuild: () => jumpToBuildRow(),
  stop: () => doStop(),
});

/** After every draw of the panel: the notice follows the state and where the Build row is (called by lineup.js renderLineupPanel); and what the last build left goes when the slate changes (resetOptimizerResults). */
export const refreshBuildNotice = () => buildNotice.refresh();
export const resetBuildNotice = () => buildNotice.reset();

/** Takes him to the Build row below the sticky bars (the failure notice's link, D16). */
export function jumpToBuildRow() {
  try {
    if (store.get().activeTab === "lineups") store.set({ activeTab: "lineup" }); // the Build row is on the Optimizer tab

    lastContainer?.querySelector(".act")?.scrollIntoView({ block: "center", behavior: "smooth" });
  } catch (e) {
    console.warn("Show Build row: the row could not be scrolled into view", e); // a convenience only; the row is on the page either way
  }
}

/** Stop (D15, D18): the Build row's button and the notice's do the same thing. */
async function doStop() {
  if (opt.stopping) return;
  opt.stopping = true; // the button reads "Stopping..." until the build's own answer ends it (D15)
  opt.stopError = "";
  commit();
  let failure = "";
  try {
    failure = stopFailure({ data: await stopLineupGenerate() });
  } catch (e) {
    console.error("lineup generate: the Stop was not heard", e); // the build runs on to its answer
    failure = stopFailure({ thrown: true });
  }
  if (failure && opt.generating) {
    opt.stopping = false; // Stop is pressable again; the line under it says why (D18)
    opt.stopError = failure;
    commit();
  }
}

/** Opens the Lineups tab, where the results are (the notice's link, and the link beside the Build button). */
export function jumpToResults() {
  // As a tab click (app.js onTabClick): land at the top, so the Lineups strip and its controls are in view and answer, never under the header.
  if (typeof window !== "undefined" && typeof window.scrollTo === "function") window.scrollTo(0, 0);
  store.set({ activeTab: "lineups" });
}

/** One man's Min % or Max % text kept on the slate on screen ("" removes it) and saved: the pool's boxes and the player card's. `field`: "playerMin" or "playerMax". */
export function setPlayerLimit(field, id, text) {
  const key = slateKeyOf(store.get().board);
  const map = { ...(field === "playerMax" ? playerMaxFor(key) : playerMinFor(key)) };
  if (text === "") delete map[id];
  else map[id] = text;
  opt[field] = { ...opt[field], [key]: map };
  savePersisted();
}

export function wireOptimizer(container) {
  // ChatGPT wish i: the footer summary follows the boxes that do not re-render the panel as they are typed in.
  const refreshSummary = () => {
    const el = container.querySelector(".opt-summary");
    if (el) el.title = optSummaryText(store.get().board); // item 7: the hover only, no visible text
  };
  // A folded block's line follows the boxes that redraw nothing.
  const setFoldLine = (key, text) => {
    const line = container.querySelector(`[data-setop="${key}"] em`);
    if (line) line.textContent = text;
  };
  // Item 18: `Minimum 1` beside a count box while it is below 1, and the refusal a Build made of it goes once the box is fixed.
  const countTyped = (el) => {
    syncCountNote(el, OPT_MAX_COUNT);
    const goBtn = container.querySelector("#opt-go-btn");
    if (goBtn && !opt.generating) goBtn.textContent = goWordsFor(opt.mode === "cash", requestCount(el.value)); // the button names the count the box holds as he types (while a build runs its label holds the busy words)
    if (opt.formError === COUNT_MIN_SENTENCE && !countBelowMin(el.value)) {
      opt.formError = null;
      container.querySelector(".opt-form-error")?.remove();
      container.querySelector(".opt-form-error-footer")?.remove();
    }
  };
  const bind = (sel, key) => {
    const el = container.querySelector(sel);
    el?.addEventListener("input", () => {
      opt[key] = el.value;
      if (sel === "#opt-count") countTyped(el);
      savePersisted(); // A9: the settings are remembered as typed
      refreshSummary();
    });
  };
  bind("#opt-count", "count");
  bind("#opt-min-unique", "minUnique");
  // Cash mode job 3b, 2026-10-17: the mode switch, cash's own boxes (kept on every keystroke, as the Min % boxes are) and the swap buttons.
  container.querySelectorAll("[data-opt-mode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (!opt.saving && !state.saving) requestTab(btn.dataset.optMode, () => setMode(btn.dataset.optMode));
    }); // Part F: through app.js's gate, so the tab's own board comes on screen with it; not while a Save (a card's or the working lineup's) is out, whose answer belongs to the tab it started on
  });
  for (const [sel, key, event] of [
    ["#opt-cash-count", "count", "input"],
    ["#opt-cash-max-team", "maxPerTeam", "change"],
  ]) {
    const el = container.querySelector(sel);
    el?.addEventListener(event, () => {
      opt.cash[key] = el.value;
      if (sel === "#opt-cash-count") countTyped(el);
      savePersisted();
      refreshSummary();
      if (key === "maxPerTeam") setFoldLine("cash-team", el.value === "" ? "no limit" : el.value);
    });
  }
  container.querySelectorAll("[data-opt-exp]").forEach((el) => {
    el.addEventListener("input", () => {
      opt.maxExp[el.dataset.optExp] = el.value;
      savePersisted(); // A9
      refreshSummary();
      if (opt.formError) {
        opt.formError = null;
        container.querySelector(".opt-form-error")?.remove();
        container.querySelector(".opt-form-error-footer")?.remove(); // the footer copy goes with the head copy
      }
    });
  });
  // The Variance % boxes (GPP only): kept as typed, no re-render; a box that is not a percent is marked. A refusal the boxes made follows
  // them: it names the box still wrong, or goes once every box reads.
  container.querySelectorAll("[data-opt-var]").forEach((el) => {
    el.addEventListener("input", () => {
      const before = variancePosProblem(opt.variancePos, CLASSIC_VARIANCE_POSITIONS);
      opt.variancePos = { ...opt.variancePos, [el.dataset.optVar]: el.value };
      savePersisted(); // A9
      refreshSummary();
      setFoldLine("var", varianceLine(opt.variancePos));
      el.classList.toggle("invalid", Number.isNaN(parsePct(el.value)));
      if (before && opt.formError === before) {
        const now = variancePosProblem(opt.variancePos, CLASSIC_VARIANCE_POSITIONS);
        opt.formError = now;
        for (const shown of container.querySelectorAll(".opt-form-error")) {
          if (now) shown.textContent = now;
          else shown.remove(); // the footer copy (.opt-form-error-footer, the same element) goes with it
        }
      }
    });
  });
  // R88 Max total own (GPP only): kept as typed, no re-render, marked while it is not a percent from 0 to 900; a refusal it made goes once it reads.
  const ownBox = container.querySelector("#opt-max-total-own");
  ownBox?.addEventListener("input", () => {
    const before = maxTotalOwnProblem(opt.maxTotalOwn, LINEUP_SLOTS.length);
    opt.maxTotalOwn = ownBox.value;
    savePersisted(); // A9
    refreshSummary();
    const now = maxTotalOwnProblem(ownBox.value, LINEUP_SLOTS.length);
    ownBox.classList.toggle("invalid", now !== null);
    if (before && opt.formError === before && !now) {
      opt.formError = null;
      for (const shown of container.querySelectorAll(".opt-form-error")) shown.remove(); // the footer copy (.opt-form-error-footer) goes with it
    }
  });
  // The D73 stack: the value is kept in `opt`; nothing else on the panel depends on it, so no re-render. (Max per team is the
  // Team and game limits grid's Apply all, wired with the count rules below.)
  const bindValue = (sel, key, read) => {
    const el = container.querySelector(sel);
    el?.addEventListener("change", () => {
      opt[key] = read(el);
      savePersisted(); // A9
      refreshSummary();
      setFoldLine("stack", stackSummary());
    });
  };
  bindValue("#opt-stack-own", "stackOwn", (el) => Number(el.value));
  bindValue("#opt-stack-opp", "stackOpp", (el) => Number(el.value));
  bindValue("#opt-stack-own-more", "stackOwnOrMore", (el) => el.checked);
  bindValue("#opt-stack-opp-more", "stackOppOrMore", (el) => el.checked);
  for (const id of ["own", "opp", "own-more", "opp-more"]) {
    container.querySelector(`#opt-stack-${id}`)?.addEventListener("change", () => opt.qb.open.size && commit());
  }
  wireExposureSort(container);
  wirePickButtons(container);
  container.querySelector("#opt-go-btn")?.addEventListener("click", () => doGenerate());
  container.querySelector("#opt-stop-btn")?.addEventListener("click", () => doStop());
  container.querySelectorAll("[data-action='opt-rule']").forEach((btn) => {
    btn.addEventListener("click", () => {
      opt.rules[btn.dataset.key] = !ruleOn(opt.rules, btn.dataset.key);
      commit();
    });
  });
  container.querySelector("[data-action='opt-spread-dst']")?.addEventListener("click", () => {
    opt.spreadDst = !opt.spreadDst;
    commit();
  });
  // The Fast build (Adam 2:25 PM 12-26): Exact or Fast, remembered per slate with the other GPP settings; the redraw puts it on the fold's closed line.
  container.querySelector("#opt-build-speed")?.addEventListener("change", (e) => {
    opt.fast = e.target.value === "fast";
    commit();
  });
  wireCountRules(container, {
    get: () => opt.countRules ?? [],
    set: (rules) => {
      opt.countRules = rules;
      savePersisted();
      refreshSummary();
    }, // kept with the other GPP settings, per slate (lineup-memory.js)
    parts: () => slateParts(activeSlateRows(store.get().board), activeSlateGames(store.get().board)),
    dropped: () => opt.countRulesDropped,
    getMax: () => opt.maxPerTeam ?? "",
    setMax: (text) => {
      opt.maxPerTeam = text;
      savePersisted();
      refreshSummary();
    },
    commit,
  });
  wireLineupRules(container, {
    get: () => opt.lineupRules ?? [],
    set: (rules) => {
      opt.lineupRules = rules;
      savePersisted();
      refreshSummary();
    }, // kept with the other GPP settings, per slate (lineup-memory.js)
    view: () => {
      const board = store.get().board;
      const people = playerView(activeSlateRows(board));
      const all = playerView(board?.rows ?? []);
      return {
        parts: slateParts(activeSlateRows(board), activeSlateGames(board)),
        players: people.players,
        nameOf: all.nameOf,
        idOf: people.idOf, // a name typed or picked must be a man of the slate on screen
        labelOf: all.labelOf,
      };
    },
    active: () => opt.mode !== "cash",
    commit,
  });
  const settingsEl = container.querySelector("#opt-panel");
  if (settingsEl) {
    wireQbStacks(settingsEl, {
      qbs: opt.qb,
      globals: qbGlobals,
      ownMax: OPT_STACK_OWN_MAX,
      oppMax: OPT_STACK_OPP_MAX,
      commit,
      save: savePersisted,
    });
    // 🔵 2026-10-17: wireQbStacks saves a QB's own stack boxes without a re-render; this listener (added after its own,
    // so it runs after the edit) keeps the footer's "custom stacks on N QBs" current.
    settingsEl.addEventListener("change", () => {
      refreshSummary();
      // Adam 2026-10-18 1:50 AM: a QB's own boxes change whether the Default stack rows still apply, with no re-render.
      const rowsEl = settingsEl.querySelector(".opt-stack-rows");
      if (!rowsEl) return;
      const live = stackDefaultsApply(store.get().board);
      rowsEl.classList.toggle("opt-row-inert", !live);
      for (const attr of ["title", "aria-label"]) {
        if (live) rowsEl.removeAttribute(attr);
        else rowsEl.setAttribute(attr, STACK_INERT_TITLE);
      }
    });
  }
  container.querySelectorAll("[data-action='opt-avoid']").forEach((btn) => {
    btn.addEventListener("click", () => {
      const g = btn.dataset.game;
      if (opt.mode === "cash")
        opt.cash.avoid = opt.cash.avoid.includes(g) ? opt.cash.avoid.filter((x) => x !== g) : [...opt.cash.avoid, g]; // Cash mode job 3b: cash's own list
      else if (opt.avoid.has(g)) opt.avoid.delete(g);
      else opt.avoid.add(g);
      commit();
    });
  });
  container.querySelectorAll("[data-action='opt-save']").forEach((btn) => {
    btn.addEventListener("click", () => saveGenerated([btn.dataset.uid]));
  });
  container.querySelectorAll("[data-action='opt-discard']").forEach((btn) => {
    btn.addEventListener("click", () => discardGenerated(btn.dataset.uid));
  });
  // D74: the New / Saved tabs; the pick is remembered for this page load.
  container.querySelectorAll("[data-action='opt-tab']").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (opt.resultsTab === btn.dataset.tab) return;
      opt.resultsTab = btn.dataset.tab === "saved" ? "saved" : "new";
      clearMustHave(); // NBA parity batch 1 (rules repo 1:17 PM 11-29), NBA's ltview: a view change clears both sides
      commit();
    });
  });
  container.querySelectorAll("[data-action='opt-sort']").forEach((btn) => {
    btn.addEventListener("click", () => {
      const tab = btn.dataset.tab === "saved" ? "saved" : "new";
      opt.sort = { ...opt.sort, [tab]: nextSort(opt.sort[tab], btn.dataset.key, LOOK_SORT_KEYS) };
      commit();
    });
  });
  // The panel's collapsed settings groups (Stack, Rules, caps and QB stacks, Cash's Max per team and Avoid games): open or close one and redraw.
  container.querySelectorAll("[data-setop]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const key = btn.dataset.setop;
      if (openSetops.has(key)) openSetops.delete(key);
      else openSetops.add(key);
      commit();
    });
  });
  container.querySelectorAll("[data-action='opt-open-lineups']").forEach((btn) =>
    btn.addEventListener("click", () => {
      opt.doneNote = false;
      jumpToResults();
    }),
  );
  // The pool's Min % and Max % boxes (A3, round 3 fixes; limit-box.js): kept per slate and saved to localStorage when the box closes (Enter or a click
  // away; Esc puts the old text back; an emptied box removes the limit). Typing alone changes nothing; a Build started while one is open reads it (doGenerate).
  for (const [field, attr] of [
    ["playerMax", "data-player-max"],
    ["playerMin", "data-player-min"],
  ]) {
    container.querySelectorAll(`[${attr}]`).forEach((el) => {
      const id = el.getAttribute?.(attr) ?? el.dataset[field];
      const crossedNow = () =>
        limitsCrossed(
          playerMinFor(slateKeyOf(store.get().board))[id] ?? "",
          playerMaxFor(slateKeyOf(store.get().board))[id] ?? "",
          parsePct,
        );
      let wasCrossed = crossedNow();
      wireLimitBox(el, {
        selector: `[${attr}="${id}"]`,
        // The sentence a refused text leaves (held, drawn beside his row, and stopping a Build): it names the man and the old limit that stays.
        refusalText: (typed) =>
          `${currentRowById().get(String(id))?.name ?? "A player"}'s ${field === "playerMax" ? "Max %" : "Min %"} was not saved: "${String(typed).trim()}" is not a percent from 0 to 100, so his old limit stays. Fix the box or clear it.`,
        doc: typeof document === "undefined" ? null : document,
        parse: parsePct,
        save: (text) => {
          wasCrossed = crossedNow();
          setPlayerLimit(field, id, text);
        },
        afterSave: () => {
          if (crossedNow() !== wasCrossed) commit(); // item 18: the row's `Min is above Max` appears or goes (an open box is carried through the redraw)
          if (opt.formError) {
            opt.formError = null;
            container.querySelector(".opt-form-error")?.remove();
            container.querySelector(".opt-form-error-footer")?.remove(); // the footer copy goes with the head copy
          }
          refreshSummary(); // "caps on N players" follows the boxes
        },
      });
    });
  }
}
