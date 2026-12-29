// The Optimizer tab's markup in the approved look (PROJECT.md Part 4 item 5): the pool column beside the Optimizer panel (settings on one row, the working lineup in slot-first rows, the totals, Build, Save). It reads `state` and
// `opt` (owned by lineup.js) and draws HTML; the Lineups tab is look-lineups.js, the pool is lineup-pool.js. Wiring and actions stay in lineup.js, lineup-optimizer.js and look-lineups.js.
import { buildingHtml, goLabelHtml, buildingRowClass, goWordsFor } from "./lineup-stop.js?v=75f062520b";
import { escapeHtml, money } from "./format.js?v=75f062520b";
import { store, activeSlateRows, activeSlateGames, isTwoGunMode } from "./state.js?v=75f062520b";
import { perSpotText } from "./totals.js?v=75f062520b";
import { contrarianRead, contrarianHtml, contrarianMan, readBasisFor, ownFor } from "./lineup-contrarian.js?v=75f062520b"; // Adam 2026-11-04: the GPP popularity read
import { OPT_POSITIONS } from "./lineup-exposure.js?v=75f062520b";
import { statusLineHtml, statusToneClass, TONE_WARN, TONE_NOTICE } from "./row-message.js?v=75f062520b";
import { paletteForRows } from "./team-palette.js?v=75f062520b";
import {
  panelHeadHtml as sharedPanelHead,
  settingRowHtml,
  settingChipsRowHtml,
  activeRulesSummary,
  switchButtonHtml,
  switchCheckboxHtml,
  numberBoxHtml,
  ruleOn,
  countNote,
  FAST_BUILD_TITLE,
} from "./lineup-settings.js?v=75f062520b";
import {
  listedQbs,
  qbStacksPayload,
  qbListHtml,
  qbPanelsHtml,
  defaultsApply,
  SPREAD_HINT,
} from "./lineup-qb-stacks.js?v=75f062520b";
import { cashHeadLine, boardHasMedians } from "./lineup-cash.js?v=75f062520b";
import { rightColumnHtml, poolMessageShown } from "./lineup-pool.js?v=75f062520b"; // the pool: the Optimizer's one player table (C9, C10, C17)
import { confirmHtml, anchorHtml, CLEAR_QUESTION, DELETE_QUESTION, REPLACE_QUESTION } from "./confirm-inline.js?v=75f062520b"; // B13, C11, A12: the confirms beside their buttons
import { lookMan, lookTotals, projText, ownText, NO_FIGURE } from "./look-adapter.js?v=75f062520b";
import { lookRowHtml, lookEmptyRowHtml, padlockHtml, lookCapHtml, workHeadHtml } from "./look-row.js?v=75f062520b";
import { lineupsScreenHtml, lineupTotalsOf } from "./look-lineups.js?v=75f062520b";
import { fillAskHtml, fillPanelHtml } from "./lineup-fill.js?v=75f062520b"; // Classic Fill the rest (crawl F19): its line in the working lineup, its finishes under it
import { kickoffLookup } from "./classic-seat.js?v=75f062520b";
import { gameStamp } from "./card-gone.js?v=75f062520b"; // NBA parity batch 7
import { varianceRowHtml, variancePosSettings, varianceSummary, CLASSIC_VARIANCE_POSITIONS } from "./variance-pos.js?v=75f062520b"; // GPP variance per position (Adam 2026-11-11)
import {
  slateParts,
  splitLive,
  summaryText,
  requestText,
  limitsBodyHtml,
  limitsSummary,
  ownBodyHtml,
} from "./lineup-count-rules.js?v=75f062520b"; // GPP team, game and ownership rules (items 8 and 9, Adam 2026-11-16)
import {
  lineupRulesHtml,
  lineupRulesSummary,
  lineupRulesRequestText,
  usableLineupRules,
  playerView,
} from "./lineup-if-rules.js?v=75f062520b"; // GPP group limits and if-then rules (Adam 2:13 PM 12-24)
import { varianceFoldSummary } from "./showdown/stacks-view.js?v=75f062520b"; // the fold line's words, one copy for both panels
import { teamLogoHtml } from "./player-row.js?v=75f062520b";
import {
  state,
  opt,
  LINEUP_SLOTS,
  SALARY_CAP,
  MAX_TEAM_OPTIONS,
  OPT_MAX_COUNT,
  OPT_MAX_UNIQUE,
  OPT_STACK_OWN_MAX,
  OPT_STACK_OPP_MAX,
  OPT_DEFAULT_UNIQUE,
  OPT_RULES,
  RULE_GROUPS,
  boardRowMap,
  effectiveObjective,
  qbGlobals,
  listedQbIds,
  lineupsCountNow,
  lineupsNewNow,
} from "./lineup.js?v=75f062520b";
import { seeNewWords } from "./new-lineups.js?v=75f062520b";
import {
  slateKeyOf,
  parsePct,
  parseMaxTotalOwn,
  parseWhole,
  requestCount,
  savedForSlate,
  playerMaxFor,
  playerMinFor,
  lockedIds,
  buildGenerateSettings,
  minRowOut,
  upperOf,
  cashBasisInfo,
  cashSummaryText,
  currentRowById,
} from "./lineup-optimizer.js?v=75f062520b";

export {
  savedLineupCardHtml,
  savedLineupSlotHtml,
  optLineupCardHtml,
  savedLineupPlayers,
  savedLineupFigures,
  shownSavedLineups,
  pickOptions,
  cardIsSaved,
  lineupTotalsOf,
  optNotesHtml,
  bendsLineHtml,
} from "./look-lineups.js?v=75f062520b";
export { DELETE_QUESTION, REPLACE_QUESTION };

// --------------------------------------------------------------------------------------------------------
// Render
// --------------------------------------------------------------------------------------------------------

