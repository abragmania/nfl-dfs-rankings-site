// The one copy of the saved-lineup label helpers (Adam 2026-10-17, entries fill plan item 7a): a computed number (1 =
// the oldest saved lineup of the slate) and Adam's own letter (the saved lineup's `tag`). Used by the Saved card
// (lineup.js) and the Entries fill strip (entries-fill.js, entries-plan.js). A pure leaf: no imports, no storage.

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");

/** The letters Adam can give a lineup, in order: A to Z, then AA, AB ... ZZ (702). */
export const TAG_OPTIONS = [...LETTERS, ...LETTERS.flatMap((a) => LETTERS.map((b) => a + b))];

const RANK = new Map(TAG_OPTIONS.map((t, i) => [t, i]));

/** The position of a letter in TAG_OPTIONS; a lineup with no (or an unknown) letter ranks last (Infinity). */
export function tagRank(tag) {
  return RANK.has(tag) ? RANK.get(tag) : Infinity;
}

const byId = (a, b) => (String(a.id) < String(b.id) ? -1 : String(a.id) > String(b.id) ? 1 : 0);

function savedMs(l) {
  const ms = Date.parse(l?.savedAt ?? "");
  return Number.isFinite(ms) ? ms : Infinity;
}

/** Oldest savedAt first (unreadable last), ties by id, as a new array; the one copy, entries-plan.js uses it (🔵 2026-10-17). */
export function byAge(lineups) {
  return [...(Array.isArray(lineups) ? lineups : [])].sort((a, b) => savedMs(a) - savedMs(b) || byId(a, b));
}

/** Plan item 7a: id -> number over the given lineups (the slate's saved lineups). 1 is the OLDEST savedAt, ties by id.
 *  Computed on every call and never stored: a delete shifts the numbers, the letter is the stable handle. */
export function numberLineups(lineups) {
  const sorted = byAge((Array.isArray(lineups) ? lineups : []).filter((l) => l && l.id != null));
  return new Map(sorted.map((l, i) => [l.id, i + 1]));
}

/** A saved lineup's label (upgrade C item L3, Adam 2:48 PM 12-24): the text he typed (`label`), else his old letter (`tag`, read as a label until a label
 *  is written over it), else null. */
export function labelOf(lineup) {
  if (typeof lineup?.label === "string" && lineup.label !== "") return lineup.label;
  if (typeof lineup?.tag === "string" && lineup.tag !== "") return lineup.tag;
  return null;
}

/** "1 · A" (number, label when set; "" when neither), shared by the Saved card and lineupLabel (🔵 2026-10-17). */
export function lineupPrefix(lineup, numbers) {
  const n = numbers?.get?.(lineup?.id);
  return [n, labelOf(lineup)].filter((p) => p != null).join(" · ");
}

/** The Label filter's choice for no label at all (a value no typed label can be: labels are trimmed). */
export const NO_LABEL = " none";

/** The labels in use among `lineups`, A to Z (numbers in number order), each with its count: [{label, count}]; and how many have none. */
export function labelsIn(lineups) {
  const counts = new Map();
  let none = 0;
  for (const l of Array.isArray(lineups) ? lineups : []) {
    const label = labelOf(l);
    if (label === null) none++;
    else counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  const labels = [...counts]
    .map(([label, count]) => ({ label, count }))
    .sort(
      (a, b) =>
        a.label.localeCompare(b.label, "en", { numeric: true, sensitivity: "base" }) || (a.label < b.label ? -1 : 1),
    );
  return { labels, none };
}

/** The lineups the Label filter keeps: all for "" (or a label no lineup holds any more), those with no label for NO_LABEL, else those with exactly that label. */
export function filterByLabel(lineups, pick) {
  const list = Array.isArray(lineups) ? lineups : [];
  if (!pick) return list;
  if (pick === NO_LABEL) return list.filter((l) => labelOf(l) === null);
  if (!list.some((l) => labelOf(l) === pick)) return list;
  return list.filter((l) => labelOf(l) === pick);
}

/** The Label sort: labelled lineups A to Z ("asc") or Z to A ("desc"), numbers in number order; the unlabelled last either way; ties by lineup number, then id. A new array. */
export function sortByLabel(lineups, dir, numbers) {
  const sign = dir === "desc" ? -1 : 1;
  const num = (l) => numbers?.get?.(l.id) ?? Infinity;
  return [...(Array.isArray(lineups) ? lineups : [])].sort((a, b) => {
    const la = labelOf(a);
    const lb = labelOf(b);
    if ((la === null) !== (lb === null)) return la === null ? 1 : -1;
    if (la !== null && la !== lb)
      return sign * la.localeCompare(lb, "en", { numeric: true, sensitivity: "base" }) || sign * (la < lb ? -1 : 1);
    const na = num(a);
    const nb = num(b);
    if (na !== nb) return na < nb ? -1 : 1;
    return byId(a, b);
  });
}

function topMs(l) {
  const ms = Date.parse(l?.topAt ?? "");
  return Number.isFinite(ms) ? ms : null;
}

/** Move to top (upgrade C item L3): the lineups moved to the top first, the last moved first, then the rest in the order given. A new array. */
export function movedToTopFirst(lineups) {
  const list = Array.isArray(lineups) ? lineups : [];
  const moved = list.filter((l) => topMs(l) !== null).sort((a, b) => topMs(b) - topMs(a) || byId(a, b));
  return [...moved, ...list.filter((l) => topMs(l) === null)];
}

/** "1 · A · name": the number, then the letter when the lineup has one, then the name. Untagged: "1 · name". */
export function lineupLabel(lineup, numbers) {
  const name = String(lineup?.name ?? "").trim() || "Lineup";
  const prefix = lineupPrefix(lineup, numbers);
  return prefix ? `${prefix} · ${name}` : name;
}

/** The lineups in the order of the Sort toggle: by "number" ascending, or by "letter" (lettered first in letter order,
 *  then the untagged by number). Returns a new array. */
export function sortLineupsBy(lineups, by, numbers) {
  const num = (l) => numbers?.get?.(l.id) ?? Infinity;
  // Upgrade C item L3: "letter" ranks by the label the Saved tab shows (labelOf): letters first in TAG_OPTIONS order (AA after Z), then typed labels A to Z, then none.
  const group = (label) => (label === null ? 2 : RANK.has(label) ? 0 : 1);
  const byLabel = (a, b) => {
    const la = labelOf(a);
    const lb = labelOf(b);
    const ga = group(la);
    const gb = group(lb);
    if (ga !== gb) return ga - gb;
    if (ga === 0) return tagRank(la) - tagRank(lb);
    if (ga === 1 && la !== lb)
      return la.localeCompare(lb, "en", { numeric: true, sensitivity: "base" }) || (la < lb ? -1 : 1);
    return 0;
  };
  return [...(Array.isArray(lineups) ? lineups : [])].sort((a, b) => {
    const r = by === "letter" ? byLabel(a, b) : 0;
    if (r !== 0) return r;
    const na = num(a);
    const nb = num(b);
    if (na !== nb) return na < nb ? -1 : 1;
    return byId(a, b);
  });
}
