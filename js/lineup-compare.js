// NBA parity batch 10 (rules repo 1:17 PM 11-29; Adam 10:15 PM 11-29, Question Q18: built from NBA's, no mock-up): the logic of the Lineups tab's
// Compare screen, after NBA's server/board/lineups-compare.js at commit b430e7c. Three parts, as NBA's: A. a table, one row per lineup, every heading
// a sort; B. a grid of every man against the lineups holding him; C. head to head, two or more lineups set side by side man by man.
// Pure: no DOM (tests/lineup-compare.test.mjs, frozen fixture tests/fixtures/lineup-compare.mjs). The markup is lineup-compare-view.js.
//
// A lineup here: { key, name, tag?, mode: "GPP" | "Cash", men: [man | null] } (men in seat order; null is a seat with no man known).
// A man: { key (the same man across lineups: classic's DraftKings identity, Showdown's person), cardId (his card), name, team, pos, seat (the slot's
// name: QB ... FLEX, or CPT), cpt (true in a Showdown Captain seat), salary, proj, own (the figures of his seat in this lineup, as its card
// shows them), fig: { salary, proj, own } (the figures his grid row shows: classic the same, Showdown his FLEX ones), game (a label, or null) }.
// A figure a lineup or a man does not carry is null and shows as a dash with its reason, never 0 (router Data rules).
import { lookTotals } from "./look-adapter.js?v=6ffaea4a16";

const num = (x) => typeof x === "number" && Number.isFinite(x);
const r1 = (v) => Math.round(v * 10) / 10;
/** The difference of two figures as shown (one decimal); one that rounds to nothing is exactly 0, never -0. */
const gap1 = (a, b) => (num(a) && num(b) ? Math.round((r1(a) - r1(b)) * 10) / 10 + 0 : null);
const menOf = (l) => (l?.men ?? []).filter(Boolean);
const nameOf = (l) => l?.name ?? l?.key ?? "Lineup";
/** A man in his seat: Showdown's Captain and FLEX are two places (the exposure table counts them apart); classic has one. */
export const seatKey = (m) => (m.cpt ? `cpt:${m.key}` : String(m.key));
/** A lineup's men as one key, so two lineups holding the same men in the same seats compare equal whatever the slot order. */
export const menKey = (l) => menOf(l).map(seatKey).sort().join("|");

/** The screen's state: which view shows (cards or compare), the table's sort and direction, the lineups ticked for head to head (keys), the highlighted lineup (key). */
export const freshCompare = () => ({ show: "cards", sort: "proj", dir: -1, picks: [], col: null });

/** Short headings for the grid and head to head: a lineup's own tag (G3 for GPP lineup 3), else C1, C2 for Cash and G1, G2 for GPP in list order. */
export function tagsOf(lineups) {
  const n = { Cash: 0, GPP: 0 };
  return (lineups ?? []).map((l) => {
    const m = l.mode === "Cash" ? "Cash" : "GPP";
    n[m] += 1;
    return l.tag ?? `${m === "Cash" ? "C" : "G"}${n[m]}`;
  });
}

/** A lineup's totals from its seats as shown (look-adapter.js lookTotals, the cards' own): an empty seat makes every total that needs him unknown. */
export function totalsOf(l) {
  const t = lookTotals((l?.men ?? []).map((m) => (m ? { salary: m.salary, proj: m.proj, own: m.own } : {})));
  return { proj: t.proj, salary: t.used, left: t.left, own: t.own };
}

