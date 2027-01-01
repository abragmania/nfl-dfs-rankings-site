// The Showdown Optimizer's settings (one screen under the Showdown Optimizer tab with a GPP | Cash switch): what Adam has set, kept per showdown key in localStorage,
// and the request body it makes for POST /api/showdown/<key>/lineup/generate. Pure apart from the storage it is handed: no
// DOM, no network. The classic twin is public/js/lineup.js (opt, buildGenerateSettings, savePersisted); this file keeps its
// rules: typed text is kept as typed, a blank Max % is no cap, a Min % of 0 is none, a box that is not a percent blocks Make.
//
// Per mode, as classic's stash keeps each mode's own build: GPP {count, minUnique, objective, teamMin, teamMax, locks, includes,
// excludes, cptMax, cptMin, flexMax, flexMin}; Cash {count, teamMin, teamMax, locks, includes, excludes}. teamMin and teamMax
// are the team limits' boxes as typed, by team (Adam 2:07 PM 12-24; blank Min is 0, blank Max is five); maxPerTeam is the older
// single Max per team a saved state may carry, shown as each team's Max until a team box is typed in (foldLegacyMax). A lock is a candidate id
// (the server's rule, server/showdown/generate-request.js): a man's Captain id locks him at Captain, his FLEX id at FLEX. An
// exclude by FLEX id takes the man out of every lineup; by Captain id only his Captain spot. An include (Adam 2026-10-19
// 10:27 PM) is a man's FLEX id: he must be in the lineup at Captain or FLEX and the optimizer picks the role.
import { parsePct, parseWhole, parseMaxTotalOwn, maxTotalOwnProblem } from "../lineup.js?v=9b92cc797b";
import { noteUnreadable, clearUnreadable } from "../storage-damage.js?v=9b92cc797b";
import { noteStoredChange } from "../opt-sync-signal.js?v=9b92cc797b"; // upgrade job D: a saved state is sent on to the app's copy
import { limitsCrossed, crossedSentence } from "../limit-cross.js?v=9b92cc797b"; // item 18: Min % above Max % is refused by name
import { countAfterDefaultsChange, COUNT_DEFAULTS_VERSION } from "../lineup-cash.js?v=9b92cc797b";
import {
  SHOWDOWN_VARIANCE_POSITIONS,
  blankVariancePos,
  cleanVariancePos,
  variancePosSettings,
  variancePosProblem,
  varianceSummary,
} from "../variance-pos.js?v=9b92cc797b"; // GPP variance per position (Adam 2026-11-11)
import { cleanStoredLineupRules, lineupRulesRequestText } from "../lineup-if-rules.js?v=9b92cc797b"; // the group limits and if-then rules (Adam 8:22 PM 12-24)
import { requestRules } from "./rules-view.js?v=9b92cc797b"; // imports no other Showdown module, so no loop

export const STORAGE_KEY = "nfldfs.sdOptimizer.v1";
export const MAX_COUNT = 150; // server/lineup/showdown-multi.js MAX_LINEUPS
export const MAX_UNIQUE = 6; // showdown-multi.js MAX_UNIQUE: six slots
export const TEAM_OPTIONS = ["3", "4", "5"]; // Adam 2026-10-18: Max per team 3, 4 or 5; 5 is DraftKings' own rule
export const DEFAULT_MAX_PER_TEAM = "5";
// Classic's defaults (lineup.js OPT_DEFAULT_COUNT, lineup-cash.js CASH_DEFAULTS_BROWSER): five lineups in both modes, one unique player between any two
// (optimizer standard D9, round 3; cash was one lineup). A remembered count of 1 from before takes the new five once (cleanKeyState).
const DEFAULTS = Object.freeze({ gppCount: "5", cashCount: "5", minUnique: "1" });
export const OBJECTIVES = Object.freeze([
  { value: "proj", label: "Projection" },
  { value: "median", label: "Median" },
]); // Ceiling was removed (optimizer standard A21, 2026-11-03); a remembered "ceil" is not in this list, so cleanModeState reads it as Projection
export const MODES = Object.freeze(["gpp", "cash"]);
const CAP_FIELDS = Object.freeze(["cptMax", "cptMin", "flexMax", "flexMin"]);

// The stacks (Adam 8:25 PM 12-24; server/lineup/showdown.js readStacks), GPP and Cash each their own: three switches, each with its N box as typed, and whether his RBs
// count as pass catchers. All off by default, so a build is as it always was until one is switched on.
export const STACK_KINDS = Object.freeze(["cptQb", "flexQb", "bringBack"]);
export const STACK_N = Object.freeze({ cptQb: [1, 4], flexQb: [1, 4], bringBack: [1, 5] }); // showdown.js STACK_N
export function defaultStacks() {
  return { cptQb: { on: false, n: "1" }, flexQb: { on: false, n: "1" }, bringBack: { on: false, n: "1" }, rbs: false };
}

/** The stacks as storage gives them back: anything unreadable falls back to the default, never thrown. */
export function cleanStacks(raw) {
  const d = defaultStacks();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return d;
  for (const k of STACK_KINDS) {
    const v = raw[k];
    if (!v || typeof v !== "object") continue;
    d[k] = { on: v.on === true, n: textOr(v.n, d[k].n) };
  }
  d.rbs = raw.rbs === true;
  return d;
}

/** A stack's N box: the whole number in its range, or NaN when it is not one (the box is marked; the server refuses it by name). */
export function parseStackN(text, kind) {
  const t = String(text ?? "").trim();
  const n = Number(t);
  const [lo, hi] = STACK_N[kind];
  return t !== "" && Number.isInteger(n) && n >= lo && n <= hi ? n : NaN;
}

/** The request's stacks ({kind: {on: true, n}} for each switched on, and rbs), or null when none is on. A box that is not a number goes as null, so the server's sentence names it. */
export function stacksSettings(st) {
  const out = {};
  for (const k of STACK_KINDS) {
    if (!st?.[k]?.on) continue;
    const n = parseStackN(st[k].n, k);
    out[k] = { on: true, n: Number.isNaN(n) ? null : n };
  }
  if (!Object.keys(out).length) return null;
  if (st.rbs) out.rbs = true;
  return out;
}

