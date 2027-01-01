// Header strip: title (static in index.html), slate line, upload flow (unchanged network shape),
// refresh, and the amber pill row: one pill per stale or failed source, plus collapsed CSV warnings. Board
// notes are never header pills; the few that exist are shown as a quiet line inside their own tab (tabs.js).
import { escapeHtml, localStamp, collapseWarnings, kickoffClockPart } from "./format.js?v=513edea64e";
import { wireSlateDrawer } from "./slate-drawer.js?v=513edea64e";
import { uploadCsv, isSampleMode } from "./api.js?v=513edea64e";
import { routeDkUpload } from "./dk-csv-kind.js?v=513edea64e";
import { noteUnreadable, clearUnreadable } from "./storage-damage.js?v=513edea64e";
import { slateTileText } from "./state.js?v=513edea64e";
import { themeOrDefault, nextTheme, themeLabel } from "./theme-choice.js?v=513edea64e";

// The top bar's live clock (upgrade E8): Eastern time and a short date, "Fri 12/25 2:48 PM ET", redrawn each minute on the app and the site alike.
const ET_CLOCK_PARTS = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  weekday: "short",
  month: "numeric",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

/** The clock's text for an instant (ms since the epoch), in Eastern time whatever the viewer's machine says. Pure. */
export function etClockText(nowMs) {
  if (!Number.isFinite(nowMs)) return "";
  const p = Object.fromEntries(ET_CLOCK_PARTS.formatToParts(new Date(nowMs)).map((x) => [x.type, x.value]));
  return `${p.weekday} ${p.month}/${p.day} ${p.hour}:${p.minute} ${String(p.dayPeriod ?? "").toUpperCase()} ET`;
}

/** Fills `el` with the clock now and again at each minute change. Returns a stop function. */
export function startEtClock(el, { now = () => Date.now(), setT = setTimeout, clearT = clearTimeout } = {}) {
  if (!el) return () => {};
  let timer = null;
  const tick = () => {
    const t = now();
    el.textContent = etClockText(t);
    timer = setT(tick, 60000 - (t % 60000) + 50);
  };
  tick();
  return () => clearT(timer);
}

// Started where the page has the clock's place (index.html's #et-clock); a test or a page without one starts nothing.
// typeof first: optional chaining on an undeclared `document` (Node importing this file in a test) still throws.
if (typeof document !== "undefined" && typeof document.getElementById === "function")
  startEtClock(document.getElementById("et-clock"));

// Builds one amber pill per stale-or-failed source id. `sources` may be null/empty (right after an
// upload, before the board has loaded) in which case the id itself is shown as the label, per the
// 🔵 review requirement that pills must appear before the board reloads.
const FAILED_STATUSES = new Set(["failed", "error"]);

const INJURY_SOURCE_ID = "espn-injuries";
function injuryPillSuffix(injuryReport) {
  if (!injuryReport?.state) return null;
  if (injuryReport.state === "missing") return "no report";
  if (injuryReport.source === "Sleeper")
    return injuryReport.state === "ok" ? "using Sleeper" : "using a saved Sleeper copy";
  return null;
}

function sourcePillHtml(id, sources, injuryReport = null) {
  const source = (sources ?? []).find((s) => s.id === id);
  const label = source?.label ?? id;
  const injurySuffix = id === INJURY_SOURCE_ID ? injuryPillSuffix(injuryReport) : null;
  if (injurySuffix) {
    return `<li class="pill pill-warning" title="${escapeHtml(label)} · ${injurySuffix}">${escapeHtml(label)} · ${injurySuffix}</li>`;
  }
  if (FAILED_STATUSES.has((source?.status ?? "").toLowerCase())) {
    return `<li class="pill pill-warning" title="${escapeHtml(label)} · failed">${escapeHtml(label)} · failed</li>`;
  }
  // A1: a source that came in for some positions and failed, with no cached copy, for others says which.
  const missing = Array.isArray(source?.missingPositions) ? source.missingPositions.filter(Boolean) : [];
  if (missing.length) {
    const text = `${label} · ${missing.join(", ")} failed`;
    return `<li class="pill pill-warning" title="${escapeHtml(`${text}; those players are blended without it`)}">${escapeHtml(text)}</li>`;
  }
  const time = localStamp(source?.fetchedAt)?.clock ?? ""; // Eastern time, not the UTC clock in the stamp
  const suffix = time ? `cached ${time} ET` : "cached";
  return `<li class="pill pill-warning" title="${escapeHtml(label)} · ${suffix}">${escapeHtml(label)} · ${suffix}</li>`;
}

function warningPillHtml(w) {
  const text = w.count > 1 ? `${w.code} ×${w.count}` : w.code;
  return `<li class="pill pill-warning" title="${escapeHtml(w.message)}">${escapeHtml(text)}</li>`;
}

