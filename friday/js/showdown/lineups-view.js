// The Showdown Lineups tab's markup (Adam 2026-11-05, copied from the NBA optimizer's Lineups screen): the control bar, then Recently generated (every kept build, newest first, each under its
// header) or Saved (this game's saved lineups), each with the exposure table in a narrow column on the left and the cards on the right. What the cards and the exposure table show is the
// Showdown's own, drawn by optimizer-view.js (cardHtml, exposureHtml) and lineup-saved.js (the saved card): only where they sit is new. Markup only; lineups-screen.js keeps the state and the wiring.
import { escapeHtml } from "../format.js?v=0ce9bf83d7";
import { cardHtml, exposureHtml, provenanceText, provenanceTitle } from "./optimizer-view.js?v=0ce9bf83d7";
import { optNotesHtml, bendsLineHtml, unmetLineHtml } from "../lineup.js?v=0ce9bf83d7";
import { boardIndex, sdPlayersOf, sdPersonsOf, sdSetKey } from "./optimizer-state.js?v=0ce9bf83d7";
import {
  sameMatches,
  sameTagHtml,
  savedLabel,
  starredOf,
  starCounts,
  starStripHtml,
  staleNoteHtml,
} from "../lineup-card-marks.js?v=0ce9bf83d7"; // NBA parity batch 8: "same as Cash N", the star strip, the stale-pull note
import { pullFacts } from "../pull-known.js?v=0ce9bf83d7";
import { filterLineups, filterBarHtml, noLineupHtml } from "../lineup-filter.js?v=0ce9bf83d7";
import { dkDownloadHtml } from "../dk-lineup-ui.js?v=0ce9bf83d7";
import { numberLineups } from "../lineup-tags.js?v=0ce9bf83d7";
import { lineupModeOf } from "../lineup-cash.js?v=0ce9bf83d7";
import { lineupTotals } from "../lineup-totals.js?v=0ce9bf83d7";
import { statusLineHtml } from "../row-message.js?v=0ce9bf83d7";
import { playerFigures } from "./lineup-meter.js?v=0ce9bf83d7";
import { findRow } from "./lineup-saved.js?v=0ce9bf83d7";
import { noLineHtml } from "../no-picks.js?v=0ce9bf83d7"; // NBA parity batch 3: the NO line under a built card's heading
import {
  spotChipHtml,
  spotBarHtml,
  spotBannersHtml,
  spotFootHtml,
  spotFiltered,
  spotEmptyText,
  spotUi,
} from "../saved-spots.js?v=0ce9bf83d7"; // NBA parity batch 12: Spots on Saved
import {
  SORT_KEYS,
  FIRST_SORT,
  sortItems,
  matchesText,
  modeMatches,
  slotFigures,
  headerText,
  isSaved,
  countLineups,
  etClock,
} from "./lineups-store.js?v=0ce9bf83d7";
import { SORT_FOLD_KEY, sortFoldHtml } from "../lineup-sort.js?v=0ce9bf83d7";
import { openSetops } from "../lineup-view.js?v=0ce9bf83d7";

export const EMPTY_RECENT = "No lineups generated yet on this game. Build from the Optimizer tab.";
export const EMPTY_SAVED = "No saved lineups for this game yet.";
export const NO_FILTER_MATCH = "No lineups here match the filter.";
export const REMOVE_QUESTION = (n) => `Remove this build of ${n} lineups from Recently generated? Saved lineups stay.`;

const SORT_TITLE = {
  proj: "Most projected points first; click again for fewest",
  salary: "Most salary used first; click again for least",
  own: "Lowest total ownership first; click again for highest",
  built: "Newest first (a build's own order; saved lineups, the most recently saved first)",
};
const MODES = ["All", "Cash", "GPP"];
const OBJECTIVE_WORD = { proj: "projection", median: "median" };

