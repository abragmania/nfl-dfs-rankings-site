// The main slate's source choices on the public site (RULES.md D71; PROJECT.md Part 4, Parked work item 7): a visitor ticks and weights sources, picks
// the rule for players the ticked sources miss, the Lines source, TwoGun's calls and his extras on the classic Sources page, and the board is made again
// in the browser exactly as the app makes it for the same choices, as a Showdown game's page does (site-sd-sources.js). tools/publish.mjs bakes the
// slate's engine inputs (GET /api/engine-inputs, server/sources/main-engine-inputs.js) beside its boards; this file reads them, keeps the visitor's
// choices for the week in this browser (never sent anywhere), changes them with the app's own rules (selection-change.js applyChange,
// selection-core.js validateSelection), makes the board with the app's own code (server/sources/classic-serve.js classicBoardOf, the one copy the
// app's board view runs) and lays out the page body with mainSelectionBody (server/sources/selection-view.js, the page's own).
//
// Inputs that could not be baked leave the page read-only with the sentence, never a re-blend from less. A visitor's changes kept in the old form
// (one weight per card, site-weights.js) are carried over once where they still map, and what cannot be is said at the page foot (G62).
// Storage can be missing, switched off or full: every access is guarded, a read that fails shows the published choices, a write that fails is a refusal.
import { decodeTagged } from "../server/showdown/tagged-json.js?v=dda4f176a7";
import { classicBoardOf, classicBoardKey, storedGapsOf, hashOf } from "../server/sources/classic-serve.js?v=dda4f176a7";
import { EMPTY_OVERRIDES } from "../server/overrides/merge.js?v=dda4f176a7";
import { applyChange } from "../server/sources/selection-change.js?v=dda4f176a7";
import { mainSelectionBody, selectionHead } from "../server/sources/selection-view.js?v=dda4f176a7";
import {
  validateSelection,
  withShownSections,
  decide,
  presetOf,
  classicProjectionGaps,
  SELECTION_VERSION,
  CLASSIC_SCOPE,
} from "../server/sources/selection-core.js?v=dda4f176a7";
import { STORAGE_UNAVAILABLE_MESSAGE } from "./site-overrides.js?v=dda4f176a7"; // "...keep your changes...", the classic page's own words before (site-lineups.js's says "lineups")
import { stable, knownIdsFor, NOT_APPLIED_SENTENCE, SITE_UPDATED_SENTENCE } from "./site-sd-sources.js?v=dda4f176a7";
import { readOldWeights, removeOldWeights, carryOldWeights } from "./site-weights.js?v=dda4f176a7";

export const MAIN_SOURCES_PREFIX = "nfldfs-site-main-sources:";
export const mainSourcesKey = (season, week) => `${MAIN_SOURCES_PREFIX}${season}-w${String(week).padStart(2, "0")}`;
export const MAIN_ENGINE_URL = "baked/engine-inputs.json";
export const MAIN_ENGINE_MISSING_SENTENCE =
  "The main slate's source choices are made in the app: the inputs its board is made from were not published with it, so what is shown is the board as published.";
export { NOT_APPLIED_SENTENCE };

/** The named mode's label, as the app's board view gives it (board-view.js NAMED_MODE_PRESET; that module reads files, so the two words are written here). */
const NAMED_PRESET = Object.freeze({ current: "ours", twogun: "twogun" });

const isObject = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
const refusal = (code, message) => ({ error: { code, message } });
const withSiteNotes = (board, lines) =>
  lines.length ? { ...board, siteNotes: [...(board.siteNotes ?? []), ...lines] } : board;

// ---- the slate's baked inputs --------------------------------------------------------------------------------------------------

