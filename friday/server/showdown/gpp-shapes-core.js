// The tracked shapes file's checks, sentences and the GPP build mode's reading of it (Adam 12-24), pure: ./gpp-shapes-file.js
// reads data/showdown-field/gpp-tracked-shapes.json from the data folder and the public site reads the baked copy
// (site-src/site-showdown.js bakedShapesRead), and both check it here, so the site's GPP build mode is the app's (RULES.md
// D71). No files, no node modules.
import { shapeRates, totalGroup, keyOfParts, TOTAL_GROUPS } from "../lineup/sd-gpp-shapes.js?v=2efd058a98";

export const TRACKED_SHAPES_SCHEMA = "sd-tracked-shapes/2";
export const SHAPES_FILE_SHOWN = "data/showdown-field/gpp-tracked-shapes.json";

/** The sentence for a shapes file that is not there. */
export const shapesMissingSentence = () =>
  `${SHAPES_FILE_SHOWN} is missing, so GPP build mode has no shapes; run tools/sd_tracked_shapes.mjs.`;

/** The sentence for a shapes file that could not be read; `why`: the reason. */
export const shapesUnreadableSentence = (why) => `${SHAPES_FILE_SHOWN} could not be read (${why}).`;

const isNum = (v) => typeof v === "number" && Number.isFinite(v);

/** Why one shape entry cannot be used, or null. */
function shapeProblem(s) {
  if (!s || typeof s !== "object") return "not an object";
  if (typeof s.key !== "string" || !s.parts || typeof s.parts !== "object") return "no key or parts";
  if (keyOfParts(s.parts) !== s.key) return "its parts do not make its key";
  if (!isNum(s.tracked) || s.tracked < 0 || s.tracked > 1) return "its tracked share is not a fraction";
  for (const g of TOTAL_GROUPS) {
    const x = s.groups?.[g];
    if (!x || !isNum(x.tracked) || x.tracked < 0 || x.tracked > 1 || !Number.isInteger(x.nights) || x.nights < 0)
      return `its ${g} group is not a share and a night count`;
  }
  return null;
}

/**
 * The checked file from its text: { file, dropped } (dropped: the count of malformed shape entries, each left out) or
 * { error }. Pure, for the tests.
 */
export function trackedShapesFromText(text) {
  let raw;
  try {
    raw = JSON.parse(text);
  } catch (e) {
    return { error: `${SHAPES_FILE_SHOWN} could not be read as JSON (${e.message}); run tools/sd_tracked_shapes.mjs.` };
  }
  if (raw?.schema !== TRACKED_SHAPES_SCHEMA)
    return {
      error: `${SHAPES_FILE_SHOWN} is not the ${TRACKED_SHAPES_SCHEMA} shapes file (it says ${JSON.stringify(raw?.schema ?? null)}); run tools/sd_tracked_shapes.mjs.`,
    };
  if (!Array.isArray(raw.shapes) || !raw.groups || typeof raw.groups !== "object")
    return { error: `${SHAPES_FILE_SHOWN} has no shapes or no total groups; run tools/sd_tracked_shapes.mjs.` };
  const shapes = raw.shapes.filter((s) => shapeProblem(s) === null);
  const dropped = raw.shapes.length - shapes.length;
  if (dropped * 2 > raw.shapes.length)
    return {
      error: `${SHAPES_FILE_SHOWN}: ${dropped} of ${raw.shapes.length} shapes are malformed (more than half), so it was not used; run tools/sd_tracked_shapes.mjs.`,
    };
  return { file: { ...raw, shapes }, dropped };
}

/**
 * What a GPP-mode build carries into the worker besides the copies inputs: { shapes (sd-gpp-shapes.js shapeRates for this
 * board's total group), group, total, note? } from the checked file and the served board's game line. `note`: the
 * malformed entries left out (G62), when any.
 */
export function gppShapesRun(loaded, board) {
  const total = isNum(board?.game?.total) ? board.game.total : null;
  const group = totalGroup(total);
  const note = loaded.dropped
    ? `${loaded.dropped} malformed shape${loaded.dropped === 1 ? "" : "s"} in ${SHAPES_FILE_SHOWN} ${loaded.dropped === 1 ? "was" : "were"} left out of GPP build mode.`
    : null;
  return { shapes: shapeRates(loaded.file, group), group, total, ...(note ? { note } : {}) };
}

/**
 * A GPP-mode build's plain inputs for the engine's worker, from the shapes read ({ file, dropped } or { error }) and the
 * curves read ({ curves } or { error }): { run: { curves, field, game, shapes, group, total }, note? } or { error } (the
 * shapes file's or the curves file's sentence). The app's route and the site's Generate both build it here.
 */
export function gppRunFrom(loaded, curvesRead, board, field) {
  if (loaded.error) return { error: loaded.error };
  if (curvesRead.error) return { error: `GPP build mode needs the copies estimate: ${curvesRead.error}` };
  const { note, ...shapes } = gppShapesRun(loaded, board);
  return {
    run: { ...shapes, curves: curvesRead.curves, field, game: board.game ?? null },
    ...(note ? { note } : {}),
  };
}
