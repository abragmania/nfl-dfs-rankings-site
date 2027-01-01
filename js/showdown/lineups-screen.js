// The Showdown Lineups tab (Adam 2026-11-05): where built lineups go, with Recently generated (the kept builds, lineups-store.js) and Saved (this game's saved lineups, the server's store through lineup.js).
// This file draws the tab into its own panel and wires the bar, the build headers and the built cards; the saved cards' wiring (rename, Load, Download, Delete) and the saved list stay lineup.js's (lineupsHands),
// so they work as they did. Markup: lineups-view.js. Live app and public site alike: nothing here needs the server but the saved lineups and a Save.
import { dkLineupCsv, dkCsvFileName, dkCsvShortStatus, downloadText } from "../dk-lineup-csv.js?v=709e81620b";
import {
  nextExpSort,
  screenIs,
  onPhoneOrTablet,
  onScreenChange,
  EXPOSURE_BESIDE,
  TABLET_SIDEWAYS,
} from "../lineup-exposure.js?v=709e81620b";
import { PHONE_QUERY } from "../phone-bar-core.js?v=709e81620b";
import { heightVar } from "../pin-list.js?v=709e81620b";
import { toggleMustHave, nextSides, applyCompare, seatChips } from "../lineup-filter.js?v=709e81620b";
import { uniqueSavedName } from "../lineup.js?v=709e81620b";
import { postShowdownLineup } from "./api.js?v=709e81620b";
import { requestFailureText } from "./read-json.js?v=709e81620b";
import { boardIndex, pickChipName, sdSameMan } from "./optimizer-state.js?v=709e81620b";
import { optimizerState, optimizerLive, optimizerExcludes, setSavedSource } from "./optimizer.js?v=709e81620b";
import { meterRequestBody, postLineupMeter } from "./lineup-meter.js?v=709e81620b";
import { cardMeterHtml } from "./optimizer-view.js?v=709e81620b";
import { saveExp } from "./view-memory.js?v=709e81620b";
import { lineupsHands, setLineupsRedraw } from "./lineup.js?v=709e81620b";
import {
  keptBuilds,
  keptNote,
  keptBlocking,
  findKept,
  removeKeptBuild,
  discardKeptLineup,
  onKeptChange,
  savedKeySet,
  isSaved,
  saveBodyFor,
  SORT_KEYS,
} from "./lineups-store.js?v=709e81620b";
import { takeWantedView } from "./lineups-nav.js?v=709e81620b";
import { markSeen } from "../new-lineups.js?v=709e81620b";
import {
  freshUi,
  controlBarHtml,
  bodyHtml as viewBodyHtml,
  viewOf,
  savedShown,
  shownRecentUids,
} from "./lineups-view.js?v=709e81620b";
import { statusLineHtml } from "../row-message.js?v=709e81620b";
import { fitNames } from "../look-row.js?v=709e81620b"; // NBA parity batch 7
import { nextSort, wireSortFold } from "../lineup-sort.js?v=709e81620b"; // the one sort-click rule (classic's): the lit key reverses, another starts in its own direction
import { openSetops } from "../lineup-view.js?v=709e81620b";
import { saveOutcome, isAlreadySavedAnswer } from "../save-outcome.js?v=709e81620b";
import {
  sdCompareOn,
  syncSdCompare,
  sdCompareSwitchHtml,
  sdCompareBodyHtml,
  wireSdCompare,
} from "./lineups-compare.js?v=709e81620b"; // NBA parity batch 10 (rules repo 1:17 PM 11-29): the Compare screen
import { onPullFacts } from "../pull-known.js?v=709e81620b";
import { wireSpots, DESKTOP_SAVED_QUERY } from "../saved-spots.js?v=709e81620b";
import { showdownSpots } from "./sd-spots.js?v=709e81620b"; // NBA parity batch 12: Spots on Saved

