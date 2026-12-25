// The Cash ranks tab's pure figures (Adam, NBA port 2, "Cash ranks"; the idea of NBA's screen, not its code). The near-best cash lineups
// come from the Optimizer's own cash build (the same request a Cash Build sends, lineup-optimizer.js classicBuildRequest, with the count
// raised): the engine makes the best lineup, then the next best that differs by a man, and so on (multi.js, cash: minUnique 1), so its
// lineups arrive best first. This file cuts them at 1.5% below the best and counts, for each man, the share of those lineups he is in.
// No DOM, no state: cash-ranks-tab.js draws it.

/** Lineups within this percent of the best lineup's total count as near-best. */
export const NEAR_BEST_PCT = 1.5;
/** The most near-best lineups counted; one more is asked for, so a cut that reaches it is known to go further. */
export const NEAR_BEST_CEILING = 200;
/** A share at or above this percent is a must-play. */
export const MUST_PLAY_PCT = 90;
/** The columns, one per position, in roster order. */
export const CASH_RANK_POSITIONS = Object.freeze(["QB", "RB", "WR", "TE", "DST"]);

const finite = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** The cash build's request (the Optimizer's own, `sent`) with the count raised to the ceiling plus one; nothing else changes. */
export function cashRanksRequest(sent) {
  return { ...sent, settings: { ...(sent?.settings ?? {}), count: NEAR_BEST_CEILING + 1 } };
}

/** A lineup's total on the basis the build ranked by: TwoGun's median sum on a median build, else the projection; null when it has none. */
export function lineupTotal(lineup, basis) {
  return finite(basis === "median" ? lineup?.median : lineup?.proj);
}

/** A lineup the engine bent (a setting gave way so a lineup could be made, soft.js): it breaks a setting, so it is never a near-best lineup. */
const isBent = (l) => l?.bent !== undefined && l?.bent !== null && l?.bent !== "";

/**
 * The near-best lineups of a cash answer: `lineups` best first (as the engine serves a cash build), `basis` its basis, `asked` the count the request asked for.
 * Returns { best (the best legal total, or null), cut (the lowest total that counts), within (the near-best lineups, at most the ceiling),
 * capped (true when one past the ceiling is still within the cut, so more exist than are counted), incomplete (true when fewer came back than were
 * asked, as a build ended early does, and the last legal one is still inside the cut, so more may exist), skipped (lineups with no total), bent
 * (lineups a setting gave way for, with their labels) }. Bent and skipped lineups are left out, counted, and never move the best.
 */
export function nearBest(lineups, basis, asked = null) {
  const list = Array.isArray(lineups) ? lineups : [];
  const bentList = list.filter(isBent);
  const bent = { count: bentList.length, labels: [...new Set(bentList.map((l) => String(l.bent)))] };
  const legal = list.filter((l) => !isBent(l));
  const scored = legal.filter((l) => lineupTotal(l, basis) !== null);
  const skipped = legal.length - scored.length;
  if (!scored.length) return { best: null, cut: null, within: [], capped: false, incomplete: false, skipped, bent };
  const best = Math.max(...scored.map((l) => lineupTotal(l, basis)));
  const cut = best * (1 - NEAR_BEST_PCT / 100);
  // Totals are sums of one-decimal figures: a hair of slack keeps a lineup exactly on the cut from being lost to float rounding.
  const inside = (l) => lineupTotal(l, basis) >= cut - 1e-9;
  const inCut = scored.filter(inside);
  const capped = inCut.length > NEAR_BEST_CEILING;
  const short = typeof asked === "number" && list.length < asked;
  return {
    best,
    cut,
    within: inCut.slice(0, NEAR_BEST_CEILING),
    capped,
    incomplete: !capped && short && inside(scored[scored.length - 1]),
    skipped,
    bent,
  };
}

/** The build's own sentence when it ended early (server/lineup/build-control.js stopSentence: Stop, a closed connection, the time limit, a worker that died), else null. */
export function stopNoteOf(notes) {
  return (
    (notes ?? []).find((n) => /^(Stopped:|The build failed part way:|This build reached its)/.test(String(n))) ?? null
  );
}

/** "72 lineups within 1.5% of the best", "1 lineup ...", when the ceiling was reached "200+ lineups ...", and for a build that ended early with the last one still inside "at least 80 lineups ..." (never a short count shown as the whole). */
export function nearBestCountText(count, capped, incomplete = false) {
  const n = capped ? `${NEAR_BEST_CEILING}+` : incomplete ? `at least ${count}` : String(count);
  return `${n} lineup${!capped && !incomplete && count === 1 ? "" : "s"} within ${NEAR_BEST_PCT}% of the best`;
}

/** What a share is out of: "of 72 best lineups"; past the ceiling "of the best 200"; on a build that ended early "of the best 80 found" (the share is over the ones counted). */
export function shareOfText(count, capped, incomplete = false) {
  if (capped) return `of the best ${NEAR_BEST_CEILING}`;
  if (incomplete) return `of the best ${count} found`;
  return `of ${count} best lineup${count === 1 ? "" : "s"}`;
}

/** A man's share as words: "67% of 72 best lineups", or "67% of the best 200" past the ceiling. */
export function shareText(share, count, capped, incomplete = false) {
  return `${Math.round(share)}% ${shareOfText(count, capped, incomplete)}`;
}

/**
 * Each man's share of the near-best lineups. `within`: lineups with `ids`; `rowById`: the board's rows by id; `keyOf(row, id)`: the man's
 * identity (two board rows of one DraftKings man count once; default his id). Returns [{ key, id, row, count, share (0 to 100) }], highest
 * share first, then the higher projection, then the name. A man counts once per lineup. An id the board does not hold is still counted, row null.
 */
export function playerShares(within, rowById, keyOf = (_row, id) => String(id)) {
  const n = Array.isArray(within) ? within.length : 0;
  if (!n) return [];
  const byKey = new Map();
  for (const l of within) {
    const seen = new Set();
    for (const raw of l?.ids ?? []) {
      const id = String(raw);
      const row = rowById?.get(id) ?? null;
      const key = String(keyOf(row, id) ?? id);
      if (seen.has(key)) continue;
      seen.add(key);
      const hit = byKey.get(key);
      if (hit) hit.count++;
      else byKey.set(key, { key, id, row, count: 1 });
    }
  }
  return [...byKey.values()]
    .map((e) => ({ ...e, share: (e.count / n) * 100 }))
    .sort(
      (a, b) =>
        b.share - a.share ||
        (finite(b.row?.proj) ?? -Infinity) - (finite(a.row?.proj) ?? -Infinity) ||
        String(a.row?.name ?? a.id).localeCompare(String(b.row?.name ?? b.id)),
    );
}

/** The must-plays (share at or above MUST_PLAY_PCT) and the rest by position: { must: [...], byPos: { QB: [...], ... } }, each list in share order. A man of no listed position joins no column. */
export function rankColumns(shares) {
  const must = [];
  const byPos = Object.fromEntries(CASH_RANK_POSITIONS.map((p) => [p, []]));
  for (const s of shares ?? []) {
    if (Math.round(s.share) >= MUST_PLAY_PCT) {
      // judged on the share as shown: 89.6% reads 90%, so it is a must-play
      must.push(s);
      continue;
    }
    const pos = String(s.row?.pos ?? "").toUpperCase();
    if (byPos[pos]) byPos[pos].push(s);
  }
  return { must, byPos };
}

/** The best lineup's salary left under the cap; null when its salary is unknown. */
export function salaryLeft(lineup, cap = 50000) {
  const salary = finite(lineup?.salary);
  return salary === null ? null : cap - salary;
}