/** How many player rows the page draws now: 70, and 70 more each time he nears the end; back to 70 when the filters or the sort change. */
const POOL_STEP = 70;
let poolDraw = { key: "", n: POOL_STEP };
function poolRowsDrawn() {
  const { filters, sort } = store.get();
  const key = JSON.stringify([filters, sort]);
  if (poolDraw.key !== key) poolDraw = { key, n: POOL_STEP };
  return poolDraw.n;
}
export const drawMorePoolRows = () => {
  poolDraw.n += POOL_STEP;
};

/** The tab's markup: the work area (the pool and the Optimizer panel) or, on the Lineups tab, the lineups screen. `#pool-top` (the sticky filter bar) is put into the empty slot after the draw (lineup.js). */
export function panelHtml() {
  const board = store.get().board;
  // rowById is an id lookup over the WHOLE board on purpose: the nine slots and the saved cards must still find a player not on the second slate on screen (D57).
  const rowById = new Map((board?.rows ?? []).map((r) => [String(r.id), r]));
  paletteForRows(rowById, activeSlateRows(board)); // Team rows fix, 2026-10-17: the cards' palette is the active slate's teams, fixed here once per render
  const poolHtml = rightColumnHtml(activeSlateRows(board), rowById, { limit: poolRowsDrawn() }); // drawn first: it says whether the click's message sits in a pool row (A14)
  // Both tabs are in the one mount; app.js's lineups-only class shows one of them (look.css).
  const { countRow, settings } =
    opt.mode === "cash" ? cashSettingsHtml(rowById, board) : gppSettingsHtml(rowById, board);
  // Build sits beside Lineups to make at the top of the panel, then the working lineup and Save; the Build settings fold comes last, as Showdown's does, so the lineup's nine seats and totals fit a laptop's screen.
  return `
    <div class="work">
      <section class="pool"><div data-fbar-slot></div>${poolHtml}</section>
      <aside class="opt${openSetops.has("phone-panel") ? " phone-open" : ""}" id="opt-panel">
        ${phoneToggleHtml()}
        ${panelHeadHtml()}
        <div class="topgo">${countRow}${buildRowHtml(board)}</div>
        ${workingLineupHtml(rowById, board)}
        ${fillPanelHtml(board)}
        ${saveRowHtml()}
        ${buildStatusHtml(poolMessageShown())}
        ${settings}
      </aside>
    </div>
    ${lineupsScreenHtml(rowById)}`;
}

/** A phone's one line for the panel, closed by default so the player list comes first (look.css hides it on a wider screen): what is in the lineup, and that Build is inside. */
function phoneToggleHtml() {
  const open = openSetops.has("phone-panel");
  const filled = state.slots.filter(Boolean).length;
  return `<button type="button" class="opt-phone-toggle" data-setop="phone-panel" aria-expanded="${open}">${open ? "Close the Optimizer" : `Open the Optimizer · ${filled} of ${LINEUP_SLOTS.length} seats filled · Build here`}<span>${open ? "▾" : "▸"}</span></button>`;
}

/** The panel's title and the GPP | Cash switch (lineup-settings.js, the one copy the Showdown panel draws too); a refused Build's sentence beside them. */
const panelHeadHtml = () => sharedPanelHead(opt.mode, { error: opt.error, errorTone: opt.errorTone });

// ---- the settings ----

// The Build settings fold (NBA's "Build settings ▸", Adam 11-16) and the QB stacks fold inside it (Adam 12:27 PM 11-16): folded by default, and each one's open or closed is remembered in this browser under its own key.
// Every storage read and write is in try/catch, so it works with storage blocked.
export const FOLD_KEY = "build-settings";
export const FOLD_STORAGE_KEY = "nfldfs.buildSettingsOpen";
export const QB_FOLD_KEY = "qb-stacks";
export const QB_FOLD_STORAGE_KEY = "nfldfs.qbStacksOpen";
// Every other block's open or closed is remembered the same way (Adam 12:04 AM 12-25); a fold is a view choice, never a setting.
const BLOCK_KEYS = [
  "var",
  "stack",
  "rules",
  "team-game",
  "lineup-rules",
  "own-rules",
  "caps",
  "cash-team",
  "cash-avoid",
  "lineups-sort", // the Lineups tab's Sort and Mode, folded on a phone (lineup-sort.js sortFoldHtml)
];
const REMEMBERED = Object.freeze({
  [FOLD_KEY]: FOLD_STORAGE_KEY,
  [QB_FOLD_KEY]: QB_FOLD_STORAGE_KEY,
  ...Object.fromEntries(BLOCK_KEYS.map((key) => [key, `nfldfs.fold.${key}`])),
});
const foldStore = () => {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}; // reading the property itself can throw when storage is blocked
function readFoldOpen(storageKey) {
  try {
    return foldStore()?.getItem(storageKey) === "1";
  } catch {
    return false;
  } // unreadable storage: folded
}
function saveFoldOpen(storageKey, open) {
  try {
    foldStore()?.setItem(storageKey, open ? "1" : "0");
  } catch {
    /* storage blocked or full: the fold works for this page view, it is just not remembered */
  }
}
class SetopSet extends Set {
  add(key) {
    const had = this.has(key);
    super.add(key);
    if (REMEMBERED[key] && !had) saveFoldOpen(REMEMBERED[key], true);
    return this;
  }
  delete(key) {
    const had = super.delete(key);
    if (REMEMBERED[key] && had) saveFoldOpen(REMEMBERED[key], false);
    return had;
  }
}
export const openSetops = new SetopSet(); // which of the panel's collapsed settings groups are open; remembered in this browser, the phone's panel line apart
for (const [key, storageKey] of Object.entries(REMEMBERED))
  if (readFoldOpen(storageKey)) Set.prototype.add.call(openSetops, key);

/** The Build settings fold: one row ("Build settings ▸") over everything a Build rarely needs changed; `bodyHtml` is drawn always, hidden while folded (its ids and wiring stay in the page).
 *  `set`: what is switched on inside, said on the folded line. */