let ui = freshUi();
const sidesToUi = (s) => ({ chosen: s.ids, without: s.without }); // nextSides' answer as this screen's two lists
let uiKey = null; // the game the bar's choices belong to
let last = null; // {container, board, key}: what the last draw was given
let queue = null; // the cards a running save still has to do: a tap while it runs joins it, never lost (tester F11)
const gone = new Map(); // discarded cards not yet written: uid -> the card's height, held on screen until he moves on, so Undo works and nothing jumps (tester F12)
const meters = new Map(); // a saved GPP card's meter line by what it was measured for (tester F35)
let seenBuilds = { key: null, ids: new Set() }; // the builds the last draw showed, so a new one clears the old message
let textTimer = null; // the player box's pause before the lists redraw
export const TEXT_PAUSE_MS = 150;

const redraw = () => {
  if (last && !last.container.hidden) draw();
};
setLineupsRedraw(redraw); // a saved card's rename, delete or load in lineup.js redraws this tab too
setSavedSource(() => lineupsHands().saved.lineups);

/** Writes the discards he did not undo. */
function flushGone() {
  if (!gone.size || !last) return;
  const uids = [...gone.keys()];
  gone.clear();
  for (const uid of uids) discardKeptLineup(uiKey, uid);
}
// A tap anywhere off this tab (another tab, the header) or leaving the page ends the chance to undo.
if (typeof document !== "undefined" && typeof document.addEventListener === "function") {
  document.addEventListener(
    "click",
    (e) => {
      if (gone.size && last?.container.contains?.(e.target) === false) flushGone();
    },
    true,
  );
  globalThis.window?.addEventListener?.("pagehide", flushGone);
}
onKeptChange(redraw); // a Build, Discard or Remove build redraws it when it is on screen
onScreenChange([EXPOSURE_BESIDE, TABLET_SIDEWAYS, PHONE_QUERY], redraw);
onPullFacts((kind) => {
  if (kind === "showdown") redraw();
}); // NBA parity batch 8: a build header's "Built on the earlier pull" follows the last pull status
/** NBA parity batch 12: the spots adapter of game `key`; a spot answer that lands after another game came on screen is dropped and that game's list read again (🔵 finding 3). */
const spotsOf = (hands, key) =>
  showdownSpots(
    hands,
    key,
    () => paintBody(),
    () => last?.key,
    () => {
      if (last)
        Promise.resolve(lineupsHands(last.board, last.key).reread()).then(
          () => paintBody(),
          (e) => console.warn("spots: the saved lineups could not be read again", e?.message),
        );
    },
  );

/** NBA parity batch 11: while the builds kept on the server are being read, or could not be read, Recently generated shows that sentence alone, never "no lineups". */
const bodyHtml = (v) =>
  keptBlocking(last.key) && !v.builds.length && viewOf(v.ui, v.builds) === "recent"
    ? statusLineHtml(v.note, "warn")
    : viewBodyHtml(v);

const CARD_STEP = 40; // as the classic Lineups page draws (look-lineups.js CARD_PAGE)
let cardsDrawn = { key: "", n: CARD_STEP };
/** How many cards the list on show draws: the first step for a list not drawn before. */
function cardCap(key) {
  const list = `${key}:${ui.view ?? ""}:${ui.mode ?? ""}`;
  if (cardsDrawn.key !== list) cardsDrawn = { key: list, n: CARD_STEP };
  return cardsDrawn.n;
}

