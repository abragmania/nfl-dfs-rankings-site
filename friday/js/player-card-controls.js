// The player card's Lock, Exclude, Min % and Max % on the classic Optimizer: the list's own state and writers, never a copy, so the card
// and the row cannot differ. app.js hands this to initPlayerCard, which keeps player-card.js free of the Optimizer's modules.
import { store, activeSlateRows } from "./state.js?v=16b5c3d8ff";
import { state, opt, commit, syncLineupState } from "./lineup.js?v=16b5c3d8ff";
import { lockPool, unlockPool, toggleExclude } from "./lineup-slots.js?v=16b5c3d8ff";
import { setPlayerLimit, playerMinFor, playerMaxFor, slateKeyOf, parsePct } from "./lineup-optimizer.js?v=16b5c3d8ff";
import { addToRule } from "./lineup-view.js?v=16b5c3d8ff";
import { lrUi, inQuickForm, showQuickForm } from "./lineup-if-rules.js?v=16b5c3d8ff";

export const classicCardControls = {
  parse: parsePct,
  /** What the card draws for him, or null when he is not on the classic slate on screen. */
  read(id) {
    const board = store.get().board;
    if (!board || !activeSlateRows(board).some((r) => String(r.id) === id)) return null;
    syncLineupState(board);
    const key = slateKeyOf(board);
    return {
      id,
      parse: parsePct,
      locked: state.locks.has(id),
      excluded: state.excludes.has(id),
      showLimits: opt.mode !== "cash", // the Cash list has no Min % or Max % (columns.js)
      min: playerMinFor(key)[id] ?? "",
      max: playerMaxFor(key)[id] ?? "",
      mode: opt.mode,
      message: state.addErrorId === id ? (state.addError ?? "") : "",
      // `Add to a rule`: GPP only. `tested`: he is the rule form's "If" man, not one of the men it raises or cuts.
      rule: opt.mode !== "cash" ? { on: inQuickForm(lrUi, id), tested: lrUi.quick?.x === id } : null,
    };
  },
  rule(id) {
    syncLineupState(store.get().board);
    addToRule(id);
    commit();
    showQuickForm(lrUi);
  },
  // Each write brings the state up to the board first: a board pulled since the card was drawn must not load over what he just pressed.
  lock(id) {
    syncLineupState(store.get().board);
    if (state.locks.has(id)) unlockPool(id);
    else lockPool(id);
    commit();
  },
  exclude(id) {
    syncLineupState(store.get().board);
    toggleExclude(id);
    commit();
  },
  limit(field, id, text) {
    syncLineupState(store.get().board);
    setPlayerLimit(field, id, text);
    opt.formError = null; // as the row's box does: a Build refusal over a Min % or Max % he has now mended goes
    commit();
  },
};