/** The decoded engine inputs of the baked file's JSON, or { problem } (a sentence) when the file says it could not be baked or is not what the engine needs. */
export function mainEngineOf(raw) {
  if (isObject(raw) && raw.ok === false) return { problem: raw.error?.message ?? MAIN_ENGINE_MISSING_SENTENCE };
  const data = decodeTagged(raw);
  const ok =
    isObject(data) &&
    Array.isArray(data.base?.inputs?.rows) &&
    isObject(data.twogun?.load) &&
    isObject(data.choices?.modes?.current?.kinds) &&
    isObject(data.choices.modes.twogun?.kinds) &&
    typeof data.choices.key === "string" &&
    isObject(data.slate) &&
    isObject(data.overrides) &&
    isObject(data.edits) &&
    Array.isArray(data.registry) &&
    isObject(data.served) &&
    isObject(data.boardKeys);
  return ok ? { payload: data } : { problem: MAIN_ENGINE_MISSING_SENTENCE };
}

let engine = null; // Promise<mainEngineOf's answer>, read once per page (a reload tries again)
/** The slate's engine inputs: { payload } or { problem }. A file that is missing or cannot be read is kept as a problem for the page's life. */
export function loadMainEngine(getJson) {
  if (!engine)
    engine = Promise.resolve()
      .then(() => getJson(MAIN_ENGINE_URL))
      .then(mainEngineOf, (e) => {
        // A failed fetch (a one-off 503) is not kept: the next call reads the file again rather than saying it was never published.
        engine = null;
        return { problem: MAIN_ENGINE_MISSING_SENTENCE, error: e?.message ?? String(e) };
      });
  return engine;
}

/** Drops what was read, so the next loadMainEngine reads the file again (inputs that belong to an older publish than the board, and tests). */
export function forgetMainEngine() {
  engine = null;
}

/** Whether the inputs and `bakedBoard` (the file as published, for `mode` and `tab`) belong to one publish: the inputs carry each served board's key (classicBoardKey). */
export function mainEngineFresh(payload, bakedBoard, mode, tab = "gpp") {
  const key = payload?.boardKeys?.[`${mode}/${tab}`];
  return typeof key !== "string" || key === classicBoardKey(bakedBoard);
}

// ---- the visitor's choices for the week ----------------------------------------------------------------------------------------

/** What the visitor's change was made against: Adam's saved choices (choices.key moves with every save of his). */
export const basisOf = (payload) => hashOf(payload.choices.key);

/** The choices the board on `mode`'s side (the header's Current or TwoGun) was published with. */
export const publishedSelection = (payload, mode) => payload.choices.modes[mode === "twogun" ? "twogun" : "current"];

/** A selection as the board reads it: a stored "leave blank" reads as "backup" while TwoGun is ticked for projections (selection.js, classic scope). */
const effectiveOf = (sel) => ({ ...sel, kinds: classicProjectionGaps(sel.kinds) });
const sameKinds = (a, b) => stable(a.kinds) === stable(b.kinds);

const SAID = Object.freeze({
  earlier:
    "Your saved source choices for this week were made against an earlier publish, so the published choices show.",
  unreadable: "Your saved source choices for this week could not be read, so the published choices show.",
  oldUnreadable: "Your source weights saved on this site before could not be read, so the published choices show.",
  missing:
    "Your saved source choices for this week are not applied: the inputs the board is made from were not published with it, so the published board shows.",
});
/** The foot line for old weights that could not be carried over (G62). */
export const setAsideText = (n) =>
  `${n} of your source weights saved on this site before could not be carried over (made against an earlier publish, or not a valid choice), so the published choices show for ${n === 1 ? "it" : "them"}.`;

function rawEntry(storage, season, week) {
  try {
    return { text: storage ? storage.getItem(mainSourcesKey(season, week)) : null };
  } catch {
    return { text: null, refused: true };
  }
}

/** The lines an entry carries about old weights it could not take (kept with it, so they are said until the visitor changes or resets the choices). */
const linesOf = (entry) => [
  ...(entry.oldUnreadable === true ? [SAID.oldUnreadable] : []),
  ...(Number.isInteger(entry.setAside) && entry.setAside > 0 ? [setAsideText(entry.setAside)] : []),
];

/** Writes the entry, removing the old form; false when storage refused. */
function writeEntry(storage, season, week, entry) {
  try {
    storage.setItem(mainSourcesKey(season, week), JSON.stringify(entry));
  } catch {
    return false;
  }
  removeOldWeights(storage, season, week);
  return true;
}