// `staleIds`: array of source ids currently stale or failed. `sources`: board.sources array or null.
// `failedIds`: extra ids whose source status is "failed" but which may not be listed in staleIds. Every id
// is shown once however many lists name it. With nothing to show the row is hidden outright, so it takes no
// vertical space (its top margin included).
export function renderPills(container, { staleIds = [], sources = null, warnings = [], injuryReport = null } = {}) {
  const failedIds = (sources ?? []).filter((s) => FAILED_STATUSES.has((s.status ?? "").toLowerCase())).map((s) => s.id);
  const ids = [...new Set([...(staleIds ?? []), ...failedIds])];
  const sourcePills = ids.map((id) => sourcePillHtml(id, sources, injuryReport)).join("");
  const collapsed = collapseWarnings(warnings);
  const warningPills = collapsed.map(warningPillHtml).join("");
  const all = sourcePills + warningPills;
  // Chips fold into one summary; open state is remembered in this browser.
  const open =
    Boolean(all) && (Boolean(container.querySelector(".pills-list")?.classList.contains("open")) || storedPillsOpen());
  const summary = all
    ? `<li class="pill pill-warning pills-summary"><button type="button" class="pills-toggle" aria-expanded="${open}">${escapeHtml(pillsSummaryText(ids, sources, collapsed.length, undefined, injuryReport))}</button></li>`
    : "";
  container.innerHTML = all ? `<ul class="pills-list collapsible${open ? " open" : ""}">${summary}${all}</ul>` : "";
  container.hidden = !all;
  container.querySelector(".pills-toggle")?.addEventListener("click", (ev) => {
    const open = container.querySelector(".pills-list").classList.toggle("open");
    ev.currentTarget.setAttribute("aria-expanded", String(open));
    storePillsOpen(open);
  });
}

const PILLS_OPEN_KEY = "nfldfs.pillsOpen";
function storedPillsOpen() {
  try {
    const v = globalThis.localStorage?.getItem(PILLS_OPEN_KEY);
    if (v !== null && v !== undefined && v !== "0" && v !== "1")
      noteUnreadable("Source pills open or closed", PILLS_OPEN_KEY); // a value is there but unusable: named at the page's foot
    return v === "1";
  } catch (e) {
    return false; // storage blocked: the summary starts closed
  }
}
function storePillsOpen(open) {
  try {
    globalThis.localStorage?.setItem(PILLS_OPEN_KEY, open ? "1" : "0");
    clearUnreadable(PILLS_OPEN_KEY);
  } catch (e) {
    // storage blocked: not remembered
  }
}

/** The summary chip's text: "2 cached · 1 failed · 3 warnings" (empty states left out). */
export function pillsSummaryText(ids, sources, warningCount = 0, _now = Date.now(), injuryReport = null) {
  const list = ids ?? [];
  const of = (id) => (sources ?? []).find((s) => s.id === id);
  // A1: a source missing whole positions counts as failed here too, as its own pill says.
  const isFailed = (id) =>
    FAILED_STATUSES.has((of(id)?.status ?? "").toLowerCase()) ||
    (of(id)?.missingPositions?.length ?? 0) > 0 ||
    (id === INJURY_SOURCE_ID && injuryPillSuffix(injuryReport) !== null);
  const cachedIds = list.filter((id) => !isFailed(id));
  const failed = list.length - cachedIds.length;
  const parts = [];
  if (cachedIds.length) parts.push(`${cachedIds.length} cached`);
  if (failed) parts.push(`${failed} failed`);
  if (warningCount) parts.push(`${warningCount} warning${warningCount === 1 ? "" : "s"}`);
  return parts.join(" · ");
}

/** The salary file's name on this slate, as data/salaries names it (router Data rules); null without a season and week. */
export function salaryFileName(slate, slateKey = null) {
  if (slate?.season == null || slate?.week == null) return null;
  const nn = String(slate.week).padStart(2, "0");
  return `${slate.season}-w${nn}-${slateKey ? `${slateKey}-` : ""}DKSalaries.csv`;
}

// The stamps of the top bar: the slate's own season and week. Its salary file's name (the main slate's or the second slate on screen, D57) is the hover, never on the bar (Adam 12-29); no Cap either (12-26).
export function renderSlateLine(container, slate, { slateKey = null, file = true } = {}) {
  // `file` false: a Showdown's bar names no salary file (its game is the switch's tile)
  if (!slate) {
    container.textContent = "No slate loaded";
    return;
  }
  const part = (label, value, cls = "") =>
    `<span${cls ? ` class="${cls}"` : ""}>${label}<b>${escapeHtml(String(value))}</b></span>`;
  const line = [part("Season", slate.season ?? "?"), part("Week", slate.week ?? "?")];
  const fileName = file ? salaryFileName(slate, slateKey) : null;
  container.title = fileName ?? "";
  // A7: ?sample=1 shows the frozen dev fixture board; the page says so, and api.js refuses every write.
  container.innerHTML = `${isSampleMode() ? `<span class="sample-tag" title="Sample data from the dev fixture board. Stars, typed numbers and every other change are refused; nothing reaches the server.">SAMPLE DATA · nothing is saved</span>` : ""}${line.join("")}`;
}

