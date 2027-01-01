// The one lineup row of the copied NBA look (PROJECT.md Part 4 item 5, optimizer standard A5): slot box first, team logo, name, the muted matchup right after the name, the swap arrow where a screen has one, then salary, projection and ownership, and on the working lineup a padlock.
// Every lineup presentation in classic draws this row (the working lineup, the built cards, the saved cards). A missing figure is a dash with its reason, never zero. Markup only.
import { escapeHtml, money } from "./format.js?v=9faa2c8fb5";
import { teamLogoHtml, playerTagHtml } from "./player-row.js?v=9faa2c8fb5";
import { teamColours } from "./lineup-card.js?v=9faa2c8fb5";
import { liftForDark } from "./team-palette.js?v=9faa2c8fb5";
import {
  moneyText,
  projText,
  ownText,
  valueText,
  missingText,
  MISSING_WHY,
  NO_FIGURE,
  NO_OWN,
  NO_PROJ,
  NO_SALARY,
  NOT_LOADED,
} from "./look-adapter.js?v=9faa2c8fb5";
import { TAG_TITLE } from "./card-gone.js?v=9faa2c8fb5";
import { lineupOutTagHtml, outReasonText } from "./table.js?v=9faa2c8fb5";

// The look's two row icons (the padlock on the working lineup and in the pool, the Exclude mark in the pool).
export const LOCK_ICON = `<svg width="13" height="13" style="width:0.8125rem;height:0.8125rem" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><rect x="5" y="11" width="14" height="9"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>`;
export const EXCLUDE_ICON = `<svg width="13" height="13" style="width:0.8125rem;height:0.8125rem" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M6.3 17.7 17.7 6.3"/></svg>`;

/** The look's team tint for `team` (--t1, --t2): the slate palette's colour, lifted on the dark page so a dark colour still reads; the light page takes it as it is. */
export function teamVars(team, palette = null) {
  const { colour, alt } = teamColours(palette, team);
  const dark = typeof document === "undefined" || document.documentElement?.dataset?.theme !== "light";
  return `--t1:${escapeHtml(dark ? liftForDark(colour) : colour)};--t2:${escapeHtml(alt)}`;
}

/** "Jahmyr Gibbs" to "J. Gibbs" (a row shows it only when the whole name does not fit, fitNames). */
export function shortName(name) {
  const t = String(name ?? "")
    .trim()
    .split(/\s+/);
  return t.length > 1 ? `${t[0][0]}. ${t.slice(1).join(" ")}` : String(name ?? "");
}

// A missing figure reads in words (R118); with no `words` (Value, whose cause the Proj cell already names) the cell is empty and its hover says why.
const fig = (cls, value, why, words = null) =>
  value !== NO_FIGURE
    ? `<span class="${cls}">${escapeHtml(value)}</span>`
    : words
      ? `<span class="${cls}"><span class="miss" title="${escapeHtml(why)}">${escapeHtml(words)}</span></span>`
      : `<span class="${cls}" title="${escapeHtml(why)}"></span>`;

/** The name cell: the name (opens his card, data-card-id on the row), the muted matchup, his status tag. */
function nameCell(man, note, noteHtml = "", showPos = false) {
  const outTag = man.tag === "now Out" || man.tag === "Out"; // NBA parity batch 7: the red Out tag of a card (card-gone.js goneTag)
  const matchup =
    man.stamp || outTag
      ? ""
      : man.matchup
        ? `<span class="slt" title="${escapeHtml(`${man.team ?? ""} ${man.matchup}`)}">${escapeHtml(man.matchup)}${man.tip ? ` · ${man.tip.time ? escapeHtml(man.tip.time) : missDash(man.tip.why)}` : ""}</span>`
        : "";
  const stamp = man.stamp ? stampHtml(man) : "";
  // The card's own red tag says "Out", so the red OUT badge beside it would say it twice and push the longest name off the row (a name's short form
  // is 109px of a cell 86px wide with both at 1920): the tag carries the badge's reason on its hover instead. A man Out on the card with no OUT badge (a flag-only feed word) keeps his status tag.
  const badge = outTag ? lineupOutTagHtml(man.tagRow) : "";
  const tag = badge ? "" : playerTagHtml(man.tagRow);
  const pos =
    showPos && man.pos
      ? `<span class="pos pos-${escapeHtml(String(man.pos).trim().toLowerCase())}">${escapeHtml(man.pos)}</span>`
      : ""; // where the slot box does not name the position (a Showdown's every FLEX seat); the class gives it the player list's hue
  // The tag follows the status tag; the game stamp ends the name cell, right-aligned.
  const goneTitle = [TAG_TITLE[man.tag], badge ? outReasonText(man.tagRow) : "", man.tagNote ?? ""]
    .filter(Boolean)
    .join(". ");
  const gone = man.tag ? `<span class="gone" title="${escapeHtml(goneTitle)}">${escapeHtml(man.tag)}</span>` : "";
  return `<div class="sn"><div class="sn1"><button type="button" class="pn player-name" data-short="${escapeHtml(shortName(man.name))}" title="Open ${escapeHtml(man.name)}'s card">${escapeHtml(man.name)}</button>${pos}${matchup}${tag ? `<span class="tagw">${tag}</span>` : ""}${gone}${noteHtml ? `<span class="slnote">${noteHtml}</span>` : note ? `<span class="slnote">${escapeHtml(note)}</span>` : ""}${stamp}</div></div>`;
}