/** Every figure the table shows for one lineup; `top`: the lineup with the highest projection (or null). Each figure is null when not known. */
export function lineupStats(l, top = null) {
  const seats = l?.men ?? [];
  const full = seats.length > 0 && seats.every(Boolean);
  const men = menOf(l);
  const t = totalsOf(l);
  const owned = full && men.every((m) => num(m.own)) ? men : null;
  const lo = owned ? owned.reduce((a, m) => (m.own < a.own ? m : a)) : null;
  const hi = owned ? owned.reduce((a, m) => (m.own > a.own ? m : a)) : null;
  let stack = null;
  if (full && men.every((m) => m.game != null)) {
    const by = new Map();
    for (const m of men) by.set(m.game, (by.get(m.game) ?? 0) + 1);
    const best = [...by].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])))[0];
    stack = { text: `${best[0]} ${best[1]}`, n: best[1] };
  }
  const topKeys = top ? new Set(menOf(top).map(seatKey)) : null;
  const topProj = top ? totalsOf(top).proj : null;
  return {
    proj: t.proj,
    gap: gap1(t.proj, topProj),
    sal: t.salary,
    left: t.left,
    own: t.own,
    lo: lo ? { name: lo.name, team: lo.team, v: lo.own, cardId: lo.cardId } : null,
    hi: hi ? { name: hi.name, team: hi.team, v: hi.own, cardId: hi.cardId } : null,
    u5: owned ? owned.filter((m) => m.own < 5).length : null,
    u10: owned ? owned.filter((m) => m.own < 10).length : null,
    value: num(t.proj) && t.salary ? (t.proj / t.salary) * 1000 : null,
    stack,
    teams: full && men.every((m) => m.team != null) ? new Set(men.map((m) => m.team)).size : null,
    // Upgrade C item L5: men listed Questionable, known only when every seat is filled and every man's status is known (a man off the board is unknown, never "not Questionable").
    q: full && men.every((m) => typeof m.questionable === "boolean") ? men.filter((m) => m.questionable).length : null,
    diff: topKeys && full ? men.filter((m) => !topKeys.has(seatKey(m))).length : null,
  };
}

// The table's columns, NBA's less what NFL has no figure for (Minutes). best: which end is shaded (1 high, -1 low); text: sorts ascending
// first; gpp: a GPP reading, hidden when every lineup is Cash; classicOnly: hidden on a Showdown (one game: no game stack); status: shown only when the
// lineups' men carry an injury status (classic's do, upgrade C item L5; Showdown's do not yet).
export const COLS = Object.freeze([
  { k: "name", label: "Lineup", text: true, v: (s, l) => nameOf(l) },
  { k: "mode", label: "Mode", text: true, v: (s, l) => l.mode ?? null },
  { k: "proj", label: "Proj", best: 1, dp: 1, v: (s) => s.proj },
  { k: "gap", label: "Gap to top", v: (s) => s.gap },
  { k: "sal", label: "Salary used", best: 1, v: (s) => s.sal },
  { k: "left", label: "Salary left", best: -1, v: (s) => s.left },
  { k: "own", label: "Total own", best: -1, dp: 1, v: (s) => s.own },
  { k: "lo", label: "Lowest own man", text: true, v: (s) => s.lo?.v ?? null },
  { k: "hi", label: "Highest own man", text: true, v: (s) => s.hi?.v ?? null },
  { k: "u5", label: "Under 5% own", best: 1, gpp: true, v: (s) => s.u5 },
  { k: "u10", label: "Under 10% own", best: 1, gpp: true, v: (s) => s.u10 },
  { k: "value", label: "Pts per $1K", best: 1, dp: 2, v: (s) => s.value },
  {
    k: "stack",
    label: "Biggest game stack",
    text: true,
    gpp: true,
    classicOnly: true,
    v: (s) => s.stack?.text ?? null,
  },
  { k: "teams", label: "Teams", v: (s) => s.teams },
  { k: "q", label: "Questionable", best: -1, status: true, v: (s) => s.q },
  { k: "diff", label: "Different from top", v: (s) => s.diff },
]);

/** The columns shown: the GPP readings only when a GPP lineup is compared, the game stack only on classic, and Mode only when the lineups are of more than one mode
 *  (classic's tab shows one mode at a time, its Mode buttons say which; NBA drops it when every name says its mode). */