/** The old weights carried into the new form once (written, the old form removed): the entry, or null when there was nothing to carry or say. */
function carryOver(storage, season, week, payload, mode, bakedBoard, nowIso) {
  const old = readOldWeights(storage, season, week);
  if (!old.present) return null;
  const published = publishedSelection(payload, mode);
  const { selection, carried, setAside } = old.unreadable
    ? { selection: published, carried: 0, setAside: 0 }
    : carryOldWeights(old.entries, bakedBoard, published, knownIdsFor);
  if (!carried && !setAside && !old.unreadable) {
    removeOldWeights(storage, season, week); // every old entry was the published weight: nothing to keep or say
    return null;
  }
  const entry = {
    basis: basisOf(payload),
    at: nowIso,
    selection,
    ...(setAside ? { setAside } : {}),
    ...(old.unreadable ? { oldUnreadable: true } : {}),
  };
  writeEntry(storage, season, week, entry); // a refused write leaves the old form in place: it is carried again next time
  return entry;
}

/**
 * The choices in force for the week on `mode`'s side: { selection (as stored), own (whether they are the visitor's and differ from the published ones), at, lines
 * (what the page foot says about kept choices not in force, G62) }. Never throws.
 */
export function selectionNow({ storage, season, week, payload, mode, bakedBoard, nowIso = new Date().toISOString() }) {
  const published = publishedSelection(payload, mode);
  const none = (lines = []) => ({ selection: published, own: false, at: null, lines });
  const { text } = rawEntry(storage, season, week);
  let entry = null;
  if (text === null) {
    entry = carryOver(storage, season, week, payload, mode, bakedBoard, nowIso);
    if (!entry) return none();
  } else {
    try {
      entry = JSON.parse(text);
    } catch {
      return none([SAID.unreadable]);
    }
  }
  if (!isObject(entry) || !isObject(entry.selection) || typeof entry.at !== "string") return none([SAID.unreadable]);
  if (entry.basis !== basisOf(payload)) return none([SAID.earlier]);
  if (validateSelection(entry.selection, knownIdsFor(entry.selection)).length) return none([SAID.unreadable]);
  const own = !sameKinds(entry.selection, published);
  return { selection: own ? entry.selection : published, own, at: own ? entry.at : null, lines: linesOf(entry) };
}

/** Whether the visitor keeps choices for the week, in either form. Reads only storage. */
export function hasMainChoice(storage, season, week) {
  return rawEntry(storage, season, week).text !== null || readOldWeights(storage, season, week).present;
}

let epoch = 0;
/** Moves with every save of the week's choices in this page. */
export const mainSourcesEpoch = () => epoch;

/** Saves `selection` as the visitor's: { ok } or { error }. Equal to the published choices it removes the entry (and any old form). */
function saveVisitor(storage, season, week, payload, mode, selection, nowIso) {
  if (!storage) return refusal("DEVICE_STORAGE_UNAVAILABLE", STORAGE_UNAVAILABLE_MESSAGE);
  if (sameKinds(selection, publishedSelection(payload, mode))) {
    try {
      storage.removeItem(mainSourcesKey(season, week));
    } catch {
      return refusal("DEVICE_STORAGE_UNAVAILABLE", STORAGE_UNAVAILABLE_MESSAGE);
    }
    removeOldWeights(storage, season, week);
  } else if (!writeEntry(storage, season, week, { basis: basisOf(payload), at: nowIso, selection })) {
    return refusal("DEVICE_STORAGE_UNAVAILABLE", STORAGE_UNAVAILABLE_MESSAGE);
  }
  epoch += 1;
  return { ok: true };
}