const foldHtml = (bodyHtml, set = []) => {
  const open = openSetops.has(FOLD_KEY);
  const said = set.filter(Boolean).join(" · ") || "nothing set";
  return `<button type="button" class="setop setop-fold" data-setop="${FOLD_KEY}" aria-expanded="${open}">Build settings<span>${open ? "▾" : "▸"}</span>${open ? "" : `<em>${escapeHtml(said)}</em>`}</button><div class="foldb"${open ? "" : " hidden"}>${bodyHtml}</div>`;
};

/** `words` unless it is the fold line's way of saying nothing is set. */
const unlessNone = (words) => (words && !/^(none|none on|no limit)$/i.test(words) ? words : "");

const setopHtml = (key, label, summary, bodyHtml) =>
  `<button type="button" class="setop" data-setop="${key}" aria-expanded="${openSetops.has(key)}">${escapeHtml(label)}<em>${escapeHtml(summary)}</em><span>${openSetops.has(key) ? "▾" : "▸"}</span></button><div class="setopb"${openSetops.has(key) ? "" : " hidden"}>${bodyHtml}</div>`;

const selectHtml = (id, label, values, current, text = (v) => String(v)) =>
  `<select id="${id}" class="opt-input" aria-label="${escapeHtml(label)}">${values.map((v) => `<option value="${escapeHtml(String(v))}"${String(current) === String(v) ? " selected" : ""}>${escapeHtml(text(v))}</option>`).join("")}</select>`;
const upTo = (max) => Array.from({ length: max + 1 }, (_, i) => i);
const plural = (n, word) => `${n} ${word}${Number(n) === 1 ? "" : "s"}`;

/** "QB + 1 teammate or more · 0 opponents or more", the Stack group's closed line (D73: an unticked number is exact). */
export function stackSummary(o = opt) {
  // "0 or more" sets nothing, so it is not described
  const side = (n, more, word) =>
    Number(n) === 0 && more !== false ? "" : `${plural(n, word)}${more === false ? " exactly" : " or more"}`;
  const parts = [side(o.stackOwn, o.stackOwnOrMore, "teammate"), side(o.stackOpp, o.stackOppOrMore, "opponent")];
  const said = parts.filter(Boolean).join(" · ");
  return said ? `QB + ${said}` : "none";
}

function capsSummary(board) {
  const caps = OPT_POSITIONS.map((pos) => [pos, parsePct(opt.maxExp[pos])])
    .filter(([, n]) => typeof n === "number" && Number.isFinite(n))
    .map(([pos, n]) => `${pos} ${n}%`);
  const avoided = activeSlateGames(board).filter((g) => opt.avoid.has(String(g.id ?? g))).length;
  const parts = [...caps, opt.spreadDst ? "spread defenses" : "", avoided ? `${avoided} avoided` : ""].filter(Boolean);
  return parts.length ? parts.join(" · ") : "none";
}

/** The QB stacks heading's count (Adam 2026-11-16: its own always-open section, under the caps row): the custom stacks the build sends, or "none". */
function qbStacksSummary(board, lockedList) {
  const custom = Object.keys(
    qbStacksPayload(opt.qb.entries, boardRowMap(board), listedQbIds(activeSlateRows(board)), null, lockedList),
  ).length;
  return custom ? plural(custom, "custom QB stack") : "none";
}

const heldLineHtml = (html) => `<div class="hint2 opt-lockinfo" id="opt-lockinfo" title="${html}">${html}</div>`;

