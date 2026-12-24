// The Showdown GPP build mode's settings, notes and per-lineup facts (Adam 12-24: "close enough to optimal, but unique
// enough"). The engine (./showdown-multi.js) runs it when settings.gppMode is true: each lineup is drawn a shape in
// proportion to how often the tracked players build it in games of this total (./sd-gpp-shapes.js), then filled with the
// best lineup of that shape within X% of the best lineup's figure and at most N estimated copies, under every existing
// rule (locks, includes, excludes, Max %, minimum unique, Max per team, the lineup rules, Max total own, the cap). A shape
// with no such lineup is skipped and its draws go to the next shape; the skips are named in the notes, never dropped.
// Pure: no files; the copies measurer comes in as a function (../showdown/gpp-copies.js, built in the build's worker).
import { shapeWords, shapeParts } from "./sd-gpp-shapes.js";

const round2 = (n) => Math.round(n * 100) / 100;
const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const GROUP_WORD = { low: "low-total", mid: "mid-total", high: "high-total" };

/** Variance is not used in GPP build mode: the shapes are what vary the lineups, and the within-X% dial reads real figures. */
export const GPP_VARIANCE_SENTENCE =
  "Variance % is not used in GPP build mode: the tracked players' shapes vary the lineups, and the within-% dial reads the real figures.";

/**
 * The GPP build mode's reading of one build: { on: false } when settings.gppMode is not true, else { on: true,
 * withinPct, maxCopies (null: no limit), shapes (the drawn rates, ./sd-gpp-shapes.js shapeRates), group, total, measure }
 * or { error } (a plain sentence; nothing is built). `run`: the engine's args { gpp ({ shapes, group, total }),
 * measureCopies, gppError } as ../lib/build-worker.js hands them in.
 */
export function readGppMode(s, run) {
  if (s?.gppMode !== true) return { on: false };
  const error = gppSetupError(s, run);
  if (error) return { error };
  return {
    on: true,
    withinPct: s.gppWithinPct,
    maxCopies: isNum(s.gppMaxCopies) ? s.gppMaxCopies : null,
    shapes: run.gpp.shapes,
    group: run.gpp.group ?? null,
    total: isNum(run.gpp.total) ? run.gpp.total : null,
    measure: run.measureCopies,
    blanks: Array.isArray(run.copiesBlanks) ? run.copiesBlanks : [], // seats with no copies figure (gpp-copies.js copiesBlanksOf)
  };
}

const seatWord = (seat) => (seat === "CPT" ? "Captain" : "FLEX");

/** The key of one seat in copiesBlankNotes' `exempt` set. */
export const seatKey = (personId, seat) => `${personId}|${seat === "CPT" ? "CPT" : "FLEX"}`;

/**
 * Under a copies limit, the seats with no copies figure (G62: said, never silent). The dials filter only what the builder
 * picks on its own (Adam 12:56 PM 12-24: GPP mode never stops him doing anything he wants), so a locked seat, or an
 * included man's seat, with no figure is built anyway: the limit is not applied to a lineup holding him there (its copies
 * read unknown) and the note names him. A seat with no figure the builder would pick on its own stays out under the limit,
 * named. `blanks`: the readGppMode list; `inPool(personId, seat)`: whether the build could seat him there; `locked`:
 * [{ personId, seat }]; `included`: person ids in every lineup. Returns { notes, exempt } (exempt: a Set of seatKey for the
 * held seats with no figure); empty when the limit is off.
 */
export function copiesBlankNotes(g, { inPool, locked = [], included = [] }) {
  const exempt = new Set();
  if (g.maxCopies === null || !g.blanks.length) return { notes: [], exempt };
  const blank = (p, seat) => g.blanks.some((b) => b.personId === p && b.seat === seat);
  const held = [];
  for (const l of locked) if (blank(l.personId, l.seat)) held.push({ personId: l.personId, seat: l.seat });
  for (const p of included)
    for (const seat of ["CPT", "FLEX"])
      if (blank(p, seat) && !held.some((h) => h.personId === p && h.seat === seat)) held.push({ personId: p, seat });
  for (const h of held) exempt.add(seatKey(h.personId, h.seat));
  const nameOf = (p) => g.blanks.find((b) => b.personId === p)?.name ?? p;
  const notes = [];
  if (held.length) {
    const names = held.map((h) => `${nameOf(h.personId)} (${seatWord(h.seat)})`).join(", ");
    notes.push(
      `GPP build mode: your locked or included ${held.length === 1 ? "man has" : "men have"} no copies figure (no ownership in that seat or no projection), so the ${g.maxCopies}-copies limit is not applied to lineups holding ${held.length === 1 ? "him" : "them"} and their copies are unknown: ${names}.`,
    );
  }
  const heldPeople = new Set([...locked.map((l) => l.personId), ...included]);
  const left = g.blanks.filter((b) => !heldPeople.has(b.personId) && inPool(b.personId, b.seat));
  if (left.length) {
    const names = left.map((b) => `${b.name} (${seatWord(b.seat)})`).join(", ");
    notes.push(
      `GPP build mode: ${left.length} seat${left.length === 1 ? " has" : "s have"} no copies figure (no ownership in that seat or no projection), so the builder does not pick ${left.length === 1 ? "it" : "them"} under the ${g.maxCopies}-copies limit: ${names}.`,
    );
  }
  return { notes, exempt };
}

/** The note when the locks and includes put every lineup more than X% under the best lineup without them: the build goes
 *  on, within X% of the best lineup that holds them (Adam 12:56 PM 12-24: his locks and includes always go through). */
