// The classic Lineups tab in the approved look (PROJECT.md Part 4 item 5): a summary strip, the Recently generated | Saved switch with the player filter, sort and mode buttons, the exposure panel on the left and the lineup cards on the right. The drawing follows NBA's
// lineups-tab.js and lineups-list.js (NBA commit a39b37e); every figure is NFL's own (look-adapter.js), nothing computed crosses. The state of the screen (which of the two lists, the mode filter, the typed filter) is `ltState`, page-only; `opt` and `state` (lineup.js) own the batches and the saved list.
import { escapeHtml, money, dec1, pct1 } from "./format.js?v=cb78bbb7fa";
import { markSeen } from "./new-lineups.js?v=cb78bbb7fa";
import { store } from "./state.js?v=cb78bbb7fa";
import { matchupText } from "./table.js?v=cb78bbb7fa"; // D43: the one copy of "vs DAL" / "@ DET"
import { reseatClassic, kickoffLookup } from "./classic-seat.js?v=cb78bbb7fa";
import { shownTotal } from "./totals.js?v=cb78bbb7fa";
import { buildTypeText } from "./lineup-builds.js?v=cb78bbb7fa";
import { noLineHtml } from "./no-picks.js?v=cb78bbb7fa"; // NBA parity batch 3 (Adam 4:50 PM 11-19 on NBA; rules repo 11-29): the NO line under a card's heading
import {
  lineupFigures,
  medianText,
  sortLineups,
  effectiveSort,
  nextSort,
  LOOK_SORT_KEYS,
  lookSortKeysFor,
  SORT_FOLD_KEY,
  sortFoldHtml,
  wireSortFold,
} from "./lineup-sort.js?v=cb78bbb7fa";
import { contrarianRead, contrarianHtml, contrarianMan, readBasisFor, ownFor } from "./lineup-contrarian.js?v=cb78bbb7fa"; // Adam 2026-11-04: the GPP popularity read on a card
import {
  filterLineups,
  filterBarHtml,
  seatChips,
  pickButtonHtml,
  withoutButtonHtml,
  noLineupHtml,
  countedText,
  applyCompare,
  compareState,
} from "./lineup-filter.js?v=cb78bbb7fa";
import {
  classicEntries,
  shownExposureEntries,
  withWithoutMen,
  cleanExpState,
  expColumns,
  exposureMark,
  zeroMinRows,
  OPT_POSITIONS,
  tabletHalves,
  screenIs,
  onPhoneOrTablet,
  onScreenChange,
  TABLET_SIDEWAYS,
  TABLET_UPRIGHT,
} from "./lineup-exposure.js?v=cb78bbb7fa";
import { PHONE_QUERY } from "./phone-bar-core.js?v=cb78bbb7fa";
import { fullLineupText } from "./lineup-settings.js?v=cb78bbb7fa";
import { statusLineHtml, rowMessageHtml, TONE_WARN } from "./row-message.js?v=cb78bbb7fa";
import { requestTab } from "./lineup-tabs.js?v=cb78bbb7fa";
import { onSitePage } from "./tabs.js?v=cb78bbb7fa";
import { canDeleteSaved } from "./delete-words.js?v=cb78bbb7fa";
import { paletteForRows } from "./team-palette.js?v=cb78bbb7fa";
import {
  numberLineups,
  lineupPrefix,
  byAge,
  labelOf,
  labelsIn,
  filterByLabel,
  sortByLabel,
  movedToTopFirst,
  NO_LABEL,
} from "./lineup-tags.js?v=cb78bbb7fa";
import { swapButtonHtml, swapListHtml, wireSwaps } from "./lineup-swap.js?v=cb78bbb7fa"; // upgrade C item L1: a card's swap list
import { doLineupPut } from "./lineup-saved.js?v=cb78bbb7fa"; // a saved card's swap and label save through the card's one guarded PUT
import { slateLineups } from "./entries.js?v=cb78bbb7fa";
import { cashMedianText, unusedCapText, scoreOfRow, builtInTextCash, lineupModeOf } from "./lineup-cash.js?v=cb78bbb7fa";
import { confirmHtml, anchorHtml, DELETE_QUESTION, REPLACE_QUESTION } from "./confirm-inline.js?v=cb78bbb7fa";
import { dkSelectHtml, dkStatusLinesHtml } from "./dk-lineup-ui.js?v=cb78bbb7fa";
import { dkLineupCsv, dkCsvFileName, dkCsvStatus, downloadText } from "./dk-lineup-csv.js?v=cb78bbb7fa";
import {
  lookMan,
  lookTotals,
  ownText,
  moneyText,
  projText,
  valueText,
  MISSING_WHY,
  NO_FIGURE,
  missingText,
} from "./look-adapter.js?v=cb78bbb7fa";
import { lookRowHtml, lookEmptyRowHtml, lookHeadRowHtml, logo, teamVars } from "./look-row.js?v=cb78bbb7fa";
import { cardExtras, goneTag, bannerHtml } from "./card-gone.js?v=cb78bbb7fa"; // NBA parity batch 7: the game stamp, the "now Out" tag and the red banner
import {
  builtSameMap,
  savedSameMap,
  sameTagHtml,
  starredOf,
  starCounts,
  starStripHtml,
  staleNoteHtml,
} from "./lineup-card-marks.js?v=cb78bbb7fa"; // NBA parity batch 8: "same as Cash N", the star strip, the stale-pull note
import { pullFacts, onPullFacts } from "./pull-known.js?v=cb78bbb7fa";
import {
  state,
  opt,
  LINEUP_SLOTS,
  SALARY_CAP,
  dkIdentity,
  lineupBusy,
  placeBySlotName,
  commit,
  setMode,
} from "./lineup.js?v=cb78bbb7fa";
import {
  identityOf,
  slateKeyOf,
  savedSetKeys,
  lineupSetKey,
  exposureOfLineups,
  slotsForSave,
  saveGeneratedUids,
  tabOfUid,
  removeBuild,
  currentRowById,
} from "./lineup-optimizer.js?v=cb78bbb7fa";
import { savedOfActiveSlate, boardMediansForSort, openSetops } from "./lineup-view.js?v=cb78bbb7fa";
import { keptBuildsWords, earlierBoardText } from "./classic-kept-builds.js?v=cb78bbb7fa"; // NBA parity batch 11
import {
  spotChipHtml,
  spotBarHtml,
  spotBannersHtml,
  spotFootHtml,
  spotFiltered,
  spotEmptyText,
  wireSpots,
  DESKTOP_SAVED_QUERY,
} from "./saved-spots.js?v=cb78bbb7fa";
import { classicSpots } from "./classic-spots.js?v=cb78bbb7fa"; // NBA parity batch 12: Spots on Saved
import {
  compareOn,
  syncClassicCompare,
  classicCompareSwitchHtml,
  classicCompareHtml,
  wireClassicCompare,
} from "./lineup-compare-classic.js?v=cb78bbb7fa"; // NBA parity batch 10 (rules repo 1:17 PM 11-29): the Compare screen

/** The screen's page state: the text typed in the player filter and, on a phone, whether the exposure table is open. The mode shown is the tab's own (`opt.mode`, D74: the board, the exposure and every download belong to one mode); which list shows is `opt.resultsTab`. */
// The exposure fold stays as he left it (rules repo 4:56 AM 12-25): kept in this browser.
const EXPOSURE_OPEN_KEY = "nfl-lineups-exposure-open";
/** Each Sort key's spacer width class (look.css gives the button and the spacer one width), named by width so no key's word is in the page. */
const SORT_ROOM = { proj: "w1", geo: "w1", salary: "w2", median: "w2", own: "w3", built: "w4", label: "w5" };
const readExposureOpen = () => {
  try {
    return globalThis.localStorage?.getItem(EXPOSURE_OPEN_KEY) === "1";
  } catch {
    return false; // storage blocked (private mode): the fold starts closed
  }
};
export const ltState = { q: "", sumOpen: false, exposureOpen: readExposureOpen(), drawn: { key: null, n: 0 } };

// The only build notes drawn over the cards (Adam 2:08 AM 12-25): a rule switched off for the build (the engine's sentence is "is off for this build"), or a man left out of a rule that
// stays on, because each changed what was built.
const RULE_CHANGED_NOTE = /is off for (this build|these lineups)| left out of "/;

// Upgrade C item O5 (Adam 2:48 PM 12-24: up to 500 lineups a build, 1,000 saved): the panel is drawn again on every click; on the throwaway copy at 1920 (12-24) a
// click took 1.1 to 1.3 s with no build, the same with 100 or 150 cards drawn, and 2.3 s with 500, so a list draws its first CARD_PAGE cards (the old build limit,
// so a build of 150 or fewer draws as before) and a Show more button adds the next. The summary, the exposure table, the ticks' Select all, Save all and every
// Download still take the whole list; only the drawing waits.
export const CARD_PAGE = 40;
/** How many cards list `key` (the view, the mode and the build or saved list it shows) draws now: CARD_PAGE for a list not drawn before. */
function drawnCount(key) {
  if (ltState.drawn.key !== key) ltState.drawn = { key, n: CARD_PAGE };
  return ltState.drawn.n;
}
/** The Show more button under a list with `left` cards not drawn ("" when none). */
const moreHtml = (left) =>
  left > 0
    ? `<button type="button" class="ol lt-dl lt-more" data-action="lt-more" title="Draw the next ${Math.min(CARD_PAGE, left)} cards; every lineup already counts in the totals, the exposure and the downloads">Show ${Math.min(CARD_PAGE, left)} more (${left} not drawn yet)</button>`
    : "";

// NBA parity batch 8: the build headers' stale-pull note reads the last pull status the header's Pull now recorded; a change in it redraws the Lineups tab when it is on screen (never on every poll).
onPullFacts((kind) => {
  if (kind === "classic" && typeof document !== "undefined" && document.querySelector?.("#lineups")) commit();
});

const PICK = (rowById) => ({
  isChosen: (id) => opt.mustHave.includes(identityOf(id, rowById)),
  isWithout: (id) => opt.without.includes(identityOf(id, rowById)),
}); // NBA parity batch 1 (rules repo 1:17 PM 11-29): the Without side beside Filter
export const pickOptions = PICK;

// ---- the numbers on a card ----

/** A saved lineup's nine seats and live totals against the current board (a card's salary, proj and own move after a Refresh, not frozen at save time). A saved man no longer on the slate is `row: null`, `snap` his saved fields; he counts toward the salary only (🔵 finding: a $50,000 lineup never shows under cap because a man rolled off). */
function savedSeats(lineup, rowById) {
  const board = store.get().board;
  const seated = reseatClassic(lineup.slots ?? [], rowById, kickoffLookup(board), slateKeyOf(board), board?.slates); // drawn in the DraftKings seating, the latest kickoff in FLEX (D56, classic-seat.js)
  return placeBySlotName(seated.map((s) => ({ slot: s.slot, id: s.playerId }))).map((entry) =>
    entry
      ? {
          row: rowById.get(entry.id) ?? null,
          snap: (lineup.slots ?? []).find((s) => String(s.playerId) === entry.id) ?? null,
        }
      : null,
  );
}

const savedMen = (seats) =>
  seats
    .filter(Boolean)
    .map((e) => (e.row ? { salary: e.row.salary, proj: e.row.proj, own: e.row.own } : { salary: e.snap?.salary }));

/** Salary, projection and ownership totals of a generated lineup (the sum of the rows as shown); ownership is null unless every man has a number. */
export function lineupTotalsOf(lineup) {
  const players = lineup?.players ?? [];
  const salary =
    lineup?.salary ??
    (players.length && players.every((p) => p.salary != null) ? players.reduce((s, p) => s + p.salary, 0) : null); // a man with no salary leaves it unknown, never counted as 0
  // ChatGPT wish d, Adam 2026-10-17: the projection total is the sum of the rows as shown (totals.js), not the engine's raw sum.
  const proj = shownTotal(players.map((p) => p.proj)) ?? lineup?.proj ?? null;
  const allOwn = players.length > 0 && players.every((p) => p.own != null);
  return { salary, proj, own: allOwn ? players.reduce((s, p) => s + p.own, 0) : null };
}

