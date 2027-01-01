// The phone view (under 600 px wide): a tab bar along the bottom (Build, Players, Lineups, ...) and a More sheet over it. At 600 px and up nothing is shown.
// Nothing here has a copy of any action: every press clicks the header's own control, and the lit button is read back from the header, however the tab changed.
// Build and Players are the one Optimizer tab split by a body class (look/phone.css).
import { PHONE_QUERY, barButtons, barTarget, litButton, moreEntries } from "./phone-bar-core.js?v=00eb19abf4";
import { escapeHtml } from "./format.js?v=00eb19abf4";

const SPLIT_KEY = "nfldfs.phScreen";
const THEMES = [
  ["dark", "Dark"],
  ["light", "Light"],
  ["navy", "Navy"],
];

function readSplit() {
  try {
    return window.sessionStorage.getItem(SPLIT_KEY) === "build" ? "build" : "players";
  } catch (e) {
    console.warn("The phone's screen choice could not be read; Players is shown:", e);
    return "players";
  }
}

function saveSplit(split) {
  try {
    window.sessionStorage.setItem(SPLIT_KEY, split);
  } catch (e) {
    console.warn("The phone's screen choice could not be remembered:", e);
  }
}

export function wirePhoneBar() {
  const mq = window.matchMedia?.(PHONE_QUERY);
  if (!mq) return;
  const body = document.body;
  const $ = (id) => document.getElementById(id);
  let bar = null,
    sheet = null,
    pick = null;
  let split = readSplit();
  let moreOpen = false;
  let last = { showdown: false, tab: null };
  let wasPicking = false;
  let pickedFromBuild = false;

  let backToRule = false; // the pick just ended: show its rule once Build is up

  let pickedInForm = false; // the pick is the short form's, not an open rule's
  let whyKey = null;

  const showdownOn = () => body.dataset.view === "showdown";

  /** The app's tab on screen, read from the header; null before the tabs are drawn. */
  function tabNow(showdown) {
    const sd = showdown ? "sd-" : "";
    if ($(`${sd}injuries-btn`)?.classList.contains("active")) return "injuries";
    if ($(`${sd}sources-btn`)?.classList.contains("active")) return "sources";
    return document.querySelector(`#${sd}tabs .tab-btn.active`)?.dataset.tab ?? null;
  }

  const rulesRoot = () => $(showdownOn() ? "sd-lineup-mount" : "lineup-mount");

  function setSplit(next) {
    split = next;
    saveSplit(next);
  }

  function probe(selector) {
    const el = document.querySelector(selector);
    if (!el) return null;
    const host = el.closest("label") ?? el;
    const disabled = el.disabled === true || el.getAttribute("aria-disabled") === "true";
    return { disabled, reason: host.title };
  }

  function drawSheet() {
    if (!sheet) return;
    sheet.hidden = !moreOpen;
    if (!moreOpen) return;
    const theme = document.documentElement.getAttribute("data-theme") ?? "dark";
    const themes = THEMES.map(
      ([key, label]) =>
        `<button type="button" data-ph-theme="${key}" class="${theme === key ? "on" : ""}" aria-pressed="${theme === key}">${label}</button>`,
    ).join("");
    const entries = moreEntries(showdownOn(), probe);
    const html = entries
      .map((e, i) => {
        const gap = i > 0 && entries[i - 1].group !== e.group ? " ph-gap" : "";
        const why = e.disabled && whyKey === e.key ? `<p class="ph-why" role="status">${escapeHtml(e.reason)}</p>` : "";
        return `<button type="button" class="ph-item${gap}" data-ph-item="${e.key}"${e.disabled ? ' aria-disabled="true"' : ""}>${escapeHtml(e.label)}</button>${why}`;
      })
      .join("");
    sheet.innerHTML = `${html}<div class="ph-themes" role="group" aria-label="Theme">${themes}</div>`;
  }

  function closeSheet() {
    if (!moreOpen) return;
    moreOpen = false;
    whyKey = null;
    drawSheet();
    sync();
  }

  function drawBar(showdown, lit) {
    const tabCount = document.querySelector(`#${showdown ? "sd-" : ""}tabs [data-tab="lineups"] b`);
    const count = tabCount?.textContent ?? "";
    const mark = tabCount?.classList.contains("new-mark") ? ' class="new-mark"' : ""; // the tab's NEW state comes with its count
    const html = barButtons(showdown)
      .map(
        (b) =>
          `<button type="button" data-ph-tab="${b.key}"${b.key === lit ? ' class="on" aria-current="page"' : ""}><i aria-hidden="true">${b.icon}</i><span>${b.label}${b.key === "lineups" && count ? ` <b${mark}>${escapeHtml(count)}</b>` : ""}</span></button>`,
      )
      .join("");
    if (bar.dataset.drawn !== html) {
      bar.dataset.drawn = html;
      bar.innerHTML = html;
    }
  }

  /** `own`: the change came from the bar itself, so it is never read as a Load sending him to the Optimizer. */
  function sync({ own = false } = {}) {
    if (!mq.matches) {
      body.classList.remove("ph-on", "ph-build", "ph-players");
      return;
    }
    const showdown = showdownOn();
    const tab = tabNow(showdown) ?? "lineup";
    // A Load (or Show Build row) on the Lineups tab brings the Optimizer up by itself: what it changed is on Build.
    if (!own && last.showdown === showdown && last.tab === "lineups" && tab === "lineup") setSplit("build");
    last = { showdown, tab };

    // "Pick from list" (a rule in Build settings) takes its clicks from the player list, and the pick ending brings the rule back.
    const picking = tab === "lineup" && Boolean(rulesRoot()?.querySelector(".lr-picking"));
    if (picking && !wasPicking && split === "build") {
      setSplit("players");
      pickedFromBuild = true;
      window.scrollTo(0, 0);
    } else if (!picking && wasPicking && pickedFromBuild) {
      setSplit("build");
      pickedFromBuild = false;
      backToRule = true;
    }
    if (picking) pickedInForm = Boolean(rulesRoot().querySelector(".lr-quick .lr-picking"));
    wasPicking = picking;

    body.classList.add("ph-on");
    body.classList.toggle("ph-build", tab === "lineup" && split === "build");
    body.classList.toggle("ph-players", tab === "lineup" && split === "players");
    // Back from the list at the rule he was filling, not at the top of Build.
    if (backToRule) {
      backToRule = false;
      rulesRoot()
        ?.querySelector(pickedInForm ? ".lr-quick" : ".lr-open")
        ?.scrollIntoView({ block: "start" });
    }
    drawBar(showdown, litButton({ showdown, tab, split, moreOpen }));

    const showPick = picking && split === "players";
    pick.hidden = !showPick;
    if (showPick) pick.querySelector("span").textContent = pickWords();

    // The list's titles pin under the seat strip, which pins at the top of the screen (phone.css).
    const strip = [...document.querySelectorAll(".nl .lus")].find((el) => el.getClientRects().length);
    const pinned = strip && getComputedStyle(strip).position === "sticky" ? strip.getBoundingClientRect().height : 0;
    body.style.setProperty("--ph-strip", `${pinned}px`);
  }

  /** What the picking strip says: a refusal's own words, else who is in the rule so far, else what to do. */
  function pickWords() {
    const root = rulesRoot();
    const refused = root.querySelector(".lr-msg")?.textContent;
    if (refused) return refused;
    const button = root.querySelector(".lr-picking");
    const men = button.closest(".lr-quick") ?? button.closest(".lr-men, .lr-line"); // the short form's names stand on lines above its button
    const names = [...(men?.querySelectorAll(".lr-chip") ?? [])].map((el) =>
      (el.querySelector(".lr-nm") ?? el).textContent.trim(),
    );
    return names.length ? `In the rule: ${names.join(", ")}` : "Tap players in the list";
  }

  function press(key) {
    if (key === "more") {
      moreOpen = !moreOpen;
      whyKey = null;
      drawSheet();
      sync();
      return;
    }
    moreOpen = false;
    whyKey = null;
    drawSheet();
    const showdown = showdownOn();
    if (key === "build" || key === "players") setSplit(key);
    document.querySelector(barTarget(key, showdown))?.click();
    window.scrollTo(0, 0);
    sync({ own: true });
  }

  function pressItem(key) {
    const entry = moreEntries(showdownOn(), probe).find((e) => e.key === key);
    if (!entry) return;
    if (entry.disabled) {
      whyKey = key;
      drawSheet();
      sheet.querySelector(".ph-why")?.scrollIntoView({ block: "nearest" });
      return;
    }
    closeSheet();
    const el = document.querySelector(entry.selector);
    el?.click();
    if (el?.type !== "file") window.scrollTo(0, 0);
    sync({ own: true });
  }

  function make() {
    if (bar) return;
    bar = document.createElement("nav");
    bar.id = "phBar";
    bar.className = "nl";
    bar.setAttribute("aria-label", "Screens");
    bar.addEventListener("click", (e) => {
      const b = e.target.closest("[data-ph-tab]");
      if (b) press(b.dataset.phTab);
    });
    sheet = document.createElement("div");
    sheet.id = "phMore";
    sheet.className = "nl";
    sheet.hidden = true;
    sheet.setAttribute("role", "menu");
    sheet.setAttribute("aria-label", "More screens");
    sheet.addEventListener("click", (e) => {
      e.stopPropagation(); // a press inside redraws the sheet, so the outside-tap check below could no longer place its target
      const theme = e.target.closest("[data-ph-theme]");
      if (theme) {
        document.querySelector(`#theme-switch [data-theme-set="${theme.dataset.phTheme}"]`)?.click();
        closeSheet();
        return;
      }
      const item = e.target.closest("[data-ph-item]");
      if (item) pressItem(item.dataset.phItem);
    });
    pick = document.createElement("div");
    pick.id = "phPick";
    pick.className = "nl";
    pick.hidden = true;
    pick.innerHTML = `<span role="status"></span><button type="button">Done picking</button>`;
    pick.querySelector("button").addEventListener("click", () => rulesRoot()?.querySelector(".lr-picking")?.click());
    body.append(pick, sheet, bar);

    // The path, not the target: a press on the bar redraws it, so the button pressed is no longer inside it by now.
    document.addEventListener("click", (e) => {
      const path = e.composedPath();
      if (moreOpen && !path.includes(bar) && !path.includes(sheet)) closeSheet();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closeSheet();
    });
    // Capture: the panel these two send him to is on screen before their own handlers scroll to it.
    document.addEventListener(
      "click",
      (e) => {
        if (!mq.matches) return;
        const jump = e.target.closest?.('[data-notice="jump"]');
        const toPanel =
          e.target.closest?.("[data-open-panel]") ||
          (jump && (showdownOn() || jump.closest(".build-notice")?.classList.contains("is-error")));
        if (!toPanel) return;
        setSplit("build");
        sync({ own: true });
      },
      true,
    );

    const watcher = new MutationObserver(() => sync());
    const watch = (id, options) => {
      const el = $(id);
      if (el) watcher.observe(el, options);
    };
    watch("classic-header", { subtree: true, childList: true, attributes: true, attributeFilter: ["class"] });
    watch("lineup-mount", { subtree: true, childList: true });
    watch("sd-lineup-mount", { subtree: true, childList: true });
    watcher.observe(body, { attributes: true, attributeFilter: ["data-view", "data-tab"] });
  }

  function apply() {
    if (mq.matches) make();
    else {
      moreOpen = false;
      drawSheet();
      if (pick) pick.hidden = true;
    }
    sync();
  }
  mq.addEventListener("change", apply);
  apply();
}
