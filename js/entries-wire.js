// The Entries tab's state and wiring (🔵 2026-10-18: split from entries.js, which keeps the pure helpers and the HTML builders and never
// imports this file). lineup.js and app.js import from here; the endpoints are listed at the top of entries.js.
// Showdown Entries plan 2026-10-20 (step 3): one module-level state could host only one tab (a second would wipe classic's state,
// and its pruning would delete the other tab's stored picks), so the state and wiring are made per tab by createEntriesWire(config);
// the classic instance below exports today's four names. The storage helpers moved, namespaced, into entries-storage.js.
import { getEntries, postEntriesUpload, postEntriesExport } from "./api.js?v=8df0382a64";
import {
  rangeTick,
  clearContest,
  buildExportPayload,
  exportResultOf,
  contestCount,
  refusalLines,
  entriesInnerHtml,
  entriesSectionHtml,
  ENTRIES_TAB_DEFAULTS,
} from "./entries.js?v=8df0382a64";
import { effectiveAssignments, groupByContest, classifyContest, plural, rowHolds } from "./entries-plan.js?v=8df0382a64";
import { screenOrder } from "./entries-bulk.js?v=8df0382a64";
import {
  FILL_DEFAULT,
  handPick,
  reproposeFill,
  clearContestFill,
  fillModelOf,
  assignedInContest,
  classProposals,
  tickClassContests,
  fillClassPreset,
  confirmClassFill,
  leftOutNote,
} from "./entries-fill.js?v=8df0382a64";
import { createEntriesStorage } from "./entries-storage.js?v=8df0382a64";
import { createScreenBindings } from "./entries-wire-screen.js?v=8df0382a64";
import { CLASSIC_ROSTER_COLUMNS } from "./entries-screen.js?v=8df0382a64";
import { store } from "./state.js?v=8df0382a64";

// ---- State and wiring ----------------------------------------------------------------------------------------------

/** One Entries tab. `config` (each absent value is the classic tab's, ENTRIES_TAB_DEFAULTS): { sectionId, fileInputId, emptyText, noLineupsText, numberOverFor,
 *  ns (the storage namespace), lineupsFor(saved, f), api: { list(), upload(csv), exportFile(payload) } }. Returns the tab's
 *  { renderEntriesSection, wireEntries, uploadEntriesText, setUploadRouter }. */
