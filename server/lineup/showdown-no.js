// NO on a Showdown build (NBA parity batch 2 item 1, rules repo 1:17 PM 11-29; classic's rule, server/lineup/no-list.js applyNo, Monday 11-23 item 4):
// "build without him". NO is per man: a FLEX id or a Captain id names the same man, so a Captain NO keeps him out of both seats. A NO man locked in
// either seat, or included (in every lineup at Captain or FLEX), is used as he chose, with no note and no refusal. A NO man whose Captain or FLEX
// Min % comes to at least one lineup of this build is held to it: that seat's Max % is the share of exactly those lineups (or his own Max when
// lower), and a seat with no such Min is closed to him (his Captain id excluded; at FLEX a Max of 0, since an exclude by FLEX id removes the man).
// Every other NO man joins this build's excludes by his FLEX id (his saved exclude is not changed) and a Max % on him is left out of this build's
// settings only. Ids the board lacks are the caller's to drop and name (G62). Pure and browser-safe (the site copies it).
import { minLineups } from "./multi-settings.js?v=4cf712fbb7";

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
    const flexN = minN(flexMinExposure, id);
    if (cptN > 0) cptMax = { ...(cptMax ?? {}), [id]: { pct: capAt(cptN, count, cptMax?.[id]?.pct) } };
    else if (cptIdOf(id) != null) out.add(String(cptIdOf(id)));
    flexMax = { ...(flexMax ?? {}), [id]: { pct: flexN > 0 ? capAt(flexN, count, flexMax?.[id]?.pct) : 0 } };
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

/** G62: NO ids the board lacks, counted and named for the answer's notes (classic generate-request.js noUnknownNote's words). */
export function showdownNoUnknownNote(ids) {
  const one = ids.length === 1;
  return `${ids.length} NO ${one ? "man is" : "men are"} not on this board and ${one ? "was" : "were"} left out of the NO list: DraftKings id ${ids.join(", ")}.`;
}