/** The state a fresh Lineups screen starts with (per game). `sort` is lineup-sort.js nextSort's {key, dir}; `knownSaved` the uids of built cards a save answered "already saved" whose saved twin this page's list could not show (they read Saved ✓). */
export const freshUi = () => ({
  view: null,
  sort: { ...FIRST_SORT },
  mode: "All",
  text: "",
  chosen: [],
  without: [],
  names: {},
  confirmRemove: null,
  exposureBuild: null,
  expOpen: false, // the exposure table starts closed (tester F27)
  msg: null,
  knownSaved: new Set(),
});

const seg = (items, on, attr) =>
  items
    .map(
      (v) =>
        `<button type="button" class="sdl-btn${on === v ? " active" : ""}" ${attr}="${v}">${escapeHtml(v)}</button>`,
    )
    .join("");

/** The Sort buttons: the active one lit with ▲ or ▼ (none on Newest), as classic's Lineups bar draws them (look-lineups.js). */
function sortButtonsHtml(sort) {
  return SORT_KEYS.map((k) => {
    const on = k.key === sort?.key;
    const arrow = on && k.key !== "built" ? (sort.dir === "asc" ? " ▲" : " ▼") : "";
    return `<button type="button" class="sdl-btn${on ? " active" : ""}" data-sdl-sort="${k.key}" aria-pressed="${on}" title="${escapeHtml(SORT_TITLE[k.key] ?? k.title)}">${escapeHtml(k.label)}${arrow}</button>`;
  }).join("");
}

/** The Sort group's room while Compare is on (a desktop keeps every control where it is): an empty spacer of each button's width (look.css). */
const sortRoomHtml = () => SORT_KEYS.map((k) => `<span class="sr sr-${k.key}" aria-hidden="true"></span>`).join("");

/** The lit Sort button's words, for the phone's fold line. */
function sortWords(sort) {
  const lit = SORT_KEYS.find((k) => k.key === sort?.key) ?? SORT_KEYS.find((k) => k.key === "built");
  const arrow = lit.key !== "built" ? (sort.dir === "asc" ? " ▲" : " ▼") : "";
  return `${lit.label}${arrow}`;
}

/** The view on screen: the one asked for, else Recently generated when any build is kept, else Saved. */
export const viewOf = (ui, builds) =>
  ui.view === "recent" || ui.view === "saved" ? ui.view : builds.length ? "recent" : "saved";

/** The bar: the two views with their counts, the Cards | Compare switch (`cmp`: {switchHtml, on}, NBA parity batch 10; none draws no switch), the player filter box, Sort (not drawn
 *  on Compare, which sorts by its own headings) and Mode. */
export function controlBarHtml(ui, builds, savedCount, cmp = null, discarded = 0) {
  const view = viewOf(ui, builds);
  return `
    <div class="sdl-bar" id="sdl-bar">
      <span class="sdl-views"><button type="button" class="sdl-btn${view === "recent" ? " active" : ""}" data-sdl-view="recent">Recently generated <b>${countLineups(builds) - discarded}</b></button><button type="button" class="sdl-btn${view === "saved" ? " active" : ""}" data-sdl-view="saved">Saved <b>${savedCount}</b></button></span>${cmp?.switchHtml ?? ""}
      <input type="text" class="sdl-filter" id="sdl-text" placeholder="Filter by player..." value="${escapeHtml(ui.text)}" aria-label="Filter by player" autocomplete="off" />
      ${sortFoldHtml(openSetops.has(SORT_FOLD_KEY), cmp?.on ? null : sortWords(ui.sort), ui.mode)}
      <span class="sdl-group${cmp?.on ? " off" : ""}"><span class="sdl-label">Sort</span>${cmp?.on ? sortRoomHtml() : sortButtonsHtml(ui.sort)}</span>
      <span class="sdl-group"><span class="sdl-label">Mode</span>${seg(MODES, ui.mode, "data-sdl-mode")}</span>
      <div class="sdl-chipline"></div>
    </div>`;
}