export function shownCols(lineups, { showdown = false } = {}) {
  const gpp = (lineups ?? []).some((l) => l.mode !== "Cash");
  const modes = new Set((lineups ?? []).map((l) => l.mode ?? null));
  const status = (lineups ?? []).some((l) => menOf(l).some((m) => typeof m.questionable === "boolean"));
  return COLS.filter(
    (c) =>
      (gpp || !c.gpp) && !(showdown && c.classicOnly) && !(c.k === "mode" && modes.size < 2) && (status || !c.status),
  );
}

/** Lineups with their stats, the top-projected one the reference (the first on a tie; none when no lineup has a projection). */
export function withStats(lineups) {
  const proj = (lineups ?? []).map((l) => totalsOf(l).proj);
  let ti = -1;
  proj.forEach((v, i) => {
    if (v != null && (ti < 0 || v > proj[ti])) ti = i;
  });
  const top = ti >= 0 ? lineups[ti] : null;
  return (lineups ?? []).map((l) => ({ l, s: lineupStats(l, top), top: l === top }));
}

/** The table's rows in the state's order; a missing figure last in either direction, ties in list order. */
export function sortedRows(lineups, state) {
  const col = COLS.find((c) => c.k === state?.sort) ?? COLS[2];
  const dir = state?.dir === 1 ? 1 : -1;
  const rows = withStats(lineups).map((r, i) => ({ ...r, i, val: col.v(r.s, r.l) }));
  return rows.sort((a, b) => {
    const x = a.val,
      y = b.val;
    if ((x == null) !== (y == null)) return x == null ? 1 : -1;
    if (x == null) return a.i - b.i;
    const c = typeof x === "string" ? x.localeCompare(y, "en", { numeric: true }) : x - y;
    return c ? c * dir : a.i - b.i;
  });
}

/** A figure as the table prints it (`dp`: the column's decimals), so lineups that read the same tie: five lineups all showing 2.88 shade none (iPad walk, item 15). */
export const shownValue = (c, v) => (num(v) && c?.dp != null ? Number(v.toFixed(c.dp)) : v);

/** NBA's shading rule: a column's best figure is shaded only when it tells lineups apart (not when every row ties, nor when half the rows or more share it);
 *  a column of nothing but zeros is dimmed. Returns { best: Map(col key -> value), zero: Set(col key) }. */
export function bestMarks(rows, cols) {
  const best = new Map(),
    zero = new Set();
  for (const c of cols) {
    if (!c.best) continue;
    const vals = rows
      .filter((r) => !(c.gpp && r.l.mode === "Cash"))
      .map((r) => c.v(r.s, r.l))
      .filter(num) // a Cash row has no GPP figure
      .map((v) => shownValue(c, v));
    if (vals.length && vals.every((v) => v === 0)) {
      zero.add(c.k);
      continue;
    }
    if (vals.length < 2) continue;
    const top = c.best > 0 ? Math.max(...vals) : Math.min(...vals);
    if (vals.filter((v) => v === top).length * 2 < vals.length) best.set(c.k, top);
  }
  return { best, zero };
}

const figProj = (m) => (num(m?.fig?.proj) ? m.fig.proj : -1);

/** Every man used, most-held first, then the higher projection, then by name: [{ man, key, count, cpt, flex, seats: [the man in that lineup's seat, or null] }].
 *  A Showdown man is one row with his Captain and FLEX counts apart (the exposure table's way); one lineup holds him once. */
export function playerGrid(lineups) {
  const by = new Map();
  (lineups ?? []).forEach((l, i) => {
    for (const m of menOf(l)) {
      if (m.key == null) continue;
      const k = String(m.key);
      if (!by.has(k)) by.set(k, { man: m, key: k, count: 0, cpt: 0, flex: 0, seats: lineups.map(() => null) });
      const e = by.get(k);
      if (e.seats[i]) continue;
      e.seats[i] = m;
      e.count++;
      if (m.cpt) e.cpt++;
      else e.flex++;
      if (!m.cpt && e.man.cpt) e.man = m; // the row reads his FLEX figures where a lineup has him at FLEX
    }
  });
  return [...by.values()].sort(
    (a, b) =>
      b.count - a.count || figProj(b.man) - figProj(a.man) || String(a.man.name).localeCompare(String(b.man.name)),
  );
}

