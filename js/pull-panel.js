// The Pull status panel (NBA parity batch 9, rules repo 1:17 PM 11-29; NBA b430e7c server/board/pull-now.js statHtml and panelHtml): the freshness tag
// beside Pull now is a button, and pressing it opens this panel under the header. On screen (Adam 1:30 PM 12-31): when the last pull finished, then one row per
// thing he reads for with its time and current, behind, failed or final, a plain sentence only under a row that is behind or failed. Behind "Details": what the
// last cycle did for each source (the run's state file, or server/pullnow/steps.js rows of an older cycle's log line), the refresh's own sources, the light check,
// the save, the site and the side files, each failure with its reason (G62). Both headers (classic and Showdown) draw it. Pure.
import { escapeHtml as esc, localStamp, MONTHS } from "./format.js?v=518e74c6fd";

/** A time as "Nov 29 22:07 ET", or "unknown". Pure. */
export function whenText(ms) {
  if (!Number.isFinite(ms)) return "unknown";
  const t = localStamp(new Date(ms).toISOString());
  return t ? `${t.monthDay} ${t.clock} ET` : "unknown";
}
const isoWhen = (iso) => {
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? whenText(ms) : null;
};

const MARK = { bad: "pnbad", miss: "pnmiss", "": "" };
const kv = (k, v, mark = "") =>
  `<div class="pnrow"><span>${esc(k)}</span><b${MARK[mark] ? ` class="${MARK[mark]}"` : ""}>${esc(v)}</b></div>`;
const det = (text, mark = "") =>
  text ? `<div class="pndet${MARK[mark] ? ` ${MARK[mark]}` : ""}">${esc(text)}</div>` : "";

/** The light check's words for its row: { words, mark, why }. Pure. */
export function lightWords(light) {
  switch (light?.state) {
    case "changed":
      return { words: "TwoGun updated since your pull", mark: "miss", why: null };
    case "same":
      return { words: "no change since your pull", mark: "", why: null };
    case "unknown":
      return {
        words: "unknown",
        mark: "miss",
        why: "some of TwoGun could not be read, so a change cannot be ruled out",
      };
    case "off":
      return { words: "off", mark: "", why: light.why };
    case "idle":
      return { words: "not checked", mark: "miss", why: light.why };
    default:
      return { words: "unknown", mark: "miss", why: "the status carries no light check" };
  }
}

function lightHtml(light) {
  const w = lightWords(light),
    out = [
      "<h5>Light check</h5>",
      kv(Number.isFinite(light?.atMs) ? `Checked ${whenText(light.atMs)}` : "TwoGun", w.words, w.mark),
      det(w.why),
    ];
  for (const c of light?.changes ?? []) out.push(kv(c.source, c.text, "miss"));
  for (const u of light?.unknown ?? []) out.push(kv(u.source, "not read", "miss"), det(u.why, "miss"));
  for (const n of light?.notes ?? []) out.push(det(`${n.source}: ${n.text}`));
  return out.join("");
}

// What a run does besides reading the sources: its rows are at the panel's foot.
const AFTER_ROWS = new Set(["git", "slates", "final", "lab", "commit", "publish", "other"]);
const rowsFor = (steps, key) => (steps ?? []).filter((r) => !key || !r.key || r.key === key); // a Showdown header shows its own game's rows and the shared ones

/** Every source of the last read on a line of its own, one that was not read said so even when the rest were. Pure. */
function sourcesHtml(sources) {
  return (sources ?? [])
    .map((s) => {
      if (s.ok) return kv(s.name, s.asOf ? `read, ${s.asOf}` : "read");
      const mark = s.due ? "" : "miss"; // waiting for him to file, or final since kickoff, is no failure
      const word = s.due ? `not read (${s.due})` : "not read";
      return kv(s.name, s.asOf ? `${word}, ${s.asOf} copy shown` : word, mark) + det(s.why, mark);
    })
    .join("");
}

/** The foot: what comes after the read (the save, the site) and the side files. It never colours the button. Pure. */
function footHtml(s, key) {
  const out = [];
  if (s.saving) out.push(det(s.saving));
  for (const text of s.side ?? []) out.push(det(text, "miss"));
  if (s.block) out.push(kv("Held back since", whenText(s.block.sinceMs), "miss"), det(s.block.reason, "miss"));
  for (const r of rowsFor(s.steps, key).filter((x) => AFTER_ROWS.has(x.id))) {
    out.push(kv(r.label, r.words ?? r.result, r.mark ? "miss" : ""), det(r.text));
    for (const n of r.notes ?? []) out.push(det(n, "miss"));
  }
  return out.length ? `<h5>Saving, the site and side files</h5>${out.join("")}` : "";
}

