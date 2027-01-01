// The one totals block under a lineup's last slot (optimizer standard A11, A19; 2026-11-03): the builder, every result card and every saved card
// read `Salary used`, `Salary left`, `Proj` and `Own` through these two functions, from the first man in. An empty lineup reads `$0`, the
// full cap and dashes. A total a man's figure is missing from says how many lack it under its label, never zero; a lineup that is not
// loaded says so, each with its reason on hover.
// Pure: tests/optimizer-round2.test.mjs.
import { escapeHtml, money, dec1, pct1 } from "./format.js?v=385718e417";
import { shownTotal } from "./totals.js?v=385718e417";
import { missingCounts, missingText, NOT_LOADED } from "./look-adapter.js?v=385718e417";

const finite = (v) => typeof v === "number" && Number.isFinite(v);

/**
 * The four figures for `men` ({salary, proj, own} of each man placed, a missing figure null or absent). `notLoaded`: a sentence when the lineup
 * itself has not been read (no board yet); then every figure is unknown. Returns { used, left, proj, own, over, fillPct, reasons }, each
 * figure a number or null, `reasons` the sentence for each null one.
 */
export function lineupTotals(men, { cap = 50000, notLoaded = null } = {}) {
  if (notLoaded) {
    return {
      used: null,
      left: null,
      proj: null,
      own: null,
      over: false,
      fillPct: 0,
      notLoaded: true,
      reasons: { used: notLoaded, left: notLoaded, proj: notLoaded, own: notLoaded },
    };
  }
  const list = men ?? [];
  const all = (f) => list.length > 0 && list.every((m) => finite(m?.[f]));
  const sumSalary = all("salary") ? list.reduce((s, m) => s + m.salary, 0) : null;
  const noMan = "no man in this lineup yet";
  const noSalary = "a man in this lineup has no salary or is no longer on this slate";
  const used = list.length === 0 ? 0 : sumSalary;
  const left = used === null ? null : cap - used;
  const own = all("own") ? list.reduce((s, m) => s + m.own, 0) : null;
  const proj = all("proj") ? shownTotal(list.map((m) => m.proj)) : null;
  return {
    used,
    left,
    proj,
    own,
    missing: missingCounts(list),
    over: left !== null && left < 0,
    fillPct: used === null ? 0 : Math.max(0, Math.min(100, (used / cap) * 100)),
    reasons: {
      used: noSalary,
      left: noSalary,
      proj: list.length === 0 ? noMan : "a man in this lineup has no projection or is no longer on this slate",
      own: list.length === 0 ? noMan : "a man in this lineup has no published ownership or is no longer on this slate",
    },
  };
}

/** The block's markup: the cap bar, then the four figures. `extra` (html, optional) follows on a line of its own (a card's meter figures), then `line` (a GPP lineup's popularity line, lineup-contrarian.js). */
export function lineupTotalsHtml(t, { cap = 50000, extra = "", line = "", bar = true, attrs = "" } = {}) {
  const fig = (label, key, value, cls = "") => {
    if (value !== null) return `<span class="lt-fig${cls}"><i>${label}</i> <b>${escapeHtml(value)}</b></span>`;
    const said = missingText(t.missing, key === "left" ? "salary" : key);
    // With no man lacking it: nothing read yet, or (a dash) nobody in the lineup to have a figure.
    const text = said ?? (t.notLoaded ? NOT_LOADED : "—");
    return `<span class="lt-fig${cls}"><i>${label}</i> <b class="lt-dash" title="${escapeHtml(t.reasons[key])}">${text}</b></span>`;
  };
  const left = t.left === null ? null : t.over ? `−${money(-t.left)}` : money(t.left);
  const barHtml = bar
    ? `<div class="salary-bar-track" title="${money(cap)} cap"><div class="salary-bar-fill${t.over ? " over" : ""}" style="width:${t.fillPct}%"></div></div>`
    : "";
  return (
    `<div class="lt" data-lineup-totals${attrs}>${barHtml}<div class="lt-figs">` +
    fig("Salary left", "left", left, t.over ? " lt-over" : "") +
    fig("Proj", "proj", t.proj === null ? null : dec1(t.proj)) +
    fig("Own", "own", t.own === null ? null : pct1(t.own)) +
    `</div>${extra ? `<div class="lt-extra">${extra}</div>` : ""}${line ? `<div class="lt-read">${line}</div>` : ""}</div>`
  );
}
