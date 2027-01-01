// The Injuries tab (Adam 1:08 PM 11-13: "there can be an Injuries area, I can go turn someone from injured to healthy or vice versa"), on classic and Showdown, app and site,
// laid out as NBA's: a headline with Key / + Rotation / All pills, then a card per game in kickoff order: the men still in doubt first at full size, then each Out man on one line.
// Lists every man of the slate on screen whom any injury source tags or hides (ESPN, Sleeper, TwoGun's OUT, a game-day inactive, a ruled-out note; never DraftKings' Status column,
// Adam 12:13 AM 11-26: only salaries come from the DraftKings upload; injuries come from injury sources) and every man
// Adam set, with what each source says, whether the board hides him now and why (D45, the red OUT tag's reason), his projection now and the In / Out control of status-switch.js
// (the same control and save path as the Sources page's Player status card; the caller wires delegateStatusClicks on the panel). The app keeps hiding by D45 on its own; this
// tab is only where Adam overrides it. A search box finds any man of the slate, so a healthy-looking one can be marked Out too. Markup and the search box only.
import { escapeHtml, money, dec1 } from "./format.js?v=385718e417";
import { rowIsOut, STATUS_INFO, outReasonText } from "./table.js?v=385718e417";
import { twogunCallsOut, inNeedsNumber, rowHideKind, untagged, listReason, rowList, listFeedOf } from "./out.js?v=385718e417";
import { statusSettingOf, listedOut, statusSegHtml } from "./status-switch.js?v=385718e417";
import { teamLogoHtml } from "./player-row.js?v=385718e417";
import { spreadLabel } from "./gamestrip.js?v=385718e417";
import { kickoffClockPart } from "./format.js?v=385718e417";

const attr = (v) => escapeHtml(String(v ?? ""));
const DASH = "—";
const ESPN_FEED = "ESPN injuries"; // the feed name the boards write on row.injury.source (server/rank/sidelined.js)

/** A status word in the board's own label ("O" -> "Out", "Injured Reserve" -> "IR"); an unread word as written; "" for none. */
function label(raw) {
  const s = String(raw ?? "").trim();
  return s ? (STATUS_INFO[s.toLowerCase()]?.label ?? s) : "";
}

/** One short cell per source: { text, title } each, text "" when that source says nothing about him. */
export function sourceCells(row) {
  const inj = row?.injury ?? null;
  const fromEspn = inj?.source === ESPN_FEED;
  const fromSleeper = inj?.source === "Sleeper";
  const feedWord = (i) => label(i?.status) || String(i?.unknownStatus ?? "").trim();
  const note = (i) => untagged([i?.comment, i?.longComment].filter(Boolean).join(" ")).trim();
  const flag = (i) => (i?.flagOnly ? " (flag)" : "");
  const espn = fromEspn && feedWord(inj) ? `${feedWord(inj)}${flag(inj)}` : "";
  const other = inj?.otherFeed?.source === "Sleeper" ? label(inj.otherFeed.status) : "";
  const sleeper =
    fromSleeper && feedWord(inj) ? `${feedWord(inj)}${flag(inj)}` : other ? `${other} (differs from ESPN)` : "";
  const tg = row?.tg ?? null;
  const tgInUse = twogunCallsOut(row);
  const twogun =
    tg?.call === "OUT"
      ? tgInUse
        ? "OUT"
        : "OUT (his calls not in use)"
      : tgInUse
        ? "OUT"
        : tg?.call === "PLAY"
          ? "PLAY"
          : ""; // his calls are made only on men an injury report lists
  const kind = rowHideKind(row);
  const flags = row?.flags ?? [];
  const rule =
    kind === "list"
      ? listReason(row)
      : flags.includes("outAfterStamp")
        ? "Ruled out after TwoGun's board"
        : kind === "inactive"
          ? "Game-day inactive"
          : kind === "ruled-out"
            ? "Ruled out (ESPN note)"
            : flags.includes("heldOut")
              ? "Held out (ESPN note)"
              : "";
  const sleeperHolds = Boolean(other) && rowList(row) !== null && listFeedOf(row) === "Sleeper"; // Sleeper's word is the one that holds him
  return {
    espn: { text: espn, title: fromEspn ? note(inj) : "" },
    sleeper: {
      text: sleeper,
      title: fromSleeper
        ? note(inj)
        : other
          ? sleeperHolds
            ? "Sleeper's word differs from ESPN's; Sleeper has him on a list and ESPN does not show him active, so Sleeper's holds him out."
            : "Sleeper's word differs from ESPN's; ESPN's stands and Sleeper's is a flag only."
          : "",
    },
    twogun: {
      text: twogun,
      title: untagged(tg?.callText ?? "") || (tgInUse && !tg ? "TwoGun's board lists him out." : ""),
    },
    rule: { text: rule, title: rule ? tg?.heldOut || note(inj) : "" },
  };
}