/** The summary's words for the stacks sent: "stack: Captain QB +2 or FLEX QB +1, bring-back 1"; null when none. */
export function stacksSummary(s) {
  if (!s) return null;
  const forms = [];
  if (s.cptQb) forms.push(`Captain QB +${s.cptQb.n}`);
  if (s.flexQb) forms.push(`FLEX QB +${s.flexQb.n}`);
  const parts = [];
  if (forms.length) parts.push(`${forms.join(" or ")}${s.rbs ? " (RBs count)" : ""}`);
  if (s.bringBack) parts.push(`bring-back ${s.bringBack.n}`);
  return `stack: ${parts.join(", ")}`;
}

/** The request's lineupRules for a mode's state: its finished rules that are switched on (an unfinished one is said beside its line and never sent), or null when none. */
export function rulesSettings(ms) {
  return requestRules(ms); // rules-view.js holds the one copy, which the Fill the rest, swaps and hint requests read too
}

/** A fresh mode state. */
export function defaultModeState(mode) {
  const base = {
    count: mode === "cash" ? DEFAULTS.cashCount : DEFAULTS.gppCount,
    maxPerTeam: DEFAULT_MAX_PER_TEAM,
    teamMin: {},
    teamMax: {},
    locks: [],
    lockSeated: [],
    includes: [],
    excludes: [],
    no: [],
    stacks: defaultStacks(),
    rules: [],
  }; // lockSeated: the locks (candidate ids) whose Lock put the man in his seat, noteLockSeat; no: NBA parity batch 2 item 1, the mode's NO men (FLEX ids); rules: the group limits and if-then rules (Adam 8:22 PM 12-24), each tab its own, in if-rules.js shape with seats
  return mode === "cash"
    ? base
    : {
        ...base,
        minUnique: DEFAULTS.minUnique,
        maxTotalOwn: "",
        fast: false, // the Fast build (Adam 2:25 PM 12-26), GPP only: false is the exact build
        objective: "proj",
        cptMax: {},
        cptMin: {},
        flexMax: {},
        flexMin: {},
        ...GPP_MODE_DEFAULTS,
      }; // maxTotalOwn: R88, GPP only, as typed (blank none)
}

// The GPP build mode (Adam 12-24; server/lineup/showdown-gpp.js): off by default, so a build is as it always was until it
// is switched on; its two dials as typed: Within % of best (0 to 100) and Max copies (above 0; blank is no limit).
export const GPP_MODE_DEFAULTS = Object.freeze({ gppOn: false, gppWithin: "16", gppCopies: "3" }); // Within 16% (Adam 1:01 PM 12-24)

/** A Within % box's number (0 to 100), or NaN when it is not one; blank is NaN (the dial needs a figure). */
export function parseGppWithin(text) {
  const t = String(text ?? "").trim();
  if (t === "") return NaN;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 && n <= 100 ? n : NaN;
}

/** A Max copies box's number (above 0), null when blank (no limit), or NaN when it is not one. */
export function parseGppCopies(text) {
  const t = String(text ?? "").trim();
  if (t === "") return null;
  const n = Number(t);
  return Number.isFinite(n) && n > 0 ? n : NaN;
}

/** The sentence when GPP build mode is on and a dial is not a number it can use (it blocks Build); null otherwise. GPP only. */
export function gppModeProblem(ms, mode) {
  if (mode !== "gpp" || !ms?.gppOn) return null;
  if (Number.isNaN(parseGppWithin(ms.gppWithin)))
    return "Tracked players' shapes: Max % below best must be a number from 0 to 100.";
  if (Number.isNaN(parseGppCopies(ms.gppCopies)))
    return "Tracked players' shapes: Max copies must be a number above 0, or blank for no limit.";
  return null;
}

/** A fresh state for one showdown: GPP on screen, both modes at their defaults, every Variance % box blank (GPP builds only; one setting for the showdown, not per mode; ../variance-pos.js). */
export function defaultKeyState() {
  return {
    mode: "gpp",
    countsV: COUNT_DEFAULTS_VERSION,
    variancePos: blankVariancePos(SHOWDOWN_VARIANCE_POSITIONS),
    gpp: defaultModeState("gpp"),
    cash: defaultModeState("cash"),
  };
}

const strList = (v) =>
  Array.isArray(v) ? [...new Set(v.filter((x) => typeof x === "string" || typeof x === "number").map(String))] : [];
const textOr = (v, fallback) => (typeof v === "string" ? v : fallback);

function cleanTextMap(raw) {
  const out = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [id, text] of Object.entries(raw)) if (typeof text === "string" && text.trim() !== "") out[id] = text;
  return out;
}

/** One mode's state as storage gives it back: anything unreadable falls back to the default, never thrown. `savedVersion`: the count-defaults version the
 *  stored showdown carried (lineup-cash.js countAfterDefaultsChange: an older state's remembered count of 1 takes the new default once). */