function gppSettingsHtml(rowById, board) {
  const games = activeSlateGames(board);
  const lockedList = lockedIds(state.slots, state.locks);
  const countInput = numberBoxHtml(
    `type="number" min="1" max="${OPT_MAX_COUNT}" id="opt-count" value="${escapeHtml(opt.count)}" aria-label="How many lineups"`,
    countNote(opt.count, OPT_MAX_COUNT),
    "opt-unit-note",
  );
  const uniqueInput = numberBoxHtml(
    `type="number" min="1" max="${OPT_MAX_UNIQUE}" id="opt-min-unique" value="${escapeHtml(opt.minUnique)}" aria-label="Minimum unique players between lineups"`,
    `Maximum ${OPT_MAX_UNIQUE}`,
    "opt-unit-note",
  );
  // R88 Max total own (NBA parity batch 6): GPP only, blank is none; a box that is not a percent from 0 to 900 is marked and blocks Build.
  const ownBad = Number.isNaN(parseMaxTotalOwn(opt.maxTotalOwn, LINEUP_SLOTS.length));
  const ownInput = `<input type="text" inputmode="decimal" maxlength="6" id="opt-max-total-own" class="opt-input${ownBad ? " invalid" : ""}" value="${escapeHtml(opt.maxTotalOwn ?? "")}" placeholder="none" aria-label="Max total own percent" />`;
  // NBA's way: "Lineups to make" stays in sight above the fold; Min unique, Max total own and Objective go inside it. Max per team is the
  // Apply-all box of the Team and game limits grid (Adam 2:07 PM 12-24), so it is one control, not two.
  const countRow = `<div class="cntrow"><label title="Each keeps the men in your slots, locked or not">Lineups to make${countInput}</label></div>`;
  // The Fast build (Adam 2:25 PM 12-26): Exact (the default) or Fast, beside Objective; what each does is on the label's hover, a tap on a tablet.
  const speedSelect = selectHtml(
    "opt-build-speed",
    "Exact or fast build",
    ["exact", "fast"],
    opt.fast ? "fast" : "exact",
    (v) => (v === "fast" ? "Fast" : "Exact"),
  );
  const row1 = `<div class="set4 set3">
      <label title="Between any two lineups, maximum ${OPT_MAX_UNIQUE}">Min unique players${uniqueInput}</label>
      <label title="Every lineup's ownership summed, at most this percent (0 to ${LINEUP_SLOTS.length * 100}); blank is none">Max total own${ownInput}</label>
      <label title="The lineups are built by projection">Objective<input value="Projection" readonly tabindex="-1" /></label>
      <label class="tap-tip" title="${escapeHtml(FAST_BUILD_TITLE)}">Build${speedSelect}</label>
    </div>`;
  const defaultsLive = stackDefaultsApply(board);
  const stackBody = `<div class="opt-stack-rows${defaultsLive ? "" : " opt-row-inert"}"${defaultsLive ? "" : ` title="${STACK_INERT_TITLE}" aria-label="${STACK_INERT_TITLE}"`}>${settingRowHtml("Teammates", `${selectHtml("opt-stack-own", "Teammates to stack with the quarterback", upTo(OPT_STACK_OWN_MAX), opt.stackOwn)}${switchCheckboxHtml("opt-stack-own-more", opt.stackOwnOrMore, "or more", "exactly")}`)}${settingRowHtml("Opponents", `${selectHtml("opt-stack-opp", "Opponents to stack with the quarterback", upTo(OPT_STACK_OPP_MAX), opt.stackOpp)}${switchCheckboxHtml("opt-stack-opp-more", opt.stackOppOrMore, "or more", "exactly")}`)}</div>`;
  const ruleRows = ruleRowsHtml(opt.rules, RULE_GROUPS.build);
  const capRow = `<div class="opt-subtitle">Max %</div><div class="opt-cap-row">${OPT_POSITIONS.map((pos) => `<label class="opt-cap"><span class="opt-cap-pos">${pos}</span>${numberBoxHtml(`type="text" inputmode="decimal" class="opt-input opt-input-pct" data-opt-exp="${pos}" value="${escapeHtml(opt.maxExp[pos])}" placeholder="no cap" aria-label="${pos} maximum exposure percent"`, "%")}</label>`).join("")}</div>`;
  const spreadRow = settingRowHtml(
    "Spread defenses",
    switchButtonHtml(opt.spreadDst, "Spread defenses", `data-action="opt-spread-dst"`),
    SPREAD_HINT,
  );
  const avoidRow = games.length ? settingChipsRowHtml("Avoid game", avoidChipsHtml(games, opt.avoid)) : "";
  const qbRows = listedQbs(activeSlateRows(board), lockedList);
  // Each quarterback's players open right under his own row, never below the whole list.
  const qbBody = qbRows.length
    ? qbRows
        .map(
          (qb) =>
            qbListHtml([qb], opt.qb, lockedList) +
            qbPanelsHtml(
              [qb],
              opt.qb,
              qbGlobals(),
              activeSlateRows(board),
              OPT_STACK_OWN_MAX,
              OPT_STACK_OPP_MAX,
              lockedList,
            ),
        )
        .join("")
    : qbListHtml([], opt.qb, lockedList);
  // GPP variance per position (Adam 2026-11-11): one compact row under the four boxes, blank by default; a box that is not a percent is marked and blocks Build.
  const varianceRow = `<div class="opt-var-line">${varianceRowHtml(opt.variancePos, CLASSIC_VARIANCE_POSITIONS, "data-opt-var")}</div>`;
  // Adam 2026-11-16: the QB stacks are their own section under the caps row; since 12:27 PM it folds on its own (default folded, remembered), and its count stays on the heading.
  const qbOpen = openSetops.has(QB_FOLD_KEY);
  const qbSection = `<button type="button" class="setop" id="opt-qb-stacks" data-setop="${QB_FOLD_KEY}" aria-expanded="${qbOpen}">QB stacks<em>${escapeHtml(qbStacksSummary(board, lockedList))}</em><span>${qbOpen ? "▾" : "▸"}</span></button><div class="setopb"${qbOpen ? "" : " hidden"}>${qbBody}</div>`;
  // Items 8 and 9 (Adam 2026-11-16): NBA's way, two more fold rows with a chip line each; the closed line says the rules in force, so nothing hides while folded.
  const countRules = opt.countRules ?? [];
  const parts = slateParts(activeSlateRows(board), games);
  // Adam 2:13 PM 12-24: the group limits and if-then rules under the grid; their count joins the section's closed line. Names come from the whole board, so a rule's man on another slate keeps his name.
  const people = playerView(activeSlateRows(board));
  const allNames = playerView(board?.rows ?? []);
  const ruleList = lineupRulesHtml(
    opt.lineupRules ?? [],
    { parts, players: people.players, nameOf: allNames.nameOf, teamOf: allNames.teamOf, qbOf: people.qbOf },
    opt.lineupRulesDropped ?? 0,
  );
  const ruleWords = lineupRulesSummary(opt.lineupRules ?? [], opt.lineupRulesDropped ?? 0);
  const limitsWords = limitsSummary(countRules, parts, opt.maxPerTeam, opt.countRulesDropped);
  // Adam 11-16: the "N in the lineup: names" line is gone from the main view (the box below it says the same, and nothing reads it).
  return {
    countRow,
    settings: foldHtml(
      `${row1}
    ${setopHtml("var", "Variance %", varianceLine(opt.variancePos), varianceRow)}
    ${setopHtml("stack", "Stack", stackSummary(), stackBody)}
    ${setopHtml("rules", "Rules", activeRuleNames(), ruleRows)}
    ${setopHtml("team-game", "Team limits", limitsWords, limitsBodyHtml(countRules, parts, opt.maxPerTeam))}
    ${setopHtml("lineup-rules", "Lineup rules", ruleWords || "none", `<div class="opt-rule-list" data-rule-list>${ruleList}</div>`)}
    ${setopHtml("own-rules", "Ownership rules", summaryText(countRules, parts, true, opt.countRulesDropped), ownBodyHtml(countRules))}
    ${setopHtml("caps", "Caps, spread DST, avoid games", capsSummary(board), `${capRow}${spreadRow}${avoidRow}`)}
    ${qbSection}`,
      [
        Number(opt.minUnique) > 1 ? `min unique ${opt.minUnique}` : "",
        String(opt.maxTotalOwn ?? "").trim() ? `max total own ${String(opt.maxTotalOwn).trim()}%` : "",
        opt.fast ? "fast build" : "",
        unlessNone(varianceLine(opt.variancePos)) && `variance ${varianceLine(opt.variancePos)}`,
        defaultsLive ? unlessNone(stackSummary()) : "",
        unlessNone(activeRuleNames()),
        unlessNone(limitsWords) && `team limits ${limitsWords}`,
        unlessNone(ruleWords),
        unlessNone(summaryText(countRules, parts, true, opt.countRulesDropped)),
        unlessNone(capsSummary(board)),
        unlessNone(qbStacksSummary(board, lockedList)),
      ],
    ),
  };
}

