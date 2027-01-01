// The Showdown salary-used page (public/showdown-salary.html; Adam 2026-10-18, rebuilt 12-24): how many entered lineups spent each exact $500
// of the salary cap. It opens on all GPP nights together, each night weighted the same, with one night at a time in the picker and CASH on
// its own (never pooled with GPP, R102). The figures come from GET /api/showdown/salary-used (server/showdown/salary-field.js, from the
// contest digests). On the public site tools/publish.mjs rewrites that one URL in this file to the baked copy, baked/showdown/salary-used.json (D71).
import "../look-only.js?v=df7ae1e7e5"; // before every other import: under ?look=1 no request may leave without its header
import { escapeHtml, money } from "../format.js?v=df7ae1e7e5";

const BAND_STEP = 500;
const SALARY_CAP = 50000;
export const TAIL_SHARE = 0.1; // bands under the last one with at least this percent of lineups fold under one line
// A CASH night's field is a few hundred lineups, where one lineup alone passes TAIL_SHARE and held rows of empty bands in the open.
const CASH_NIGHT_TAIL_SHARE = 1;
const KINDS = [
  ["gpp", "GPP"],
  ["cash", "CASH"],
];

const fmt = (n) => n.toLocaleString("en-US");
const share = (percent) => (percent > 0 && percent < 0.05 ? "<0.1%" : `${percent.toFixed(1)}%`);

/** "$49,500 to $49,999"; the cap is a band of its own. */
export const bandLabel = (band) =>
  band >= SALARY_CAP ? money(band) : `${money(band)} to ${money(band + BAND_STEP - 1)}`;

const nightName = (n) => `${n.game ?? n.key}${n.date ? ` ${n.date}` : ""}`;

function barRow(row, max) {
  const count = row.count === undefined ? "" : fmt(row.count);
  const zero = row.percent === 0 && !row.count ? " data-zero" : ""; // a band nobody spent is drawn dim
  return (
    `<div class="su-row"${zero}><span class="su-label">${escapeHtml(bandLabel(row.band))}</span>` +
    `<span class="su-track"><span class="su-bar" style="width:${((row.percent / max) * 100).toFixed(2)}%"></span></span>` +
    `<span class="su-count">${count}</span><span class="su-pct">${share(row.percent)}</span></div>`
  );
}

/** One bar per band, the widest the largest share; the thin bands at the bottom fold under one line that says how many and how much. `kind`: "GPP" or "CASH". */
export function barsHtml(rows, kind, minShare = TAIL_SHARE) {
  const max = Math.max(...rows.map((r) => r.percent), 0) || 1;
  const last = rows.findLastIndex((r) => r.percent >= minShare);
  const shown = last < 0 ? rows : rows.slice(0, last + 1);
  const tail = rows.slice(shown.length);
  const fold = tail.length
    ? `<details class="su-tail"><summary>${tail.length} more ${kind} band${tail.length === 1 ? "" : "s"} under ${money(shown.at(-1).band)} (${share(tail.reduce((s, r) => s + r.percent, 0))} of lineups)</summary>${tail.map((r) => barRow(r, max)).join("")}</details>`
    : "";
  // The column titles, shown on a phone only; the all-nights view has no counts, so it titles only the share.
  const counted = rows.some((r) => r.count !== undefined) ? "Lineups" : "";
  const head = `<div class="su-cols"><span></span><span></span><span>${counted}</span><span>Share</span></div>`;
  return head + shown.map((r) => barRow(r, max)).join("") + fold;
}

/** The bottom lines of a selection: what was left out and why, each only when there is something. */
function leftOutHtml(x, kind) {
  const lines = [];
  if (x.leftOut.noPrice)
    lines.push(`${fmt(x.leftOut.noPrice)} ${kind} lineups left out: they hold a man with no price.`);
  if (x.leftOut.overCap) lines.push(`${fmt(x.leftOut.overCap)} ${kind} lineups left out: over $50,000.`);
  if (x.noTeam) lines.push(`${fmt(x.noTeam)} ${kind} entries are not in the digests: a man's team is unknown.`);
  if (x.noLineup) lines.push(`${fmt(x.noLineup)} ${kind} entries had no lineup.`);
  return lines.map((l) => `<p class="tab-note su-source">${l}</p>`).join("");
}

/** The bars and their notes, in two boxes: a desktop lays the notes beside the bars. */
const bodyHtml = (bars, notes) =>
  `<div class="su-body"><div class="su-bars">${bars}</div><div class="su-notes">${notes}</div></div>`;