export function cleanModeState(raw, mode, savedVersion = COUNT_DEFAULTS_VERSION) {
  const d = defaultModeState(mode);
  if (!raw || typeof raw !== "object") return d;
  const out = {
    ...d,
    count: countAfterDefaultsChange(textOr(raw.count, d.count), savedVersion),
    maxPerTeam: TEAM_OPTIONS.includes(String(raw.maxPerTeam)) ? String(raw.maxPerTeam) : d.maxPerTeam,
    teamMin: cleanTextMap(raw.teamMin),
    teamMax: cleanTextMap(raw.teamMax),
    locks: strList(raw.locks),
    includes: strList(raw.includes),
    excludes: strList(raw.excludes),
    no: strList(raw.no),
    stacks: cleanStacks(raw.stacks),
  };
  // A lock stored with no such record leaves the man seated when it is released, so no older lineup loses a man without a word.
  out.lockSeated = strList(raw.lockSeated).filter((id) => out.locks.includes(id));
  // The rules as storage gives them back: a malformed one is left out and counted (said under the rules: rulesDropped, only when one was), never thrown.
  const rulesRead = cleanStoredLineupRules(raw.rules, { showdown: true });
  out.rules = rulesRead.rules;
  if (rulesRead.dropped) out.rulesDropped = rulesRead.dropped;
  if (mode === "gpp") {
    out.minUnique = textOr(raw.minUnique, d.minUnique);
    out.maxTotalOwn = textOr(raw.maxTotalOwn, d.maxTotalOwn); // R88
    out.fast = raw.fast === true; // the Fast build; anything else is the exact build
    out.objective = OBJECTIVES.some((o) => o.value === raw.objective) ? raw.objective : "proj";
    for (const f of CAP_FIELDS) out[f] = cleanTextMap(raw[f]);
    out.gppOn = raw.gppOn === true;
    out.gppWithin = textOr(raw.gppWithin, d.gppWithin);
    out.gppCopies = textOr(raw.gppCopies, d.gppCopies);
  }
  return out;
}

/** A showdown's state as storage gives it back. Variance % (cleanVariancePos): a state stored before it existed reads blank; one stored with the older one-percent switch On fills every box with that percent. */
export function cleanKeyState(raw) {
  if (!raw || typeof raw !== "object") return defaultKeyState();
  return {
    mode: raw.mode === "cash" ? "cash" : "gpp",
    countsV: COUNT_DEFAULTS_VERSION,
    variancePos: cleanVariancePos(raw.variancePos, SHOWDOWN_VARIANCE_POSITIONS, raw.variance),
    gpp: cleanModeState(raw.gpp, "gpp", raw.countsV ?? null),
    cash: cleanModeState(raw.cash, "cash", raw.countsV ?? null),
  }; // null: stored before the count defaults changed (D9)
}

/** Every showdown's saved state, {key: state}; {} when storage is empty, blocked or unreadable. */
export function readAll(getStorage) {
  let raw;
  try {
    raw = getStorage().getItem(STORAGE_KEY);
  } catch (e) {
    return {}; // storage blocked: the settings last for this page view only
  }
  if (!raw) return {};
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (e) {
    parsed = undefined;
  }
  if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed;
  noteUnreadable("Showdown optimizer settings", STORAGE_KEY); // a value is there but unusable: named at the page's foot
  return {};
}

/** One showdown's state from storage. A showdown's entry that is there but not an object is named (not a missing one). */
export function readKeyState(getStorage, key) {
  const entry = readAll(getStorage)[key];
  if (entry !== undefined && (entry === null || typeof entry !== "object" || Array.isArray(entry)))
    noteUnreadable("Showdown optimizer settings", STORAGE_KEY);
  return cleanKeyState(entry);
}

/** Saves one showdown's state beside the others; false when storage is blocked (the settings then last for this page view). */
export function writeKeyState(getStorage, key, keyState) {
  try {
    const all = readAll(getStorage);
    all[key] = keyState;
    getStorage().setItem(STORAGE_KEY, JSON.stringify(all));
    clearUnreadable(STORAGE_KEY); // saved again: the damaged copy is replaced
    noteStoredChange(); // upgrade job D: the app's copy follows (opt-sync.js)
    return true;
  } catch (e) {
    return false;
  }
}

export const POOL_TAB_KEY = "nfldfs.sdPoolTab.v1"; // the player pool's Captain | FLEX tab (D39): one choice for every showdown, browser-only, never sent to the server

/** The pool tab kept in the browser, "flex" or "cpt"; "flex" when nothing is kept or storage is blocked; a stored value that is neither is named at the page's foot. */
export function readPoolTab(getStorage) {
  try {
    const v = getStorage().getItem(POOL_TAB_KEY);
    if (v !== null && v !== undefined && v !== "cpt" && v !== "flex") noteUnreadable("Showdown pool tab", POOL_TAB_KEY);
    return v === "cpt" ? "cpt" : "flex";
  } catch (e) {
    return "flex"; // storage blocked or unreadable: the tab lasts for this page view only
  }
}

/** Keeps the pool tab; false when storage is blocked (the tab then lasts for this page view). */
export function writePoolTab(getStorage, tab) {
  try {
    getStorage().setItem(POOL_TAB_KEY, tab === "cpt" ? "cpt" : "flex");
    clearUnreadable(POOL_TAB_KEY);
    return true;
  } catch (e) {
    return false;
  }
}

/** Drops every stored showdown whose key is not in `keepKeys` (🔵 866b0ce B11); resolves the dropped keys. Blocked or unreadable
 *  storage drops nothing. The caller decides what is loaded; an empty `keepKeys` drops nothing (never "none loaded"). */
export function dropStoredKeysExcept(getStorage, keepKeys) {
  const keep = new Set((keepKeys ?? []).map(String));
  if (!keep.size) return [];
  try {
    const all = readAll(getStorage);
    const gone = Object.keys(all).filter((k) => !keep.has(k));
    if (!gone.length) return [];
    for (const k of gone) delete all[k];
    getStorage().setItem(STORAGE_KEY, JSON.stringify(all));
    return gone;
  } catch (e) {
    return []; // storage blocked: nothing can be tidied this page view, and nothing is lost
  }
}

// ---------- the board's ids ----------

/** Lookups over the board rows: person id for a FLEX id or a Captain id, and each candidate id's {person, role}. */
export function boardIndex(board) {
  const personOf = new Map();
  const candOf = new Map();
  const rowOf = new Map();
  for (const r of board?.rows ?? []) {
    if (!r || r.id == null) continue;
    const person = String(r.id);
    rowOf.set(person, r);
    personOf.set(person, person);
    candOf.set(person, { person, role: "FLEX" });
    if (r.cptId != null && String(r.cptId) !== "") {
      personOf.set(String(r.cptId), person);
      candOf.set(String(r.cptId), { person, role: "CPT" });
    }
  }
  return { personOf, candOf, rowOf };
}

