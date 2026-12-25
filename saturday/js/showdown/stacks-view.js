// The Showdown Optimizer's Stacks block (Adam 8:25 PM 12-24): three ready-made rules, each an on box beside its label and its N box, and whether his RBs count as
// pass catchers; the GPP and Cash tabs each keep their own (optimizer-state.js defaultStacks, sent by buildSettings, held by the engine: server/lineup/showdown.js).
// Markup and its wiring only; optimizer-view.js draws it in the panel and optimizer.js wires it with the mode state's getter and setter.
import { escapeHtml } from "../format.js?v=12b72cf6f7";
import { STACK_KINDS, STACK_N, parseStackN, defaultStacks, stacksSettings } from "./optimizer-state.js?v=12b72cf6f7";

const LABEL = Object.freeze({ cptQb: "Captain QB", flexQb: "FLEX QB", bringBack: "Bring-back" });
const TITLE = Object.freeze({
  cptQb: "Every lineup: a QB at Captain with at least this many of his pass catchers at FLEX",
  flexQb:
    "Every lineup: a QB at FLEX with one of his pass catchers at Captain, and at least this many of his pass catchers in all",
  bringBack:
    "Every lineup: at least this many from the team the stacked QB plays (alone: the team a QB in the lineup plays)",
});
const N_WORD = Object.freeze({ cptQb: "pass catchers", flexQb: "pass catchers", bringBack: "from the other team" });
// The server's own words for a bad box (server/lineup/showdown.js readStacks), so the page and the route say the same.
const PROBLEM_LABEL = Object.freeze({ cptQb: "Captain QB stack", flexQb: "FLEX QB stack", bringBack: "Bring-back" });
const PROBLEM_N = Object.freeze({
  cptQb: "number of pass catchers",
  flexQb: "number of pass catchers",
  bringBack: "number from the other team",
});

/** The sentence when a switched-on stack's N box is not a whole number in its range (it blocks Build, as the other boxes do); null otherwise. `st`: a mode's stacks. */
export function stacksProblem(st) {
  for (const k of STACK_KINDS) {
    if (st?.[k]?.on !== true || !Number.isNaN(parseStackN(st[k].n, k))) continue;
    const [lo, hi] = STACK_N[k];
    return `${PROBLEM_LABEL[k]}: the ${PROBLEM_N[k]} must be a whole number from ${lo} to ${hi}.`;
  }
  return null;
}

/** The stacks a Fill the rest, swaps or hint request carries for a mode's stacks `st`: the request form (optimizer-state.js stacksSettings), or null when none is on or a box is bad (a bad box is marked and blocks Build; it is never sent). */
export function requestStacks(st) {
  return stacksProblem(st) ? null : stacksSettings(st);
}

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
 * Wires the block inside `root`: `get()` the mode state, `set(next)` keeps it, `refresh(before)` redraws the summary beside Build (`before`: stacksProblem as it was
 * before the change, so a refusal it made can go once it reads). A switch or a box is kept with this mode's settings with no redraw, so Tab goes on to the next box; a
 * box is marked while it is switched on and not a number it can use.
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
      const before = stacksProblem(st);
      set({ ...get(), stacks: { ...st, [k]: { ...st[k], on: box.checked } } });
      mark(k);
      refresh(before);
    });
  });
  root.querySelectorAll("[data-sd-stack-n]").forEach((box) => {
    box.addEventListener("input", () => {
      const k = box.dataset.sdStackN;
      const st = stacksOf();
      const before = stacksProblem(st);
      set({ ...get(), stacks: { ...st, [k]: { ...st[k], n: box.value } } });
      mark(k);
      refresh(before);
    });
  });
  const rbs = root.querySelector("[data-sd-stack-rbs]");
  rbs?.addEventListener("change", () => {
    const before = stacksProblem(stacksOf());
    set({ ...get(), stacks: { ...stacksOf(), rbs: rbs.checked } });
    refresh(before);
  });
}
