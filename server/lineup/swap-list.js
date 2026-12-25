// A classic card's swap list (upgrade C item L1, Adam 2:48 PM 12-24): for one seat of a built or saved lineup, the five best legal
// replacements, the other eight men kept. Legal is what DraftKings takes: the seat's positions (FLEX takes RB, WR or TE), the salary cap
// on the nine, no man twice, men from at least two games, and the slate's own games. A man the board has Out is never offered, nor one
// the Optimizer excludes or one with no projection; the man in a locked seat is not swapped. The best are the highest live projections
// (the projection gained or lost is the same order, the man going out being fixed), ties the cheaper first, then by id.
// Every man of the seat's positions that is not offered is counted under its reason (G62), so the list says what it passed over.
//
// Pure and browser-safe (the public site answers the same request in the browser: site-src/api.js postLineupSwaps); its imports are pure.
import { rowIsOut, twogunCallsOut, statusSetting } from "../rank/sidelined.js?v=bf1da8c0d1";
import { validateLineupSlots } from "../lineups/validate.js?v=bf1da8c0d1";

export const SWAP_LIST_SIZE = 5;
export const CLASSIC_SEATS = Object.freeze(["QB", "RB", "RB", "WR", "WR", "WR", "TE", "FLEX", "DST"]);
const DEFAULT_CAP = 50000; // D1, as optimize.js and multi-settings.js
const FLEX_TAKES = new Set(["RB", "WR", "TE"]);
const ID_LIST_MAX = 2000; // a request's locks and excludes: more men than any slate holds

const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const upper = (v) =>
  String(v ?? "")
    .trim()
    .toUpperCase();
const round1 = (v) => Math.round(v * 10) / 10;

/** The key that decides "the same DraftKings player": two board rows can share a DK id (multi-settings.js dkKeyOf's rule). */
function sameManKey(row, id) {
  const raw = row?.dkId === null || row?.dkId === undefined ? "" : String(row.dkId).trim();
  return raw ? `dk:${raw}` : `id:${id}`;
}

/** True when seat `seat` (a roster slot name) takes a man of position `pos`. */
export function seatTakes(seat, pos) {
  const s = upper(seat);
  const p = upper(pos);
  if (!p) return false;
  return s === "FLEX" ? FLEX_TAKES.has(p) : s === p;
}

/** Ruled out after TwoGun's board stamp and not marked In by Adam: out of every build (multi-settings.js rowFlags lateOut). */
const lateOut = (row) =>
  Array.isArray(row?.flags) &&
  row.flags.includes("outAfterStamp") &&
  !row.flags.includes("revived") &&
  statusSetting(row) !== "in";

/** Out for the swap list: the board's Out (Adam's Out, the sources' list words, a TwoGun OUT call where his numbers count) or ruled out after the stamp. */
export function swapOut(row) {
  return (
    rowIsOut(row) ||
    (twogunCallsOut(row) && statusSetting(row) !== "in" && !row?.flags?.includes?.("revived")) ||
    lateOut(row)
  );
}

/** A man's projection for the list: none when the board has none, or flags it "no projection" with no typed number (multi-settings.js rowFlags projMissing). */
function projOf(row) {
  const proj = num(row?.proj);
  const typed = num(row?.override?.proj) !== null;
  if (proj === null) return null;
  if (!typed && Array.isArray(row?.flags) && row.flags.includes("no projection")) return null;
  return proj;
}

const REASON_WORDS = Object.freeze({
  inLineup: "already in this lineup",
  out: "listed Out",
  excluded: "excluded in the Optimizer",
  noProjection: "no projection",
  noSalary: "no salary",
  overCap: "over the salary cap",
  otherSlate: "not in this slate's games",
  oneGame: "would leave every man in one game",
});

/**
 * The five best replacements for seat `seatIndex` of a full classic lineup. `seats`: nine {slot, playerId} in seat order; `rows`: every board row
 * (the tab's own board); `cap`: the salary cap; `locks`, `excludes`: player ids (the Optimizer's, plus a build's padlocks); `gameIds`: the slate's games
 * (a second slate), or null for every row; `size`: how many to offer.
 * Returns {error} or {out: {id, name, pos, team, salary, proj}, offers: [{id, name, pos, team, gameId, salary, proj, own, salaryChange, projChange,
 * salaryAfter, projAfter}], considered (men of the seat's positions looked at), skipped: [{reason, words, count}], room (the salary the seat may take)}.
 */