/** The mode state with every id the board no longer has dropped (classic validateAgainstBoard's rule: a stale id never survives). */
export function pruneToBoard(ms, board, mode) {
  const { candOf, rowOf } = boardIndex(board);
  if (!rowOf.size) return ms;
  const out = {
    ...ms,
    locks: ms.locks.filter((id) => candOf.has(id)),
    excludes: ms.excludes.filter((id) => candOf.has(id)),
    includes: ms.includes.filter((id) => rowOf.has(id)),
    no: (ms.no ?? []).filter((id) => rowOf.has(id)),
  };
  if (mode === "gpp")
    for (const f of CAP_FIELDS)
      out[f] = Object.fromEntries(Object.entries(ms[f] ?? {}).filter(([id]) => rowOf.has(id)));
  return out;
}

// ---------- the pool rows' lock / In / exclude ----------

const cptIdOf = (row) => (row?.cptId == null ? null : String(row.cptId));
const candIdOf = (row, kind) => (kind === "cpt" ? cptIdOf(row) : String(row.id));

/** Whether this list's row is locked in its own role (the Captain list's lock is his Captain id, the FLEX list's his FLEX id). */
export function isLocked(ms, row, kind) {
  const id = candIdOf(row, kind);
  return id !== null && ms.locks.includes(id);
}

/** Whether he is locked in either seat: a lock wins over all his Min % and Max % boxes (Adam 12-27). */
export const manLocked = (ms, row) =>
  (ms.locks ?? []).some((id) => id === String(row.id) || (cptIdOf(row) !== null && id === cptIdOf(row)));

export function isIncluded(ms, row) {
  return ms.includes.includes(String(row.id));
}

/** {on, whole}: whether this list's row is excluded, and whether the man is out of every lineup (excluded by his FLEX id). */
export function excludeState(ms, row, kind) {
  const whole = ms.excludes.includes(String(row.id));
  const cpt = cptIdOf(row);
  return { on: whole || (kind === "cpt" && cpt !== null && ms.excludes.includes(cpt)), whole };
}

/** Lock or unlock this list's row in its role. A lineup has one Captain, so a new Captain lock replaces the last; a man fills one
 *  spot, so his lock in the other role goes. A man out of every lineup cannot be locked (the button is off); his Captain exclude goes with a Captain lock. */
export function toggleLock(ms, row, kind, board) {
  const id = candIdOf(row, kind);
  if (id === null || excludeState(ms, row, kind).whole) return ms;
  if (ms.locks.includes(id)) return { ...ms, locks: ms.locks.filter((x) => x !== id) };
  const { candOf } = boardIndex(board); // a Captain id is told from a FLEX id by the board, never by its shape
  const other = kind === "cpt" ? String(row.id) : cptIdOf(row);
  let locks = ms.locks.filter((x) => x !== other);
  if (kind === "cpt") locks = locks.filter((x) => candOf.get(x)?.role !== "CPT");
  const cpt = cptIdOf(row);
  return {
    ...ms,
    locks: [...locks, id],
    excludes: kind === "cpt" ? ms.excludes.filter((x) => x !== cpt) : ms.excludes,
  };
}

/** Records for this list's row's lock whether the Lock is what put him in the lineup (`seated`), which Unlock reads (lockSeatedHim): a man who was in it before, in either seat, keeps his seat. */
export function noteLockSeat(ms, row, kind, seated) {
  const id = candIdOf(row, kind);
  if (id === null) return ms;
  const others = (ms.lockSeated ?? []).filter((x) => x !== id && ms.locks.includes(x));
  return { ...ms, lockSeated: seated ? [...others, id] : others };
}

/** Whether this list's row is locked and his Lock is what put him in the lineup. */
export function lockSeatedHim(ms, row, kind) {
  return isLocked(ms, row, kind) && (ms.lockSeated ?? []).includes(candIdOf(row, kind));
}

/** Include or drop him (any role); a man out of every lineup cannot be included. */
export function toggleInclude(ms, row) {
  const id = String(row.id);
  if (ms.includes.includes(id)) return { ...ms, includes: ms.includes.filter((x) => x !== id) };
  if (excludeState(ms, row, "flex").whole) return ms;
  return { ...ms, includes: [...ms.includes, id] };
}

/** Exclude or restore this list's row. The FLEX list's exclude takes the man out of every lineup (his locks and his include go);
 *  the Captain list's only his Captain spot (his Captain lock goes). With the man out of every lineup the Captain list's button is off. */
export function toggleExclude(ms, row, kind) {
  const id = String(row.id);
  const cpt = cptIdOf(row);
  if (kind === "cpt") {
    if (cpt === null || ms.excludes.includes(id)) return ms;
    if (ms.excludes.includes(cpt)) return { ...ms, excludes: ms.excludes.filter((x) => x !== cpt) };
    return { ...ms, excludes: [...ms.excludes, cpt], locks: ms.locks.filter((x) => x !== cpt) };
  }
  if (ms.excludes.includes(id)) return { ...ms, excludes: ms.excludes.filter((x) => x !== id) };
  return {
    ...ms,
    excludes: [...ms.excludes.filter((x) => x !== cpt), id],
    locks: ms.locks.filter((x) => x !== id && x !== cpt),
    includes: ms.includes.filter((x) => x !== id),
  };
}

/** NBA parity batch 2 item 1 (classic no-picks.js): whether the man is on this mode's NO list. NO is per man (his FLEX id), so a Captain NO is a FLEX NO. */
export const isNo = (ms, row) => (ms.no ?? []).includes(String(row?.id));

/** NO on or off for the man (either list's button); it never touches his locks, include, exclude or limits (classic's rule). */
export function toggleNo(ms, row) {
  const id = String(row.id);
  const list = ms.no ?? [];
  return { ...ms, no: list.includes(id) ? list.filter((x) => x !== id) : [...list, id] };
}

