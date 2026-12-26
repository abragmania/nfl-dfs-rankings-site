// The Log tab (Adam 12-14: the Log tab ported from NBA DFS): every projection-related change on the loaded main slate, newest first, with a search, team chips and a By filter. It reads
// GET /api/change-log (server/changelog/route.js) when it is shown, when the slate changes and after each pull finishes (pull-now.js sends PULL_FINISHED_EVENT); on the public site the same address is
// the baked copy (tools/publish.mjs rewrites the whole literal below to baked/change-log.json, as it does the Tracked players page's). Nothing here writes. The markup and filters are log-view.js.
import { escapeHtml } from "./format.js?v=c7495aa745";
import { barHtml, foldWords, tableHtml, footHtml, footLines, filterRows, chipTeams } from "./log-view.js?v=c7495aa745";
import { browserStorage } from "./memory.js?v=c7495aa745";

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
  const all = c.data?.rows ?? [],
    rows = filterRows(all, { q: c.q, teams: c.on, by: c.by });
  c.el.querySelector(".lg-body").innerHTML = tableHtml(rows);
  c.el.querySelector(".lg-foot").outerHTML = footHtml(footLines({ shown: rows.length, data: c.data ?? {} }));
  for (const b of c.el.querySelectorAll("[data-lgteam]"))
    b.classList.toggle("on", b.dataset.lgteam === "" ? !c.on.size : c.on.has(b.dataset.lgteam));
  for (const b of c.el.querySelectorAll("[data-lgby]")) b.classList.toggle("on", b.dataset.lgby === c.by);
  c.el.querySelector("[data-ffold] .ffold-on").textContent = foldWords(c.on, c.by);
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
  c.el.innerHTML = `<div class="lg-panel">${barHtml({ q: c.q, teams: chipTeams(c.teams(), c.data.rows), on: c.on, by: c.by, open: readOpen() })}<div class="lg-body"></div><div class="lg-foot"></div></div>`;
  drawBody(c);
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
 * el: the panel; teams(): the slate's team codes. Returns { sync(active, slateKey), refresh() }: sync is called on every page redraw with whether the Log tab is on and the slate's key (season and week),
 * and reads the log when the tab comes on and when the slate changes; refresh reads it again if the tab is on (after a pull).
 */
export function createLogTab({ el, teams = () => [] }) {
  const c = { el, teams, shown: false, slate: null, data: null, err: null, q: "", on: new Set(), by: "all" };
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
