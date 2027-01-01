// The Showdown GPP meter's answer (Adam 12-29: "think what i would actually want to see (that a lineup is too chalky, or too far off
// optimal)", with guidelines and colours that change; his pick, "some combination of A and C"): one verdict in large type, then two
// tiles that take their band's colour, copies and percent off the top projection, each with its own scale and the limits marked on
// it. Pure html; meterHtml (lineup-meter.js) puts it at the top of the strip.
import { escapeHtml } from "../format.js?v=911658cd5d";
import { keyFigHtml, offBestPctText, copiesLabel, projectionLineText } from "./meter-face.js?v=911658cd5d";
import { likelyFactText, likelyBasisText } from "./likely-copies.js?v=911658cd5d";
import { copiesText, soloText } from "./field-explain.js?v=911658cd5d";

/** How far off the top projection the frontier's walk looks (frontier-body.js). */
export const FRONTIER_MAX_OFF = 30;
// Within this many points of the frontier, the gap says nothing: no "just as unique" line.
export const NEAR_FRONTIER_PCT = 1;

// Each scale's bands, best first: `to` is the limit where the band ends (its label on the scale), `warn` what the verdict says.
// Copies: Adam's own guide, 5 or even 10 ways is fine, 12 or more less desirable, about 25 the cutoff (ARCHIVE.md, "His own rough
// estimate"). A figure on a limit goes to the worse band.
export const COPY_BANDS = [
  { word: "Unique", tone: "good", to: 1 },
  { word: "Rare", tone: "fine", to: 10 },
  { word: "Common", tone: "warn", to: 25, warn: "Getting chalky" },
  { word: "Too chalky", tone: "bad", to: null, warn: "Too chalky" },
];
// Percent off the top projection: six Showdown nights' standings (field-explain.js goodVerdict has the results), a figure on a
// limit staying in the better band.
export const OFF_BANDS = [
  { word: "Strong", tone: "good", to: 5 },
  { word: "Solid", tone: "fine", to: 10 },
  { word: "Far off", tone: "warn", to: 15, warn: "Getting far off" },
  { word: "Too far off", tone: "bad", to: null, warn: "Too far off" },
];
// Where the two open ends of the scales are drawn to, layout only.
const COPY_ENDS = [0.1, 250];
const OFF_ENDS = [0, 25];

const isNum = (v) => typeof v === "number" && Number.isFinite(v);

/** The band of an expected-copies figure, classed as it is shown (two significant figures); null when unreadable. */
export function copyBand(copies) {
  if (!isNum(copies) || copies < 0) return null;
  const shown = Number(copies.toPrecision(2));
  return COPY_BANDS.find((b) => b.to === null || shown < b.to);
}

/** The band of a percent under the top projection (19.4 = −19.4%), classed as it is shown (one decimal); null when unreadable. */
export function offBand(off) {
  if (!isNum(off)) return null;
  const shown = Number(off.toFixed(1));
  return OFF_BANDS.find((b) => b.to === null || shown <= b.to);
}

/** The one verdict from both bands: { text, tone }. The worst tone's faults are named, both when both are; a missing half never lets
 *  the lineup read as a good spot, so with nothing wrong in the half that is known there is no verdict (null). */
export function spotVerdict(copy, off) {
  for (const tone of ["bad", "warn"]) {
    const faults = [copy, off].filter((b) => b?.tone === tone).map((b) => b.warn);
    if (faults.length) {
      const text = faults
        .map((f, i) => (i ? f.replace(/^(Getting |T)/, (s) => (s === "T" ? "t" : "")) : f))
        .join(" and ");
      return { text, tone };
    }
  }
  return copy && off ? { text: "Good spot", tone: "good" } : null;
}

/** Where a figure sits along its scale of four equal bands, 0..1, kept clear of the band's own edges so the marker never reads as the next band. */
export function placeOn(bands, band, value, [low, high], log = false) {
  const i = bands.indexOf(band);
  const f = log ? (v) => Math.log10(Math.max(v, low)) : (v) => v;
  const from = f(i ? bands[i - 1].to : low);
  const to = f(band.to ?? high);
  const within = Math.min(0.92, Math.max(0.08, (f(value) - from) / (to - from)));
  return (i + within) / bands.length;
}

/**
 * The frontier's points as percents: [{ off, copies }], copies rising and off falling, from the walk's [{ proj, copies }]
 * and the meter's own top projection. A point that a more unique one already beats is dropped. [] when there is no line.
 */