// The line shown after an upload that the server saved as a second slate (D57). Players the server could not
// match to the main slate, or whose salary differs, are counted here so they are never silent.
export function secondSlateSavedText(secondSlate) {
  const n = secondSlate?.games ?? 0;
  const label = String(secondSlate?.label ?? secondSlate?.key ?? "").trim();
  const name = /game/i.test(label) ? label : `${label} · ${n} game${n === 1 ? "" : "s"}`;
  const extras = [];
  const unmatched = secondSlate?.unmatched?.length ?? 0;
  const diffs = secondSlate?.salaryDiffs?.length ?? 0;
  // G62: each one named with why (server/slate/second-slates.js matchPlayers), a shared name, team and position included.
  const who = (u) =>
    `${u?.name ?? "?"} (${[u?.team, u?.pos].filter(Boolean).join(" ")}: ${u?.reason ?? "not matched"})`;
  if (unmatched)
    extras.push(
      `${unmatched} player${unmatched === 1 ? "" : "s"} could not be matched to the main slate: ${secondSlate.unmatched.map(who).join("; ")}`,
    );
  if (diffs) extras.push(`${diffs} salar${diffs === 1 ? "y differs" : "ies differ"} from the main slate`);
  return `Saved as a second slate: ${name}. The main slate is unchanged.${extras.length ? ` ${extras.join("; ")}.` : ""}`;
}

/** What the app did with a salary file it took (the answer of POST /api/slate/upload), as one sentence. The cloud job says the same of a file sent from the public site
 *  (tools/cloud_upload.mjs). Pure. */
export function salaryUploadText(data, fileName) {
  if (data.secondSlate) return secondSlateSavedText(data.secondSlate);
  if (data.sideSlate) return `Saved as its own slate: ${sideSlateTileText(data.sideSlate)}.`;
  if (data.viaMain) return `Uploaded ${fileName} as the main slate.`;
  return data.movedSlate
    ? `Uploaded ${fileName} as the main slate, the week's biggest. ${sideSlateTileText(data.movedSlate)} keeps its own tab.`
    : `Uploaded ${fileName}.`;
}

// TwoGun mode (merge plan 2026-10-15): a two-way switch, Current or TwoGun, after the slate line, and the board-stamp
// pill in #tg-pill under the title (rules repo 2026-10-18, so the header's top line fits at 1366). `mode` is board.mode {active, appliesTo, twogun: {status, boardUpdated, ageAtLockH, stale, covered,
// fallback, note}}; a board without it (an older server) shows nothing. The switch sets the saved source choices (a preset over
// every section of the main slate's own choices), so what it covers is the board's own mode.appliesTo ("classic slates"), worded from it and never
// written here: a mode without it draws no scope and no "Applies to". Mode "custom" (the saved ticks match neither preset)
// lights neither side of the switch and gets its own pill. One pill only: the board stamp when TwoGun's board
// is fresh; one amber stale pill instead when it is stale (D30: TwoGun has a newer board up than the app holds, or an
// older file is in use), its sentence in the hover; a missing or failed board says the current numbers are showing.
const appliesText = (scope) => (scope ? ` Applies to ${scope}.` : "");

export function modePillHtml(cls, text, title) {
  // exported for the Showdown header's sources pill (showdown/figures-label.js figuresPillHtml)
  return `<span class="pill ${cls}" title="${escapeHtml(title || text)}">${escapeHtml(text)}</span>`;
}

/** Why a TwoGun board is stale, as {text, sentence}, or null when it is fresh. The server decides (D30: TwoGun has
 *  something up that the app does not hold); nothing here reads a clock or his board's age. */
export function staleTwoGun(tg) {
  if (tg?.status !== "stale" && !tg?.stale) return null;
  // The note after this sentence says when it was checked and what to press.
  if (tg.newerUp)
    return { text: "Newer projections are available: press Pull now", sentence: "TwoGun's figures here are stale." };
  return {
    text: "Older TwoGun file in use",
    sentence: "An older TwoGun file is in use: the newest one could not be read.",
  };
}

/** The mode box in two parts, { switchHtml, pillHtml }, or null for a board with no mode: the switch stays on the header's
 *  top line, the status pill goes in the row under the title beside the source pills (#tg-pill; Sources fix round 3). */