function viewData(hands) {
  const { board, key } = last;
  // A new build makes the last message (a download's line, a save's answer) old news: it goes on the build's first draw.
  const buildIds = keptBuilds(key).map((b) => b.id);
  if (seenBuilds.key === key && buildIds.some((id) => !seenBuilds.ids.has(id))) {
    setMsg("");
    gone.clear(); // a new Build replaced the list the discards were from
  }
  seenBuilds = { key, ids: new Set(buildIds) };
  const index = boardIndex(board);
  const saved = hands.saved;
  return {
    board,
    ui,
    wide: screenIs(EXPOSURE_BESIDE),
    builds: keptBuilds(key),
    note: keptNote(key),
    saved,
    personOf: index.personOf,
    savedKeys: {
      cash: savedKeySet(saved.lineups, "cash", index.personOf),
      gpp: savedKeySet(saved.lineups, "gpp", index.personOf),
    },
    exp: optimizerState().exp,
    confirm: hands.confirm,
    busy: hands.busy, // a running save disables nothing: the next tap joins it
    gone,
    cardCap: cardCap(key),
    cardStep: CARD_STEP,
    cardOf: hands.cardOf,
    dk: hands.dk,
    spots: spotsOf(hands, key), // NBA parity batch 12: Spots on Saved (sd-spots.js)
    compare: sdCompareOn(key) ? (v, view, input) => sdCompareBodyHtml(key, v, view, input) : null, // NBA parity batch 10: Compare in place of the cards while it is on
  };
}

function setMsg(text, tone = "warn") {
  ui.msg = text ? { text: String(text).replace(/\n+/g, " "), tone } : null;
}

// NBA parity batch 2 item 3 (rules repo 1:17 PM 11-29): Save keeps the scroll, classic's method (look-lineups.js keepLineupsScroll / restoreLineupsScroll, a39dbd08): a redraw (a card's Save,
// a Discard, a sort) replaces the tab's markup, so the draw notes where the page and the exposure column stand and puts them back after the wiring, for the same list of the same mode only.
let keptScroll = null;
let drawnScrollKey = null; // the list and mode the tab last drew
const scrollKey = () => `${ui.view ?? ""}:${ui.mode ?? ""}`;
function keepScroll(container) {
  keptScroll = null;
  if (typeof window === "undefined" || !container.querySelector?.("#sdl-body") || drawnScrollKey !== scrollKey())
    return; // nothing on screen yet, or another list
  keptScroll = { page: window.scrollY, ex: container.querySelector(".sdl-exposure")?.scrollTop ?? 0 };
}
function restoreScroll(container) {
  const kept = keptScroll;
  keptScroll = null;
  drawnScrollKey = scrollKey();
  if (!kept) return;
  const ex = container.querySelector?.(".sdl-exposure");
  if (ex) ex.scrollTop = kept.ex;
  if (Math.abs(window.scrollY - kept.page) > 1) window.scrollTo(window.scrollX, kept.page);
}

/** Draws the whole tab: the bar, then the body. */
function draw() {
  const { container, board, key } = last;
  keepScroll(container);
  clearTimeout(textTimer); // a draw shows the typed text itself
  const box = container.querySelector("#sdl-text");
  const typing =
    box && typeof document !== "undefined" && document.activeElement === box
      ? { start: box.selectionStart, end: box.selectionEnd }
      : null; // the player box keeps the keyboard and its caret across the redraw
  const hands = lineupsHands(board, key);
  syncSdCompare(key, keptBuilds(key)); // NBA parity batch 10: a new Build resets Compare (Adam 12:36 PM)
  const data = viewData(hands); // first: a new Build drops the pending discards before the bar counts them
  container.innerHTML = `${controlBarHtml(ui, data.builds, hands.saved.lineups.length, { switchHtml: sdCompareSwitchHtml(key), on: sdCompareOn(key) }, gone.size)}<div id="sdl-body">${bodyHtml(data)}</div>`;
  wireSdCompare(container, () => last.key, redraw); // NBA parity batch 10: the switch, the Compare controls and Escape (wired once per box)
  wireBar(container, hands);
  wireBody(container, hands);
  seatActions(container);
  seatFilterChips(container);
  heightVar(container.querySelector("#sdl-bar"), container, "--sdl-bar-h"); // the column titles of Compare pin right under the bar
  hands.focus(container); // an open confirm or rename box takes the keyboard, as it did on the Optimizer tab
  if (typing) {
    const next = container.querySelector("#sdl-text");
    next?.focus?.({ preventScroll: true });
    next?.setSelectionRange?.(typing.start, typing.end);
  }
  restoreScroll(container);
  fitNames(container); // NBA parity batch 7: a card row that holds the red tag shows the short name where the whole one does not fit (classic's rows do, look-row.js)
  pinExposure(container);
  seeDrawn(container);
}