/** The lineups for head to head: those ticked (in list order), else the top-projected lineup and the next that holds different men (an exact
 *  duplicate tells nothing); when every lineup is the same, the top two. */
export function h2hLineups(lineups, state) {
  const picked = (lineups ?? []).filter((l) => (state?.picks ?? []).includes(l.key));
  if (picked.length >= 2) return picked;
  const top = sortedRows(lineups, { sort: "proj", dir: -1 }).map((r) => r.l);
  if (top.length < 2) return top;
  const other = top.slice(1).find((l) => menKey(l) !== menKey(top[0])) ?? top[1];
  return [top[0], other];
}

/** Head to head: rows by man, those every lineup holds in the same kind of seat first (shared), then the most held and the higher projection; each lineup's
 *  totals and, after the first, its difference from the first (salary in dollars; projection and own as shown, to one decimal). */
export function headToHead(sel) {
  const list = sel ?? [];
  const rows = playerGrid(list).map((r) => ({
    ...r,
    shared: r.count === list.length && (r.cpt === 0 || r.flex === 0),
  }));
  rows.sort(
    (a, b) =>
      b.shared - a.shared ||
      b.count - a.count ||
      figProj(b.man) - figProj(a.man) ||
      String(a.man.name).localeCompare(String(b.man.name)),
  );
  const tots = list.map(totalsOf);
  const diffs = tots.map((t) => ({
    proj: gap1(t.proj, tots[0]?.proj),
    salary: num(t.salary) && num(tots[0]?.salary) ? t.salary - tots[0].salary : null,
    own: gap1(t.own, tots[0]?.own),
  }));
  return {
    rows,
    tots,
    diffs,
    shared: rows.filter((r) => r.shared).length,
    differ: rows.filter((r) => !r.shared).length,
  };
}

/** The phone's Sort drop-down value that stands for tapping the lit sort word again. */
export const SORT_REVERSE = "reverse";

/** The drop-down's choice as the sort word it stands for: another column is a click on its word, SORT_REVERSE a second click on the lit one. */
export function sortChoice(value, state) {
  const s = state ?? freshCompare();
  return compareClick({ cmp: "sort", k: value === SORT_REVERSE ? s.sort : value }, s);
}

/** A click on a Compare control (its dataset: cmp = show | sort | pick | col | clear, with v, k or key); the new state, the same object when not ours. */
export function compareClick(ds, state) {
  const s = state ?? freshCompare();
  switch (ds?.cmp) {
    case "show":
      return { ...s, show: ds.v === "compare" ? "compare" : "cards" };
    case "sort": {
      const col = COLS.find((c) => c.k === ds.k);
      if (!col) return s;
      return s.sort === ds.k ? { ...s, dir: -s.dir } : { ...s, sort: ds.k, dir: col.text ? 1 : -1 };
    }
    case "pick":
      return ds.key == null
        ? s
        : { ...s, picks: s.picks.includes(ds.key) ? s.picks.filter((k) => k !== ds.key) : [...s.picks, ds.key] };
    case "col":
      return ds.key == null ? s : { ...s, col: s.col === ds.key ? null : ds.key };
    case "clear":
      return { ...s, picks: [] };
    default:
      return s;
  }
}

/** Adam's ruling (12:36 PM, ARCHIVE.md "Monday 11-09 orders" item 9): a new Build resets Compare. `seen`: the build ids the screen last drew (a Set, or null before the
 *  first draw); `ids`: the builds now. A build id not seen before is a new Build: { reset: true }. Removing a build, or the first draw, is not. */
export function newBuildSeen(seen, ids) {
  const now = new Set((ids ?? []).filter((x) => x != null).map(String));
  const reset = seen instanceof Set && [...now].some((id) => !seen.has(id));
  return { reset, seen: now };
}
