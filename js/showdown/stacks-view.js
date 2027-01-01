// The Showdown Optimizer's Stacks block (Adam 8:25 PM 12-24): three ready-made rules, each an on box beside its label and its N box, and whether his RBs count as
// pass catchers; the GPP and Cash tabs each keep their own (optimizer-state.js defaultStacks, sent by buildSettings, held by the engine: server/lineup/showdown.js).
// Markup and its wiring only; optimizer-view.js draws it in the panel and optimizer.js wires it with the mode state's getter and setter.
import { escapeHtml } from "../format.js?v=b7cce0846d";
import { STACK_KINDS, STACK_N, parseStackN, defaultStacks, stacksSettings } from "./optimizer-state.js?v=b7cce0846d";

const LABEL = Object.freeze({ cptQb: "Captain QB", flexQb: "FLEX QB", bringBack: "Bring-back" });
const TITLE = Object.freeze({
  cptQb: "Every lineup: a QB at Captain with at least this many of his pass catchers at FLEX",
  flexQb:
    "Every lineup: a QB at FLEX with one of his pass catchers at Captain, and at least this many of his pass catchers in all",
  bringBack:
    "Every lineup: at least this many from the team the stacked QB plays (alone: the team a QB in the lineup plays)",
});
// Each row's words before and after its number box.
const SENTENCE = Object.freeze({
  cptQb: ["Captain QB with at least", "pass catchers"],
  flexQb: ["FLEX QB with at least", "pass catchers, one at Captain"],
  bringBack: ["Bring-back: at least", "from the other team"],
});

/** The words after a row's box, singular when the box reads 1 (a blank box shows its lowest number, so it counts as that). */
export function stackTail(k, text) {
  const blank = String(text ?? "").trim() === "";
  const n = blank ? STACK_N[k][0] : parseStackN(text, k);
  return n === 1 ? SENTENCE[k][1].replace("pass catchers", "pass catcher") : SENTENCE[k][1];
}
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

// ---------- the panel's folds ----------
// Team limits, Variance %, Stacks and Rules each fold to one line that says what is set, closed until he opens it (Adam 12:04 AM 12-25). Open or closed is a view choice kept
// in this browser under its own key, never with the settings (an untouched page must still send none: opt-sync-core.js isUntouched).

const FOLD_PREFIX = "nfldfs.sdFold.";
const folds = new Map(); // this page's choice, so a fold still works with storage blocked
const PAGE_ONLY = "settings"; // D70: Build settings is never stored: closed on every page load, and again after a Build or a Load

export function foldOpen(key) {
  if (folds.has(key)) return folds.get(key);
  if (key === PAGE_ONLY) return false;
  try {
    return globalThis.localStorage?.getItem(FOLD_PREFIX + key) === "1";
  } catch {
    return false; // unreadable storage: folded
  }
}

function keepFold(key, open) {
  folds.set(key, open);
  if (key === PAGE_ONLY) return;
  try {
    globalThis.localStorage?.setItem(FOLD_PREFIX + key, open ? "1" : "0");
  } catch (e) {
    console.warn("nfldfs: the fold choice could not be remembered", e);
  }
}

/** Opens a fold for him (a player's `Add to a rule` shows its form); the next draw of the panel wears it. */
export const openFold = (key) => keepFold(key, true);

/** A Build or a Load closes Build settings, so the working lineup is not pushed down the page; the next draw of the panel wears it. */
export const closeSettingsFold = () => keepFold(PAGE_ONLY, false);

/** One fold: classic's setting row (`.setop`) over `bodyHtml`, which is always drawn and only hidden, so its boxes and wiring stay in the page. */
export function foldHtml(key, label, summary, bodyHtml) {
  const open = foldOpen(key);
  return `<div class="sd-fold"><button type="button" class="setop" data-sd-fold="${key}" aria-expanded="${open}">${label}<em>${escapeHtml(summary)}</em><span>${open ? "▾" : "▸"}</span></button><div class="sd-foldb"${open ? "" : " hidden"}>${bodyHtml}</div></div>`;
}

/** The Build settings fold (Adam 12-27, the main slate's: lineup-view.js foldHtml): one row over every setting, in the main slate's look; closed, its line says what is set.
 *  `said`: settingsSummary's words. */
export function settingsFoldHtml(said, bodyHtml) {
  const open = foldOpen("settings");
  return `<button type="button" class="setop setop-fold" data-sd-fold="settings" aria-expanded="${open}">Build settings<span>${open ? "▾" : "▸"}</span><em title="${escapeHtml(said)}">${escapeHtml(said)}</em></button><div class="foldb"${open ? "" : " hidden"}>${bodyHtml}</div>`;
}

/** What is switched on inside the Build settings fold, or "nothing set". `ms`: the mode state; `lines`: the inner folds' own words {team, variance, stacks, rules}. */
export function settingsSummary(ms, mode, lines) {
  const gpp = mode !== "cash";
  const own = String(ms?.maxTotalOwn ?? "").trim();
  const line = (label, words) => (words && words !== "none" ? `${label}${words}` : "");
  return (
    [
      gpp && Number(ms?.minUnique) > 1 ? `min unique ${ms.minUnique}` : "",
      gpp && own ? `max total own ${own}%` : "",
      gpp && ms?.objective === "median" ? "by median" : "",
      line("team limits ", lines.team),
      gpp ? line("variance ", lines.variance) : "",
      gpp && ms?.gppOn === true ? "tracked players' shapes" : "",
      gpp && ms?.fast === true ? "fast build" : "",
      line("", lines.stacks),
      line("rules ", lines.rules),
    ]
      .filter(Boolean)
      .join(" · ") || "nothing set"
  );
}

