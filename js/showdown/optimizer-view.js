// The Showdown Optimizer's markup (Adam 2026-10-19, sketch A: one screen under the Showdown Optimizer tab, GPP | Cash): the
// heading and the two settings boxes, the Make row, the generated cards with their meter strip, the Captain and FLEX exposure
// tables, and each pool row's Min % / Max % boxes and lock / In / exclude buttons. Markup only, from
// the classic Optimizer's own helpers and classes (public/js/lineup.js optimizerControlsHtml, cashControlsHtml,
// optimizerFooterHtml, newLineupsTabHtml, optLineupCardHtml, rightRowHtml); optimizer.js owns the state and the requests.
import { escapeHtml, dec1 } from "../format.js?v=dde66aa315";
import { buildingHtml, goLabelHtml, buildingRowClass, BUILDING_LABEL } from "../lineup-stop.js?v=dde66aa315";
import { statusLineHtml } from "../row-message.js?v=dde66aa315"; // A14: red only for an error
import { panelHeadHtml, numberBoxHtml, countNote, FAST_BUILD_TITLE, fullLineupText } from "../lineup-settings.js?v=dde66aa315";
import { cashMedianText, unusedCapText, builtInTextCash } from "../lineup-cash.js?v=dde66aa315";
import { seeNewWords } from "../new-lineups.js?v=dde66aa315";
import { lineupTotals, lineupTotalsHtml } from "../lineup-totals.js?v=dde66aa315"; // A11
import { BUILD_FINISHED, SHOW_RESULTS } from "../build-notice.js?v=dde66aa315"; // A15: the words beside the Build button after a build
import { sdCardRowHtml, sdGoneTag, sdBannerHtml, SD_LOOK_ROWS } from "./card-rows.js?v=dde66aa315"; // NBA parity batch 2 items 5 and 6: classic's card row
import { lookHeadRowHtml } from "../look-row.js?v=dde66aa315"; // the cards' Sal / Proj / Own title row, classic's
import { optExposureHtml, seatEntries, withWithoutMen } from "../lineup-exposure.js?v=dde66aa315"; // A10: the one exposure table
import { optNotesHtml, parseMaxTotalOwn } from "../lineup.js?v=dde66aa315";
import { showdownPalette } from "./lineup-look.js?v=dde66aa315";
import { posPillHtml } from "./table.js?v=dde66aa315"; // 👁 2026-10-22: the exposure rows wear the lists' coloured position pill, not the grey classic chip
import { copiesText, gapText, scaleColour, noUniquenessText, sourceLineText, playerFigures } from "./lineup-meter.js?v=dde66aa315";
import { whenText } from "./figures-label.js?v=dde66aa315";
import { poolValue } from "./pool.js?v=dde66aa315"; // NBA parity batch 2 item 2: the pool's Val, the exposure table's Value
import { likelyFactText } from "./likely-copies.js?v=dde66aa315";
import { keyFigHtml, copiesLabel, offBestText, offBestPctText } from "./meter-face.js?v=dde66aa315"; // the key figures the meter shows, on the card strip too
import { calcSentence, modelNote, isEstimate, estimateTitle, estimateLabelHtml } from "./field-explain.js?v=dde66aa315"; // the field model's words (D82)
import {
  OBJECTIVES,
  TEAM_MAX_TOP,
  boardTeams,
  teamBoxText,
  teamBoxBad,
  teamLimitProblem,
  MAX_COUNT,
  MAX_UNIQUE,
  effectiveObjective,
  boardHasTg,
  cashBasisText,
  statusLineText,
  isLocked,
  manLocked,
  isIncluded,
  excludeState,
  exposureTables,
  sdPlayersOf,
  sdPersonsOf,
  isNo,
  parseGppWithin,
  parseGppCopies,
} from "./optimizer-state.js?v=dde66aa315";
import { noButtonHtml } from "./no-picks.js?v=dde66aa315"; // NBA parity batch 2 item 1: classic's NO button
import { filterLineups } from "../lineup-filter.js?v=dde66aa315";
import { LOCK_SVG, rowIconButtonHtml } from "../row-controls.js?v=dde66aa315"; // round 3: Lock, In and Exclude are the same small buttons in classic and Showdown
import { confirmHtml, REPLACE_QUESTION } from "../confirm-inline.js?v=dde66aa315"; // A13, C11: Load on a result card asks before replacing unsaved slots
import { crossedNoteHtml } from "../limit-cross.js?v=dde66aa315"; // item 18
import { refusalNoteHtml } from "../limit-box.js?v=dde66aa315"; // A3: a refused Min % / Max % text is drawn beside its box until the next press
import { varianceRowHtml, SHOWDOWN_VARIANCE_POSITIONS } from "../variance-pos.js?v=dde66aa315"; // the Variance % row, classic's too
import {
  stacksHtml,
  foldHtml,
  settingsFoldHtml,
  settingsSummary,
  teamLimitsSummary,
  varianceFoldSummary,
  stacksSummary,
} from "./stacks-view.js?v=dde66aa315"; // the Stacks block (Adam 8:25 PM 12-24), GPP and Cash, and the panel's folds
import { lineupRulesSummary } from "../lineup-if-rules.js?v=dde66aa315";
import { teamLogoHtml } from "../player-row.js?v=dde66aa315";
import { rulesHtml } from "./rules-view.js?v=dde66aa315"; // the group limits and if-then rules (Adam 8:22 PM 12-24), GPP and Cash
import { boostParts } from "../look-lineups.js?v=dde66aa315"; // classic's card words for a raise or cut, one copy

// Classic's words (lineup-view.js NO_MATCH_TEXT) for a filter no lineup passes.
export const NO_MATCH_TEXT = "No lineups here have all of the chosen players."; // the saved section's too (optimizer.js optimizerSavedFilter)