/** Brings the panel's built lineups up after a Build when they start below the screen. False where they are not on show (a phone-width screen, a panel put away). */
export function revealBuilt(container) {
  const wide = typeof matchMedia === "function" && matchMedia("(min-width: 901px)").matches;
  const built = wide ? container?.querySelector?.(".built") : null;
  if (!built?.offsetParent) return false;
  if (built.getBoundingClientRect().top > innerHeight - 80) built.scrollIntoView({ block: "start" });
  return true;
}

/**
 * The built lineups under the Optimizer, where Build was pressed (Adam 12-25): a card each, one man to a row, a name wrapping and never cut.
 * `cards`: [{title, totals: {salary, proj, own}, men: [{slot, team, name, salary, proj, own}]}]; "" with none. Markup only, both screens.
 */
export function builtHereHtml(cards, palette = null) {
  if (!cards?.length) return "";
  const figs = (f) =>
    `<span>${escapeHtml(moneyText(f.salary))}</span><span class="bp">${escapeHtml(projText(f.proj))}</span><span class="bo">${escapeHtml(ownText(f.own))}</span>`;
  const man = (m) =>
    `<div class="bl-r" style="${teamVars(m.team, palette)}"><i>${escapeHtml(m.slot ?? "")}</i>${logo(m.team)}<b>${escapeHtml(m.name ?? "")}</b>${figs(m)}</div>`;
  return `<section class="built" aria-label="Built lineups">${cards
    .map(
      (c) =>
        `<div class="bl-card"><div class="bl-h"><b>${escapeHtml(c.title)}</b>${figs(c.totals)}</div>${c.men.map(man).join("")}</div>`,
    )
    .join("")}</section>`;
}

const newRead = (lineup, rowById, basis = readBasisFor(store.get().board)) =>
  contrarianRead(
    (lineup.players ?? []).map((p) => {
      const row = rowById?.get(String(p.id));
      return contrarianMan(
        row ? { name: p.name, pos: p.pos, team: p.team, opp: row.opp } : null,
        p.name,
        basis.kind === "actual" ? ownFor(row, basis) : p.own,
      );
    }),
    basis,
  );

const newPlayerMedian = (p, rowById) => ("median" in p ? p.median : scoreOfRow(rowById?.get(String(p.id)), "median"));

/** A new lineup's sort figures: a player's own `median` when the batch carries one (a cash median build), else the board row's; `salary` for the Salary sort. */
function newFigures(lineup, rowById) {
  const f = lineupFigures(
    (lineup.players ?? []).map((p) => ({ proj: p.proj, own: p.own, median: newPlayerMedian(p, rowById) })),
    newRead(lineup, rowById),
  );
  return { ...f, salary: lineupTotalsOf(lineup).salary };
}

function savedRead(lineup, rowById, basis = readBasisFor(store.get().board)) {
  return contrarianRead(
    (lineup.slots ?? []).map((s) => {
      const r = rowById.get(String(s.playerId));
      return contrarianMan(r, s.name ?? "a man", ownFor(r, basis));
    }),
    basis,
  );
}

/** A saved lineup's sort figures, off the live board rows (Adam 2026-10-17): all null when it is not nine players or a player is no longer on the board, so it sorts last and shows a dash rather than a figure from the players that remain. */
export function savedLineupFigures(lineup, rowById) {
  const rows = (lineup.slots ?? []).map((s) => rowById.get(String(s.playerId)));
  if (rows.length !== LINEUP_SLOTS.length || rows.some((r) => !r))
    return { ...lineupFigures([]), salary: lookTotals(savedMen(savedSeats(lineup, rowById))).used };
  return {
    ...lineupFigures(
      rows.map((r) => ({ proj: r.proj, own: r.own, median: scoreOfRow(r, "median") })),
      savedRead(lineup, rowById),
    ),
    salary: rows.every((r) => r.salary != null) ? rows.reduce((t, r) => t + r.salary, 0) : null,
  };
}

const dashSpan = (why) => `<span class="miss" title="${escapeHtml(why)}">${NO_FIGURE}</span>`;

/** A median a man lacks is said in words on every card, never as a dash (R118). */
const MEDIAN_NOT_KNOWN = "Median not known";
const medianWords = (html) => html.replaceAll("Median —", MEDIAN_NOT_KNOWN);

/** The card's one totals line (the approved look; no salary used, Adam 12-29): Left, Proj, the median words when there are any (`extra`), Own; a figure a man lacks reads under its label as the count of men who lack it (A11, R118). */
export function capShortHtml(t, extra = "", why = "a man in this lineup has no figure or is no longer on this slate") {
  const over = t.left !== null && t.left < 0;
  const total = (label, key, value, text, attrs = "") => {
    if (value !== null) return `<span${attrs}>${label} <b>${text(value)}</b></span>`;
    const said = missingText(t.missing, key);
    return said
      ? `<span>${label} <b><span class="miss" title="${escapeHtml(why)}">${said}</span></b></span>`
      : `<span>${label} <b>${dashSpan(why)}</b></span>`; // a card with no man at all: nothing to count
  };
  const left = total(
    "Left",
    "salary",
    t.left,
    (v) => (over ? `−${money(-v)}` : money(v)),
    over ? ` class="overcap"` : "",
  );
  return `<div class="cap"><div class="capbar${over ? " over" : ""}"><i style="width:${t.fillPct}%"></i></div><div class="capt">${left}${total("Proj", "proj", t.proj, dec1)}${extra ? `<span class="lt-med">${extra}</span>` : ""}${total("Own", "own", t.own, pct1)}</div></div>`;
}

const AUTO_NAME = /^(lineup|cash)\s*\d+$/i;

/** One clear name on a Saved card: "Lineup 3 · B" for the name the app gave it (its number is the Entries number), else his own name after the number and letter. */
export function cardTitleParts(lineup, numbers) {
  // exported for the Compare screen's names (NBA parity batch 10) and the spot menu's (classic-spots.js, batch 12)
  const prefix = lineupPrefix(lineup, numbers);
  if (AUTO_NAME.test(String(lineup.name ?? "").trim()) && numbers?.get?.(lineup.id) != null)
    return { prefix: "", name: `Lineup ${prefix}` };
  return { prefix, name: lineup.name };
}

// ---- the cards ----

/** A saved card's seat row (Adam's slot-first row): live figures when he is on the board, his saved figures and a note when he is not. `extra`: {swap}, the seat's swap button (upgrade C item L1). */
export function savedLineupSlotHtml(slotName, entry, palette = null, gone = null, extra = {}) {
  // gone: card-gone.js's context (NBA parity batch 7): the game stamp and the "now Out" / "off the slate" tag; none draws the row as it was
  if (!entry) return lookEmptyRowHtml(slotName, "Empty", { kind: "card" });
  const src = entry.row ?? entry.snap;
  if (!src) return "";
  const man = {
    ...lookMan(
      {
        id: entry.row?.id ?? entry.snap?.playerId,
        name: src.name ?? "",
        pos: src.pos,
        team: src.team,
        salary: src.salary,
        proj: src.proj ?? null,
        own: src.own ?? null,
      },
      entry.row,
    ),
    ...(gone ? cardExtras(entry.row, gone) : {}),
  };
  return lookRowHtml(man, {
    slot: slotName,
    kind: "card",
    palette,
    note: "", // a man missing from the board is kept as saved with no note (Adam 3:07 PM 12-24: nobody leaves a slate; it is our fault, logged in card-gone.js)
    cls: entry.row ? (entry.row.starred === true ? "starred" : "") : "stale",
    swap: extra.swap ?? "",
  }); // the "off the slate" tag says what the note did; NBA parity batch 8: a starred man's row is lit gold (the board's star now)
}

/** NBA parity batch 7: card-gone.js's context for the cards drawn from `rowById` (the board's rows by id; none, or an empty board, says nothing about a man) at this moment. */
const goneContext = (rowById) => ({
  boardKnown: rowById instanceof Map && rowById.size > 0,
  kickoffOf: kickoffLookup(store.get().board),
  nowMs: Date.now(),
});

const ltBtn = (cls, inner, attrs = "") =>
  `<button type="button" class="sm${cls ? ` ${cls}` : ""}"${attrs ? ` ${attrs}` : ""}>${inner}</button>`;