/** The Variance % fold's closed line: "QB 5 · WR 15", or "none". */
export const varianceLine = (boxes) =>
  varianceFoldSummary(CLASSIC_VARIANCE_POSITIONS.map((pos) => [pos, boxes?.[pos]]));

const activeRuleNames = () =>
  OPT_RULES.filter((r) => RULE_GROUPS.build.includes(r.key) && ruleOn(opt.rules, r.key))
    .map((r) => r.label)
    .join(" · ") || "none on";

// Walkthrough friction (PROJECT.md Part 4 item 5): a median build does not read typed projections (it reads TwoGun's median, which the thumbs scale); said on the Build by line's hover or tap.
export const CASH_TYPED_WORDS = "Median build: typed projections not used, thumbs are.";

function cashSettingsHtml(rowById, board) {
  const basis = cashBasisInfo(board);
  const games = activeSlateGames(board);
  const held = heldSplit(rowById);
  const teamSelect = selectHtml("opt-cash-max-team", "Max per team", MAX_TEAM_OPTIONS, opt.cash.maxPerTeam, (v) =>
    v === "" ? "No limit" : v,
  );
  const avoidBody = games.length
    ? settingChipsRowHtml("Avoid game", avoidChipsHtml(games, new Set(opt.cash.avoid)))
    : "";
  const avoided = games.filter((g) => opt.cash.avoid.includes(String(g.id ?? g))).length;
  return {
    countRow: `<div class="cntrow"><label title="The best first, then the next best">Lineups to make${numberBoxHtml(`type="number" min="1" max="${OPT_MAX_COUNT}" id="opt-cash-count" value="${escapeHtml(opt.cash.count)}" aria-label="How many lineups"`, countNote(opt.cash.count, OPT_MAX_COUNT), "opt-unit-note")}</label></div>`,
    settings: `${basis.blocked ? `<div class="hint2 opt-warn">${escapeHtml(basis.text)}</div>` : ""}${foldHtml(
      `<div class="set2">${setopHtml("cash-team", "Max per team", opt.cash.maxPerTeam === "" ? "no limit" : opt.cash.maxPerTeam, settingRowHtml("Max per team", teamSelect, "Every team, the quarterback's included"))}${setopHtml("cash-avoid", "Avoid games", avoided ? `${avoided} avoided` : "none", avoidBody)}</div>
    ${basis.blocked || basis.basis === "proj" ? "" : `<div class="hint2 tap-tip" title="${escapeHtml(CASH_TYPED_WORDS)}">Build by <span class="cash-basis">${escapeHtml(basis.text)}</span></div>`}
    ${heldLineHtml(cashHeadLine(held.padlocked, [], held.inLineup))}`,
      [opt.cash.maxPerTeam === "" ? "" : `max per team ${opt.cash.maxPerTeam}`, avoided ? `${avoided} avoided` : ""],
    )}`,
  };
}

// ---- the working lineup ----

const SLOT_REMOVE_TITLE = "Click to remove";

function workRowHtml(slotName, i, rowById, palette) {
  const s = state.slots[i];
  const remove = `data-action="slot-remove" data-slot="${i}" tabindex="0" title="${SLOT_REMOVE_TITLE}" aria-label="${SLOT_REMOVE_TITLE}"`;
  if (!s) return lookEmptyRowHtml(slotName, "Empty", { attrs: `data-slot-index="${i}"` });
  const row = rowById.get(String(s.id)); // 🔵 finding 2: a slot whose id no longer has a row shows a marker instead of guessing at stale figures
  if (!row) return lookEmptyRowHtml(slotName, "Not on this slate", { attrs: `data-slot-index="${i}" ${remove}` });
  const locked = state.locks.has(String(row.id));
  return lookRowHtml(workMan(row), {
    slot: slotName,
    kind: "work",
    locked,
    palette,
    ctl: padlockHtml(row.id, locked),
    attrs: `data-slot-index="${i}" ${remove}`,
  });
}

/** NBA parity batch 7 (coordinator revision 3): NBA's working row carries the tip time beside the matchup ("TEAM vs OPP · 7:00pm"); ours reads the kickoff from the salary file's games, a dash with its reason when it has none. */
function workMan(row) {
  return {
    ...lookMan(row, row),
    tip: gameStamp({ kickoffIso: kickoffLookup(store.get().board)(row.gameId), nowMs: Date.now() }),
  };
}

/** The one working-lineup row of `row` in `slotName` (the name lineup.js and the tests know it by). */
export function slotPlayerHtml(row, _tags = [], slotName = "", palette = null) {
  return lookRowHtml(workMan(row), {
    slot: slotName,
    kind: "work",
    locked: state.locks.has(String(row.id)),
    palette,
    ctl: padlockHtml(row.id, state.locks.has(String(row.id))),
  });
}

