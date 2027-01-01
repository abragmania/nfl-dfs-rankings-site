// The Optimizer results' "only lineups with" filter (Adam 2026-10-11: "narrow it down to only lineups that have (I
// choose a player) ... then I can pick another ... so it'll show me only lineups w/ both"; "this should work with new
// or saved, on either screen"). Pure helpers only; public/js/lineup.js holds the state and does the wiring. A player is
// matched by his DraftKings identity (`identity`, else his id), so a saved lineup and a new lineup holding the same man
// both match. A lineup must hold EVERY chosen player (AND).
import { escapeHtml } from "./format.js?v=8ff6cd3cab";

/** The key a player is matched on: his DraftKings identity when given, else his id. */
export function playerKey(p) {
  return p?.identity != null ? String(p.identity) : p?.id != null ? String(p.id) : "";
}

/** Whether a lineup (its players {id, identity?}) holds every key in `ids`. No keys chosen means every lineup passes. */
export function lineupHasAll(players, ids) {
  const want = (ids ?? []).map(String);
  if (!want.length) return true;
  const have = new Set((players ?? []).map(playerKey));
  return want.every((k) => have.has(k));
}

/** NBA parity batch 1 (rules repo 1:17 PM 11-29): whether a lineup holds NONE of the keys in `ids` (the Without men). No keys means every lineup passes. */
export function lineupHasNone(players, ids) {
  const out = (ids ?? []).map(String);
  if (!out.length) return true;
  const have = new Set((players ?? []).map(playerKey));
  return !out.some((k) => have.has(k));
}

/** The lineups holding every chosen player and none of the Without men, each as {item, index}: the lineup and its place in `list`, so cards keep
 *  their original number. `playersOf(item)` gives a lineup's players {id, identity?} (the lineup itself by default). `without` (NBA parity batch 1)
 *  are the keys of the men left out, read through `withoutOf` (Showdown reads a man by his person, whichever seat he holds; default `playersOf`). */
export function filterLineups(list, ids, playersOf = (l) => l, without = [], withoutOf = playersOf) {
  const out = [];
  (list ?? []).forEach((item, index) => {
    if (lineupHasAll(playersOf(item), ids) && lineupHasNone(withoutOf(item), without)) out.push({ item, index });
  });
  return out;
}

/** The uids of the lineups a bulk action (Save all / Discard all) acts on: only those holding every chosen player and none of the
 *  Without men (Adam 2026-10-11: saving 20 when he sees 3 is a trap); hidden lineups are never touched. Every lineup when nobody is chosen. */
export function bulkUids(list, ids, playersOf = (l) => l, without = [], withoutOf = playersOf) {
  return filterLineups(list, ids, playersOf, without, withoutOf).map((e) => e.item.uid);
}

/** A bulk button's words: "Save all" unfiltered, "Save 3 shown" while the filter is on. */
export function bulkLabel(verb, shownCount, filtered) {
  return filtered ? `${verb} ${Number(shownCount) || 0} shown` : `${verb} all`;
}

/** The chosen keys with `id` added at the end, or taken out when already there (a new array; the order is the order
 *  he chose them). */
export function toggleMustHave(ids, id) {
  const key = String(id);
  const list = (ids ?? []).map(String);
  return list.includes(key) ? list.filter((k) => k !== key) : [...list, key];
}

/** A player's name as a real button that adds him to (or takes him out of) the filter. `id` is the board id the click
 *  handler resolves to an identity; `chosen` flips the title. `cls` is the class the plain name cell carried. */
export function pickButtonHtml({ id, name, chosen = false, cls = "", innerHtml = null }) {
  const label = String(name ?? "");
  const title = chosen ? `Stop filtering by ${label}` : `Show only lineups with ${label}`;
  return `<button type="button" class="opt-pick${cls ? ` ${escapeHtml(cls)}` : ""}${chosen ? " opt-pick-on" : ""}" data-action="opt-pick" data-pick-id="${escapeHtml(id)}" data-pick-name="${escapeHtml(label)}" aria-pressed="${chosen ? "true" : "false"}" title="${escapeHtml(title)}">${innerHtml ?? escapeHtml(label)}</button>`;
}

