// The Log tab (Adam 12-14: the Log tab ported from NBA DFS): every projection-related change on the loaded main slate, newest first, with a search, team chips and a By filter. It reads
// GET /api/change-log (server/changelog/route.js) when it is shown, when the slate changes and after each pull finishes (pull-now.js sends PULL_FINISHED_EVENT); on the public site the same address is
// the baked copy (tools/publish.mjs rewrites the whole literal below to baked/change-log.json, as it does the Tracked players page's). Nothing here writes. The markup and filters are log-view.js.
import { escapeHtml } from "./format.js?v=d26e1d470e";
import {
  barHtml,
  foldWords,
  linesHtml,
  subRowsHtml,
  logView,
  readsSame,
  footHtml,
  footLines,
  headTips,
  chipTeams,
} from "./log-view.js?v=d26e1d470e";
import { browserStorage } from "./memory.js?v=d26e1d470e";

export const PULL_FINISHED_EVENT = "nfl-pull-finished";
const CHANGE_LOG_URL = "baked/change-log.json";
/** Whether the phone's Filters row was left open, "1" or "0". */
const OPEN_KEY = "nfldfs.log.filtersOpen";

/** The remembered Filters row: closed when nothing is kept or storage is blocked. */
function readOpen() {
  try {
    return browserStorage()?.getItem(OPEN_KEY) === "1";
  } catch (e) {
    console.warn("the Log's Filters row could not be read back:", e.message);
    return false;
  }
}

function keepOpen(open) {
  try {
    browserStorage()?.setItem(OPEN_KEY, open ? "1" : "0");
  } catch (e) {
    console.warn("the Log's Filters row could not be kept:", e.message);
  }
}

/** The answer of the route, or throws with its sentence. Each read carries a unique address and revalidates (the site's baked copy is cached ten minutes). */
async function fetchLog() {
  const res = await fetch(CHANGE_LOG_URL + "?t=" + Date.now(), { cache: "no-cache" });
  let data;
  try {
    data = await res.json();
  } catch {
    throw new Error(`the change log did not come back as JSON (status ${res.status})`);
  }
  if (!data || data.ok === false) throw new Error(data?.error?.message ?? "the change log could not be read");
  return data;
}

/** Draws the table and foot for the filters on show; the bar is drawn once per load, so the search box keeps its focus. */
function drawBody(c) {
  const { lines, shown, hidden } = logView(c.data?.rows ?? [], { q: c.q, teams: c.on, by: c.by }, c.minimum());
  c.lines = new Map(lines.map((l) => [l.key, l]));
  const said = { shown, lines: lines.length, hidden, data: c.data ?? {} };
  c.el.querySelector(".lg-body").innerHTML = linesHtml(lines, { open: c.open, q: c.q, by: c.by, tips: headTips(said) });
  c.el.querySelector(".lg-foot").outerHTML = footHtml(footLines(said));
  for (const b of c.el.querySelectorAll("[data-lgteam]"))
    b.classList.toggle("on", b.dataset.lgteam === "" ? !c.on.size : c.on.has(b.dataset.lgteam));
  for (const b of c.el.querySelectorAll("[data-lgby]")) b.classList.toggle("on", b.dataset.lgby === c.by);
  c.el.querySelector("[data-ffold] .ffold-on").textContent = foldWords(c.on, c.by);
}

/** Opens or closes one player's changes under his line; they are drawn only now, so a full day's log stays quick. */
function toggleLine(c, tr) {
  const key = tr.dataset.lgline;
  const line = c.lines.get(key);
  if (!line) return;
  const open = !c.open.has(key);
  if (open) {
    c.open.add(key);
    tr.insertAdjacentHTML("afterend", subRowsHtml(line, undefined, c.by));
  } else {
    c.open.delete(key);
    while (tr.nextElementSibling?.classList.contains("lg-sub")) tr.nextElementSibling.remove();
  }
  const arrow = tr.querySelector(".lg-open");
  arrow.setAttribute("aria-expanded", String(open));
  arrow.textContent = open ? "▾" : "▸";
}