/** "HOU max 4 · PHI min 1", or "none". `limits` = [{team, min, max}], each the box's text. */
export function teamLimitsSummary(limits) {
  const words = (limits ?? []).flatMap(({ team, min, max }) =>
    [
      ["min", min],
      ["max", max],
    ]
      .filter(([, v]) => String(v ?? "").trim() !== "")
      .map(([op, v]) => `${team} ${op} ${String(v).trim()}`),
  );
  return words.join(" · ") || "none";
}

/** "QB 5 · WR 15", or "none". `boxes` = [[position, the box's text]]; blank and 0 are none. */
export function varianceFoldSummary(boxes) {
  const words = (boxes ?? [])
    .map(([pos, v]) => [pos, String(v ?? "").trim()])
    .filter(([, v]) => v !== "" && Number(v) !== 0)
    .map(([pos, v]) => `${pos} ${v}`);
  return words.join(" · ") || "none";
}

/** "Captain QB +2 · Bring-back +1", or "none": the stacks switched on. */
export function stacksSummary(st) {
  const words = STACK_KINDS.filter((k) => st?.[k]?.on === true).map(
    (k) => `${LABEL[k]} +${String(st[k].n ?? "").trim() || STACK_N[k][0]}`,
  );
  return words.join(" · ") || "none";
}

/** Each fold's button opens and closes it in place, and its line follows what is typed (the boxes redraw nothing). `get`: the mode state. */
function wireFolds(root, get) {
  const buttons = [...root.querySelectorAll("[data-sd-fold]")];
  if (!buttons.length) return;
  for (const btn of buttons) {
    btn.addEventListener("click", () => {
      const open = btn.getAttribute("aria-expanded") !== "true";
      keepFold(btn.dataset.sdFold, open);
      btn.setAttribute("aria-expanded", String(open));
      btn.querySelector("span").textContent = open ? "▾" : "▸";
      btn.nextElementSibling.hidden = !open;
    });
  }
  const say = (key, text) => {
    const line = root.querySelector(`[data-sd-fold="${key}"] em`);
    if (line) line.textContent = text;
  };
  const follow = () => {
    const limits = new Map();
    for (const box of root.querySelectorAll("[data-sd-team]")) {
      const team = box.dataset.sdTeam;
      limits.set(team, { ...(limits.get(team) ?? { team }), [box.dataset.sdTeamOp]: box.value });
    }
    say("team", teamLimitsSummary([...limits.values()]));
    say(
      "variance",
      varianceFoldSummary([...root.querySelectorAll("[data-sd-var]")].map((b) => [b.dataset.sdVar, b.value])),
    );
    say("stacks", stacksSummary(get().stacks));
    const said = (key) => root.querySelector(`[data-sd-fold="${key}"] em`)?.textContent ?? "";
    const mode = root.querySelector("#sd-opt-min-unique") ? "gpp" : "cash"; // Cash draws no Min unique box
    say(
      "settings",
      settingsSummary(get(), mode, {
        team: said("team"),
        variance: said("variance"),
        stacks: said("stacks"),
        rules: said("rules"),
      }),
    );
  };
  // Bubbled from the boxes, so their own handlers have already kept the new value.
  root.addEventListener("input", follow);
  root.addEventListener("change", follow);
}

/** The block for one mode's state `ms` (its `stacks`, optimizer-state.js). A box that is not a number it can use is marked. */
export function stacksHtml(ms) {
  const st = ms?.stacks ?? defaultStacks();
  const item = (k) => {
    const [lo, hi] = STACK_N[k];
    const on = st[k]?.on === true;
    const text = st[k]?.n ?? "";
    const bad = on && Number.isNaN(parseStackN(text, k));
    // The row reads as a sentence with the number in it, so what the number counts is plain (rules repo 1:48 AM 12-25).
    return `<span class="sd-stk-item" title="${escapeHtml(TITLE[k])}"><span class="sd-stk-head"><label class="sd-stk-on"><input type="checkbox" data-sd-stack="${k}"${on ? " checked" : ""} />${SENTENCE[k][0]}</label><input class="tgl-box sd-stk-n${bad ? " invalid" : ""}" data-sd-stack-n="${k}" inputmode="numeric" maxlength="1" autocomplete="off" placeholder="${lo}" value="${escapeHtml(text)}" aria-label="${escapeHtml(`${LABEL[k]}: how many ${N_WORD[k]}, ${lo} to ${hi}`)}" /></span> <span class="sd-stk-tail" data-sd-stack-tail="${k}">${stackTail(k, text)}</span></span>`;
  };
  const rbs = `<label class="sd-stk-on sd-stk-rbs" title="His RBs count as pass catchers in both QB stacks"><input type="checkbox" data-sd-stack-rbs${st.rbs ? " checked" : ""} />His RBs count as pass catchers</label>`;
  return `<div class="sd-stk" id="sd-opt-stacks">${STACK_KINDS.map(item).join("")}${rbs}</div>`;
}

/**
 * Wires the block inside `root`: `get()` the mode state, `set(next)` keeps it, `refresh(before)` redraws the summary beside Build (`before`: stacksProblem as it was
 * before the change, so a refusal it made can go once it reads). A switch or a box is kept with this mode's settings with no redraw, so Tab goes on to the next box; a
 * box is marked while it is switched on and not a number it can use.
 */
export function wireStacks(root, { get, set, refresh = () => {} }) {
  wireFolds(root, get); // the panel's four folds: this is the one wiring call that is handed the whole panel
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
      const tail = root.querySelector(`[data-sd-stack-tail="${k}"]`);
      if (tail) tail.textContent = stackTail(k, box.value);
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