function stepsHtml(steps, key) {
  const mine = rowsFor(steps, key).filter((r) => !AFTER_ROWS.has(r.id));
  if (!mine.length)
    return [
      "<h5>Last cycle, per source</h5>",
      kv("Sources", "unknown", "miss"),
      det("no finished cycle is recorded on this computer"),
    ].join("");
  const out = ["<h5>Last cycle, per source</h5>"];
  for (const r of mine) {
    out.push(kv(r.label, r.words ?? r.result, r.mark ?? "miss"), det(r.text));
    for (const n of r.notes ?? []) out.push(det(n, r.mark === "bad" ? "bad" : "miss"));
  }
  return out.join("");
}

function refreshHtml(refresh, why) {
  if (!refresh)
    return ["<h5>Refreshed sources</h5>", kv("Sources", "unknown", "miss"), det(why ?? "no record")].join("");
  const out = [`<h5>Refreshed sources · ${esc(whenText(refresh.atMs))}</h5>`];
  for (const r of refresh.rows ?? []) {
    out.push(kv(r.label, r.words, r.mark));
    if (r.mark)
      out.push(
        det(
          [r.note, r.fetchedAt ? `last good ${isoWhen(r.fetchedAt) ?? r.fetchedAt}` : null].filter(Boolean).join("; "),
          r.mark,
        ),
      );
  }
  if (refresh.off?.length) out.push(kv(`Off (${refresh.off.length})`, refresh.off.join(", ")));
  return out.join("");
}

/** The app's own sync with GitHub (server/sync/app-sync.js), at the foot of the classic panel: when, what it did, why it skipped, what it dropped or restarted. Empty when the app does not sync. Pure. */
function syncHtml(sync) {
  if (!sync) return "";
  const skipped = sync.state === "skipped";
  const out = [
    "<h5>Synced from GitHub</h5>",
    kv("Last sync", `${whenText(sync.atMs)} · ${sync.text ?? sync.state}`, skipped ? "miss" : ""),
  ];
  if (skipped) out.push(det(sync.reason, "miss"));
  for (const note of sync.notes ?? []) out.push(det(note));
  if (sync.cleared?.length) out.push(det(`Dropped so the new files show: ${sync.cleared.join(", ")}`));
  if (sync.restart) out.push(det(sync.restart, "miss"));
  return out.join("");
}

/** The Showdown header's own section: the game's copy and this server's last press for it. Pure. */
function gameHtml(s) {
  const out = ["<h5>This game's TwoGun copy</h5>", kv("Copy saved", whenText(s.copy?.atMs), s.copy ? "" : "miss")];
  if (!s.copy) out.push(det(s.lastWhy ?? "this game has no TwoGun copy yet"));
  if (s.press)
    out.push(
      kv("Last press here", `${whenText(s.press.atMs)} · ${resultWord(s.press)}`, resultMark(s.press)),
      det(s.press.reason, resultMark(s.press)),
    );
  return out.join("");
}
const resultWord = (r) => (r.result === "ok" ? "ok" : r.result === "partial" ? "a source was not read" : "problems");
const resultMark = (r) => (r.result === "ok" ? "" : r.result === "partial" ? "miss" : "bad");

/** The tag's clock in full: when the sources were last read. Empty for a status that does not carry it. Pure. */
function updatesHtml(s) {
  if (!("full" in s)) return "";
  const out = ["<h5>Updates</h5>"];
  out.push(kv("Last full update", s.full ? whenText(s.full.atMs) : "none on record", s.full ? "" : "miss"));
  return out.join("");
}

// ---------- the part that is always on screen: one line on the last pull, then one row per thing he cares about ----------

const RANK = { final: 0, current: 1, behind: 2, failed: 3 };
const PRESS_AGAIN = "Press Pull now to try again.";
const NOT_READ = `Could not be read, so the earlier numbers are shown. ${PRESS_AGAIN}`;
const KEPT = "The last read failed, so the earlier numbers are shown; nothing to do.";
const NEWER = "TwoGun has newer numbers. Press Pull now.";
const NOT_POSTED = "TwoGun has not posted these yet; nothing to do.";
const NO_GAME_COPY = "No TwoGun numbers for this game yet. Press Pull now to check.";
const STOPPED = new Set(["failed", "blocked", "notReached"]);
const SLATE_NAME = / slate$/;