/** NBA parity batch 1 (rules repo 1:17 PM 11-29), NBA's nextManFilter: the two sides after a click on a man. `sides` = {ids (Filter, holding all of), without}; `side` is
 *  "held" or "without". On that side the man is added, or taken off when he is on it; a man is never on both sides. `same(heldKey, withoutKey)` says whether two keys are one man
 *  (Showdown: a Captain or FLEX key and his person key; default: equal keys). A new object. */
export function nextSides(sides, side, id, same = (a, b) => a === b) {
  const key = String(id);
  const ids = (sides?.ids ?? []).map(String);
  const without = (sides?.without ?? []).map(String);
  if (side === "without") {
    return without.includes(key)
      ? { ids, without: without.filter((k) => k !== key) }
      : { ids: ids.filter((h) => !same(h, key)), without: [...without, key] };
  }
  return ids.includes(key)
    ? { ids: ids.filter((k) => k !== key), without }
    : { ids: [...ids, key], without: without.filter((w) => !same(key, w)) };
}

/** NBA parity batch 1: the exposure row's `w/o` button (class xf xw in the classic Lineups look). `id` is the board id the click handler resolves to an identity (Showdown: the person);
 *  `on` lights it while that man is on the Without side. `cls` is the class the table gives its small buttons. */
export function withoutButtonHtml({ id, name, on = false, cls = "" }) {
  const label = String(name ?? "");
  const title = on ? `Show lineups with ${label} again` : `Without: show only the lineups that do not hold ${label}`;
  return `<button type="button" class="opt-without${cls ? ` ${escapeHtml(cls)}` : ""}${on ? " on opt-without-on" : ""}" data-action="opt-without" data-pick-id="${escapeHtml(id)}" data-pick-name="${escapeHtml(label)}" aria-pressed="${on ? "true" : "false"}" title="${escapeHtml(title)}">w/o</button>`;
}

/** NBA parity batch 1, NBA's countedText: "12 lineups", or "K of N lineups holding all of him, without 2 men" (the exposure head's count). */
export function countedText(shownN, totalN, heldN, withoutN) {
  const lineups = `lineup${totalN === 1 ? "" : "s"}`;
  if (!heldN && !withoutN) return `${totalN} ${lineups}`;
  const hold = heldN ? `holding all ${heldN === 1 ? "of him" : `${heldN} men`}` : "";
  const none = withoutN ? `without ${withoutN === 1 ? "him" : `${withoutN} men`}` : "";
  return `${shownN} of ${totalN} ${lineups} ${[hold, none].filter(Boolean).join(", ")}`;
}

/** NBA parity batch 1: the sentence for a filter no lineup passes, with Clear all: "No lineup holds all of A, B and leaves out C." Names are the chips' words; the text is escaped. */
export function noLineupHtml(heldNames, withoutNames) {
  const list = (names) => names.map((n) => escapeHtml(n)).join(", ");
  const parts = [
    heldNames?.length ? `holds all of ${list(heldNames)}` : "",
    withoutNames?.length ? `${heldNames?.length ? "and " : ""}leaves out ${list(withoutNames)}` : "",
  ].filter(Boolean);
  return `No lineup ${parts.join(" ")}. <button type="button" class="saved-lineup-btn lt-clear" data-action="opt-pick-clear">Clear all</button>`;
}

/** A desktop's cards view: the chip bar rides in free room on a line already there (`barSelector`), so pressing Filter or w/o moves no control and does not push the cards down. The last draw's chips go first;
 *  Clear all shows only with two chips or more (one chip's own × clears it). The chips' listeners move with them. */
export function seatChips(root, barSelector) {
  const bar = root.querySelector?.(barSelector);
  if (!bar) return;
  bar.querySelectorAll?.(".lt-chips").forEach((el) => el.remove());
  const chips = root.querySelector(".lt-chips");
  if (!chips) return;
  chips.classList.add("in-bar");
  const clear = chips.querySelector(".lt-clear");
  if (clear) clear.hidden = chips.querySelectorAll(".lt-chip").length < 2;
  bar.append(chips);
}

