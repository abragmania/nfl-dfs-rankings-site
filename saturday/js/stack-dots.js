// Game-stack dots on a GPP lineup card (upgrade C item S6, Adam 2:48 PM 12-24, reopening his 11-09 look ruling for this): a small dot in each man's slot box
// coloured for the game he is from, so a stack reads at a glance. A game holding two or more of the lineup's men wears its colour (the home team's colour in
// the slate's team palette, the one the cards' rows already wear); a man alone from his game gets a hollow muted ring; a man with no known game gets none.
// Markup only; pure but for the theme read the rows' own tint makes (look-row.js teamVars).
import { escapeHtml } from "./format.js?v=6e66edda24";
import { teamColours } from "./lineup-card.js?v=6e66edda24";
import { liftForDark } from "./team-palette.js?v=6e66edda24";

const homeOf = (game) => {
  const m = /@\s*([A-Z0-9]+)\s*$/i.exec(String(game ?? ""));
  return m ? m[1].toUpperCase() : null;
};

/** Each man's dot, in the order given: {game, n (men of the lineup in his game), home} or null with no game. `men`: [{gameId}] (null for an empty seat). */
export function gameDots(men) {
  const list = Array.isArray(men) ? men : [];
  const games = list.map((m) => {
    const g = String(m?.gameId ?? "")
      .trim()
      .toUpperCase();
    return g || null;
  });
  const counts = new Map();
  for (const g of games) if (g) counts.set(g, (counts.get(g) ?? 0) + 1);
  return games.map((g) => (g ? { game: g, n: counts.get(g), home: homeOf(g) } : null));
}

/** The dot's markup (inside the slot box), "" for none. `palette`: the slate's team colours. */
export function gameDotHtml(dot, palette = null) {
  if (!dot) return "";
  if (dot.n < 2)
    return `<i class="gdot gdot-one" title="${escapeHtml(`Game dot (an open ring: no stack): ${dot.game}, the only man of this lineup from this game`)}"></i>`;
  const { colour } = teamColours(palette, dot.home);
  const dark = typeof document === "undefined" || document.documentElement?.dataset?.theme !== "light";
  return `<i class="gdot" style="--gd:${escapeHtml(dark ? liftForDark(colour) : colour)}" title="${escapeHtml(`Game stack dot (one colour per game): ${dot.game}, ${dot.n} men of this lineup`)}"></i>`;
}
