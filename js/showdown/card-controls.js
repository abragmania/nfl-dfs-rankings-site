// The player card's Lock, Exclude, Min % and Max % on a Showdown: one line for FLEX and one for Captain, each reading and writing the
// Optimizer state the pool row draws (optimizer.js), through the pool's own press. app.js hands this to initPlayerCard.
import { cardPoolCtx } from "./lineup.js?v=15e431597c";
import { optimizerLive, optimizerState, pressPoolControl, pressAddToRule, saveCapFromCard } from "./optimizer.js?v=15e431597c";
import { sdRulesUi } from "./rules-view.js?v=15e431597c";
import { inQuickForm } from "../lineup-if-rules.js?v=15e431597c";
import { isLocked, manLocked, excludeState } from "./optimizer-state.js?v=15e431597c";
import { parsePct } from "../lineup-optimizer.js?v=15e431597c";

/** The pool's hands and his board row, or null when the card's game is not the one the Optimizer holds. */
function find(id, sd) {
  if (!optimizerLive() || optimizerState().key !== sd) return null;
  const ctx = cardPoolCtx();
  const row = ctx?.board?.rows?.find((r) => String(r.id) === String(id) || String(r.cptId) === String(id));
  return row ? { ctx, row } : null;
}

export const showdownCardControls = {
  parse: parsePct,
  /** What the card draws for him, or null when he is not on the game's board. */
  read(id, sd) {
    const found = find(id, sd);
    if (!found) return null;
    const { ctx, row } = found;
    const ks = optimizerState().ks;
    const ms = ks[ks.mode];
    const seat = (kind, label) => {
      const ex = excludeState(ms, row, kind);
      return {
        kind,
        label,
        locked: isLocked(ms, row, kind),
        held: manLocked(ms, row), // in either seat: his limits are ignored, so the card never says they clash
        excluded: ex.on,
        lockOff: ex.whole,
        excludeOff: kind === "cpt" && ex.whole,
        showLimits: ks.mode === "gpp", // the Cash list has no Min % or Max %
        min: ms[`${kind}Min`]?.[String(row.id)] ?? "",
        max: ms[`${kind}Max`]?.[String(row.id)] ?? "",
      };
    };
    return {
      id: String(row.id),
      parse: parsePct,
      seats: [seat("flex", "FLEX"), ...(row.cptId == null ? [] : [seat("cpt", "Captain")])],
      mode: ks.mode,
      // `Add to a rule`: once per man, never per seat. `tested`: he is the rule form's "If" man.
      rule:
        ks.mode === "gpp"
          ? { on: inQuickForm(sdRulesUi, String(row.id)), tested: sdRulesUi.quick?.x === String(row.id) }
          : null,
      message: ctx.messageFor(row.id),
    };
  },
  rule(id, sd) {
    const found = find(id, sd);
    if (found) pressAddToRule(found.row.id, found.ctx);
  },
  lock(id, sd, kind) {
    const found = find(id, sd);
    if (found) pressPoolControl("lock", found.row, kind, found.ctx);
  },
  exclude(id, sd, kind) {
    const found = find(id, sd);
    if (found) pressPoolControl("exclude", found.row, kind, found.ctx);
  },
  /** `field`: "min" or "max". */
  limit(field, id, sd, kind, text) {
    const found = find(id, sd);
    if (found) saveCapFromCard(`${kind}${field === "max" ? "Max" : "Min"}`, String(found.row.id), text, found.ctx);
  },
};