/** Every kept choice of the week removed, in both forms ("Back to the published weights", and the header's Current | TwoGun switch). { ok } or { error }. */
export function clearMainChoices(storage, season, week) {
  if (!storage) return refusal("DEVICE_STORAGE_UNAVAILABLE", STORAGE_UNAVAILABLE_MESSAGE);
  try {
    storage.removeItem(mainSourcesKey(season, week));
  } catch {
    return refusal("DEVICE_STORAGE_UNAVAILABLE", STORAGE_UNAVAILABLE_MESSAGE);
  }
  if (!removeOldWeights(storage, season, week))
    return refusal("DEVICE_STORAGE_UNAVAILABLE", STORAGE_UNAVAILABLE_MESSAGE);
  epoch += 1;
  return { ok: true };
}

// ---- the board for the choices -------------------------------------------------------------------------------------------------

const laterOf = (a, b) => (b && (!a || b > a) ? b : a);

/**
 * The main-slate board for `selection` (as stored) on `tab` ("gpp" | "cash"), made as the app makes it (board-view.js, classic-serve.js classicBoardOf) from the
 * baked inputs and the typed numbers Adam published, then as the board route serves it (its second slates and their note). `named`: "current" | "twogun" when
 * `selection` is the published choices of that side, which the app serves under that side's own label (board-view.js); null for the visitor's own, labelled
 * as the choices' own preset. `status`: the In / Out in force (Adam's published with this browser's, site-overrides.js effectiveStatus), so a man TwoGun calls
 * OUT whom the visitor marks In is made as the app makes him. `bakedBoard`: the board as published for that side and tab, whose stamp this one moves from.
 */
export function boardFor(payload, selection, tab, bakedBoard, { at = null, status = null, named = null } = {}) {
  const cash = tab === "cash";
  const published = (cash ? payload.overrides.cash : payload.overrides.gpp) ?? EMPTY_OVERRIDES;
  const overrides = status ? { ...EMPTY_OVERRIDES, ...published, status } : published;
  const chosen = named ? selection : effectiveOf(selection);
  const board = classicBoardOf({
    base: payload.base.inputs,
    twogun: payload.twogun,
    edits: payload.edits,
    selection: chosen,
    storedGaps: storedGapsOf(selection),
    preset: named ? NAMED_PRESET[named] : presetOf(chosen),
    note: null,
    overrides,
    cash: cash
      ? {
          unreadable: payload.overrides.cashUnreadable === true,
          sharedUnreadable: payload.overrides.cashSharedUnreadable === true,
        }
      : null,
  });
  const notes = [...(board.notes ?? []), ...(payload.served.notes ?? [])];
  return {
    ok: true,
    stale: [],
    ...board,
    notes,
    generatedAt: laterOf(bakedBoard?.generatedAt ?? payload.generatedAt, at),
    mode: board.mode,
    slates: payload.served.slates ?? [],
    ...(payload.served.sourceAlarm ? { sourceAlarm: payload.served.sourceAlarm } : {}),
  };
}

/**
 * Whether the visitor's In / Out changes a man TwoGun calls OUT from what the board was published with: Adam's In keeps his figure through that call while it is above 0
 * (select.js dropsHisFigure), so the board is made again even with no source choice of the visitor's own. `status`: effectiveStatus.
 */
export function statusMovesHim(bakedBoard, status) {
  return (
    Boolean(status) &&
    (bakedBoard?.rows ?? []).some(
      (r) => r.tg?.call === "OUT" && (status[r.id] === "in") !== (r.override?.status === "in"),
    )
  );
}

/**
 * The board the page shows on `mode`'s side and `tab`: `bakedBoard` itself while the visitor has made no choice of their own (and their In / Out moves no man
 * TwoGun calls OUT), else the board for their choices; what the foot must say about kept choices not in force rides on board.siteNotes (G62). A baked board
 * that is not usable is returned as it is.
 */