// The pool's own position chips are gone (2026-10-26, as classic's step 4): the filter bar above the builder (view.js) filters the pool.
const OBJECTIVE_TITLE = {
  proj: "Build the lineups with the highest total projection",
  median: "Build the lineups with the highest total of TwoGun's medians",
};
const OBJECTIVE_WORD = { proj: "projection", median: "median" };

// ---------- the heading and the settings ----------

/** Projection | Median, the classic panel's segment (`.seg`, look.css). Drawn only on a board whose rows carry TwoGun's medians (bandBoxesHtml), where Median is a real second choice;
 *  the pressed one is effectiveObjective's. */
export function objectiveChipsHtml(picked, board) {
  const active = effectiveObjective(picked, board);
  const buttons = OBJECTIVES.map((o) => {
    const on = o.value === active;
    return `<button type="button" class="${on ? "on" : ""}" data-sd-objective="${o.value}" aria-pressed="${on}" title="${escapeHtml(OBJECTIVE_TITLE[o.value])}">${escapeHtml(o.label)}</button>`;
  }).join("");
  return `<div class="seg opt-chips" role="group" aria-label="Build by">${buttons}</div>`;
}

/** The Variance % row (GPP tab only; the showdown's one setting, optimizer-state.js): a small box per position, QB RB WR TE DST K, each a percent from 0 to 100
 *  (decimals allowed; blank or 0 is none), blank by default; a box that is not a percent is marked and blocks Build. `variancePos` = {QB: text, ...}. The classic's row (`.opt-var-line`). */
export function sdVarianceRowHtml(variancePos) {
  return `<div class="opt-var-line" id="sd-opt-var">${varianceRowHtml(variancePos, SHOWDOWN_VARIANCE_POSITIONS, "data-sd-var")}</div>`;
}

/** The GPP build mode row (GPP tab only; Adam 12-24), under the Variance % row and in its look: an Off | On segment and, while
 *  on, the two dials: Within % of best and Max copies (blank is no limit). A dial that is not a number it can use is marked and
 *  blocks Build (optimizer-state.js gppModeProblem). `ms`: the GPP mode state. */
export function sdGppRowHtml(ms) {
  const on = ms?.gppOn === true;
  const seg = ["off", "on"]
    .map((v) => {
      const pressed = (v === "on") === on;
      return `<button type="button" class="${pressed ? "on" : ""}" data-sd-gpp-mode="${v}" aria-pressed="${pressed}">${v === "on" ? "On" : "Off"}</button>`;
    })
    .join("");
  const box = (id, field, label, bad, title, placeholder) =>
    `<label class="opt-var-cell tap-tip" title="${escapeHtml(title)}"><span class="opt-var-pos">${label}</span><input type="text" inputmode="decimal" maxlength="5" id="${id}" class="opt-input opt-var-input${bad ? " invalid" : ""}" value="${escapeHtml(ms?.[field] ?? "")}" placeholder="${placeholder}" aria-label="${label}" /></label>`;
  const dials = on
    ? `<span class="opt-var-boxes">${box("sd-opt-gpp-within", "gppWithin", "Max % below best", Number.isNaN(parseGppWithin(ms.gppWithin)), "Every lineup's projection is at least this close to the best lineup's, in percent", "")}${box("sd-opt-gpp-copies", "gppCopies", "Max copies in 100,000", Number.isNaN(parseGppCopies(ms.gppCopies)), "Every lineup has at most this many estimated copies in the field (the lineup meter's figure): other entries in a 100,000 field likely holding the same lineup; blank is no limit", "none")}</span>`
    : ""; // one group, so the two dials wrap under the switch together
  const about =
    "Lineups in the shapes the tracked players build in games of this total, each the best of its shape that passes both dials";
  return `<div class="opt-var-line sd-gpp-line" id="sd-opt-gpp"><div class="opt-var-row" title="${about}"><span class="opt-var-label tap-tip" title="${about}">Tracked players' shapes</span><div class="seg opt-chips" role="group" aria-label="Tracked players' shapes">${seg}</div>${dials}</div></div>`;
}

/** The Build row (GPP tab only; Adam 2:25 PM 12-26), in the shapes row's look: an Exact | Fast segment; what each does is the label's hover, a
 *  tap on a tablet. `ms`: the GPP mode state. */
export function sdFastRowHtml(ms) {
  const fast = ms?.fast === true;
  const seg = ["exact", "fast"]
    .map((v) => {
      const pressed = (v === "fast") === fast;
      return `<button type="button" class="${pressed ? "on" : ""}" data-sd-fast="${v}" aria-pressed="${pressed}">${v === "fast" ? "Fast" : "Exact"}</button>`;
    })
    .join("");
  return `<div class="opt-var-line sd-fast-line" id="sd-opt-fast"><div class="opt-var-row"><span class="opt-var-label tap-tip" title="${escapeHtml(FAST_BUILD_TITLE)}">Build</span><div class="seg opt-chips" role="group" aria-label="Exact or fast build">${seg}</div></div></div>`;
}

/**
 * The team limits grid (Adam 2:07 PM 12-24, the classic grid's look: lineup-count-rules.js limitsBodyHtml, rules.css): one line
 * per team of the loaded board, its Min box and its Max box (blank Min is 0, blank Max is five, DraftKings' rule), under the
 * settings row at the panel's full width. A box that is not a number it can use is marked; the reason the limits cannot be built
 * (optimizer-state.js teamLimitProblem) is the plain line under the grid, and it blocks Build. `ms`: the mode state.
 */
