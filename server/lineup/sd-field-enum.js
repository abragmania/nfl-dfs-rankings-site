// Every legal Showdown lineup of a board, one at a time (data/findings/showdown-table-points-plan-2026-10-26.md, section 3),
// and the table-points histogram the table unit's Z is summed from. Moved here from tools/sd_field_enumerate.mjs (which
// re-exports forEachLegalLineup) so the app and the fit tool share it. The lineups enumerated are the field table's own
// (preparePool in ./sd-field-dp.js), one copy of that membership for the table and this enumeration; the swap
// candidates are wider (./sd-field-swaps.js: every man with a projection and a price, whatever his ownership).
// The histogram (plan section 3, "Z without a third dimension"): table points are a per-lineup property the (salary
// left, projection) table cannot carry, so every legal lineup is visited, its table points computed by the swap index in
// near-constant time, and its ownership weight summed into a (salary-left row, table-points bin) cell: bin 0 holds table
// points exactly 0, bin k (k >= 1) table points from (k - 1) x tableStep up to k x tableStep. Each cell also carries its
// first moment (weight x table points) so the model reads it at its lineups' mean table points, as the field table's
// projection is read at its mean.
// Pure: no files. Browser safety as ./sd-field-dp.js.
import { CPT_MULTIPLIER } from "./showdown.js?v=575d8ee750";
import { preparePool, fieldRefusal, DEFAULT_PROJ_STEP } from "./sd-field-dp.js?v=575d8ee750";
import { tablePointsOf, checkSeatWeights, maxTablePoints, TABLE_RULE } from "./sd-field-swaps.js?v=575d8ee750";
// Nothing is imported from ./sd-field-model.js, so the model may import this file without a cycle.

/** The most legal lineups one enumeration visits before it refuses (plan section 3; the digested nights hold 0.78 to
 *  2.40 million). */
export const MAX_ENUM_LINEUPS = 10000000;
export const DEFAULT_TABLE_STEP = 0.05; // points (plan section 3's proposed tableStep)

const isNum = (v) => typeof v === "number" && Number.isFinite(v);

/** The prepared men by slot, each { idx (pool index), id, team, salary, own, proj (the Captain's at the multiplier), entry }. */
function seatsOf(pool, prep) {
  const where = new Map(pool.map((c, i) => [`${c.slot}|${String(c.personId)}`, i]));
  const pick = (men, slot) =>
    men.map((m) => {
      const idx = where.get(`${slot}|${m.personId}`);
      const entry = pool[idx];
      return {
        idx,
        id: m.personId,
        team: m.team,
        salary: m.salary,
        own: m.own,
        proj: slot === "CPT" ? entry.proj * CPT_MULTIPLIER : entry.proj,
        entry,
      };
    });
  return { cpt: pick(prep.captains, "CPT"), flex: pick(prep.flex, "FLEX") };
}