function workingLineupHtml(rowById, board) {
  const palette = paletteForRows(rowById);
  const men = state.slots.filter(Boolean).map((s) => {
    const r = rowById.get(String(s.id));
    return r ? { salary: r.salary, proj: r.proj, own: r.own } : {};
  });
  const filled = state.slots.filter(Boolean).length;
  const locked = state.slots.filter((s) => s && state.locks.has(String(s.id))).length;
  const clear = anchorHtml(
    `<button type="button" id="lineup-clear-all-btn" class="clr">Clear lineup</button>`,
    state.confirm === "clear" ? confirmHtml(CLEAR_QUESTION, { data: "clear" }) : "",
    { align: "swap" },
  );
  const rows = LINEUP_SLOTS.map((name, i) => workRowHtml(name, i, rowById, palette)).join("");
  return `<div class="lu wk">
      <div class="luh"><span>${opt.mode === "cash" ? "Cash" : "GPP"} lineup · ${filled} of ${LINEUP_SLOTS.length} seats filled</span><span class="luhr">${locked} locked${clear}</span></div>
      ${workHeadHtml()}
      ${rows}
      ${totalsHtml(men, board, filled)}
      ${fillAskHtml(board)}
    </div>`;
}

/** What the tablet's lineup strip shows (lineup-strip.js): the nine seats, salary left and projection, the totals line's own figures. */
export function stripData() {
  const board = store.get().board;
  const rowById = new Map((board?.rows ?? []).map((r) => [String(r.id), r]));
  const chips = LINEUP_SLOTS.map((slot, i) => {
    const s = state.slots[i];
    return { slot, key: i, name: s ? (rowById.get(String(s.id))?.name ?? "gone") : null };
  });
  const men = state.slots.filter(Boolean).map((s) => rowById.get(String(s.id)) ?? {});
  const t = board ? lookTotals(men, { cap: SALARY_CAP, seats: LINEUP_SLOTS.length }) : null;
  return { chips, left: t?.left ?? null, proj: men.length ? (t?.proj ?? null) : null };
}

/** The working lineup's one totals line (the approved look): Salary left, Per open slot, Salary used, Proj, Value, Own at card-footer size; a figure a man lacks is a dash, never zero. Then the GPP popularity read. */
function totalsHtml(men, board, filled) {
  const t = board
    ? lookTotals(men, { cap: SALARY_CAP, seats: LINEUP_SLOTS.length })
    : { used: null, left: null, proj: null, own: null, value: null, perOpen: null, over: false, fillPct: 0 };
  const why = board
    ? filled
      ? "a man in this lineup has no figure or is no longer on this slate"
      : "no man in this lineup yet"
    : "the board has not loaded";
  const basis = readBasisFor(board);
  const read =
    opt.mode === "cash"
      ? null
      : contrarianRead(
          state.slots.filter(Boolean).map((s) => {
            const r = store.get().board?.rows?.find((x) => String(x.id) === String(s.id));
            return contrarianMan(r, "a man not on this slate", ownFor(r, basis));
          }),
          basis,
        );
  const readLine = read?.ok ? contrarianHtml(read) : ""; // C2: nothing until the lineup can be read (all nine men in)
  const perOpenText = perSpotText(t.left, LINEUP_SLOTS.length - filled) ?? ""; // Adam 2026-10-18: salary per remaining spot; "" when full or over
  return `${lookCapHtml(t, { cap: SALARY_CAP, why, perOpen: t.perOpen !== null ? money(t.perOpen) : null, perOpenTitle: perOpenText })}${readLine ? `<div class="lt-read">${readLine}</div>` : ""}`;
}

// ---- Build, Save, the open-Lineups link ----

/** The working lineup's name box and Save (Copy when a saved lineup is loaded). Optimizer standard A13: a loaded lineup updates in place. */
export function saveControlsHtml({ loaded, hasAnySlot, saving, saveName }) {
  const off = !hasAnySlot || saving ? " disabled" : "";
  const btn = (id, label, title = "") =>
    `<button type="button" id="${id}" class="ol lineup-build-btn"${title ? ` title="${title}"` : ""}${off}>${saving && id === "lineup-save-btn" ? "Saving…" : label}</button>`;
  return `<label class="savebox">${loaded ? "Name" : "Save as"}<input type="text" id="lineup-save-name" class="lineup-save-name-input" placeholder="Name (optional)" value="${escapeHtml(saveName)}" /></label>${loaded ? `${btn("lineup-save-btn", "Save lineup", "Save your changes to the loaded lineup")}${btn("lineup-save-new-btn", "Copy", "Save as a new lineup and keep this one")}` : btn("lineup-save-btn", "Save lineup")}`;
}

function buildRowHtml(board) {
  const showing = opt.generating && opt.buildingShown; // a build under a second shows nothing (lineup-stop.js)
  const busy = showing || opt.saving || (opt.mode === "cash" && cashBasisInfo(board).blocked);
  const cash = opt.mode === "cash";
  const count = requestCount(cash ? opt.cash.count : opt.count);
  const goWords = goWordsFor(cash, count);
  const built = opt.results?.lineups.length ?? 0;
  const justBuilt = justBuiltNow(); // C1: one control after a Build, under the button pressed
  const formError = opt.formError
    ? statusLineHtml(opt.formError, TONE_WARN, "opt-form-error opt-form-error-footer")
    : ""; // 🔵 d842f0b: a refusal from Build shows where Build was pressed
  return `<div class="act">
      ${formError}
      <div class="gorun${buildingRowClass({ showing, below: opt.buildingBelow })}">
        <span class="gomsg opt-summary" title="${escapeHtml(optSummaryText(board))}"></span>${"" /* item 7 (G64, lead 3:10 PM 11-11): the summary repeated the Stack and Rules rows above; it is the hover only */}
        ${buildingHtml({ showing, canStop: opt.canStop, stopId: "opt-stop-btn", stopping: opt.stopping, stopError: opt.stopError })}
        <button type="button" id="opt-go-btn" class="go opt-go"${busy ? " disabled" : ""}>${goLabelHtml({ showing, idle: goWords })}</button>
      </div>
      ${justBuilt ? `<button type="button" class="seelu" data-action="opt-open-lineups">${openWords(built)}</button>` : ""}
    </div>`;
}