/** The view for `kind` ("gpp" or "cash") and `key` ("all" or a night's key; an unknown one reads as all). */
export function viewHtml(data, kind, key = "all") {
  const name = kind === "cash" ? "CASH" : "GPP";
  const view = data[kind];
  if (!view?.nights?.length) return `<p class="tab-note">No ${name} contest is stored yet.</p>`;
  const night = view.nights.find((n) => n.key === key);
  if (night) {
    const head = `<p class="tab-note su-head"><strong>${name} &middot; ${escapeHtml(nightName(night))}</strong> &middot; ${fmt(night.lineups)} ${name} lineups counted${night.contests > 1 ? ` from ${night.contests} ${name} contests` : ""}</p>`;
    const copied = night.copiedPrices
      ? `<p class="tab-note su-source">${name} prices: ${escapeHtml(night.copiedPrices)}.</p>`
      : "";
    const bars = night.rows.length
      ? barsHtml(night.rows, name, kind === "cash" ? CASH_NIGHT_TAIL_SHARE : TAIL_SHARE)
      : `<p class="tab-note">No ${name} lineup of this night could be counted.</p>`;
    return head + bodyHtml(bars, copied + leftOutHtml(night, name));
  }
  const { all } = view;
  const several = all.contests > all.nights ? `; the ${name} contests of one night count as that one night` : "";
  const copied = view.nights
    .filter((n) => n.copiedPrices)
    .map(
      (n) =>
        `<p class="tab-note su-source">${name} ${escapeHtml(nightName(n))} prices: ${escapeHtml(n.copiedPrices)}.</p>`,
    )
    .join("");
  return (
    `<p class="tab-note su-head"><strong>${name} &middot; all ${all.nights} night${all.nights === 1 ? "" : "s"}</strong> &middot; ${fmt(all.lineups)} ${name} lineups, each night weighted the same</p>` +
    bodyHtml(
      barsHtml(all.rows, name),
      `<p class="tab-note su-source">${name} share of a band: the average of the nights' own shares${several}. Source: DraftKings ${name} contest standings; salary is the Captain at his Captain price plus five FLEX.</p>` +
        leftOutHtml(all, name) +
        copied,
    )
  );
}

/** The lines about files the page could not use. */
export function filesHtml(data) {
  const lines = (data.unreadable ?? []).map(
    (u) => `Contest file ${escapeHtml(u.file)} is left out: ${escapeHtml(u.reason)}.`,
  );
  return lines.map((l) => `<p class="tab-note su-source">${l}</p>`).join("");
}

/** The picker's options for `kind`: all nights first, then each night, newest first. */
export function pickerHtml(data, kind, key) {
  const name = kind === "cash" ? "CASH" : "GPP";
  const nights = data[kind]?.nights ?? [];
  return [
    { key: "all", label: `All ${name} nights` },
    ...nights.map((n) => ({ key: n.key, label: `${name} ${nightName(n)}` })),
  ]
    .map(
      (o) => `<option value="${escapeHtml(o.key)}"${o.key === key ? " selected" : ""}>${escapeHtml(o.label)}</option>`,
    )
    .join("");
}

/** True when the page before this one was the app's front page: same origin, and the folder this page sits in (or its index.html), so history can go back to it. Works under a sub-path such as the public site's. */
export function cameFromApp(referrer, origin, pagePath = "/showdown-salary.html") {
  try {
    const u = new URL(referrer);
    const dir = pagePath.slice(0, pagePath.lastIndexOf("/") + 1);
    return u.origin === origin && (u.pathname === dir || u.pathname === `${dir}index.html`);
  } catch {
    return false; // no referrer, or not a URL
  }
}

/** A Showdown key, as server/showdown/parse.js reads one (2026-w06-SEADEN); the browser cannot import the server's copy. */
export const SHOWDOWN_KEY_RE = /^\d{4}-w(\d{2}|XX)-[A-Z]{2,3}[A-Z]{2,3}$/;

/** Where "Back to the app" goes without history: that Showdown view when ?from=<key> is a valid key, else the app's front page. Relative, so it works on localhost and under the public site's sub-path. */
export function backTarget(search) {
  const from = new URLSearchParams(search).get("from");
  return from && SHOWDOWN_KEY_RE.test(from) ? `./#sd=${encodeURIComponent(from)}` : "./";
}

/** "Back to the app" returns by history when the page before was the app, else to the Showdown view named in ?from=, else the front page. */
function wireBack(button) {
  if (!button) return;
  button.addEventListener("click", () => {
    if (cameFromApp(document.referrer, window.location.origin, window.location.pathname) && window.history.length > 1)
      window.history.back();
    else window.location.assign(backTarget(window.location.search));
  });
}

async function init() {
  wireBack(document.getElementById("su-back"));
  const kinds = document.getElementById("su-kinds");
  const picker = document.getElementById("su-night");
  const view = document.getElementById("su-view");
  let data;
  try {
    const res = await fetch("baked/showdown/salary-used.json" + "?t=" + Date.now(), { cache: "no-cache" }); // Part 4 item 7: the site's baked copy is cached ten minutes; unique address and revalidate
    data = await res.json();
    if (!data?.ok) throw new Error(data?.error?.message ?? `status ${res.status}`);
  } catch (e) {
    view.innerHTML = `<p class="tab-note">The salary-used figures could not be loaded (${escapeHtml(e.message)}).</p>`;
    return;
  }
  let kind = "gpp";
  let key = "all";
  const show = () => {
    kinds.querySelectorAll(".chip").forEach((b) => b.classList.toggle("active", b.dataset.kind === kind));
    picker.innerHTML = pickerHtml(data, kind, key);
    view.innerHTML = viewHtml(data, kind, key) + filesHtml(data);
  };
  kinds.innerHTML = KINDS.map(
    ([id, label]) => `<button type="button" class="chip toggle-chip" data-kind="${id}">${label}</button>`,
  ).join("");
  kinds.addEventListener("click", (e) => {
    const b = e.target.closest(".chip");
    if (!b) return;
    kind = b.dataset.kind;
    key = "all";
    show();
  });
  picker.addEventListener("change", () => {
    key = picker.value;
    show();
  });
  show();
}

if (typeof document !== "undefined" && document.getElementById("su-view")) {
  const { wireThemeToggle } = await import("../header.js?v=df7ae1e7e5");
  wireThemeToggle(document.getElementById("theme-toggle-btn"));
  init();
}