function modeParts(mode) {
  const active = mode?.active;
  if (active !== "current" && active !== "twogun" && active !== "custom") return null;
  const tg = mode.twogun ?? {};
  const scope = typeof mode.appliesTo === "string" ? mode.appliesTo.trim() : "";
  const btn = (value, label) =>
    `<button type="button" class="tg-mode-btn${active === value ? " active" : ""}" data-mode-set="${value}" aria-pressed="${active === value}">${label}</button>`;
  const applies = appliesText(scope);
  const withScope = (text) => (scope ? `${text} · ${scope}` : text);
  const switchHtml = `<span class="tg-mode-label">Projections</span><span class="tg-mode-switch" role="group" aria-label="${escapeHtml(scope ? `Numbers for ${scope}` : "Numbers shown")}" title="${escapeHtml(`Whose numbers show: the current sources or TwoGun's.${applies}`)}">${btn("current", "Current")}${btn("twogun", "TwoGun")}</span>`;
  let pill;
  const stale = active === "twogun" && (tg.status === "ok" || tg.status === "stale") ? staleTwoGun(tg) : null;
  if (active === "custom") {
    pill = modePillHtml(
      "pill-mode",
      withScope("Custom sources"),
      `Your own choice of sources: the ticks on the Sources page match neither the current sources nor TwoGun only.${applies}`,
    );
  } else if (active === "current") {
    pill = modePillHtml("pill-mode", withScope("Current sources"), `The current sources' blended numbers.${applies}`);
  } else if (stale) {
    const stamp = tg.boardUpdated ? ` Board stamped ${tg.boardUpdated}.` : "";
    pill = modePillHtml(
      "pill-warning",
      tg.newerUp ? stale.text : withScope(stale.text),
      `${stale.sentence}${stamp}${tg.note ? ` ${tg.note}` : ""}${applies}`,
    );
  } else if (tg.status === "ok") {
    const counts = coverageSentence(tg);
    pill = modePillHtml(
      "pill-mode",
      withScope(`TwoGun board ${tg.boardUpdated ?? "(time not given)"}`),
      `TwoGun's figures as he published them.${counts ? ` ${counts}` : ""}${tg.note ? ` ${tg.note}` : ""}${applies}`,
    );
  } else {
    pill = modePillHtml(
      "pill-warning",
      "No TwoGun board · current numbers shown",
      `${tg.note || "TwoGun mode is on but no TwoGun board could be read, so the current sources show."}${applies}`,
    );
  }
  return { switchHtml, pillHtml: pill };
}

const coverageSentence = (tg) =>
  Number.isFinite(tg?.covered)
    ? `TwoGun covers ${tg.covered} players${Number.isFinite(tg.fallback) ? `; the other ${tg.fallback} show our other sources' figure where there is one, marked` : ""}.`
    : "";

/** TwoGun's coverage ("TwoGun covers 180 players; 12 show the current sources' figures, marked.") as its own Data as of line (G62: the men
 *  he lacks are counted where Adam looks; G64: there, not in a hover), "" unless TwoGun mode shows a board read from his file. */
export function twoGunCoverageText(mode) {
  const tg = mode?.twogun;
  return mode?.active === "twogun" && (tg?.status === "ok" || tg?.status === "stale") ? coverageSentence(tg) : "";
}