const missDash = (why) => `<span class="miss" title="${escapeHtml(why)}">${NO_FIGURE}</span>`;

/** NBA parity batch 7 (NBA card-row.js gameStampHtml): the muted matchup the row already shows, then the kickoff time ("@MIN 1:00pm"), the time dimmed (gst) once the game has started;
 *  a missing opponent or kickoff is the dash with its reason, never a made-up time. `man.stamp`: card-gone.js gameStamp's answer. */
function stampHtml(man) {
  const { time, started, why } = man.stamp;
  const opp = man.matchup ? escapeHtml(man.matchup) : missDash("no opponent in this slate file");
  const when = time ? `<span class="gtm${started ? " gst" : ""}">${escapeHtml(time)}</span>` : missDash(why);
  return `<span class="gmx" title="${escapeHtml(`${man.team ?? ""} ${man.matchup ?? ""}`.trim())}">${opp} ${when}</span>`;
}

export const logo = (team) =>
  teamLogoHtml(team, "logo sm", 20) || `<span class="chipx sm">${escapeHtml(team ?? "")}</span>`; // a team with no logo keeps its abbreviation (D80)

/**
 * One row. `man`: look-adapter.js lookMan; `slot`: the roster slot's name; `kind`: "card" (a built or saved lineup) or "work" (the working lineup); `locked`: the padlock's green;
 * `palette`: the slate's team colours; `swap`: the swap button's markup (only where a screen has one); `ctl`: the padlock cell (working lineup only); `attrs`, `cls`: the row's own hooks and extra classes; `note`: a short word beside the name ("not on slate", "WANT");
 * `noteHtml`: the same place with markup already made (the Showdown's slot notes carry a hover), which wins over `note`; `showPos`: the man's position chip after his name;
 */
export function lookRowHtml(
  man,
  {
    slot,
    kind = "card",
    locked = false,
    palette = null,
    swap = "",
    ctl = "",
    attrs = "",
    cls = "",
    note = "",
    noteHtml = "",
    showPos = false,
  },
) {
  const valueFig = kind === "work" ? fig("sv", valueText(man.value), MISSING_WHY.value) : ""; // NBA's per-row Value, on the working lineup only (the board row's own Val, empty when it has none)
  const figures = `${swap}${fig("ss", moneyText(man.salary), MISSING_WHY.salary, NO_SALARY)}${fig("sp", projText(man.proj), MISSING_WHY.proj, NO_PROJ)}${valueFig}${fig("so", ownText(man.own), MISSING_WHY.own, NO_OWN)}${ctl}`;
  const cardId = man.id != null ? ` data-card-id="${escapeHtml(man.id)}"` : "";
  const classes =
    kind === "work"
      ? `crow wkr tm${locked ? " locked" : " hand"}${cls ? ` ${cls}` : ""}`
      : `crow lead tm lr${locked ? " locked" : ""}${cls ? ` ${cls}` : ""}`; // a row with a swap button takes its column by :has(>.swp) (optimizer-rows.css), so the row's classes stay as they were
  return `<div class="${classes}"${cardId} style="${teamVars(man.team, palette)}"${attrs ? ` ${attrs}` : ""}><span class="sl" title="Roster slot ${escapeHtml(slot)}">${escapeHtml(slot)}</span>${logo(man.team)}${nameCell(man, note, noteHtml, showPos)}${figures}</div>`;
}