/** True when any injury source tags him, a source hides him, or Adam set him. */
export function isTagged(row) {
  if (statusSettingOf(row) || rowIsOut(row) || listedOut(row)) return true;
  if ((row?.flags ?? []).some((f) => f === "injured" || f === "outAfterStamp" || f === "heldOut")) return true;
  return Object.values(sourceCells(row)).some((c) => c.text);
}

/** The Hidden cell: { hidden, short, why } (D45): the board's own reason (the OUT tag's hover) for a hidden man; what keeps a listed man shown otherwise. */
export function hiddenCell(row) {
  if (rowIsOut(row)) {
    const kind = rowHideKind(row);
    const flags = row?.flags ?? [];
    const short =
      statusSettingOf(row) === "out"
        ? "You marked him Out"
        : kind === "list"
          ? listReason(row)
          : flags.includes("outAfterStamp")
            ? "Ruled out after TwoGun's board"
            : twogunCallsOut(row)
              ? "TwoGun: OUT"
              : kind === "inactive"
                ? "Game-day inactive"
                : kind === "ruled-out"
                  ? "Ruled out (ESPN note)"
                  : `Listed ${label(row?.status) || "injured"}`;
    return { hidden: true, short, why: outReasonText(row) };
  }
  if (statusSettingOf(row) === "in" && listedOut(row))
    return {
      hidden: false,
      short: "Shown: your In",
      why: "You marked him In: the sources' out reading is set aside and he is projected as normal.",
    };
  if ((row?.flags ?? []).includes("revived"))
    return {
      hidden: false,
      short: "Shown: your typed number",
      why: "A projection you typed above 0 puts him back in (D45).",
    };
  if (row?.injury?.flagOnly)
    return {
      hidden: false,
      short: "Shown: a flag only",
      why: "An outside feed's weekly tag alone hides no one (D45).",
    };
  return { hidden: false, short: "Shown", why: "" };
}

/** The projection cell: { text, title, missing }. Missing is said as missing, never 0; an out man counts 0. */
export function projCell(row) {
  const typed = row?.override?.proj;
  const hasTyped = typeof typed === "number" && Number.isFinite(typed);
  const proj = row?.proj;
  if (rowIsOut(row)) return { text: "0", title: "Hidden, so he counts 0.", missing: false };
  const noNumber =
    proj == null || !Number.isFinite(Number(proj)) || (!hasTyped && (row?.flags ?? []).includes("no projection"));
  if (noNumber || inNeedsNumber(row))
    return {
      text: "missing",
      title: "No source has a number for him: type one in Proj on the Optimizer (he stays listed there).",
      missing: true,
    };
  const from = hasTyped ? "yours" : row?.src?.proj === "twogun" ? "TwoGun" : "blend";
  return {
    text: dec1(Number(proj)),
    from,
    title: hasTyped ? "Your typed number." : from === "TwoGun" ? "TwoGun's projection." : "The sources' blend.",
    missing: false,
  };
}

// The men who still need a decision come first, the Out men last.
const weight = (row) => (rowIsOut(row) ? 3 : ["q", "d"].includes(badgeOf(row).cls) ? 0 : isTagged(row) ? 1 : 2);
const plain = (s) =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

/** The rows the tab lists: every tagged or set man, or with `search` every man whose name (or team code) matches. One row per man; Questionable and Doubtful first, then the other tagged men, the untagged, and the Out men last, each by salary high to low. */
export function injuryRows(rows, { search = "", keepOrder = null } = {}) {
  const q = plain(search).trim();
  const held = keepOrder ? new Map(keepOrder.map((id, i) => [String(id), i])) : null;
  const seen = new Set();
  const out = [];
  for (const r of rows ?? []) {
    if (!r || r.id == null || seen.has(String(r.id))) continue;
    // A man already on screen stays listed even if a click untagged him, so the rows under him never move up between clicks.
    const keep = held?.has(String(r.id)) || (q ? plain(r.name).includes(q) || plain(r.team) === q : isTagged(r));
    if (!keep) continue;
    seen.add(String(r.id));
    out.push(r);
  }
  const sorted = (a, b) =>
    weight(a) - weight(b) ||
    (Number(b.salary) || 0) - (Number(a.salary) || 0) ||
    String(a.name ?? "").localeCompare(String(b.name ?? ""));
  if (!held) return out.sort(sorted);
  // Q74 (Adam's yes 2:20 PM 12-23): an Out click re-sorted the table, so a quick second click hit the wrong man; rows on screen keep their places, newcomers go below.
  const pos = (r) => held.get(String(r.id)) ?? Infinity;
  return out.sort((a, b) => pos(a) - pos(b) || sorted(a, b));
}