export function visitorMainBoard({
  storage,
  season,
  week,
  mode,
  tab,
  bakedBoard,
  engine: read,
  status = null,
  nowIso,
}) {
  if (!bakedBoard || bakedBoard.ok === false || !Array.isArray(bakedBoard.rows)) return bakedBoard;
  if (!read?.payload) return withSiteNotes(bakedBoard, hasMainChoice(storage, season, week) ? [SAID.missing] : []);
  if (!mainEngineFresh(read.payload, bakedBoard, mode, tab)) {
    forgetMainEngine(); // read again with the next board
    return withSiteNotes(bakedBoard, [SITE_UPDATED_SENTENCE]);
  }
  const now = selectionNow({ storage, season, week, payload: read.payload, mode, bakedBoard, nowIso });
  if (!now.own && !statusMovesHim(bakedBoard, status)) return withSiteNotes(bakedBoard, now.lines);
  const board = boardFor(read.payload, now.selection, tab, bakedBoard, {
    at: now.at,
    status,
    named: now.own ? null : mode,
  });
  return withSiteNotes(board, now.lines);
}

// ---- the Sources page body and its changes --------------------------------------------------------------------------------------

/** How many choices differ between two classic selections: each projection or ownership source whose tick or weight differs, each section's gaps, the Lines source, TwoGun's calls and extras. */
export function changedCount(selection, published) {
  let n = 0;
  for (const k of ["projection", "ownership"]) {
    if ((selection.kinds?.[k]?.gaps ?? null) !== (published.kinds?.[k]?.gaps ?? null)) n += 1;
    for (const id of new Set([
      ...Object.keys(selection.kinds?.[k]?.sources ?? {}),
      ...Object.keys(published.kinds?.[k]?.sources ?? {}),
    ])) {
      const x = decide(selection.kinds, k, id);
      const y = decide(published.kinds, k, id);
      if (Boolean(x?.use) !== Boolean(y?.use) || (x?.weight ?? null) !== (y?.weight ?? null)) n += 1;
    }
  }
  if ((selection.kinds?.lines?.primary ?? null) !== (published.kinds?.lines?.primary ?? null)) n += 1;
  if (Boolean(selection.kinds?.injuries?.twogunCalls) !== Boolean(published.kinds?.injuries?.twogunCalls)) n += 1;
  if (Boolean(selection.kinds?.extras?.twogun) !== Boolean(published.kinds?.extras?.twogun)) n += 1;
  return n;
}

/** The Sources page body for the week under `now` (selectionNow's answer): mainSelectionBody, the page the app draws, over the board those choices make. */
export function pageBodyFor(payload, now, mode, bakedBoard) {
  const board = now.own ? boardFor(payload, now.selection, "gpp", bakedBoard, { at: now.at }) : bakedBoard;
  const effective = effectiveOf(now.selection);
  const registry = payload.registry ?? [];
  const c = {
    kinds: effective.kinds,
    cards: board.sources ?? [],
    registry,
    registryLabels: Object.fromEntries(registry.map((s) => [s.id, s.label])),
    total: (board.rows ?? []).length,
    twogunLoad: { ...payload.twogun.load, snapshot: payload.twogun.snapshot ?? null },
    uploadedAt: payload.slate.uploadedAt ?? null,
    recipes: board.recipes ?? null,
  };
  const head = selectionHead({
    scope: CLASSIC_SCOPE,
    selection: effective,
    writable: payload.choices.writable !== false,
    note: payload.choices.note ?? null,
    defaulted: false,
  });
  // siteLocal.changed: how many of the visitor's own choices differ from the published ones (the page says so and offers the one button that puts them back).
  return {
    ...mainSelectionBody(c, head),
    boardNote: null,
    siteLocal: { changed: now.own ? changedCount(now.selection, publishedSelection(payload, mode)) : 0 },
  };
}

/** The checks every read and change makes first: { payload } or { error }. */
function ready({ engine: read, bakedBoard, mode }) {
  if (!read?.payload) return refusal("ENGINE_INPUTS_MISSING", read?.problem ?? MAIN_ENGINE_MISSING_SENTENCE);
  if (!bakedBoard || bakedBoard.ok === false || !Array.isArray(bakedBoard.rows))
    return refusal("NO_SLATE", bakedBoard?.error?.message ?? "No slate has been uploaded yet.");
  if (!mainEngineFresh(read.payload, bakedBoard, mode, "gpp")) {
    forgetMainEngine();
    return refusal("SITE_UPDATED", SITE_UPDATED_SENTENCE);
  }
  return { payload: read.payload };
}

