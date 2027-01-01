// Cash mode in the Optimizer's engine (cash mode job 1, 2026-10-17; PROJECT.md Part 4 "Cash mode"; Adam's CQ1-CQ5): the
// server picks the basis (TwoGun's median when TwoGun is the only projection source in use, else the projection, never the
// ceiling; the board's mode.cashMode carries that choice, server/rank/select.js modeOf), adds no
// points of any kind, and turns off every stack, the four D55 roster rules, the exposure settings and minimum unique
// players (Adam 2026-10-17; Cash 3b fix round names it as CASH_NOTES does); a per-team cap covers
// every team, the quarterback's included (D76 off). multi.js enters this file only in cash. Pure and browser-safe (D69).
import { rowIsOut } from "../rank/sidelined.js?v=389ab45633";
import {
  resolveVariance,
  varianceIgnoredNotes,
  VARIANCE_CASH_SENTENCE,
  CLASSIC_VARIANCE_POSITIONS,
} from "./sd-variance.js?v=389ab45633"; // pure; GPP-only variance
import { MAX_OWN_CASH_SENTENCE } from "./max-own.js?v=389ab45633"; // pure; R88 Max total own is GPP only

const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** The browser keeps a copy (public/js/lineup-cash.js) that a test compares with this one. */
export const CASH_DEFAULTS = Object.freeze({ count: 5, minUnique: 1, maxPerTeam: null }); // optimizer standard D9: five lineups, as GPP

// Code review of a9455a0, MUST 1: true on a preset, a custom board (TwoGun the only projection source ticked) and the Showdown
// Optimizer's TwoGun figures alike, so it names no header mode and no one control. The browser keeps a copy of this sentence and
// the next one (public/js/lineup-cash.js; tests/cash-ui.test.mjs compares).
export const NO_MEDIAN_SENTENCE =
  "TwoGun is the only projection source in use, but this board carries no TwoGun medians, so a cash lineup cannot be built by median; use another projection source to build by projection.";
// Cash 2b fix, 2026-10-17: promises no remedy (a reload cannot add a Cash basis to a board baked without one); still a refusal.
export const UNKNOWN_MODE_SENTENCE =
  "The board was published without its Cash basis, so a cash lineup's basis cannot be picked.";

export const CASH_NOTES = Object.freeze({
  stacks: "Stack settings do not apply in cash mode.",
  rules: "Roster rules do not apply in cash mode.",
  exposure: "Exposure settings do not apply in cash mode.",
  unique: "Minimum unique players does not apply in cash mode.", // Cash: no minimum unique, Adam 2026-10-17
  basis:
    "In cash mode the server picks the basis: TwoGun's median when TwoGun is the only projection source in use, else the projection.",
});

/** Items 8 and 9 (Adam 2026-11-16): the team, game and ownership rules are GPP only; kept apart from CASH_NOTES, as the variance sentence is. */
export const COUNT_RULES_CASH_SENTENCE = "Team, game and ownership rules do not apply in cash mode.";
/** Adam 2:13 PM 12-24: the group limits and if-then rules (if-rules.js) are GPP only, said the same way. */
export const LINEUP_RULES_CASH_SENTENCE = "Group limits and if-then rules do not apply in cash mode.";

const STACK_KEYS = Object.freeze(["stackOwn", "stackOwnOrMore", "stackOpp", "stackOppOrMore", "qbStacks"]);
const RULE_SETTING_KEYS = Object.freeze(["rules", "allowRbGames"]);
const EXPOSURE_KEYS = Object.freeze(["maxExposure", "playerMaxExposure", "playerMinExposure", "spreadDst"]);
const VARIANCE_KEYS = Object.freeze(["variance", "variancePos"]); // GPP only (sd-variance.js): dropped, with VARIANCE_CASH_SENTENCE
const COUNT_RULE_KEYS = Object.freeze(["countRules"]); // GPP only (count-rules.js): dropped, with COUNT_RULES_CASH_SENTENCE
const MAX_OWN_KEYS = Object.freeze(["maxTotalOwn"]); // GPP only (R88, max-own.js): dropped, with MAX_OWN_CASH_SENTENCE
const LINEUP_RULE_KEYS = Object.freeze(["lineupRules"]); // GPP only (if-rules.js): dropped, with LINEUP_RULES_CASH_SENTENCE
const RULES_OFF = Object.freeze({
  starredQbOnly: false,
  noSameTeamRbs: false,
  noSameGameRbs: false,
  noDstVsOwnPlayers: false,
});