/** A card's tiny muted title row over its seat rows: Sal, Proj and Own over the three figure columns, in the rows' own columns (Adam's iPad walk of 12-24). `swap`: the card's rows carry a swap button, so the row keeps its column. */
export function lookHeadRowHtml({ swap = false } = {}) {
  return `<div class="lrh crow lead lr" aria-hidden="true"><span class="sl"></span><span class="lrh-logo"></span><div class="sn"></div>${swap ? `<span class="swp lrh-gap"></span>` : ""}<span class="ss">Sal</span><span class="sp">Proj</span><span class="so">Own</span></div>`;
}

/** The working lineup's title row, on both Optimizer panels. The second copy heads the second column of seats where a window sets them in two (list-look.css); it is not drawn anywhere else. */
export function workHeadHtml() {
  return `<div class="wkh"><span>Slot</span><span class="wkhp">Player</span><span>Salary</span><span>Proj</span><span>Value</span><span>Own</span><span></span></div>`;
}

/** An open slot: the slot box and the word (`Empty`, `Not on this slate`) only, as NBA's card-row draws an open seat (Adam 11-23: no how-to-fill text). `kind` as lookRowHtml. */
export function lookEmptyRowHtml(slot, word = "Empty", { kind = "work", attrs = "", cls = "" } = {}) {
  return `<div class="crow ${kind === "work" ? "wkr" : "lead lr"} empty${cls ? ` ${cls}` : ""}"${attrs ? ` ${attrs}` : ""}><span class="sl">${escapeHtml(slot)}</span><div class="sn"><b>${escapeHtml(word)}</b></div></div>`;
}

/**
 * The working lineup's totals line (the approved look, one copy for the classic and the Showdown panel): the cap bar, then Salary left, Proj, Own, Per seat and Value at card-footer size.
 * Salary used is not shown (Adam 12-29); its hidden first span stays, because the look's CSS seats the figures by position.
 * `t`: look-adapter.js lookTotals' figures ({used, left, proj, own, value, over, fillPct, missing}; a figure a man lacks is null and its place says how many lack it, never 0); `cap`: DraftKings' cap;
 * `perOpen`: the words for Per seat (null draws none), `perOpenTitle` its hover; `attrs`: the block's own hooks.
 */
export function lookCapHtml(t, { cap = 50000, why = "", perOpen = null, perOpenTitle = "", attrs = "" } = {}) {
  const word = (text) => `<b><span class="miss" title="${escapeHtml(why)}">${text}</span></b>`;
  // No total without every man's figure: the count in words stands where the figure would, under its label (R118); with nothing to count the board has not been read.
  const total = (label, key, value, text, spanAttrs = "") =>
    `<span${spanAttrs}>${label} ${value !== null ? `<b>${text(value)}</b>` : word(missingText(t.missing, key) ?? NOT_LOADED)}</span>`;
  const left = t.over
    ? `<span class="overcap">Salary left <b>−${money(-t.left)}</b></span>`
    : total("Salary left", "salary", t.left, money);
  // No man picked (nothing spent): Proj, Own and Value show nothing. Their empty spans stay, the look's CSS seats the figures by position.
  const figure = (label, key, value, text) => (t.used === 0 ? "<span></span>" : total(label, key, value, text));
  // Value is what Proj and Salary left already say is missing, so it is dropped rather than said twice.
  const tval = ` class="tval" title="Projection per $1,000 of salary used"`;
  const value =
    t.used === 0 || t.value === null
      ? `<span${tval}></span>`
      : `<span${tval}>Value <b>${t.value.toFixed(2)}</b></span>`;
  return `<div class="cap"${attrs ? ` ${attrs}` : ""}><div class="capbar${t.over ? " over" : ""}"><i style="width:${t.fillPct}%"></i></div><div class="capt"><span style="display:none"></span>${left}${figure("Proj", "proj", t.proj, (v) => escapeHtml(projText(v)))}${figure("Own", "own", t.own, (v) => escapeHtml(ownText(v)))}${perOpen ? `<span class="perop" title="${escapeHtml(perOpenTitle)}">Per seat <b>${escapeHtml(perOpen)}</b></span>` : ""}${value}</div></div>`;
}

/** The working lineup's padlock: green while locked (a click unlocks, D70), else a plain padlock (a click locks him in). Lineup.js wires data-action="row-lock" as the pool's. */
export function padlockHtml(id, locked) {
  const title = locked ? "Locked. Click to unlock" : "Lock him";
  return `<button type="button" class="${locked ? "lkd" : "lkb"}" data-action="row-lock" data-id="${escapeHtml(id)}" title="${title}" aria-label="${title}" aria-pressed="${locked}">${LOCK_ICON}</button>`;
}