const row = (name, state = "current", why = null, at = null) => ({ name, state, why, at });
/** The row that says the worse of two things, keeping whichever time is known. */
const worse = (a, b) => (b && RANK[b.state] > RANK[a.state] ? { ...b, at: b.at ?? a.at } : a);

/** A time as "1:27 PM" when it falls on the day of nowMs, else "Dec 27 4:08 PM"; null when it is not a time. Pure. */
function shortWhen(ms, nowMs) {
  if (!Number.isFinite(ms)) return null;
  const t = localStamp(new Date(ms).toISOString());
  if (!t) return null;
  const [h, m] = t.clock.split(":").map(Number);
  const clock = `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
  const today = Number.isFinite(nowMs) && localStamp(new Date(nowMs).toISOString())?.day === t.day;
  return today ? clock : `${t.monthDay} ${clock}`;
}
/** A source's own as-of words, its "12-27 " date read as "Dec 27 ". */
const asOfWords = (v) => (v ? v.replace(/^(\d{2})-(\d{2}) /, (_, m, d) => `${MONTHS[m - 1]} ${Number(d)} `) : null);

/** One read source of a state-file run as a row: read, waiting on him to post, final since kickoff, or failed. Pure. */
function sourceRow(name, src) {
  if (!src) return null;
  const at = asOfWords(src.asOf);
  if (src.ok) return row(name, "current", null, at);
  if (src.due === "final") return row(name, "final", null, at);
  if (src.due === "waiting") return row(name, "behind", NOT_POSTED, at);
  return row(name, "failed", NOT_READ, at);
}
/** A refreshed source of the cycle's record as a row. */
function refreshRow(name, r, nowMs) {
  if (!r) return null;
  const at = shortWhen(Date.parse(r.fetchedAt), nowMs);
  if (r.mark === "bad") return row(name, "failed", NOT_READ, at);
  return r.mark ? row(name, "behind", KEPT, at) : row(name, "current", null, at);
}
/** A step of the cycle that stopped short, as a row; null for one that did not. */
const stepRow = (name, steps, why = NOT_READ) =>
  steps.some((x) => STOPPED.has(x.result)) ? row(name, "failed", why) : null;

/**
 * One thing he reads for, from everything that speaks of it: the run's own source line first; with none, the cycle's refresh record and step. A source and a record
 * that disagree keep the worse. Nothing at all to go on is "behind", never current. Pure.
 */
function thingRow(name, { source, record, step, nowMs }) {
  const own = sourceRow(name, source);
  if (own?.state === "final") return own;
  const rec = refreshRow(name, record, nowMs);
  const found = [own, rec, step].filter(Boolean);
  if (!found.length) return row(name, "behind", `The last pull did not say it read this. ${PRESS_AGAIN}`);
  const [first, ...rest] = found;
  return rest.reduce(worse, first);
}

function saveRow(s, steps, at) {
  const name = "GitHub save";
  if (s.block)
    return row(
      name,
      "failed",
      `Saving has been held up since ${shortWhen(s.block.sinceMs, s.readAtMs) ?? "an earlier pull"}; tell Claude.`,
      at,
    );
  const mine = steps.filter((x) => x.id === "commit" || x.id === "git");
  if (mine.some((x) => STOPPED.has(x.result)))
    return row(name, "failed", "The last pull did not save; the next one tries again, nothing to do.", at);
  if (/^Saving is being tried again|did not finish$/.test(s.saving ?? ""))
    return row(name, "behind", "The save has not gone through yet; it is tried again by itself, nothing to do.", at);
  if (mine.some((x) => x.result === "skipped" || x.result === "waiting"))
    return row(name, "behind", "The last save was put off; the next pull tries again, nothing to do.", at);
  if (s.sync?.state === "skipped" && !s.running)
    return row(name, "behind", "Newer data from the other computer is not in yet; tell Claude if this stays.", at);
  return row(name, "current", null, at);
}

function siteRow(s, steps, at) {
  const name = "Public site";
  const mine = steps.filter((x) => x.id === "publish");
  const kept = "it still shows the last good data. Nothing to do: the next pull tries again.";
  if (mine.some((x) => x.result === "failed" || x.result === "blocked"))
    return row(name, "failed", `The site was not updated; ${kept}`, at);
  if (
    /^The site is being tried again/.test(s.saving ?? "") ||
    mine.some((x) => STOPPED.has(x.result) || ["skipped", "quiet", "waiting"].includes(x.result))
  )
    return row(name, "behind", `The site has not been updated yet; ${kept}`, at);
  return row(name, "current", null, at);
}

const gameName = (key) => `Showdown ${String(key).replace(/^\d{4}-w(?:\d{2}|XX)-/, "")}`;

/** The rows of the games and the other slates the classic header names: every source of the last run or the light check that is not TwoGun, Injuries or Lines. */
function otherRows(s, sources) {
  const rows = new Map();
  const add = (r) => r && rows.set(r.name, rows.has(r.name) ? worse(rows.get(r.name), r) : r);
  for (const src of sources) {
    if (["TwoGun", "Injuries", "Lines"].includes(src.name)) continue;
    if (src.due === "final" && SLATE_NAME.test(src.name)) continue; // a finished side slate is nothing he acts on
    add(sourceRow(src.name, src));
  }
  for (const x of s.steps ?? []) if (x.id === "sdBoard" && x.key) add(stepRow(gameName(x.key), [x]));
  for (const c of s.light?.changes ?? []) if (/^Showdown /.test(c.source)) add(row(c.source, "behind", NEWER));
  for (const u of s.light?.unknown ?? [])
    if (/^Showdown /.test(u.source) && /no TwoGun copy/.test(u.why ?? "")) add(row(u.source, "behind", NO_GAME_COPY));
  return [...rows.values()];
}

/** The Showdown header's own game: its saved copy, its last press and what TwoGun has up since. */
function gameRow(s, sources, key) {
  const name = key ? `TwoGun ${String(key).replace(/^\d{4}-w(?:\d{2}|XX)-/, "")}` : "TwoGun this game";
  const at = shortWhen(s.copy?.atMs, s.readAtMs);
  if (sources.some((x) => key && x.name === gameName(key) && x.due === "final")) return row(name, "final", null, at);
  if (s.press && s.press.result !== "ok" && !(s.copy?.atMs > s.press.atMs))
    return row(name, "failed", `The last pull for this game did not read everything. ${PRESS_AGAIN}`, at);
  if (!s.copy) return row(name, "behind", NO_GAME_COPY);
  return s.light?.changes?.length ? row(name, "behind", NEWER, at) : row(name, "current", null, at);
}

/** The summary's rows for an app answer: [{ name, state: "current" | "behind" | "failed" | "final", why, at }]. Pure. */
export function summaryRows(s, { kind = "classic", key = null } = {}) {
  const cycle = kind === "showdown" ? s.cycleLast : s.last;
  const sources = cycle?.sources ?? [];
  const steps = rowsFor(s.steps, kind === "showdown" ? key : null);
  const at = shortWhen(cycle?.atMs, s.readAtMs);
  const nowMs = s.readAtMs;
  const source = (name) => sources.find((x) => x.name === name);
  const records = s.refresh?.rows ?? [];
  const record = (label, k = null) => records.find((r) => r.label === label && (!k || r.kind === k));
  const step = (name, id) =>
    stepRow(
      name,
      steps.filter((x) => x.id === id),
    );
  const out = [];
  if (kind === "showdown") out.push(gameRow(s, sources, key));
  else
    for (const [name, k] of [
      ["TwoGun projections", "projection"],
      ["TwoGun ownership", "ownership"],
    ]) {
      let r = thingRow(name, {
        source: source("TwoGun"),
        record: record("TwoGun", k),
        step: step(name, "twogun"),
        nowMs,
      });
      if (r.state !== "final" && (s.light?.changes ?? []).some((c) => !/^Showdown /.test(c.source)))
        r = worse(r, row(name, "behind", NEWER));
      out.push(r);
    }
  for (const [name, label] of [
    ["Injuries", "ESPN injuries"],
    ["Lines", "ESPN scoreboard"],
  ])
    out.push(thingRow(name, { source: source(name), record: record(label), step: step(name, "refresh"), nowMs }));
  if (kind !== "showdown") {
    out.push(...otherRows(s, sources));
    for (const [name, id] of [
      ["Salary files", "slates"],
      ["Player board", "classic"],
    ]) {
      const r = step(name, id);
      if (r) out.push(r);
    }
    const covered = new Set(["TwoGun", "ESPN injuries", "ESPN scoreboard"]);
    const down = records.filter((r) => r.mark && !covered.has(r.label));
    if (down.length)
      out.push(
        row(down.map((r) => r.label).join(", "), down.some((r) => r.mark === "bad") ? "failed" : "behind", KEPT, at),
      );
  }
  out.push(saveRow(s, steps, at), siteRow(s, steps, at));
  return out;
}

const WORD = { current: "current", behind: "behind", failed: "failed", final: "final" };
// A game's saved-copy key ("BALCIN") read as its two teams ("BAL@CIN"), the way the header names the game.
const TEAM_CODES = new Set(
  "ARI ATL BAL BUF CAR CHI CIN CLE DAL DEN DET GB HOU IND JAC JAX KC LA LAC LAR LV MIA MIN NE NO NYG NYJ PHI PIT SEA SF TB TEN WAS WSH".split(
    " ",
  ),
);
function shownName(name) {
  return String(name).replace(/\b(TwoGun|Showdown) ([A-Z]{4,6})(?![A-Za-z])/g, (all, word, key) => {
    for (const n of [3, 2])
      if (TEAM_CODES.has(key.slice(0, n)) && TEAM_CODES.has(key.slice(n)))
        return `${word} ${key.slice(0, n)}@${key.slice(n)}`;
    return all;
  });
}
const lineHtml = (r, why = r.why) =>
  `<div class="pnline"><span>${esc(shownName(r.name))}</span><small>${esc(r.at ?? "")}</small><b class="pns-${r.state}">${WORD[r.state]}</b></div>${why ? `<div class="pnwhy">${esc(why)}</div>` : ""}`;
// A sentence several lines in a row share is said once, under the last of them.
const linesHtml = (rows) => rows.map((r, i) => lineHtml(r, r.why === rows[i + 1]?.why ? null : r.why)).join("");

const topHtml = (text) => `<div class="pntop">${esc(text)}</div>`;
const more = (body) => `<details class="pnmore"><summary>Details</summary>${body}</details>`;

/** The top line and the rows. Pure. */
function summaryHtml(s, o, error) {
  const rows = summaryRows(s, o);
  const count = (state) => rows.filter((r) => r.state === state).length;
  const bad = [
    count("failed") ? `${count("failed")} failed` : "",
    count("behind") ? `${count("behind")} behind` : "",
  ].filter(Boolean);
  const when = shortWhen(s.last?.atMs, s.readAtMs);
  let top = "No pull on record yet";
  if (s.running) top = `Pulling now · started ${shortWhen(s.running.startedMs, s.readAtMs) ?? "just now"}`;
  else if (when)
    top = `Pulled ${when} · ${bad.length ? bad.join(", ") : s.last.result === "problems" ? "failed" : "all current"}`;
  const note = error
    ? "The latest check did not answer, so this is the earlier one."
    : !s.running && s.last?.result === "problems" && !count("failed")
      ? `The last pull did not finish. ${PRESS_AGAIN}`
      : null;
  return `${topHtml(top)}${note ? `<div class="pnwhy">${esc(note)}</div>` : ""}${linesHtml(rows)}`;
}

/** The public site's panel: its data's read time and its publish time, the two facts it has; the cycle's own rows are the app's. Pure. */
function siteHtml(s) {
  const problem = s.last && s.last.result !== "ok" ? s.last.reason : null;
  const line = (name, ms) =>
    lineHtml(row(name, Number.isFinite(ms) ? "current" : "behind", null, shortWhen(ms) ?? "unknown"));
  return `<div class="pnin">${topHtml("This site's data")}${line("Data as of", s.data.atMs)}${line("Published", s.data.publishedMs)}${problem ? `<div class="pnwhy">${esc(problem)}</div>` : ""}${more(det("A check that finds nothing new does not publish, so the data may have been checked since."))}</div>`;
}

/**
 * The panel's markup for a status answer. o: { kind: "classic" | "showdown", key (the Showdown game), error (why the last status read failed, or null) }.
 * The summary is on screen; every per-source line, the light check and the run's own words are behind Details. The classic answer's last pull is the cycle's;
 * the Showdown answer's is the game's copy, with the cycle's in cycleLast. Pure.
 */
export function pullPanelHtml(s, { kind = "classic", key = null, error = null } = {}) {
  if (!s)
    return `<div class="pnin">${kv("Status", error ? "unknown" : "checking…", error ? "miss" : "")}${det(error, "miss")}</div>`;
  if (s.data) return siteHtml(s);
  const out = [];
  if (kind === "showdown") out.push(gameHtml(s));
  out.push(updatesHtml(s));
  const cycle = kind === "showdown" ? s.cycleLast : s.last;
  // A run told by its state file names every source; an older cycle's sources are the rows of its log line below.
  const named = Boolean(cycle?.id && cycle.sources?.length);
  out.push("<h5>Most recent pull (the update cycle)</h5>");
  if (cycle)
    out.push(
      kv("When", whenText(cycle.atMs)),
      kv("Result", resultWord(cycle), resultMark(cycle)),
      named ? sourcesHtml(cycle.sources) : det(cycle.reason, resultMark(cycle)),
    );
  else out.push(kv("When", "unknown", "miss"), det(s.lastWhy));
  const run = s.running;
  out.push(
    kv(
      "Running now",
      run ? `yes, ${run.by === "cycle" ? "the update cycle" : "this pull"} since ${whenText(run.startedMs)}` : "no",
      run ? "miss" : "",
    ),
  );
  out.push(
    named ? "" : stepsHtml(s.steps, kind === "showdown" ? key : null),
    refreshHtml(s.refresh, s.refreshWhy),
    lightHtml(s.light),
    footHtml(s, kind === "showdown" ? key : null),
    kind === "showdown" ? "" : syncHtml(s.sync),
  );
  out.push(
    `<div class="pnread">Status read ${esc(whenText(s.readAtMs))}${error ? esc(`; the latest read failed (${error}), so this is the earlier one`) : ""}</div>`,
  );
  return `<div class="pnin">${summaryHtml(s, { kind, key }, error)}${more(out.join(""))}</div>`;
}

/**
 * Wires the tag's toggle and its panel, made once right after the tag (inside the header's pull group, which places it): a press on the tag opens or closes
 * it, Escape or a press outside closes it. onToggle() redraws. Returns { isOpen(), close(), draw(html) } (draw(null) hides it). With no document (node) it is inert.
 */
export function wirePanel(infoEl, { onToggle = () => {} } = {}) {
  const doc = infoEl?.ownerDocument ?? null;
  let open = false,
    panel = null;
  const ensure = () => {
    if (!panel && doc && infoEl.insertAdjacentElement) {
      panel = doc.createElement("div");
      panel.className = "pnpanel";
      panel.setAttribute("role", "region");
      panel.setAttribute("aria-label", "Pull status");
      panel.hidden = true;
      infoEl.insertAdjacentElement("afterend", panel);
    }
    return panel;
  };
  const set = (v) => {
    if (open !== v) {
      open = v;
      onToggle();
    }
  };
  infoEl?.addEventListener?.("click", (e) => {
    if (e.target?.closest?.("[data-pn-toggle]")) {
      open = !open;
      onToggle();
    }
  });
  doc?.addEventListener?.("keydown", (e) => {
    if (e.key === "Escape") set(false);
  });
  doc?.addEventListener?.("mousedown", (e) => {
    // On an upright phone the header's buttons are part of this menu (look.css): closing on their press would hide them before the click landed.
    const inMenu =
      doc.defaultView?.matchMedia?.("(max-width: 599px)").matches && e.target?.closest?.(".header-actions");
    if (open && !inMenu && !infoEl.contains(e.target) && !panel?.contains(e.target)) set(false);
  });
  return {
    isOpen: () => open,
    close: () => set(false),
    draw(html) {
      const p = ensure();
      if (!p) return;
      if (open && html) {
        const wasOpen = p.querySelector?.("details")?.open; // a redraw at the next poll must not fold Details shut
        p.innerHTML = html;
        const d = wasOpen ? p.querySelector("details") : null;
        if (d) d.open = true;
      }
      p.hidden = !(open && html);
    },
  };
}

/** The tag's inner markup as NBA's toggle: the dot, the words and a caret, one button. tagHtml: pull-now.js pullTagHtml's. Pure. */
export function tagButtonHtml(tagHtml, { open = false, title = "" } = {}) {
  return tagHtml
    ? `<button type="button" class="pnsum" data-pn-toggle aria-expanded="${open ? "true" : "false"}"${title ? ` title="${esc(title)}"` : ""}>${tagHtml}<span class="pncaret"></span></button>`
    : "";
}
