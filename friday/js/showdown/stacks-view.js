// The Showdown Optimizer's Stacks block (Adam 8:25 PM 12-24): three ready-made rules, each an on box beside its label and its N box, and whether his RBs count as
// pass catchers; the GPP and Cash tabs each keep their own (optimizer-state.js defaultStacks, sent by buildSettings, held by the engine: server/lineup/showdown.js).
// Markup and its wiring only; optimizer-view.js draws it in the panel and optimizer.js wires it with the mode state's getter and setter.
import { escapeHtml } from "../format.js?v=45006fc5d3";
import { STACK_KINDS, STACK_N, parseStackN, defaultStacks } from "./optimizer-state.js?v=45006fc5d3";

const LABEL = Object.freeze({ cptQb: "Captain QB", flexQb: "FLEX QB", bringBack: "Bring-back" });
const TITLE = Object.freeze({
  cptQb: "Every lineup: a QB at Captain with at least this many of his pass catchers at FLEX",
  flexQb:
    "Every lineup: a QB at FLEX with one of his pass catchers at Captain, and at least this many of his pass catchers in all",
  bringBack:
    "Every lineup: at least this many from the team the stacked QB plays (alone: the team a QB in the lineup plays)",
});
const N_WORD = Object.freeze({ cptQb: "pass catchers", flexQb: "pass catchers", bringBack: "from the other team" });

/** The block for one mode's state `ms` (its `stacks`, optimizer-state.js). A box that is not a number it can use is marked. */
export function stacksHtml(ms) {
  const st = ms?.stacks ?? defaultStacks();
  const item = (k) => {
    const [lo, hi] = STACK_N[k];
    const on = st[k]?.on === true;
    const text = st[k]?.n ?? "";
    const bad = on && Number.isNaN(parseStackN(text, k));
    return `<span class="sd-stk-item" title="${escapeHtml(TITLE[k])}"><label class="sd-stk-on"><input type="checkbox" data-sd-stack="${k}"${on ? " checked" : ""} />${LABEL[k]}</label><input class="tgl-box sd-stk-n${bad ? " invalid" : ""}" data-sd-stack-n="${k}" inputmode="numeric" maxlength="1" autocomplete="off" placeholder="${lo}" value="${escapeHtml(text)}" aria-label="${escapeHtml(`${LABEL[k]}: how many ${N_WORD[k]}, ${lo} to ${hi}`)}" /></span>`;
  };
  const rbs = `<label class="sd-stk-on sd-stk-rbs" title="His RBs count as pass catchers in both QB stacks"><input type="checkbox" data-sd-stack-rbs${st.rbs ? " checked" : ""} />RBs count</label>`;
  return `<div class="sd-stk" id="sd-opt-stacks"><span class="sd-stk-title">Stacks</span>${STACK_KINDS.map(item).join("")}${rbs}</div>`;
}

/**
 * Wires the block inside `root`: `get()` the mode state, `set(next)` keeps it, `refresh()` redraws the summary beside Build. A switch or a box is kept with this mode's
 * settings with no redraw, so Tab goes on to the next box; a box is marked while it is switched on and not a number it can use.
 */
export function wireStacks(root, { get, set, refresh = () => {} }) {
  const stacksOf = () => get().stacks ?? defaultStacks();
  const mark = (k) => {
    const box = root.querySelector(`[data-sd-stack-n="${k}"]`);
    const st = stacksOf()[k];
    box?.classList.toggle("invalid", st.on === true && Number.isNaN(parseStackN(st.n, k)));
  };
  root.querySelectorAll("[data-sd-stack]").forEach((box) => {
    box.addEventListener("change", () => {
      const k = box.dataset.sdStack;
      const st = stacksOf();
      set({ ...get(), stacks: { ...st, [k]: { ...st[k], on: box.checked } } });
      mark(k);
      refresh();
    });
  });
  root.querySelectorAll("[data-sd-stack-n]").forEach((box) => {
    box.addEventListener("input", () => {
      const k = box.dataset.sdStackN;
      const st = stacksOf();
      set({ ...get(), stacks: { ...st, [k]: { ...st[k], n: box.value } } });
      mark(k);
      refresh();
    });
  });
  const rbs = root.querySelector("[data-sd-stack-rbs]");
  rbs?.addEventListener("change", () => {
    set({ ...get(), stacks: { ...stacksOf(), rbs: rbs.checked } });
    refresh();
  });
}