/** GET /api/source-selection?slate=main for the visitor: { body } or { error }. `bakedBoard`: the GPP board of the visitor's side as published. */
export function readMainBody({ storage, season, week, mode, engine: read, bakedBoard, nowIso }) {
  const r = ready({ engine: read, bakedBoard, mode });
  if (r.error) return r;
  return {
    body: pageBodyFor(
      r.payload,
      selectionNow({ storage, season, week, payload: r.payload, mode, bakedBoard, nowIso }),
      mode,
      bakedBoard,
    ),
  };
}

/**
 * POST /api/source-selection?slate=main for the visitor: one change (a preset, a tick, a weight, the gaps, the Lines source, TwoGun's calls or extras) made with the
 * app's own applyChange and checked with its validateSelection, kept in this browser; { reset: true } puts the published choices back. { body } or { error } with
 * the app's own sentence; nothing is kept on a refusal.
 */
export function changeMainBody({
  storage,
  season,
  week,
  mode,
  engine: read,
  bakedBoard,
  change,
  nowIso = new Date().toISOString(),
}) {
  const r = ready({ engine: read, bakedBoard, mode });
  if (r.error) return r;
  const { payload } = r;
  if (payload.choices.writable === false)
    return refusal(
      "SELECTION_UNREADABLE",
      payload.choices.note ?? "The main slate's source choices cannot be changed.",
    );
  const args = { storage, season, week, payload, mode, bakedBoard, nowIso };
  if (change && change.reset === true) {
    const cleared = clearMainChoices(storage, season, week);
    return cleared.error ? cleared : { body: pageBodyFor(payload, selectionNow(args), mode, bakedBoard) };
  }
  const now = selectionNow(args);
  const changed = applyChange(now.selection, change, { showdown: false });
  if (changed.error) return refusal("VALIDATION_ERROR", changed.error);
  const next = { ...changed.selection, version: SELECTION_VERSION };
  const problems = validateSelection(next, knownIdsFor(next));
  if (problems.length) return refusal("SELECTION_INVALID", problems.join(" "));
  const saved = saveVisitor(storage, season, week, payload, mode, next, nowIso);
  if (saved.error) return saved;
  return { body: pageBodyFor(payload, selectionNow(args), mode, bakedBoard) };
}

/**
 * The main slate's share of a Showdown game's "Apply to every game" (selection-routes.js applyAllEntries, in the browser): the game's Projections section copied
 * onto the visitor's main-slate choices (selection-core.js withShownSections, showdown to classic), kept in this browser. { changed, notes } or { error }.
 */
export function carryProjectionToMain({
  storage,
  season,
  week,
  mode,
  engine: read,
  bakedBoard,
  projection,
  nowIso = new Date().toISOString(),
}) {
  if (!read?.payload)
    return {
      changed: false,
      notes: [`${read?.problem ?? MAIN_ENGINE_MISSING_SENTENCE} The Projections choices were not carried to it.`],
    };
  const r = ready({ engine: read, bakedBoard, mode });
  if (r.error) return r;
  const { payload } = r;
  if (payload.choices.writable === false)
    return {
      changed: false,
      notes: [
        `${payload.choices.note ?? "The main slate's source choices cannot be changed."} The Projections choices were not carried to it.`,
      ],
    };
  const now = selectionNow({ storage, season, week, payload, mode, bakedBoard, nowIso });
  const next = {
    ...withShownSections(now.selection, { kinds: { projection: projection } }, "showdown", "classic"),
    version: SELECTION_VERSION,
  };
  const problems = validateSelection(next, knownIdsFor(next));
  if (problems.length) return refusal("SELECTION_INVALID", `The main slate: ${problems.join(" ")}`);
  if (stable(next.kinds) === stable(now.selection.kinds)) return { changed: false, notes: [] };
  const saved = saveVisitor(storage, season, week, payload, mode, next, nowIso);
  return saved.error ? saved : { changed: true, notes: [] };
}
