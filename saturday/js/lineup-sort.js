// Sort options for the New and Saved lineups lists, and the GPP `Popularity` sort (Adam 2026-10-17: sort by proj, own% and median; the readings
// themselves are lineup-contrarian.js). Pure; lineup.js imports it and holds the state. Nothing here reads the server.
import { shownTotal } from "./totals.js?v=c7495aa745";
import { escapeHtml, dec1 } from "./format.js?v=c7495aa745";

const finite = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const POPULARITY_TITLE = "The nine men's total Own against the field's; least popular first";

/** A lineup's sort figures {proj, own, median, geo} from its players; each is null when any player lacks it, never a partial sum.
 *  `geo` (the stored key of the `Popularity` sort) is `read.value`, the nine's Own total as a multiple of the field's from the caller's contrarianRead; null with no read. */
export function lineupFigures(players, read) {
  const list = players ?? [];
  const every = (key) => list.length > 0 && list.every((p) => finite(p?.[key]) !== null);
  return {
    proj: every("proj") ? shownTotal(list.map((p) => p.proj)) : null,
    own: every("own") ? list.reduce((s, p) => s + p.own, 0) : null,
    median: every("median") ? shownTotal(list.map((p) => p.median)) : null,
    geo: finite(read?.value),
  };
}

/** The sort keys in drawn order with their starting direction (own and `Popularity` lowest first); "built" keeps the incoming order.
 *  `Popularity` is stored as `geo` so a remembered sort still works. */
export const SORT_KEYS = [
  { key: "built", label: "As built", dir: "asc", title: "The order the lineups were made or saved" },
  { key: "proj", label: "Proj", dir: "desc", title: "Projected total" },
  {
    key: "own",
    label: "Own",
    dir: "asc",
    title: "Total ownership of the nine players; lowest first is the least-owned lineup",
  },
  { key: "median", label: "Median", dir: "desc", title: "TwoGun's median total" },
  {
    key: "geo",
    label: "Popularity",
    dir: "asc",
    title: POPULARITY_TITLE,
  },
];

/** The keys offered: cash gets As built, Proj, Own and (when `hasMedian`) Median; GPP the same plus Popularity. */
export function sortKeysFor(mode, hasMedian) {
  return SORT_KEYS.filter((k) => (k.key === "median" ? Boolean(hasMedian) : k.key === "geo" ? mode !== "cash" : true));
}

/** The Lineups tab's sort keys (the approved look's buttons), the figures `lineupFigures` and the Lineups screen give (`salary`, the Salary sort, the screen adds): as the `built` key is first in order, Newest means the order they were built or saved, newest saved first. */
export const LOOK_SORT_KEYS = Object.freeze([
  { key: "proj", label: "Projection", dir: "desc", title: "Projected total" },
  { key: "salary", label: "Salary", dir: "desc", title: "Salary used" },
  {
    key: "own",
    label: "Ownership",
    dir: "asc",
    title: "Total ownership of the nine players; lowest first is the least-owned lineup",
  },
  { key: "built", label: "Newest", dir: "asc", title: "The order the lineups were made or saved" },
  { key: "median", label: "Median", dir: "desc", title: "TwoGun's median total" },
  {
    key: "geo",
    label: "Popularity",
    dir: "asc",
    title: POPULARITY_TITLE,
  },
  // Upgrade C item L3 (Adam 2:48 PM 12-24): the Saved list by label, A to Z first (lineup-tags.js sortByLabel); never offered on Recently generated, whose cards have none.
  { key: "label", label: "Label", dir: "asc", title: "By label, A to Z; lineups with no label last", savedOnly: true },
]);

/** The Lineups tab's keys on offer: Median on a board with medians, Popularity where GPP lineups are shown (cash has none), Label on the Saved list only. */
export function lookSortKeysFor(hasMedian, hasGeo, saved = false) {
  return LOOK_SORT_KEYS.filter((k) =>
    k.key === "median" ? Boolean(hasMedian) : k.key === "geo" ? Boolean(hasGeo) : k.savedOnly ? Boolean(saved) : true,
  );
}