/** TwoGun's published median for a board row, or null; 0 for an out row that has one (out = projection 0 and median 0, Adam). */
export function medianOf(row) {
  const median = num(row && row.tg && row.tg.median);
  return median !== null && rowIsOut(row) ? 0 : median;
}

/** Adam CQ4, CQ5: a TwoGun Cash basis (board.mode.cashMode "twogun", or Showdown's Figures switch) with no median on any row is refused, never built by projection. */
export function cashBasis(rows, boardMode) {
  if (boardMode === "current") return { basis: "proj" };
  if (boardMode !== "twogun") return { fatal: UNKNOWN_MODE_SENTENCE }; // Cash mode job 2b, 2026-10-17: never a silent projection build
  return Array.isArray(rows) && rows.some((row) => medianOf(row) !== null)
    ? { basis: "median" }
    : { fatal: NO_MEDIAN_SENTENCE };
}

/** Sent: not absent, null, or an empty object or list. Exported for showdown-cash.js (one copy). */
export function carried(value) {
  if (value === undefined || value === null) return false;
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === "object") return Object.values(value).some((v) => v !== undefined);
  return true;
}

// No weather lean in Cash on purpose: game totals already carry the weather. Point it out to Adam instead.
/** `_cash` marks the patched settings: normaliseSettings accepts the internal "median" objective only from here. Each
 *  note appears once, only when the request carried that setting. */
export function cashEngineSettings(settings, rows, boardMode) {
  const s = settings && typeof settings === "object" ? settings : {};
  const basis = cashBasis(rows, boardMode);
  if (basis.fatal) return { settings: null, notes: [], fatal: basis.fatal };
  const notes = [];
  const given = (keys) => keys.some((k) => carried(s[k]));
  const legacyStack = s.rules && typeof s.rules === "object" && carried(s.rules.qbStack);
  const ruleKeys =
    s.rules && typeof s.rules === "object"
      ? Object.keys(s.rules).filter((k) => k !== "qbStack" && s.rules[k] !== undefined)
      : [];
  if (given(STACK_KEYS) || legacyStack) notes.push(CASH_NOTES.stacks);
  if (ruleKeys.length || carried(s.allowRbGames)) notes.push(CASH_NOTES.rules);
  if (given(EXPOSURE_KEYS)) notes.push(CASH_NOTES.exposure);
  if (s.minUnique !== undefined && s.minUnique !== null) notes.push(CASH_NOTES.unique);
  if (given(COUNT_RULE_KEYS)) notes.push(COUNT_RULES_CASH_SENTENCE);
  if (given(LINEUP_RULE_KEYS)) notes.push(LINEUP_RULES_CASH_SENTENCE);
  if (given(MAX_OWN_KEYS)) notes.push(MAX_OWN_CASH_SENTENCE);
  if (s.objective !== undefined && s.objective !== null) notes.push(CASH_NOTES.basis);
  // Anything but off (every percent blank or 0) is said, a value the route would refuse included (G62).
  if (resolveVariance(s, CLASSIC_VARIANCE_POSITIONS) || varianceIgnoredNotes(s, CLASSIC_VARIANCE_POSITIONS).length)
    notes.push(VARIANCE_CASH_SENTENCE);
  const out = { ...s };
  for (const k of [
    ...STACK_KEYS,
    ...RULE_SETTING_KEYS,
    ...EXPOSURE_KEYS,
    ...VARIANCE_KEYS,
    ...COUNT_RULE_KEYS,
    ...LINEUP_RULE_KEYS,
    ...MAX_OWN_KEYS,
  ])
    delete out[k];
  Object.assign(out, {
    count: s.count ?? CASH_DEFAULTS.count,
    minUnique: CASH_DEFAULTS.minUnique, // Cash: no minimum unique, Adam 2026-10-17: the X best, only distinct from each other
    maxPerTeam: s.maxPerTeam ?? CASH_DEFAULTS.maxPerTeam,
    objective: basis.basis,
    stackOwn: 0,
    stackOwnOrMore: true,
    stackOpp: 0,
    stackOppOrMore: true,
    rules: { ...RULES_OFF },
    capAllTeams: true,
    _cash: true,
  });
  return { settings: out, notes, fatal: null };
}