/** What a pool control's press leaves (optimizer.js wirePoolControls): "lock", "include", "exclude", "no", or "no-clear" (the NO chip's clear all). */
export function poolOptNext(action, ms, row, kind, board) {
  if (action === "lock") return toggleLock(ms, row, kind, board);
  if (action === "include") return toggleInclude(ms, row);
  if (action === "no") return toggleNo(ms, row);
  if (action === "no-clear") return (ms.no ?? []).length ? { ...ms, no: [] } : ms;
  return toggleExclude(ms, row, kind);
}

/** The line under the heading: "Forced 2 · Locked 1"; "" when nobody is included or locked. */
export function statusLineText(ms, board, seated = []) {
  const { candOf, rowOf } = boardIndex(board);
  const nameOf = (person) => rowOf.get(person)?.name ?? person;
  const label = (id) => {
    const c = candOf.get(id);
    return `${nameOf(c.person)}${c.role === "CPT" ? " (CPT)" : ""}`;
  };
  const parts = [];
  const inc = ms.includes.filter((id) => rowOf.has(id));
  if (inc.length) parts.push(`Forced ${inc.length}`);
  // The men clicked into the lineup are not counted here: the working lineup is just below (Adam's iPad walk of 12-24); a padlock is said as locked.
  const locks = ms.locks.filter((id) => candOf.has(id));
  if (locks.length) parts.push(`Locked ${locks.length}`);
  return parts.join(" · ");
}

/** The candidate ids a Build keeps (item 11, classic's rule: the slots he has filled are held, locked or not): the padlocks and the seated men, a man excluded in this mode left out
 *  (the picker keeps an excluded man out of a seat; one excluded after he sat is not forced). Each once. */
export function heldCandidates(ms, seated = []) {
  const excluded = new Set(ms.excludes);
  return [...new Set([...ms.locks, ...seated.filter((id) => !excluded.has(id))])];
}

// ---------- the request ----------

/** Whether any board row carries TwoGun's `field` ("median") on row.tg (generate-request.js withTwoGunFigures, applied in board-view.js, puts them there while
 *  his file is posted). */
export function boardHasTg(board, field) {
  return (board?.rows ?? []).some((r) => typeof r?.tg?.[field] === "number" && Number.isFinite(r.tg[field]));
}

/** The objective a GPP build uses: Adam's pick, except Median on a board with no row carrying a median of TwoGun's:
 *  it is greyed then and the build is by projection; any other value, a remembered "ceil" included, is projection. */
export function effectiveObjective(picked, board) {
  if (picked === "median") return boardHasTg(board, picked) ? picked : "proj";
  return "proj";
}

/** {id: {pct}} for the boxes holding a percent; `positiveOnly` (the Min % boxes) leaves out a 0, as classic does. */
function pctsOf(map, positiveOnly) {
  const out = {};
  for (const [id, text] of Object.entries(map ?? {})) {
    const pct = parsePct(text);
    if (pct === null || Number.isNaN(pct) || (positiveOnly && !(pct > 0))) continue;
    out[String(id)] = { pct };
  }
  return out;
}

const CAP_KEYS = Object.freeze([
  { field: "cptMax", key: "captainMaxExposure", role: "Captain", word: "Max %", none: "no cap", positiveOnly: false },
  { field: "cptMin", key: "captainMinExposure", role: "Captain", word: "Min %", none: "none", positiveOnly: true },
  { field: "flexMax", key: "flexMaxExposure", role: "FLEX", word: "Max %", none: "no cap", positiveOnly: false },
  { field: "flexMin", key: "flexMinExposure", role: "FLEX", word: "Min %", none: "none", positiveOnly: true },
]);

/** The first Max % or Min % box that is neither blank nor a percent from 0 to 100, as classic's sentence (lineup.js
 *  playerMaxProblem) naming the man and the role, else null; it blocks Make, as in classic. Cash has no boxes. `held`: the
 *  locked candidate ids (the seated men too, heldCandidates), whose Min % above Max % is never refused: a lock wins over both. */
export function capProblem(ms, mode, board, held = ms.locks ?? []) {
  if (mode !== "gpp") return null;
  const { rowOf, personOf } = boardIndex(board);
  const heldMen = new Set(held.map((id) => personOf.get(String(id))));
  for (const c of CAP_KEYS) {
    for (const [id, text] of Object.entries(ms[c.field] ?? {})) {
      // The FLEX list's boxes are his overall share, named plainly; the Captain boxes say Captain.
      if (Number.isNaN(parsePct(text)))
        return `${rowOf.get(id)?.name ?? id}'s ${c.role === "Captain" ? "Captain " : ""}${c.word} must be a percent from 0 to 100, or blank for ${c.none}.`;
    }
  }
  // Item 18: a man whose Min % is above his Max % is refused by name, as the row already says. The FLEX list's pair is his
  // overall share (Captain and FLEX together), so it is named plainly "Min %" / "Max %"; the Captain pair says Captain.
  for (const [role, min, max] of [
    ["", "flexMin", "flexMax"],
    ["Captain", "cptMin", "cptMax"],
  ]) {
    for (const [id, minText] of Object.entries(ms[min] ?? {})) {
      const maxText = ms[max]?.[id];
      if (maxText !== undefined && !heldMen.has(id) && limitsCrossed(minText, maxText, parsePct))
        return crossedSentence(rowOf.get(id)?.name ?? id, minText, maxText, role);
    }
  }
  return null;
}

/** The sentence when a Variance % box is not a percent from 0 to 100 (it blocks Make, as a bad Max % does); null otherwise. GPP only: Cash never sends it. */
export function varianceProblem(variancePos, mode) {
  return mode === "gpp" ? variancePosProblem(variancePos, SHOWDOWN_VARIANCE_POSITIONS) : null;
}

/** R88: the sentence when the Max total own box is not a percent from 0 to 600 (it blocks Build, as a bad Variance % box does); null otherwise. GPP only. */
export function maxOwnProblem(ms, mode) {
  return mode === "gpp" ? maxTotalOwnProblem(ms?.maxTotalOwn, MAX_UNIQUE) : null;
}