/** A build is seen once its heading is drawn on the tab he has open (the Compare screen draws none). */
function seeDrawn(container) {
  if (container.closest?.("[hidden]")) return;
  for (const build of container.querySelectorAll(".sdl-build[data-build]")) markSeen(build.dataset.build);
}

/** Draws the body only (the player box keeps the keyboard while he types). */
function paintBody() {
  if (!last || last.container.hidden) return;
  const { container, board, key } = last;
  const hands = lineupsHands(board, key);
  const body = container.querySelector("#sdl-body");
  if (!body) return; // NBA parity batch 12: a late redraw (the spots' entries read) finds no body when the tab was never drawn: skipped, never thrown
  keepScroll(container);
  body.innerHTML = bodyHtml(viewData(hands));
  wireBody(container, hands); // the body's controls are the only ones its selectors find: the bar keeps its own listeners
  seatActions(container);
  seatFilterChips(container);
  restoreScroll(container);
  fitNames(container);
  pinExposure(container);
  seeDrawn(container);
}

/** The body's Save all (Recently generated) or ticked-lineups row (Saved) rides in the bar, wired already, so it never sits on a row of its own; the one of the last draw goes first.
 *  On a sideways tablet Save all and Download all go on the line that names the build, when one build is on show (with more, they act on all of them and stay in the bar). */
function seatActions(container) {
  const bar = container.querySelector("#sdl-bar");
  bar?.querySelectorAll?.(".sdl-actions, .dk-download").forEach((el) => el.remove());
  const actions = container.querySelector("#sdl-body")?.querySelector?.(".sdl-actions, .dk-download");
  if (!actions) return;
  // A desktop: the Spot row shares the ticked lineups' line.
  const spots = screenIs(DESKTOP_SAVED_QUERY) ? container.querySelector("#sdl-body .spbar") : null;
  if (spots && actions.classList.contains("dk-download")) actions.append(spots);
  const heads = screenIs(TABLET_SIDEWAYS) ? container.querySelectorAll("#sdl-body .sdl-build-head") : [];
  const onBuild = heads.length === 1 && actions.classList.contains("sdl-actions");
  (onBuild ? heads[0] : bar)?.append?.(actions);
}

/** On a desktop the chips ride on the bar's own chip line, whose height is kept with or without one, so the cards never move (lineup-filter.js seatChips).
 *  On a phone or a tablet they ride in the star row, when a man is starred (classic's too). */
export function seatFilterChips(container) {
  if (screenIs(DESKTOP_SAVED_QUERY)) {
    seatChips(container, "#sdl-bar .sdl-chipline");
    return;
  }
  container.querySelector?.("#sdl-bar .lt-chips")?.remove();
  if (onPhoneOrTablet()) seatChips(container, "#sdl-body .lt-stars");
}

/** A desktop: the exposure column stays in view under the bar while the cards scroll, when it fits the window's height; a taller one scrolls with the page.
 *  Its head is one line whatever the filter, the whole of it on the hover. */
function pinExposure(container) {
  const column = container.querySelector?.(".sdl-exposure");
  if (!column?.classList) return;
  const head = column.querySelector?.(".opt-title");
  if (head) head.title = head.textContent;
  if (!screenIs(DESKTOP_SAVED_QUERY)) return;
  const bar = container.querySelector("#sdl-bar");
  const under = (parseFloat(getComputedStyle(bar).top) || 0) + bar.offsetHeight;
  column.classList.toggle("pinned", column.offsetHeight <= window.innerHeight - under);
}