/** A stable copy of `items` ordered by figure `key`; `figuresOf(item)` gives the figures. A null figure goes last either way. */
export function sortLineups(items, key, dir, figuresOf, keys = SORT_KEYS) {
  const list = [...(items ?? [])];
  if (key === "built" || !keys.some((k) => k.key === key)) return list;
  const sign = dir === "desc" ? -1 : 1;
  const decorated = list.map((item, at) => ({ item, at, v: finite(figuresOf(item)?.[key]) }));
  decorated.sort((a, b) => (a.v === null) - (b.v === null) || (a.v === null ? 0 : sign * (a.v - b.v)) || a.at - b.at);
  return decorated.map((d) => d.item);
}

/** The state a click leaves: the active key flips its direction, another key starts in its own natural direction. */
export function nextSort(current, key, keys = SORT_KEYS) {
  const k = keys.find((s) => s.key === key);
  if (!k) return current;
  if (key === "built") return { key, dir: "asc" };
  if (current?.key === key) return { key, dir: current.dir === "asc" ? "desc" : "asc" };
  return { key, dir: k.dir };
}

// `keys` (Showdown, optional): the caller's own sort keys, with their own titles (the nine-player titles above are classic's); default SORT_KEYS.
const cleanOne = (raw, keys) => {
  const k = keys.find((s) => s.key === raw?.key);
  return k
    ? { key: k.key, dir: raw.dir === "asc" || raw.dir === "desc" ? raw.dir : k.dir }
    : { key: "built", dir: "asc" };
};

/** The persisted `{new, saved}` sort state as storage gives it back; anything unreadable is "As built". */
export function cleanSortState(raw, keys = SORT_KEYS) {
  return { new: cleanOne(raw?.new, keys), saved: cleanOne(raw?.saved, keys) };
}

/** The sort in force for the keys on offer: the chosen one, or As built when it is not on offer here (Popularity in cash,
 *  Median on a board with none). */
export function effectiveSort(current, keys) {
  return keys.some((k) => k.key === current?.key) ? current : { key: "built", dir: "asc" };
}

/** The "Sort:" line above the cards; `tab` ("new" or "saved") is carried on each button for the click handler. */
export function sortRowHtml(tab, keys, current) {
  const buttons = keys.map((k) => {
    const on = k.key === current.key;
    const arrow = on && k.key !== "built" ? (current.dir === "asc" ? " ▲" : " ▼") : "";
    return `<button type="button" class="opt-sort-btn${on ? " active" : ""}" data-action="opt-sort" data-tab="${tab}" data-key="${k.key}" aria-pressed="${on}" title="${escapeHtml(k.title)}">${escapeHtml(k.label)}${arrow}</button>`;
  });
  return `<div class="opt-sort" role="group" aria-label="Sort lineups"><span class="opt-sort-label">Sort:</span>${buttons.join("")}</div>`;
}

/** The key the Lineups tab's phone fold is remembered under (lineup-view.js openSetops). */
export const SORT_FOLD_KEY = "lineups-sort";

/** The phone's one line over the Lineups tab's Sort and Mode, saying what is set; `sort` null (Compare sorts by its own headings) says the Mode
 *  alone. A wider screen never draws it (lineups.css). */
export function sortFoldHtml(open, sort, mode) {
  const words = [sort ? `Sort: ${sort}` : null, `Mode: ${mode}`].filter(Boolean).join(" · ");
  return `<button type="button" class="chip sort-fold" data-sort-fold aria-expanded="${open}">${escapeHtml(words)}</button>`;
}

/** A tap opens or closes the fold in place; `openSet` is openSetops, which remembers it. The bar is not redrawn. */
export function wireSortFold(root, openSet) {
  const button = root.querySelector("[data-sort-fold]");
  button?.addEventListener("click", () => {
    const open = !openSet.has(SORT_FOLD_KEY);
    if (open) openSet.add(SORT_FOLD_KEY);
    else openSet.delete(SORT_FOLD_KEY);
    button.setAttribute("aria-expanded", String(open));
  });
}

/** A card's median text off the sort's own figure (Adam 2026-10-18: sum the median like the projection, print it, sort by it): "Median 118.4";
 *  "Median —" with a title when a player lacks one (`anyMedian` true); "" when no player has one. */
export function medianText(median, anyMedian, missingTitle = "a player has no TwoGun median") {
  if (finite(median) !== null) return `Median ${dec1(median)}`;
  return anyMedian ? `<span title="${escapeHtml(missingTitle)}">Median —</span>` : "";
}