const chipsOf = (ui) => ui.chosen.map((key) => ({ key, name: ui.names[key] ?? key }));
// NBA parity batch 1 (rules repo 1:17 PM 11-29): the Without side (person keys, read whichever seat he holds), beside the Filter side.
const withoutChipsOf = (ui) => (ui.without ?? []).map((key) => ({ key, name: ui.names[key] ?? key }));
const sidesOn = (ui) => ui.chosen.length > 0 || (ui.without ?? []).length > 0;
const barOf = (ui, shown, total) => filterBarHtml(chipsOf(ui), shown, total, ui.compare === true, withoutChipsOf(ui));
const noneOf = (ui) =>
  sidesOn(ui)
    ? noLineupHtml(
        chipsOf(ui).map((c) => c.name),
        withoutChipsOf(ui).map((c) => c.name),
      )
    : NO_FILTER_MATCH;
/** The lineups of `list` holding every Filter man and none of the Without men; `viewOf(lineup)` is the lineup as the filter reads it (a saved one through savedView). */
const passOf = (list, ui, viewOf = (l) => l) =>
  filterLineups(
    list,
    ui.chosen,
    (l) => sdPlayersOf(viewOf(l)),
    ui.without ?? [],
    (l) => sdPersonsOf(viewOf(l)),
  ).map((e) => e.item);
const pickOf = (ui) => ({
  isChosen: (key) => ui.chosen.includes(String(key)),
  isWithout: (key) => (ui.without ?? []).includes(String(key)),
  without: ui.without ?? [],
  names: ui.names,
});

/** A saved lineup as the "only lineups with" filter and the exposure table read it: his live board row's name and ownership for the seat, the snapshot's when he left the board. */
function savedView(lineup, index) {
  return {
    slots: (lineup?.slots ?? []).map((s) => {
      const personId = index.personOf.get(String(s.playerId)) ?? String(s.playerId);
      const row = index.rowOf.get(personId);
      const cpt = String(s.slot ?? "").toUpperCase() === "CPT";
      return {
        slot: s.slot,
        personId,
        name: row?.name ?? s.name,
        own: row ? ((cpt ? row.ownCpt : row.ownFlex) ?? null) : (s.own ?? null),
      };
    }),
  };
}

/** A saved lineup's {used, proj, own} from the live board, as its card's totals block reads them. */
function savedFigures(lineup, board) {
  const men = (lineup.slots ?? []).map((s) => {
    const row = findRow(board, s.playerId);
    if (!row) return { salary: s.salary };
    const cpt = String(s.slot ?? "").toUpperCase() === "CPT";
    const f = playerFigures(row, cpt);
    return { salary: cpt ? row.cptSalary : row.salary, proj: f.proj, own: f.notOnBoard ? null : f.own };
  });
  const t = lineupTotals(men);
  return { used: t.used, proj: t.proj, own: t.own };
}

/** The saved lineups, most recently saved first (a lineup with no readable time after those that have one, the later in the list first). */
export function recentFirst(list) {
  const ms = (l) => {
    const t = Date.parse(l?.savedAt ?? "");
    return Number.isFinite(t) ? t : -Infinity;
  };
  return list
    .map((l, i) => ({ l, i }))
    .sort((a, b) => ms(b.l) - ms(a.l) || b.i - a.i)
    .map((x) => x.l);
}