export function teamLimitsHtml(ms, board) {
  const teams = boardTeams(board);
  if (!teams.length) return "";
  const box = (t, which) => {
    const text = teamBoxText(ms, t, which);
    const words = `${t} ${which === "min" ? "minimum" : "maximum"}`;
    return `<input class="tgl-box${teamBoxBad(text, which) ? " invalid" : ""}" data-sd-team="${escapeHtml(t)}" data-sd-team-op="${which}" inputmode="numeric" maxlength="1" autocomplete="off" placeholder="${which === "min" ? "0" : String(TEAM_MAX_TOP)}" value="${escapeHtml(text)}" aria-label="${escapeHtml(words)}" />`;
  };
  const head = `<span class="sd-tl-title"></span><span class="sd-tl-head">Min</span><span class="sd-tl-head">Max</span>`;
  const lines = teams
    .map(
      (t) =>
        `<span class="tgl-team">${teamLogoHtml(t, "opt-tlogo", 16)}${escapeHtml(t)}</span>${box(t, "min")}${box(t, "max")}`,
    )
    .join("");
  const problem = teamLimitProblem(ms, board);
  const msg = `<div class="ovmsg tgl-msg" id="sd-opt-team-msg">${problem ? escapeHtml(problem) : ""}</div>`;
  return `<div class="sd-tl" id="sd-opt-teams"><div class="sd-tl-grid">${head}${lines}</div>${msg}</div>`;
}

/**
 * The Showdown panel has no rule rows: a Showdown has no stack, position cap, spread-defense or custom rule to set, and the Captain's 1.5x and the one-man-from-each-team rule are known and implicit
 * (Adam 7:29 PM 11-29; the two rows reading none removed on his word, 8:04 PM 11-29).
 * The Optimizer panel in its three pieces, the classic panel's (lineup-view.js panelHtml): the head (title and the GPP | Cash switch), the settings (one row of four boxes, the Variance % row, the held-men line) and the
 * Build row (`goRowHtml`, inside the panel's `.act`); lineup.js puts the working lineup between the settings and the Build row. `v` = {mode, ms, board, error, formError}.
 */

/** The head: the panel's title and switch (lineup-settings.js panelHeadHtml, the classic's) and a blocked Make's sentence. Its own element, #sd-opt-head. */
export function bandHeadHtml(v) {
  return `<div class="sd-opt-head" id="sd-opt-head">${panelHeadHtml(v.mode, { error: v.error, errorTone: v.errorTone ?? "error" })}${v.formError && v.formError !== fullLineupText(6) ? statusLineHtml(v.formError, "warn", "opt-form-error") : ""}</div>`;
}

/** Lineups to make, at the top of the panel beside the Build button (tester F34). Its own element, #sd-opt-count-row. */
export function countRowHtml(v) {
  const countBox = numberBoxHtml(
    `type="number" min="1" max="${MAX_COUNT}" id="sd-opt-count" value="${escapeHtml(v.ms.count)}" aria-label="How many lineups"`,
    countNote(v.ms.count, MAX_COUNT),
    "opt-unit-note",
  );
  return `<div class="cntrow" id="sd-opt-count-row"><label title="${v.mode === "cash" ? "The best first, then the next best" : "Around the pool's locks and includes"}">Lineups to make${countBox}</label></div>`;
}

/** The settings under the working lineup (the classic's `.set4` row): Min unique players, Max total own (GPP, R88) and Build by, then the team limits grid, the Variance % row and the held-men line. The Cash tab leaves the GPP-only pieces
 *  out (no Variance row), so its panel is shorter than GPP's (2026-11-13, over A15's same-height rule). Its own element, #sd-opt-panel. */
export function bandBoxesHtml(v) {
  const cash = v.mode === "cash";
  const status = statusLineText(v.ms, v.board, v.seated ?? []);
  // The included / locked line is one line: a long list is cut with an ellipsis and its full text is the hover (A15). optimizer.js refreshLines rewrites it in place; with nothing held it is empty and takes no room (classic's).
  const lockLine = `<div class="hint2 opt-lockinfo" id="sd-opt-lockinfo" title="${escapeHtml(status)}">${escapeHtml(status)}</div>`;
  const hasMedians = boardHasTg(v.board, "median");
  // Cash builds by the board's own reading (board.mode.cashMode): TwoGun's median while TwoGun is this game's only ticked projection source; GPP offers Median only on a board whose rows carry TwoGun's medians (A13, A21).
  const cashMode = v.board?.mode?.cashMode;
  const buildBy = cash
    ? cashMode === "twogun"
      ? `<span class="cash-basis" title="Fixed in cash: TwoGun is this game's only projection source">${escapeHtml(cashBasisText(cashMode))}</span>`
      : `<input value="Projection" readonly tabindex="-1" />`
    : hasMedians
      ? objectiveChipsHtml(v.ms.objective, v.board)
      : `<input value="Projection" readonly tabindex="-1" />`;
  const uniqueBox = numberBoxHtml(
    `type="number" min="1" max="${MAX_UNIQUE}" id="sd-opt-min-unique" value="${escapeHtml(v.ms.minUnique)}" aria-label="Minimum unique players between lineups"`,
    `Maximum ${MAX_UNIQUE}`,
    "opt-unit-note",
  );
  // R88 Max total own (NBA parity batch 6): GPP only, blank is none; a box that is not a percent from 0 to 600 is marked and blocks Build.
  const ownBox = cash
    ? ""
    : `<input type="text" inputmode="decimal" maxlength="6" id="sd-opt-max-total-own" class="opt-input${Number.isNaN(parseMaxTotalOwn(v.ms.maxTotalOwn, MAX_UNIQUE)) ? " invalid" : ""}" value="${escapeHtml(v.ms.maxTotalOwn ?? "")}" placeholder="none" aria-label="Max total own percent" />`;
  // The team limits replaced the Max per team box (Adam 2:07 PM 12-24): their grid takes the full-width row under these settings.
  const row = `<div class="set4${cash ? " set2" : " set5"}">
      ${cash ? "" : `<label title="Between any two lineups, maximum ${MAX_UNIQUE}">Min unique players${uniqueBox}</label>`}
      ${cash ? "" : `<label title="Every lineup's ownership summed, each man at his seat's figure, at most this percent (0 to ${MAX_UNIQUE * 100}); blank is none">Max total own${ownBox}</label>`}
      <div class="setc">Build by${buildBy}</div>
    </div>`;
  const teams = teamLimitsHtml(v.ms, v.board);
  const variance = cash ? "" : sdVarianceRowHtml(v.variancePos); // Cash has no Variance row and takes no height (2026-11-13)
  const gppRow = cash ? "" : sdGppRowHtml(v.ms); // the GPP build mode, GPP only
  const fastRow = cash ? "" : sdFastRowHtml(v.ms); // Exact or Fast, GPP only: a Cash build is always exact
  const stacks = stacksSummary(v.ms.stacks);
  const rules = rulesSummary(v.ms);
  const said = settingsSummary(v.ms, v.mode, {
    team: teams ? teamWords(v) : "",
    variance: varianceWords(v),
    stacks,
    rules,
  });
  const body = `${row}${teamFold(v, teams)}${variance ? varianceFold(v, variance) : ""}${gppRow}${fastRow}${foldHtml("stacks", "Stacks", stacks, stacksHtml(v.ms))}${foldHtml("rules", "Rules", rules, rulesHtml(v.ms, v.board, v.mode))}`;
  return `<div class="sd-opt-panel" id="sd-opt-panel">${settingsFoldHtml(said, body)}${lockLine}</div>`;
}

