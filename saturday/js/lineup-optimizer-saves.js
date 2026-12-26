// The classic Optimizer's new-lineup cards: which tab's batch holds a card, Remove build, Save and Save all unsaved, the saved
// list read again after an already-saved answer, and a card's Discard. Moved out of lineup-optimizer.js unchanged when that file
// passed the 600-line cap (RULES.md R87, 2026-11-30); lineup-optimizer.js re-exports the public ones and wires the buttons.
// `state`, `opt` and commit are lineup.js's; this file holds no state of its own.
import { store } from "./state.js?v=49e8b4a5b5";
import { batchBuild } from "./lineup-builds.js?v=49e8b4a5b5";
import { postLineup, getLineups } from "./api.js?v=49e8b4a5b5";
import { saveOutcome, isAlreadySavedAnswer } from "./save-outcome.js?v=49e8b4a5b5"; // Save and Save all never refuse a lineup already saved (Adam 6:30 PM 11-09)
import { state, opt, commit } from "./lineup.js?v=49e8b4a5b5";
import { cardIsSaved, savedOfActiveSlate } from "./lineup-view.js?v=49e8b4a5b5";
import { discardClassicLineups } from "./classic-kept-builds.js?v=49e8b4a5b5"; // NBA parity batch 11 (rules repo 1:17 PM 11-29): builds kept on the server
import { savedSetKeys, uniqueSavedName, slotsForSave } from "./lineup-optimizer-request.js?v=49e8b4a5b5";

/** The tab (gpp, cash) whose batch holds card `uid`: the Lineups screen shows both tabs' builds. */
export function tabOfUid(uid) {
  for (const key of Object.keys(opt.tabs)) if (opt.tabs[key].results?.lineups.some((l) => l.uid === uid)) return key;
  return opt.mode;
}

/** Removes the shown lineups of a build from the Lineups screen, `uids` exactly (saved lineups stay); nothing left of it, the build goes. */
export function removeBuild(tabKey, uids) {
  const tab = opt.tabs[tabKey];
  if (!tab?.results) return;
  const gone = new Set(uids);
  const results = tab.results;
  const taken = results.lineups.filter((l) => gone.has(l.uid));
  tab.results.lineups = tab.results.lineups.filter((l) => !gone.has(l.uid));
  discardClassicLineups(results, taken, store.get().board, !results.lineups.length); // NBA parity batch 11: kept so on the server
  if (!tab.results.lineups.length) tab.results = null;
  tab.doneNote = false;
  commit();
}

/** Saves the given new lineups through the existing save-lineup route (D57: with the active slate key), for `saveGenerated` and the Lineups screen's Save all unsaved. */
export const saveGeneratedUids = (uids) => saveGenerated(uids);

/** Saves the given new lineups one after another through the existing save-lineup route (D57: with the active slate
 *  key). A saved card stays where it is and shows a disabled "Saved ✓" (Adam 2026-10-11), and it lands in the Saved
 *  tab; a card already saved, or matching a saved lineup, is skipped; the first failure stops the run and stays. */