export function createEntriesWire(config = {}) {
  const cfg = Object.fromEntries(Object.entries(ENTRIES_TAB_DEFAULTS).map(([k, v]) => [k, config[k] ?? v]));
  const api = { list: getEntries, upload: postEntriesUpload, exportFile: postEntriesExport, ...(config.api ?? {}) };
  // What the HTML builders read from the model besides the state (entries.js entriesInnerHtml, entriesSectionHtml).
  const shape = {
    sectionId: cfg.sectionId,
    fileInputId: cfg.fileInputId,
    emptyText: cfg.emptyText,
    noLineupsText: cfg.noLineupsText,
    lineupsFor: cfg.lineupsFor,
    numberOverFor: cfg.numberOverFor,
    summaryOf: cfg.summaryOf,
    lineupLabelOf: cfg.lineupLabelOf,
    lockedTextFor: cfg.lockedTextFor,
    rosterColumns: cfg.rosterColumns,
  };

  const ent = {
    weekKey: null,
    loaded: false,
    loadError: null,
    uploading: false,
    uploadError: null,
    files: [],
    assign: {}, // file name -> { entryId: lineupId }
    results: {}, // file name -> { errors, done, warnings, stale }
    fill: {}, // file name -> { lineupIds, contestIds, overwrite, dismissed, lastLineup, keep, prior } (null ids = all ticked; not stored)
    classes: {}, // file name -> { contestId: "cash"|"gpp" } Adam's overrides of the automatic call (stored per file)
    fold: {}, // file name -> Set of contest ids folded (rows hidden); memory only (Adam 2026-10-17)
    tab: {}, // file name -> "gpp" | "cash", the sub-tab shown (default GPP); memory only (Adam 2026-10-18)
    adjust: {}, // file name -> true while its Adjust fold is open; memory only (Adam 2026-10-18)
    sortBy: "number", // the lineup lists' Sort toggle, "number"|"letter" (stored)
    sortRead: false,
    busyFile: null,
    storageWarning: null, // set once when localStorage throws; kept across weeks (it is the browser, not the file)
    // NBA's screen (ARCHIVE.md "Monday 11-23 complaints" item 7); all memory only.
    screen: "entries", // "upload" | "entries" | "export"; with no file the Upload screen shows whatever this says
    active: null, // the file on show when the week has two slates' files; null = the first
    sel: {}, // file name -> Set of selected entry ids (step 2's boxes)
    lastSel: {}, // file name -> the last row clicked, for Shift-click
    undo: {}, // file name -> { assign, keep, text }: the one-step undo of a bulk Fill or Number in order
    bulkLineup: {}, // file name -> the lineup id in the selection bar's picker
    msg: null, // { kind: "ok" | "warn", text }: what the last bulk action did
  };
  let ctx = { getSaved: () => [], getFileContext: () => [], container: null };
  let loadSeq = 0; // only the newest file-list request may change the screen

  /** Storage threw (private browsing, quota, disabled): the section says so once (🔵 2026-10-17). */
  function storageBlocked() {
    ent.storageWarning =
      "Picks and settings cannot be saved in this browser (storage is blocked), so they last for this page load only.";
  }
  const store = createEntriesStorage({
    ns: cfg.ns,
    getSaved: () => ctx.getSaved(),
    lineupsFor: cfg.lineupsFor,
    onBlocked: storageBlocked,
  });

  /** The file's saved lineups (classic: its slate's), through the tab's lineups-for-file function. */
  const lineupsOf = (f) => cfg.lineupsFor(ctx.getSaved(), f);

  function model() {
    return { ...ent, saved: ctx.getSaved(), fileContext: ctx.getFileContext(), noWeek: ent.weekKey === null, ...shape };
  }

  /** The section's HTML for the current state; lineup.js drops it under the saved lineups. */
  function renderEntriesSection(saved, fileContext, weekKey) {
    return entriesSectionHtml({ ...ent, saved, fileContext, noWeek: !weekKey, ...shape });
  }

  function refresh() {
    const el = ctx.container?.querySelector(`#${cfg.sectionId}`);
    if (!el) return;
    // The lineup list scrolls on its own; a tick must not jump it back to the top.
    const scrolls = [...el.querySelectorAll(".entries-fill-scroll[data-file]")].map((d) => [
      d.dataset.file,
      d.dataset.list,
      d.scrollTop,
    ]);
    // Nor may it drop keyboard focus: the same lineup box (file + value) gets it back, so Space keeps working.
    const act = document.activeElement;
    const focused =
      act && el.contains(act) && act.matches("input[data-fill='lineup']")
        ? { file: act.dataset.file, value: act.value }
        : null;
    // 🔵 2026-10-17 (F5): the same goes for a fold button (file + contest), so Enter or Space can fold or unfold again.
    // Adam 2026-10-18: the tab and Adjust buttons keep focus the same way.
    const foldFocus =
      act &&
      el.contains(act) &&
      act.matches(
        "button[data-action='entries-fold'], button[data-action='entries-tab'], button[data-action='entries-adjust']",
      )
        ? { action: act.dataset.action, file: act.dataset.file, contest: act.dataset.contest, tab: act.dataset.tab }
        : null;
    el.innerHTML = entriesInnerHtml(model());
    for (const [file, list, top] of scrolls) {
      const d = [...el.querySelectorAll(".entries-fill-scroll[data-file]")].find(
        (x) => x.dataset.file === file && x.dataset.list === list,
      );
      if (d) d.scrollTop = top;
    }
    if (focused) {
      const box = [...el.querySelectorAll("input[data-fill='lineup']")].find(
        (x) => x.dataset.file === focused.file && x.value === focused.value,
      );
      box?.focus({ preventScroll: true });
    }
    if (foldFocus) {
      const btn = [...el.querySelectorAll(`button[data-action='${foldFocus.action}']`)].find(
        (x) =>
          x.dataset.file === foldFocus.file &&
          x.dataset.contest === foldFocus.contest &&
          x.dataset.tab === foldFocus.tab,
      );
      btn?.focus({ preventScroll: true });
    }
    bind(el);
    rememberProposals();
  }

  /** Each file's proposal as just drawn becomes the next plan's `prior`, so a hand pick or "(leave as is)" leaves the
   *  untouched rows' proposals where they were (👁 2026-10-17). Discard's empty proposal is not remembered. */
  function rememberProposals() {
    for (const f of ent.files) {
      const now = fillNow(f.file);
      if (!now || now.model.fill.dismissed) continue;
      const s = (ent.fill[f.file] ??= { ...FILL_DEFAULT });
      s.prior = now.model.proposals;
    }
  }

  const fileOf = (fileName) => ent.files.find((x) => x.file === fileName);

  function applyFiles(data) {
    ent.files = Array.isArray(data?.files) ? data.files : [];
    // Picks belong to a file by name; a newer upload of the slate starts blank.
    const names = new Set(ent.files.map((f) => f.file));
    for (const k of Object.keys(ent.assign)) if (!names.has(k)) delete ent.assign[k];
    for (const k of Object.keys(ent.results)) if (!names.has(k)) delete ent.results[k];
    for (const k of Object.keys(ent.fill)) if (!names.has(k)) delete ent.fill[k];
    for (const k of Object.keys(ent.classes)) if (!names.has(k)) delete ent.classes[k];
    for (const k of Object.keys(ent.fold)) if (!names.has(k)) delete ent.fold[k];
    for (const k of Object.keys(ent.tab)) if (!names.has(k)) delete ent.tab[k];
    for (const k of Object.keys(ent.adjust)) if (!names.has(k)) delete ent.adjust[k];
    for (const map of [ent.sel, ent.lastSel, ent.undo, ent.bulkLineup])
      for (const k of Object.keys(map)) if (!names.has(k)) delete map[k];
    if (ent.active && !names.has(ent.active)) ent.active = null;
    for (const f of ent.files) if (!ent.assign[f.file]) ent.assign[f.file] = store.readStoredPicks(f);
    for (const f of ent.files) if (!ent.classes[f.file]) ent.classes[f.file] = store.readStoredClasses(f);
    // 🔵 2026-10-17 (F1): the file's fill may already exist (ticks), so only its `keep` is filled, and only when it has none.
    for (const f of ent.files) {
      if (ent.fill[f.file]?.keep) continue;
      const kept = store.readStoredKeep(f);
      if (kept?.size) (ent.fill[f.file] ??= { ...FILL_DEFAULT }).keep = kept;
    }
    if (ent.files.length) store.pruneStoredPicks(names);
  }

  /** The picks of one file changed (a picker, a confirmed fill or Clear): store them and drop the old export answer. */
  function picksChanged(fileName) {
    store.storePicks(fileOf(fileName), ent.assign[fileName]);
    store.storeKeep(fileName, ent.fill[fileName]?.keep); // 🔵 2026-10-17 (F1): a hand pick, Clear or Confirm may have changed the kept rows too
    delete ent.results[fileName]; // the old answer was about different picks
    ent.msg = null; // and the message was about the action before this one
    delete ent.undo[fileName]; // review finding 3 of 11-23: a bulk fill's Undo is gone once anything else changes the picks or kept rows
    refresh();
  }

  /** The file's entries, this slate's saved lineups and the fill model as it would render now (null with no lineups). */
  function fillNow(fileName) {
    const f = fileOf(fileName);
    if (!f?.slate) return null;
    const lineups = lineupsOf(f);
    if (!lineups.length) return null;
    const eff = effectiveAssignments(f.entries, lineups, ent.assign[fileName]);
    return {
      f,
      lineups,
      model: fillModelOf(f.entries, f.slate.key, lineups, eff, ctx.getFileContext(), {
        fill: ent.fill[fileName],
        classes: ent.classes[fileName],
        sortBy: ent.sortBy,
        numberOver: cfg.numberOverFor?.(ctx.getSaved(), f),
      }),
    };
  }

  /** Any change to the ticks, a class or Replace clears "Discard" so the proposal comes back (spec C),
   *  and drops `prior` so the plan starts afresh (👁 2026-10-17; Discard and Confirm come through here too). */
  function fillOf(fileName) {
    const s = (ent.fill[fileName] ??= { ...FILL_DEFAULT });
    s.dismissed = false;
    s.prior = null;
    ent.msg = null; // the rows are about to change
    return s;
  }

  /** Right after a suggest: the rows of the tab on show that it left without a lineup, said once on the result line. */
  function sayLeftOut(fileName) {
    const now = fillNow(fileName);
    if (!now) return;
    const { f, lineups, model: m } = now;
    const tab = ent.tab[fileName] === "cash" ? "cash" : "gpp";
    const eff = effectiveAssignments(f.entries, lineups, ent.assign[fileName]);
    const unset = screenOrder(f.entries, m.classes, tab).filter(
      (id) => rowHolds({ pick: eff[id], kept: m.kept.has(id), proposedId: m.proposals[id] }).state === "none",
    ).length;
    const note = leftOutNote(m, tab, unset);
    ent.msg = note ? { kind: "warn", ...note } : null;
  }

  /** Confirm N (D75, plan item 6): write the proposals into the picks. Replace is one-shot, so it goes off again, and the
   *  rows Adam kept stay kept (Adam 2026-10-17: "(leave as is)" is left alone until he reopens it). `cls` (Adam 2026-10-18):
   *  a GPP or Cash tab's Confirm writes only that class's proposals; the other tab's stay proposed, and Replace stays on for
   *  it until that tab has no proposals left (🔵 round 2: the Confirm that clears the last ones turns Replace off). */
  function doConfirmFill(fileName, cls = null) {
    const now = fillNow(fileName);
    const mine = now && classProposals(now.model, cls);
    if (!mine || !Object.keys(mine).length) return;
    // 🔵 2026-10-17 (F2): the state change is the pure confirmClassFill (confirmClassFill: Replace and prior kept while the other tab has proposals, else off and afresh; `keep` as it is).
    const undo = undoOf(fileName);
    const next = confirmClassFill(ent.assign[fileName], ent.fill[fileName], now.model, cls);
    ent.assign[fileName] = next.assign;
    ent.fill[fileName] = next.fill;
    picksChanged(fileName);
    const n = Object.keys(mine).length;
    ent.undo[fileName] = {
      ...undo,
      text: `Confirmed ${plural(n, "suggestion", "suggestions")}.`,
      undone: "Undone: the suggestions are waiting to be confirmed again.",
    };
    refresh();
  }

  /** What Confirm and a contest's Clear change, as it was before them: the picks, the kept rows and the two fill settings Confirm resets. */
  function undoOf(fileName) {
    const s = { ...FILL_DEFAULT, ...(ent.fill[fileName] ?? {}) };
    return {
      assign: { ...(ent.assign[fileName] ?? {}) },
      keep: s.keep ? new Set(s.keep) : null,
      fill: { overwrite: s.overwrite, prior: s.prior },
    };
  }

  /** A contest's Clear: its rows lose their lineups and are open to suggestions again; the result line says so. */
  function doClear(fileName, contestId) {
    const f = fileOf(fileName);
    const g = f && groupByContest(f.entries).find((x) => x.contestId === contestId);
    if (!g) return;
    const undo = undoOf(fileName);
    const had = effectiveAssignments(f.entries, lineupsOf(f), ent.assign[fileName]);
    const n = assignedInContest(g, had);
    ent.assign[fileName] = clearContest(f.entries, ent.assign[fileName], contestId);
    if (ent.fill[fileName]) ent.fill[fileName] = clearContestFill(ent.fill[fileName], f.entries, contestId); // its kept rows reopen
    picksChanged(fileName);
    const proposals = fillNow(fileName)?.model.proposals ?? {};
    const refilled = g.entries.some((e) => proposals[e.entryId] != null);
    ent.undo[fileName] = {
      ...undo,
      text: `Cleared ${g.displayName}: ${plural(n, "entry", "entries")}${refilled ? "; its entries are open to suggestions again" : ""}.`,
      undone: `Undone: ${g.displayName} has its lineups back.`,
    };
    refresh();
  }

  async function loadFiles(key) {
    const mine = ++loadSeq;
    try {
      const data = await api.list();
      if (ent.weekKey !== key || mine !== loadSeq) return;
      if (!data || data.ok === false) {
        ent.loadError = data?.error?.message ?? "Could not load the entries files.";
      } else {
        ent.loadError = null;
        applyFiles(data);
      }
    } catch (e) {
      if (ent.weekKey !== key || mine !== loadSeq) return;
      ent.loadError = `Could not reach the server: ${e.message}`;
    }
    ent.loaded = true;
    refresh();
  }

  /** The entries file's text to the server (Adam 2026-10-18: the one copy, used by every upload button through the routing in
   *  dk-csv-kind.js). Answers { ok: true, entries, contests } or { ok: false, message }; on success the section reloads the
   *  server's own list (the newest file of each slate) when this tab has been drawn, else the tab loads it when first shown. */
  async function uploadEntriesText(text) {
    const key = ent.weekKey;
    let data;
    try {
      data = await api.upload(text);
    } catch (e) {
      return { ok: false, message: `Could not reach the server: ${e.message}` };
    }
    if (!data || data.ok === false) return { ok: false, message: refusalLines(data).join(" ") };
    if (typeof data.file === "string" && data.file) {
      ent.active = data.file; // a fresh file opens at step 2 (NBA: a first upload starts at tab 1 of its rows)
      ent.screen = "entries";
      ent.msg = null;
    }
    if (key !== null && ent.weekKey === key) await loadFiles(key);
    // notRead (G62): the server's "rows not read" line for the file, or null; the header's status line repeats it.
    return {
      ok: true,
      entries: data.entries?.length ?? 0,
      contests: contestCount(data.entries),
      notRead: [data.notRead, data.note].filter((s) => typeof s === "string" && s).join(" ") || null,
    }; // the site's upload may add a note (earlier weeks' files removed): shown with it, G62
  }

  let uploadRouter = null; // app.js sets it to the header's routing, so this tab's button takes any DraftKings export too
  function setUploadRouter(fn) {
    uploadRouter = fn;
  }

  async function doUpload(file) {
    if (ent.uploading || !file) return;
    ent.uploading = true;
    ent.uploadError = null;
    refresh();
    try {
      if (!uploadRouter) throw new Error("The upload is not connected to the page.");
      const r = await uploadRouter(file, { errorShownByCaller: true }); // a refusal shows once, here
      if (!r?.ok) ent.uploadError = r?.message ?? "The upload failed.";
    } catch (e) {
      ent.uploadError = e.message;
    }
    ent.uploading = false;
    refresh();
  }

  async function doDownload(fileName) {
    if (ent.busyFile) return;
    const f = fileOf(fileName);
    if (!f?.slate) return;
    const payload = buildExportPayload(fileName, f.entries, lineupsOf(f), ent.assign[fileName]);
    if (!payload) return;
    const key = ent.weekKey;
    ent.busyFile = fileName;
    ent.msg = null;
    delete ent.results[fileName];
    refresh();
    let result;
    try {
      const res = await api.exportFile(payload);
      result = exportResultOf(res, payload.assignments.length);
      if (result.name) {
        saveBlob(res.blob, result.name);
        result.at = new Date().toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
      }
    } catch (e) {
      result = { errors: [`Could not reach the server: ${e.message}`] };
    }
    if (ent.weekKey !== key) return;
    ent.busyFile = null;
    ent.results[fileName] = result;
    refresh();
  }

  /** The fill strip's controls (D75 as amended 2026-10-17). The ticks live in ent.fill[file] (null = all ticked); any change
   *  clears "Discard" (fillOf) and the next render recomputes the proposal. Split in two for size (🔵 2026-10-17). */
  function bindFill(el) {
    const on = (sel, type, fn) =>
      el.querySelectorAll(sel).forEach((node) => node.addEventListener(type, (ev) => fn(node, ev)));
    bindFillTicks(on);
    bindFillActions(on);
  }

  /** The lineup and contest ticks and their All / None buttons. */
  function bindFillTicks(on) {
    // Lineup boxes listen to click (it carries shiftKey; a keyboard Space fires it too): shift-click ticks or unticks the
    // run from the last clicked lineup to this one, inside that list (Cash Lineups or GPP lineups).
    on("input[data-fill='lineup']", "click", (box, ev) => {
      const file = box.dataset.file;
      const now = fillNow(file);
      if (!now) return;
      const s = fillOf(file);
      const list = now.model[box.dataset.list] ?? [];
      const inList = new Set(list.map((l) => String(l.id)));
      const all = (s.lineupIds ?? now.lineups.map((l) => l.id)).map(String);
      const within = rangeTick(
        list,
        all.filter((id) => inList.has(id)),
        ev.shiftKey ? s.lastLineup : null,
        box.value,
        box.checked,
      );
      s.lineupIds = [...all.filter((id) => !inList.has(id)), ...within];
      s.lastLineup = box.value;
      refresh();
    });
    on("[data-action='entries-fill-lineups']", "click", (btn) => {
      const file = btn.dataset.file;
      const now = fillNow(file);
      if (!now) return;
      const s = fillOf(file);
      const ids = (now.model[btn.dataset.which] ?? []).map((l) => String(l.id));
      const rest = (s.lineupIds ?? now.lineups.map((l) => l.id)).map(String).filter((id) => !ids.includes(id));
      s.lineupIds = btn.dataset.set === "all" ? [...rest, ...ids] : rest;
      refresh();
    });
    on("input[data-fill='contest']", "change", (box) => {
      const file = box.dataset.file;
      const now = fillNow(file);
      if (!now) return;
      const s = fillOf(file);
      const rest = (s.contestIds ?? now.model.groups.map((g) => g.contestId)).filter((id) => id !== box.value);
      s.contestIds = box.checked ? [...rest, box.value] : rest;
      refresh();
    });
    on("[data-action='entries-fill-contests']", "click", (btn) => {
      const file = btn.dataset.file;
      const now = fillNow(file);
      if (!now) return;
      const s = fillOf(file);
      const set = btn.dataset.set;
      // Adam 2026-10-18: inside a GPP or Cash tab All / None change that tab's contests only (data-class), the other tab keeps its ticks.
      if (btn.dataset.class && (set === "all" || set === "none"))
        s.contestIds = tickClassContests(s.contestIds, now.model, btn.dataset.class, set === "all");
      else
        s.contestIds =
          set === "all"
            ? null
            : set === "none"
              ? []
              : now.model.groups.filter((g) => now.model.classes[g.contestId] === set).map((g) => g.contestId);
      refresh();
    });
  }

  /** The class chips, Replace, Sort, Confirm, Discard and Re-propose. */
  function bindFillActions(on) {
    on("[data-action='entries-class']", "click", (btn) => {
      const file = btn.dataset.file;
      const f = fileOf(file);
      const g = groupByContest(f?.entries).find((x) => x.contestId === btn.dataset.contest);
      if (!g) return;
      const o = (ent.classes[file] ??= {});
      const classes = { ...o };
      const was = o[g.contestId] ?? classifyContest(g.contestName);
      if (btn.dataset.class === classifyContest(g.contestName))
        delete o[g.contestId]; // back to the automatic call
      else o[g.contestId] = btn.dataset.class;
      store.storeClasses(file, ent.classes[file]);
      const { keep } = fillOf(file);
      delete ent.undo[file]; // review finding 3 of 11-23: a class move ends the bulk fill's Undo
      // The contest leaves the tab on show, so where it went is said, with an Undo for the move.
      if (btn.dataset.class !== was) {
        const tabName = (cls) => (cls === "cash" ? "Cash" : "GPP");
        const { displayName, entries } = g;
        ent.undo[file] = {
          assign: { ...(ent.assign[file] ?? {}) },
          keep: keep ? new Set(keep) : null,
          classes,
          text: `Moved ${displayName} to the ${tabName(btn.dataset.class)} tab (${plural(entries.length, "entry", "entries")}).`,
          undone: `Undone: ${displayName} is back in the ${tabName(was)} tab.`,
        };
      }
      refresh();
    });
    on("input[data-fill='overwrite']", "change", (box) => {
      fillOf(box.dataset.file).overwrite = box.checked;
      refresh();
    });
    on("[data-action='entries-sort']", "click", (btn) => {
      ent.sortBy = btn.dataset.sort === "letter" ? "letter" : "number";
      store.storeSort(ent.sortBy);
      refresh();
    });
    // Adam 2026-10-17: Fill cash / Fill GPP tick one class, propose it; Confirm then writes only that class.
    on("[data-action='entries-fill-class']", "click", (btn) => {
      const file = btn.dataset.file;
      const now = fillNow(file);
      if (!now) return;
      ent.fill[file] = fillClassPreset(ent.fill[file], now.model, btn.dataset.class, true); // scoped: the other tab's ticks stay (Adam 2026-10-18)
      sayLeftOut(file);
      refresh();
    });
    on("[data-action='entries-fill-confirm']", "click", (btn) =>
      doConfirmFill(btn.dataset.file, btn.dataset.class || null),
    );
    on("[data-action='entries-fill-discard']", "click", (btn) => {
      fillOf(btn.dataset.file).dismissed = true;
      ent.msg = { kind: "ok", text: "Suggestions cleared; the rows stay as they are." };
      refresh();
    });
    on("[data-action='entries-fill-repropose']", "click", (btn) => {
      const file = btn.dataset.file;
      const f = fileOf(file);
      // The effective picks, as keptOpenCount gets them: a pick whose lineup was deleted is no hand pick, so its row reopens (🔵 2026-10-18 F1).
      const picks = f?.slate ? effectiveAssignments(f.entries, lineupsOf(f), ent.assign[file]) : ent.assign[file];
      ent.fill[file] = reproposeFill(ent.fill[file], picks); // the "(leave as is)" rows open again; hand picks stay (Adam 2026-10-18)
      store.storeKeep(btn.dataset.file, ent.fill[btn.dataset.file]?.keep); // 🔵 2026-10-17 (F1): the stored key follows the new keep
      delete ent.undo[file]; // review finding 3 of 11-23: the kept rows changed, so the bulk fill's Undo is gone
      sayLeftOut(file);
      refresh();
    });
  }

  /** Folding a contest's rows (Adam 2026-10-17): memory only, works with or without saved lineups. */
  function bindFold(el) {
    el.querySelectorAll("[data-action='entries-fold']").forEach((btn) => {
      btn.addEventListener("click", () => {
        const set = (ent.fold[btn.dataset.file] ??= new Set());
        if (!set.delete(btn.dataset.contest)) set.add(btn.dataset.contest);
        refresh();
      });
    });
    el.querySelectorAll("[data-action='entries-fold-all']").forEach((btn) => {
      btn.addEventListener("click", () => {
        const f = fileOf(btn.dataset.file);
        if (!f) return;
        // Adam 2026-10-18: in a GPP or Cash tab (data-class) only that tab's contests fold or unfold.
        const cls = btn.dataset.class;
        const classes = cls ? fillNow(f.file)?.model.classes : null;
        const ids = groupByContest(f.entries)
          .map((g) => g.contestId)
          .filter((id) => !cls || classes?.[id] === cls);
        const rest = [...(ent.fold[f.file] ?? [])].filter((id) => !ids.includes(id));
        ent.fold[f.file] = new Set(btn.dataset.set === "fold" ? [...rest, ...ids] : rest);
        refresh();
      });
    });
    el.querySelectorAll("[data-action='entries-tab']").forEach((btn) => {
      btn.addEventListener("click", () => {
        ent.tab[btn.dataset.file] = btn.dataset.tab === "cash" ? "cash" : "gpp";
        delete ent.sel[btn.dataset.file]; // a selection belongs to the tab it was made in
        ent.msg = null;
        refresh();
      });
    });
    el.querySelectorAll("[data-action='entries-adjust']").forEach((btn) => {
      btn.addEventListener("click", () => {
        ent.adjust[btn.dataset.file] = !ent.adjust[btn.dataset.file];
        refresh();
      });
    });
  }

  // NBA's screen controls (entries-wire-screen.js): the row boxes, the steps, the bulk fills, Undo, Reset entries and the drop.
  const { bindSelect, bindScreen } = createScreenBindings({
    ent,
    fillNow,
    fileOf,
    fillOf,
    storeClasses: (file, classes) => store.storeClasses(file, classes),
    refresh,
    picksChanged,
    doUpload,
    getFileContext: () => ctx.getFileContext(),
  });

  function bind(el) {
    el.querySelectorAll("[data-action='entries-upload']").forEach((btn) =>
      btn.addEventListener("click", () => el.querySelector(`#${cfg.fileInputId}`)?.click()),
    );
    el.querySelector(`#${cfg.fileInputId}`)?.addEventListener("change", (ev) => {
      const file = ev.target.files?.[0];
      ev.target.value = ""; // the same file can be chosen again
      doUpload(file);
    });
    el.querySelectorAll("select.entries-pick[data-entry]").forEach((sel) => {
      sel.addEventListener("change", () => {
        const file = sel.dataset.file;
        const s = (ent.fill[file] ??= { ...FILL_DEFAULT }); // Discard stays as it was
        const next = handPick(ent.assign[file], s.keep, sel.dataset.entry, sel.value);
        ent.assign[file] = next.assign;
        s.keep = next.keep; // 🔵 2026-10-17: the planner never proposes over a hand pick or "(leave as is)", Replace or not
        picksChanged(file); // a hand pick commits this row at once; the proposal is recomputed around it
      });
    });
    // The pinned Assign band's height changes with its result line; the contest heads stick just under it (entries.css).
    const band = el.querySelector(".entries-assign");
    if (band && typeof ResizeObserver !== "undefined")
      new ResizeObserver(() => band.parentElement.style.setProperty("--ent-band", `${band.offsetHeight}px`)).observe(
        band,
      );
    bindFill(el);
    bindFold(el);
    bindSelect(el);
    bindScreen(el);
    el.querySelectorAll("[data-action='entries-clear']").forEach((btn) => {
      btn.addEventListener("click", () => doClear(btn.dataset.file, btn.dataset.contest));
    });
    el.querySelectorAll("[data-action='entries-download']").forEach((btn) => {
      btn.addEventListener("click", () => doDownload(btn.dataset.file));
    });
  }

  /** Called by lineup.js after every render of the panel: binds the section and loads the week's files once. */
  function wireEntries(container, { weekKey, getSaved, getFileContext }) {
    ctx = { container, getSaved, getFileContext: getFileContext ?? (() => []) };
    let redraw = false;
    if (!ent.sortRead) {
      ent.sortRead = true;
      const sortBy = store.readSort(); // null: storage threw, and the warning is set
      if (sortBy === null)
        redraw = true; // the section was drawn before the warning existed
      else ent.sortBy = sortBy;
    }
    const el = container.querySelector(`#${cfg.sectionId}`);
    if (el && redraw) refresh();
    else if (el) {
      bind(el);
      rememberProposals(); // lineup.js drew this proposal
    }
    if (ent.weekKey !== weekKey) {
      // A new week (a new salary upload, no page reload): last week's files and picks are not shown.
      ent.weekKey = weekKey;
      ent.loaded = false;
      ent.loadError = null;
      ent.uploadError = null;
      ent.files = [];
      ent.assign = {};
      ent.results = {};
      ent.fill = {};
      ent.classes = {};
      ent.fold = {};
      ent.tab = {};
      ent.adjust = {};
      ent.busyFile = null;
      Object.assign(ent, {
        screen: "entries",
        active: null,
        sel: {},
        lastSel: {},
        undo: {},
        bulkLineup: {},
        msg: null,
      });
      refresh();
      if (weekKey !== null) loadFiles(weekKey);
    }
  }

  return { renderEntriesSection, wireEntries, uploadEntriesText, setUploadRouter };
}

function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

// The classic Entries tab (the main slate's): today's four names, so lineup.js, app.js and the tests import them unchanged.
const classic = createEntriesWire({
  rosterColumns: CLASSIC_ROSTER_COLUMNS,
}); // no lockedTextFor: after the first kickoff the classic file is a late swap, so Download stays on
export const { renderEntriesSection, wireEntries, uploadEntriesText, setUploadRouter } = classic;
