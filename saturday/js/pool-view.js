// The player list's In / Out / All switch, where the Excluded chip sat (NBA parity batch 5, Adam 1:11 PM 11-29; NBA pool-view.js, Adam 11-20 on NBA: "I want a default
// view where I don't see the excluded players on my normal screen, but I want to be able to see all players (included + excluded), excluded only and included only
// (default view)", "in should be the default"). In: the men a build in the open mode can use (no excluded man, no man out tonight). Out: only the excluded and Out men.
// All: everyone. In is the view every time the page opens (never remembered). Locked and Starred stay filters inside any view. One copy for the classic Optimizer
// (lineup-pool.js) and the Showdown's (showdown/pool.js); each screen says who is Out (outIdsOf with its own tests). Pure but for paintPoolSwitch, which takes the element.
import { escapeHtml } from "./format.js?v=3724405333";

export const POOL_VIEWS = Object.freeze(["in", "out", "all"]);
export const DEFAULT_POOL_VIEW = "in";
const WORD = Object.freeze({ in: "In", out: "Out", all: "All" });

/** A view name as the switch knows it: anything else is the default (In). Pure. */
export const cleanPoolView = (view) => (POOL_VIEWS.includes(view) ? view : DEFAULT_POOL_VIEW);

/** The ids (strings) of the Out men among `rows`: those `dropped(row)` names (his excludes, or out for a build), never a man `kept(row)` names (locked: a locked
 *  man is shown locked and stays In, NBA's shownPicks). The one Out set of a screen, so its view, its counts and its toast agree. Pure. */
export function outIdsOf(rows, { dropped, kept = () => false }) {
  const out = new Set();
  for (const row of rows ?? []) if (row && !kept(row) && dropped(row)) out.add(String(row.id));
  return out;
}

/** The men a view keeps (`out`: the Out set): In the men not in it, Out only those in it, All everyone. Pure. */
export function inPoolView(rows, view, out) {
  if (view !== "in" && view !== "out") return rows;
  return (rows ?? []).filter((row) => out.has(String(row.id)) === (view === "out"));
}

/** { in, out, all }: In counts the men of `inRows` (the list the In view draws with no filter set) not Out; Out every Out man of `rows` (the slate on screen); All every man. Pure. */
export function poolCounts(rows, out, inRows = rows) {
  const list = rows ?? [];
  return {
    in: (inRows ?? []).filter((row) => !out.has(String(row.id))).length,
    out: list.filter((row) => out.has(String(row.id))).length,
    all: list.length,
  };
}

/** Each segment's hover: `mode` ("GPP", "Cash" or "") names the pool, as NBA's do. Ours: an excluded man comes back by his Exclude button, an Out man on the Injuries tab (Adam 1:35 PM 11-16). */
function tips(mode) {
  return {
    in: `The men in the ${mode} pool: no excluded or Out man`.replace(/\s+/g, " "),
    out: `Only the excluded and Out men${mode ? ` in ${mode}` : ""}: Exclude puts an excluded man back; an Out man comes back on the Injuries tab`,
    all: "Everyone, in and out",
  };
}

const segmentHtml = (v, view, counts, tip) =>
  `<button type="button" data-pview="${v}" class="pv${view === v ? " on" : ""}" aria-pressed="${view === v}" title="${escapeHtml(tip)}">${WORD[v]}${v === "all" ? "" : ` <b>${Number(counts?.[v] ?? 0)}</b>`}</button>`;

/** The switch: In (count) | Out (count) | All, one joined control, the open view lit. Pure. */
export function poolSwitchHtml(view, counts, mode = "") {
  const tip = tips(mode);
  return `<span class="pview" role="group" aria-label="Which men the list shows">${POOL_VIEWS.map((v) => segmentHtml(v, view, counts, tip[v])).join("")}</span>`;
}

/** Draws the switch into `slot` (an element holding it): a drawn switch is patched in place (lit segment, counts, hovers), so a click on it keeps its focus; else it is written. */
export function paintPoolSwitch(slot, view, counts, mode = "") {
  if (!slot) return;
  const buttons = slot.querySelectorAll?.("[data-pview]") ?? [];
  if (buttons.length !== POOL_VIEWS.length) {
    slot.innerHTML = poolSwitchHtml(view, counts, mode);
    return;
  }
  const tip = tips(mode);
  for (const btn of buttons) {
    const v = btn.dataset.pview;
    btn.classList.toggle("on", view === v);
    btn.setAttribute("aria-pressed", String(view === v));
    btn.title = tip[v] ?? "";
    const b = btn.querySelector("b");
    if (b) b.textContent = String(Number(counts?.[v] ?? 0));
  }
}

/** A row drawn only to size the columns (rule 8 of batch 5: switching the view never moves a column): the men of the other views are drawn after the view's rows as
 *  collapsed rows (board.css tr.pool-sizer, visibility: collapse: no height, but the columns are measured with them), with every id, data attribute, keyboard stop,
 *  hover and label taken out, so no control, click, count or reader finds them. `rowHtml`: the row's own markup. Pure. */
export function sizerRowHtml(rowHtml) {
  return String(rowHtml)
    .replace(/\s(?:id|data-[\w-]+|tabindex|title|aria-[\w-]+|for|name|role)="[^"]*"/g, "")
    .replace(
      /<tr\b(?: class="([^"]*)")?/,
      (_m, cls) => `<tr aria-hidden="true" class="pool-sizer${cls ? ` ${cls}` : ""}"`,
    );
}

/** The men drawn as sizer rows: those of `union` (every man any view lists under the filters on show) not among `shown`. Pure. */
export function sizerRowsOf(union, shown) {
  const on = new Set((shown ?? []).map((row) => String(row.id)));
  const seen = new Set();
  return (union ?? []).filter((row) => {
    const id = String(row.id);
    if (on.has(id) || seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}

/** The list does not move under the finger: while the filters, the view and the slate (`sig`) stay as they were, a man drawn last time stays in his row
 *  (greyed when a click made him Out) though the view would now drop him; Adam's next filter change takes him away. `memory`: {sig, ids}, kept by the caller;
 *  `shown`: the rows the view lists now; `passing`: the slate's rows under the filters alone. */
export function holdRows(memory, sig, shown, passing) {
  const listed = new Set(shown.map((r) => String(r.id)));
  const held =
    memory.sig === sig ? passing.filter((r) => memory.ids.has(String(r.id)) && !listed.has(String(r.id))) : [];
  const rows = held.length ? [...shown, ...held] : shown;
  memory.sig = sig;
  memory.ids = new Set(rows.map((r) => String(r.id)));
  return rows;
}

/** The filters and view as one text, for holdRows (a Set in the filters is read as its members). */
export const holdSig = (parts) => JSON.stringify(parts, (_, v) => (v instanceof Set ? [...v] : v));

/** Whose projections `board` is drawn from, for the hold's signature: a source switch is a filter change, so no row of the previous source's list is held over.
 *  Showdown names its ticks on board.mode, classic on its source cards. */
export const sourceSig = (board) => [
  board?.mode?.active ?? null,
  (
    board?.mode?.ticked?.projection?.sources ?? (board?.sources ?? []).filter((c) => c.kind === "projection" && c.use)
  ).map((s) => [s.id, s.weight]),
];

/** The short toast for a man his click took out of the view on show: "Moved to Out" or "Moved to In"; null when he stays in view (All, or no move). Pure. */
export function movedWord(view, wasOut, isOut) {
  if (view === "all" || wasOut === isOut) return null;
  if (view === "in" && isOut) return "Moved to Out";
  if (view === "out" && !isOut) return "Moved to In";
  return null;
}
