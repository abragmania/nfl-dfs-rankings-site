// The request behind the meter's "just as unique at" figure: the GPP tab's own rules with none of his seats held, to POST .../lineup/gpp-fill.
// Its own file, imported by lineup.js alone: gpp-fill.js imports the Optimizer, which imports the meter.
import { tabRules } from "./gpp-fill.js?v=d15b2a9747";
import { FRONTIER_MAX_OFF } from "./spot-verdict.js?v=d15b2a9747";

/** { frontier: true, withinPct, excludes, no?, teamLimits?, stacks?, lineupRules? } from the tab's settings, or null: not the GPP tab,
 *  or a rule box that cannot be read. The line runs FRONTIER_MAX_OFF percent down from the top projection. */
export function openFrontierBody(ks, board) {
  if (ks?.mode !== "gpp") return null;
  const { rules } = tabRules(ks.gpp ?? {}, board);
  return rules ? { frontier: true, withinPct: FRONTIER_MAX_OFF, ...rules } : null;
}
