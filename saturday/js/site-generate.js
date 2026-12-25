// The Optimizer on the public site (DECISIONS.md D69): POST /api/lineup/generate (server/server.js
// handleLineupGenerate) done in the visitor's browser on the published board. tools/publish.mjs copies this file to
// out/js/site-generate.js and the engine, unchanged, to out/server/lineup/ (the same relative path as here), with a
// console logger in place of server/lib/log.js. Pure: no network, no storage, no page; it runs on the page or in
// out/js/opt-worker.js.
//
// The validation, the slate's existing-lineup filter and the response enrichment are the route's own, from
// server/lineup/generate-request.js (copied beside the engine); tests/site-optimizer.test.mjs runs the same cases
// through both as a wiring check.
import { generateLineups } from "../server/lineup/multi.js?v=badcc290a2";
import {
  generateBodyError,
  findGenerateSlate,
  prepareGenerate,
  existingForSlate,
  enrichGenerateResult,
} from "../server/lineup/generate-request.js?v=badcc290a2";
import { prepareFill, classicFillAnswer } from "../server/lineup/classic-fill.js?v=badcc290a2"; // Classic Fill the rest

export { validateGenerateSettings, matchupString } from "../server/lineup/generate-request.js?v=badcc290a2";

/** The route's response envelope (server.js envelope / errorBody). */
export function envelope(body, { ok = true, stale = [] } = {}) {
  return { ok, generatedAt: new Date().toISOString(), stale, ...body };
}
export function errorBody(code, message, stale = []) {
  return envelope({ error: { code, message } }, { ok: false, stale });
}

/** The refusal for a baked board that cannot be searched, or null. */
function boardRefusal(board) {
  if (board && board.ok !== false && Array.isArray(board.rows)) return null;
  return board && board.ok === false && board.error ? board : errorBody("NO_SLATE", "No slate has been uploaded yet.");
}

/**
 * POST /api/lineup/fill's work (server/app-lineup-routes.js handleLineupFill) on baked data: the same arguments as
 * generateResponse (no saved lineups count). The best lineup is searched only when the finishes were found whole, and
 * sends no snapshot, so a Stop during it still answers with the finishes. Returns the route's body.
 */
export function fillResponse({ board, slate, body: rawBody, onLineup, deadline, partial }) {
  const noBoard = boardRefusal(board);
  if (noBoard) return noBoard;
  const body = rawBody ?? {};
  const bodyError = generateBodyError(body);
  if (bodyError) return errorBody("VALIDATION_ERROR", bodyError);
  const slateFound = findGenerateSlate(body.slate, Array.isArray(board.slates) ? board.slates : []);
  if (slateFound.error) return errorBody("VALIDATION_ERROR", slateFound.error);

  const checked = prepareFill(board.rows, slateFound.secondSlate, body.settings);
  if (checked.error) return errorBody("VALIDATION_ERROR", checked.error);
  const search = (settings, extra) =>
    generateLineups({
      rows: checked.rows,
      slate,
      settings,
      existing: [],
      boardMode: board.mode?.cashMode,
      deadline,
      ...extra,
    });

  const stale = Array.isArray(board.stale) ? board.stale : [];
  try {
    const fill = partial ?? search(checked.fillSettings, { onLineup });
    const best = !partial && fill.lineups?.length ? search(checked.bestSettings) : null;
    const answer = classicFillAnswer({
      fill,
      best,
      mode: checked.mode,
      enrich: (result) => enrichGenerateResult(result, checked.rowById),
      requestNotes: checked.notes,
    });
    return envelope(answer, { stale });
  } catch (e) {
    console.error("lineup fill: failed", e);
    return errorBody("LINEUP_FILL_FAILED", "Could not fill the rest of this lineup.");
  }
}

/** The classic Optimizer worker's one entry: a Build, or a Fill the rest (`args.fill`). */
export const classicResponse = (args) => (args.fill ? fillResponse(args) : generateResponse(args));

/**
 * The route's work on baked data. `board`: the baked /api/board body (rows, slates, stale). `slate`: the baked
 * /api/slate body; the engine reads only a salary cap from it, and neither it nor the route's full slate carries
 * one, so both use DraftKings' $50,000 (D1). `body`: the request {slate, settings}. `saved`: this device's saved
 * lineups of the week (every slate); the route's own filter picks the chosen slate's. `onLineup`: the engine's snapshot after each
 * finished lineup (opt-worker.js). `deadline`: epoch ms, only on the page-thread fallback (site-worker.js): the engine ends itself there. `partial`: a build ended early (site-worker.js endedSiteResult), answered in place of a search. Returns the route's body.
 */
export function generateResponse({ board, slate, body: rawBody, saved, onLineup, deadline, partial }) {
  const noBoard = boardRefusal(board);
  if (noBoard) return noBoard;
  const body = rawBody ?? {};
  const bodyError = generateBodyError(body);
  if (bodyError) return errorBody("VALIDATION_ERROR", bodyError);
  const slateFound = findGenerateSlate(body.slate, Array.isArray(board.slates) ? board.slates : []);
  if (slateFound.error) return errorBody("VALIDATION_ERROR", slateFound.error);
  const { secondSlate } = slateFound;

  const checked = prepareGenerate(board.rows, secondSlate, body.settings);
  if (checked.error) return errorBody("VALIDATION_ERROR", checked.error);
  const { rows, rowById, slateIds } = checked;

  const existing = existingForSlate(saved, secondSlate, slateIds, checked.settings.mode);

  const stale = Array.isArray(board.stale) ? board.stale : [];
  try {
    // Cash mode job 2b, 2026-10-17: the Cash basis the board was baked with (board.mode.cashMode, select.js modeOf), as the
    // app reads it; a board baked without one is refused by cash.js cashBasis.
    const result =
      partial ??
      generateLineups({
        rows,
        slate,
        settings: checked.settings,
        existing,
        boardMode: board.mode?.cashMode,
        onLineup,
        deadline,
      });
    return envelope(enrichGenerateResult(result, rowById, checked.notes), { stale });
  } catch (e) {
    console.error("lineup generate: failed", e);
    return errorBody("LINEUP_GENERATE_FAILED", "Could not make lineups.");
  }
}
