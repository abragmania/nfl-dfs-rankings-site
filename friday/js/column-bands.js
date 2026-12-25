// NBA parity batch 13 (rules repo 1:17 PM 11-29), item 13: the column band row, from NBA's player-table.js bandRowHtml. A row above the column headings with one tinted title over each
// run of shown columns that belong together; every other run is an empty spacer. Which columns belong to which band is each list's own table (CLASSIC_BAND_OF, SHOWDOWN_BAND_OF); the
// decisions (the runs, whether a band draws at all) are pure and tested (tests/column-bands.test.mjs). NBA's two bands are "Projections / Tonight" and "Season"; NFL has no season figures
// on the player list, so its second band is TwoGun's own columns (Med, Nuke, 3x%, 4x%).
import { escapeHtml } from "./format.js?v=ad2c626766";

/** Band ids: "p" the projection, ownership and value figures (tinted as one band, as NBA's "p"), "t" TwoGun's own figures (quieter, as NBA's "s"). */
export const BANDS = Object.freeze({ p: "Projections", t: "TwoGun" });

/** The classic pool's columns (columns.js CLASSIC_GPP_COLUMNS keys) that sit under a band; Sal, Pos, Tags and the controls (star, thumbs, Lock, NO, Exclude, Min %, Max %) sit under none. */
export const CLASSIC_BAND_OF = Object.freeze({
  proj: "p",
  own: "p",
  value: "p",
  tgMed: "t",
  tgNuke: "t",
  tgP3x: "t",
  tgP4x: "t",
});

/** The Showdown pool's columns (the keys of the resolved figure columns, pool.js poolColumns): the Captain and FLEX lists' projection, ownership and value; the salaries and controls sit under none. */
export const SHOWDOWN_BAND_OF = Object.freeze({ proj: "p", cptProj: "p", ownFlex: "p", ownCpt: "p", value: "p" });

/**
 * The runs of `keys` (the columns drawn, in order): [{ band, n, first }], where `band` is a band id or "" for a run under none, `n` its column count and `first` the index of its first column.
 * Adjacent columns of one band are one run; the same band split by another column is two runs, each titled (NBA's rule: a title spans only columns that touch).
 */
export function bandRuns(keys, bandOf) {
  const runs = [];
  keys.forEach((k, i) => {
    const band = bandOf[k] ?? "";
    const last = runs[runs.length - 1];
    if (last && last.band === band) last.n += 1;
    else runs.push({ band, n: 1, first: i });
  });
  return runs;
}

/** Whether a band row draws at all for `keys`: only when a column under a band is shown (a band with no visible column draws no title; no banded column, no row). */
export const bandsShown = (keys, bandOf) => keys.some((k) => Boolean(bandOf[k]));

/** The band row's markup (a <tr class="bandrow">), or "" when no banded column is shown. A title spans its run's columns (colspan); a run under none is a spacer cell. */
export function bandRowHtml(keys, bandOf) {
  if (!bandsShown(keys, bandOf)) return "";
  const cells = bandRuns(keys, bandOf)
    .map((r) =>
      r.band
        ? `<th class="band g${r.band}" colspan="${r.n}">${escapeHtml(BANDS[r.band])}</th>`
        : `<th class="bandgap" colspan="${r.n}"></th>`,
    )
    .join("");
  return `<tr class="bandrow">${cells}</tr>`;
}