/** The pills, in order: the words and what the headline and the no-injury line call that set. */
export const PILLS = Object.freeze([
  { key: "key", label: "Key", noun: "key injury", nouns: "key injuries", none: "key injuries" },
  {
    key: "rotation",
    label: "+ Rotation",
    noun: "key or rotation injury",
    nouns: "key and rotation injuries",
    none: "key or rotation injuries",
  },
  { key: "all", label: "All injuries", noun: "injury", nouns: "injuries", none: "listed injuries" },
]);

const KEY_SLOTS = { QB: 1, RB: 1, WR: 3, TE: 1 }; // the starters that make a skill slot Key: QB1, RB1, WR1-3, TE1

/** His tier off the depth chart (row.depth, server/rank/depth.js): { level: "key" | "rotation" | "deep", label, title }, or null when it is not known. */
export function tierOf(row) {
  const d = row?.depth;
  if (!d) return null;
  const slot = `${d.band}${d.ordinal}`;
  const starter = d.string === 1;
  // Backs are numbered RB1, RB2, ... down one list (rank/depth.js), so the third is the last of the rotation.
  const rotates = d.band === "RB" ? d.ordinal <= 3 : d.string <= 2;
  const level = starter && d.ordinal <= (KEY_SLOTS[d.band] ?? 0) ? "key" : rotates ? "rotation" : "deep";
  // One plain form, his position and place on the chart: a starter is his slot (WR3); a backup at a one-slot position counts down
  // that list (QB2, TE3). A backup at a WR slot has no plain place, so he shows the position only.
  const label = starter ? slot : d.band === "WR" ? "WR" : `${d.band}${d.string}`;
  return {
    level,
    label,
    title: `NFL Depth Charts: ${starter ? "starts at" : `number ${d.string} at`} ${slot} for ${row.team ?? "his team"}.`,
  };
}

/** Whether a listed man shows under a pill. A man Adam set shows under every one, so his setting is never out of sight; one with no report tag needs no decision, so he shows under All only. */
export function inPill(row, pill) {
  if (pill === "all" || statusSettingOf(row)) return true;
  if (badgeOf(row).cls === "none") return false;
  const level = tierOf(row)?.level;
  return level === "key" || (pill === "rotation" && level === "rotation");
}

const bare = (text) => text.replace(/\s*\((?:flag|differs from ESPN|his calls not in use)\)$/, "");

/** The coloured status badge: { word, cls }. Out is what the board decides; any other word is the source's tag on a man who stays In. */
export function badgeOf(row) {
  if (rowIsOut(row)) return { word: "OUT", cls: "out" };
  if (statusSettingOf(row) === "in" && listedOut(row)) return { word: "IN", cls: "in" };
  const s = sourceCells(row);
  const word = label(row?.status) || bare(s.espn.text) || bare(s.sleeper.text);
  // No report tag means no badge: TwoGun's own PLAY call is not the injury report's word (his standing order: the report's tags as they are).
  if (!word) return { word: "", cls: "none" };
  const w = word.toLowerCase();
  if (w === "q" || w === "questionable") return { word: "Q", cls: "q" };
  if (w === "d" || w === "doubtful") return { word: "D", cls: "d" };
  if (w === "p" || w === "probable") return { word: "P", cls: "p" };
  // A feed's "Out" or "IR" the board does not act on: said as a flag, never drawn as the red OUT.
  return { word: `${word} flag`, cls: "d" };
}