/** The mode pill's words as one plain line for the Sources page's Data as of ("TwoGun board Sun, Nov 8, 11:35 AM ET · classic slates"), "" for a board with no mode. */
export function modeStampText(mode) {
  const html = modeParts(mode)?.pillHtml ?? "";
  const entities = { "&amp;": "&", "&middot;": "·", "&#39;": "'", "&quot;": '"', "&lt;": "<", "&gt;": ">" };
  return html
    .replace(/<[^>]*>/g, "")
    .replace(/&(amp|middot|#39|quot|lt|gt);/g, (m) => entities[m])
    .trim();
}

export function modeBoxHtml(mode) {
  const parts = modeParts(mode);
  return parts ? `${parts.switchHtml}${parts.pillHtml}` : "";
}

/** Draws the mode box into `headerEl` (the classic header), creating it after #slate-line the first time.
 *  `onSwitch(mode)` runs on a click of the mode not showing; both buttons stay off until it settles. */
export function renderModeBox(headerEl, mode, { onSwitch } = {}) {
  if (!headerEl) return;
  const parts = modeParts(mode);
  // The pill goes to #tg-pill when the header has one; a header without it keeps the pill in the box, as before.
  const pillEl = headerEl.querySelector("#tg-pill");
  const html = parts ? (pillEl ? parts.switchHtml : `${parts.switchHtml}${parts.pillHtml}`) : "";
  if (pillEl) {
    // Item 7 (G64, lead 3:10 PM 11-11): under the top bar only a warning ("TwoGun board 40 h old at lock"); the plain stamp ("TwoGun board Sun, Nov 8 …") is the Sources page's Data as of (modeStampText).
    // Newer projections waiting is said by the line beside Pull now (pull-now.js), so not here again.
    const warns = /pill-warning/.test(parts?.pillHtml ?? "") && !(mode.active === "twogun" && mode.twogun?.newerUp);
    pillEl.innerHTML = warns ? parts.pillHtml : "";
    pillEl.hidden = !pillEl.innerHTML;
  }
  let box = headerEl.querySelector("#tg-mode");
  if (!box) {
    if (!html) return;
    box = document.createElement("div");
    box.id = "tg-mode";
    box.className = "tg-mode";
    const line = headerEl.querySelector("#slate-line");
    if (line) line.after(box);
    else headerEl.append(box);
  }
  box.innerHTML = html;
  box.hidden = !html;
  box.dataset.mode = mode?.active ?? "";
  box.querySelectorAll("[data-mode-set]").forEach((b) => {
    b.addEventListener("click", async () => {
      if (b.classList.contains("active") || b.disabled) return;
      const buttons = [...box.querySelectorAll("[data-mode-set]")];
      buttons.forEach((x) => (x.disabled = true));
      try {
        await onSwitch?.(b.dataset.modeSet);
      } finally {
        buttons.forEach((x) => (x.disabled = false));
      }
    });
  });
}

/** 🔵 2026-10-18: the upload status writer: #sd-status while a showdown is on screen (the classic #status is hidden then), else #status. */
export function uploadStatusSetter({ statusEl, sdStatusEl, showdownOn }) {
  let last = null; // this writer's own previous { node, text }; only that is blanked, never another notice
  return (text, isError) => {
    const sd = showdownOn() ? sdStatusEl() : null;
    const node = sd ?? statusEl;
    if (last && last.node !== node && last.node.textContent === last.text) last.node.textContent = "";
    node.textContent = text;
    node.className = isError ? "status error" : "status";
    last = { node, text };
  };
}

/** Entries-upload glue (app.js passes the real functions): on ok from a showdown screen the hash is cleared first, then the Entries tab shows. */
export function entriesUploadedHandler({ upload, showdownOn, clearHash, showEntriesTab }) {
  return async (text) => {
    const r = await upload(text);
    if (r.ok) {
      if (showdownOn()) clearHash();
      showEntriesTab();
    }
    return r;
  };
}

/** What a Showdown entries export gets while the page passes wireUpload no Showdown entries handler (Showdown Entries plan step 3). */
export const SHOWDOWN_ENTRIES_NOT_CONNECTED =
  "This is a DraftKings Showdown entries file, and this page cannot take Showdown entries files yet, so it was not uploaded.";

// Wires the upload flow (a salary file is still raw CSV text to POST /api/slate/upload).
// `onUploaded(data)` fires with the raw response so the caller can reload the board and re-render pills
// with real source labels once it lands.
// Adam 2026-10-18: one button for every DraftKings export; routeDkUpload (dk-csv-kind.js) tells the kind from the column
// headers. `onShowdownText(text)` ({ ok, message }) and `onEntriesText(text)` ({ ok, entries, contests } or { ok: false, message })
// come from app.js, as does `setStatus(text, isError)`, the one place a status line is written (🔵 2026-10-18: #sd-status while
// a showdown is on screen, else #status; see uploadStatusSetter). Returns { handleFile }, the same routing for the Entries and
// Showdown buttons; handleFile answers { ok, kind, message }. Showdown Entries plan 2026-10-20 (step 3): `onShowdownEntriesText(text)`
// takes a Showdown game's entries export and answers as onEntriesText does; without it such a file is refused with a plain
// sentence (SHOWDOWN_ENTRIES_NOT_CONNECTED), never sent to the classic entries upload.
export function wireUpload(
  { csvInput, uploadInfo, slateLine, pillsRow },
  { onUploaded, onShowdownText, onEntriesText, onShowdownEntriesText, setStatus },
) {
  const fail = (kind, message) => {
    setStatus(`Upload failed: ${message}`, true);
    return { ok: false, kind, message };
  };
  const say = (text) => setStatus(text, false); // the public site's upload takes minutes and says each stage here; the app's own ignores it
  const classic = async (file, text) => {
    const data = await uploadCsv(text, { say });
    const message = data.ok ? (data.cloudLine ?? salaryUploadText(data, file.name)) : null;
    if (data.ok && data.cloudLine) {
      // The public site: the cloud job took the file and says what it did; the page loads the new slate by itself (site-src/site-pull.js).
      setStatus(message, false);
      return { ok: true, kind: "classic", message };
    } else if (data.ok && data.secondSlate) {
      // D57: the file was a second slate (its games are part of the loaded main slate's). The main slate, its
      // upload line and its pills are untouched; the caller reloads the board and switches to the new tile.
      setStatus(message, false);
      onUploaded?.(data);
      return { ok: true, kind: "classic", message };
    } else if (data.ok && (data.sideSlate || data.viaMain)) {
      // A slate with its own games, or a file taken from a side slate's page: this page's slate is untouched; the caller goes to the file's own tab.
      setStatus(message, false);
      onUploaded?.(data, message);
      return { ok: true, kind: "classic", message };
    } else if (data.ok) {
      setStatus(message, false);
      const uploadedClock = localStamp(data.uploadedAt)?.clock;
      // Short, so the top bar's Season, Week, Salaries and Cap never truncate after an upload (walkthrough friction): the file's name is on the bar already; its saved path is the hover.
      uploadInfo.textContent = `Uploaded ${uploadedClock ? `${uploadedClock} ET` : data.uploadedAt}`;
      uploadInfo.title = `Saved as ${data.savedAs ?? file.name}`;
      renderSlateLine(slateLine, data);
      // Show the warning chips of this response immediately, before the board reloads. The per-source chips (data.stale) are off the
      // classic header (optimizer standard C30, 2026-11-03).
      renderPills(pillsRow, { warnings: data.warnings });
      onUploaded?.(data, message);
      return { ok: true, kind: "classic", message };
    }
    return fail("classic", data.error?.message ?? "unknown error");
  };
  // `errorShownByCaller`: the Entries tab's own upload draws the refusal on its screen, so the header line does not repeat it.
  const handleFile = async (file, { errorShownByCaller = false } = {}) => {
    const r = await route(file);
    if (errorShownByCaller && r && !r.ok) setStatus("", false);
    return r;
  };
  const route = async (file) => {
    setStatus(`Uploading ${file.name}...`, false);
    try {
      return await routeDkUpload(file, {
        classic: (text) => classic(file, text),
        showdown: async (text) => {
          const r = await onShowdownText?.(text, { say });
          if (!r?.ok) {
            const message = r?.message ?? "Showdown upload failed: unknown error";
            setStatus(message, true);
            return { ok: false, kind: "showdown", message };
          }
          const message = r.message ?? `Uploaded showdown ${file.name}.`;
          setStatus(message, false);
          return { ok: true, kind: "showdown", message };
        },
        entries: async (text) => {
          const r = await onEntriesText?.(text);
          if (!r?.ok) return fail("entries", r?.message ?? "unknown error");
          const message = `Entries file loaded: ${r.entries} entr${r.entries === 1 ? "y" : "ies"} in ${r.contests} contest${r.contests === 1 ? "" : "s"}${r.notRead ? ` · ${r.notRead}` : ""} · see the Entries tab`;
          setStatus(message, false);
          return { ok: true, kind: "entries", message };
        },
        showdownEntries: async (text) => {
          if (typeof onShowdownEntriesText !== "function")
            return fail("showdownEntries", SHOWDOWN_ENTRIES_NOT_CONNECTED);
          const r = await onShowdownEntriesText(text);
          if (!r?.ok) return fail("showdownEntries", r?.message ?? "unknown error");
          const message = `Showdown entries file loaded: ${r.entries} entr${r.entries === 1 ? "y" : "ies"} in ${r.contests} contest${r.contests === 1 ? "" : "s"}${r.notRead ? ` · ${r.notRead}` : ""} · see the game's Entries tab`;
          setStatus(message, false);
          return { ok: true, kind: "showdownEntries", message };
        },
        unknown: (firstLine) =>
          fail(
            "unknown",
            `This is not a DraftKings salary, showdown or entries export (first line: ${firstLine.slice(0, 80)})`,
          ),
      });
    } catch (e) {
      return fail(null, e.message);
    } finally {
      csvInput.value = "";
    }
  };
  csvInput.addEventListener("change", () => {
    const file = csvInput.files?.[0];
    if (file) handleFile(file);
  });
  return { handleFile };
}

// Mode row (Showdown, D39/D40): sits above the classic game strip, one tile per loaded showdown plus the
// "Main slate" tile and an "Upload Showdown CSV" tile. `mainLabel` is built by the caller (app.js already
// knows the classic slate's game count); `showdowns` is GET /api/showdown's list; `activeKey` is the
// current "#sd=<key>" hash value or null while the main slate is showing. Only the date's own digits from
// kickoffEt are sliced out for the tile (never a computed weekday, D30 — no builder derives date logic
// beyond the one helper in server/lib/et.js); the clock part reuses format.js's existing kickoffClockPart.
export function kickoffDateAndClock(kickoffEt) {
  if (typeof kickoffEt !== "string") return "";
  const m = kickoffEt.match(/^\d{4}-(\d{2})-(\d{2})T/);
  const datePart = m ? `${Number(m[1])}/${Number(m[2])}` : "";
  // Printed as the game strip prints it: no " PM" (gamestrip.js).
  const clock = kickoffClockPart(kickoffEt).replace(/ PM$/, "");
  return [datePart, clock].filter(Boolean).join(" ");
}

// The side slates (Saturday's own two-game slate, say, each a separate copy of the app): where the apps are, as { main, side(slate) }. Locally each is a port of
// this machine's host; on the public site each side build sits in its own folder beside the main page (saturday/), so all are relative. `sides`: the board's list,
// which marks the one this page belongs to; `mainPort`: the main app's, which a side app's board carries.
export function sideSlateHrefs({
  sides = [],
  onSite,
  protocol = "http:",
  hostname = "localhost",
  mainPort = 8713,
} = {}) {
  if (!onSite) {
    return {
      main: `${protocol}//${hostname}:${mainPort}/`,
      side: (s) => `${protocol}//${hostname}:${s.port}/`,
    };
  }
  const up = sides.some((s) => s?.current) ? "../" : "";
  return { main: "../", side: (s) => `${up}${encodeURIComponent(s.key)}/` };
}

/** The tile text of a side slate: "Saturday · 2 games". */
export function sideSlateTileText(side) {
  const n = side?.games ?? 0;
  return `${side?.label ?? "Side slate"} · ${n} game${n === 1 ? "" : "s"}`;
}

/** A tile's few words from its full text, so the slate row fits an iPad (tester F17): "Friday · 3 games" is "Fri 3", "Main slate · 8 games" is "Main 8"; other text is kept. */
export function shortSlateText(text) {
  return String(text ?? "")
    .replace(/^(Sun|Mon|Tue|Wed|Thu|Fri|Sat)[a-z]*day\b/, "$1")
    .replace(/(?: slate)? · (\d+) games?$/, " $1");
}

/** One slate tile: its short words, with the full text as the hover. `attrs` is trusted markup. */
function tileHtml(cls, attrs, full) {
  const short = shortSlateText(full);
  return `<button type="button" class="mode-tile${cls}" ${attrs} title="${escapeHtml(full)}">${escapeHtml(short)}</button>`;
}

// Second slates (D57): `slates` is the board's list (a missing list is empty), one tile each, "Afternoon · 4 games",
// every tile in start order (`mainFirstKickoffMs`, each side's firstKickoffMs, each showdown's kickoffEt); `activeSlateKey` is the one on screen (null = the main slate) and
// `onSelectSlate(key)` is its click. They stay in the classic app; only the showdown tiles leave it.
export function renderModeRow(
  container,
  {
    mainLabel,
    showdowns = [],
    activeKey = null,
    onSelectMain,
    onSelectShowdown,
    onUploadShowdownCsv,
    slates = [],
    activeSlateKey = null,
    onSelectSlate,
    sideSlates = [],
    sideHrefs = null,
    mainFirstKickoffMs = null,
    onNavigate = (href) => window.location.assign(href),
  } = {},
) {
  const slateList = Array.isArray(slates) ? slates : [];
  const slateOnScreen = activeKey == null ? (slateList.find((s) => s && s.key === activeSlateKey) ?? null) : null;
  const mainActive = activeKey == null && !slateOnScreen;
  const slateTilesHtml = slateList.map((s) =>
    tileHtml(s === slateOnScreen ? " active" : "", `data-slate-key="${escapeHtml(s.key)}"`, slateTileText(s)),
  );
  // In a side app its own slate is the "main" tile under the side slate's name, and the Main slate and Showdown tiles lead back to the main app.
  const sides = sideHrefs && Array.isArray(sideSlates) ? sideSlates : [];
  const onSide = sides.some((s) => s.current);
  const showdownTilesHtml = showdowns.map((sd) => {
    const active = sd.key === activeKey;
    const gameLabel = sd.gameId ?? "Showdown"; // no board, so no teams are known: the plain word, never the raw key
    const when = kickoffDateAndClock(sd.kickoffEt);
    // The game is the tile's words; that it is a Showdown, and its kickoff, are the hover (tester F17).
    const full = ["Showdown", sd.gameId, when].filter(Boolean).join(" · ");
    const to = onSide
      ? `data-nav-href="${escapeHtml(`${sideHrefs.main}#sd=${encodeURIComponent(sd.key)}`)}"`
      : `data-sd-key="${escapeHtml(sd.key)}"`;
    return `<button type="button" class="mode-tile${active ? " active" : ""}" ${to} title="${escapeHtml(full)}">${escapeHtml(gameLabel)}</button>`;
  });
  const navTile = (href, text) => tileHtml("", `data-nav-href="${escapeHtml(href)}"`, text);
  const mainTileHtml = onSide
    ? navTile(sideHrefs.main, mainLabel ?? "Main slate")
    : tileHtml(mainActive ? " active" : "", `data-mode="main"`, mainLabel ?? "Main slate");
  const sideTilesHtml = sides.map((s) =>
    s.current
      ? tileHtml(mainActive ? " active" : "", `data-mode="main"`, sideSlateTileText(s))
      : navTile(sideHrefs.side(s), sideSlateTileText(s)),
  );
  // Every slate in the order it starts (Adam 12-23): a tile with no known start keeps the place of the one before it.
  const ms = (v) => (Number.isFinite(v) ? v : null);
  const items = [
    { ms: ms(mainFirstKickoffMs), html: mainTileHtml },
    ...sides.map((s, i) => ({ ms: ms(s.firstKickoffMs), html: sideTilesHtml[i] })),
    ...slateList.map((s, i) => ({ ms: ms(s.firstKickoffMs), html: slateTilesHtml[i] })),
    ...showdowns.map((sd, i) => ({ ms: ms(Date.parse(sd.kickoffEt)), html: showdownTilesHtml[i] })),
  ];
  let last = -Infinity;
  for (const it of items) last = it.ms = it.ms ?? last;
  const tilesHtml = items
    .map((it, i) => ({ ...it, i }))
    .sort((a, b) => a.ms - b.ms || a.i - b.i)
    .map((it) => it.html)
    .join("");
  container.innerHTML = `
    <div class="mode-row-inner">
      <button type="button" class="slate-now" aria-expanded="false"><span></span> ▾</button>
      <div class="slate-drawer">${tilesHtml}<button type="button" class="slate-go" disabled>Go</button></div>
      <label class="mode-tile mode-upload-tile">
        Upload Showdown
        <input type="file" id="sd-csv-input" accept=".csv,text/csv" hidden />
      </label>
    </div>`;
  container.querySelector('[data-mode="main"]')?.addEventListener("click", () => onSelectMain?.());
  container.querySelectorAll("[data-nav-href]").forEach((el) => {
    el.addEventListener("click", () => onNavigate(el.dataset.navHref));
  });
  container.querySelectorAll("[data-slate-key]").forEach((el) => {
    el.addEventListener("click", () => onSelectSlate?.(el.dataset.slateKey));
  });
  container.querySelectorAll("[data-sd-key]").forEach((el) => {
    el.addEventListener("click", () => onSelectShowdown?.(el.dataset.sdKey));
  });
  wireSlateDrawer(container);
  const fileInput = container.querySelector("#sd-csv-input");
  fileInput?.addEventListener("change", async () => {
    const file = fileInput.files?.[0];
    fileInput.value = "";
    if (file) await onUploadShowdownCsv?.(file);
  });
}

// Dark/Light toggle (header): the theme itself is a single attribute on <html data-theme="...">,
// set before first paint by index.html's inline bootstrap script so there is no light-then-dark
// flash; this just keeps the button's own glyph in sync and flips the attribute plus the saved
// choice on click. Wrapped in try/catch since localStorage can throw (private browsing, disabled
// storage) — the toggle still works for the current page load either way.
const THEME_STORAGE_KEY = "nfldfs-theme";

function currentTheme() {
  return themeOrDefault(document.documentElement.getAttribute("data-theme")); // NBA parity batch 13: Dark, Light or Navy; anything else reads as Dark
}

// NBA parity batch 13: the one-button toggle (Salary used and Tracked pages) goes round the three themes; its glyph is the theme a click goes to (sun = Light, moon = Navy, dot = Dark).
const TOGGLE_GLYPH = Object.freeze({ dark: "●", light: "☀", navy: "☽" });

function paintThemeToggle(btn) {
  const next = nextTheme(currentTheme());
  btn.textContent = TOGGLE_GLYPH[next];
  btn.title = `Switch to the ${themeLabel(next)} theme`;
}

export function wireThemeToggle(btn, { onChange = null } = {}) {
  if (!btn) return;
  paintThemeToggle(btn);
  btn.addEventListener("click", () => {
    const next = nextTheme(currentTheme());
    document.documentElement.setAttribute("data-theme", next);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch (e) {
      /* localStorage unavailable — the toggle still works for this page load */
    }
    paintThemeToggle(btn);
    // B9: the main-slate header and the Showdown header each have one; the one not on screen reads right when its header shows.
    if (typeof document.querySelectorAll === "function")
      document.querySelectorAll(".theme-toggle-btn").forEach((other) => {
        if (other !== btn) paintThemeToggle(other);
      });
    onChange?.(next); // C15 (round 3): the page draws its logos again in the new theme's variant
  });
}

/** The classic top bar's Dark | Light | Navy switch (NBA parity batch 13: the third theme): the same attribute and saved choice as wireThemeToggle, the Showdown header's button. */
export function wireThemeSwitch(root, { onChange = null } = {}) {
  const buttons = root ? [...root.querySelectorAll("[data-theme-set]")] : [];
  const paint = () => buttons.forEach((b) => b.classList.toggle("on", b.dataset.themeSet === currentTheme()));
  paint();
  for (const b of buttons) {
    b.addEventListener("click", () => {
      const next = b.dataset.themeSet;
      if (next === currentTheme()) return;
      document.documentElement.setAttribute("data-theme", next);
      try {
        window.localStorage.setItem(THEME_STORAGE_KEY, next);
      } catch (e) {
        /* localStorage unavailable — the switch still works for this page load */
      }
      paint();
      document.querySelectorAll(".theme-toggle-btn").forEach((other) => paintThemeToggle(other));
      onChange?.(next);
    });
  }
  return paint;
}

// The header's Sources link (Adam 2026-10-18): opens the Sources view (tabs.js SOURCE_TABS); `active` marks it while that view shows.
export function paintSourcesLink(btn, active) {
  if (!btn) return;
  btn.classList.toggle("active", Boolean(active));
  if (active) btn.setAttribute("aria-current", "page");
  else btn.removeAttribute("aria-current");
}

export function wireSourcesLink(btn, { onOpen }) {
  btn?.addEventListener("click", () => onOpen());
}

// The header's Tracked button (Adam 2026-10-20), on the main-slate and Showdown headers: opens the Tracked DFS players page.
// Relative, as the Salary used button's link is; `fromKey` names the Showdown on screen (?from=) so the page's back link returns to it.
export function trackedPageHref(key) {
  return key ? `tracked-players.html?from=${encodeURIComponent(key)}` : "tracked-players.html";
}
export function wireTrackedLink(btn, fromKey = () => null) {
  btn?.addEventListener("click", () => window.location.assign(trackedPageHref(fromKey())));
}

// onRefresh(say) resolves once the refresh has answered: with its own sentence (the public site's cloud job, which also says its stages through say), or nothing (the app).
export function wireRefresh({ refreshBtn, statusEl }, { onRefresh }) {
  refreshBtn.addEventListener("click", async () => {
    const say = (text) => {
      statusEl.textContent = text;
      statusEl.className = "status";
    };
    say("Refreshing sources...");
    try {
      const line = await onRefresh(say);
      statusEl.textContent = line ?? "Refreshed.";
      statusEl.className = "status";
    } catch (e) {
      statusEl.textContent = `Could not refresh: ${e.message}`;
      statusEl.className = "status error";
    }
  });
}