// To the fraction of a pixel: whole-pixel widths can read equal while the browser still cuts the text ("Derrick Hen…" needed 85.1 of 84.1, the 👁 look 12-31).
const over = (el) => {
  if (el.scrollWidth > el.clientWidth) return true;
  if (typeof document === "undefined" || typeof document.createRange !== "function" || !el.getBoundingClientRect)
    return false;
  const r = document.createRange();
  r.selectNodeContents(el);
  return r.getBoundingClientRect().width > el.getBoundingClientRect().width + 0.05;
};
// The name itself is cut, or its line (name, tag, matchup) no longer fits: a classic card's name never shrinks, so it is the line or the matchup that runs over.
const spills = (name, line) =>
  over(name) || (line !== null && (over(line) || [...line.querySelectorAll(".gmx")].some(over)));

/** Brings long names down to their short form where the whole name does not fit its row (NBA's own fitNames); a line still too long for that is marked to wrap (snwrap), never cut. */
export function fitNames(root = typeof document !== "undefined" ? document : null) {
  fitCardNames([root]);
  fitListNames(root);
  watchCards(root);
}

function fitCardNames(roots) {
  // Every name is measured before any is changed, then changed together: a change between two measurements makes the browser lay the whole page out again, once a name, and
  // with a day's lineups built each click took seconds (Adam, 11:55 AM 12-27).
  const found = roots.flatMap((root) => [...(root?.querySelectorAll?.(".crow .pn[data-short]") ?? [])]);
  const names = found.map((b) => ({
    b,
    line: b.closest?.(".sn1") ?? null,
  }));
  // The whole name goes back before measuring: one shortened in a narrower moment (before the column or the font settled) would stay short.
  for (const { b, line } of names) {
    line?.classList.remove("snwrap", "notime", "nogame");
    if (b.dataset.full) b.textContent = b.dataset.full;
  }
  const long = names.filter(({ b, line }) => spills(b, line));
  // In a seat row of the working lineup a first name of one or two letters stays whole ("KC"): cutting it saves almost nothing and reads as another man. The line wraps instead.
  const keepsFirst = (b) => Boolean(b.closest?.(".lu.wk")) && /^\s*(?:\p{L}\.?){2}\s/u.test(b.textContent);
  for (const { b } of long) {
    if (keepsFirst(b)) continue;
    b.dataset.full = b.textContent;
    b.textContent = b.dataset.short;
  }
  const still = long.filter(({ b, line }) => line && spills(b, line));
  // The Lineups tab's cards (Recently generated and Saved) never wrap a row: the kickoff's time goes, then the whole stamp, and the stylesheet ends a name still too long in dots.
  // A desktop only, where the stylesheet hides what these classes name; a phone and an iPad keep the wrap.
  const desktop = globalThis.matchMedia?.("(min-width: 1400px) and (pointer: fine)").matches;
  const oneRow = desktop ? still.filter(({ line }) => line.closest?.(ONE_ROW)) : [];
  for (const { line } of still) if (!oneRow.some((n) => n.line === line)) line.classList.add("snwrap");
  for (const { line } of oneRow) line.classList.add("notime");
  for (const { b, line } of oneRow.filter(({ b, line }) => spills(b, line))) line.classList.add("nogame");
}
const ONE_ROW = '#lineups:is([data-lineups-view="new"], [data-lineups-view="saved"]) .lt-cards';

/** QB stacks: a name too long for its row steps its type down as the player list's does, then gives way to its short form (`is-short` shows the short copy beside it), so every man keeps one line. */
function fitStackNames() {
  let left = [...document.querySelectorAll(".qbs-who")];
  for (const w of left) {
    w.classList.remove("is-short");
    const n = w.querySelector(".qbs-pname");
    if (n?.style.fontSize) n.style.fontSize = "";
  }
  const names = left.map((w) => w.querySelector(".qbs-pname")).filter((n) => n && n.clientWidth > 0);
  // To the fraction of a pixel, as the player list below: whole-pixel widths can read equal while the browser still cuts the text.
  const cut = (n) => {
    const r = document.createRange();
    r.selectNodeContents(n);
    return r.getBoundingClientRect().width > n.getBoundingClientRect().width + 0.01 || n.scrollWidth > n.clientWidth;
  };
  left = names.filter(cut);
  const base = new Map(left.map((n) => [n, parseFloat(getComputedStyle(n).fontSize)]));
  for (const step of NAME_STEPS.filter((x) => x >= 0.88)) {
    if (!left.length) return;
    for (const n of left) n.style.fontSize = `${(base.get(n) * step).toFixed(2)}px`;
    left = left.filter(cut);
  }
  for (const n of left) n.closest(".qbs-who").classList.add("is-short");
}

