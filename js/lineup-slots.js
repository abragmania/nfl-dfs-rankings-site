// The classic Optimizer's working-lineup slot actions: the live totals, a man put into the first slot his position can
// fill (with its refusals and heads-up), the pool's Lock and Unlock (D70), a slot cleared, a pool-row click (D81), and a
// saved list placed by slot name. They read and write lineup.js's one `state` and `opt`; lineup.js re-exports every
// name here, so no caller changed. Moved out of lineup.js unchanged when it passed the 600-line cap (RULES.md R87).
import { store, FLEX_POS } from "./state.js?v=b7cce0846d";
import { rowIsOut, twoGunOutReason, STATUS_INFO } from "./table.js?v=b7cce0846d"; // D43: the one copy of "vs DAL" / "@ DET"
import { shownTotal } from "./totals.js?v=b7cce0846d";
import { LINEUP_FULL_TEXT } from "./lineup-fit.js?v=b7cce0846d";
import { poolPickerNow } from "./lineup-view.js?v=b7cce0846d";
import { state, opt, LINEUP_SLOTS, SALARY_CAP, dkIdentity, clearAddMessage } from "./lineup.js?v=b7cce0846d";

// --------------------------------------------------------------------------------------------------------
// Derived data
// --------------------------------------------------------------------------------------------------------

// 🔵 finding 3: the totals are read live off the current board rows, and a null own on any placed player makes
// the total unknown rather than silently smaller.
export function computeTotals(rowById) {
  let salaryUsed = 0;
  const projs = [];
  let totalOwn = 0;
  let ownUnknown = false;
  let filled = 0;
  for (const s of state.slots) {
    if (!s) continue;
    const row = rowById.get(String(s.id));
    if (!row) continue; // not on this slate; validateAgainstBoard drops these on the next board load
    filled++;
    salaryUsed += row.salary ?? 0;
    projs.push(row.proj);
    if (row.own == null) ownUnknown = true;
    else totalOwn += row.own;
  }
  // ChatGPT wish d, Adam 2026-10-17: the total is the sum of the slot projections as shown (totals.js).
  // G62: a missing projection makes the total missing (null), never 0 or a partial sum; nothing placed stays 0.
  const projKnown = projs.every((v) => typeof v === "number" && Number.isFinite(v));
  const totalProj = !projs.length ? 0 : projKnown ? shownTotal(projs) : null;
  return { filled, salaryUsed, salaryLeft: SALARY_CAP - salaryUsed, totalProj, totalOwn: ownUnknown ? null : totalOwn };
}

/** First empty slot legal for `pos`: its own slot(s) first, then FLEX for RB/WR/TE. -1 if none is free. */
function legalSlotIndex(pos) {
  for (let i = 0; i < LINEUP_SLOTS.length; i++) {
    if (!state.slots[i] && LINEUP_SLOTS[i] === pos) return i;
  }
  if (FLEX_POS.has(pos)) {
    for (let i = 0; i < LINEUP_SLOTS.length; i++) {
      if (!state.slots[i] && LINEUP_SLOTS[i] === "FLEX") return i;
    }
  }
  return -1;
}

/** A non-blocking heads-up for Add on a sidelined or projection-less row (🔵 finding 8): Adam may know
 *  better than the board does, so the player is still added — this only tells him why the row looked odd. */
function addWarning(row) {
  const reasons = [];
  const statusKey = (row.status ?? "").trim().toLowerCase();
  if (rowIsOut(row)) {
    const label = STATUS_INFO[statusKey]?.label ?? row.status;
    const tgReason = row.tg?.call === "OUT" ? twoGunOutReason(row) : null;
    if (tgReason) reasons.push(`is ruled out (${tgReason.replace(/\.$/, "")})`);
    else reasons.push(label ? `is listed ${label} and may not play` : "is ruled out");
  }
  if (row.proj == null) reasons.push("has no projection");
  if (!reasons.length) return null;
  return `${row.name} ${reasons.join(" and ")} — added anyway.`;
}

/** Puts him in the first slot his position can fill. True when he went in. Optimizer standard D3 (round 3): the click that puts him in never locks him;
 *  the slots are the base lineup a Build starts from (lockedIds), and his Lock button is his own. */
function addPlayer(row, rowById) {
  const rowId = String(row.id);
  if (state.excludes.has(rowId)) return false;
  const identity = dkIdentity(row);
  const alreadyPlaced = state.slots.some((s) => {
    if (!s) return false;
    const placedRow = rowById.get(String(s.id));
    return placedRow && dkIdentity(placedRow) === identity;
  });
  if (alreadyPlaced) return false;
  // 🔵 finding 4: a player with no DraftKings salary can never be weighed against the cap.
  state.addErrorId = rowId; // whatever this click says is drawn beside his row (row-message.js)
  state.addTone = undefined;
  if (row.salary == null) {
    state.addError = `${row.name} has no DraftKings salary, so he cannot be costed against the cap.`;
    return false;
  }
  const idx = legalSlotIndex(row.pos);
  if (idx === -1) {
    const flexNote = FLEX_POS.has(row.pos) ? " or FLEX" : "";
    state.addError = state.slots.every(Boolean)
      ? LINEUP_FULL_TEXT
      : `No empty ${row.pos}${flexNote} slot is open for ${row.name}.`;
    return false;
  }
  state.slots[idx] = { id: rowId, slot: LINEUP_SLOTS[idx] };
  state.addError = addWarning(row);
  return true;
}