/** The filter bar (NBA's chip bar): `Holding all of` and a chip per Filter man (× takes him out), `Without` in red and a struck chip per Without man, "K of N lineups", Compare
 *  (only while a Filter man is held) and Clear all. `chips` and `without` are [{key, name}] in the order chosen; nobody on either side gives an empty string (the bar is hidden);
 *  only Without men makes the bar `wo-only`. A Without man whose key matches no lineup still shows (G62). */
export function filterBarHtml(chips, shown, total, compare = null, without = []) {
  const held = chips ?? [];
  const out = without ?? [];
  if (!held.length && !out.length) return "";
  const chip = (c, wo) => {
    const title = wo ? `Show lineups with ${c.name} again` : `Stop filtering by ${c.name}`;
    return `<span class="lt-chip${wo ? " wo" : ""}"><b>${escapeHtml(c.name)}</b><button type="button" data-action="${wo ? "opt-without-remove" : "opt-pick-remove"}" data-pick-key="${escapeHtml(c.key)}" title="${escapeHtml(title)}" aria-label="${escapeHtml(title)}">×</button></span>`;
  };
  const heldHtml = held.length
    ? `<em class="opt-must-label">Holding all of</em>${held.map((c) => chip(c, false)).join("")}`
    : "";
  const outHtml = out.length ? `<em class="lt-wo">Without</em>${out.map((c) => chip(c, true)).join("")}` : "";
  const n = Number(total) || 0;
  return `<div class="opt-must-bar lt-chips${held.length ? "" : " wo-only"}" role="group" aria-label="Lineup filter">${heldHtml}${outHtml}<span class="lt-count opt-must-count">${Number(shown) || 0} of ${n} lineup${n === 1 ? "" : "s"}</span>${compare === null || !held.length ? "" : compareButtonHtml(compare)}<button type="button" class="saved-lineup-btn lt-clear" data-action="opt-pick-clear">Clear all</button></div>`;
}

// Compare (Adam 2026-11-12, NBA 252787e): a toggle in the filter bar that greys the held men on every shown card and in the exposure
// list, so only the men who differ stand out. Page state only (off on reload); the helpers below are the whole of it.

/** The classic Lineups screen's Compare state, page-only; a new Build puts it off with the "only lineups with" list (lineup-optimizer.js doGenerate). */
export const compareState = { on: false };

/** The Compare toggle: pressed while on. `on` is a boolean. */
export function compareButtonHtml(on) {
  const title = on
    ? "Turn off: show the held men in normal type again"
    : "Gray out the men held by the filter, so only the men who differ stand out";
  return `<button type="button" class="saved-lineup-btn opt-compare${on ? " opt-compare-on" : ""}" data-action="opt-compare" aria-pressed="${on ? "true" : "false"}" title="${escapeHtml(title)}">Compare</button>`;
}

/** Which of a screen's row keys are greyed: those in the held set `chosen`, in `rowKeys` order. Nothing held greys nothing. */
export function heldKeysOf(rowKeys, chosen) {
  const want = new Set((chosen ?? []).map(String));
  return (rowKeys ?? []).map(String).filter((k) => want.has(k));
}

/** Marks (class `cmp-held`) the held men's rows under `root` once the screen is drawn: a lineup row (`.crow` or `.opt-p`, carrying
 *  data-card-id) whose key `keyOfRow(el)` is held, and an exposure row whose Filter button is lit. Does nothing unless `on` and a man is held. */
export function applyCompare(root, on, chosen, keyOfRow) {
  if (!root || !on || !(chosen ?? []).length) return;
  const rows = [...root.querySelectorAll(".crow[data-card-id], .opt-p[data-card-id]")];
  const held = new Set(heldKeysOf(rows.map(keyOfRow), chosen));
  rows.forEach((el) => {
    if (held.has(String(keyOfRow(el)))) el.classList.add("cmp-held");
  });
  root.querySelectorAll("tr").forEach((tr) => {
    if (tr.querySelector(".opt-pick-on")) tr.classList.add("cmp-held");
  });
}