/** A name too long for the player list's fixed Player column steps its own type down in small steps from its own size, stopping at the first that fits, so it shows whole with no ellipsis and stays close to its neighbours' size; the column never widens (rules repo 4:17 and 4:22 AM 12-25). */
const NAME_STEPS = [0.96, 0.92, 0.88, 0.84, 0.8, 0.76];
export function fitListNames(root = typeof document !== "undefined" ? document : null) {
  watchLists(root);
  if (typeof document !== "undefined" && document.querySelector?.(".qbs-who")) fitStackNames();
  // Measured together and changed together, as fitNames.
  let left = [...(root?.querySelectorAll?.(".lineup-pool-table td.pl .l1 .name") ?? [])];
  for (const n of left) if (n.style.fontSize) n.style.fontSize = "";
  // Measured to the fraction of a pixel: whole-pixel scrollWidth and clientWidth read equal while the text ran 0.4px over and the browser still drew the ellipsis (the rules repo's 4:40 AM picture).
  const tooLong = (n) => {
    const text = n.querySelector(".nm-full") ?? n.firstElementChild ?? n;
    return !(
      text.getBoundingClientRect().width <= n.getBoundingClientRect().width + 0.01 && n.scrollWidth <= n.clientWidth
    );
  };
  left = left.filter(tooLong);
  const base = new Map(left.map((n) => [n, parseFloat(getComputedStyle(n).fontSize)]));
  left = left.filter((n) => base.get(n) > 0);
  for (const step of NAME_STEPS) {
    if (!left.length) return;
    for (const n of left) n.style.fontSize = `${(base.get(n) * step).toFixed(2)}px`;
    left = left.filter(tooLong);
  }
}

// A first draw can be measured in the fallback font, before the web font arrives (the rules repo saw a name cut on the live site at 4:30 AM 12-25):
// the names are measured again once the fonts are in, and whenever a list table changes size (a fitted name refits to the same size, so no loop).
let listFontsHooked = false;
const watchedLists = new WeakSet();
let listWatcher = null;
function watchLists(root) {
  if (typeof document === "undefined") return;
  if (!listFontsHooked) {
    listFontsHooked = true;
    document.fonts?.ready.then(() => fitNames(document));
    document.fonts?.addEventListener?.("loadingdone", () => fitListNames(document));
    // Every draw path (a first draw, a sort, a filter, Showdown's own first paint) adds rows; one refit a frame after any of them. Only rows added are watched, so the fitting's own style change does not call it again.
    if (typeof MutationObserver !== "undefined" && document.body) {
      let queued = false;
      new MutationObserver(() => {
        if (queued) return;
        queued = true;
        requestAnimationFrame(() => {
          queued = false;
          fitListNames(document);
        });
      }).observe(document.body, { childList: true, subtree: true });
    }
  }
  if (typeof ResizeObserver === "undefined" || !root?.querySelectorAll) return;
  listWatcher ??= new ResizeObserver((entries) => entries.forEach((e) => fitListNames(e.target)));
  root.querySelectorAll(".lineup-pool-table").forEach((t) => {
    if (!watchedLists.has(t)) {
      watchedLists.add(t);
      listWatcher.observe(t);
    }
  });
}

// Started as soon as the page loads this file, so a list drawn by any path is fitted (Showdown's first paint never called fitListNames itself).
if (typeof document !== "undefined" && document.body) watchLists(document);

// Fix 7 item 3: a card can change width after the names were measured (the page's scrollbar arrives once the draw is done: the light theme's switch with the Saved cards open), which cut a name that fitted a moment before.
// Each card is watched once; when its size changes its names are fitted again from the whole name (the same width gives the same answer, so there is no loop).
const watchedCards = new WeakSet();
let cardWatcher = null;
function watchCards(root) {
  if (typeof ResizeObserver === "undefined" || !root?.querySelectorAll) return;
  cardWatcher ??= new ResizeObserver((entries) => fitCardNames(entries.map((e) => e.target))); // all the cards that changed at once, together
  root.querySelectorAll(".lc, .opt-card, .saved-lineup-card, .lu.wk, .sd-swap-card").forEach((card) => {
    if (!watchedCards.has(card)) {
      watchedCards.add(card);
      cardWatcher.observe(card);
    }
  });
}