/** The injury itself where the source's note names it in brackets ("Robinson (knee) was ..."), else "". */
export function bodyPart(row) {
  const note = [row?.injury?.comment, row?.injury?.longComment].filter(Boolean).join(" ");
  const last = String(row?.name ?? "")
    .replace(/\s+(Jr\.?|Sr\.?|I{2,3}|IV|V)$/i, "")
    .split(/\s+/)
    .pop();
  if (!last) return "";
  const at = note.indexOf(`${last} (`);
  if (at < 0) return "";
  const m = note.slice(at + last.length + 2).match(/^([A-Za-z][A-Za-z /,-]{1,30})\)/);
  return m ? m[1].toLowerCase() : "";
}

/** What the badge opens on a hover or a tap: each source's word and what the board does with him. */
export function sourcesTip(row) {
  const s = sourceCells(row);
  const h = hiddenCell(row);
  const lines = [
    ["ESPN", s.espn],
    ["Sleeper", s.sleeper],
    ["TwoGun", s.twogun],
    ["Inactive / ruled out", s.rule],
  ].map(([name, c]) => `${name}: ${c.text || DASH}`);
  lines.push(`Board: ${h.hidden ? "Hidden" : "Shown"}, ${h.short.replace(/^Shown:\s*/, "")}`);
  if (s.sleeper.text.includes("differs")) lines.push(s.sleeper.title);
  // The note once: several sources' readings carry the same long text, which would run off a small screen.
  const note = h.why || s.espn.title || s.sleeper.title || s.twogun.title;
  if (note) lines.push(note);
  return [...new Set(lines)].join("\n");
}

/** An Out man's own word for his one line: "IR", "PUP", "Out" and the like as the data has it; a doubt word (TwoGun's call holds him) reads Out. */
function outWord(row) {
  const s = sourceCells(row);
  const word = label(row?.status) || bare(s.espn.text) || bare(s.sleeper.text);
  return !word || /^(q|d|p|questionable|doubtful|probable)$/i.test(word) ? "Out" : word;
}

/** `slim`: the one line an Out man (or one with no status) gets. */
function rowHtml(r, canWrite, slim) {
  const p = projCell(r);
  const b = badgeOf(r);
  const tier = tierOf(r);
  const part = bodyPart(r);
  // The depth tag stands where the position was, so a man in doubt stays on two lines.
  const facts = [
    tier
      ? `<span class="inj-tier inj-tier-${tier.level} tap-tip" title="${attr(tier.title)}">${escapeHtml(tier.label)}</span>`
      : `<span class="inj-pos">${escapeHtml(r.pos ?? "")}</span>`,
    // A Showdown man has two salaries (he carries a Captain one), so his figure says which it is.
    r.salary == null ? DASH : `<b>${r.cptSalary == null ? "" : "FLEX "}${escapeHtml(money(r.salary))}</b>`,
    part && !slim ? escapeHtml(part) : "", // one line has no room for it; the hover on his name says it
    // An Out man has no projection to show.
    rowIsOut(r)
      ? ""
      : `<span class="tap-tip${p.missing ? " inj-missing" : ""}" title="${attr(p.title)}">Proj <b>${escapeHtml(p.text)}</b>${p.from && p.from !== "TwoGun" ? ` ${escapeHtml(p.from)}` : ""}</span>`,
  ].filter(Boolean);
  const nameCls = String(r.name ?? "").length > (slim ? 16 : 20) ? "inj-name inj-name-long" : "inj-name";
  const card = ` data-card-id="${attr(r.id)}"`; // a press on his name opens his player card (player-card.js)
  // A man no report tags (listed for TwoGun's own call only) says so where the injury word goes, on his one line too.
  const slimOut = slim && b.cls === "out";
  const word = slimOut ? outWord(r) : b.word || "no status";
  // A narrow screen hides the out man's word (style.css), so his name keeps the hover too.
  const nameTip = slimOut ? ` title="${attr(sourcesTip(r))}"` : "";
  const badge =
    !slim || b.cls === "none" || slimOut
      ? `<span class="inj-badge inj-b-${b.cls} tap-tip" title="${attr(sourcesTip(r))}">${escapeHtml(word)}</span>`
      : "";
  return (
    `<div class="inj-row inj-row-${b.cls}${slim ? " inj-slim" : ""}" data-id="${attr(r.id)}">` +
    `<div class="inj-who">${logo(r.team)}<span class="${nameCls}"${card}${nameTip}>${escapeHtml(r.name ?? "")}</span>` +
    badge +
    `</div><div class="inj-facts">${facts.join(slim ? "" : `<i>·</i>`)}</div>` +
    `<div class="inj-set">${statusSegHtml(r, canWrite)}</div></div>`
  );
}