export async function saveGenerated(uids) {
  if (opt.saving || opt.generating || !uids.length) return;
  const tabKey = tabOfUid(uids[0]);
  const tab = opt.tabs[tabKey];
  const results = tab?.results;
  if (!results) return;
  opt.saving = true;
  tab.saveError = null;
  state.justSaved = new Set(); // Saved marks what this run saves (walkthrough friction, PROJECT.md Part 4 item 5)
  commit();
  const slateKey = results.slateKey ?? "main"; // the slate these lineups were made for, not the one on screen now
  const rowById = new Map((store.get().board?.rows ?? []).map((r) => [String(r.id), r]));
  const mode = results.mode === "cash" ? "cash" : "gpp"; // Cash mode job 3b, 2026-10-17: a card saves in the mode it was built in
  const stem = mode === "cash" ? "Cash" : "Lineup";
  const cardNameOf = (lineup) => `${stem} ${results.lineups.indexOf(lineup) + 1}`;
  const skipped = [];
  const failed = [];
  let savedCount = 0;
  const answeredSaved = []; // cards the server answered "already saved": the list is read again after the run
  let stopped = null; // the reason the run stopped: every card after it is listed as not saved with it (G62)
  for (const uid of uids) {
    const lineup = results.lineups.find((l) => l.uid === uid);
    if (!lineup) {
      failed.push({ name: "a lineup", reason: "it is no longer on the list" });
      continue;
    }
    // Already saved is checked before a stop, so a saved card is never listed as "Not saved": never sent again, never refused (Adam 6:30 PM 11-09)
    if (cardIsSaved(lineup, savedSetKeys(savedOfActiveSlate(mode), rowById), rowById)) {
      skipped.push(cardNameOf(lineup));
      continue;
    }
    if (stopped) {
      failed.push({ name: cardNameOf(lineup), reason: stopped });
      continue;
    }
    try {
      // The card's own name ("Lineup 2", "Cash 2") is kept as the saved name unless this slate already has it (Entries
      // picks lineups by name, so names stay unique per slate, across both modes).
      const taken = savedOfActiveSlate(null).map((l) => l.name);
      const cardName = cardNameOf(lineup);
      const name = uniqueSavedName(cardName, taken, stem);
      const data = await postLineup({
        name,
        slots: slotsForSave(lineup.players),
        slate: slateKey,
        ...(mode === "cash" ? { mode } : {}),
        build: batchBuild(results),
      }); // Cash 3b fix round, 2026-10-17: GPP sends no mode
      if (isAlreadySavedAnswer(data)) {
        // saved elsewhere since this list was read: the list is read again after the run
        answeredSaved.push(lineup);
        skipped.push(cardName);
        continue;
      }
      if (!data || data.ok === false) {
        stopped = data?.error?.message ?? "Could not save the lineup.";
        failed.push({ name: cardName, reason: stopped });
        continue;
      }
      // The saved list decides "Saved ✓" (so a later Delete shows Save again); the card's own flag is only for a
      // save answer that carried no list to match against.
      if (Array.isArray(data.lineups)) state.savedLineups = data.lineups;
      else lineup.saved = true;
      if (data.lineup?.id) state.justSaved.add(data.lineup.id);
      savedCount++;
    } catch (e) {
      stopped = `Could not reach the server: ${e.message}`;
      failed.push({ name: cardNameOf(lineup), reason: stopped });
    }
  }
  if (answeredSaved.length) {
    // Saved ✓ follows the saved list (so a later Delete shows Save again); the card's own flag only when the list, read again or not
    // (a failed read keeps the old one), still cannot show its twin. As Showdown's knownSaved (showdown/lineups-screen.js).
    await rereadSavedLineups();
    const keys = savedSetKeys(savedOfActiveSlate(mode), rowById);
    for (const lineup of answeredSaved) if (!cardIsSaved(lineup, keys, rowById)) lineup.saved = true;
  }
  const said = saveOutcome({ asked: uids.length, saved: savedCount, skipped, failed });
  tab.saveError = said.text || null;
  tab.saveTone = said.tone;
  opt.saving = false;
  commit();
}

/** The saved list read again after a save found a lineup already saved that this page's list did not hold (saved from another tab or device): the Saved tab then shows it. A failed read keeps the list and says so in the console only; the card already reads Saved ✓. */
export async function rereadSavedLineups() {
  try {
    const fresh = await getLineups();
    if (fresh && fresh.ok !== false && Array.isArray(fresh.lineups)) state.savedLineups = fresh.lineups;
    else
      console.warn(
        "Saved lineups: the list could not be read again after an already-saved answer",
        fresh?.error?.message ?? "",
      );
  } catch (e) {
    console.warn("Saved lineups: the list could not be read again after an already-saved answer", e);
  }
}

export function discardGenerated(uid) {
  const tab = opt.tabs[tabOfUid(uid)];
  if (!tab?.results) return;
  const taken = tab.results.lineups.filter((l) => l.uid === uid);
  tab.results.lineups = tab.results.lineups.filter((l) => l.uid !== uid);
  discardClassicLineups(tab.results, taken, store.get().board, !tab.results.lineups.length); // NBA parity batch 11: kept so on the server
  commit();
}
