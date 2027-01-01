// The Showdown Optimizer's group limits and if-then rules (Adam 8:22 PM 12-24): classic's editor (../lineup-if-rules.js) with Showdown's format, every man and every set
// carrying a seat picker (Captain, FLEX or Either), in the Optimizer panel under the Stacks. The GPP and Cash tabs each keep their own list (optimizer-state.js
// defaultModeState rules, sent by buildSettings and by the Fill the rest, swaps and hint requests through requestRules; held by the engine: server/lineup/showdown-rules.js).
// A man joins a rule from his row in the player list (#sd-table) while "Pick from list" is armed, as on classic.
// It imports no other Showdown module, so the Fill the rest, swaps and hint files can read it without a loop back through optimizer-state.js.
import { lineupRulesHtml, wireLineupRules, playerView, usableLineupRules, markRulesOff } from "../lineup-if-rules.js?v=1cf16e9233";

/** The editor's page-only state (the rules open, the armed pick, the last refusal, the rules the last Build switched off), Showdown's own so it never mixes with classic's. */
export const sdRulesUi = { open: new Set(), pick: null, msg: "", off: new Map() };

/** A Build's answer `data` to request `sent`: the rules it switched off as impossible are marked on their headers until the next Build or a change to the rule. */
export const markBuildRulesOff = (sent, data) => markRulesOff(sdRulesUi, sent?.settings?.lineupRules, data?.rulesOff);

/** The editor's view of the board on screen: its men for the name boxes, its two teams, Showdown's format and page state. `mode`: the tab; "cash" shows none of the GPP-only controls. */
export function sdRulesView(board, mode = "gpp") {
  const rows = board?.rows ?? [];
  const teams = [...new Set(rows.map((r) => String(r?.team ?? "").toUpperCase()).filter(Boolean))].sort();
  return {
    ...playerView(rows),
    parts: { teams, games: [] },
    showdown: true,
    cash: mode === "cash",
    ui: sdRulesUi,
    title: "Lineup rules",
  };
}

/** The rules a Fill the rest, swaps or hint request carries for a mode's state `ms`: its finished rules switched on, or null when none (an unfinished one is never sent). */
export function requestRules(ms) {
  const { live } = usableLineupRules(ms?.rules ?? [], { showdown: true }); // Build sends the same (optimizer-state.js rulesSettings calls this)
  return live.length ? live : null;
}

/** The block for one mode's state `ms` on `board`. */
export function rulesHtml(ms, board, mode) {
  return `<div class="sd-rules lr-rules" id="sd-opt-rules">${lineupRulesHtml(ms?.rules ?? [], sdRulesView(board, mode), ms?.rulesDropped ?? 0)}</div>`;
}

/**
 * Wires the block inside `container`: `get()` the mode state, `set(next)` keeps it, `board()` the board on screen, `commit()` redraws the panel and `changed()` tells the
 * Fill the rest panel, the hint lines and the swaps that the rules moved. A click on a player row while "Pick from list" is armed adds him to the rule.
 */
export function wireRules(container, { get, set, board, mode = () => "gpp", commit, changed = () => {} }) {
  const block = container.querySelector("#sd-opt-rules");
  if (!block) return;
  wireLineupRules(block, {
    get: () => get().rules ?? [],
    set: (rules) => {
      const { rulesDropped: _gone, ...ms } = get(); // the unread count is said once; the next save keeps only what was read
      set({ ...ms, rules });
      changed();
    },
    view: () => sdRulesView(board(), mode()),
    commit,
    ui: sdRulesUi,
    pool: container.querySelector("#sd-table"),
  });
}