export function heldBelowFloorNote(g, freeBest, heldBest) {
  return `GPP build mode: your locks and includes put every lineup more than ${g.withinPct}% under the best lineup without them (${round2(freeBest)}), so the lineups are built anyway, within ${g.withinPct}% of the best lineup holding them (${round2(heldBest)}).`;
}

/** Why a GPP build mode request cannot run, or null. The route checks the settings first (generate-request.js). */
export function gppSetupError(s, run) {
  if (s.mode === "cash") return "GPP build mode is for GPP lineups, not Cash.";
  if (!isNum(s.gppWithinPct) || s.gppWithinPct < 0 || s.gppWithinPct > 100)
    return "GPP build mode needs a within-% of the best lineup from 0 to 100.";
  if (s.gppMaxCopies !== undefined && s.gppMaxCopies !== null && !(isNum(s.gppMaxCopies) && s.gppMaxCopies > 0))
    return "GPP build mode's most estimated copies must be a number above 0, or blank for no limit.";
  if (run?.gppError) return `GPP build mode could not run: ${run.gppError}`;
  if (!run?.gpp || !Array.isArray(run.gpp.shapes))
    return "GPP build mode could not run: the tracked players' shapes were not given to the build.";
  if (!run.gpp.shapes.length) return "GPP build mode could not run: the tracked players' shapes file holds no shape.";
  if (typeof run.measureCopies !== "function")
    return "GPP build mode could not run: the copies estimate was not given to the build.";
  return null;
}

/** The note when every shape is used up before `count` lineups: none passes the dials and the rules any more. */
export function gppRanOutNote(made, count, g) {
  const limit = g.maxCopies === null ? "" : ` and at most ${g.maxCopies} estimated copies`;
  return `GPP build mode made ${made} of ${count} lineups: no shape the tracked players build has another lineup within ${g.withinPct}% of the best${limit} under your settings and the lineups already made.`;
}

/**
 * The GPP build's notes, for the foot of the result: what the shapes were drawn from, and every skipped shape with the
 * draws it passed on (G62: never dropped silently). `skips`: [{ key, words, moved, to, toWords }].
 */
export function gppSummaryNotes(g, skips, { best, outside = null }) {
  return [...gppPlanNotes(g, skips, { best }), ...outsideNotes(g, outside)];
}

/** The lineups built outside the tracked shapes because of Adam's locks or includes (Adam 12:56 PM 12-24), by why. */
export function outsideNotes(g, o) {
  if (!o) return [];
  const out = [];
  const n = (k) => `${k} lineup${k === 1 ? "" : "s"}`;
  if (o.shape)
    out.push(
      `GPP build mode: ${n(o.shape)} built outside the tracked shapes: no tracked shape the build had left fits your locks and includes.`,
    );
  if (o.copies.length)
    out.push(
      `GPP build mode: every lineup holding your locks and includes is over the ${g.maxCopies}-copies limit, so the lowest-copies ${o.copies.length === 1 ? "one was" : "ones were"} built anyway, outside the tracked shapes (copies ${o.copies.map((c) => round2(c)).join(", ")}).`,
    );
  if (o.plain)
    out.push(
      `GPP build mode: ${n(o.plain)} built outside the tracked shapes and the dials, as the plain best under your locks and includes: nothing else holds them.`,
    );
  return out;
}

function gppPlanNotes(g, skips, { best }) {
  const out = [];
  const totalText = g.total === null ? "no game total on the board" : `game total ${g.total}`;
  const from = g.group === null ? `all nights (${totalText})` : `${GROUP_WORD[g.group]} nights (${totalText})`;
  out.push(
    `GPP build mode: shapes in proportion to the tracked players' builds on ${from}; each lineup the best of its shape within ${g.withinPct}% of the best (${best === null ? "none" : round2(best)})${g.maxCopies === null ? "" : ` and at most ${g.maxCopies} copies`}.`,
  );
  if (skips.length) {
    const moved = skips.reduce((a, k) => a + k.moved, 0);
    const list = skips
      .map((k) => `${k.words}${k.moved ? ` (${k.moved} to ${k.toWords ?? "no shape left"})` : ""}`)
      .join("; ");
    out.push(
      `${skips.length} shape${skips.length === 1 ? " had" : "s had"} no lineup passing the dials and your settings, so ${moved} draw${moved === 1 ? "" : "s"} went to the next shape: ${list}.`,
    );
  }
  return out;
}

/** A shape key's plain words for the notes ("QB captain, 4-2, own QB, ..."), from its parts. */
export function shapeKeyWords(parts) {
  if (!parts) return "an unknown shape";
  const bits = [`${parts.cpt} captain`, `${parts.split} split`];
  if (parts.ownQB === "yes") bits.push("own QB");
  if (parts.oppQB === "yes") bits.push("opp QB");
  bits.push(`${parts.catchers} own WR/TE`);
  if (parts.dst !== "no") bits.push(`${parts.dst} DST`);
  if (parts.k !== "no") bits.push(`${parts.k} K`);
  return bits.join(", ");
}

/**
 * One GPP lineup's facts for its card: { shape (the key), words (shapeWords: "QB captain, own WR + TE, opp WR"), offBest
 * (the best lineup's figure minus this one's, two decimals), copies (the estimate, or null) }. `men`: the six search
 * candidates, the Captain first.
 */
export function gppLineupFacts(men, { bestScore, measure }) {
  const sides = men.map((c) => ({ team: c.team, pos: c.realPos ?? c.pos }));
  const score = men.reduce((a, c) => a + c.score, 0);
  const copies = measure(men);
  return {
    shape: shapeParts(sides).key,
    words: shapeWords(sides),
    offBest: round2(bestScore - score),
    copies: isNum(copies) ? copies : null,
  };
}