/** One Saved card: the name and its rename pencil, Load, Download and Delete, the mode tag, the letter and when it was saved, then the nine rows and the totals line. */
export function savedLineupCardHtml(lineup, rowById, numbers = null, same = null) {
  // same: "Cash 2", the saved Cash lineup this GPP one equals (NBA parity batch 8)
  const seats = savedSeats(lineup, rowById);
  const id = escapeHtml(lineup.id);
  const busy = lineupBusy.has(lineup.id) ? " disabled" : ""; // a card PUT is in flight (lineup.js putLineupGuarded)
  const isRenaming = state.renamingId === lineup.id;
  const t = lookTotals(savedMen(seats), { cap: SALARY_CAP });
  const incomplete = seats.filter(Boolean).length < LINEUP_SLOTS.length;
  const title = cardTitleParts({ ...lineup, label: undefined, tag: undefined }, numbers); // the label has its own box on the card (upgrade C item L3), so the head keeps to the number and name
  const name = isRenaming
    ? `<input type="text" class="lt-name saved-lineup-rename-input" data-rename-input value="${escapeHtml(lineup.name)}" />${ltBtn("", "Save", `data-action="lineup-rename-save" data-id="${id}"${busy}`)}${ltBtn("", "Cancel", `data-action="lineup-rename-cancel"`)}`
    : `<span${title.name !== lineup.name ? ` title="${escapeHtml(lineup.name)}"` : ""}>${escapeHtml(title.name)}</span><button type="button" class="rn" data-action="lineup-rename-start" data-id="${id}" title="Rename this lineup" aria-label="Rename this lineup">✎</button>`;
  const loadConfirm =
    state.confirm === `load:${lineup.id}`
      ? confirmHtml(REPLACE_QUESTION, { data: `load:${lineup.id}`, noFirst: true })
      : "";
  const deleting = !canDeleteSaved(lineup.id, onSitePage())
    ? "" // the site's read-only app lineups have no Delete
    : state.deleteConfirmId === lineup.id
      ? `<span class="lt-confirm">${DELETE_QUESTION} ${ltBtn("", "No", `data-action="lineup-delete-no"`)}${ltBtn("x", "Yes", `data-action="lineup-delete-yes" data-id="${id}"`)}</span>`
      : ltBtn("x", "Delete", `data-action="lineup-delete-start" data-id="${id}"`);
  const prefix = title.prefix;
  const median = boardMediansForSort()
    ? medianText(
        savedLineupFigures(lineup, rowById).median,
        (lineup.slots ?? []).some((s) => scoreOfRow(rowById.get(String(s.playerId)), "median") != null),
        "a player has no TwoGun median or is no longer on the slate",
      )
    : "";
  const readLine = lineup.mode === "cash" ? "" : contrarianHtml(savedRead(lineup, rowById)); // GPP only (demo 2026-11-04)
  const palette = paletteForRows(rowById);
  const gone = goneContext(rowById);
  const banner = bannerHtml(
    seats
      .filter(Boolean)
      .map((e) => ({ name: (e.row ?? e.snap)?.name, tag: goneTag({ boardKnown: gone.boardKnown, live: e.row }) })),
  ); // a saved man Out on the board now, or off it (NBA badTag)
  const badges = [
    state.justSaved?.has(lineup.id)
      ? `<span class="lt-badge new" title="Saved by your last Save or Save all">Just saved</span>`
      : "",
    state.loadedId === lineup.id ? `<span class="lt-badge">Loaded</span>` : "",
    state.lineupErrors[lineup.id]
      ? `<span class="lt-badge bad">${escapeHtml(state.lineupErrors[lineup.id])}</span>`
      : "",
    incomplete ? `<span class="lt-badge warn">Incomplete</span>` : "",
    t.left !== null && t.left < 0 ? `<span class="lt-badge bad">Over cap</span>` : "",
  ].join("");
  const buildText = buildTypeText(lineup.build);
  // Upgrade C item L3: the typed label (an old letter reads as one) changes on a lineup the visitor may edit: every card in the app, only this device's on the site (an app
  // lineup's label is changed in the app; the site would refuse it as read-only), where it shows as plain text. Saved when the box is left or Enter is pressed.
  const editable = canDeleteSaved(lineup.id, onSitePage());
  const label = labelOf(lineup);
  const letterHtml = editable
    ? `<input type="text" class="saved-lineup-label lt-label" data-action="lineup-label" data-id="${id}" maxlength="40" value="${escapeHtml(label ?? "")}" placeholder="Label" title="A label of your own; it follows this lineup onto the Entries tab" aria-label="Label for ${escapeHtml(lineup.name)}"${busy} />${ltBtn("lt-top", "↑ Top", `data-action="lineup-top" data-id="${id}" title="Move this lineup to the top of the Saved list"${busy}`)}`
    : label
      ? `<span class="lt-badge" title="This lineup's label">${escapeHtml(label)}</span>`
      : "";
  // Upgrade C item L1: a swap button on every seat of a whole editable lineup (a locked man's seat is not swapped).
  const key = `s:${lineup.id}`;
  const whole = seats.every(Boolean);
  const extraOf = (entry, i) => {
    const manId = String(entry?.row?.id ?? entry?.snap?.playerId ?? "");
    return {
      swap:
        editable && whole && entry
          ? swapButtonHtml(key, i, {
              locked: state.locks.has(manId),
              busy: Boolean(busy),
              name: (entry.row ?? entry.snap)?.name ?? "",
            })
          : "",
    };
  };
  return `<div class="lc svc${state.justSaved?.has(lineup.id) ? " just" : ""}" data-lineup-id="${id}">
    <div class="lch"><span class="lt-title">${dkSelectHtml(lineup.id, state.dkSelected.has(lineup.id))}${prefix ? `<span class="lt-pre">${escapeHtml(prefix)}</span>` : ""}${name}</span>
      <span class="lcb">${spotChipHtml(classicSpots(), lineup)}${anchorHtml(ltBtn("", "Load", `data-action="lineup-load" data-id="${id}" title="Make it the working lineup"`), loadConfirm, { align: "left" })}${ltBtn("", "Download", `data-lt-dl-card="${id}" title="Download this lineup for DraftKings"`)}${deleting}</span></div>${noLineHtml(lineup.build?.no)}
    <div class="lt-at"><span class="md${lineupModeOf(lineup) === "cash" ? " cash" : ""}">${lineupModeOf(lineup) === "cash" ? "Cash" : "GPP"}</span>${letterHtml}<span class="lt-time" title="Saved ${escapeHtml(formatSavedAt(lineup.savedAt, true))}">${escapeHtml(formatSavedAt(lineup.savedAt))}</span>${buildText ? `<span class="lt-badge" title="How this lineup was made">${escapeHtml(buildText)}</span>` : ""}${badges}</div>${banner}
    ${lookHeadRowHtml({ swap: editable && whole })}${seats.map((entry, i) => savedLineupSlotHtml(LINEUP_SLOTS[i], entry, palette, gone, extraOf(entry, i)) + swapListHtml(key, i)).join("")}
    ${capShortHtml(t, `${medianWords(median)}${lineupModeOf(lineup) === "cash" ? "" : sameTagHtml(same)}`)}
    ${readLine ? `<div class="lt-read">${readLine}</div>` : ""}
    ${state.deleteErrors[lineup.id] ? rowMessageHtml(state.deleteErrors[lineup.id], "error") : ""}
  </div>`;
}

/** The saved time in Eastern time: the clock alone on the card ("8:25 PM", tester's D27), the date and " ET" too with `full` (the hover). */
function formatSavedAt(iso, full = false) {
  const d = new Date(iso);
  if (!iso || Number.isNaN(d.getTime())) return "";
  const date = full ? { month: "short", day: "numeric" } : {};
  return `${d.toLocaleString("en-US", { timeZone: "America/New_York", ...date, hour: "numeric", minute: "2-digit" })}${full ? " ET" : ""}`;
}

/** One Recently generated card: the nine rows (batch figures for Proj, Own and Salary, the board's matchup), the totals line, Load, Save and Discard. `saved`: the card is saved, or its men equal a saved lineup's, so Save shows `Saved ✓`. `cash` = {basis} on a card built in cash. `tab`: the tab (gpp, cash) the card's batch belongs to. `locked`: ids of the men the batch padlocked (C6: a man only clicked into the lineup is not locked). */
export function optLineupCardHtml(
  lineup,
  index,
  busy,
  { saved = false, rowById = null, cash = null, tab = "gpp", locked = new Set(), no = null, same = null } = {},
) {
  // no: the batch's NO names (NBA parity batch 3); same: "Cash 2", the Cash lineup this GPP one equals (batch 8)
  const palette = paletteForRows(rowById);
  const gone = goneContext(rowById);
  // NBA parity batch 7: a built card holds its men as built; the board now says who has since gone Out or left (the card's figures stay as built).
  const banner = bannerHtml(
    (lineup.players ?? []).map((p) => ({
      name: p.name,
      tag: goneTag({ boardKnown: gone.boardKnown, live: rowById?.get(String(p.id)) ?? null }),
    })),
  );
  // Upgrade C item L1: a swap button on every seat of a whole lineup (a padlocked or locked man's seat is not swapped).
  const key = `n:${lineup.uid ?? ""}`;
  const players = lineup.players ?? [];
  const canSwap = Boolean(lineup.uid) && players.length === LINEUP_SLOTS.length;
  const rows = players
    .map((p, i) => {
      const live = rowById?.get(String(p.id)) ?? null;
      const man = { ...lookMan(live ? { ...p, id: p.id } : p, live), ...cardExtras(live, gone) };
      const isLocked = locked.has(String(p.id));
      return (
        lookRowHtml(man, {
          slot: LINEUP_SLOTS[i] ?? p.pos ?? "",
          kind: "card",
          locked: isLocked,
          palette,
          cls: live?.starred === true ? "starred" : "",
          swap: canSwap
            ? swapButtonHtml(key, i, { locked: isLocked || state.locks.has(String(p.id)), busy, name: p.name ?? "" })
            : "",
        }) + (canSwap ? swapListHtml(key, i) : "")
      ); // batch 8: the board's star now lights his row
    })
    .join("");
  const t = lookTotals(
    (lineup.players ?? []).map((p) => ({ salary: p.salary, proj: p.proj, own: p.own })),
    { cap: SALARY_CAP },
  );
  const unused = cash ? unusedCapText(t.used) : "";
  const medianPart =
    !cash && (boardMediansForSort() || (lineup.players ?? []).some((p) => "median" in p))
      ? medianText(
          newFigures(lineup, rowById).median,
          (lineup.players ?? []).some((p) => newPlayerMedian(p, rowById) != null),
        )
      : "";
  const boost = cash ? null : boostParts(lineup);
  const extra = [
    boost?.total ?? "",
    cash ? cashMedianText(lineup, cash.basis) : medianPart,
    unused ? `<span class="lt-badge">${escapeHtml(unused)}</span>` : "",
  ]
    .filter(Boolean)
    .join(" · ");
  const readLine = cash
    ? ""
    : contrarianHtml(newRead(lineup, rowById)).replace("Own vs field —", "Own vs field not known");
  const uid = escapeHtml(lineup.uid ?? "");
  const loadBtn = lineup.uid
    ? ltBtn("", "Load", `data-action="lineup-load" data-id="new:${uid}" title="Make it the working lineup"`)
    : "";
  // The Replace question takes the button row's own place, so it covers no heading and no button sits where Load was.
  const asking = Boolean(lineup.uid) && state.confirm === `load:new:${lineup.uid}`;
  const saveBtn = saved
    ? `<button type="button" class="sm on" disabled>Saved ✓</button>`
    : ltBtn("", "Save", `data-action="opt-save" data-uid="${uid}"${busy ? " disabled" : ""}`);
  // Upgrade C item L2: the tick for Save, Download or Discard of the ticked cards only; a card changed by a swap says so until it is saved (the kept build is as built).
  const tick = lineup.uid
    ? `<label class="dk-pick" title="Tick to Save, Download or Discard this lineup with the other ticked ones"><input type="checkbox" data-lt-tick="${uid}"${state.newTicked.has(lineup.uid) ? " checked" : ""} aria-label="Tick Lineup ${index + 1}" /></label>`
    : "";
  const swapped =
    lineup.swapped && !saved
      ? `<span class="lt-badge warn" title="A man was swapped on this page; Save it to keep the change (after a reload the card shows the lineup as built)">Swapped</span>`
      : "";
  return `<div class="lc${saved ? " savedc" : ""}" data-uid="${uid}" data-tab="${tab}">
    <div class="lch"><span>Lineup ${index + 1}</span>${tick}${swapped}<span class="lcb${asking ? " lcb-ask" : ""}">${asking ? confirmHtml(REPLACE_QUESTION, { data: `load:new:${lineup.uid}`, noFirst: true }) : `${loadBtn}${saveBtn}${ltBtn("x", "Discard", `data-action="opt-discard" data-uid="${uid}" title="Take this lineup off the list"${busy ? " disabled" : ""}`)}`}</span></div>${noLineHtml(no)}${banner}
    ${lookHeadRowHtml({ swap: canSwap })}${rows}
    ${capShortHtml(t, `${medianWords(extra)}${cash ? "" : sameTagHtml(same)}`)}
    ${readLine ? `<div class="lt-read">${readLine}</div>` : ""}
  </div>`;
}

/**
 * A GPP card's raises and cuts (if-rules.js, stage two): `total` the adjusted projection total shown beside the plain Proj, its hover naming the rules that fired; null when
 * the build sent none for this lineup. The plain Proj stays the sum of the rows. No grey line under the card for the rules (Adam 2:08 AM 12-25: "I'll never read it").
 */
export function boostParts(lineup) {
  const b = lineup?.boost;
  if (!b || typeof b.proj !== "number" || !Number.isFinite(b.proj) || !Array.isArray(b.rules) || !b.rules.length)
    return null;
  const names = b.rules.map((n) => `"${String(n)}"`).join(", ");
  return {
    total: `<span class="lt-adj" title="${escapeHtml(`Raised or cut by ${names}: the projection total with their raises and cuts; the plain Proj beside it is unchanged`)}">Adj <b>${dec1(b.proj)}</b></span>`,
  };
}

/** The server's kept-out line ("163 players kept out: 92 no projection, 71 listed out.") reads as "163 excluded: 92 no projection, 71 listed out" (excluded, Adam's word for men kept in the pool at no projection); the count is never dropped. */
const KEPT_OUT_NOTE = /^(\d+) players? kept out: (.+?)\.?$/;

function noteHtml(n) {
  const m = KEPT_OUT_NOTE.exec(String(n ?? ""));
  if (!m) return `<div class="opt-note">${escapeHtml(n)}</div>`;
  return `<div class="opt-note" title="${escapeHtml(`Excluded: ${m[2]}`)}"><b>${escapeHtml(m[1])}</b> excluded: ${escapeHtml(m[2])}</div>`;
}

