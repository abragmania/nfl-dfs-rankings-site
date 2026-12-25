// The classic Optimizer's exposure panel controls: its column sort and Pos filter, and the pick buttons that put a man on the
// "only lineups with" or Without side (and take him off, or clear both), plus the board's rows by id they read. Moved out of
// lineup-optimizer.js unchanged when that file passed the 600-line cap (RULES.md R87, 2026-11-30); wireOptimizer there calls
// these, and lineup-optimizer.js re-exports currentRowById. `opt` is lineup.js's; this file holds no state of its own.
import { store } from "./state.js?v=2287dc62cd";
import { toggleMustHave, nextSides } from "./lineup-filter.js?v=2287dc62cd";
import { nextExpSort } from "./lineup-exposure.js?v=2287dc62cd"; // A10: the one exposure table
import { opt, commit, savePersisted, clearMustHave } from "./lineup.js?v=2287dc62cd";
import { identityOf } from "./lineup-optimizer-request.js?v=2287dc62cd";

/** A10: a header of the exposure panel sorts it (the same column flips, another starts in its own direction) and a `Pos` chip filters it. The sort and the filter are kept in the browser; the whole panel redraws (commit), so the numbers stay with the cards. */
export function wireExposureSort(container) {
  container.querySelectorAll("[data-action='opt-exp-sort']").forEach((th) => {
    th.addEventListener("click", () => {
      opt.exp = nextExpSort(opt.exp, th.dataset.col, "classic");
      savePersisted();
      commit();
    });
  });
  container.querySelectorAll("[data-action='opt-exp-filter']").forEach((btn) => {
    btn.addEventListener("click", () => {
      opt.exp = { ...opt.exp, filter: btn.dataset.filter };
      savePersisted();
      commit();
    });
  });
}

export function currentRowById() {
  return new Map((store.get().board?.rows ?? []).map((r) => [String(r.id), r]));
}

/** Adam 2026-10-11: a player's name in the exposure tables adds him to the "only lineups with" list or takes him out
 *  (everywhere else the name opens his card, 2026-10-18); a chip's × takes him out; Clear empties it. Page-only. */
export function wirePickButtons(container) {
  container.querySelectorAll("[data-action='opt-pick']").forEach((btn) => {
    btn.addEventListener("click", () => {
      const key = identityOf(btn.dataset.pickId, currentRowById());
      if (!opt.mustHave.includes(key)) opt.mustHaveNames[key] = btn.dataset.pickName ?? key;
      Object.assign(opt, sidesToOpt(nextSides({ ids: opt.mustHave, without: opt.without }, "held", key))); // a man is never on both sides
      commit();
    });
  });
  // NBA parity batch 1 (rules repo 1:17 PM 11-29): `w/o` puts a man on the Without side (off Filter), or takes him off it.
  container.querySelectorAll("[data-action='opt-without']").forEach((btn) => {
    btn.addEventListener("click", () => {
      const key = identityOf(btn.dataset.pickId, currentRowById());
      if (!opt.without.includes(key)) opt.mustHaveNames[key] = btn.dataset.pickName ?? key;
      Object.assign(opt, sidesToOpt(nextSides({ ids: opt.mustHave, without: opt.without }, "without", key)));
      commit();
    });
  });
  container.querySelectorAll("[data-action='opt-pick-remove']").forEach((btn) => {
    btn.addEventListener("click", () => {
      opt.mustHave = toggleMustHave(opt.mustHave, btn.dataset.pickKey);
      commit();
    });
  });
  container.querySelectorAll("[data-action='opt-without-remove']").forEach((btn) => {
    btn.addEventListener("click", () => {
      opt.without = toggleMustHave(opt.without, btn.dataset.pickKey);
      commit();
    });
  });
  container.querySelectorAll("[data-action='opt-pick-clear']").forEach((btn) =>
    btn.addEventListener("click", () => {
      // the bar's Clear all and the empty line's: both sides
      clearMustHave();
      commit();
    }),
  );
}

const sidesToOpt = (s) => ({ mustHave: s.ids, without: s.without });