// ---------- the team limits (Adam 2:07 PM 12-24: per team Min and Max, to force a shape such as 5-1 or 4-2) ----------

export const TEAM_MIN_TOP = 6; // server/lineup/showdown.js TEAM_MIN_TOP: a lineup's six seats
export const TEAM_MAX_TOP = 5; // showdown.js TEAM_MAX_TOP: DraftKings caps a team at five of the six

/** The board's teams, sorted (the server reads the same two, showdownBoard().teams). */
export function boardTeams(board) {
  return [...new Set((board?.rows ?? []).map((r) => r?.team).filter((t) => t != null && t !== ""))].map(String).sort();
}

/** The older single Max per team a saved state carries ("3" or "4"), "" when it is DraftKings' five (no limit of its own). */
const legacyMax = (ms) =>
  TEAM_OPTIONS.includes(String(ms?.maxPerTeam)) && String(ms.maxPerTeam) !== DEFAULT_MAX_PER_TEAM
    ? String(ms.maxPerTeam)
    : "";

/** One team box's text as shown: its typed text, or for a Max with none typed the older Max per team the state still carries. */
export function teamBoxText(ms, team, which) {
  if (which === "min") return ms?.teamMin?.[team] ?? "";
  return Object.hasOwn(ms?.teamMax ?? {}, team) ? ms.teamMax[team] : legacyMax(ms);
}

/** A team box's number: null when blank, the whole number from `lo` to `hi`, else NaN (the box is marked and Build is blocked). */
export function parseTeamBox(text, lo, hi) {
  const t = String(text ?? "").trim();
  if (t === "") return null;
  const n = Number(t);
  return Number.isInteger(n) && n >= lo && n <= hi ? n : NaN;
}

const TEAM_BOUNDS = { min: [0, TEAM_MIN_TOP], max: [1, TEAM_MAX_TOP] };
/** Whether this team box's text is not one it can use. */
export const teamBoxBad = (text, which) => Number.isNaN(parseTeamBox(text, ...TEAM_BOUNDS[which]));

/** The state with the older Max per team written into each team's Max box that has none (and Max per team back to five), so
 *  a typed team box never makes the other team's shown Max vanish. Done when a team box is first typed in. */
export function foldLegacyMax(ms, board) {
  const legacy = legacyMax(ms);
  if (!legacy) return ms;
  const teamMax = { ...(ms.teamMax ?? {}) };
  for (const t of boardTeams(board)) if (!Object.hasOwn(teamMax, t)) teamMax[t] = legacy;
  return { ...ms, teamMax, maxPerTeam: DEFAULT_MAX_PER_TEAM };
}

/** The request's teamLimits ({"<team>": {min, max}}, a blank box null) for the board's teams with a box that holds a number,
 *  or null when none does; a box that is not a number is left out (it blocks Build, teamLimitProblem). */
export function teamLimitsOf(ms, board) {
  const out = {};
  for (const t of boardTeams(board)) {
    const min = parseTeamBox(teamBoxText(ms, t, "min"), ...TEAM_BOUNDS.min);
    const max = parseTeamBox(teamBoxText(ms, t, "max"), ...TEAM_BOUNDS.max);
    const entry = {};
    if (min !== null && !Number.isNaN(min) && min > 0) entry.min = min;
    if (max !== null && !Number.isNaN(max) && max < TEAM_MAX_TOP) entry.max = max;
    if (Object.keys(entry).length) out[t] = { min: entry.min ?? null, max: entry.max ?? null };
  }
  return Object.keys(out).length ? out : null;
}

/** The sentence when the team limits cannot be built (it blocks Build and is shown under the grid): a box that is not a number
 *  it can use, a Min above its team's Max, Mins adding past six, or Maxes adding under six (the server's own sentences,
 *  showdown.js readTeamLimits); null when they can. */
export function teamLimitProblem(ms, board) {
  const teams = boardTeams(board);
  for (const t of teams) {
    if (teamBoxBad(teamBoxText(ms, t, "min"), "min"))
      return `${t}'s Min must be a whole number from 0 to ${TEAM_MIN_TOP}, or blank.`;
    if (teamBoxBad(teamBoxText(ms, t, "max"), "max"))
      return `${t}'s Max must be a whole number from 1 to ${TEAM_MAX_TOP}, or blank for no limit.`;
  }
  const limits = teams.map((t) => ({
    t,
    min: parseTeamBox(teamBoxText(ms, t, "min"), ...TEAM_BOUNDS.min) ?? 0,
    max: parseTeamBox(teamBoxText(ms, t, "max"), ...TEAM_BOUNDS.max) ?? TEAM_MAX_TOP,
  }));
  for (const l of limits) if (l.min > l.max) return `${l.t}'s Min (${l.min}) is above its Max (${l.max}).`;
  const sum = (k) => limits.reduce((a, l) => a + l[k], 0);
  const words = (k) => limits.map((l) => `${l.t} ${l[k]}`).join(", ");
  if (sum("min") > TEAM_MIN_TOP)
    return `The team Mins add to ${sum("min")} (${words("min")}), but a lineup holds only ${TEAM_MIN_TOP}.`;
  if (limits.length === 2 && sum("max") < TEAM_MIN_TOP)
    return `The team Maxes add to ${sum("max")} (${words("max")}), but a lineup holds ${TEAM_MIN_TOP}.`;
  return null;
}

/** The summary's words for the team limits: "max 5 per team" when no team has its own (DraftKings' rule), "max 4 per team" when
 *  both teams share one Max and no Min, else each team's own ("PHI min 5 · HOU max 1"). */