/** The enumeration over prepared men (the loop of forEachLegalLineup; arguments as there). */
function enumerate(pool, prep, cap, visit, maxLineups) {
  const { cpt, flex } = seatsOf(pool, prep);
  const pick = new Array(5);
  const six = new Int32Array(6);
  let visited = 0;
  for (const c of cpt) {
    const others = flex.filter((m) => m.id !== c.id);
    const n = others.length;
    const budget = cap - c.salary;
    if (budget < 0) continue;
    const sal = others.map((m) => m.salary);
    const own = others.map((m) => m.own);
    const proj = others.map((m) => m.proj);
    const idx = others.map((m) => m.idx);
    const same = others.map((m) => (m.team === c.team ? 1 : 0));
    six[0] = c.idx;
    for (let a = 0; a < n - 4; a++) {
      const sa = sal[a];
      if (sa > budget) continue;
      const oa = c.own * own[a];
      const pa = proj[a];
      for (let b = a + 1; b < n - 3; b++) {
        const sb = sa + sal[b];
        if (sb > budget) continue;
        const ob = oa * own[b];
        const pb = pa + proj[b];
        for (let d = b + 1; d < n - 2; d++) {
          const sd = sb + sal[d];
          if (sd > budget) continue;
          const od = ob * own[d];
          const pd = pb + proj[d];
          for (let e = d + 1; e < n - 1; e++) {
            const se = sd + sal[e];
            if (se > budget) continue;
            const oe = od * own[e];
            const pe = pd + proj[e];
            const sameE = same[a] + same[b] + same[d] + same[e];
            for (let g = e + 1; g < n; g++) {
              const sg = se + sal[g];
              if (sg > budget || sameE + same[g] === 5) continue; // over the cap, or all six from one team
              if (++visited > maxLineups) {
                throw fieldRefusal(
                  `forEachLegalLineup: this board holds more than ${maxLineups.toLocaleString("en-US")} legal lineups, too many to enumerate.`,
                );
              }
              pick[0] = others[a].entry;
              pick[1] = others[b].entry;
              pick[2] = others[d].entry;
              pick[3] = others[e].entry;
              pick[4] = others[g].entry;
              six[1] = idx[a];
              six[2] = idx[b];
              six[3] = idx[d];
              six[4] = idx[e];
              six[5] = idx[g];
              visit(oe * own[g], budget - sg, c.proj + (pe + proj[g]), c.entry, pick, six);
            }
          }
        }
      }
    }
  }
  return visited;
}

/** Throws when a table's members are not the prepared pool's (a table built from another pool: a caller's bug). */
function checkMembers(table, prep) {
  const same = (set, men) => set instanceof Set && set.size === men.length && men.every((m) => set.has(m.personId));
  if (!table.members || !same(table.members.CPT, prep.captains) || !same(table.members.FLEX, prep.flex)) {
    throw new Error(
      "forEachLegalLineup: the field table's men are not this pool's, so the table was built from another pool.",
    );
  }
}

/**
 * Visits every legal lineup of a night's field table once: one Captain and five FLEX the table counts (preparePool's
 * men), no man twice, both teams present, at most the cap. `night`: { table, pool } (the pool that built the table).
 * visit(own, left, proj, cpt, flex, six): own the ownership product (Captain first, then the five in pool order, as the
 * table weighs it), left the salary left in dollars, proj the lineup's exact projection, cpt and flex (a reused array of
 * five) the pool entries, six (a reused Int32Array) the six pool indices, the Captain's entry first. Refuses, in the loop
 * and in a plain sentence, past `maxLineups` legal lineups (default 10,000,000). Returns the number visited.
 */
export function forEachLegalLineup(night, visit, { maxLineups = MAX_ENUM_LINEUPS } = {}) {
  const { table, pool } = night;
  if (!table || !isNum(table.cap)) throw new Error("forEachLegalLineup: the night carries no field table with a cap.");
  if (typeof visit !== "function") throw new Error("forEachLegalLineup: visit must be a function.");
  const prep = preparePool(pool, table.cap, isNum(table.projStep) ? table.projStep : DEFAULT_PROJ_STEP);
  checkMembers(table, prep);
  return enumerate(pool, prep, table.cap, visit, maxLineups);
}

const sameWeights = (a, b) =>
  a && b && typeof a === "object" && typeof b === "object" && a.captain === b.captain && a.flex === b.flex;

/** The histogram's settings from curves-like options, each checked: { tableStep, seatWeights, leftStep }. */
function histogramSettings(opts) {
  if (!opts || typeof opts !== "object") throw new Error("fieldHistogram: the options must be an object.");
  if (opts.tableRule !== undefined && opts.tableRule !== TABLE_RULE) {
    throw fieldRefusal(
      `fieldHistogram: the settings name the table-points rule "${String(opts.tableRule)}"; this app measures "${TABLE_RULE}".`,
    );
  }
  const tableStep = opts.tableStep ?? DEFAULT_TABLE_STEP;
  if (!isNum(tableStep) || !(tableStep > 0) || tableStep > 1)
    throw new Error("fieldHistogram: the table-points step must be a number of points above 0 and at most 1.");
  if (
    opts.seatWeights !== undefined &&
    opts.tableSeatWeights !== undefined &&
    !sameWeights(opts.seatWeights, opts.tableSeatWeights)
  ) {
    throw new Error(
      "fieldHistogram: the settings carry both seatWeights and tableSeatWeights, and they differ; give one.",
    );
  }
  const seatWeights = checkSeatWeights(opts.seatWeights ?? opts.tableSeatWeights ?? { captain: 1, flex: 1 });
  if (opts.leftStep !== undefined && !isNum(opts.leftStep))
    throw new Error("fieldHistogram: the salary-left step must be a number of dollars.");
  return { tableStep, seatWeights, leftStep: opts.leftStep };
}