export function optNotesHtml(notes) {
  return (notes ?? []).map(noteHtml).join(""); // the Showdown Optimizer draws them too
}

const UNMET_NOTE = /'s Min %( of [\d.]+)? was not met: /;

/** The server's sentence for each Min % a build could not meet (soft.js), drawn under its cards beside the bends line; "" when there is none. */
export function unmetLineHtml(notes) {
  return (notes ?? [])
    .map(String)
    .filter((n) => UNMET_NOTE.test(n))
    .map((n) => `<div class="opt-bends">${escapeHtml(n)}</div>`)
    .join("");
}

/** The quiet line under a batch for the response's `bends` ([{lineup (1-based), label}]), lineups sharing a label grouped ("lineups 2, 3 and 7–9: <label>"); "" when none or missing. */
export function bendsLineHtml(bends, made) {
  const list = (Array.isArray(bends) ? bends : []).filter((b) => b && Number.isFinite(b.lineup) && b.label);
  if (!list.length) return "";
  const n = new Set(list.map((b) => b.lineup)).size;
  const groups = new Map();
  for (const b of list) groups.set(b.label, [...(groups.get(b.label) ?? []), b.lineup]);
  const body = [...groups]
    .map(([label, nums]) => {
      const sorted = [...new Set(nums)].sort((a, b) => a - b);
      const parts = [];
      for (let i = 0; i < sorted.length;) {
        let j = i;
        while (j + 1 < sorted.length && sorted[j + 1] === sorted[j] + 1) j++;
        if (j - i >= 2) parts.push(`${sorted[i]}–${sorted[j]}`);
        else for (let k = i; k <= j; k++) parts.push(String(sorted[k]));
        i = j + 1;
      }
      const who =
        sorted.length === 1
          ? `lineup ${parts[0]}`
          : `lineups ${parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`}`;
      return `${who}: ${label}`;
    })
    .join("; ");
  return `<div class="opt-bends">${n} of ${made} lineup${made === 1 ? "" : "s"} ${n === 1 ? "bends" : "bend"} a setting: ${escapeHtml(body)}.</div>`;
}

/** Whether a new card counts as saved: its men equal a saved lineup's (D74), so deleting that saved lineup turns the card back to Save. `lineup.saved` is set only when a save answer carried no saved list (saveGenerated). */
export function cardIsSaved(lineup, savedKeys, rowById) {
  return (
    Boolean(lineup.saved) || savedKeys.has(lineupSetKey(lineup.ids ?? (lineup.players ?? []).map((p) => p.id), rowById))
  );
}

/** The Mode button's count: the lineups of that mode in the list on screen (`view` "new" or "saved"), never the two lists together. Pure. */
export function modeLineupCount(view, built, saved) {
  return (view === "saved" ? saved : built)?.length ?? 0;
}

// ---- what shows ----

const chipOf = (key) => ({ key, name: opt.mustHaveNames[key] ?? key }); // a Filter or Without chip: the key and the name kept when he was picked
const sidesOn = () => opt.mustHave.length > 0 || opt.without.length > 0;
/** The "No lineup holds all of A and leaves out B" line with Clear all while a side is held, else the plain words (NBA parity batch 1). */
const noneHtml = (plain) =>
  sidesOn()
    ? noLineupHtml(
        opt.mustHave.map((k) => chipOf(k).name),
        opt.without.map((k) => chipOf(k).name),
      )
    : plain;
const nameMatches = (players, q) =>
  players.some((p) =>
    String(p.name ?? "")
      .toLowerCase()
      .includes(q),
  );

/** The batch of the Recently generated list: [{tab, r, shown: [{item, index}]}] for the tab on screen (D74: one mode at a time), filtered by the typed player filter and the only-lineups-with filter (D77). */
export function shownBatches(rowById) {
  const tab = opt.mode;
  const r = opt.tabs[tab]?.results;
  if (!r) return [];
  const q = ltState.q.trim().toLowerCase();
  const shown = filterLineups(
    r.lineups ?? [],
    opt.mustHave,
    (l) => (l.players ?? []).map((p) => ({ ...p, identity: identityOf(p.id, rowById) })),
    opt.without,
  ).filter((e) => !q || nameMatches(e.item.players ?? [], q));
  return [{ tab, r, shown }];
}

/** Upgrade C item L2: the ticked Recently generated cards that are on screen, in the list's order: [{tab, uid, item}]. A tick on a card the filters hide, or one
 *  discarded, does nothing (only what is shown is saved, downloaded or discarded). Pure. */
export function tickedBuilt(batches, ticked) {
  const out = [];
  for (const b of batches ?? [])
    for (const e of b.shown ?? [])
      if (e.item?.uid != null && ticked?.has(e.item.uid)) out.push({ tab: b.tab, uid: e.item.uid, item: e.item });
  return out;
}

/** The saved lineups the Saved list shows: this slate's of the tab on screen, filtered by the typed player filter, the only-lineups-with filter and the Label filter. */
function shownSaved(rowById) {
  const q = ltState.q.trim().toLowerCase();
  return filterByLabel(
    spotFiltered(
      classicSpots(),
      filterLineups(savedOfActiveSlate(opt.mode), opt.mustHave, (l) => savedLineupPlayers(l, rowById), opt.without)
        .filter((e) => !q || nameMatches(savedLineupPlayers(e.item, rowById), q))
        .map((e) => e.item),
    ),
    state.labelPick,
  ); // NBA parity batch 12: the Spot filter too, so the download follows the cards; upgrade C item L3: so does the Label filter
}

/** A saved lineup's players for the exposure table: the live board row when there is one (matchup D43, own% D32), else the saved snapshot. */
export function savedLineupPlayers(lineup, rowById) {
  return (lineup.slots ?? []).map((s) => {
    const id = String(s.playerId);
    const row = rowById.get(id);
    return row
      ? {
          id,
          name: row.name,
          pos: row.pos,
          team: row.team,
          opp: matchupText(row),
          own: row.own ?? null,
          salary: row.salary ?? null,
          proj: row.proj ?? null,
          identity: dkIdentity(row),
        }
      : {
          id,
          name: s.name,
          pos: s.pos,
          team: s.team,
          opp: "",
          own: s.own ?? null,
          salary: s.salary ?? null,
          proj: s.proj ?? null,
          identity: id,
        };
  });
}

/** The saved lineups on screen (for the DraftKings download): the list above, in its shown order. */
export function shownSavedLineups(rowById) {
  return savedInShownOrder(rowById);
}

function activeResultsTab(savedHere) {
  if (opt.resultsTab === "new" || opt.resultsTab === "saved") return opt.resultsTab;
  if (opt.results || opt.generating || opt.error) return "new";
  return savedHere.length ? "saved" : "new";
}

// ---- the exposure panel ----

/** A man's exposure entry with Salary, Proj and Value (NBA's exposure table, Adam 11-23): the batch's figure when it carries one, else the live row's; Value is the row's own figure, never computed here. */
function withFigures(e, rowById) {
  const row = e.id != null ? rowById?.get(String(e.id)) : null;
  return {
    ...e,
    salary: e.salary ?? row?.salary ?? null,
    proj: e.proj ?? row?.proj ?? null,
    value: row?.value ?? null,
  };
}

/** A `w/o` man's exposure entry: his board row in no lineup; one who left the board keeps the name he was pressed under. */
function withoutEntry(key, rowById) {
  const row = [...rowById.values()].find((r) => dkIdentity(r) === key);
  if (!row) return { id: key, name: opt.mustHaveNames[key] ?? key, count: 0, pct: 0 };
  return {
    id: row.id,
    name: row.name,
    pos: row.pos,
    team: row.team,
    opp: matchupText(row),
    own: row.own,
    count: 0,
    pct: 0,
  };
}

/** The exposure panel (A10), NBA's columns: every column sorts (the state is opt.exp, `opt-exp-sort`, lineup-optimizer.js), a Pos filter, each man's share of the shown lineups and his count, his logo, name and matchup (D43), position, Own, Salary, Proj and Value (a dash with its reason when no source gave one), and his Filter button. */
export function exposureHtml(entries, label, marks, pick, rowById = currentRowById(), noOwn = null) {
  const st = cleanExpState(opt.exp, "classic");
  const listed = pick?.isWithout
    ? withWithoutMen(
        entries,
        opt.without,
        (e) => identityOf(e.id, rowById),
        (key) => withoutEntry(key, rowById),
      )
    : entries;
  const shown = shownExposureEntries(
    listed.map((e) => withFigures(e, rowById)),
    st,
    "classic",
    pick ? (id) => pick.isChosen(id) : null,
  );
  const FIG_TITLE = {
    salary: "Salary",
    proj: "Projected DraftKings points",
    value: "Projected points per $1,000 of salary",
  };
  const heads = expColumns("classic")
    .filter((c) => c.key !== "opp")
    .map((c) => {
      // Matchup is shown beside the name (D43), not as its own column
      const active = st.col === c.key;
      const cls = c.key === "pct" ? " ex-pct" : c.key === "own" ? " ex-own" : FIG_TITLE[c.key] ? " ex-fig" : "";
      return `<th class="sortable${active ? " sorted" : ""}${cls}" data-action="opt-exp-sort" data-col="${c.key}"${FIG_TITLE[c.key] ? ` title="${FIG_TITLE[c.key]}"` : ""} aria-sort="${active ? (st.dir === "asc" ? "ascending" : "descending") : "none"}">${escapeHtml(c.label === "Matchup" ? "Opp" : c.label)}${active ? (st.dir === "asc" ? " ▲" : " ▼") : ""}</th>`;
    });
  const dash = (why) => dashSpan(why);
  const fig = (v, text, why) =>
    `<td class="ex-fig">${typeof v === "number" && Number.isFinite(v) ? escapeHtml(text(v)) : dash(why)}</td>`;
  const rows = shown.map((e) => {
    const mark = exposureMark(e, marks, null);
    const hasOwn = typeof e.own === "number" && Number.isFinite(e.own);
    return `<tr class="${mark ? "exp-off" : ""}">
      <td class="ex-pct"${mark ? ` title="${escapeHtml(mark.title)}"` : ""}>${(e.pct ?? 0).toFixed(1)}% <span class="ex-n">(${e.count ?? 0})</span></td>
      <td class="ex-name"${e.id != null ? ` data-card-id="${escapeHtml(String(e.id))}"` : ""}><span class="exn">${logo(e.team)}<span class="pn player-name">${escapeHtml(e.name ?? "")}</span>${e.opp ? `<span class="slt ex-opp">${escapeHtml(opponentWords(e.opp))}</span>` : ""}</span></td>
      <td>${escapeHtml(e.pos ?? "")}</td>
      <td class="ex-own">${hasOwn ? escapeHtml(ownText(e.own)) : noOwn ? `<span class="miss" title="${escapeHtml(MISSING_WHY.own)}">${noOwn}</span>` : dash(MISSING_WHY.own)}</td>
      ${fig(e.salary, moneyText, MISSING_WHY.salary)}${fig(e.proj, projText, MISSING_WHY.proj)}${fig(e.value, valueText, MISSING_WHY.value)}
      <td class="ex-f">${pickButtonHtml({ id: e.id, name: e.name ?? "", chosen: pick?.isChosen(e.id), cls: pick?.isChosen(e.id) ? "xf on" : "xf", innerHtml: "Filter" })}${pick?.isWithout ? withoutButtonHtml({ id: e.id, name: e.name ?? "", on: pick.isWithout(e.id), cls: "xf xw" }) : ""}</td>
    </tr>`;
  });
  const table = (part) =>
    `<table class="ext"><thead><tr>${heads.join("")}<th></th></tr></thead><tbody>${part.join("")}</tbody></table>`;
  const posButtons = ["All", ...OPT_POSITIONS]
    .map(
      (p) =>
        `<button type="button" class="xf${st.filter === p ? " on" : ""}" data-action="opt-exp-filter" data-filter="${p}" aria-pressed="${st.filter === p}">${p}</button>`,
    )
    .join("");
  return `<div class="lt-ex opt-exposure"><div class="lt-exh" title="Exposure · ${escapeHtml(label)}">Exposure · ${escapeHtml(label)}</div><div class="exl"><div class="expos"><span>Pos</span>${posButtons}</div>${shown.length ? tabletHalves(rows, table) : `<div class="lt-empty">None</div>`}</div></div>`;
}

/** A phone's plain switch for the exposure table: the cards come first, the table behind this (look.css hides it on a wider screen, where the table always shows). */
const exposureToggleHtml = () =>
  `<button type="button" class="lt-extog" data-action="lt-exposure-toggle" aria-expanded="${ltState.exposureOpen}">${ltState.exposureOpen ? "Exposure ▾" : "Exposure ▸"}</button>`;

const opponentWords = (opp) => {
  const m = /^(vs|@)\s*(.+)$/i.exec(String(opp).trim());
  return m ? (m[1] === "@" ? `@${m[2]}` : `v ${m[2]}`) : String(opp);
};

// ---- the summary strip ----

const range = (values, fmt) => {
  const list = values.filter((v) => typeof v === "number" && Number.isFinite(v));
  if (!list.length) return values.length ? "not known" : NO_FIGURE; // as the strip's ownership says it; no lineup at all has nothing to say
  const lo = Math.min(...list),
    hi = Math.max(...list);
  return fmt(lo) === fmt(hi) ? fmt(lo) : `${fmt(lo)} to ${fmt(hi)}`;
};

function summaryHtml(lineupsFigures, extraCells) {
  const avgOwn = lineupsFigures.filter((f) => f.own !== null);
  const cells = [
    ["Lineups", String(lineupsFigures.length)],
    [
      "Projection",
      range(
        lineupsFigures.map((f) => f.proj),
        (v) => dec1(v),
      ),
    ],
    [
      "Salary",
      range(
        lineupsFigures.map((f) => f.salary),
        (v) => money(v),
      ),
    ],
    [
      "Avg lineup ownership",
      avgOwn.length === lineupsFigures.length && avgOwn.length
        ? `${Math.round(avgOwn.reduce((t, f) => t + f.own, 0) / avgOwn.length)}%`
        : "not known",
      avgOwn.length === lineupsFigures.length && avgOwn.length
        ? ""
        : "a man in a lineup shown here has no published ownership",
    ],
    ...extraCells,
  ];
  // A phone folds the figures, and each build's In the lineup line, behind this one line (look-phone.css); every other screen shows them.
  const fold = `<button type="button" class="lt-sumtog" data-action="lt-sum-toggle" aria-expanded="${ltState.sumOpen}">${lineupsFigures.length} lineup${lineupsFigures.length === 1 ? "" : "s"}<span>${ltState.sumOpen ? "Summary ▾" : "Summary ▸"}</span></button>`;
  return `${fold}<div class="lt-sum">${cells.map(([l, v, why]) => `<div><small>${l}</small><b${why ? ` title="${escapeHtml(why)}"` : ""}>${escapeHtml(v)}</b></div>`).join("")}</div>`;
}

const clock = (iso) =>
  iso
    ? new Date(iso).toLocaleTimeString("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" }) +
      " ET"
    : NO_FIGURE;

// ---- the screen ----

// A redraw (a card's Save, a Discard, a sort) replaces the screen's markup, and the page and the two boxes that scroll on their own (the exposure table and the cards) would start at the top again:
// the draw notes where they stand and the wiring puts them back, for the same list of the same mode only (Adam 12:39 PM 11-23).
let keptScroll = null;
const scrollKey = (view) => `${view}:${opt.mode}`;
function keepLineupsScroll(view) {
  keptScroll = null;
  if (typeof document === "undefined" || typeof window === "undefined") return;
  const box = (sel) => document.querySelector?.(`#lineups ${sel}`);
  if (!box(".lt-body")) return; // nothing on screen yet to keep
  keptScroll = {
    key: scrollKey(view),
    page: window.scrollY,
    cards: box(".lt-cards")?.scrollTop ?? 0,
    ex: box(".lt-ex")?.scrollTop ?? 0,
  };
}
function restoreLineupsScroll(container) {
  const kept = keptScroll;
  keptScroll = null;
  const section = container.querySelector?.("#lineups");
  if (!kept || !section || kept.key !== scrollKey(section.dataset.lineupsView)) return;
  const cards = section.querySelector(".lt-cards");
  const ex = section.querySelector(".lt-ex");
  if (cards) cards.scrollTop = kept.cards;
  if (ex) ex.scrollTop = kept.ex;
  if (Math.abs(window.scrollY - kept.page) > 1) window.scrollTo(window.scrollX, kept.page);
}

/** The Lineups tab's whole markup. */
export function lineupsScreenHtml(rowById) {
  const savedHere = savedOfActiveSlate(null);
  const view = activeResultsTab(savedHere);
  keepLineupsScroll(view);
  syncClassicCompare(opt.tabs); // NBA parity batch 10: a new Build resets Compare (Adam 12:36 PM)
  const batches = shownBatches(rowById);
  const nBuilt = batches.reduce((t, b) => t + b.shown.length, 0);
  const builtHere = opt.results?.lineups?.length ?? 0;
  const savedOfMode = savedHere.filter((l) => lineupModeOf(l) === opt.mode);
  const hasMedianKey =
    view === "new"
      ? batches.some((b) => (b.r.mode === "cash" ? b.r.basis === "median" : boardMediansForSort()))
      : boardMediansForSort(); // A Cash median build brings its own medians, whatever the board has
  const bar = (nb, ns, acts) => {
    const tabs = `<span class="lt-tabs" role="tablist" aria-label="Lineups">${[
      ["new", "Recently generated", nb],
      ["saved", "Saved", ns],
    ]
      .map(
        ([k, t, n]) =>
          `<button type="button" role="tab" class="${view === k ? "on" : ""}" data-action="opt-tab" data-tab="${k}" aria-selected="${view === k}">${t}${n ? ` <b>${n}</b>` : ""}</button>`,
      )
      .join("")}</span>`;
    const keys = lookSortKeysFor(hasMedianKey, opt.mode !== "cash", view === "saved"); // Popularity is a GPP reading; Label is the Saved list's
    const current = effectiveSort(view === "new" ? opt.sort.new : opt.sort.saved, keys);
    const label = (k) => (k.key === "built" && view === "saved" ? "Number" : k.label); // the Saved list's first order is lineup number (byAge), the numbers Entries shows
    // A desktop keeps every control where it is: a key not offered here, and every key on Compare, leaves an empty spacer of its button's width (look.css), never a hidden button.
    const sortBtns = lookSortKeysFor(true, true, view === "saved")
      .map((k) =>
        !compareOn() && keys.some((x) => x.key === k.key)
          ? `<button type="button" class="${k.key === current.key ? "on" : ""}" data-action="opt-sort" data-tab="${view}" data-key="${k.key}" aria-pressed="${k.key === current.key}" title="${escapeHtml(k.key === "built" && view === "saved" ? "Lineup number order, the numbers Entries shows" : k.title)}">${escapeHtml(label(k))}${k.key === current.key && k.key !== "built" ? (current.dir === "asc" ? " ▲" : " ▼") : ""}</button>`
          : `<span class="sr sr-${SORT_ROOM[k.key]}" aria-hidden="true"></span>`,
      )
      .join("");
    const count = (m) =>
      modeLineupCount(
        view,
        opt.tabs[m]?.results?.lineups,
        savedHere.filter((l) => lineupModeOf(l) === m),
      );
    const modeBtns = [
      ["gpp", "GPP"],
      ["cash", "Cash"],
    ]
      .map(
        ([k, l]) =>
          `<button type="button" class="${opt.mode === k ? "on" : ""}" data-lt-mode="${k}" aria-pressed="${opt.mode === k}" title="Show the ${l} lineups, on the ${l} board">${l}${count(k) ? ` <b>${count(k)}</b>` : ""}</button>`,
      )
      .join("");
    const sortWords = compareOn()
      ? null
      : `${label(keys.find((k) => k.key === current.key))}${current.key !== "built" ? (current.dir === "asc" ? " ▲" : " ▼") : ""}`;
    const fold = sortFoldHtml(openSetops.has(SORT_FOLD_KEY), sortWords, opt.mode === "cash" ? "Cash" : "GPP");
    return `<div class="lt-bar">${tabs}${acts ? `<span class="lt-btns lt-baracts">${acts}</span>` : ""}${classicCompareSwitchHtml()}<input class="search lt-q" id="lt-query" placeholder="Filter by player..." autocomplete="off" value="${escapeHtml(ltState.q)}" />${fold}<span class="lt-sort${compareOn() ? " off" : ""}"><em>Sort</em>${sortBtns}</span><span class="lt-sort"><em>Mode</em>${modeBtns}</span></div>`; // NBA parity batch 10: Cards | Compare; Compare sorts by its own headings, so the cards' Sort is not shown there
  };
  const savedShown = shownSaved(rowById);
  const pick = PICK(rowById);
  const mustBar = filterBarHtml(
    opt.mustHave.map(chipOf),
    view === "new" ? nBuilt : savedShown.length,
    view === "new" ? builtHere : savedOfMode.length,
    compareOn() ? null : compareState.on,
    opt.without.map(chipOf),
  ); // NBA parity batch 10: the gray-out toggle greys cards, so the Compare screen has none (NBA's)
  let top, body, acts;
  if (view === "saved") {
    ({ top, body, acts } = savedViewHtml(savedOfMode, savedShown, rowById, pick));
  } else {
    ({ top, body, acts } = newViewHtml(batches, rowById, pick, nBuilt));
  }
  const compareHasLineups =
    view === "saved" ? state.savedLoaded && !state.savedError && savedOfMode.length > 0 : batches.length > 0;
  // Compare with nothing built said nothing at all, a blank screen (rules repo 6:30 AM 12-25): one plain line instead.
  if (compareOn() && !compareHasLineups && !(view === "saved" && (!state.savedLoaded || state.savedError)))
    body = `<div class="cp"><div class="cp-none">No lineups to compare yet</div></div>`;
  if (compareOn() && compareHasLineups)
    body =
      classicCompareHtml(
        {
          view,
          batches,
          saved: byAge(savedShown),
          rowById,
          savedPlayers: savedLineupPlayers,
          titleParts: cardTitleParts,
          identityOf,
          slots: LINEUP_SLOTS,
          numbers: numberLineups(slateLineups(state.savedLineups, slateKeyOf(store.get().board))),
        },
        noneHtml("No lineups here have all of the chosen players."),
      ) + (view === "saved" ? spotFootHtml(classicSpots()) : ""); // NBA parity batch 10; batch 12: the Spot filter narrows Compare and the spots' foot line stays: the Compare screen in place of the exposure table and the cards
  return `<section class="opt lineups" id="lineups" data-lineups-view="${view}">
    <div data-notice-slot></div>
    ${top}
    ${bar(builtHere, savedOfMode.length, acts)}${view === "saved" && state.savedLoaded && !state.savedError && savedOfMode.length ? spotBarHtml(classicSpots(), [opt.mode], { order: !compareOn() }) + spotBannersHtml(classicSpots()) : ""}
    ${mustBar}
    ${opt.error ? statusLineHtml(opt.error, opt.errorTone) : ""}
    ${opt.formError && opt.formError !== fullLineupText(LINEUP_SLOTS.length) ? statusLineHtml(opt.formError, TONE_WARN) : ""}
    ${starStripHtml(starCounts(starredOf(rowById.values(), dkIdentity), view === "saved" ? savedOfMode.map((l) => (l.slots ?? []).map((s) => identityOf(s.playerId, rowById))) : (opt.tabs[opt.mode]?.results?.lineups ?? []).map((l) => (l.players ?? []).map((p) => identityOf(p.id, rowById)))))}
    ${body}
  </section>`;
}

/** Upgrade C item L3: the Saved list's Label filter (every label in use on this slate and mode, with its count, and No label), shown once any lineup has a label. */
function labelFilterHtml(savedHere) {
  const { labels, none } = labelsIn(savedHere);
  if (!labels.length && !state.labelPick) return "";
  const pick = state.labelPick;
  const known = pick === "" || pick === NO_LABEL || labels.some((l) => l.label === pick);
  const option = (value, text, on) =>
    `<option value="${escapeHtml(value)}"${on ? " selected" : ""}>${escapeHtml(text)}</option>`;
  const options = [
    option("", "All labels", pick === "" || !known),
    ...labels.map((l) => option(l.label, `${l.label} (${l.count})`, pick === l.label)),
    none ? option(NO_LABEL, `No label (${none})`, pick === NO_LABEL) : "",
  ].join("");
  return `<label class="lt-lf" title="Show only the lineups with this label">Label <select data-action="lt-label-filter" aria-label="Show only the lineups with this label">${options}</select></label>`;
}

/** Upgrade C item L3: what the ticked saved lineups can be given: one label typed for them all (blank clears theirs), and Move to top. */
function savedTickedHtml(ticked, total) {
  return `<span class="lt-ticked"><span class="lt-tn">${ticked} of ${total} ticked</span> <button type="button" class="link-btn" data-action="dk-select-none">Clear selection</button></span><span class="lt-bulk"><input type="text" class="lt-label" id="lt-bulk-label" maxlength="40" placeholder="New label"aria-label="Label for the ticked lineups" /><button type="button" class="sm" data-action="lt-label-ticked" title="Give the ticked lineups this label; a blank box clears theirs">Label ticked</button><button type="button" class="sm" data-action="lt-top-ticked" title="Move the ticked lineups to the top of the Saved list">Move to top</button></span>`;
}

/** The Saved cards' order: Number (the oldest saved first, the Entries numbers) with the lineups moved to the top first, the Label sort, or a figure sort. */
export function orderedSaved(shown, sort, numbers, rowById) {
  if (sort.key === "built") return movedToTopFirst(byAge(shown));
  if (sort.key === "label") return sortByLabel(shown, sort.dir, numbers);
  return sortLineups(shown, sort.key, sort.dir, (l) => savedLineupFigures(l, rowById), LOOK_SORT_KEYS);
}

function savedViewHtml(savedHere, shown, rowById, pick) {
  const filtered = ltState.q.trim() || sidesOn() || Boolean(state.labelPick);
  const n = savedHere.length;
  if (!state.savedLoaded)
    return { top: `<div class="lt-top"></div>`, body: `<div class="lt-empty saved-lineups-loading">Loading…</div>` };
  if (state.savedError)
    return {
      top: `<div class="lt-top"></div>`,
      body: `<div class="lt-empty saved-lineups-empty saved-lineups-error">${escapeHtml(state.savedError)}</div>`,
    };
  if (!n)
    return {
      top: `<div class="lt-top"></div>`,
      body: `<div class="lt-empty saved-lineups-empty">No saved lineups for this slate yet.</div>`,
    };
  const figures = shown.map((l) => savedLineupFigures(l, rowById));
  const dates = shown
    .map((l) => new Date(l.savedAt))
    .filter((d) => !Number.isNaN(d.getTime()))
    .sort((a, b) => a - b);
  const fmtDay = (d) => d.toLocaleDateString("en-US", { timeZone: "America/New_York", month: "short", day: "numeric" });
  const numbers = numberLineups(slateLineups(state.savedLineups, slateKeyOf(store.get().board)));
  const keys = lookSortKeysFor(boardMediansForSort(), opt.mode !== "cash", true);
  const sort = effectiveSort(opt.sort.saved, keys);
  const same =
    opt.mode === "cash"
      ? new Map()
      : savedSameMap(savedOfActiveSlate(null), numbers, (id) => identityOf(id, rowById), lineupModeOf); // NBA parity batch 8: "same as Cash N" on a GPP lineup equal to a saved Cash one
  const cardOf = (l) => savedLineupCardHtml(l, rowById, numbers, same.get(l.id) ?? null);
  const ordered = orderedSaved(shown, sort, numbers, rowById);
  const drawn = drawnCount(`saved:${opt.mode}`);
  const cards = ordered.slice(0, drawn).map(cardOf).join("") + moreHtml(ordered.length - drawn);
  const ticked = shown.filter((l) => state.dkSelected.has(l.id)).length;
  const dlCount = ticked || shown.length;
  const exposure = exposureOfLineups(shown.map((l) => savedLineupPlayers(l, rowById)));
  const label = `saved · ${sidesOn() ? countedText(shown.length, n, opt.mustHave.length, opt.without.length) : `${filtered ? `${shown.length} of ${n}` : `${n}`} lineup${n === 1 ? "" : "s"}`}`; // the head's count says both sides (NBA parity batch 1)
  const bulk = state.bulkStatus
    ? `<span class="dk-status" role="status">${dkStatusLinesHtml(state.bulkStatus)}</span>`
    : "";
  return {
    top: `<div class="lt-top">${summaryHtml(figures, [["Saved", dates.length ? `${fmtDay(dates[0])} to ${fmtDay(dates[dates.length - 1])}`.replace(/^(.*) to \1$/, "$1") : NO_FIGURE]])}<span class="lt-btns">${labelFilterHtml(savedHere)}${bulk}${state.dkStatus ? `<span class="dk-status" role="status">${dkStatusLinesHtml(state.dkStatus)}</span>` : ""}</span></div>`,
    // in the pinned bar: the ticks' tools and the download stay on screen down the whole list (tester C2)
    acts: `${ticked ? savedTickedHtml(ticked, shown.length) : ""}<button type="button" class="ol lt-dl" data-lt-dl="saved"${dlCount ? "" : " disabled"}>Download CSV (${dlCount})</button>`,
    body: `<div class="lt-body${ltState.exposureOpen ? " exopen" : ""}">${exposureHtml(classicEntries(exposure), label, null, pick)}${exposureToggleHtml()}<div class="lt-cards" id="saved-lineups">${shown.length ? cards : `<div class="lt-empty saved-lineups-empty">${noneHtml(spotEmptyText(classicSpots()) ?? "No lineups here have all of the chosen players.")}</div>`}</div></div>${spotFootHtml(classicSpots())}`,
  };
}

function newViewHtml(batches, rowById, pick, nBuilt) {
  const busy = opt.saving || opt.generating;
  const savedAll = savedOfActiveSlate(null);
  if (!batches.length) {
    // no build, or none of the mode the Mode buttons show
    const words =
      opt.generating && opt.buildingShown
        ? ""
        : escapeHtml(keptBuildsWords()) || "No new lineups. Press Build to make some."; // NBA parity batch 11: unknown while the kept builds are read, never "none"
    return { top: `<div class="lt-top"></div>`, body: `<div class="lt-empty saved-lineups-empty">${words}</div>` };
  }
  const q = ltState.q.trim();
  const figures = [];
  const groups = [];
  const allShown = [];
  let unsaved = 0;
  const mustFiltered = sidesOn() || q !== "";
  for (const b of batches) {
    const { tab, r, shown } = b;
    const isCash = r.mode === "cash";
    const savedKeys = savedSetKeys(
      savedAll.filter((l) => lineupModeOf(l) === (isCash ? "cash" : "gpp")),
      rowById,
    );
    const whole = r.lineups.length === r.made;
    const savedFlags = r.lineups.map((l) => cardIsSaved(l, savedKeys, rowById));
    const nShownUnsaved = shown.filter((e) => !savedFlags[e.index]).length;
    unsaved += nShownUnsaved;
    allShown.push(
      ...shown.map((e) => (e.item.players ?? []).map((p) => ({ ...p, identity: identityOf(p.id, rowById) }))),
    );
    for (const e of shown) figures.push(newFigures(e.item, rowById));
    const keys = lookSortKeysFor(isCash ? r.basis === "median" : boardMediansForSort(), !isCash);
    const sort = effectiveSort(opt.sort.new, keys);
    const ordered = sortLineups(shown, sort.key, sort.dir, (e) => newFigures(e.item, rowById), LOOK_SORT_KEYS);
    const cash = (lineup) => (isCash ? { basis: r.basis } : null);
    const same = isCash
      ? new Map()
      : builtSameMap(r.lineups, opt.tabs.cash?.results?.lineups, (id) => identityOf(id, rowById)); // NBA parity batch 8: "same as Cash N" on a GPP card equal to a Cash build's
    const heldIds = (r.lockedIds ?? r.cash?.lockedIds ?? []).map(String);
    const locked = new Set((r.padlockedIds ?? []).map(String)); // C6: Locked means the padlock, on the build line, the card and the builder alike; a man only clicked in is "In the lineup"
    const names = (ids) =>
      ids
        .map((id) => rowById.get(String(id)))
        .filter(Boolean)
        .map((r) => `<span class="lt-bman">${logo(r.team)}${escapeHtml(r.name)}</span>`)
        .join(" "); // every name here carries his team logo (Adam 12:41 PM 11-23)
    const held = names([...locked]);
    const inLineup = names(heldIds.filter((id) => !locked.has(id)));
    const when = r.builtAt ? clock(r.builtAt) : "";
    const dlCount = tickedBuilt([b], state.newTicked).length || shown.length; // upgrade C item L2: this build's ticked cards only, when any
    const countText = `${r.lineups.length} lineup${r.lineups.length === 1 ? "" : "s"}`;
    const headText = `${isCash ? "Cash" : "GPP"}, ${countText}${when ? `, ${when}` : ""}`;
    const stale = staleNoteHtml({ builtMs: Date.parse(r.builtAt), facts: pullFacts("classic") });
    const noteBits = [
      stale ? "" : earlierBoardText(r, store.get().board), // said once: "Built on the earlier pull" already says it
    ].filter(Boolean); // batch 11 review finding 7: a build made on an earlier board says so
    // No grey lines over the cards (Adam 2:08 AM 12-25: "I'll never read it"): the build's notes ride on its title's hover; only a rule switched off is drawn.
    // What the Cash build was made by rides there too; only a warning (the board has moved on) is drawn beside the head.
    const notesTitle = [isCash ? builtInTextCash(r.lineups.length, r.basis) : "", ...(r.notes ?? []).map(String)]
      .filter(Boolean)
      .join("\n");
    const buildAttr = r.buildId ? ` data-build="${escapeHtml(r.buildId)}"` : "";
    // With one build the bar's Download is that build's, so its head does not repeat it.
    const headDl =
      batches.length > 1
        ? `<button type="button" class="sm lt-bdl" data-lt-dl="build:${tab}" title="Download only this build's lineups for DraftKings">Download (${dlCount})</button>`
        : "";
    groups.push(`<div class="lt-bh"${buildAttr}><b${notesTitle ? ` title="${escapeHtml(notesTitle)}"` : ""}>${escapeHtml(headText)}</b>${held ? `<span class="lt-bn">Locked: ${held}</span>` : ""}${inLineup ? `<span class="lt-bn lt-binl">In the lineup: ${inLineup}</span>` : ""}${noteBits.length ? `<span class="lt-bn lt-bq">${escapeHtml(noteBits.join(" · "))}</span>` : ""}${stale}${headDl}<button type="button" class="sm x" data-action="lt-remove-build" data-tab="${tab}" title="Remove this build (saved lineups stay)">Remove build</button></div>
      ${opt.tabs[tab].saveError ? `<div class="lt-bnote">${statusLineHtml(opt.tabs[tab].saveError, opt.tabs[tab].saveTone)}</div>` : ""}
      ${optNotesHtml((r.notes ?? []).filter((n) => RULE_CHANGED_NOTE.test(String(n))))}
      ${
        r.lineups.length
          ? ordered.length
            ? ordered
                .slice(0, drawnCount(`new:${tab}:${r.buildId ?? r.builtAt ?? ""}`))
                .map((e) =>
                  optLineupCardHtml(e.item, e.index, busy, {
                    saved: savedFlags[e.index],
                    rowById,
                    cash: cash(e.item),
                    tab,
                    locked,
                    no: r.no,
                    same: same.get(e.item.uid) ?? null,
                  }),
                )
                .join("") + moreHtml(ordered.length - drawnCount(`new:${tab}:${r.buildId ?? r.builtAt ?? ""}`))
            : `<div class="lt-bnote lt-empty saved-lineups-empty">${noneHtml("No lineups here have all of the chosen players.")}</div>`
          : `<div class="lt-bnote lt-empty">None left from this Build.</div>`
      }
      ${whole ? bendsLineHtml(r.bends, r.made) : ""}${r.lineups.length ? unmetLineHtml(r.notes) : ""}`);
  }
  const single = batches.length === 1 ? batches[0] : null;
  const wholeSingle = single && single.r.lineups.length === single.r.made && !mustFiltered;
  const marks = wholeSingle && single.r.marks && single.r.made >= single.r.marks.asked ? single.r.marks : null;
  let exposure = exposureOfLineups(allShown);
  if (marks) {
    const held = new Set(allShown.flat().map((p) => p.identity));
    const playerOf = (id) => {
      const row = rowById.get(String(id));
      return row ? { name: row.name, pos: row.pos, team: row.team, opp: matchupText(row), own: row.own } : null;
    };
    exposure = zeroMinRows(exposure, marks, playerOf, (id) => held.has(identityOf(id, rowById)));
  }
  const builtAll = batches.reduce((t, b) => t + (b.r.lineups?.length ?? 0), 0);
  const label = `recently generated · ${sidesOn() ? countedText(nBuilt, builtAll, opt.mustHave.length, opt.without.length) : `${nBuilt} lineup${nBuilt === 1 ? "" : "s"}`}`; // NBA parity batch 1: "K of N lineups holding all of him, without 2 men"
  // Upgrade C item L2: with cards ticked, Save, Discard and Download take the ticked ones only (as Saved's ticks do for its Download).
  const ticked = tickedBuilt(batches, state.newTicked).length;
  const tickedBar = ticked
    ? `<span class="lt-ticked">${ticked} of ${nBuilt} ticked <button type="button" class="link-btn" data-action="lt-tick-all"${ticked === nBuilt ? " disabled" : ""}>Select all</button> <button type="button" class="link-btn" data-action="lt-tick-none">Clear selection</button></span><button type="button" class="ol lt-dl" data-action="lt-save-ticked"${busy ? " disabled" : ""}>Save ticked (${ticked})</button><button type="button" class="ol lt-dl" data-action="lt-discard-ticked"${busy ? " disabled" : ""} title="Take the ticked lineups off the list (saved lineups stay)">Discard ticked (${ticked})</button>`
    : "";
  const dlLabel =
    batches.length > 1
      ? `Download all (${ticked || nBuilt})`
      : ticked
        ? `Download ${ticked} ticked`
        : `Download ${nBuilt} lineup${nBuilt === 1 ? "" : "s"}`;
  return {
    top: `<div class="lt-top">${summaryHtml(figures, [])}<span class="lt-btns">${state.dkStatus ? `<span class="dk-status" role="status">${dkStatusLinesHtml(state.dkStatus)}</span>` : ""}</span></div>`,
    // in the pinned bar: Save all (or the ticked cards' buttons) stays on screen down the whole list (tester C1); Download is each build's own, on its head
    acts: `${tickedBar}${unsaved && !ticked ? `<button type="button" class="ol lt-dl" data-action="lt-save-all"${busy ? " disabled" : ""}>Save all unsaved (${unsaved})</button>` : ""}<button type="button" class="ol lt-dl" data-lt-dl="new"${nBuilt ? "" : " disabled"} title="Every lineup shown here (or the ticked ones) in one DraftKings file">${dlLabel}</button>`,
    body: `<div class="lt-body${ltState.exposureOpen ? " exopen" : ""}">${exposureHtml(classicEntries(exposure), label, marks, pick, undefined, "no own")}${exposureToggleHtml()}<div class="lt-cards">${groups.join("")}</div></div>`,
  };
}

// ---- the wiring ----

let turnWired = false;

/** A tablet's two moves. Sideways, Save all unsaved and Download all go on the line that names the build (one build on show, nothing ticked: with
 *  more, or with ticks, they act on more than that build and stay in the bar). Upright, the star notes take the summary row's empty right side. */
function placeForTablet(container) {
  if (!turnWired) {
    turnWired = true;
    onScreenChange([PHONE_QUERY, TABLET_SIDEWAYS, TABLET_UPRIGHT, DESKTOP_SAVED_QUERY], () => commit());
  }
  if (screenIs(TABLET_SIDEWAYS)) {
    const acts = container.querySelector(".lt-bar .lt-baracts");
    const heads = container.querySelectorAll(".lt-bh");
    if (acts && heads.length === 1 && !acts.querySelector(".lt-ticked")) heads[0].append(acts);
  }
  if (screenIs(TABLET_UPRIGHT)) {
    const stars = container.querySelector(".lt-stars");
    const top = container.querySelector(".lt-top");
    if (stars) top?.append(stars);
  }
}

/** A desktop's Saved view: the Spot row and the ticked lineups' tools share the bar's second line, so they pin with it; the Label filter joins them only when there is no star row. */
function placeForDesktop(container) {
  if (!screenIs(DESKTOP_SAVED_QUERY)) return;
  if (container.querySelector?.("#lineups")?.dataset.lineupsView !== "saved") return;
  const bar = container.querySelector(".lt-bar");
  const parts = [".lt-lf", ".spbar", ".lt-ticked", ".lt-bulk"].map((s) => container.querySelector(s)).filter(Boolean);
  // The Label filter takes the star row's free end, so it opens no line of its own: a mode with labels and one without start their cards level.
  const stars = container.querySelector(".lt-stars");
  if (stars && parts[0]?.matches(".lt-lf")) stars.append(parts.shift());
  if (!bar || !parts.length) return;
  const row = document.createElement("div");
  row.className = "lt-tools";
  row.append(...parts);
  bar.append(row);
}

/** The filter's chips ride in a row already there, so they add none of their own: on a desktop's Recently generated list the star row, or the summary row's free end; on a phone or a tablet
 *  the star row (with no starred man there is none, and the chips keep their own row). */
export function seatFilterChips(container) {
  const stars = container.querySelector?.(".lt-stars");
  if (screenIs(DESKTOP_SAVED_QUERY)) {
    if (container.querySelector?.("#lineups")?.dataset.lineupsView === "new")
      seatChips(container, stars ? ".lt-stars" : ".lt-top"); // free room: nothing in the toolbar moves
  } else if (stars && onPhoneOrTablet()) seatChips(container, ".lt-stars");
}

/** A phone: a download's answer (a refusal too) is drawn on its own line under the Download button, not over the tabs. The ticked lineups' answer, drawn before it, stays. */
export function placeDownloadAnswer(container) {
  if (!state.dkStatus || !screenIs(PHONE_QUERY)) return;
  const acts = container.querySelector(".lt-bar .lt-baracts");
  const answer = [...container.querySelectorAll(".lt-top .dk-status")].at(-1);
  if (!acts || !answer) return;
  answer.style.flex = "1 1 100%";
  acts.append(answer);
}

/** One lineup list as the DraftKings file writer takes it: a new batch's lineups become {name, slots}. */
const batchAsFile = (r, lineups) =>
  lineups.map((l) => ({ name: `Lineup ${r.lineups.indexOf(l) + 1}`, slots: slotsForSave(l.players) }));

/** A batch's shown cards in the order newViewHtml draws them (the Sort on screen). */
function builtInShownOrder(b, rowById) {
  const isCash = b.r.mode === "cash";
  const sort = effectiveSort(
    opt.sort.new,
    lookSortKeysFor(isCash ? b.r.basis === "median" : boardMediansForSort(), !isCash),
  );
  return sortLineups(b.shown, sort.key, sort.dir, (e) => newFigures(e.item, rowById), LOOK_SORT_KEYS);
}

/** The Saved list's shown lineups in the order savedViewHtml draws them (lineup number first unless another Sort is on). */
function savedInShownOrder(rowById) {
  const numbers = numberLineups(slateLineups(state.savedLineups, slateKeyOf(store.get().board)));
  const sort = effectiveSort(opt.sort.saved, lookSortKeysFor(boardMediansForSort(), opt.mode !== "cash", true));
  return orderedSaved(shownSaved(rowById), sort, numbers, rowById);
}

function downloadLineups(lineups) {
  const board = store.get().board;
  const slateKey = slateKeyOf(board);
  const made = dkLineupCsv({ kind: "classic", lineups, board, slateKey }); // the file writer seats each lineup by D56 and refuses what DraftKings would
  if (made.text) downloadText(dkCsvFileName(slateKey), made.text);
  state.dkStatus = made.text ? dkCsvStatus(made) : `Nothing was downloaded.\n${dkCsvStatus(made)}`;
  commit();
}

/** The Lineups screen's own controls (the GPP | Cash switch, the typed filter, Save all unsaved, Remove build, the Download buttons); the cards' Save, Discard, Load, Delete and the exposure's Filter buttons are wired with the Optimizer (lineup-optimizer.js, lineup.js). */
export function wireLineupsScreen(container) {
  const rowById = currentRowById();
  applyCompare(container, compareState.on, opt.mustHave, (el) => identityOf(el.dataset.cardId, rowById)); // Compare: the held men's rows grey (page state, off on reload)
  container.querySelector("[data-action='opt-compare']")?.addEventListener("click", () => {
    compareState.on = !compareState.on;
    commit();
  });
  wireClassicCompare(container, commit); // NBA parity batch 10: the Cards | Compare switch, the Compare screen's controls and Escape (wired once per box)
  // A build is seen once its heading is drawn on the page he has open (this screen is drawn behind the Optimizer too).
  if (store.get().activeTab === "lineups" && !container.closest?.("[hidden]"))
    for (const head of container.querySelectorAll(".lt-bh[data-build]")) markSeen(head.dataset.build);
  placeForTablet(container); // before the scroll is put back: a moved row changes the page's height
  placeForDesktop(container);
  placeDownloadAnswer(container);
  seatFilterChips(container);
  restoreLineupsScroll(container);
  if (container.querySelector?.("#lineups")?.dataset.lineupsView === "saved") wireSpots(classicSpots(), container); // NBA parity batch 12: the chips, the Spot filter, Assign in order
  wireSortFold(container, openSetops);
  container.querySelectorAll("[data-lt-mode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (opt.saving || state.saving || opt.mode === btn.dataset.ltMode) return;
      const view = container.querySelector("#lineups")?.dataset.lineupsView; // the list on screen (Saved or Recently generated, chosen or by default) stays as the mode changes
      requestTab(btn.dataset.ltMode, () => {
        setMode(btn.dataset.ltMode);
        if (view) {
          opt.resultsTab = view;
          commit();
        }
      }); // the same gate as the Optimizer's GPP | Cash: the tab's own board comes on screen with it
    });
  });
  const q = container.querySelector("#lt-query");
  if (q) {
    q.addEventListener("input", () => {
      ltState.q = q.value;
      ltState.caret = q.selectionStart ?? q.value.length;
      commit();
    }); // A redraw replaces the box, and the blur that comes with it must not end the typing
    if (ltState.caret != null) {
      q.focus();
      q.setSelectionRange?.(ltState.caret, ltState.caret);
      ltState.caret = null;
    }
  }
  container.querySelector("[data-action='lt-sum-toggle']")?.addEventListener("click", () => {
    ltState.sumOpen = !ltState.sumOpen;
    commit();
  });
  container.querySelector("[data-action='lt-exposure-toggle']")?.addEventListener("click", () => {
    ltState.exposureOpen = !ltState.exposureOpen;
    try {
      globalThis.localStorage?.setItem(EXPOSURE_OPEN_KEY, ltState.exposureOpen ? "1" : "0");
    } catch {
      // storage blocked: the fold still works for this visit
    }
    commit();
  });
  container.querySelector("[data-action='lt-save-all']")?.addEventListener("click", async () => {
    for (const b of shownBatches(rowById)) {
      if (b.shown.length) await saveGeneratedUids(b.shown.map((e) => e.item.uid));
    }
  });
  container.querySelectorAll("[data-action='lt-remove-build']").forEach((btn) =>
    btn.addEventListener("click", () => {
      const b = shownBatches(rowById).find((x) => x.tab === btn.dataset.tab);
      if (b)
        removeBuild(
          btn.dataset.tab,
          b.shown.map((e) => e.item.uid),
        );
    }),
  );
  container.querySelectorAll("[data-lt-dl]").forEach((btn) =>
    btn.addEventListener("click", () => {
      const what = btn.dataset.ltDl;
      // The file's rows follow the cards as drawn (the Sort on screen), so row 1 is the first card, never the store's newest-first order.
      if (what === "saved") {
        const shown = savedInShownOrder(rowById);
        const ticked = shown.filter((l) => state.dkSelected.has(l.id));
        return downloadLineups(ticked.length ? ticked : shown);
      }
      // "new" is the bar's Download all: every build shown, in one file Adam uploads (rules repo 3:12 AM 12-25)
      const batches = shownBatches(rowById).filter((b) => what === "new" || what === `build:${b.tab}`);
      const ticked = new Set(tickedBuilt(batches, state.newTicked).map((t) => t.uid)); // upgrade C item L2: the ticked cards only, when any
      downloadLineups(
        batches.flatMap((b) =>
          batchAsFile(
            b.r,
            builtInShownOrder(b, rowById)
              .map((e) => e.item)
              .filter((l) => !ticked?.size || ticked.has(l.uid)),
          ),
        ),
      );
    }),
  );
  container.querySelectorAll("[data-action='lt-more']").forEach((btn) =>
    btn.addEventListener("click", () => {
      ltState.drawn = { ...ltState.drawn, n: ltState.drawn.n + CARD_PAGE };
      commit();
    }),
  );
  wireNewTicks(container, rowById);
  wireSavedLabels(container, rowById);
  wireSwaps(container, {
    bodyFor: (key, seat) => swapBodyFor(key, seat, rowById),
    pick: (key, seat, offer) => swapPick(key, seat, offer),
    redraw: commit,
  });
  container.querySelectorAll("[data-lt-dl-card]").forEach((btn) =>
    btn.addEventListener("click", () => {
      const lineup = state.savedLineups.find((l) => l.id === btn.dataset.ltDlCard);
      if (lineup) downloadLineups([lineup]);
    }),
  );
}

