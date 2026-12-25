// The Showdown GPP build mode's copies dial (Adam 12-24: "at most N estimated copies"): one lineup's expected copies in
// the field, measured exactly as the lineup meter measures it (RULES.md D82; ./field-figures.js swapMeasurer on the
// board's field table and Z from ./meter-answer.js zFor), so the dial and the card's meter strip read the same figure.
// The fit is not touched: the curves come in as loaded. Built in the build's worker (../lib/build-worker.js) from plain
// data, since a function cannot cross into a worker: the engine's rows (lineupRows of the served board, the same rows
// the meter reads), the board's game line, the checked curves and the field size. Pure: no files.
import { ownershipHalf, projectionHalf, zFor } from "./meter-answer.js?v=08a2aef82e";
import { swapMeasurer } from "./field-figures.js?v=08a2aef82e";
import { SHOWDOWN_CAP } from "../lineup/showdown-multi.js?v=08a2aef82e";
import { refusalSentence } from "../lineup/sd-field-dp.js?v=08a2aef82e";

/**
 * The engine's arguments for a GPP-mode run, from the plain ones that crossed into the worker: args.gpp ({ curves, field,
 * game, shapes, group, total }) turned into args.measureCopies, or args.gppError (the sentence) when the copies cannot be
 * estimated on this board. A run without args.gpp is returned as it is.
 */
export function gppEngineArgs(args) {
  if (!args?.gpp) return args;
  const { curves, field, game } = args.gpp;
  let m;
  try {
    m = gppCopiesMeasurer({ rows: args.rows, game, curves, field });
  } catch (e) {
    // The field model refusing this board (too many cells, an odd price step) is its plain sentence, as the meter says it.
    const why = refusalSentence(e);
    if (!why) throw e;
    m = { error: why };
  }
  return m.error
    ? { ...args, gppError: m.error }
    : { ...args, measureCopies: m.measure, copiesBlanks: copiesBlanksOf(args.rows) };
}

/**
 * The seats with no copies figure (G62: under a copies limit they can never be used, so the build names them): each
 * priced seat whose ownership in that seat is blank, or whose man has no projection, as { personId, name, seat ("CPT" or
 * "FLEX") }. `rows`: lineupRows(board), read the way the measurer reads them.
 */
export function copiesBlanksOf(rows) {
  const own = ownershipHalf(rows);
  const proj = projectionHalf(rows);
  const out = [];
  for (const row of rows) {
    for (const seat of ["CPT", "FLEX"]) {
      const salary = seat === "CPT" ? row.cptSalary : row.salary;
      if (!Number.isInteger(salary)) continue;
      if (own.ownOf(row, seat) === null || proj.projOf(row) === null)
        out.push({ personId: String(row.id), name: row.name, seat });
    }
  }
  return out;
}

/**
 * A copies measurer for one build: men (the six search candidates, the Captain first, each { personId }) -> the expected
 * copies (a number), or null when a man has no ownership in his seat or no projection (such a lineup cannot pass a copies
 * limit). Returns { measure } or { error } (one plain sentence) when the board has no projections or its best lineup
 * cannot be worked out, which the field model needs. `rows`: lineupRows(board); `game`: board.game ({ total, spread,
 * favorite }) or null; `curves`: the checked field curves; `field`: the meter's field size. `cacheKey`: the served board
 * object, when the caller has it (the GPP hint, one request per lineup), so the field table is built once per board and
 * reused; absent, the table is this build's alone.
 */
export function gppCopiesMeasurer({ rows, game, curves, field, cap = SHOWDOWN_CAP, cacheKey = null }) {
  const own = ownershipHalf(rows);
  const proj = projectionHalf(rows);
  if (!proj.posted) return { error: "No projections are posted for this game, so copies cannot be estimated." };
  if (!own.posted) return { error: "No ownership is posted for this game, so copies cannot be estimated." };
  const key = cacheKey ?? { game: game ?? null }; // the field table's cache key (zFor reads its .game for the line)
  const f = zFor(key, own, proj, curves, cap);
  if (f.best === null)
    return { error: "The best possible lineup could not be worked out, so copies cannot be estimated." };
  const measureMen = swapMeasurer({ table: f.table, z: f.z, best: f.best, curves, field });
  const rowOf = new Map(rows.map((r) => [String(r.id), r]));
  const measure = (six) => {
    const men = [];
    for (let i = 0; i < six.length; i++) {
      const row = rowOf.get(String(six[i].personId));
      if (!row) return null;
      const slot = i === 0 ? "CPT" : "FLEX";
      const pct = own.ownOf(row, slot);
      const flexProj = proj.projOf(row);
      const salary = slot === "CPT" ? row.cptSalary : row.salary;
      if (pct === null || flexProj === null || !Number.isInteger(salary)) return null;
      men.push({ id: String(row.id), name: row.name, own: pct / 100, flexProj, salary });
    }
    try {
      return measureMen(men).copies;
    } catch (e) {
      // A man the field table leaves out (a locked man with no usable projection) is the field model's plain refusal:
      // that lineup has no copies figure. Anything else is a bug and is thrown on.
      if (refusalSentence(e)) return null;
      throw e;
    }
  };
  return { measure };
}