function wireBar(container, hands) {
  container.querySelectorAll("[data-sdl-view]").forEach((btn) =>
    btn.addEventListener("click", () => {
      flushGone();
      ui.view = btn.dataset.sdlView;
      ui.chosen = [];
      ui.without = []; // NBA parity batch 1 (rules repo 1:17 PM 11-29): a view change clears both sides
      ui.names = {};
      ui.confirmRemove = null;
      setMsg("");
      draw();
    }),
  );
  container.querySelectorAll("[data-sdl-sort]").forEach((btn) =>
    btn.addEventListener("click", () => {
      flushGone();
      ui.sort = nextSort(ui.sort, btn.dataset.sdlSort, SORT_KEYS);
      draw();
    }),
  ); // a second click on the lit sort reverses it (classic's nextSort)
  wireSortFold(container, openSetops);
  container.querySelectorAll("[data-sdl-mode]").forEach((btn) =>
    btn.addEventListener("click", () => {
      flushGone();
      ui.mode = btn.dataset.sdlMode;
      draw();
    }),
  );
  container.querySelector("#sdl-text")?.addEventListener("input", (e) => {
    // the lists redraw once typing pauses (the same 150 ms as the filter bars), not on every key
    ui.text = e.target.value;
    clearTimeout(textTimer);
    textTimer = setTimeout(paintBody, TEXT_PAUSE_MS);
  });
}