// ---- upgrade C (Adam 2:48 PM 12-24): ticks on Recently generated, labels and Move to top on Saved, a card's swap ----

/** Item L2: the ticks on the Recently generated cards and the bar's Select all, Clear selection, Save ticked and Discard ticked (the shown ticked cards only). */
function wireNewTicks(container, rowById) {
  container.querySelectorAll("[data-lt-tick]").forEach((box) =>
    box.addEventListener("change", () => {
      if (box.checked) state.newTicked.add(box.dataset.ltTick);
      else state.newTicked.delete(box.dataset.ltTick);
      commit();
    }),
  );
  container.querySelector("[data-action='lt-tick-all']")?.addEventListener("click", () => {
    for (const b of shownBatches(rowById))
      for (const e of b.shown) if (e.item.uid != null) state.newTicked.add(e.item.uid);
    commit();
  });
  container.querySelector("[data-action='lt-tick-none']")?.addEventListener("click", () => {
    state.newTicked.clear();
    commit();
  });
  container.querySelector("[data-action='lt-save-ticked']")?.addEventListener("click", async () => {
    const picked = tickedBuilt(shownBatches(rowById), state.newTicked);
    for (const tab of [...new Set(picked.map((t) => t.tab))]) {
      await saveGeneratedUids(picked.filter((t) => t.tab === tab).map((t) => t.uid)); // one tab's batch a run (saveGenerated)
    }
    for (const t of picked) state.newTicked.delete(t.uid);
    commit();
  });
  container.querySelector("[data-action='lt-discard-ticked']")?.addEventListener("click", () => {
    const picked = tickedBuilt(shownBatches(rowById), state.newTicked);
    for (const tab of [...new Set(picked.map((t) => t.tab))]) {
      removeBuild(
        tab,
        picked.filter((t) => t.tab === tab).map((t) => t.uid),
      ); // removeBuild takes exactly these cards; the build goes only when none is left
    }
    for (const t of picked) state.newTicked.delete(t.uid);
    commit();
  });
}