function teamLimitsSummary(s, board) {
  const tl = s.teamLimits;
  if (!tl) return `max ${s.maxPerTeam ?? TEAM_MAX_TOP} per team`;
  const teams = boardTeams(board);
  const maxes = teams.map((t) => tl[t]?.max ?? null);
  if (teams.length > 1 && teams.every((t) => !tl[t]?.min) && maxes.every((m) => m !== null && m === maxes[0]))
    return `max ${maxes[0]} per team`;
  return teams
    .filter((t) => tl[t])
    .map((t) =>
      [t, tl[t].min ? `min ${tl[t].min}` : "", tl[t].max !== null ? `max ${tl[t].max}` : ""].filter(Boolean).join(" "),
    )
    .join(" · ");
}

/** The lineup count sent for the count box's text: blank is the mode's default, past 150 is 150. */
export function requestCount(text, mode) {
  return parseWhole(text, 1, MAX_COUNT, Number(mode === "cash" ? DEFAULTS.cashCount : DEFAULTS.gppCount));
}

/** settings for the generate route. GPP: count, minUnique, locks, excludes, objective, teamLimits, mode and the four Max % / Min %
 *  maps, each always sent ({} when no box holds a percent, as the spec's body has them; 🔵 866b0ce B6). Cash: count, locks,
 *  excludes, teamLimits and mode only (the server refuses the GPP-only settings in
 *  cash with classic's sentences). includes only when someone is included (the engine's key is new, so an empty list is never
 *  sent; the server's sentence is shown when it refuses it). `board`: the served board, whose rows say whether Median
 *  can be built (effectiveObjective). `variancePos`: the showdown's Variance % boxes {QB, ..., K}; a GPP body carries `variancePos: {pos: percent}` only for boxes
 *  holding a percent above 0 (blank and 0 send nothing), and a Cash body never does. */
export function buildSettings(ms, mode, board, seated = [], variancePos = null) {
  const cash = mode === "cash";
  const settings = {
    count: requestCount(ms.count, mode),
    locks: heldCandidates(ms, seated), // the padlocks and the men in the seats (item 11)
    excludes: [...ms.excludes],
    mode: cash ? "cash" : "gpp",
  };
  // The team limits, sent only when a team has one; with no board to name its teams, an older Max per team goes as it was.
  const teamLimits = teamLimitsOf(ms, board);
  if (teamLimits) settings.teamLimits = teamLimits;
  else if (!boardTeams(board).length && legacyMax(ms)) settings.maxPerTeam = Number(legacyMax(ms));
  if (!cash) {
    settings.minUnique = parseWhole(ms.minUnique, 1, MAX_UNIQUE, Number(DEFAULTS.minUnique));
    const maxTotalOwn = parseMaxTotalOwn(ms.maxTotalOwn, MAX_UNIQUE); // R88: six seats, 0 to 600; sent only when the box holds one
    if (maxTotalOwn !== null && !Number.isNaN(maxTotalOwn)) settings.maxTotalOwn = maxTotalOwn;
    if (ms.fast === true) settings.fast = true; // the Fast build, sent only when picked, so an exact build's request is as it always was
    settings.objective = effectiveObjective(ms.objective, board);
    for (const c of CAP_KEYS) settings[c.key] = pctsOf(ms[c.field], c.positiveOnly);
    const byPos = variancePosSettings(variancePos, SHOWDOWN_VARIANCE_POSITIONS);
    if (byPos) settings.variancePos = byPos;
    // The GPP build mode: sent only while switched on and both dials read (a bad dial blocks Build, gppModeProblem).
    const within = parseGppWithin(ms.gppWithin);
    const copies = parseGppCopies(ms.gppCopies);
    if (ms.gppOn && !Number.isNaN(within) && !Number.isNaN(copies)) {
      settings.gppMode = true;
      settings.gppWithinPct = within;
      settings.gppMaxCopies = copies;
    }
  }
  const stacks = stacksSettings(ms.stacks); // GPP and Cash alike, only while one is on
  if (stacks) settings.stacks = stacks;
  const lineupRules = rulesSettings(ms); // GPP and Cash alike, only while a finished one is on
  if (lineupRules) settings.lineupRules = lineupRules;
  if (ms.includes.length) settings.includes = [...ms.includes];
  if ((ms.no ?? []).length) settings.no = [...ms.no]; // NBA parity batch 2 item 1: sent only when someone is on NO, as includes
  return settings;
}

/** The whole body: {settings}. No boardMode: the server builds on this game's served board and takes its reading from the board
 *  (optimizer-routes.js noteModeOf: board.mode.cashMode). */
export function buildGenerateBody(ms, mode, board, seated = [], variancePos = null) {
  return { settings: buildSettings(ms, mode, board, seated, variancePos) };
}

const plural = (n, word) => `${n} ${word}${Number(n) === 1 ? "" : "s"}`;
const OBJECTIVE_WORD = { proj: "projection", median: "median" };

/** The basis a cash build is made by, as the server picks it (server/lineup/cash.js cashBasis) from the board's mode.cashMode:
 *  TwoGun's median while TwoGun is this game's only ticked projection source ("twogun"), else the projection. */
export function cashBasisText(cashMode) {
  return cashMode === "twogun" ? "Median" : "Projection";
}

/** The one-line summary beside Make (classic optSummaryText): "20 lineups by projection, 2 unique players between any two · max 4
 *  per team · caps on 3 players"; cash "1 lineup by TwoGun's median · max 5 per team". `board`: the served board. */