function wireBody(body, hands) {
  // `body`: the tab's box (the body's controls are found by their own attributes)
  const { board, key } = last;
  body.querySelector("[data-sdl-more]")?.addEventListener("click", () => {
    cardsDrawn.n += CARD_STEP;
    draw();
  });
  body
    .querySelectorAll("[data-sd-opt-save]")
    .forEach((btn) => btn.addEventListener("click", () => saveBuilt([btn.dataset.sdOptSave])));
  body
    .querySelector("[data-sdl-save-all]")
    ?.addEventListener("click", () => saveBuilt(shownRecentUids(viewData(lineupsHands(board, key))))); // Save all unsaved: every shown card, the saved ones skipped and counted
  body
    .querySelectorAll("[data-sd-opt-load]")
    .forEach((btn) => btn.addEventListener("click", () => hands.requestLoad(btn.dataset.sdOptLoad)));
  body.querySelectorAll("[data-sd-opt-discard]").forEach((btn) =>
    btn.addEventListener("click", () => {
      gone.set(btn.dataset.sdOptDiscard, btn.closest?.(".opt-card")?.offsetHeight ?? 0);
      draw();
    }),
  );
  body.querySelector("[data-sdl-undo]")?.addEventListener("click", () => {
    gone.delete([...gone.keys()].pop()); // the last one discarded comes back first
    draw();
  });
  // A build's Exposure button opens its table; the open one's closes it.
  body.querySelectorAll("[data-sdl-exposure]").forEach((btn) =>
    btn.addEventListener("click", () => {
      const open = btn.getAttribute?.("aria-pressed") === "true";
      if (!screenIs(EXPOSURE_BESIDE)) ui.expOpen = !open; // beside the cards it never closes: the button only chooses the build
      ui.exposureBuild = btn.dataset.sdlExposure;
      paintBody();
    }),
  );
  body.querySelector("[data-sdl-exp-toggle]")?.addEventListener("click", () => {
    ui.expOpen = !ui.expOpen;
    paintBody();
  });
  body
    .querySelectorAll("[data-sdl-download]")
    .forEach((btn) => btn.addEventListener("click", () => downloadBuild(btn.dataset.sdlDownload)));
  body.querySelector("[data-sdl-download-all]")?.addEventListener("click", () => downloadShown());
  body.querySelectorAll("[data-sdl-remove]").forEach((btn) =>
    btn.addEventListener("click", () => {
      ui.confirmRemove = btn.dataset.sdlRemove;
      paintBody();
    }),
  );
  body.querySelectorAll("[data-sdl-remove-no]").forEach((btn) =>
    btn.addEventListener("click", () => {
      ui.confirmRemove = null;
      paintBody();
    }),
  );
  body.querySelectorAll("[data-sdl-remove-yes]").forEach((btn) =>
    btn.addEventListener("click", () => {
      ui.confirmRemove = null;
      removeKeptBuild(key, btn.dataset.sdlRemoveYes);
    }),
  );
  // The exposure table: a header sorts it, a Seat chip filters it (one state with the Optimizer's, kept per game), a Filter button picks a man in a seat (D77).
  body.querySelectorAll("[data-action='opt-exp-sort']").forEach((th) =>
    th.addEventListener("click", () => {
      const o = optimizerState();
      o.exp = nextExpSort(o.exp, th.dataset.col, "seats");
      saveExp(o.key, o.exp);
      paintBody();
    }),
  );
  body.querySelectorAll("[data-action='opt-exp-filter']").forEach((chip) =>
    chip.addEventListener("click", () => {
      const o = optimizerState();
      o.exp = { ...o.exp, filter: chip.dataset.filter };
      saveExp(o.key, o.exp);
      paintBody();
    }),
  );
  body.querySelectorAll("[data-action='opt-pick']").forEach((btn) =>
    btn.addEventListener("click", () => {
      const k = btn.dataset.pickId;
      if (!k) return;
      if (!ui.chosen.includes(k)) ui.names[k] = pickChipName(k, btn.dataset.pickName);
      Object.assign(ui, sidesToUi(nextSides({ ids: ui.chosen, without: ui.without }, "held", k, sdSameMan))); // a man is never on both sides
      paintBody();
    }),
  );
  // NBA parity batch 1 (rules repo 1:17 PM 11-29): `w/o` is by person (any seat); its chip carries his plain name.
  body.querySelectorAll("[data-action='opt-without']").forEach((btn) =>
    btn.addEventListener("click", () => {
      const k = btn.dataset.pickId;
      if (!k) return;
      if (!ui.without.includes(k)) ui.names[k] = btn.dataset.pickName || k;
      Object.assign(ui, sidesToUi(nextSides({ ids: ui.chosen, without: ui.without }, "without", k, sdSameMan)));
      paintBody();
    }),
  );
  body.querySelectorAll("[data-action='opt-pick-remove']").forEach((btn) =>
    btn.addEventListener("click", () => {
      ui.chosen = toggleMustHave(ui.chosen, btn.dataset.pickKey);
      paintBody();
    }),
  );
  body.querySelectorAll("[data-action='opt-without-remove']").forEach((btn) =>
    btn.addEventListener("click", () => {
      ui.without = toggleMustHave(ui.without, btn.dataset.pickKey);
      paintBody();
    }),
  );
  body.querySelectorAll("[data-action='opt-pick-clear']").forEach((btn) =>
    btn.addEventListener("click", () => {
      ui.chosen = [];
      ui.without = [];
      paintBody();
    }),
  );
  body.querySelector("[data-action='opt-compare']")?.addEventListener("click", () => {
    ui.compare = ui.compare !== true;
    paintBody();
  });
  applyCompare(
    body,
    ui.compare === true,
    ui.chosen,
    (el) => `${el.classList.contains("sd-cpt-slot") ? "cpt" : "flex"}:${el.dataset.cardId}`,
  ); // Compare: the held men's rows grey (page state, off on reload)
  hands.wireSaved(body, () => savedShown(hands.saved.lineups, ui, board, spotsOf(hands, key)));
  // NBA parity batch 12. The container, not the body: a desktop seats the Spot row up in the bar.
  if (viewOf(ui, keptBuilds(key)) === "saved") wireSpots(spotsOf(hands, key), body.parentElement ?? body);
  paintSavedMeters(body, hands);
}