/** Item L3: a saved card's label box (saved when left or on Enter), its ↑ Top, the Label filter, and Label ticked and Move to top for the ticked lineups. */
function wireSavedLabels(container, rowById) {
  container.querySelectorAll("[data-action='lineup-label']").forEach((box) => {
    box.addEventListener("change", () => doLineupPut(box.dataset.id, { label: box.value.trim() || null }));
    box.addEventListener("keydown", (e) => {
      if (e.key === "Enter") box.blur();
    });
  });
  container.querySelectorAll("[data-action='lineup-top']").forEach((btn) =>
    btn.addEventListener("click", () => {
      opt.sort = { ...opt.sort, saved: { key: "built", dir: "asc" } }; // the list's own order, where a lineup moved to the top shows first
      doLineupPut(btn.dataset.id, { moveToTop: true });
    }),
  );
  container.querySelector("[data-action='lt-label-filter']")?.addEventListener("change", (e) => {
    state.labelPick = e.target.value;
    commit();
  });
  const ticked = () => shownSaved(rowById).filter((l) => state.dkSelected.has(l.id));
  container.querySelector("[data-action='lt-label-ticked']")?.addEventListener("click", async () => {
    const text = container.querySelector("#lt-bulk-label")?.value ?? "";
    await bulkPut(
      ticked(),
      { label: text.trim() || null },
      text.trim() ? `labelled "${text.trim()}"` : "cleared of their label",
    );
  });
  container.querySelector("[data-action='lt-top-ticked']")?.addEventListener("click", async () => {
    opt.sort = { ...opt.sort, saved: { key: "built", dir: "asc" } };
    // The last moved shows first, so the ticked lineups are moved bottom up and keep their order at the top.
    await bulkPut(
      orderedSaved(ticked(), opt.sort.saved, null, rowById).reverse(),
      { moveToTop: true },
      "moved to the top",
    );
  });
}