export function summaryText(ms, mode, board, variancePos = null) {
  const s = buildSettings(ms, mode, board, [], variancePos);
  const stackWords = stacksSummary(s.stacks); // only when it will be sent
  const ruleWords = lineupRulesRequestText(s.lineupRules ?? []); // the rules sent, "" for none
  if (mode === "cash")
    return `${plural(s.count, "lineup")} by ${cashBasisText(board?.mode?.cashMode).toLowerCase()} · ${teamLimitsSummary(s, board)}${stackWords ? ` · ${stackWords}` : ""}${ruleWords ? ` · ${ruleWords}` : ""}`;
  const parts = [
    `${plural(s.count, "lineup")} by ${OBJECTIVE_WORD[s.objective]}${s.count === 1 ? "" : `, ${plural(s.minUnique, "unique player")} between any two`}`,
  ];
  if (s.maxTotalOwn !== undefined) parts.push(`max total own ${s.maxTotalOwn}%`); // R88: only when it will be sent
  if (s.fast) parts.push("fast build");
  parts.push(teamLimitsSummary(s, board));
  if (stackWords) parts.push(stackWords);
  if (ruleWords) parts.push(ruleWords);
  const capped = new Set(CAP_KEYS.flatMap((c) => Object.keys(s[c.key] ?? {})));
  if (capped.size) parts.push(`caps on ${plural(capped.size, "player")}`);
  if (s.variancePos) parts.push(varianceSummary(s.variancePos)); // only when it will be sent: a box above 0
  if (s.gppMode)
    parts.push(
      `Tracked players' shapes: within ${s.gppWithinPct}% of best${s.gppMaxCopies === null ? "" : `, at most ${s.gppMaxCopies} copies`}`,
    );
  return parts.join(" · ");
}

// ---------- the answer ----------

/** A lineup's Captain-aware set key from its slots ([{slot, playerId}], ids of either role): the same six men under another
 *  Captain are another lineup (server/showdown/lineup-checks.js showdownLineupKey). */
export function sdSetKey(slots, personOf) {
  const person = (id) => personOf?.get(String(id)) ?? String(id);
  const cpt = (slots ?? []).filter((s) => String(s?.slot ?? "").toUpperCase() === "CPT").map((s) => person(s.playerId));
  const flex = (slots ?? [])
    .filter((s) => String(s?.slot ?? "").toUpperCase() !== "CPT")
    .map((s) => person(s.playerId))
    .sort();
  return `${cpt.join(",")}|${flex.join(",")}`;
}

/** The Captain table and the FLEX table over a set of lineups (the cards on screen), never summed: each man's count and percent
 *  (one decimal, as the server's) in that role, his ownership in that role as the lineups carry it. Rows {person, name, count, pct, own}. */
export function exposureTables(lineups) {
  const list = (lineups ?? []).filter((l) => Array.isArray(l?.slots) && l.slots.length);
  const tables = { cpt: new Map(), flex: new Map() };
  for (const l of list) {
    for (const s of l.slots) {
      const role = s.slot === "CPT" ? "cpt" : "flex";
      const person = String(s.personId ?? s.playerId);
      const hit = tables[role].get(person);
      if (hit) hit.count++;
      else tables[role].set(person, { person, name: s.name ?? person, count: 1, own: s.own ?? null });
    }
  }
  const pct = (n) => (list.length ? Math.round((n / list.length) * 1000) / 10 : 0);
  const rows = (m) => [...m.values()].map((r) => ({ ...r, pct: pct(r.count) }));
  return { cpt: rows(tables.cpt), flex: rows(tables.flex) };
}

/** The role-aware key a Showdown lineup's slot is matched on by the "only lineups with" filter (RULES.md D77, D81): "cpt:<person>"
 *  for the Captain, "flex:<person>" for a FLEX spot, the same keys the exposure tables and their Min / Max marks use. */
export function sdPickKey(slot, person) {
  return `${String(slot ?? "").toUpperCase() === "CPT" ? "cpt" : "flex"}:${String(person)}`;
}

/** A lineup's men as lineup-filter.js's pure functions read them ({id}): one entry per slot, keyed by role. Passed as `playersOf`
 *  to filterLineups / bulkUids, so a chosen Captain-table row means "lineups with him as Captain" and a FLEX row "at FLEX". */
export function sdPlayersOf(lineup) {
  return (lineup?.slots ?? []).map((s) => ({ id: sdPickKey(s?.slot, s?.personId ?? s?.playerId) }));
}

/** NBA parity batch 1 (rules repo 1:17 PM 11-29): a lineup's men by PERSON ({id: person}), one entry per slot, whichever seat he holds. The Without side reads this, so a man left out is
 *  out of every lineup holding him as Captain or at FLEX (the Filter side keeps sdPlayersOf's role-aware keys). */
export function sdPersonsOf(lineup) {
  return (lineup?.slots ?? []).map((s) => ({ id: String(s?.personId ?? s?.playerId) }));
}

/** NBA parity batch 1: whether a Filter key ("cpt:<person>" / "flex:<person>") and a Without key (a person) are one man; nextSides' `same`. */
export const sdSameMan = (heldKey, personKey) => String(heldKey).replace(/^(cpt|flex):/, "") === String(personKey);

/** A chip's words for a chosen exposure row: "Quinn Alpha (CPT)" or "Quinn Alpha (FLEX)", so the Captain table's man and the same
 *  man in the FLEX table read apart. */
export function pickChipName(key, name) {
  const seat = String(key).startsWith("cpt:") ? "CPT" : "FLEX";
  const text = String(name ?? key);
  return text.endsWith(` (${seat})`) ? text : `${text} (${seat})`; // the seats table's Filter button already names its seat (round 5), so never twice
}

/** The Min / Max marks of a batch in role-aware keys ("cpt:<id>", "flex:<id>"), from the settings it was made with (lineup-exposure.js exposureMark).
 *  A locked man has none (`board` names him by either id): his lock won over both, so his row is never marked over or under them. */
export function exposureMarks(settings, board = null) {
  const marks = { asked: settings?.count ?? 0, min: {}, max: {} };
  const { personOf } = boardIndex(board);
  const held = new Set((settings?.locks ?? []).map((id) => personOf.get(String(id)) ?? String(id)));
  const put = (map, role, into) => {
    for (const [id, v] of Object.entries(map ?? {})) if (!held.has(id)) into[`${role}:${id}`] = v.pct;
  };
  put(settings?.captainMinExposure, "cpt", marks.min);
  put(settings?.flexMinExposure, "flex", marks.min);
  put(settings?.captainMaxExposure, "cpt", marks.max);
  put(settings?.flexMaxExposure, "flex", marks.max);
  return marks;
}