/** A saved GPP card's copies and percent off best, as a built card shows them (tester F35), measured by the meter the rating box uses; each answer is kept. */
function paintSavedMeters(root, hands) {
  const holders = root.querySelectorAll("[data-sd-saved-meter]");
  if (!holders.length || !optimizerLive()) return;
  const { board, key } = last;
  const { personOf } = boardIndex(board);
  const excludes = optimizerExcludes("gpp");
  const person = (s) => ({ id: personOf.get(String(s.playerId)) ?? String(s.playerId) });
  const show = (id, html) => {
    const el = [...(last?.container.querySelectorAll("[data-sd-saved-meter]") ?? [])].find(
      (x) => x.dataset.sdSavedMeter === id,
    );
    if (el) el.innerHTML = html;
  };
  for (const el of holders) {
    const id = el.dataset.sdSavedMeter;
    const slots = hands.saved.lineups.find((l) => l.id === id)?.slots ?? [];
    const cpt = slots.find((s) => String(s.slot).toUpperCase() === "CPT");
    const body = meterRequestBody(
      board,
      cpt ? person(cpt) : null,
      slots.filter((s) => s !== cpt).map(person),
      excludes,
    );
    if (!body) {
      el.textContent = "Not measured";
      continue;
    }
    const sig = JSON.stringify([key, board?.generatedAt, board?.figures?.key, body]);
    let entry = meters.get(sig);
    if (entry?.html) {
      el.innerHTML = entry.html;
      continue;
    }
    if (!entry) {
      entry = {};
      entry.done = postLineupMeter(key, body, undefined, "gpp").then((data) => {
        if (!data || data.ok === false) throw new Error(data?.error?.message ?? "no answer");
        entry.html = cardMeterHtml(data);
      });
      meters.set(sig, entry);
    }
    entry.done.then(
      () => show(id, entry.html),
      (e) => {
        meters.delete(sig);
        console.warn("Saved card: the lineup could not be measured", e);
        show(id, "Not measured");
      },
    );
  }
}

/**
 * Save on a built card, and Save all unsaved (the shown cards not yet saved): each in its build's own mode, not the tab on screen. A card already saved is skipped, never sent
 * again and never refused (Adam 6:30 PM 11-09), and reads Saved ✓ (matched against the saved list, the server's answer; one answered "already saved" makes the list be read again).
 * The run says what it saved, what it skipped and what it could not save (save-outcome.js); a single card says nothing unless it failed. Saved marks what this run saved.
 */
async function saveBuilt(uids) {
  if (!last || !uids.length) return;
  if (queue) {
    queue.push(...uids.filter((uid) => !queue.includes(uid)));
    return;
  }
  const { board, key } = last;
  const index = boardIndex(board);
  queue = [...uids];
  const done = new Set();
  try {
    setMsg("");
    const skipped = [];
    const failed = [];
    const justSaved = [];
    const answeredSaved = [];
    let saved = 0;
    let stopped = null; // the reason the run stopped: every card after it is listed as not saved with it (G62)
    for (const uid of queue) {
      // the queue grows while this runs (an array's iterator reads what is added)
      if (last?.key !== key) break; // another game on screen now: nothing of this run is shown there
      done.add(uid);
      const found = findKept(key, uid);
      if (!found) {
        failed.push({ name: "a lineup", reason: "it is no longer on the list" });
        continue;
      }
      const { build, lineup } = found;
      const stem = build.mode === "cash" ? "Cash" : "Lineup";
      const cardName = `${stem} ${lineup.index + 1}`;
      const hands = lineupsHands(board, key); // read each time: the list grows as the run saves
      // Already saved is checked before a stop, so a saved card is never listed as "Not saved".
      if (
        isSaved(lineup, savedKeySet(hands.saved.lineups, build.mode, index.personOf), index.personOf) ||
        ui.knownSaved.has(uid)
      ) {
        skipped.push(cardName);
        continue;
      }
      if (stopped) {
        failed.push({ name: cardName, reason: stopped });
        continue;
      }
      try {
        const name = uniqueSavedName(
          cardName,
          hands.saved.lineups.map((l) => l.name),
          stem,
        );
        const data = await postShowdownLineup(key, saveBodyFor(build, lineup, name));
        if (last?.key !== key) break;
        if (isAlreadySavedAnswer(data)) {
          skipped.push(cardName);
          answeredSaved.push({ uid, build, lineup });
          continue;
        }
        if (!data || data.ok === false) {
          stopped = data?.error?.message ?? "Could not save the lineup.";
          failed.push({ name: cardName, reason: stopped });
          continue;
        }
        if (Array.isArray(data.lineups)) hands.setSaved(data.lineups);
        if (data.lineup?.id) justSaved.push(data.lineup.id);
        saved++;
      } catch (e) {
        stopped = requestFailureText(e);
        failed.push({ name: cardName, reason: stopped });
      }
    }
    if (last?.key === key) {
      const hands = lineupsHands(board, key);
      if (answeredSaved.length) {
        // saved from another tab or device since this list was read: read it again; a card it still cannot show reads Saved ✓ all the same
        await hands.reread();
        const now = lineupsHands(board, key).saved.lineups;
        for (const a of answeredSaved)
          if (!isSaved(a.lineup, savedKeySet(now, a.build.mode, index.personOf), index.personOf))
            ui.knownSaved.add(a.uid);
      }
      hands.markJustSaved(justSaved);
      // Single taps say nothing unless one failed: a line appearing over the cards would move them under the next tap.
      if (uids.length > 1 || queue.length === 1 || failed.length) {
        const said = saveOutcome({ asked: queue.length, saved, skipped, failed });
        setMsg(said.text, said.tone);
      }
    }
  } finally {
    const left = last?.key === key ? queue.filter((uid) => !done.has(uid)) : [];
    queue = null; // a throw anywhere in the run never leaves Save stuck
    redraw();
    if (left.length) saveBuilt(left); // tapped while the run was finishing
  }
}