const logo = (team) => teamLogoHtml(team, "inj-logo", 24);
const matchup = (g) => `${g.away} @ ${g.home}`;

function cardHtml(game, list, canWrite, isSlim) {
  const men = list.map((r) => rowHtml(r, canWrite, isSlim(r))).join("");
  let head = `<span class="inj-when">Game not listed</span>`;
  if (game) {
    const spread = spreadLabel(game, game.favorite).replace(/[()]/g, "");
    const line = [
      spread ? `${escapeHtml(game.favorite ?? "")} <b>${escapeHtml(spread)}</b>` : "",
      game.total == null ? "" : `O/U <b>${escapeHtml(game.total)}</b>`,
    ]
      .filter(Boolean)
      .join(" · ");
    head =
      `<span class="inj-when">${escapeHtml(kickoffClockPart(game.kickoffEt))}</span>` +
      `<span class="inj-match">${logo(game.away)}<b>${escapeHtml(game.away)}</b><span>@</span>${logo(game.home)}<b>${escapeHtml(game.home)}</b></span>` +
      `<span class="inj-line">${line}</span>`;
  }
  return `<section class="inj-card"><header class="inj-card-h">${head}</header>${men}</section>`;
}

/** The slate's games that have a man on it, in kickoff order. */
function slateGames(rows, games) {
  const teams = new Set((rows ?? []).map((r) => r?.team));
  return (games ?? [])
    .filter((g) => teams.has(g.away) || teams.has(g.home))
    .sort((a, b) => String(a.kickoffUtc ?? a.kickoffEt ?? "").localeCompare(String(b.kickoffUtc ?? b.kickoffEt ?? "")));
}

/** The headline, its count line, the game cards and the games with none, for `rows` (the slate on screen's board rows) and its `games`. */
export function injuriesBoardHtml(
  rows,
  { games = [], pill = "key", search = "", canWrite = true, keepOrder = null, keepSlim = [] } = {},
) {
  const set = PILLS.find((p) => p.key === pill) ?? PILLS[0];
  const q = String(search ?? "").trim();
  const held = new Set((keepOrder ?? []).map(String));
  // A man already on screen keeps the height he has, for the same reason he keeps his place (Q74).
  const slimHeld = new Set(keepSlim.map(String));
  // A man with no status has nothing to decide on, so he takes one line too.
  const isSlim = (r) =>
    held.has(String(r.id)) ? slimHeld.has(String(r.id)) : rowIsOut(r) || badgeOf(r).cls === "none";
  const found = injuryRows(rows, { search, keepOrder });
  // A search finds anyone, whatever the pill; a man already on screen stays on it (Q74).
  const list = q ? found : found.filter((r) => held.has(String(r.id)) || inPill(r, set.key));
  const out = list.filter((r) => rowIsOut(r)).length;
  const unsure = list.filter((r) => ["q", "d"].includes(badgeOf(r).cls)).length;
  const none = list.filter((r) => badgeOf(r).cls === "none").length;
  const mine = list.filter((r) => statusSettingOf(r)).length;
  const noDepth = found.filter((r) => !r.depth).length;
  const title = q
    ? `<b>${list.length}</b> found for “${escapeHtml(q)}”`
    : `<b>${list.length}</b> ${list.length === 1 ? set.noun : set.nouns}`;
  const counts = [
    // A count that only repeats the headline's total is not said again.
    out && out !== list.length ? `<b>${out}</b> out` : "",
    unsure && unsure !== list.length ? `<b>${unsure}</b> questionable or doubtful` : "",
    // So the counts add up to the total without saying anything new about a man: listed with no report tag.
    none ? `<b>${none}</b> no status` : "",
    mine ? `<b>${mine}</b> set by you` : "",
  ]
    .filter(Boolean)
    .join(" · ");
  const unknown = noDepth
    ? ` <span class="inj-info tap-tip tip-press" title="${attr(`${noDepth} listed ${noDepth === 1 ? "player has" : "players have"} no place on the NFL Depth Charts file we hold, so ${noDepth === 1 ? "he shows" : "they show"} under All injuries only.`)}">i</span>`
    : "";
  const shown = slateGames(rows, games);
  const inGame = (r, g) => r.team === g.away || r.team === g.home;
  const cards = shown
    .map((g) => [g, list.filter((r) => inGame(r, g))])
    .filter(([, men]) => men.length)
    .map(([g, men]) => cardHtml(g, men, canWrite, isSlim));
  const loose = list.filter((r) => !shown.some((g) => inGame(r, g)));
  if (loose.length) cards.push(cardHtml(null, loose, canWrite, isSlim));
  const quiet = q ? [] : shown.filter((g) => !list.some((r) => inGame(r, g)));
  const quietLine = quiet.length
    ? `<div class="inj-quiet"><b>${quiet.length} ${quiet.length === 1 ? "game" : "games"} with no ${set.none}</b><span>${quiet.map((g) => escapeHtml(matchup(g))).join(" · ")}</span></div>`
    : "";
  return (
    `<div class="inj-count" data-inj-count><h3 class="inj-title">${title}</h3><span class="inj-sub">${counts}${unknown}</span></div>` +
    (cards.length
      ? `<div class="inj-grid" style="--inj-cols:${Math.min(3, cards.length)}">${cards.join("")}</div>`
      : "") +
    quietLine
  );
}