const justBuiltNow = () => Boolean(opt.doneNote && !opt.generating && opt.results);

/** The words of the button to the Lineups tab: the unseen lineups while there are any, else all `n` of them. */
function openWords(n) {
  const fresh = lineupsNewNow();
  if (fresh) return seeNewWords(fresh);
  return n ? `Show ${n} lineup${n === 1 ? "" : "s"}` : "Open Lineups";
}

/** Under the working lineup: the name box, Save, and the way to the Lineups tab. */
function saveRowHtml() {
  const loaded = state.loadedId != null && state.savedLineups.some((l) => l.id === state.loadedId);
  const n = lineupsCountNow();
  return `<div class="act"><div class="two">${saveControlsHtml({ loaded, hasAnySlot: state.slots.every(Boolean), saving: state.saving, saveName: state.saveName })}${justBuiltNow() ? "" : `<button type="button" class="ol" data-action="opt-open-lineups">${openWords(n)}</button>`}</div></div>`;
}

// Standard A14: what a click on a pool row says (addError) is drawn beside that row; it comes here only when no row of the pool on screen carries it (`addInRow`). Save's messages have no clicked row, so they stay here; red only for a failure.
function buildStatusHtml(addInRow = false) {
  const parts = [];
  if (state.memoryNote) parts.push(statusLineHtml(state.memoryNote, TONE_NOTICE)); // A9: a remembered lineup that lost men says who (neutral: nothing the app did wrong)
  if (state.addError && !addInRow) parts.push(statusLineHtml(state.addError, state.addTone ?? TONE_WARN));
  if (state.saveError) parts.push(statusLineHtml(state.saveError, state.saveTone));
  else if (state.saveConfirm) parts.push(statusLineHtml(state.saveConfirm, TONE_NOTICE));
  return parts.length ? `<div class="act-status">${parts.join("")}</div>` : "";
}

// --------------------------------------------------------------------------------------------------------
// The panel's small pieces and the settings text (kept here: lineup.js and the tests import them)
// --------------------------------------------------------------------------------------------------------

/** `notes` (optional): {ruleKey: {text, warn}}, a line under that rule's row (ChatGPT wish k: the starred-QB count). */
export function ruleRowsHtml(rules, keys = OPT_RULES.map((r) => r.key), notes = {}) {
  return OPT_RULES.filter((r) => keys.includes(r.key))
    .map((r) =>
      settingRowHtml(
        r.label,
        switchButtonHtml(ruleOn(rules, r.key), r.label, `data-action="opt-rule" data-key="${escapeHtml(r.key)}"`),
        notes?.[r.key]?.text ?? "",
        notes?.[r.key]?.warn ? "opt-warn" : "",
      ),
    )
    .join("");
}

export function avoidChipsHtml(games, avoid) {
  return (games ?? [])
    .map((g) => {
      const id = String(g.id ?? g);
      const on = avoid?.has(id);
      const teams = id
        .split("@")
        .map((t) => `${teamLogoHtml(t, "opt-tlogo", 16)}${escapeHtml(t)}`)
        .join(" @ ");
      return `<button type="button" class="chip opt-chip opt-avoid-chip${on ? " active" : ""}" data-action="opt-avoid" data-game="${escapeHtml(id)}" aria-pressed="${on ? "true" : "false"}">${teams}</button>`;
    })
    .join("");
}

/** How many quarterbacks "starred QBs only" leaves in the pool (ChatGPT wish k, Adam 2026-10-17): the slate's QBs that are starred and not otherwise kept out (excluded, out, no projection, avoided game), by the same test as the Min % checks (minRowOut). `pool` = {excludes (Set), avoid (Set)}. */
export function starredQbQualifiers(rows, pool) {
  return (rows ?? []).filter((r) => upperOf(r?.pos) === "QB" && !minRowOut(r, r.id, { ...pool, starredQbOnly: true }))
    .length;
}

/** Adam 2026-10-18 1:50 AM: the ids of the QBs a build can pick, for "do the Default stack rows still apply". A locked QB is the only usable one; otherwise every slate QB the same minRowOut test leaves in the pool, with "starred QBs only" as the rule is set. Per-lineup bends are ignored here: a bent lineup names its bend on its card (D73), so the grey state need not track them (🔵 2026-10-18). */
export function usableQbIds(rows, pool, starredOnly, lockedIdList) {
  const locked = new Set((lockedIdList ?? []).map(String));
  const qbs = (rows ?? []).filter((r) => upperOf(r?.pos) === "QB");
  const lockedQbs = qbs.filter((r) => locked.has(String(r.id)));
  if (lockedQbs.length) return lockedQbs.map((r) => String(r.id));
  return qbs
    .filter((r) => !minRowOut(r, r.id, { ...pool, starredQbOnly: Boolean(starredOnly) }))
    .map((r) => String(r.id));
}

/** The line under the "starred QBs only" rule: "3 starred QBs qualify". At 0 it warns (nothing can be built) unless a QB is locked, which the build uses instead. */
export function starredQbNote(count, lockedQb) {
  const words = `${count} starred QB${count === 1 ? "" : "s"} ${count === 1 ? "qualifies" : "qualify"}`;
  if (count > 0) return { text: words, warn: false };
  return lockedQb
    ? { text: `${words}; the locked QB is used`, warn: false }
    : { text: `${words}: star one or lock one`, warn: true };
}

export function lockedNames(rowById) {
  return lockedIds(state.slots, state.locks)
    .map((id) => rowById.get(id))
    .filter(Boolean);
}

/** D3 (round 3 fixes): the men a Build holds, said as they are: clicked into the lineup (held, no padlock) and padlocked. A padlock counts only as locked, a clicked-in man only as in the lineup, so the two counts add up to what the Build keeps. */
export function heldSplit(rowById) {
  const held = lockedNames(rowById);
  const isPadlocked = (r) => state.locks.has(String(r.id));
  return { inLineup: held.filter((r) => !isPadlocked(r)), padlocked: held.filter(isPadlocked) };
}

