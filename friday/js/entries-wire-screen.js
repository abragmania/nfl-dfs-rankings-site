// The Entries screen's own controls, NBA's way (NBA lsw-main.js onClick: go, pick, pickGroup, pickAll, selectUnmapped, fill,
// numberInOrder, undoFill, resetEntries, dismissMsg and the drop; ARCHIVE.md "Monday 11-23 complaints" item 7). Split from
// entries-wire.js for size; createEntriesWire hands in its state and its own functions, so one tab's controls never reach another's.
import { FILL_DEFAULT, shortLineupName } from "./entries-fill.js?v=0c5a2b48e7";
import { effectiveAssignments, rowHolds, plural } from "./entries-plan.js?v=0c5a2b48e7";
import { rangeBetween, screenOrder, fillRows, numberRows, bulkSentence, bulkShort } from "./entries-bulk.js?v=0c5a2b48e7";
import { lineupLabel } from "./lineup-tags.js?v=0c5a2b48e7";

/** `d`: { ent, fillNow(file), fileOf(file), fillOf(file), storeClasses(file, classes), refresh(), picksChanged(file), doUpload(file), getFileContext() }. Returns { bindSelect, bindScreen }. */
export function createScreenBindings(d) {
  const { ent } = d;

  /** The tab's rows in drawn order and their class model: { f, now, tab, order } or null. */
  function tabRows(fileName) {
    const now = d.fillNow(fileName);
    if (!now) return null;
    const tab = ent.tab[fileName] === "cash" ? "cash" : "gpp";
    return { f: now.f, now, tab, order: screenOrder(now.f.entries, now.model.classes, tab) };
  }

  /** Step 2's boxes (NBA pick, pickGroup, pickAll, selectUnmapped): Shift-click selects the run from the last row clicked. */
  function bindSelect(el) {
    const on = (action, fn) =>
      el
        .querySelectorAll(`[data-action='${action}']`)
        .forEach((node) => node.addEventListener("click", (ev) => fn(node, ev)));
    const setOf = (file) => (ent.sel[file] ??= new Set());
    on("entries-pick-row", (box, ev) => {
      const { file, entry } = box.dataset;
      const t = tabRows(file);
      const sel = setOf(file);
      if (ev.shiftKey && t && ent.lastSel[file] != null)
        for (const id of rangeBetween(t.order, ent.lastSel[file], entry)) sel.add(id);
      else if (!sel.delete(entry)) sel.add(entry);
      ent.lastSel[file] = entry;
      d.refresh();
    });
    on("entries-pick-group", (box) => {
      const f = d.fileOf(box.dataset.file);
      const ids = (f?.entries ?? [])
        .filter((e) => String(e.contestId).trim() === box.dataset.contest)
        .map((e) => String(e.entryId));
      const sel = setOf(box.dataset.file);
      const all = ids.every((id) => sel.has(id));
      for (const id of ids) all ? sel.delete(id) : sel.add(id);
      d.refresh();
    });
    on("entries-pick-all", (box) => {
      const t = tabRows(box.dataset.file);
      if (!t) return;
      const sel = setOf(box.dataset.file);
      const all = t.order.every((id) => sel.has(id));
      ent.sel[box.dataset.file] = all ? new Set() : new Set(t.order);
      d.refresh();
    });
    on("entries-select-empty", (btn) => {
      const t = tabRows(btn.dataset.file);
      if (!t) return;
      const m = t.now.model;
      const eff = effectiveAssignments(t.f.entries, t.now.lineups, ent.assign[btn.dataset.file]);
      ent.sel[btn.dataset.file] = new Set(
        t.order.filter(
          (id) => rowHolds({ pick: eff[id], kept: m.kept.has(id), proposedId: m.proposals[id] }).state === "none",
        ),
      );
      d.refresh();
    });
    // The boxes are role=checkbox spans with a tab stop: Space and Enter press them like a click.
    el.querySelectorAll("[role=checkbox][data-action]").forEach((box) =>
      box.addEventListener("keydown", (ev) => {
        if (ev.key !== " " && ev.key !== "Enter") return;
        ev.preventDefault();
        box.dispatchEvent(new MouseEvent("click", { bubbles: true, shiftKey: ev.shiftKey }));
      }),
    );
  }

  /** Fill and Number in order (entries-bulk.js): hand picks for the selected rows; the one-step undo keeps what was there. */
  function doBulk(fileName, kind) {
    const t = tabRows(fileName);
    if (!t) return;
    const list = t.now.model[t.tab] ?? [];
    const chosen = ent.bulkLineup[fileName];
    const startId =
      chosen != null && list.some((l) => String(l.id) === String(chosen)) ? String(chosen) : String(list[0]?.id ?? "");
    const ids = t.order.filter((id) => ent.sel[fileName]?.has(id));
    if (!ids.length || !startId) return;
    const s = (ent.fill[fileName] ??= { ...FILL_DEFAULT });
    const base = {
      entries: t.f.entries,
      assigned: ent.assign[fileName],
      keep: s.keep,
      ids,
      slateKey: t.f.slate.key,
      fileContext: d.getFileContext(),
      lineups: t.now.lineups,
    };
    const lineup = list.find((l) => String(l.id) === startId);
    const r = kind === "number" ? numberRows({ ...base, list, startId }) : fillRows({ ...base, lineup });
    if (r.unknown || r.short) {
      delete ent.undo[fileName]; // an earlier action's Undo bar would read as this press's
      const rows = plural(ids.length, "row", "rows");
      ent.msg = {
        kind: "warn",
        text: r.short
          ? `There ${r.short === 1 ? "is 1 lineup" : `are ${r.short} lineups`} too few: ${rows} from that lineup ${ids.length === 1 ? "needs" : "need"} ${plural(ids.length, "lineup", "lineups")} and only ${r.have} ${r.have === 1 ? "is" : "are"} listed from it. Nothing was changed.`
          : "Pick a lineup from the list first.",
      };
      return d.refresh();
    }
    const undo = {
      assign: { ...(ent.assign[fileName] ?? {}) },
      keep: s.keep ? new Set(s.keep) : null,
    };
    ent.assign[fileName] = r.assign;
    s.keep = r.keep;
    ent.sel[fileName] = new Set();
    const m = t.now.model;
    const nameOf = m.lineupLabelOf ?? lineupLabel;
    const menuName = (l) => shortLineupName(l, m.numbers, nameOf(l, m.numbers));
    // The sentence is drawn once, on the result line: counted there, and row by row on its hover title (what was skipped, G62,
    // and any suggestion this fill took away).
    const byId = (id) => t.now.lineups.find((l) => String(l.id) === String(id));
    const said = { lineupId: startId, before: m.proposals, after: d.fillNow(fileName).model.proposals };
    undo.text = bulkShort(kind, r, {
      ...said,
      labelOf: (id) => shortLineupName(byId(id), m.numbers, lineupLabel(byId(id), m.numbers)),
    });
    undo.title = bulkSentence(kind, r, t.f.entries, { ...said, labelOf: (id) => menuName(byId(id)) });
    d.picksChanged(fileName); // drops any older undo (review finding 3 of 11-23), so this fill's is set after it
    ent.undo[fileName] = undo;
    d.refresh();
  }

  /** Undo puts back the picks and kept rows from before the last bulk fill; Reset entries clears the file after asking. */
  function bindUndoReset(on) {
    on("entries-undo", (btn) => {
      const file = btn.dataset.file;
      const u = ent.undo[file];
      if (!u) return;
      ent.assign[file] = u.assign;
      Object.assign((ent.fill[file] ??= { ...FILL_DEFAULT }), u.fill, { keep: u.keep });
      if (u.classes) {
        ent.classes[file] = u.classes;
        d.storeClasses(file, u.classes);
        d.fillOf(file); // the suggestions start afresh, as after the move itself
      }
      delete ent.undo[file];
      d.picksChanged(file); // clears the message, so this one is set after it
      ent.msg = { kind: "ok", text: u.undone ?? "Undone: every row has the lineup it had before." };
      d.refresh();
    });
    on("entries-reset", (btn) => {
      const file = btn.dataset.file;
      // Review finding 7 of 11-23: no confirm box to ask with means no reset, said where Adam looks.
      if (typeof window === "undefined" || typeof window.confirm !== "function") {
        ent.msg = {
          kind: "warn",
          text: "Reset entries needs the browser's confirm box, which is not available here, so nothing was cleared.",
        };
        return d.refresh();
      }
      if (
        !window.confirm(
          "Take every lineup off every row of this file, GPP and Cash, and open every row to suggestions again? This has no Undo.",
        )
      )
        return;
      ent.assign[file] = {};
      ent.fill[file] = { ...FILL_DEFAULT };
      delete ent.undo[file];
      delete ent.sel[file];
      d.picksChanged(file);
      ent.msg = { kind: "ok", text: "Reset: no row has a lineup now; the suggestions are back." };
      d.refresh();
    });
  }

  /** The steps, the file chooser, the bulk fills, Undo, Reset entries, the message's ✕ and a file dropped on the screen. */
  function bindScreen(el) {
    const on = (action, fn) =>
      el
        .querySelectorAll(`[data-action='${action}']`)
        .forEach((node) => node.addEventListener("click", () => fn(node)));
    on("entries-go", (btn) => {
      ent.screen = ["upload", "entries", "export"].includes(btn.dataset.screen) ? btn.dataset.screen : "entries";
      ent.msg = null;
      d.refresh();
    });
    on("entries-open-file", (btn) => {
      ent.msg = null;
      ent.active = btn.dataset.file;
      ent.screen = "entries";
      d.refresh();
    });
    on("entries-bulk-fill", (btn) => doBulk(btn.dataset.file, "fill"));
    on("entries-bulk-number", (btn) => doBulk(btn.dataset.file, "number"));
    el.querySelectorAll("select.entries-bulk-lineup").forEach((sel) =>
      sel.addEventListener("change", () => {
        ent.bulkLineup[sel.dataset.file] = sel.value;
      }),
    );
    bindUndoReset(on);
    on("entries-dismiss", () => {
      ent.msg = null;
      d.refresh();
    });
    const zone = el.querySelector("[data-drop-zone]");
    if (!zone) return;
    zone.addEventListener("dragover", (ev) => {
      if (!ev.dataTransfer?.types?.includes("Files")) return;
      ev.preventDefault();
      zone.querySelector("[data-drop]")?.classList.add("over");
    });
    zone.addEventListener("dragleave", () => zone.querySelector("[data-drop]")?.classList.remove("over"));
    zone.addEventListener("drop", (ev) => {
      const file = ev.dataTransfer?.files?.[0];
      if (!file) return;
      ev.preventDefault();
      d.doUpload(file);
    });
  }

  return { bindSelect, bindScreen };
}
