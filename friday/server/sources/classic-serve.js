// The main-slate board as served from its parts (Sources page plan, "Layer order"; RULES.md D71): the cached inputs, TwoGun's load,
// the week's edits, the choices and Adam's typed numbers through the one pure function applySources (server/rank/select.js), then a Cash
// board's notes. Pure and browser-safe: server/sources/board-view.js runs it for every board the app serves, and the public site runs the
// same code in the visitor's browser on the inputs baked beside the board (GET /api/engine-inputs, server/sources/main-engine-inputs.js;
// site-src/site-main-sources.js), so a tick there makes the board the app would make for it.
import { applySources, ticksTwoGun } from "../rank/select.js?v=b9c8a3f56a";
import { applyPreset, backupFor } from "./selection-core.js?v=b9c8a3f56a";
import { editsMapFor } from "./edits-core.js?v=b9c8a3f56a";
import { cashBoardWithNotes } from "../showdown/override-tabs.js?v=b9c8a3f56a";
import { warn } from "../lib/log.js?v=b9c8a3f56a";

/** The note a board carries when the choices could not be applied and "Our sources" is served instead (the reason goes to the log). */
export const APPLY_FALLBACK_NOTE =
  'The source choices could not be applied, so "Our sources" is shown; the reason is in the server log.';

/**
 * The classic board for one set of choices. `base`: the cached build's inputs (board.js classicInputsOf); `twogun`: { load, snapshot, joined }
 * (board-view.js twogunInputFor); `edits`: { edits, note } (choices.js readEditsFor); `selection`: the choices the board is made from (their
 * effective view); `storedGaps`: { projection, ownership } as stored (a stored "blank" reads as "backup" while TwoGun is ticked, so the board
 * records them for the page); `preset`, `note`: the board's label and its choices note; `overrides`: the typed numbers of the tab served;
 * `cash`: { unreadable, sharedUnreadable } for the Cash tab, null for GPP. A choice that cannot be applied serves "Our sources" with the note.
 */
export function classicBoardOf({ base, twogun, edits, selection, storedGaps, preset, note, overrides, cash = null }) {
  // A week with no TwoGun snapshot shows no TwoGun card (as before) unless the choices tick him, when the card says why he is missing.
  const wanted = twogun.load.status !== "missing" || ticksTwoGun(selection.kinds, ["projection", "ownership"]);
  const inputs = {
    ...base,
    ...(wanted ? { twogun } : {}),
    notes: [...(base.notes ?? []), ...(edits.note ? [edits.note] : [])],
  };
  const opts = {
    selection,
    overrides,
    slateKind: "classic",
    backup: backupFor(selection),
    preset,
    note,
    edits: editsMapFor(edits.edits, inputs.rows),
    storedGaps,
  };
  let board;
  try {
    board = applySources(inputs, opts);
  } catch (e) {
    warn("board view: the source choices could not be applied; the Our sources board is served", {
      error: e?.message ?? String(e),
      stack: e?.stack,
    });
    const ours = applyPreset("ours", selection);
    board = applySources(inputs, {
      ...opts,
      selection: ours,
      backup: backupFor(ours),
      preset: "ours",
      edits: undefined,
      note: APPLY_FALLBACK_NOTE,
    });
  }
  return cash ? cashBoardWithNotes(board, cash) : board;
}

/** The gaps a selection stores (`stored`: the selection as saved, before classicProjectionGaps reads a "blank" as "backup"), for classicBoardOf's storedGaps. */
export const storedGapsOf = (stored) => ({
  projection: stored?.kinds?.projection?.gaps ?? null,
  ownership: stored?.kinds?.ownership?.gaps ?? null,
});

/** A short stable hash of a text (32-bit FNV-1a, 8 hex digits): the one copy, the public site's Sources pages key their stored choices with it too. */
export function hashOf(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(16).padStart(8, "0");
}

/**
 * A short key of a served classic board's figures: its stamp, each man's Proj, Own and Adam's marks on him, its preset and its sentences. The engine
 * inputs carry the key of each board served beside them (main-engine-inputs.js), and the publish and the site compare it with the board baked, so
 * inputs read from another build than the board (a save between the two reads) are never used to remake it. The same for the board as served and
 * as read back from its JSON.
 */
export function classicBoardKey(board) {
  const rows = (board?.rows ?? []).map((r) => [
    r?.id ?? null,
    r?.proj ?? null,
    r?.own ?? null,
    r?.override ?? null,
    r?.starred ?? null,
  ]);
  return hashOf(
    JSON.stringify([
      board?.generatedAt ?? null,
      board?.mode?.preset ?? null,
      board?.mode?.active ?? null,
      board?.recipes ?? null,
      rows,
    ]),
  );
}