/** One PUT per lineup, one after another, through the card's guarded PUT; a lineup refused keeps its sentence on its card and the count says how many. */
async function bulkPut(lineups, body, words) {
  if (!lineups.length) return;
  state.bulkStatus = "";
  let refused = 0;
  for (const l of lineups) {
    await doLineupPut(l.id, body);
    if (state.lineupErrors[l.id]) refused++;
  }
  state.bulkStatus = refused
    ? `Left out: ${refused} of ${lineups.length} ticked lineup${lineups.length === 1 ? " was" : "s were"} not ${words}; each says why on its card.`
    : `${lineups.length} ticked lineup${lineups.length === 1 ? " was" : "s were"} ${words}.`;
  commit();
}

/** Item L1: the swap request for seat `seat` of card `key` ("n:<uid>" a built card, "s:<id>" a saved one), or null when the card is gone or not whole. */
function swapBodyFor(key, seat, rowById) {
  const locks = [...state.locks];
  const excludes = [...state.excludes];
  if (key.startsWith("n:")) {
    const uid = key.slice(2);
    const r = opt.tabs[tabOfUid(uid)]?.results;
    const lineup = r?.lineups.find((l) => l.uid === uid);
    if (!lineup || (lineup.players ?? []).length !== LINEUP_SLOTS.length) return null;
    return {
      slots: lineup.players.map((p, i) => ({ slot: LINEUP_SLOTS[i], playerId: String(p.id) })),
      seat,
      ...(r.mode === "cash" ? { mode: "cash" } : {}),
      slate: r.slateKey ?? "main",
      locks: [...new Set([...locks, ...(r.padlockedIds ?? []).map(String)])], // the build's padlocks hold on its cards
      excludes,
    };
  }
  const lineup = state.savedLineups.find((l) => l.id === key.slice(2));
  if (!lineup) return null;
  const seats = savedSeats(lineup, rowById);
  if (!seats.every(Boolean)) return null;
  return {
    slots: seats.map((e, i) => ({ slot: LINEUP_SLOTS[i], playerId: String(e.row?.id ?? e.snap?.playerId) })),
    seat,
    ...(lineup.mode === "cash" ? { mode: "cash" } : {}),
    slate: lineup.slate || slateKeyOf(store.get().board) || "main",
    locks,
    excludes,
  };
}