const searchOf = new WeakMap(); // container -> the search text typed on its tab (kept for the page's life, like the pools' filters)
const pillOf = new WeakMap(); // container -> the pill pressed on it
const drawnOf = new WeakMap(); // container -> { rows, games, canWrite } last drawn, which a keystroke or a pill draws again

/**
 * Draws the tab into `container` (#injuries-panel or #sd-injuries-panel). The search box is drawn once and kept, so a redraw (a board answer after a switch) never takes its
 * caret; only what is under and beside it is redrawn. `rows`: the slate on screen's rows; `games`: its games. `canWrite` false: his setting as a word, no buttons.
 */
export function renderInjuriesPanel(container, rows, { games = [], canWrite = true } = {}) {
  if (!container) return;
  let host = container.querySelector("[data-inj-host]");
  if (!host) {
    const pills = PILLS.map(
      (p) => `<button type="button" class="inj-pill" data-inj-pill="${p.key}">${p.label}</button>`,
    ).join("");
    container.innerHTML = `<div class="inj-panel"><div class="inj-head"><div data-inj-count-host></div><input type="search" class="inj-search" data-inj-search placeholder="Find any player to set" aria-label="Find any player on this slate" /><div class="inj-pills" role="group" aria-label="Which injuries">${pills}</div></div><div data-inj-host></div></div>`;
    host = container.querySelector("[data-inj-host]");
    const box = container.querySelector("[data-inj-search]");
    const again = () => {
      const last = drawnOf.get(container) ?? { rows: [], games: [], canWrite: false };
      draw(container, host, last);
    };
    box.value = searchOf.get(container) ?? "";
    box.addEventListener("input", () => {
      searchOf.set(container, box.value);
      again();
    });
    for (const btn of container.querySelectorAll("[data-inj-pill]"))
      btn.addEventListener("click", () => {
        pillOf.set(container, btn.dataset.injPill);
        again();
      });
  }
  drawnOf.set(container, { rows: rows ?? [], games, canWrite });
  draw(container, host, drawnOf.get(container));
}

const orderOf = new WeakMap(); // container -> { view, ids, slim } last drawn: a redraw of the same view keeps those rows in place (Q74)

function draw(container, host, { rows, games, canWrite }) {
  const search = searchOf.get(container) ?? "";
  const pill = pillOf.get(container) ?? "key";
  const view = `${pill}\n${search}`;
  const last = orderOf.get(container);
  // Held only while the tab is on screen: a redraw behind another tab sorts afresh, so a new Out still comes back to the top next time he opens it.
  const onScreen = container.offsetParent !== null;
  const kept = onScreen && last && last.view === view ? last : null;
  host.innerHTML = injuriesBoardHtml(rows, {
    games,
    pill,
    search,
    canWrite,
    keepOrder: kept?.ids,
    keepSlim: kept?.slim,
  });
  const idsOf = (sel) => [...host.querySelectorAll(sel)].map((el) => el.dataset.id);
  orderOf.set(container, { view, ids: idsOf(".inj-row[data-id]"), slim: idsOf(".inj-slim[data-id]") });
  for (const btn of container.querySelectorAll("[data-inj-pill]")) {
    const active = btn.dataset.injPill === pill;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-pressed", String(active));
  }
  const count = host.querySelector("[data-inj-count]");
  const countHost = container.querySelector("[data-inj-count-host]");
  if (count && countHost) countHost.replaceChildren(count);
}
