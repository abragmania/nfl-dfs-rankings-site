// Tells a DraftKings classic salary CSV from a showdown one, so neither can ever load as the other (PROJECT.md
// D39: classic and showdown never overlap). The only signal used is the Roster Position column: a showdown
// export lists every player twice, once as "CPT" (Captain) and once as "FLEX"; a classic export lists
// "QB", "RB/FLEX", "WR/FLEX", "TE/FLEX" and "DST", never a bare "CPT" or "FLEX".
import { parseCsv } from "../lib/csv.js?v=b726b4fb8e";

/**
 * Returns "showdown" when every row's Roster Position is exactly CPT or FLEX and at least one is CPT;
 * "classic" when no row's Roster Position is CPT or FLEX; "mixed" for anything else (some rows of each, or
 * FLEX rows with no Captain). A row whose Roster Position and ID are both blank is skipped. A file with no rows
 * or no Roster Position column comes back "classic", so the classic parser's own required-column and
 * no-players checks keep reporting it exactly as before.
 */
export function detectSlateType(text) {
  const { rows } = parseCsv(String(text ?? ""));
  let showdownRows = 0;
  let cptRows = 0;
  let counted = 0;
  for (const row of rows) {
    const rp = String(row["Roster Position"] ?? "")
      .trim()
      .toUpperCase();
    // An all-commas row (Excel re-saves add them) is not a player row at all.
    if (rp === "" && String(row.ID ?? "").trim() === "") continue;
    counted++;
    if (rp === "CPT") {
      showdownRows++;
      cptRows++;
    } else if (rp === "FLEX") showdownRows++;
  }
  if (showdownRows === 0) return "classic";
  if (showdownRows === counted && cptRows > 0) return "showdown";
  return "mixed";
}