const teamWords = (v) =>
  teamLimitsSummary(
    boardTeams(v.board).map((team) => ({
      team,
      min: teamBoxText(v.ms, team, "min"),
      max: teamBoxText(v.ms, team, "max"),
    })),
  );
const varianceWords = (v) => varianceFoldSummary(SHOWDOWN_VARIANCE_POSITIONS.map((pos) => [pos, v.variancePos?.[pos]]));

const teamFold = (v, teams) => (teams ? foldHtml("team", "Team limits", teamWords(v), teams) : "");

const varianceFold = (v, row) => foldHtml("variance", "Variance %", varianceWords(v), row);

/** The Rules line: classic's count of them ("2", "2 (1 off)") and any it could not read; "none" with none. */
const rulesSummary = (ms) =>
  lineupRulesSummary(ms.rules, ms.rulesDropped ?? 0).replace(/^(\d+) rules?/, "$1") || "none";

/** The one Build button's words: "Building..." while out (D15), else `words`, which is "Build" when none is given, as classic's. */
export function goLabel(generating, words = "Build") {
  return generating ? BUILDING_LABEL : words;
}

/** The Build row (classic's `.gorun`, inside the panel's `.act`; lineup.js adds the Save row after it): the summary (its hover only) and the full-width button; not sticky since A15 (round 5). `done`: a build has ended and its
 *  batch is on screen, so `Build finished.` and the link to it sit under the button. `words`: the button's idle words. */
export function goRowHtml({
  summary,
  words,
  generating: showing,
  busy,
  formError,
  canStop = false,
  below = false,
  stopping = false,
  stopError = "",
  done = false,
  built = 0,
  fresh = 0,
  replaces = 0,
}) {
  // After a build, one button under Build (Adam 12-24, iPad: three lines said the same thing) that opens the lineups on the Lineups tab.
  const doneRow =
    done && !showing
      ? `<div class="opt-done sd-done-row" role="status">${built > 0 ? "" : `<span>${BUILD_FINISHED}</span>`}<button type="button" class="seelu sd-show-results" data-action="sd-open-lineups">${fresh ? seeNewWords(fresh) : built > 0 ? `Show ${built} lineup${built === 1 ? "" : "s"}` : SHOW_RESULTS}</button></div>`
      : "";
  return `
    <div class="sd-opt-go">
      ${formError ? statusLineHtml(formError, "warn", "opt-form-error-footer") : ""}
      <div class="gorun${buildingRowClass({ showing, below })}">
        <span class="gomsg opt-summary" id="sd-opt-summary" title="${escapeHtml(summary)}"></span>${"" /* item 7 (G64): the summary repeats the boxes above; the hover only */}
        ${buildingHtml({ showing, canStop, stopId: "sd-opt-stop-btn", stopping, stopError })}
        <button type="button" id="sd-opt-go-btn" class="go opt-go"${busy ? " disabled" : ""}>${goLabelHtml({ showing, idle: goLabel(false, words), busy: goLabel(true) })}</button>
      </div>
      ${replaces > 0 ? `<div class="hint2 sd-replaces">Replaces ${replaces} unsaved</div>` : ""}
      ${doneRow}
    </div>`;
}

// ---------- the cards ----------

