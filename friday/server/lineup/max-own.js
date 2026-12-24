// Max total own (RULES.md R88, NBA parity batch 6, Adam 2026-11-29): a GPP build's every lineup has its summed ownership (each
// man's figure for the seat he sits in, as the cards' Own total adds it) at or under the limit. Hard, never bent, enforced inside
// both searches (classic multi-search.js searchOne, Showdown showdown.js exactSearch); the real figure always, never a varied one.
// While it is set a man with no ownership figure cannot be picked (missing is never zero, G62): the unlocked are left out and named,
// a held one stops the build with a sentence. Cash ignores it (cash.js, showdown-cash.js). The one copy of its bounds, its integer
// units and its sentences, for the two engines and the two request checks. Pure and browser-safe (D69): no imports.

/** Ownership is compared in whole millionths of a percent, so float drift never decides whether a lineup fits. */
export const OWN_SCALE = 1e6;

/** The most the limit can be: every one of `slots` men at 100% (900 classic, 600 Showdown). */
export const maxTotalOwnTop = (slots) => slots * 100;

/** R88: the route's refusal and the engine's own guard share it. */
export const maxTotalOwnSentence = (slots) =>
  `Max total own must be a percent from 0 to ${maxTotalOwnTop(slots)}, or blank for none.`;

/** R88: what a Cash request that carries it is told (the route refuses it; the engine drops it with this note). */
export const MAX_OWN_CASH_SENTENCE = "Max total own does not apply in cash mode.";

const finite = (v) => typeof v === "number" && Number.isFinite(v);

/** A request's maxTotalOwn: null or absent is none; otherwise a number from 0 to the top. The sentence when it is not, else null. */
export function maxTotalOwnError(value, slots) {
  if (value === undefined || value === null) return null;
  return finite(value) && value >= 0 && value <= maxTotalOwnTop(slots) ? null : maxTotalOwnSentence(slots);
}

/** The engine's reading: { limit } (a number, or null for none) or { fatal } for a value the route would refuse. */
export function readMaxTotalOwn(value, slots) {
  const error = maxTotalOwnError(value, slots);
  return error ? { fatal: error } : { limit: value === undefined || value === null ? null : value };
}

/** A figure in the search's whole units; 0 for none (a man with none is never in a limited search's pool). */
export const ownUnits = (own) => (finite(own) ? Math.round(own * OWN_SCALE) : 0);

/** The ownership figure the limit can use: a percent from 0 to 100, else null. Below 0 or above 100 is no figure while the limit
 *  is set (left out and named, a held one stops the build), never clamped (code review of batch 6, item 3). */
export const ownFigure = (own) => (finite(own) && own >= 0 && own <= 100 ? own : null);

/** A lineup made only by a bend, while the limit is set: its bend label says the limit held (code review of batch 6, item 6). */
export const bentUnderLimit = (label, limit) =>
  label === null || label === undefined || limit === null || limit === undefined
    ? label
    : `${label}; the Max total own of ${limitWords(limit)} held, which never bends`;

/** Q8 (Adam 2026-10-18): a Showdown seat at TwoGun's 0% because he is not on TwoGun's board counts 0% in the limit as in every total;
 *  while the limit is set the build says which seats it used that way (G62). `seats`: "Name (FLEX)" each, once. Null when none. */
export function notOnBoardSeatsNote(seats, limit) {
  if (!seats.length) return null;
  return `Max total own ${limitWords(limit)}: ${seats.length} ${seats.length === 1 ? "seat" : "seats"} counted at 0% (not on TwoGun's board): ${seats.join(", ")}.`;
}

/** "150%", "137.5%": the limit as Adam typed it. */
export const limitWords = (limit) => `${Math.round(limit * 100) / 100}%`;

/** "A, B and C"; past five names "A, B, C, D, E and 3 more" (soft.js percentNote cuts its list the same way). */
function shortList(names) {
  const shown = names.length > 5 ? [...names.slice(0, 5), `${names.length - 5} more`] : names;
  return shown.length <= 1 ? shown.join("") : `${shown.slice(0, -1).join(", ")} and ${shown[shown.length - 1]}`;
}

/** G62: the men a limited build left out for having no ownership figure, counted against `of` and named (multi-prepare.js's
 *  "Ownership rules: N of M players have no ownership figure" note is its model). Null when none was. */