/**
 * The table-points histogram of a board (plan section 3). `pool`: the field table's pool exactly as fieldTable takes it
 * (each seat's ownership already raised to its seat's exponent by the caller, as the app's fieldPool and the fit's
 * nightOf build it; no exponent is applied here); `index`: buildSwapIndex(pool, { cap }) of this same pool; `opts`:
 * curves-like settings { tableStep (points, default 0.05), seatWeights or tableSeatWeights ({ captain, flex }, default 1
 * and 1; both given must agree), leftStep (dollars; refused unless it is the field table's), tableRule (refused unless
 * "one-swap-v1") }; other keys (ownershipExponents among them) are not read. A lineup's weight is the pool's ownership
 * product, Captain first, as the field table weighs it. Returns { tableRule, cap, leftStep, tableStep, seatWeights,
 * nLeft, nBins, weights, moments, total, lineups, ms }: cell (i, k) is weights[i x nBins + k], salary left i x leftStep
 * dollars (the field table's rows: nLeft and leftStep as fieldTable's), table-points bin k; moments[i x nBins + k] is
 * the summed weight x table points, so moments / weights is the cell's mean table points.
 */
export function fieldHistogram(pool, index, opts = {}) {
  const started = performance.now();
  const st = histogramSettings(opts);
  if (!index || index.pool !== pool)
    throw new Error(
      "fieldHistogram: the swap index was built from another pool; build it with buildSwapIndex for this one.",
    );
  const cap = index.cap;
  const prep = preparePool(pool, cap, DEFAULT_PROJ_STEP);
  const leftStep = prep.leftStep;
  if (st.leftStep !== undefined && st.leftStep !== leftStep)
    throw fieldRefusal(
      `fieldHistogram: salary left on this board moves in steps of $${leftStep}, not the $${st.leftStep} the settings name.`,
    );
  const minCs = prep.captains.length ? Math.min(...prep.captains.map((m) => m.salary)) : cap;
  const nLeft = Math.floor((cap - minCs) / leftStep) + 1; // the field table's rows (./sd-field-dp.js tableDims)
  const nBins = Math.floor(maxTablePoints(index, st.seatWeights) / st.tableStep) + 2;
  const weights = new Float64Array(nLeft * nBins);
  const moments = new Float64Array(nLeft * nBins);
  const { captain: wC, flex: wF } = st.seatWeights;
  const tableStep = st.tableStep;
  const lineups = enumerate(
    pool,
    prep,
    cap,
    (own, left, _proj, _c, _f, six) => {
      const t = tablePointsOf(index, six, wC, wF);
      const k = t === 0 ? 0 : 1 + Math.floor(t / tableStep);
      if (k >= nBins)
        throw new Error(
          `fieldHistogram: a lineup scores ${t} table points, past the ${nBins - 1} bins sized for this board.`,
        );
      const cell = (left / leftStep) * nBins + k;
      weights[cell] += own;
      moments[cell] += own * t;
    },
    MAX_ENUM_LINEUPS,
  );
  let total = 0;
  for (let i = 0; i < weights.length; i++) total += weights[i];
  return {
    tableRule: TABLE_RULE,
    cap,
    leftStep,
    tableStep,
    seatWeights: st.seatWeights,
    nLeft,
    nBins,
    weights,
    moments,
    total,
    lineups,
    ms: performance.now() - started,
  };
}