export function frontierSteps(points, bestProj) {
  if (!Array.isArray(points) || !(bestProj > 0)) return [];
  const rising = points
    .filter((p) => isNum(p?.proj) && isNum(p?.copies))
    .map((p) => ({ off: Math.max(0, ((bestProj - p.proj) / bestProj) * 100), copies: p.copies }))
    .sort((a, b) => a.copies - b.copies || a.off - b.off);
  const out = [];
  for (const p of rising) if (!out.length || p.off < out[out.length - 1].off) out.push(p);
  return out;
}

/** The least off the top projection to be had with no more than `copies` copies, or null when the line does not reach that far up. */
export function frontierOffAt(steps, copies) {
  const within = steps.filter((s) => s.copies <= copies);
  return within.length ? within[within.length - 1].off : null;
}

/** Percent under the top projection in words: "−3.7%", or "the top projection" at it. */
const offWords = (pct) => {
  const text = offBestPctText(-pct);
  return text === "0.0%" ? "the top projection" : text;
};

function scaleHtml(bands, band, place, unit) {
  const parts = bands.map((b) => `<i class="sd-t-${b.tone}${b === band ? " on" : ""}"></i>`).join("");
  const limits = bands
    .filter((b) => b.to !== null)
    .map((b, i) => `<s style="left:${((i + 1) / bands.length) * 100}%">${unit(b.to)}</s>`)
    .join("");
  return `<span class="sd-spot-scale"><span class="sd-spot-bar">${parts}<u style="left:${(place * 100).toFixed(1)}%"></u></span><span class="sd-spot-limits">${limits}</span></span>`;
}

const tileHtml = (band, figure, scale) =>
  `<div class="sd-spot-tile sd-t-${band.tone}"><div class="sd-spot-fig">${figure}<b class="sd-spot-word">${band.word}</b></div>${scale}</div>`;

/**
 * The verdict, the two tiles and the foot for a GPP lineup. `u`: the measured uniqueness, or null when it cannot be measured (its
 * tile is left out); `frontier`: the walk's points, or null while there are none. "" when neither half has a figure.
 */
export function spotHtml(d, u = null, frontier = null) {
  const posted = d?.projection?.posted !== false;
  const off = posted && isNum(d?.gapPct) ? Math.max(0, -d.gapPct) : null;
  const copy = u ? copyBand(u.copies) : null;
  const far = off === null ? null : offBand(off);
  if (!copy && !far) return "";
  const v = spotVerdict(copy, far);
  const tiles = [];
  if (copy) {
    const likely = likelyFactText(u.copies, u.spread);
    const figure = keyFigHtml("sd-kf-copies", escapeHtml(copiesText(u.copies)), escapeHtml(copiesLabel(u.field)), {
      title: likely ? `${likely}. ${likelyBasisText(u.spread)}` : "",
    });
    tiles.push(
      tileHtml(copy, figure, scaleHtml(COPY_BANDS, copy, placeOn(COPY_BANDS, copy, u.copies, COPY_ENDS, true), String)),
    );
  }
  if (far) {
    const figure = keyFigHtml("sd-kf-off", escapeHtml(offBestPctText(d.gapPct)), "off top proj", {
      title: projectionLineText(d),
    });
    tiles.push(
      tileHtml(
        far,
        figure,
        scaleHtml(OFF_BANDS, far, placeOn(OFF_BANDS, far, off, OFF_ENDS), (n) => `−${n}%`),
      ),
    );
  }
  const solo = u ? soloText(u.aloneChance) : null;
  const could = copy && far ? frontierOffAt(frontierSteps(frontier, d.bestProj), u.copies) : null;
  const foot =
    (solo ? `<span class="sd-spot-solo">Solo win <b>${escapeHtml(solo)}</b></span>` : "") +
    (could !== null && off - could >= NEAR_FRONTIER_PCT
      ? `<span class="sd-spot-could" title="Another lineup has no more copies than yours and is this close to the top projection">Just as unique at <b>${escapeHtml(offWords(could))}</b></span>`
      : "");
  return `<div class="sd-spot">
        ${v ? `<div class="sd-spot-verdict sd-t-${v.tone}">${v.text}</div>` : ""}
        <div class="sd-spot-tiles">${tiles.join("")}</div>
        ${foot ? `<div class="sd-spot-foot">${foot}</div>` : ""}
      </div>`;
}