export function noOwnLeftOutNote(names, of, limit, noun = { one: "player", many: "players" }) {
  if (!names.length) return null;
  const one = names.length === 1;
  return `Max total own ${limitWords(limit)}: ${names.length} of ${of} ${of === 1 ? noun.one : noun.many} ${one ? "has" : "have"} no ownership figure and ${one ? "was" : "were"} left out: ${shortList(names)}.`;
}

/** A held man (`word`: "locked", "included", ...) with no figure: no build. */
export function heldNoOwnSentence(names, word, limit) {
  const one = names.length === 1;
  return `${shortList(names)} ${one ? "is" : "are"} ${word} but ${one ? "has" : "have"} no ownership figure, so no lineup can be held to the Max total own of ${limitWords(limit)}; clear the limit or release ${one ? "him" : "them"}.`;
}

/** The held men's own total already over the limit: no build (NBA's sentence). `atLeast`: the total is the least it can be (an included
 *  Showdown man counted at his lower seat). */
export function heldOverSentence(n, word, total, limit, atLeast = false) {
  const figure = `${Math.round(total * 100) / 100}%`;
  return atLeast
    ? `The ${n} ${word} players' total ownership is at least ${figure}, over the ${limitWords(limit)} limit.`
    : `The ${n} ${word} players' total ownership ${figure} is over the ${limitWords(limit)} limit.`;
}

/** Said after a build that made fewer lineups than asked while the limit is set: the limit is kept and is never what bent. */
export const limitShortNote = (limit) =>
  `Every lineup is held to the Max total own of ${limitWords(limit)}, which never bends.`;

const seatWord = (c) => (c.pos === "CPT" ? "Captain" : "FLEX");

/**
 * The Showdown pool under the limit (showdown-multi.js build): each candidate is one seat, Captain or FLEX, with that seat's figure.
 * `pool`: buildPool's candidates ({id, personId, name, pos, own}); `lockSet`: locked candidate ids; `includeSet`: included person ids.
 * Returns { pool, notes, noOwn (the candidate ids left out), fatal }: with no limit the pool as given; else the seats with no figure
 * left out (a locked one, or an included man with no figured seat left, is `fatal`), and the held men's least total checked against it.
 */
export function showdownOwnGate({ pool, limit, lockSet, includeSet }) {
  if (limit === null || limit === undefined) return { pool, notes: [], noOwn: new Set(), fatal: null };
  const has = (c) => ownFigure(c.own) !== null; // a figure below 0 or above 100 is none (item 3)
  const lockedBare = pool.filter((c) => lockSet.has(c.id) && !has(c));
  if (lockedBare.length)
    return {
      fatal: heldNoOwnSentence(
        lockedBare.map((c) => `${c.name} (${seatWord(c)})`),
        "locked",
        limit,
      ),
    };
  const left = pool.filter((c) => !lockSet.has(c.id) && !has(c));
  const kept = pool.filter((c) => has(c));
  const lockedPeople = new Set(pool.filter((c) => lockSet.has(c.id)).map((c) => c.personId));
  const owed = [...includeSet].filter((p) => !lockedPeople.has(p));
  const seatsOf = (p) => kept.filter((c) => c.personId === p);
  const bare = owed.filter((p) => !seatsOf(p).length);
  if (bare.length)
    return {
      fatal: heldNoOwnSentence(
        bare.map((p) => pool.find((c) => c.personId === p)?.name ?? p),
        "included",
        limit,
      ),
    };
  const lockedOwn = kept.filter((c) => lockSet.has(c.id)).reduce((s, c) => s + c.own, 0);
  const total = lockedOwn + owed.reduce((s, p) => s + Math.min(...seatsOf(p).map((c) => c.own)), 0);
  const heldCount = lockedPeople.size + owed.length;
  if (heldCount && ownUnits(total) > ownUnits(limit)) {
    const word = owed.length && lockedPeople.size ? "locked and included" : owed.length ? "included" : "locked";
    return { fatal: heldOverSentence(heldCount, word, total, limit, owed.length > 0) };
  }
  const note = noOwnLeftOutNote(
    left.map((c) => `${c.name} (${seatWord(c)})`),
    pool.length,
    limit,
    { one: "Captain or FLEX spot", many: "Captain and FLEX spots" },
  );
  return { pool: kept, notes: note ? [note] : [], noOwn: new Set(left.map((c) => c.id)), fatal: null };
}