/** Download (n) on a build header: that build's lineups as a DraftKings file (the same file the saved lineups' Download DK CSV writes). */
function downloadBuild(id) {
  const { board, key } = last;
  const build = keptBuilds(key).find((b) => b.id === id);
  if (!build) return;
  const shown = new Set(shownRecentUids(viewData(lineupsHands(board, key)))); // the header's count: the cards on screen (player box, chosen men)
  writeCsv(
    named(
      build.mode,
      build.lineups.filter((l) => shown.has(l.uid)),
    ),
    `${key}-${build.mode}`,
  );
}

/** The bar's Download all: every lineup on screen (the Mode switch, the player box and the chosen men decide which) in one file Adam uploads. */
function downloadShown() {
  const { board, key } = last;
  const uids = new Set(shownRecentUids(viewData(lineupsHands(board, key))));
  const lineups = keptBuilds(key).flatMap((b) =>
    named(
      b.mode,
      b.lineups.filter((l) => uids.has(l.uid)),
    ),
  );
  writeCsv(lineups, key);
}

const named = (mode, lineups) =>
  lineups.map((l) => ({ ...l, name: `${mode === "cash" ? "Cash" : "Lineup"} ${l.index + 1}` }));

function writeCsv(lineups, fileKey) {
  const { board, key } = last;
  const made = dkLineupCsv({ kind: "showdown", lineups, board, slateKey: key });
  if (made.text) downloadText(dkCsvFileName(fileKey), made.text);
  setMsg(
    made.text ? dkCsvShortStatus(made) : `Nothing downloaded: ${dkCsvShortStatus(made)}`,
    made.text && !made.skipped.length ? "notice" : "warn",
  );
  paintBody();
}

/** view.js calls this each time the Lineups tab is on screen. */
export function renderShowdownLineupsPanel(container, board, key) {
  last = { container, board, key };
  if (key !== uiKey) {
    uiKey = key;
    ui = freshUi();
  }
  const wanted = takeWantedView(); // the Optimizer's "N lineups built: open Lineups" asks for Recently generated
  if (wanted) {
    ui.view = wanted;
    ui.chosen = [];
    ui.without = [];
    ui.names = {};
    ui.text = "";
    setMsg("");
  }
  draw();
}

/** Test hook: the bar's state. */
export const lineupsUi = () => ui;
