// NBA parity batch 10 (rules repo 1:17 PM 11-29): the classic Lineups tab's Compare screen. Its state (cmpState: Cards or Compare, the sort, the ticks, the
// highlight) is page-only, as the tab's other choices; a new Build resets it (Adam 12:36 PM, ARCHIVE.md "Monday 11-09 orders" item 9). The lineups compared are the
// ones the tab shows, after the player box and the Filter / Without men (NBA's), of the mode on show: Recently generated as built, Saved off the live board.
// look-lineups.js calls these with what it already holds, so this file never imports it. Logic: lineup-compare.js; markup: lineup-compare-view.js.
import { freshCompare, newBuildSeen } from "./lineup-compare.js?v=7b9b35eaaa";
import { compareHtml, compareSwitchHtml } from "./lineup-compare-view.js?v=7b9b35eaaa";
import { wireCompare, escapeClosesCompare, onScreen, sizeCompareBoxes } from "./lineup-compare-wire.js?v=7b9b35eaaa";
import { STATUS_INFO } from "./table.js?v=7b9b35eaaa";

export let cmpState = freshCompare();
let seen = null; // the build ids the screen last drew (lineup-compare.js newBuildSeen)

export const compareOn = () => cmpState.show === "compare";

/** The tab's two builds' ids (GPP and Cash); a new Build gives a new one, and the screen goes back to fresh: the cards, no ticks. */
export function syncClassicCompare(tabs) {
  const ids = ["gpp", "cash"].map((m) => {
    const r = tabs?.[m]?.results;
    return r ? (r.buildId ?? r.builtAt ?? null) : null;
  });
  const out = newBuildSeen(seen, ids);
  seen = out.seen;
  if (out.reset) cmpState = freshCompare();
}

/** The switch for the tab's bar. */
export const classicCompareSwitchHtml = () => compareSwitchHtml(cmpState);

const modeOf = (cash) => (cash ? "Cash" : "GPP");
const num = (x) => (typeof x === "number" && Number.isFinite(x) ? x : null);

/** One man of a classic lineup in compare's shape. `p`: {id, name, pos, team, salary, proj, own} (a batch's player, or savedLineupPlayers's); `row`: his live board row. */
function manOf(p, seat, row, identityOf, rowById) {
  if (!p) return null;
  const fig = { salary: num(p.salary), proj: num(p.proj), own: num(p.own) };
  return {
    key: String(identityOf(p.id, rowById)),
    cardId: String(p.id),
    name: String(p.name ?? ""),
    team: p.team ?? null,
    pos: p.pos ?? null,
    seat,
    cpt: false,
    ...fig,
    fig,
    game: row?.gameId ?? null,
    questionable: questionableOf(row),
  };
}

/** Upgrade C item L5: true when the player list badges him Q (table.js statusTagsHtml: the board's status word, or the injury report's when the board has none);
 *  undefined (unknown, never "not Questionable") when he is not on the board. */
export function questionableOf(row) {
  if (!row) return undefined;
  // Adam's own In or Out, and a man his typed number brought back: the list draws no Q for them.
  if (row.override?.status === "in" || row.override?.status === "out" || row.flags?.includes("revived")) return false;
  const word = String(row.status ?? "").trim() || String(row.injury?.status ?? "").trim();
  return STATUS_INFO[word.toLowerCase()]?.short === "Q";
}

/**
 * The lineups Compare is given. `c`: { view ("new" | "saved"), batches (look-lineups.js shownBatches), saved (the saved lineups shown), rowById,
 * savedPlayers (look-lineups.js savedLineupPlayers), titleParts (look-lineups.js cardTitleParts), identityOf, slots (LINEUP_SLOTS), numbers (lineup-tags.js numberLineups of the slate) }.
 * A built lineup is "Lineup N" (its card's name), tagged G N or C N; a saved one keeps its name, tagged by its Entries number.
 */
export function classicCompareLineups(c) {
  const row = (id) => c.rowById?.get(String(id)) ?? null;
  if (c.view === "saved") {
    return (c.saved ?? []).map((l) => {
      const cash = l.mode === "cash";
      const n = c.numbers?.get?.(l.id);
      const men = c
        .savedPlayers(l, c.rowById)
        .map((p, i) => manOf(p, l.slots?.[i]?.slot ?? null, row(p.id), c.identityOf, c.rowById));
      const t = c.titleParts ? c.titleParts(l, c.numbers) : { prefix: "", name: l.name }; // the saved card's own title: "Lineup 24" for a name the app gave it
      return {
        key: `s:${l.id}`,
        name: [t.prefix, t.name].filter(Boolean).join(" ") || "Lineup",
        tag: n != null ? `${cash ? "C" : "G"}${n}` : undefined,
        mode: modeOf(cash),
        men,
      };
    });
  }
  return (c.batches ?? []).flatMap((b) =>
    [...b.shown]
      .sort((x, y) => x.index - y.index)
      .map((e) => {
        const cash = b.r.mode === "cash";
        const men = (e.item.players ?? []).map((p, i) =>
          manOf(p, c.slots?.[i] ?? p.pos ?? null, row(p.id), c.identityOf, c.rowById),
        );
        return {
          key: `n:${e.item.uid ?? `${b.tab}-${e.index}`}`,
          name: `Lineup ${e.index + 1}`,
          tag: `${cash ? "C" : "G"}${e.index + 1}`,
          mode: modeOf(cash),
          men,
        };
      }),
  );
}

/** The body the tab draws in place of the exposure table and the cards while Compare is on. `empty`: the tab's own words for no lineup shown. */
export function classicCompareHtml(c, empty) {
  return compareHtml(classicCompareLineups(c), cmpState, {
    showdown: false,
    figures: c.view === "saved" ? "the live board, as the saved cards show them" : "as built, as the cards show them",
    empty,
  });
}

/** Wires the tab's box once: the switch, the Compare controls and Escape. `redraw`: the page's commit. */
export function wireClassicCompare(container, redraw) {
  sizeCompareBoxes(container); // every draw: the boxes to the room left on screen
  if (
    !wireCompare(container, {
      get: () => cmpState,
      set: (s) => {
        cmpState = s;
      },
      redraw,
    })
  )
    return;
  escapeClosesCompare({
    isOpen: () => compareOn() && onScreen(container.querySelector?.("[data-cmp-screen]")),
    close: () => {
      cmpState = { ...cmpState, show: "cards" };
      redraw();
    },
  });
}