function buildInfoHtml(b) {
  // No grey lines over the cards (Adam 2:08 AM 12-25: "I'll never read it"): the source and time ride on the build title's hover; only a rule switched off
  // for the build, or a man left out of a rule that stays on, is drawn, because each changed what was built.
  return optNotesHtml(drawnNotes(b.notes).filter((n) => /is off for these lineups| left out of "/.test(n)));
}

/** The build title's hover: how it was built and its sources with their times. */
function buildInfoTitle(b) {
  const basis =
    b.mode === "cash"
      ? `Built by ${b.basis === "median" ? "TwoGun's median" : "projection"}`
      : `Built from ${b.boardMode === "twogun" ? "TwoGun's projections" : "this game's sources"}, by ${OBJECTIVE_WORD[b.objective] ?? "projection"}`;
  return [[basis, provenanceText(b)].filter(Boolean).join(" · "), provenanceTitle(b)].filter(Boolean).join("\n");
}

/** A GPP build shows one short line, whatever its stored notes say (a build kept from before the short note printed forty lines of shapes): mode, within N% of
 *  best, max copies; the per-shape list and every other GPP sentence stay off the screen (rules repo 8:28 PM 12-24). Other builds' notes are drawn as stored. */
export function drawnNotes(notes) {
  const list = (notes ?? []).filter((n) => typeof n === "string");
  const gpp = list.filter((n) => /^GPP build mode/.test(n));
  if (!gpp.length) return list;
  const all = gpp.join(" ");
  const within = all.match(/within (\d+(?:\.\d+)?)% of (?:the )?best/);
  const copies = all.match(/max (\d+) copies|at most (\d+) (?:estimated )?copies/);
  return [
    [
      "Tracked shapes",
      within ? `within ${within[1]}% of best` : "",
      copies ? `max ${copies[1] ?? copies[2]} copies` : "",
    ]
      .filter(Boolean)
      .join(" · "),
  ];
}

function buildHeadHtml(
  b,
  ui,
  exposureOn,
  discarded = 0,
  shownCount = b.lineups.length - discarded,
  pick = true,
  ownDl = false,
) {
  const n = b.lineups.length - discarded;
  const expBtn = pick
    ? `<button type="button" class="sdl-mini sdl-exp-btn${exposureOn ? " active" : ""}" data-sdl-exposure="${escapeHtml(b.id)}" aria-pressed="${exposureOn}" title="Show this build's exposure in the column on the left">Exposure</button>`
    : "";
  const remove =
    ui.confirmRemove === b.id
      ? `<span class="sdl-remove-ask" role="alertdialog" aria-label="${escapeHtml(REMOVE_QUESTION(n))}"><span>${escapeHtml(REMOVE_QUESTION(n))}</span><button type="button" class="sdl-mini danger" data-sdl-remove-yes="${escapeHtml(b.id)}">Remove</button><button type="button" class="sdl-mini" data-sdl-remove-no>Cancel</button></span>`
      : `<button type="button" class="sdl-mini danger" data-sdl-remove="${escapeHtml(b.id)}">Remove build</button>`;
  const download = ownDl
    ? `<button type="button" class="sdl-mini" data-sdl-download="${escapeHtml(b.id)}" title="Download this build's lineups shown here as a DraftKings lineup file">Download (${shownCount})</button>`
    : "";
  return `<div class="sdl-build-head"><span class="sdl-build-title" title="${escapeHtml(buildInfoTitle(b))}">${escapeHtml(headerText(b))}</span>${staleNoteHtml({ builtMs: Date.parse(b.at), facts: pullFacts("showdown") })}${expBtn}${download}${remove}</div>`;
}

/**
 * Recently generated. `v` = {board, builds, ui, savedKeys ({cash, gpp}: Sets of set keys), personOf, exp, confirm, busy}. Builds stay newest first whatever the sort; the sort, Mode, the player box and the chosen men
 * only decide which lineups of each build show and in what order inside it.
 */
/** The builds and cards Recently generated shows: {shown: [{build, items}] (the Mode switch, the player box and the chosen men decide which, in the sort's order), beforePick (cards before the chosen men)}. */
function shownRecent(builds, ui) {
  const shown = [];
  let beforePick = 0;
  for (const b of builds.filter((x) => modeMatches(x.mode, ui.mode))) {
    const typed = b.lineups.filter((l) =>
      matchesText(
        l.slots.map((s) => s.name),
        ui.text,
      ),
    );
    beforePick += typed.length;
    const items = passOf(typed, ui);
    if (items.length) shown.push({ build: b, items: sortItems(items, ui.sort, (l) => slotFigures(l.slots)) });
  }
  return { shown, beforePick };
}

/** NBA parity batch 3 (Adam 4:50 PM 11-19 on NBA; rules repo 11-29): a built card (optimizer-view.js cardHtml) with its build's NO line put right
 *  under its heading, before the seat rows; the card unchanged when the build had none. Pure. (Here rather than in cardHtml while another builder owns
 *  optimizer-view.js; the marker is the one opt-card-players box each card has.) */
export function withNoLine(card, names) {
  const line = noLineHtml(names);
  const bad = line ? card.indexOf('<div class="lt-bad"') : -1; // NBA parity batch 7: the red banner (when the card has one) comes after the NO line, as NBA's
  const at = line ? (bad >= 0 ? bad : card.indexOf('<div class="opt-card-players')) : -1;
  return at < 0 ? card : `${card.slice(0, at)}${line}${card.slice(at)}`;
}

/** NBA parity batch 8 (NBA sameTag): a Showdown card, built or saved, with "same as Cash N" on its footer, never in its head (a wrapped head dropped the card's rows below its neighbours'): a built card's copies strip, else its
 *  last line; a saved card's Load and Delete row. The card unchanged with no tag or no place. Pure. */
export function withSameTag(card, tag) {
  if (!tag) return card;
  const place = [/<div class="sd-card-meter">/, /<div class="saved-lineup-actions">/].find((re) => re.test(card));
  if (place) return card.replace(place, (m) => m + tag);
  return /^\s*<div class="opt-card[ "]/.test(card)
    ? card.replace(/<\/div>\s*$/, () => `<div class="sd-card-same">${tag}</div></div>`)
    : card;
}

/** The star strip over the lineups on show (`lineups`: each one's slots): every starred man of the board (by person) and how many of them hold him in any seat. Pure. */
function starStripOf(board, index, lineups) {
  const personOf = (s) => index.personOf.get(String(s.playerId)) ?? String(s.personId ?? s.playerId);
  return starStripHtml(
    starCounts(
      starredOf(board?.rows, (r) => String(r.id)),
      lineups.map((slots) => (slots ?? []).map(personOf)),
    ),
  );
}

function recentBodyHtml(v) {
  const { board, builds, ui } = v;
  const index = boardIndex(board);
  // "same as Cash N": a GPP lineup of any build whose seats (Captain apart) equal a Cash lineup's of any build; Cash builds are newest first, so the newest match is named, with its build's time when there is more than one Cash build.
  const cashBuilds = builds.filter((b) => b.mode === "cash").length;
  const sameOf = sameMatches(
    builds.flatMap((b) =>
      b.lineups.map((l) => ({
        id: l.uid,
        mode: b.mode,
        key: sdSetKey(l.slots, index.personOf),
        label: `Cash ${l.index + 1}`,
        where: cashBuilds > 1 ? `built ${etClock(b.at)} ET` : "",
      })),
    ),
  );
  const sameTag = (l) => {
    const hit = sameOf.get(l.uid);
    return hit ? sameTagHtml(hit.label, hit.where) : "";
  };
  if (!builds.length) return `<div class="saved-lineups-empty sdl-empty">${EMPTY_RECENT}</div>`;
  const { shown, beforePick } = shownRecent(builds, ui);
  const gone = v.gone ?? new Map(); // discarded, not yet written: its place is held so nothing moves under the finger
  const kept = (items) => items.filter((l) => !gone.has(l.uid));
  const all = shown.flatMap((s) => s.items);
  if (!all.length) return `${barOf(ui, 0, beforePick)}<div class="saved-lineups-empty sdl-empty">${noneOf(ui)}</div>`;
  // The exposure column is one build's, as Showdown has it (that build's Min / Max marks, its Captain and FLEX counted apart): the one picked with a header's Exposure button, else the newest on screen after the Mode filter.
  const of = shown.find((s) => s.build.id === ui.exposureBuild) ?? shown[0];
  const whole =
    of.items.length === of.build.lineups.length &&
    of.build.lineups.length === of.build.made &&
    of.build.made >= (of.build.marks?.asked ?? Infinity);
  const open = v.wide || ui.expOpen; // a wide desktop has the list beside the cards always, as the main slate
  const pickable = !v.wide || shown.length > 1; // there, a build's button only chooses between builds
  const exposure = open
    ? exposureHtml(
        kept(of.items),
        board,
        v.exp,
        whole && kept(of.items).length === of.items.length ? of.build.marks : null,
        pickOf(ui),
        sidesOn(ui) ? beforePick : null,
        "built",
      )
    : ""; // no title of its own: the build's head already says which and when (tester's D26)
  const savedHere = (b, l) => isSaved(l, v.savedKeys[b.mode], v.personOf) || Boolean(ui.knownSaved?.has(l.uid)); // knownSaved: answered "already saved" while this page's list could not show the twin
  let room = v.cardCap ?? Infinity; // cards left to draw, the newest build's first
  const blocks = shown
    .map(({ build: b, items }) => {
      const cash = b.mode === "cash";
      const drawn = items.slice(0, room);
      room -= drawn.length;
      const cards = drawn
        .map((l) =>
          gone.has(l.uid)
            ? `<div class="sdl-gone" style="min-height:${gone.get(l.uid)}px">Discarded</div>`
            : withSameTag(
                withNoLine(
                  cardHtml(l, l.index, {
                    cash,
                    basis: b.basis,
                    objective: b.objective,
                    busy: v.busy,
                    saved: savedHere(b, l),
                    board,
                    confirm: v.confirm ?? null,
                  }),
                  b.no,
                ),
                sameTag(l),
              ),
        )
        .join("");
      const bends =
        items.length === b.lineups.length && b.lineups.length === b.made ? bendsLineHtml(b.bends, b.made) : "";
      return `<section class="sdl-build" data-build="${escapeHtml(b.id)}">${buildHeadHtml(b, ui, open && b.id === of.build.id, b.lineups.length - kept(b.lineups).length, kept(items).length, pickable, shown.length > 1)}${buildInfoHtml(b)}<div class="opt-cards sdl-cards">${cards}</div>${bends}${unmetLineHtml(b.notes)}</section>`;
    })
    .join("");
  const unsaved = shown.reduce((n, { build: b, items }) => n + kept(items).filter((l) => !savedHere(b, l)).length, 0);
  const stars = starStripOf(
    board,
    index,
    builds.filter((b) => modeMatches(b.mode, ui.mode)).flatMap((b) => kept(b.lineups).map((l) => l.slots)),
  ); // before the player box and the chosen men, as NBA's inMode
  const toast = gone.size
    ? `<div class="sdl-toast" role="status">${gone.size} discarded<button type="button" class="sdl-btn" data-sdl-undo>Undo</button></div>`
    : "";
  return `${saveAllHtml(unsaved, v.busy, kept(all).length, shown.length === 1)}${barOf(ui, all.length, beforePick)}${stars}<div class="sdl-grid${open ? "" : " sdl-exp-closed"}"><aside class="sdl-exposure">${exposure}</aside><div class="sdl-main">${blocks}${moreCardsHtml(all.length - Math.min(all.length, v.cardCap ?? Infinity), v.cardStep)}</div></div>${toast}`;
}

/** Save all unsaved (N, the shown cards not yet saved), moved into the bar once drawn (lineups-screen.js seatActions): each in its own build's mode (classic's Lineups button, Adam yes 6:30 PM 11-09), none when every shown card is saved; and Download, every shown lineup in one file Adam uploads (rules repo 3:12 AM 12-25). With several builds on show each build's header also has its own Download; with one (`single`) this is its only one and says how many lineups. */
function saveAllHtml(unsaved, busy, shownCount, single = false) {
  const label = single ? `Download ${shownCount} lineup${shownCount === 1 ? "" : "s"}` : `Download all (${shownCount})`;
  const save = unsaved
    ? `<button type="button" class="sdl-btn sdl-save-all" data-sdl-save-all title="Save every lineup shown here that is not saved yet; one already saved is skipped"${busy ? " disabled" : ""}>Save all unsaved (${unsaved})</button>`
    : "";
  return `<div class="sdl-actions">${save}<button type="button" class="sdl-btn" data-sdl-download-all title="Every lineup shown here in one DraftKings lineup file"${shownCount ? "" : " disabled"}>${label}</button></div>`;
}

/** The uids Save all acts on: every shown card (the Mode switch, the player box and the chosen men decide which), builds newest first; the save skips the ones already saved and says how many (Adam 6:30 PM 11-09). */
export function shownRecentUids(v) {
  return shownRecent(v.builds, v.ui).shown.flatMap(({ items }) =>
    items.map((l) => l.uid).filter((uid) => !v.gone?.has(uid)),
  );
}

/** Saved: `v` adds {saved: {loaded, error, lineups}, cardOf(lineup, numbers), dk: {selected, status}}. Most recently saved first; the saved cards draw the live board as they do everywhere. */
function savedBodyHtml(v) {
  const { board, ui, saved } = v;
  if (!saved.loaded) return `<div class="saved-lineups-loading">Loading…</div>`;
  if (saved.error) return `<div class="saved-lineups-empty saved-lineups-error">${escapeHtml(saved.error)}</div>`;
  if (!saved.lineups.length) return `<div class="saved-lineups-empty sdl-empty">${EMPTY_SAVED}</div>`;
  const index = boardIndex(board);
  const nameOf = (l) => savedView(l, index).slots.map((s) => s.name);
  const sp = v.spots ?? null,
    spTop = sp
      ? spotBarHtml(sp, ui.mode === "GPP" ? ["gpp"] : ui.mode === "Cash" ? ["cash"] : ["gpp", "cash"]) +
        spotBannersHtml(sp)
      : ""; // NBA parity batch 12: Spots on Saved
  const typed = spotPass(
    sp,
    recentFirst(saved.lineups).filter((l) => modeMatches(lineupModeOf(l), ui.mode) && matchesText(nameOf(l), ui.text)),
  );
  const picked = passOf(typed, ui, (l) => savedView(l, index));
  if (!picked.length)
    return `${spTop}${barOf(ui, 0, typed.length)}<div class="saved-lineups-empty sdl-empty">${(sp && !typed.length && spotEmptyText(sp)) || noneOf(ui)}</div>`;
  const shown = sortItems(picked, ui.sort, (l) => savedFigures(l, board));
  const numbers = numberLineups(saved.lineups);
  const sameOf = sameMatches(
    saved.lineups.map((l) => ({
      id: l.id,
      mode: lineupModeOf(l),
      key: sdSetKey(l.slots, index.personOf),
      label: `Cash ${savedLabel(l, numbers)}`,
    })),
  ); // NBA parity batch 8: a saved GPP lineup equal to a saved Cash one
  const cardOf = (l) =>
    withSameTag(
      v.cardOf(l, numbers, {
        spotHtml: sp ? spotChipHtml(sp, l) : "",
        entries: sp ? spotUi(sp).entries.status === "ok" : undefined,
      }),
      sameOf.has(l.id) ? sameTagHtml(sameOf.get(l.id).label) : "",
    );
  const stars = starStripOf(
    board,
    index,
    saved.lineups.filter((l) => modeMatches(lineupModeOf(l), ui.mode)).map((l) => l.slots),
  );
  const open = v.wide || ui.expOpen;
  const toggle = v.wide
    ? ""
    : `<button type="button" class="sdl-mini sdl-exp-btn${ui.expOpen ? " active" : ""}" data-sdl-exp-toggle aria-pressed="${Boolean(ui.expOpen)}">Exposure</button>`;
  const exposure = `${toggle}${
    open
      ? exposureHtml(
          shown.map((l) => savedView(l, index)),
          board,
          v.exp,
          null,
          pickOf(ui),
          sidesOn(ui) ? typed.length : null,
          "saved",
        )
      : ""
  }`;
  const dk = dkDownloadHtml({
    count: shown.filter((l) => v.dk.selected.has(l.id)).length,
    total: shown.length,
    status: v.dk.status,
  });
  return `${spTop}${dk}${barOf(ui, shown.length, typed.length)}${stars}<div class="sdl-grid${open ? "" : " sdl-exp-closed"}"><aside class="sdl-exposure">${exposure}</aside><div class="sdl-main" id="sd-saved-lineups"><div class="saved-lineups-list sdl-cards">${shown
    .slice(0, v.cardCap ?? Infinity)
    .map(cardOf)
    .join(
      "",
    )}</div>${moreCardsHtml(shown.length - Math.min(shown.length, v.cardCap ?? Infinity), v.cardStep)}</div></div>${sp ? spotFootHtml(sp) : ""}`;
}

/** NBA parity batch 12: the Spot filter over a list (every lineup with no spots adapter). */
const spotPass = (sp, list) => (sp ? spotFiltered(sp, list) : list);

/** The lineups the Saved view shows after the player box, Mode, the Spot filter (`spots`, NBA parity batch 12), the chosen men and the sort (what its Download DK CSV acts on). */
export function savedShown(saved, ui, board, spots = null) {
  const index = boardIndex(board);
  const typed = spotPass(
    spots,
    recentFirst(saved).filter(
      (l) =>
        modeMatches(lineupModeOf(l), ui.mode) &&
        matchesText(
          savedView(l, index).slots.map((s) => s.name),
          ui.text,
        ),
    ),
  );
  const picked = passOf(typed, ui, (l) => savedView(l, index));
  return sortItems(picked, ui.sort, (l) => savedFigures(l, board));
}

/** NBA parity batch 10: what the Compare screen is handed for the view on show: its lineups (`shown`, as the cards would show them), the filter bar with no gray-out
 *  toggle (NBA's: that greys cards) and the words for none; null when the view has nothing to compare, so its own sentence shows. */
function compareInput(v, view) {
  const bar = (shown, total) => filterBarHtml(chipsOf(v.ui), shown, total, null, withoutChipsOf(v.ui));
  if (view === "recent") {
    if (!v.builds.length) return null;
    const recent = shownRecent(v.builds, v.ui);
    const { beforePick } = recent;
    const shown = recent.shown.map((s) => ({ ...s, items: s.items.filter((l) => !v.gone?.has(l.uid)) }));
    return {
      shown,
      bar: bar(
        shown.reduce((t, s) => t + s.items.length, 0),
        beforePick,
      ),
      none: noneOf(v.ui),
    };
  }
  if (!v.saved.loaded || v.saved.error || !v.saved.lineups.length) return null;
  const index = boardIndex(v.board);
  const typed = v.saved.lineups.filter(
    (l) =>
      modeMatches(lineupModeOf(l), v.ui.mode) &&
      matchesText(
        savedView(l, index).slots.map((s) => s.name),
        v.ui.text,
      ),
  ).length;
  const shown = savedShown(v.saved.lineups, v.ui, v.board, v.spots ?? null); // NBA parity batch 12: the Spot filter narrows Compare too
  return { shown, bar: bar(shown.length, typed), none: noneOf(v.ui) };
}

// Every lineup drawn is laid out again on each redraw, so with 150 built a click took most of a second (12-27): a list draws `v.cardCap` cards and this button adds the next.
// The exposure table, Save all and every Download still take the whole list, as on the classic Lineups page (look-lineups.js CARD_PAGE).
const moreCardsHtml = (left, step) =>
  left > 0
    ? `<button type="button" class="sdl-btn sdl-more" data-sdl-more title="Every lineup already counts in the exposure, the saves and the downloads">Show ${Math.min(step, left)} more (${left} not drawn yet)</button>`
    : "";

/** The body under the bar: the sentences (a store note, a save's answer), the chosen men's chips, then the view; `v.compare(v, view, input)` draws the Compare screen instead while it is on (lineups-compare.js). */
export function bodyHtml(v) {
  const view = viewOf(v.ui, v.builds);
  const notes = [
    v.note ? statusLineHtml(v.note, "warn") : "",
    v.ui.msg ? statusLineHtml(v.ui.msg.text, v.ui.msg.tone ?? "warn") : "",
  ].join("");
  const cmp = v.compare ? compareInput(v, view) : null;
  const sp = cmp && view === "saved" ? (v.spots ?? null) : null; // NBA parity batch 12: in Compare the Spot filter stays (no assign controls: there are no cards to order) with the banners and the foot line
  const spTop = sp
    ? spotBarHtml(sp, v.ui.mode === "GPP" ? ["gpp"] : v.ui.mode === "Cash" ? ["cash"] : ["gpp", "cash"], {
        order: false,
      }) + spotBannersHtml(sp)
    : "";
  return `${notes}${cmp ? spTop + v.compare(v, view, cmp) + (sp ? spotFootHtml(sp) : "") : view === "recent" ? recentBodyHtml(v) : savedBodyHtml(v)}`;
}