/** Item L1: a picked replacement. A built card changes on the page (marked Swapped until saved; its figures are the live board's for the new man); a saved card
 *  saves the new nine through its PUT. A sentence when the swap did not hold, else nothing. */
async function swapPick(key, seat, offer) {
  const rowById = currentRowById();
  if (key.startsWith("n:")) {
    const uid = key.slice(2);
    const lineup = opt.tabs[tabOfUid(uid)]?.results?.lineups.find((l) => l.uid === uid);
    if (!lineup) return "This lineup is no longer on the list.";
    const row = rowById.get(String(offer.id)) ?? null;
    const man = {
      id: offer.id,
      name: offer.name,
      pos: offer.pos,
      team: offer.team,
      opp: row ? matchupText(row) : null,
      salary: offer.salary,
      proj: offer.proj,
      own: offer.own,
    };
    if ("median" in (lineup.players[seat] ?? {})) man.median = scoreOfRow(row, "median");
    lineup.players = lineup.players.map((p, i) => (i === seat ? man : p));
    lineup.ids = lineup.players.map((p) => p.id);
    lineup.salary = lineup.players.every((p) => typeof p.salary === "number")
      ? lineup.players.reduce((t, p) => t + p.salary, 0)
      : null;
    lineup.proj = shownTotal(lineup.players.map((p) => p.proj));
    if ("median" in lineup)
      lineup.median = lineup.players.every((p) => typeof p.median === "number")
        ? shownTotal(lineup.players.map((p) => p.median))
        : null;
    delete lineup.boost; // the rules' raises were for the men as built
    lineup.saved = false;
    lineup.swapped = true;
    return null;
  }
  const id = key.slice(2);
  const lineup = state.savedLineups.find((l) => l.id === id);
  if (!lineup) return "This saved lineup is no longer on the list.";
  const seats = savedSeats(lineup, rowById);
  if (!seats.every(Boolean)) return "This lineup is not whole, so a man cannot be swapped.";
  const slots = seats.map((e, i) => ({
    slot: LINEUP_SLOTS[i],
    playerId: i === seat ? String(offer.id) : String(e.row?.id ?? e.snap?.playerId),
  }));
  await doLineupPut(id, { slots });
  return state.lineupErrors[id] ?? null;
}