export function swapReplacements({
  seats,
  seatIndex,
  rows,
  cap = DEFAULT_CAP,
  locks = [],
  excludes = [],
  gameIds = null,
  size = SWAP_LIST_SIZE,
}) {
  if (!Array.isArray(seats) || seats.length !== CLASSIC_SEATS.length)
    return { error: `A swap needs the whole lineup: ${CLASSIC_SEATS.length} men.` };
  if (!Number.isInteger(seatIndex) || seatIndex < 0 || seatIndex >= seats.length)
    return { error: `The seat to swap must be a number from 0 to ${seats.length - 1}.` };
  const rowById = new Map((rows ?? []).map((r) => [String(r.id), r]));
  const lockSet = new Set((locks ?? []).map(String));
  const excludeSet = new Set((excludes ?? []).map(String));
  const seat = seats[seatIndex];
  const outId = String(seat.playerId);
  const outRow = rowById.get(outId) ?? null;
  if (lockSet.has(outId)) {
    return { error: `${outRow?.name ?? "This man"} is locked, so his seat is not swapped; unlock him to swap him.` };
  }
  // The other eight: each must be on the board with a salary, or the cap cannot be checked (refused, never guessed).
  const kept = [];
  for (let i = 0; i < seats.length; i++) {
    if (i === seatIndex) continue;
    const id = String(seats[i].playerId);
    const row = rowById.get(id);
    if (!row)
      return {
        error: `A man of this lineup (id ${id}) is not on this slate's board, so the salary cap cannot be checked.`,
      };
    if (num(row.salary) === null)
      return { error: `${row.name} has no salary on the board, so the salary cap cannot be checked.` };
    kept.push({ id, row });
  }
  const keptSalary = kept.reduce((t, k) => t + k.row.salary, 0);
  const room = (num(cap) ?? DEFAULT_CAP) - keptSalary;
  const keptKeys = new Set(kept.map((k) => sameManKey(k.row, k.id)));
  const outKey = outRow ? sameManKey(outRow, outId) : `id:${outId}`;
  const keptGames = new Set(kept.map((k) => upper(k.row.gameId)).filter(Boolean));
  const slateGames = Array.isArray(gameIds) ? new Set(gameIds.map(upper)) : null;
  const counts = Object.fromEntries(Object.keys(REASON_WORDS).map((k) => [k, 0]));
  const fits = [];
  let considered = 0;
  for (const row of rows ?? []) {
    if (!row || !seatTakes(seat.slot, row.pos)) continue;
    const id = String(row.id);
    const key = sameManKey(row, id);
    if (key === outKey || id === outId) continue; // the man going out is not his own replacement
    considered++;
    const game = upper(row.gameId);
    const reason = keptKeys.has(key)
      ? "inLineup"
      : slateGames && !slateGames.has(game)
        ? "otherSlate"
        : swapOut(row)
          ? "out"
          : excludeSet.has(id)
            ? "excluded"
            : projOf(row) === null
              ? "noProjection"
              : num(row.salary) === null
                ? "noSalary"
                : row.salary > room
                  ? "overCap"
                  : keptGames.size === 1 && (!game || keptGames.has(game))
                    ? "oneGame"
                    : null;
    if (reason) {
      counts[reason]++;
      continue;
    }
    fits.push(row);
  }
  fits.sort(
    (a, b) =>
      projOf(b) - projOf(a) ||
      a.salary - b.salary ||
      (String(a.id) < String(b.id) ? -1 : String(a.id) > String(b.id) ? 1 : 0),
  );
  const outSalary = num(outRow?.salary);
  const outProj = outRow ? projOf(outRow) : null;
  const offers = fits.slice(0, Math.max(0, size)).map((r) => {
    const proj = projOf(r);
    return {
      id: String(r.id),
      name: r.name ?? "",
      pos: r.pos ?? null,
      team: r.team ?? null,
      gameId: r.gameId ?? null,
      salary: r.salary,
      proj,
      own: num(r.own),
      salaryChange: outSalary === null ? null : r.salary - outSalary,
      projChange: outProj === null ? null : round1(proj - outProj),
      salaryAfter: keptSalary + r.salary,
      projAfter: kept.every((k) => projOf(k.row) !== null)
        ? round1(kept.reduce((t, k) => t + projOf(k.row), 0) + proj)
        : null,
    };
  });
  const skipped = Object.entries(counts)
    .filter(([, n]) => n > 0)
    .map(([reason, count]) => ({ reason, words: REASON_WORDS[reason], count }));
  return {
    out: outRow
      ? {
          id: outId,
          name: outRow.name ?? "",
          pos: outRow.pos ?? null,
          team: outRow.team ?? null,
          salary: outSalary,
          proj: outProj,
        }
      : { id: outId, name: null, pos: null, team: null, salary: null, proj: null },
    offers,
    considered,
    passed: fits.length,
    skipped,
    room,
  };
}

function idListOf(value, field) {
  if (value === undefined || value === null) return { ids: [] };
  if (!Array.isArray(value) || value.length > ID_LIST_MAX)
    return { error: `${field} must be a list of at most ${ID_LIST_MAX} player ids` };
  const ids = [];
  for (const v of value) {
    if (typeof v !== "string" && typeof v !== "number") return { error: `${field} must hold player ids` };
    ids.push(String(v));
  }
  return { ids };
}

/**
 * POST /api/lineup/swaps (and the site's stand-in): the body {slots: nine {slot, playerId}, seat: 0-8, slate?: "main" | a second slate's key,
 * locks?: [id], excludes?: [id]} checked, then swapReplacements on `rows` (the tab's board rows). `secondSlates`: the week's second slates
 * ([{key, gameIds}]); `cap`: the slate's cap. Returns {error} (a refusal, 400) or the swapReplacements answer.
 */
export function swapAnswer(body, { rows, secondSlates = [], cap = DEFAULT_CAP }) {
  const b = body && typeof body === "object" && !Array.isArray(body) ? body : {};
  const slots = validateLineupSlots(b.slots);
  if (slots.error) return { error: slots.error };
  if (slots.slots.length !== CLASSIC_SEATS.length)
    return { error: `A swap needs the whole lineup: ${CLASSIC_SEATS.length} men.` };
  const locks = idListOf(b.locks, "locks");
  if (locks.error) return { error: locks.error };
  const excludes = idListOf(b.excludes, "excludes");
  if (excludes.error) return { error: excludes.error };
  let gameIds = null;
  if (b.slate !== undefined && b.slate !== null && b.slate !== "main") {
    const second = typeof b.slate === "string" ? (secondSlates ?? []).find((s) => s.key === b.slate) : null;
    if (!second) return { error: `There is no second slate called ${JSON.stringify(b.slate)} for the loaded week.` };
    gameIds = second.gameIds ?? [];
  }
  return swapReplacements({
    seats: slots.slots,
    seatIndex: b.seat,
    rows,
    cap,
    locks: locks.ids,
    excludes: excludes.ids,
    gameIds,
  });
}