/** The column heads stick under the bar, so the panel carries the bar's measured height (log.css), again when its chips wrap. */
function watchBar(c) {
  if (typeof ResizeObserver === "undefined") return;
  c.barWatch?.disconnect();
  const bar = c.el.querySelector(".lg-bar");
  c.barWatch = new ResizeObserver(() => c.el.style.setProperty("--lg-bar-h", `${bar.offsetHeight}px`));
  c.barWatch.observe(bar);
}

function render(c) {
  if (!c.shown) return;
  if (c.err) {
    c.el.innerHTML = `<div class="lg-panel"><div class="lg-empty">The Log could not load: ${escapeHtml(c.err)}</div></div>`;
    return;
  }
  if (!c.data) {
    c.el.innerHTML = `<div class="lg-panel"><div class="lg-empty">Loading the log...</div></div>`;
    return;
  }
  const hadFocus = document.activeElement?.id === "lgSearch";
  const drawn = c.data.rows?.filter((r) => !readsSame(r)); // a chip for a team with nothing to draw would show nothing
  c.el.innerHTML = `<div class="lg-panel">${barHtml({ q: c.q, teams: chipTeams(c.teams(), drawn), on: c.on, by: c.by, open: readOpen() })}<div class="lg-body"></div><div class="lg-foot"></div></div>`;
  drawBody(c);
  watchBar(c);
  if (hadFocus) {
    const s = c.el.querySelector("#lgSearch");
    s.focus();
    s.setSelectionRange(s.value.length, s.value.length);
  }
}

async function load(c) {
  const slate = c.slate;
  try {
    const data = await fetchLog();
    if (slate !== c.slate) return;
    Object.assign(c, { data, err: null });
  } catch (e) {
    if (slate === c.slate) Object.assign(c, { err: e.message });
  }
  render(c);
}

/**
 * el: the panel; teams(): the slate's team codes; minimum(): the ids of its lowest-priced men (log-view.js minimumPriced). Returns { sync(active, slateKey), refresh() }: sync is called on every page redraw with whether the Log tab is on and the slate's key (season and week),
 * and reads the log when the tab comes on and when the slate changes; refresh reads it again if the tab is on (after a pull).
 */
export function createLogTab({ el, teams = () => [], minimum = () => new Set() }) {
  const c = { el, teams, minimum, shown: false, slate: null, data: null, err: null, q: "", on: new Set(), by: "all" };
  Object.assign(c, { open: new Set(), lines: new Map() });
  el.addEventListener("input", (e) => {
    if (e.target.id === "lgSearch") {
      c.q = e.target.value;
      drawBody(c);
    }
  });
  el.addEventListener("click", (e) => {
    const fold = e.target.closest("[data-ffold]");
    if (fold) {
      const open = fold.closest(".lg-bar").classList.toggle("ffopen");
      fold.setAttribute("aria-expanded", String(open));
      keepOpen(open);
      return;
    }
    const t = e.target.closest("[data-lgteam],[data-lgby]");
    // A click on a line opens it (Enter on its arrow button is a click too); a click on the name stays the player card's.
    const line = e.target.closest("tr[data-lgline]");
    if (line && !e.target.closest(".player-name")) return toggleLine(c, line);
    if (!t) return;
    if (t.dataset.lgby) c.by = t.dataset.lgby;
    else if (t.dataset.lgteam === "") c.on.clear();
    else if (c.on.has(t.dataset.lgteam)) c.on.delete(t.dataset.lgteam);
    else c.on.add(t.dataset.lgteam);
    drawBody(c);
  });
  return {
    sync(active, slateKey) {
      const slateChanged = slateKey !== c.slate;
      if (slateChanged) {
        Object.assign(c, { slate: slateKey, data: null, err: null });
        c.on.clear();
        c.open.clear();
      }
      const comes = active && !c.shown;
      c.shown = active;
      if (comes || (active && slateChanged)) {
        render(c);
        load(c);
      }
    },
    refresh: () => (c.shown ? load(c) : Promise.resolve()),
  };
}