// DECISIONS.md D70: pool Lock = in the base lineup. Unlock releases the lock and leaves a man who was in the lineup before
// it in his slot; one the lock itself put there (state.lockSeated) comes out with it. Lock places him like a click does and then
// locks him (a click alone never does, D3); already placed (under this id, or the same DraftKings player under another id): lock that
// placed copy. Excluded or refused: nothing locks, and addPlayer's state.addError sentence shows.
export function unlockPool(id) {
  const seatedByLock = state.lockSeated.delete(id);
  state.locks.delete(id);
  if (seatedByLock) {
    for (let i = 0; i < state.slots.length; i++) {
      if (state.slots[i] && String(state.slots[i].id) === id) state.slots[i] = null;
    }
  }
  state.addError = null;
}

export function lockPool(id) {
  if (state.excludes.has(id)) return;
  const rowById = new Map((store.get().board?.rows ?? []).map((r) => [String(r.id), r]));
  const row = rowById.get(id);
  if (!row) return;
  state.addError = null;
  const identity = dkIdentity(row);
  const placedSlot = state.slots.find((s) => {
    const placedRow = s ? rowById.get(String(s.id)) : null;
    return placedRow && dkIdentity(placedRow) === identity;
  });
  if (placedSlot) {
    const placedId = String(placedSlot.id);
    // He was in the lineup already, so Unlock leaves him there. One already locked (a man the salary file lists twice, locked from his other row) keeps what his first Lock recorded.
    if (!state.locks.has(placedId)) state.lockSeated.delete(placedId);
    state.locks.add(placedId);
    return;
  }
  // A18 (round 3 fixes): Lock seats a man by the same rules as a click. A row the pool greys (it does not fit the salary left, no seat is open, no figure)
  // is refused with the greying's own sentence beside his row, and nothing locks.
  const pick = poolPickerNow(rowById)(row);
  if (pick.action !== "add" || pick.full) {
    state.addErrorId = String(row.id);
    state.addError = pick.reason;
    state.addTone = undefined;
    return;
  }
  if (addPlayer(row, rowById)) {
    state.locks.add(String(row.id));
    state.lockSeated.add(String(row.id));
  }
}

/** The pool row's Exclude and the player card's: the one toggle. Excluding takes his lock and his slot; the caller redraws. */
export function toggleExclude(id) {
  opt.cashUndo = null; // Cash 3b fix round, 2026-10-17: an exclude after Make them Must is never silently undone by Undo
  if (state.excludes.has(id)) {
    state.excludes.delete(id);
    return;
  }
  state.excludes.add(id);
  state.locks.delete(id);
  state.includes?.delete(id); // excluded is never also in every lineup (crawl F19)
  for (let i = 0; i < state.slots.length; i++) {
    if (state.slots[i] && state.slots[i].id === id) {
      state.slots[i] = null;
      clearAddMessage(); // the slot he held is open again: "no empty slot" is no longer true
    }
  }
}

/** Takes slot `i`'s man out (a click on the filled slot card, the old Clear button's rule): his lock goes, and an Undo made before it is
 *  dropped (Cash 3b fix round 2, 2026-10-17: a cleared slot is never silently refilled by Undo). An empty slot does nothing. */
export function removeSlot(i) {
  const p = state.slots[i];
  if (!p) return;
  state.locks.delete(p.id);
  state.slots[i] = null;
  state.addError = null;
  opt.cashUndo = null;
}

/** A click on his pool row (D81 counterpart of 336c1f5; lineup-view.js classicPickAction drew the action): "add" places him in the first
 *  slot his position can fill, by addPlayer's rules and refusals (excluded, already placed, no salary, no open slot: the sentence shows
 *  under the slots); "remove" takes out every slot holding the same DraftKings player (🔵 finding 6), as removeSlot does. Either drops an
 *  Undo made before it (Cash 3b fix round, 2026-10-17). */
export function pickPoolRow(row, action, rowById) {
  if (!row || (action !== "add" && action !== "remove")) return;
  opt.cashUndo = null;
  if (action === "add") {
    addPlayer(row, rowById);
    return;
  }
  const identity = dkIdentity(row);
  state.slots.forEach((s, i) => {
    const placedRow = s ? rowById.get(String(s.id)) : null;
    if (!placedRow || dkIdentity(placedRow) !== identity) return;
    if (state.locks.has(String(s.id))) {
      // A18: a locked man is not taken out by a click (his row is greyed); Unlock does it
      state.addErrorId = String(row.id);
      state.addTone = undefined;
      state.addError = `${row.name} is locked into your lineup. Unlock him first, or click his slot.`;
      return;
    }
    removeSlot(i);
  });
}

/** Places `entries` ({slot, id}, in any order) into a fresh LINEUP_SLOTS-shaped array, each by its own
 *  `slot` name into the next free slot of that name (🔵 finding 7) — not by its position in the input
 *  array, which need not line up with LINEUP_SLOTS' order. An entry whose slot name has no free slot left
 *  is skipped rather than thrown. Shared by Load and the saved-lineup cards' own roster-order
 *  reconstruction, so both place a saved list the same way. */
export function placeBySlotName(entries) {
  const nextSlots = new Array(LINEUP_SLOTS.length).fill(null);
  for (const entry of entries) {
    const slotName = String(entry?.slot ?? "")
      .trim()
      .toUpperCase();
    const idx = LINEUP_SLOTS.findIndex((s, i) => s === slotName && nextSlots[i] === null);
    if (idx === -1) continue;
    nextSlots[idx] = { id: String(entry.id), slot: slotName };
  }
  return nextSlots;
}
