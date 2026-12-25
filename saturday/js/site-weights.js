// The public site's OLD way of keeping a visitor's classic source changes (before the classic Sources page ran the app's own ranking code in the
// browser, site-main-sources.js; PROJECT.md Part 4, Parked work item 7): one weight per source card, per season and week, each kept against the
// weight the board was published with. Only read now, once, to carry what still maps into the visitor's choices in the new form (G62: what cannot be
// carried is counted and said at the Sources page foot); nothing writes this form any more. The re-blend that used to live here is gone: the board is
// made by the app's own applySources from the baked engine inputs.
import { TWOGUN_ID, validateSelection, SELECTION_VERSION } from "../server/sources/selection-core.js?v=61585439f3";

export const WEIGHTS_PREFIX = "nfldfs-site-weights:";
export const weightsKey = (season, week) => `${WEIGHTS_PREFIX}${season}-w${String(week).padStart(2, "0")}`;

// TwoGun had a Projections card and an Ownership card under one id, so his stored weight was keyed by the card: "twogun" for his projections,
// "twogun:ownership" for his ownership.
export const OWN_KEY = `${TWOGUN_ID}:ownership`;

const isObject = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
const validWeight = (v) => typeof v === "number" && Number.isFinite(v) && v >= 0;

/** The old entry for the week as { present, entries, unreadable }: present is false when none is kept; unreadable (not JSON, not an object) keeps nothing. Never throws. */
export function readOldWeights(storage, season, week) {
  let text = null;
  try {
    text = storage ? storage.getItem(weightsKey(season, week)) : null;
  } catch {
    return { present: false, entries: {}, unreadable: false }; // storage switched off: nothing can be read, and nothing is claimed
  }
  if (text === null) return { present: false, entries: {}, unreadable: false };
  try {
    const raw = JSON.parse(text);
    return isObject(raw)
      ? { present: true, entries: raw, unreadable: false }
      : { present: true, entries: {}, unreadable: true };
  } catch {
    return { present: true, entries: {}, unreadable: true };
  }
}

/** Removes the old entry for the week; false when storage refused. */
export function removeOldWeights(storage, season, week) {
  try {
    storage?.removeItem(weightsKey(season, week));
    return true;
  } catch {
    return false;
  }
}

/** The card an old entry was kept against on the published board: { kind, id, card } or null. "twogun:ownership" is his Ownership card; "twogun" his Projections card. */
function cardOf(board, key) {
  const [id, kind] =
    key === OWN_KEY ? [TWOGUN_ID, "ownership"] : key === TWOGUN_ID ? [TWOGUN_ID, "projection"] : [key, null];
  // The cards the old page could weight: a projection or ownership card that was not read-only, and TwoGun's two.
  const card = (board?.sources ?? []).find(
    (s) =>
      s.id === id &&
      (kind ? s.kind === kind : s.kind === "projection" || s.kind === "ownership") &&
      (s.readOnly !== true || id === TWOGUN_ID),
  );
  return card ? { kind: card.kind, id, card } : null;
}

/**
 * The old entries carried into `published` (the choices the board was published with, a selection): { selection, carried, setAside }. An entry is
 * { weight, was, kept? }: carried only while `was` is the weight the card is published with now (as the old reader took it) and the result is a valid
 * selection; a weight above 0 ticks the source at that weight, 0 unticks it at the weight it kept (else the weight the choices store for it). An entry
 * that changed nothing (its weight is the published one and it kept no other weight) is neither carried nor set aside. `board`: the baked board of
 * the visitor's Current or TwoGun side, whose cards the old entries were made against.
 */
export function carryOldWeights(entries, board, published, knownIdsFor) {
  let selection = { ...structuredClone(published), version: SELECTION_VERSION };
  let carried = 0;
  let setAside = 0;
  for (const [key, e] of Object.entries(entries ?? {})) {
    const at = cardOf(board, key);
    if (!at || !isObject(e) || !validWeight(e.weight) || e.was !== Number(at.card.weight)) {
      setAside += 1;
      continue;
    }
    const kept = validWeight(e.kept) && e.kept > 0 ? e.kept : null;
    if (e.weight === e.was && kept === null) continue; // nothing changed: nothing to carry
    const next = structuredClone(selection);
    const sources = next.kinds?.[at.kind]?.sources;
    if (!isObject(sources)) {
      setAside += 1;
      continue;
    }
    const stored = sources[at.id]?.weight;
    sources[at.id] =
      e.weight > 0
        ? { use: true, weight: e.weight }
        : { use: false, weight: kept ?? (validWeight(stored) ? stored : 1) };
    if (validateSelection(next, knownIdsFor(next)).length) {
      setAside += 1;
      continue;
    }
    selection = next;
    carried += 1;
  }
  return { selection, carried, setAside };
}
