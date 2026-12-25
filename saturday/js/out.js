import {
  rowIsOut as serverRowIsOut,
  statusSetting,
  twogunCallsOut,
  inNeedsNumber,
  TYPE_A_PROJECTION,
  unusedTypedProj,
  adamTouched,
  projWithoutOut,
  rowHideKind,
  rowList,
  listMeaningOf,
  listWordsOf,
  listFeedOf,
} from "../server/rank/sidelined.js?v=ca4af8b546";

export {
  twogunCallsOut,
  inNeedsNumber,
  TYPE_A_PROJECTION,
  unusedTypedProj,
  adamTouched,
  projWithoutOut,
  rowHideKind,
  rowList,
  listMeaningOf,
  listFeedOf,
}; // the page reads the server's pure tests through this one module (it is the page module the site build rewrites)

// TwoGun's callText already starts with its own "[lean] " tag; the tag is printed once, so that prefix is dropped.
export const untagged = (text) => (text ? String(text).replace(/^\[[^\]]*\]\s*/, "") : "");

/** "On injured reserve (ESPN)" for a man a season-type list holds out (server/rank/sidelined.js), else "". The one copy of the page's short reason. */
export function listReason(row) {
  const words = listWordsOf(row);
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : "";
}

/** The same as a full sentence, for a hover. */
export const listReasonText = (row) =>
  rowList(row) ? `${listReason(row)}: projection 0 until a feed shows him activated.` : "";

export function twoGunOutReason(row) {
  const flags = Array.isArray(row?.flags) ? row.flags : [];
  if (flags.includes("revived") || statusSetting(row) === "in") return null;
  const parts = [];
  if (flags.includes("outAfterStamp") && rowList(row)) {
    parts.push(listReasonText(row)); // the list is the reason, not a ruling for this game
  } else if (flags.includes("outAfterStamp")) {
    parts.push("Ruled out after TwoGun's board was made (the injury report now lists him out). Projection 0.");
  }
  if (row?.tg?.heldOut) parts.push(row.tg.heldOut); // he quoted the same word and called PLAY; the weekday "ruled out" note still holds him (overlay.js ruledOutHeldWords)
  // His call counts only where it is in use (source order, step 3): tg is attached with his calls off too, and then it is no reason.
  if (row?.tg?.call === "OUT" && twogunCallsOut(row)) {
    const tag = row.tg.tag ? ` [${row.tg.tag}]` : "";
    const text = untagged(row.tg.callText);
    parts.push(`TwoGun calls him OUT${tag}${text ? `: ${text}` : "."}`);
  }
  return parts.length ? parts.join(" ") : null;
}

// The one out-test (Adam 2026-10-15, R82; 2026-11-12 the source order): the server's own rowIsOut (server/rank/sidelined.js), so the page, the
// grade, the row dimming, the Lineup Builder and the optimizer agree. His own In / Out decides first, a typed number revives, then the row's status.
export const rowIsOut = serverRowIsOut;

/** Whether a build drops this man for being out: ruled out after TwoGun's board (not revived, not his own In), or out by the one out-test. The one copy of
 *  lineup-optimizer.js minRowOut's two out tests; the pool's Out view reads it too (NBA parity batch 5, Adam 1:11 PM 11-29). Pure. */
export function outForBuild(row) {
  const flags = Array.isArray(row?.flags) ? row.flags : [];
  if (flags.includes("outAfterStamp") && !flags.includes("revived") && row.override?.status !== "in") return true; // Adam's own In clears it (2026-11-12)
  return Boolean(rowIsOut(row));
}

// The hover for a revived row's muted status (typed projection brought him back), else null.
export function revivedStatusTitle(row, label) {
  const flags = Array.isArray(row?.flags) ? row.flags : [];
  if (!flags.includes("revived")) return null;
  const typed = row.override?.proj ?? row.proj;
  return `Listed ${label || "out"}; back in because you typed ${typed == null ? "a projection" : (Math.round(Number(typed) * 10) / 10).toFixed(1)}`;
}