const finite = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** A GPP card's meter strip, from the lineup's own meter as the server measured it (nothing computed here): two key figures, the
 *  expected copies per field (in the meter's colour; how many other entries most likely hold it on hover) and the points off the best
 *  possible projection (the percent on hover). Adam 6:39 PM 12-24: the numbers big, tiny labels, no words around them. */
export function cardMeterHtml(meter) {
  if (!meter || typeof meter !== "object") return "";
  const none = noUniquenessText(meter);
  const offBest = offBestPctText(meter.gapPct) ?? offBestText(meter.gapPts); // Adam 9:34 PM 12-24: percent off best; points on hover
  const gapPart =
    offBest === null
      ? ""
      : keyFigHtml("sd-kf-off", escapeHtml(offBest), "off top proj", {
          title: gapText(meter.gapPts, meter.gapPct) ?? "",
        });
  // 🔵 866b0ce B5: a man TwoGun's board has no row for counts 0% (Q8) and his card row reads "(0% own)", so the strip names him.
  const off = offBoardText(meter);
  const offPart = off ? `<span class="sd-card-offboard">${escapeHtml(off)}</span>` : "";
  if (none) return `<div class="sd-card-meter"><span>${escapeHtml(none)}</span>${gapPart}${offPart}</div>`;
  const u = meter.uniqueness;
  // The hover is the field line and, from the field model (D82), the calculation sentence.
  const head = finite(u.field) === null ? "" : `Expected copies in a ${u.field.toLocaleString("en-US")}-lineup field`;
  const rest = [calcSentence(u, meter.bestProj), modelNote(u.model)].filter(Boolean).join(" ");
  const likely = likelyFactText(u.copies, u.spread);
  const hover = [head, likely, rest].filter(Boolean).join(". ");
  const copiesPart = keyFigHtml("sd-kf-copies", escapeHtml(copiesText(u.copies)), escapeHtml(copiesLabel(u.field)), {
    title: hover,
    style: `color:${scaleColour(u.copies, u.scale)}`,
  });
  return `<div class="sd-card-meter">${copiesPart}${gapPart}${offPart}</div>`;
}

/** "not on TwoGun's board: A Smith, B Jones" from the lineup's own meter (the server names them only while TwoGun is ticked), else null. */
export function offBoardText(meter) {
  const names = Array.isArray(meter?.ownership?.notOnBoard)
    ? meter.ownership.notOnBoard.filter((n) => typeof n === "string" && n)
    : [];
  return names.length ? `not on TwoGun's board: ${names.join(", ")}` : null;
}

/** The board row behind a slot, with the game's key so the row can name the man's opponent (the card shows the bare code, D80 as amended). */
function rowForSlot(board, personId) {
  const row = (board?.rows ?? []).find((r) => String(r.id) === String(personId));
  const g = board?.game;
  if (!row) return null;
  return row.gameId || !g?.away || !g?.home ? row : { ...row, gameId: `${g.away}@${g.home}` };
}

/**
 * One generated card (classic optLineupCardHtml): "Lineup N" or "Cash N", Save (a disabled "Saved ✓" once saved) and Discard, the
 * Captain row first then the five FLEX, each row the classic card row with the price and points of its spot as the server sent
 * them (the Captain's 1.5x), the totals, and on GPP the meter strip. `o` = {cash, basis, objective, busy, saved, board}.
 */
export function cardHtml(lineup, index, o) {
  const palette = showdownPalette(o.board);
  const slots = lineup.slots ?? [];
  // NBA parity batch 2 items 5 and 6: classic's card row (card-rows.js: the 20px logo before the name, one line), with the man's real position (the slot's own `pos` can be the seat) and the figures of
  // his seat as the server sent them; A11: the one totals block under the last slot, the batch's own extras after it.
  const rows = slots
    .map((s) => {
      const live = rowForSlot(o.board, s.personId ?? s.playerId);
      return sdCardRowHtml(
        {
          id: String(s.personId ?? s.playerId),
          name: s.name,
          pos: s.realPos ?? live?.pos ?? s.pos,
          team: s.team,
          salary: s.salary,
          proj: s.proj,
          own: s.own,
        },
        s.slot,
        { live, palette, tag: sdGoneTag(o.board, live) },
      ); // NBA parity batch 7: the board now says who has since gone Out
    })
    .join("");
  const banner = sdBannerHtml(
    o.board,
    slots.map((s) => ({ name: s.name, live: rowForSlot(o.board, s.personId ?? s.playerId) })),
  );
  const uid = escapeHtml(lineup.uid ?? "");
  const saveBtn = o.saved
    ? `<button type="button" class="saved-lineup-btn opt-saved-btn" disabled>Saved ✓</button>`
    : `<button type="button" class="saved-lineup-btn" data-sd-opt-save="${uid}"${o.busy ? " disabled" : ""}>Save</button>`;
  // One salary on a card: the block's Salary used (the sum of the six rows) is also what the unused-cap chip reads, never the lineup's own `salary` field.
  const figures = lineupTotals(
    slots.map((s) => ({ salary: s.salary, proj: s.proj, own: s.own })),
    { cap: 50000 },
  );
  const unusedText = o.cash ? unusedCapText(figures.used) : "";
  const unused = unusedText
    ? `<span class="cash-unused-chip" title="Salary left under the $50,000 cap">${escapeHtml(unusedText)}</span>`
    : "";
  const median = o.cash
    ? cashMedianText({ ...lineup, players: slots }, o.basis).replace("Median —", "Median not known")
    : o.objective === "median"
      ? finite(lineup?.median) === null
        ? "median not known"
        : `${dec1(lineup.median)} median`
      : "";
  // A rule's raise or cut (Adam 8:22 PM 12-24): the raised total beside the plain Proj, the rules that changed it on its hover, as classic's card shows them.
  const boost = boostParts(lineup);
  const totals = lineupTotalsHtml(figures, {
    cap: 50000,
    extra: [boost?.total ?? "", escapeHtml(median), unused].filter(Boolean).join(" &middot; "),
  });
  // The Replace question takes the button row's own place, so it covers no heading and no button sits where Load was.
  const asking = o.confirm === `load:result:${lineup.uid}`;
  const actions = asking
    ? confirmHtml(REPLACE_QUESTION, { data: `load:result:${lineup.uid}`, noFirst: true })
    : `${saveBtn}
          <button type="button" class="saved-lineup-btn" data-sd-opt-load="${uid}"${o.busy ? " disabled" : ""} title="Put this lineup in the builder's seats">Load</button>
          <button type="button" class="saved-lineup-btn danger" data-sd-opt-discard="${uid}"${o.busy ? " disabled" : ""}>Discard</button>`;
  return `
    <div class="opt-card${o.saved ? " opt-card-saved" : ""}" data-uid="${uid}">
      <div class="opt-card-head">
        <span class="opt-card-title">${o.cash ? "Cash" : "Lineup"} ${index + 1}</span>
        <span class="opt-card-actions${asking ? " lcb-ask" : ""}">
          ${actions}
        </span>
      </div>
      ${banner}<div class="opt-card-players ${SD_LOOK_ROWS}">${lookHeadRowHtml()}${rows}</div>
      ${totals}
      ${o.cash ? "" : cardMeterHtml(lineup.meter)}
      ${o.cash ? "" : cardGppHtml(lineup.gpp)}
    </div>`;
}

/** A GPP build mode card's line (server/lineup/showdown-gpp.js gppLineupFacts): its shape in plain words. Its estimated copies and
 *  percent off best are the meter strip's figures just above, each shown once. "" for a card not built in GPP build mode. */
export function cardGppHtml(gpp) {
  if (!gpp || typeof gpp !== "object" || typeof gpp.words !== "string") return "";
  // Built outside the tracked shapes for Adam's locks or includes (server/lineup/showdown-multi.js gppHeldFallback); the notes say why.
  const outside = gpp.outside ? `<span>outside the tracked shapes</span>` : "";
  return `<div class="sd-card-meter sd-card-gpp"><span>${escapeHtml(gpp.words)}</span>${outside}</div>`;
}

// ---------- the batch ----------

/** The words a batch is labelled with (classic builtInText / builtInTextCash): "20 lineups from the last Build (TwoGun's projections, by
 *  median)" when TwoGun is the game's only projection source (boardMode "twogun"; its ownership may come from other files), else
 *  "this game's sources". */
export function batchHeadText(r, n) {
  if (r.mode === "cash") return builtInTextCash(n, r.basis);
  return `${n} lineup${n === 1 ? "" : "s"} from the last Build (${r.boardMode === "twogun" ? "TwoGun's projections" : "this game's sources"}, by ${OBJECTIVE_WORD[r.objective] ?? "projection"})`;
}

/** The projection and ownership halves the provenance lines read: the meter's halves on GPP (which carry the as-of's kind), else the
 *  answer's projection and ownership, else the board's own build time; null for a half none of those names. */
function provenanceHalves(r) {
  const named = (h) => Boolean(h && (h.source || h.asOf));
  const board = r.boardBuiltAt ? { asOf: r.boardBuiltAt, asOfFrom: "board built" } : null;
  const proj = [r.meter?.projection?.posted ? r.meter.projection : null, r.projection, board].find(named) ?? null;
  const own =
    [
      r.meter?.ownership?.posted ? r.meter.ownership : null,
      r.ownership?.status === "posted" || (r.ownership && !("status" in r.ownership)) ? r.ownership : null,
      board,
    ].find(named) ?? null;
  return { proj, own };
}

/** The clock time of an as-of ("7:15 PM"), else the as-of as the page writes it; null when missing. */
function clockOf(half) {
  const when = whenText(half?.asOf);
  if (when === null) return null;
  const m = /\d{1,2}:\d{2}\s*[AP]M/i.exec(when);
  return m ? m[0] : when;
}

/** The Lineups tab's short source line for a build (Adam 12-24): its source and time, "TwoGun · 7:15 PM"; the ownership half is
 *  added only when its source or time differs ("TwoGun · 7:15 PM · Ownership: RotoGrinders · 6:40 PM"). The full line stays on the
 *  hover (provenanceText). "" when neither half is named. */
export function provenanceShort(r) {
  const { proj, own } = provenanceHalves(r);
  const label = (name) => (typeof name === "string" && name ? name : "this game's sources");
  const part = (half, name) => [label(name), clockOf(half) ?? "time missing"].join(" · ");
  const p = proj ? part(proj, r.names?.projection) : null;
  const o = own ? part(own, r.names?.ownership) : null;
  if (p && o && o !== p) return `${p} · Ownership: ${o}`;
  return p ?? (o ? `Ownership: ${o}` : "");
}

/** The source and as-of of the batch's figures (every figure carries its source): "Projections: TwoGun, Oct 19, 6:07 PM ·
 *  Ownership: TwoGun, ...": the meter's halves on GPP (which carry the as-of's kind), else the answer's projection and ownership
 *  (board.figures), else the board's own build time; each half named as the board names it at Make (r.names, figures-label.js halfName). */
export function provenanceText(r) {
  const { proj, own } = provenanceHalves(r);
  return [
    proj ? sourceLineText(proj, r.names?.projection, "Projections") : null,
    own ? sourceLineText(own, r.names?.ownership, "Ownership") : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** The full source names behind the provenance line, for its hover. */
export function provenanceTitle(r) {
  const names = [
    r.meter?.projection?.source ?? r.projection?.source,
    r.meter?.ownership?.source ?? r.ownership?.source,
  ].filter((s) => typeof s === "string" && s.trim());
  return [...new Set(names)].join("; ");
}

/** The one exposure table of the cards on screen (A10, lineup-exposure.js optExposureHtml, kind "seats"): a man is one row with a `CPT` column and a `FLEX` column, counted apart and never summed, and a `Seat`
 *  filter. Each seat's figure carries its role-aware key ("cpt:<person>", "flex:<person>"): the key of its Min / Max mark and, when `pick` is given (D77), of the Filter button that filters by him in that
 *  seat. `pick` = {isChosen(key), isWithout(key), without (the `w/o` men's person keys, each kept in the list), names (key to name)}. `expState`: {col, dir, filter}. `of`: the number of lineups in the batch when only some are shown (the filter is on), for the subtitle; null otherwise. `noun`: "new" for
 *  the batch, "saved" for the saved lineups (lineup-saved.js), the word before "lineup" in that subtitle. */
export function exposureHtml(lineups, board, expState, marks, pick = null, of = null, noun = "new") {
  const held = seatEntries(exposureTables(lineups), (person) => rowForSlot(board, person));
  const entries = withWithoutMen(
    held,
    pick?.without,
    (e) => e.id,
    (key) => {
      const row = rowForSlot(board, key);
      const name = row?.name ?? pick.names?.[key] ?? key;
      return { ...row, id: key, name, own: row?.ownFlex ?? null, ownCpt: row?.ownCpt ?? null, cpt: null, flex: null };
    },
  ).map((e) => seatFigures(e, expState?.filter === "CPT"));
  const n = lineups.length;
  const lead =
    of === null
      ? `${n} ${noun} lineup${n === 1 ? "" : "s"}`
      : `${n} of ${of} ${noun} lineup${of === 1 ? "" : "s"}, filtered`;
  // The Lineups tab's table covers one build and says so in a few words, no sentence (Adam's iPad walk of 12-24, tester's D22): its CPT and FLEX columns show the seats apart.
  const subtitle = noun === "built" ? (of === null ? `${n} in this build` : `${n} of ${of} in this build`) : lead;
  return optExposureHtml(entries, expState, "seats", pick, marks, {
    title: "Exposure",
    subtitle,
    posHtml: posPillHtml, // Adam 2026-10-22: the lists' coloured position pill
  });
}

/**
 * NBA parity batch 2 item 2 (rules repo 1:17 PM 11-29): an exposure entry with classic's Salary, Proj and Value as the pool shows them: his FLEX price and projection, or
 * with the Seat filter on CPT his Captain price and 1.5x projection (`figSeat` "cpt", drawn gold); Value is the pool's (poolValue: the same for both seats, both 1.5x).
 * A man the board no longer has keeps a dash with its reason. Pure.
 */
export function seatFigures(e, captain) {
  const has = e?.id != null && (e.salary !== undefined || e.cptSalary !== undefined || e.proj !== undefined); // seatEntries spreads his board row in
  if (!has) return { ...e, salary: null, proj: null, value: null, figSeat: captain ? "cpt" : "flex" };
  const proj = playerFigures(e, captain).proj;
  return {
    ...e,
    salary: (captain ? e.cptSalary : e.salary) ?? null,
    proj: typeof proj === "number" && Number.isFinite(proj) ? proj : null,
    value: poolValue(e),
    figSeat: captain ? "cpt" : "flex",
  };
}

/** The exposure section for a batch under the "only lineups with" filter (D77): the tables recount over the lineups shown, the names
 *  are pick buttons, and the batch's Min / Max marks are left off while the filter hides lineups (classic's rule, they describe
 *  the batch as made). `mustHave` = the chosen role-aware keys; `without` (NBA parity batch 1, rules repo 1:17 PM 11-29) = the Without men's person keys. */
export function exposureSectionHtml(r, board, expState, mustHave, without = []) {
  const chosen = mustHave ?? [];
  const out = without ?? [];
  const filtered = chosen.length > 0 || out.length > 0;
  const shown = filterLineups(r.lineups, chosen, sdPlayersOf, out, sdPersonsOf).map((e) => e.item);
  const whole = r.lineups.length === r.made;
  const marks = whole && !filtered && r.made >= r.marks.asked ? r.marks : null; // a short, trimmed or filtered batch is not marked
  return exposureHtml(
    shown,
    board,
    expState,
    marks,
    { isChosen: (key) => chosen.includes(String(key)), isWithout: (key) => out.includes(String(key)), without: out },
    filtered ? r.lineups.length : null,
  );
}

/**
 * What the Optimizer screen shows where the batch's cards were (Adam 2026-11-05: the cards are on the Lineups tab now; a Build does not move him): one button, `N lineups built: open Lineups`, N the lineups in the
 * newest kept build of this tab's mode; and for a build that made nothing its sentence and the server's notes, since nothing was kept to open. `v` = {results (the tab's last answer), built (N, 0 for none)}.
 */
export function openLineupsHtml(v) {
  const r = v.results;
  const parts = [];
  if (r && r.lineups.length === 0) {
    parts.push(`<div class="opt-sub">No lineups were made.</div>`);
    const prov = provenanceText(r);
    if (prov) parts.push(`<div class="opt-note">${escapeHtml(prov)}</div>`);
    parts.push(optNotesHtml(r.notes));
  }
  if (v.built > 0 && !v.done)
    // while the Build row's own line says it was built (v.done), this button would only repeat it
    parts.push(
      `<div class="two"><button type="button" class="ol sd-open-lineups" data-action="sd-open-lineups">${v.fresh ? seeNewWords(v.fresh) : `Show ${v.built} lineup${v.built === 1 ? "" : "s"}`}</button></div>`,
    ); // classic's `.act .two .ol` button
  return parts.length ? `<div class="act opt-results sd-opt-results" id="sd-opt-results">${parts.join("")}</div>` : "";
}

// ---------- the pool ----------

/** The pool rows a list shows: the rows the lists show today (`shown`: Out men hidden unless Show all players), plus any man locked,
 *  included or excluded (so he can be undone, classic rightColumnHtml's rule), at the chosen position, in board order. */
export function poolRows(all, shown, ms, pos) {
  const marked = new Set([...ms.includes, ...ms.locks, ...ms.excludes, ...(ms.no ?? [])]); // a NO man stays listed so his NO can be undone (classic lineup-pool.js noSet)
  const keep = new Set((shown ?? []).map((r) => String(r.id)));
  return (all ?? []).filter(
    (r) =>
      (keep.has(String(r.id)) || marked.has(String(r.id)) || (r.cptId != null && marked.has(String(r.cptId)))) &&
      (pos === "All" ||
        String(r.pos ?? "")
          .trim()
          .toUpperCase() === pos),
  );
}

/** The selector that finds one Min % / Max % box again in a redrawn pool (limit-box.js keeps a box's text and its refusal by it). */
export const capSelector = (field, id) => `[data-sd-cap="${field}"][data-id="${id}"]`;

/** One row's Min % or Max % box in GPP (`which` "min" or "max"; classic rightRowHtml's cell), for the list's role; "" in Cash. A text the box refused (A3, limit-box.js) shows `Not saved` beside it. */
export function poolCapCell(row, kind, which, ms, mode, parsePct) {
  if (mode !== "gpp") return "";
  const id = String(row.id);
  const cls = which === "min" ? "lineup-min" : "lineup-max";
  const field = `${kind === "cpt" ? "cpt" : "flex"}${which === "min" ? "Min" : "Max"}`;
  const text = ms[field]?.[id] ?? "";
  const bad = Number.isNaN(parsePct(text));
  const seat = kind === "cpt" ? "cpt" : "flex";
  // item 18: the sentence sits under the Max box; a locked man's limits are ignored, so they never clash
  const crossed =
    which === "max" && !manLocked(ms, row) ? crossedNoteHtml(ms[`${seat}Min`]?.[id] ?? "", text, parsePct) : "";
  return `<td class="lim ${cls}-cell"><input type="text" inputmode="decimal" maxlength="5" class="limb ${cls}-input${bad ? " invalid" : ""}" data-sd-cap="${field}" data-id="${escapeHtml(id)}" value="${escapeHtml(text)}" aria-label="${kind === "cpt" ? "Captain" : "FLEX"} ${which === "min" ? "Min %" : "Max %"} for ${escapeHtml(row.name ?? "")}" />${refusalNoteHtml(capSelector(field, id))}${crossed}</td>`;
}

/** The padlock beside a locked man's name (C20: a locked row keeps the tint a seated row has and gets this icon): it names its seat, in the hover (`Locked at Captain`,
 *  `Locked at FLEX`, or both) and, when he is locked as Captain, with a small `CPT` beside the padlock (C21); "" when he is not locked. */
export function poolLockIconHtml(row, ms) {
  const cpt = isLocked(ms, row, "cpt");
  const at = [cpt ? "Captain" : "", isLocked(ms, row, "flex") ? "FLEX" : ""].filter(Boolean);
  if (!at.length) return "";
  return `<span class="sd-lock-ico" title="Locked at ${at.join(" and ")} in every lineup" aria-label="Locked at ${at.join(" and ")}">${LOCK_SVG}${cpt ? `<span class="sd-lock-seat">CPT</span>` : ""}</span>`;
}

/** One row's lock, In or exclude button for a role (`action` "lock", "include" or "exclude"), alone: the one pool (2026-10-26) draws In
 *  once and each role's lock and exclude in that role's own cells. */
export function poolButtonHtml(row, kind, action, ms) {
  const id = escapeHtml(String(row.id));
  const role = kind === "cpt" ? "Captain" : "FLEX";
  const ex = excludeState(ms, row, kind);
  const noCpt = kind === "cpt" && row.cptId == null;
  const attrs = `data-sd-opt="${action}" data-kind="${kind}" data-id="${id}"`;
  if (action === "no") return noButtonHtml(row, isNo(ms, row), attrs); // NBA parity batch 2 item 1
  if (action === "lock") {
    const locked = isLocked(ms, row, kind);
    return rowIconButtonHtml({
      kind: "lock",
      on: locked,
      title: locked ? `Locked at ${role} in every lineup` : `Lock at ${role} in every lineup`,
      attrs,
      disabled: ex.whole || noCpt,
    });
  }
  if (action === "include") {
    const inc = isIncluded(ms, row);
    return rowIconButtonHtml({
      kind: "in",
      on: inc,
      title: inc
        ? "Included: in every lineup at Captain or FLEX, the optimizer picks the role"
        : "Include: in every lineup at Captain or FLEX, the optimizer picks the role",
      attrs,
      disabled: ex.whole,
    });
  }
  const exTitle =
    kind === "cpt"
      ? ex.whole
        ? "Excluded from every lineup (the FLEX exclude)"
        : ex.on
          ? "Excluded as Captain; he can still be FLEX"
          : "Exclude as Captain; he can still be FLEX"
      : ex.on
        ? "Excluded from every lineup"
        : "Exclude from every lineup";
  return rowIconButtonHtml({
    kind: "exclude",
    on: ex.on,
    title: exTitle,
    attrs,
    disabled: (kind === "cpt" && ex.whole) || noCpt,
  });
}

/** The row's look: excluded (dimmed, the classic pool's `excl`). A lock is not a tint (C20): it is the padlock icon beside the name (poolLockIconHtml). */
export function poolRowClass(row, kind, ms) {
  return `${excludeState(ms, row, kind).on ? " excl" : ""}${isNo(ms, row) ? " isno" : ""}`; // NBA parity batch 2 item 1: classic's pink NO row (optimizer-rows.css tr.isno)
}

/** The Locked chip's rule (classic's, lineup-pool.js): a man is locked when he is locked in either seat, excluded when excluded in either; "no": on this mode's NO list;
 *  "included": his In (every lineup, either seat), which keeps an Out man In on the pool's In / Out / All switch (NBA parity batch 5). */
export function poolMarked(row, which, ms) {
  if (which === "no") return isNo(ms, row);
  if (which === "included") return isIncluded(ms, row);
  if (which === "locked") return isLocked(ms, row, "cpt") || isLocked(ms, row, "flex");
  return excludeState(ms, row, "cpt").on || excludeState(ms, row, "flex").on;
}
