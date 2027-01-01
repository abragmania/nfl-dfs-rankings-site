// NBA parity batch 10 (rules repo 1:17 PM 11-29): the Showdown Lineups tab's Compare screen, the same screen as classic's (../lineup-compare.js,
// ../lineup-compare-view.js) for a game's lineups. A man is one row of the grid however he is seated, his Captain and FLEX counted apart, as the exposure
// table counts them; a Captain seat is marked C. The state is per game and page-only; a new Build resets it (Adam 12:36 PM, ARCHIVE.md "Monday 11-09 orders" item 9).
// lineups-view.js hands over what it shows (its own lists and filter bar), so this file never imports it.
import { freshCompare, newBuildSeen } from "../lineup-compare.js?v=7d3d3ad9f5";
import { compareHtml, compareSwitchHtml } from "../lineup-compare-view.js?v=7d3d3ad9f5";
import { wireCompare, escapeClosesCompare, onScreen, sizeCompareBoxes } from "../lineup-compare-wire.js?v=7d3d3ad9f5";
import { boardIndex } from "./optimizer-state.js?v=7d3d3ad9f5";
import { playerFigures } from "./lineup-meter.js?v=7d3d3ad9f5";
import { lineupModeOf } from "../lineup-cash.js?v=7d3d3ad9f5";
import { numberLineups, lineupLabel } from "../lineup-tags.js?v=7d3d3ad9f5";

let cmp = { key: null, state: freshCompare(), seen: null };

const stateFor = (key) => {
  if (cmp.key !== key) cmp = { key, state: freshCompare(), seen: null };
  return cmp.state;
};

/** Whether the game's Lineups tab shows Compare now. */
export const sdCompareOn = (key) => stateFor(key).show === "compare";

/** The game's builds now: a build id not seen before is a new Build, and Compare goes back to fresh. */
export function syncSdCompare(key, builds) {
  stateFor(key);
  const out = newBuildSeen(
    cmp.seen,
    (builds ?? []).map((b) => b?.id),
  );
  cmp.seen = out.seen;
  if (out.reset) cmp.state = freshCompare();
}

/** The Cards | Compare switch in the Showdown bar's own buttons. */
export const sdCompareSwitchHtml = (key) =>
  compareSwitchHtml(stateFor(key), { wrap: "sdl-views sdl-show", btn: "sdl-btn", on: "active" });

const num = (x) => (typeof x === "number" && Number.isFinite(x) ? x : null);

/** His FLEX figures off the board (the grid row's), or null ones when he is not on it. */
function flexFig(row) {
  if (!row) return { salary: null, proj: null, own: null };
  const f = playerFigures(row, false);
  return { salary: num(row.salary), proj: num(f.proj), own: f.notOnBoard ? null : num(f.own) };
}

/** One seat in compare's shape. `live`: the seat's figures off the board now (Saved) rather than as built. */
function seatMan(s, index, live) {
  if (!s) return null;
  const person = String(s.personId ?? index.personOf.get(String(s.playerId)) ?? s.playerId);
  const row = index.rowOf.get(person) ?? null;
  const cpt = String(s.slot ?? "").toUpperCase() === "CPT";
  let seat = { salary: num(s.salary), proj: num(s.proj), own: num(s.own) };
  if (live) {
    const f = row ? playerFigures(row, cpt) : null;
    seat = row
      ? { salary: num(cpt ? row.cptSalary : row.salary), proj: num(f.proj), own: f.notOnBoard ? null : num(f.own) }
      : { salary: num(s.salary), proj: null, own: null };
  }
  const fig = !cpt && !live ? seat : flexFig(row);
  return {
    key: person,
    cardId: person,
    name: String(row?.name ?? s.name ?? ""),
    team: row?.team ?? s.team ?? null,
    pos: row?.pos ?? s.pos ?? null,
    seat: cpt ? "CPT" : "FLEX",
    cpt,
    ...seat,
    fig,
    game: null,
  };
}

/**
 * The lineups Compare is given: the view's own. `v`: lineups-view.js's view data (board, saved); `view`: "recent" | "saved"; `shown`: for recent
 * [{build, items}] (lineups-view.js shownRecent), for saved the saved lineups shown (savedShown).
 */
export function sdCompareLineups(v, view, shown) {
  const index = boardIndex(v.board);
  if (view === "saved") {
    const numbers = numberLineups(v.saved?.lineups ?? []);
    return (shown ?? []).map((l) => {
      const cash = lineupModeOf(l) === "cash";
      const n = numbers.get(l.id);
      return {
        key: `s:${l.id}`,
        name: lineupLabel(l, numbers),
        tag: n != null ? `${cash ? "C" : "G"}${n}` : undefined,
        mode: cash ? "Cash" : "GPP",
        men: (l.slots ?? []).map((s) => seatMan(s, index, true)),
      };
    });
  }
  return (shown ?? []).flatMap(({ build, items }) =>
    [...items]
      .sort((a, b) => a.index - b.index)
      .map((l) => {
        const cash = build.mode === "cash";
        return {
          key: `n:${l.uid ?? `${build.id}-${l.index}`}`,
          name: `${cash ? "Cash" : "Lineup"} ${l.index + 1}`,
          tag: `${cash ? "C" : "G"}${l.index + 1}`,
          mode: cash ? "Cash" : "GPP",
          copies: cash ? null : num(l.meter?.uniqueness?.copies),
          men: (l.slots ?? []).map((s) => seatMan(s, index, false)),
        };
      }),
  );
}

/** The body in place of the exposure column and the cards: the filter bar (with no gray-out toggle), then the Compare screen. `input`: lineups-view.js compareInput's {shown, bar, none}. */
export function sdCompareBodyHtml(key, v, view, input) {
  const lineups = sdCompareLineups(v, view, input.shown);
  return `${input.bar}<div class="nl sd-look cp-sd">${compareHtml(lineups, stateFor(key), { showdown: true, figures: view === "saved" ? "the live board, as the saved cards show them" : "as built, as the cards show them", empty: input.none })}</div>`;
}

/** Wires the tab's box once: the switch, the Compare controls and Escape. `key()`: the game on show; `redraw`: the tab's draw. */
export function wireSdCompare(container, key, redraw) {
  const get = () => stateFor(key());
  sizeCompareBoxes(container); // every draw: the boxes to the room left on screen
  if (
    !wireCompare(container, {
      get,
      set: (s) => {
        stateFor(key());
        cmp.state = s;
      },
      redraw,
    })
  )
    return;
  escapeClosesCompare({
    isOpen: () => get().show === "compare" && onScreen(container.querySelector?.("[data-cmp-screen]")),
    close: () => {
      cmp.state = { ...get(), show: "cards" };
      redraw();
    },
  });
}
