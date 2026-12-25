// NO on a Showdown build (NBA parity batch 2 item 1, rules repo 1:17 PM 11-29; classic's rule, server/lineup/no-list.js applyNo, Monday 11-23 item 4):
// "build without him". NO is per man: a FLEX id or a Captain id names the same man, so a Captain NO keeps him out of both seats. A NO man locked in
// either seat, or included (in every lineup at Captain or FLEX), is used as he chose, with no note and no refusal. A NO man whose Captain Min % or
// overall Min % (the flex keys: both seats together) comes to at least one lineup of this build is held to it: his Captain Max % is the share
// of his Captain Min's lineups, his overall Max % the share of the larger Min's (each never above his own Max), and with no Captain Min his
// Captain seat is closed (his Captain id excluded).
// Every other NO man joins this build's excludes by his FLEX id (his saved exclude is not changed) and a Max % on him is left out of this build's
// settings only. Ids the board lacks are the caller's to drop and name (G62). Pure and browser-safe (the site copies it).
import { minLineups } from "./multi-settings.js?v=75a59b423c";

/**
 * in: { noIds (persons, FLEX ids), lockPersons, includePersons (Sets or arrays of person ids), cptIdOf(person) (his Captain id or null), excludes,
 * captainMinExposure, captainMaxExposure, flexMinExposure, flexMaxExposure ({person: {pct}} or undefined), count (default 1) }.
 * Out: { excludes, captainMaxExposure, flexMaxExposure, applied, held }: the maps are new objects only when changed; inputs are never changed.
 */
export function applyShowdownNo({
  noIds = [],
  lockPersons = [],
  includePersons = [],
  cptIdOf = () => null,
  excludes = [],
  captainMinExposure,
  captainMaxExposure,
  flexMinExposure,
  flexMaxExposure,
  count = 1,
} = {}) {
  const kept = new Set([...lockPersons, ...includePersons].map(String));
  const ids = [...new Set(noIds.map(String))].filter((id) => !kept.has(id));
  const minN = (map, id) => minLineups(Number(map?.[id]?.pct), count); // the engine's own rounding (down)
  const isHeld = (id) => minN(captainMinExposure, id) > 0 || minN(flexMinExposure, id) > 0;
  const held = ids.filter(isHeld);
  const applied = ids.filter((id) => !isHeld(id));
  let cptMax = captainMaxExposure;
  let flexMax = flexMaxExposure;
  const out = new Set(excludes);
  for (const id of held) {
    const cptN = minN(captainMinExposure, id);
    // The flex keys are his overall share (Captain and FLEX together, showdown-multi.js), so his overall cap is the larger
    // of his two Mins: exactly the lineups they need.
    const allN = Math.max(cptN, minN(flexMinExposure, id));
    if (cptN > 0) cptMax = { ...(cptMax ?? {}), [id]: { pct: capAt(cptN, count, cptMax?.[id]?.pct) } };
    else if (cptIdOf(id) != null) out.add(String(cptIdOf(id)));
    flexMax = { ...(flexMax ?? {}), [id]: { pct: capAt(allN, count, flexMax?.[id]?.pct) } };
  }
  for (const id of applied) out.add(id);
  const without = (map) =>
    map && applied.some((id) => Object.hasOwn(map, id))
      ? Object.fromEntries(Object.entries(map).filter(([id]) => !applied.includes(id)))
      : map;
  return {
    excludes: out.size === excludes.length ? excludes : [...out],
    captainMaxExposure: without(cptMax),
    flexMaxExposure: without(flexMax),
    applied,
    held,
  };
}

// n of count as a percent cut down to two decimals (classic no-list.js sharePct), never above his own Max.
function capAt(n, count, own) {
  const share = Math.floor((n * 100 * 100) / count + 1e-6) / 100;
  const mine = Number(own);
  return Number.isFinite(mine) ? Math.min(share, mine) : share;
}

/**
 * NO on a one-lineup suggestion (GPP fill the rest, the GPP hint): Build's rule above for a single lineup, so a NO man the
 * suggestion would pick on its own is left out, and a locked or included one is used as he chose. No exposure map rides
 * on a suggestion, so nobody is Min-held. `no`: the request's list as Build's sends it (FLEX or Captain ids, each the man),
 * undefined or null for none; `board`: a showdownBoard (showdown-multi-board.js); `lockIds`: candidate ids; `includePeople`:
 * person ids. Returns { excludes, notes } (the excludes with the NO men added; notes name the ids the board lacks, G62) or
 * { error } for a list that is not ids.
 */
export function applySuggestionNo({ no, board, lockIds = [], includePeople = [], excludes = [] }) {
  if (no === undefined || no === null) return { excludes, notes: [] };
  const isId = (v) => (typeof v === "string" && v.trim() !== "") || (typeof v === "number" && Number.isFinite(v));
  if (!Array.isArray(no) || !no.every(isId)) return { error: "no must be an array of player ids." };
  const ids = [...new Set(no.map((id) => String(id).trim()))];
  const unknown = ids.filter((id) => !board.personOf.has(id));
  const done = applyShowdownNo({
    noIds: ids.filter((id) => board.personOf.has(id)).map((id) => board.personOf.get(id)),
    lockPersons: lockIds.map((id) => board.byCand.get(String(id))?.personId).filter((p) => p !== undefined),
    includePersons: includePeople,
    excludes,
  });
  return { excludes: done.excludes, notes: unknown.length ? [showdownNoUnknownNote(unknown)] : [] };
}

/** G62: NO ids the board lacks, counted and named for the answer's notes (classic generate-request.js noUnknownNote's words). */
export function showdownNoUnknownNote(ids) {
  const one = ids.length === 1;
  return `${ids.length} NO ${one ? "man is" : "men are"} not on this board and ${one ? "was" : "were"} left out of the NO list: DraftKings id ${ids.join(", ")}.`;
}