/** The pool the starred-QB count is taken over (ChatGPT wish k): excluded and avoided QBs fall out. */
function starredQbPool() {
  return { excludes: state.excludes, avoid: new Set([...opt.avoid].map((g) => String(g).toUpperCase())) };
}

export const STACK_INERT_TITLE = "Every QB in play has his own numbers, so these do not apply";
// 🔵 2026-10-18: only the entries the build sends count (listed QBs, as qbStacksPayload); an unstarred QB keeps his saved entry but is built under the defaults.
export const stackDefaultsApply = (board) => {
  const rows = activeSlateRows(board);
  const listed = listedQbIds(rows);
  const sent = Object.fromEntries(Object.entries(opt.qb.entries).filter(([id]) => listed.has(id)));
  return defaultsApply(
    usableQbIds(rows, starredQbPool(), ruleOn(opt.rules, "starredQbOnly"), lockedIds(state.slots, state.locks)),
    sent,
  );
};

/** ChatGPT wish i, Adam 2026-10-17: the one-line summary of the settings in effect, beside Build, from the same `opt` the controls edit; count and unique as the request parses them, the objective as the build will use it. */
export function optSummaryText(board) {
  if (opt.mode === "cash") return cashSummaryText(board); // Cash mode job 3b
  const rows = activeSlateRows(board);
  const lockedQb = lockedNames(currentRowById()).some((r) => upperOf(r.pos) === "QB");
  const qualifiers = ruleOn(opt.rules, "starredQbOnly") ? starredQbQualifiers(rows, starredQbPool()) : null;
  const qbOwnCount = Object.keys(
    qbStacksPayload(opt.qb.entries, boardRowMap(board), listedQbIds(rows), null, lockedIds(state.slots, state.locks)),
  ).length;
  // 🔵 2026-10-17: the percents parsed by parsePct as buildGenerateSettings does (a blank or invalid box is null), and the players with a Max % or Min % box counted from the request's own maps, for the players still in this slate's pool.
  const maxExp = Object.fromEntries(
    OPT_POSITIONS.map((pos) => {
      const p = parsePct(opt.maxExp[pos]);
      return [pos, Number.isNaN(p) ? null : p];
    }),
  );
  const slateKey = slateKeyOf(board);
  const poolIds = new Set(rows.map((r) => String(r.id)));
  const inPool = (map) => Object.fromEntries(Object.entries(map).filter(([id]) => poolIds.has(id)));
  const caps = buildGenerateSettings({
    playerMax: inPool(playerMaxFor(slateKey)),
    playerMin: inPool(playerMinFor(slateKey)),
  });
  const playerCapCount = new Set([
    ...Object.keys(caps.playerMaxExposure ?? {}),
    ...Object.keys(caps.playerMinExposure ?? {}),
  ]).size;
  const variance = variancePosSettings(opt.variancePos, CLASSIC_VARIANCE_POSITIONS); // as buildGenerateSettings sends it
  const ownLimit = parseMaxTotalOwn(opt.maxTotalOwn, LINEUP_SLOTS.length); // R88: named only when it will be sent
  const shown = {
    ...opt,
    maxExp,
    maxTotalOwn: ownLimit === null || Number.isNaN(ownLimit) ? null : ownLimit,
    count: requestCount(opt.count),
    minUnique: parseWhole(opt.minUnique, 1, OPT_MAX_UNIQUE, OPT_DEFAULT_UNIQUE),
    objective: effectiveObjective(opt.objective),
    varianceText: variance ? varianceSummary(variance) : "",
    countText: [
      requestText(splitLive(opt.countRules ?? [], slateParts(rows, activeSlateGames(board))).live),
      lineupRulesRequestText(usableLineupRules(opt.lineupRules ?? []).live),
    ]
      .filter(Boolean)
      .join(", "),
  };
  return activeRulesSummary(shown, {
    games: activeSlateGames(board),
    starredQbCount: qualifiers === 0 && lockedQb ? null : qualifiers,
    qbOwnCount,
    playerCapCount,
  });
}

/** What the filter bar's Starred QBs only chip shows (ChatGPT wish k, Adam 2026-10-17: with the rule on, a line counts the QBs that qualify): {hidden (cash builds have no such rule), on, note: {text, warn}}; the note is null while the rule is off. */
export function starredQbChipView(board) {
  const on = ruleOn(opt.rules, "starredQbOnly");
  const lockedQb = lockedNames(currentRowById()).some((r) => upperOf(r.pos) === "QB");
  return {
    hidden: opt.mode === "cash",
    on,
    note: on ? starredQbNote(starredQbQualifiers(activeSlateRows(board), starredQbPool()), lockedQb) : null,
  };
}

/** The saved lineups of the slate on screen (D57 slate key, savedForSlate), of the mode on screen unless `mode` says another (cash mode job 3b: null = both, for names that must stay unique across modes). */
export function savedOfActiveSlate(mode = opt.mode) {
  const board = store.get().board;
  const slateIds = new Set(activeSlateRows(board).map((r) => String(r.id)));
  return savedForSlate(state.savedLineups, slateKeyOf(board), slateIds, mode);
}

/** Whether the board is in TwoGun mode and carries medians: the only case the Median sort is offered for a GPP list or a saved list. */
export const boardMediansForSort = () =>
  isTwoGunMode(store.get().board) && boardHasMedians(activeSlateRows(store.get().board));

// The pool (the Optimizer's one player table, C9 and C10 of the optimizer standard) is lineup-pool.js's; every name this file exported for it is still exported from here.
export {
  setPoolCallbacks,
  poolStarClick,
  poolPickerFor,
  poolPickerNow,
  rightColumnHtml,
  CLASSIC_POOL_PICK_SKIP,
  classicPickAction,
  poolColumnSetup,
  poolColumnKeys,
} from "./lineup-pool.js?v=75f062520b";
