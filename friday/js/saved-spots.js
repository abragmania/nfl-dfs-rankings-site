// Spots on Saved, the screen part (NBA parity batch 12, rules repo 1:17 PM 11-29; NBA server/board/lineups-tab.js spotChipHtml, spotMenuHtml, the
// Spot filter and Assign in order in its bar, lineups-panel.js spotSet, assignInOrder and the Undo bar, at b430e7c), for the classic Saved view
// (look-lineups.js) and the Showdown one (showdown/lineups-view.js) alike. Each screen hands in an adapter A:
//   { kind: "classic" | "showdown", key (the slate or game the spots belong to), lineups() (every saved lineup of it, both modes), writable,
//     nameOf(lineup), post({ set, expect }) -> the server's answer, setLineups(list), redraw(), readEntries() -> { inPlay, file } | { none: true } (throws: unreadable) }.
// The decisions are spots-core.js's; this file draws them and sends each change once, waiting for the server's answer (never shown before it).
// G64: the main view holds the chips, the Spot filter and Assign in order; the entries file's spot counts and anything unreadable sit at the foot.
import { escapeHtml } from "./format.js?v=dab882603f";
import { remPx } from "./rem-scale.js?v=dab882603f";
import {
  spotHolders,
  spotOf,
  heldSpotNames,
  spotFilterPass,
  spotStatus,
  menuRows,
  spotClick,
  undoOf,
  planInOrder,
  countWarnings,
  orderSummary,
  nothingToAssign,
  parseSpot,
  spotRangeText,
  spotClassOf,
  inPlayOf as countsOf,
} from "./spots-core.js?v=dab882603f";
import { groupByContest, effectiveClasses, restoreClasses, classesStorageKey } from "./entries-plan.js?v=dab882603f";

const fresh = () => ({
  key: null,
  filter: "All",
  replace: false,
  menu: null,
  offer: null,
  undo: null,
  note: null,
  busy: false,
  entries: { key: null, status: "idle", inPlay: null, file: null, why: null },
});
const UI = { classic: fresh(), showdown: fresh() };

/** The screen's spot state, started again when the slate or game changes (a spot filter or an Undo never crosses slates). */
export function spotUi(A) {
  const u = UI[A.kind];
  if (u.key !== A.key) Object.assign(u, fresh(), { key: A.key });
  return u;
}

/** The saved lineups the Spot filter lets through. */
export const spotFiltered = (A, list) => list.filter((l) => spotFilterPass(l, spotUi(A).filter));
/** The words for an empty list while the Spot filter is on, or null when it is off. */
export const spotEmptyText = (A) => {
  const f = spotUi(A).filter;
  return f === "All"
    ? null
    : f === "None"
      ? "Every saved lineup here holds a spot."
      : `No saved lineup here holds ${f}.`;
};

const colourOf = (spot) => `c${((parseSpot(spot)?.n ?? 1) - 1) % 8}`;
const inPlayOf = (u) => (u.entries.status === "ok" ? u.entries.inPlay : null);
const statusWords = (spot, u) => {
  const s = spotStatus(spot, inPlayOf(u)),
    p = parseSpot(spot);
  return s === "past"
    ? `past the ${u.entries.inPlay[p.cls]} ${p.cls === "cash" ? "Cash" : "GPP"} spots your entries file has: it fills no entry`
    : s === "in"
      ? "fills that entry of each contest in your entries file"
      : "";
};

/** One card's chip (NBA spotChipHtml): the spot it holds, "No spot", a spot on two lineups or an unreadable one, with the one-click menu when open. Read-only (the site): the spot only, and nothing on a card with none. */
export function spotChipHtml(A, lineup) {
  const u = spotUi(A),
    all = A.lineups(),
    s = spotOf(lineup),
    id = escapeHtml(lineup.id);
  // 🔵 review of batch 12, finding 4: a card that is not one of this slate's own lineups (an older lineup saved with no slate, shown on a second slate) holds its
  // spot on the main slate: a plain mark, no menu, and Assign in order leaves it out (no data-spot-card).
  if (!all.some((l) => String(l.id) === String(lineup.id)))
    return s.spot
      ? `<span class="spw"><span class="spchip locked" title="This lineup's spot is on the main slate; change it there">${escapeHtml(s.spot)} · main slate</span></span>`
      : "";
  // No entries file, so no empty "No spot" control (tester's D28); a spot already held still shows.
  if (s.bad === undefined && !s.spot && u.entries.status !== "ok") return "";
  const holders = s.spot ? (spotHolders(all).bySpot.get(s.spot) ?? []) : [];
  const tag =
    s.bad !== undefined
      ? `<span class="spt bad" title="This lineup's stored spot ${escapeHtml(JSON.stringify(String(s.bad).slice(0, 40)))} cannot be read; give it a spot from this menu">spot unreadable</span>`
      : s.spot
        ? `<span class="spt ${colourOf(s.spot)}${holders.length > 1 ? " clash" : ""}${spotStatus(s.spot, inPlayOf(u)) === "past" ? " past" : ""}" title="${escapeHtml(holders.length > 1 ? `${s.spot} is on ${holders.length} lineups: take it off all but one` : `${s.spot}: ${statusWords(s.spot, u)}`)}">${escapeHtml(s.spot)}${holders.length > 1 ? ` ×${holders.length}` : ""}</span>`
        : `<span class="spt none">No spot</span>`;
  if (!A.writable)
    return s.none
      ? ""
      : `<span class="spw" data-spot-card="${id}"><span class="spchip locked" title="This lineup's spot">${tag}</span></span>`;
  const open = u.menu === String(lineup.id);
  return `<span class="spw" data-spot-card="${id}"><button type="button" class="spchip${open ? " on" : ""}" data-spot-op="menu" data-id="${id}" title="The contest entries this lineup fills (its spot); click to change"${u.busy ? " disabled" : ""}>${tag}<i>▾</i></button>${open ? menuHtml(A, lineup, all) : ""}</span>`;
}

function menuHtml(A, lineup, all) {
  const u = spotUi(A),
    id = escapeHtml(lineup.id),
    m = menuRows(all, lineup, inPlayOf(u));
  const byId = new Map(all.map((l) => [String(l.id), l]));
  const who = (r) =>
    r.mine
      ? "this lineup"
      : !r.holders.length
        ? "empty"
        : r.holders.length > 1
          ? `${r.holders.length} lineups`
          : A.nameOf(byId.get(r.holders[0]));
  const rows = m.rows
    .map(
      (r) =>
        `<button type="button" class="spm${r.mine ? " mine" : ""}${r.status === "past" ? " past" : ""}" data-spot-op="pick" data-id="${id}" data-spot="${escapeHtml(r.spot)}" title="${r.mine ? "Take this spot off this lineup" : r.holders.length ? "Give this spot to this lineup (you are asked first)" : "Give this spot to this lineup"}${r.status === "past" ? `; past the entries file` : ""}"><i class="${colourOf(r.spot)}">${r.mine ? "✓" : "●"}</i><b>${escapeHtml(r.spot)}</b><em>${escapeHtml(who(r))}</em></button>`,
    )
    .join("");
  const foot = m.next
    ? `<button type="button" class="spm new" data-spot-op="pick" data-id="${id}" data-spot="${escapeHtml(m.next)}">+ new <b>${escapeHtml(m.next)}</b>${inPlayOf(u) ? " <em>(past the file)</em>" : ""}</button>`
    : `<div class="spnone">Spot limit reached.</div>`;
  return `<div class="spmenu"><div class="splist">${rows || `<div class="spnone">No ${spotClassOf(lineup) === "cash" ? "Cash" : "GPP"} spots yet.</div>`}</div><div class="spfoot">${foot}</div></div>`;
}

/** A desktop with a mouse: where the Saved view's controls share one row and the spot menu always opens downward. */
export const DESKTOP_SAVED_QUERY = "(min-width: 1400px) and (pointer: fine)";

// An upload that could not be read is a warning, so it stays on the page; every other note belongs with the counts.
const unreadNote = (e) => (e.note && e.note.includes("could not be read") ? e.note : "");

/** What the entries file holds, said on the Spot filter's hover (and tap). */
const spotCountsWords = (e) =>
  `Spots: your entries file${e.file ? ` ${e.file}` : ""} has ${e.inPlay.gpp} GPP and ${e.inPlay.cash} Cash spot${e.inPlay.gpp + e.inPlay.cash === 1 ? "" : "s"} (its largest contest of each kind); GPP #3 is the third entry of every GPP contest.${e.note && !unreadNote(e) ? ` ${e.note}` : ""}`;

/** The Spot filter and Assign in order (NBA's bar items), one row under the screen's own bar. `classes`: the spot classes of the lineups on show. */
export function spotBarHtml(A, classes, { order: withOrder = true } = {}) {
  // order false: Compare is on (no cards to take an order from), so only the Spot filter shows
  const u = spotUi(A),
    all = A.lineups();
  if (u.entries.status !== "ok") return ""; // the Spot filter, Assign in order and Replace current wait for an entries file (tester's D28)
  const names = heldSpotNames(all).filter((n) => classes.includes(parseSpot(n).cls));
  const keys = [["All", "All"], ["None", "Unassigned"], ...names.map((n) => [n, n])];
  if (u.filter !== "All" && !keys.some(([k]) => k === u.filter)) keys.push([u.filter, u.filter]); // a filter on a spot no lineup holds now stays in view, so it can be undone
  const btns = keys
    .map(
      ([k, l]) =>
        `<button type="button" class="${u.filter === k ? "on" : ""}" data-spot-op="filter" data-spot="${escapeHtml(k)}" aria-pressed="${u.filter === k}">${escapeHtml(l)}</button>`,
    )
    .join("");
  const order =
    A.writable && withOrder
      ? `<span class="spord"><button type="button" class="on-order" data-spot-op="order" title="Give the saved lineups shown, in this order, the spots in turn (${classes.includes("cash") && !classes.includes("gpp") ? "Cash #1, Cash #2" : "GPP #1, GPP #2"} ...)"${u.busy ? " disabled" : ""}>Assign in order</button><label title="Also give spots other lineups hold, and move lineups that hold a spot"><input type="checkbox" data-spot-op="replace"${u.replace ? " checked" : ""}${u.busy ? " disabled" : ""}> Replace current</label></span>`
      : "";
  return `<div class="spbar"><span class="spf"><em class="tap-tip" title="${escapeHtml(spotCountsWords(u.entries))}">Spot</em><span class="spbtns">${btns}</span></span>${order}</div>`;
}

/** The banners over the Saved view: the move-spot offer, the Undo bar after Assign in order or a move, a refusal. */
export function spotBannersHtml(A) {
  const u = spotUi(A),
    byId = new Map(A.lineups().map((l) => [String(l.id), l]));
  const name = (id) => escapeHtml(A.nameOf(byId.get(String(id))) ?? "a lineup no longer saved");
  const busy = u.busy ? " disabled" : "";
  const offer = u.offer
    ? `<div class="sprun"><span><b>${escapeHtml(u.offer.spot)}</b> is on ${name(u.offer.holder)}. Give it to ${name(u.offer.id)}?</span><button type="button" class="pri" data-spot-op="move"${busy}>Move ${escapeHtml(u.offer.spot)} here</button>${u.offer.swap ? `<button type="button" data-spot-op="swap"${busy}>Swap: ${name(u.offer.holder)} takes ${escapeHtml(u.offer.from)}</button>` : ""}<button type="button" data-spot-op="cancel">Cancel</button></div>`
    : "";
  const warn = (lines) =>
    lines?.length ? `<ul class="spwl">${lines.map((t) => `<li>${escapeHtml(t)}</li>`).join("")}</ul>` : "";
  const undo = u.undo
    ? `<div class="sprun"><span>${escapeHtml(u.undo.text)}${warn(u.undo.warnings)}</span><button type="button" class="pri" data-spot-op="undo"${busy}>Undo</button><button type="button" data-spot-op="keep">Keep</button></div>`
    : "";
  const note = u.note
    ? `<div class="sprun${u.note.bad ? " bad" : ""}"><span>${escapeHtml(u.note.text)}${warn(u.note.warnings)}</span><button type="button" data-spot-op="dismiss">OK</button></div>`
    : "";
  return offer + undo + note;
}

/** The foot line (G64): that the entries file's spot counts are unknown, or an upload could not be read; spots that cannot be read or sit on two lineups. */
export function spotFootHtml(A) {
  if (!A.writable) return "";
  const u = spotUi(A),
    e = u.entries,
    h = spotHolders(A.lineups());
  const file =
    e.status === "ok"
      ? escapeHtml(unreadNote(e))
      : e.status === "none"
        ? "" // no file, no sentence (tester's D29, 12-24)
        : e.status === "error"
          ? `Spots: the entries file could not be read (${escapeHtml(e.why)}), so how many spots your contests hold is not known. <button type="button" class="link-btn" data-spot-op="entries">Read it again</button>`
          : "Spots: reading the entries file…";
  const bad = h.bad.length
    ? ` ${h.bad.length} saved lineup${h.bad.length === 1 ? " has a spot" : "s have spots"} this app cannot read; ${h.bad.length === 1 ? "its card says" : "their cards say"} so.`
    : "";
  const clash = h.clashes.length
    ? ` ${spotRangeText(h.clashes)} ${h.clashes.length === 1 ? "is" : "are"} on more than one lineup: the Entries tab leaves ${h.clashes.length === 1 ? "its" : "their"} entries as they are until one is taken off.`
    : "";
  return file || bad || clash ? `<div class="spfootnote">${file}${escapeHtml(bad)}${escapeHtml(clash)}</div>` : "";
}

/**
 * The spot counts of an entries answer (GET /api/entries or the Showdown game's): `isMine(file)` picks this slate's newest upload; its contests'
 * classes are the Entries tab's (Adam's own GPP | Cash choice per contest, kept in this browser under `ns`, else the name rule, D75). Returns
 * { inPlay, file } or { none: true }; throws when the answer failed or a listed file could not be read and none is this slate's (unknown, never none).
 */
export function entriesSpotCounts(data, isMine, ns) {
  if (!data || data.ok === false || !Array.isArray(data.files))
    throw new Error(data?.error?.message ?? "the entries list did not answer");
  // 🔵 review of batch 12, finding 5: the newest readable upload of this slate is counted and named (file names carry their upload stamp); an unreadable
  // upload beside it is said, since it may be this slate's newer one.
  const mine = data.files
    .filter((x) => x && !x.error && isMine(x))
    .sort((a, b) => String(b.file).localeCompare(String(a.file)));
  const bad = data.files.filter((x) => x?.error);
  const f = mine[0];
  if (!f) {
    if (bad.length) throw new Error(`${bad[0].file}: ${bad[0].error}`);
    return { none: true };
  }
  const notes = [
    mine.length > 1 ? `${mine.length} uploads are listed for this slate; the newest, ${f.file}, is counted.` : "",
    ...bad.map(
      (b) =>
        `${b.file} could not be read (${b.error}); if it is a newer upload for this slate, these counts come from the older ${f.file}.`,
    ),
  ].filter(Boolean);
  const groups = groupByContest(f.entries ?? []);
  let raw = null;
  try {
    raw = globalThis.localStorage?.getItem(classesStorageKey(f.file, ns)) ?? null;
  } catch (e) {
    console.warn("spots: the Entries tab's contest classes could not be read; the name rule is used", e?.message);
  }
  const classes = effectiveClasses(groups, restoreClasses(raw, groups));
  return {
    inPlay: countsOf(groups.map((g) => ({ cls: classes[g.contestId], n: g.entries.length }))),
    file: f.file,
    note: notes.join(" "),
  };
}

/** Reads the entries file's spot counts once per slate (unknown until it answers; an unreadable file is said, never read as none). */
export function loadSpotEntries(A) {
  const u = spotUi(A);
  if (u.entries.key === A.key && u.entries.status !== "idle") return;
  u.entries = { key: A.key, status: "loading", inPlay: null, file: null, why: null };
  Promise.resolve()
    .then(() => A.readEntries())
    .then(
      (r) => {
        if (u.entries.key !== A.key) return;
        u.entries = r?.none
          ? { key: A.key, status: "none", inPlay: null, file: null, why: null }
          : { key: A.key, status: "ok", inPlay: r.inPlay, file: r.file ?? null, why: null, note: r.note || "" };
      },
      (err) => {
        if (u.entries.key === A.key)
          u.entries = { key: A.key, status: "error", inPlay: null, file: null, why: err?.message ?? String(err) };
      },
    )
    .then(() => A.redraw());
}

/** Sends one change and waits for the server; its answer (or the lineups a refusal carries) is what the screen shows. `after(lineups)` on success. */
async function send(A, change, after) {
  const u = spotUi(A);
  u.busy = true;
  u.menu = null;
  u.offer = null;
  A.redraw();
  try {
    const data = await A.post(change);
    // 🔵 review of batch 12, finding 3: an answer for a game or slate no longer on screen is never written into the list on screen; that list is read again.
    if (A.stillOn && !A.stillOn()) {
      A.reread?.();
      return;
    }
    if (data && data.ok !== false && Array.isArray(data.lineups)) {
      A.setLineups(data.lineups);
      after?.(data.lineups);
    } else {
      if (Array.isArray(data?.lineups)) A.setLineups(data.lineups);
      u.undo = null;
      u.note = {
        bad: true,
        text:
          data?.error?.code === "SPOTS_CHANGED"
            ? "The spots changed since this page read them (another window or tab); nothing was changed. The cards show them as they are now."
            : `Nothing was changed: ${data?.error?.message ?? "the server gave no answer."}`,
      };
    }
  } catch (e) {
    u.note = { bad: true, text: `Nothing was changed: the spots could not be saved (${e?.message ?? e}).` };
  } finally {
    u.busy = false;
    A.redraw();
  }
}

/** The lineups of the cards on screen, in the order shown (Assign in order follows what Adam sees). */
const shownInOrder = (A, root) => {
  const byId = new Map(A.lineups().map((l) => [String(l.id), l]));
  return [...root.querySelectorAll("[data-spot-card]")].map((el) => byId.get(el.dataset.spotCard)).filter(Boolean);
};

function assignInOrder(A, root) {
  const u = spotUi(A),
    shown = shownInOrder(A, root),
    before = A.lineups();
  const plan = planInOrder({ shown, lineups: before, replace: u.replace });
  const none = nothingToAssign(plan, shown.length, u.replace);
  if (none) {
    u.note = { text: none };
    return A.redraw();
  }
  const byId = new Map(before.map((l) => [String(l.id), l]));
  const text = orderSummary(plan, (id) => A.nameOf(byId.get(id)));
  const classes = [...new Set(plan.placed.map((p) => parseSpot(p.spot).cls))];
  const change = { set: plan.set, expect: plan.expect };
  return send(A, change, (lineups) => {
    u.undo = { text, change, warnings: countWarnings(lineups, inPlayOf(u), classes) };
  });
}

function pick(A, id, spot) {
  const u = spotUi(A),
    d = spotClick({ lineups: A.lineups(), id, spot });
  u.note = null;
  if (d.kind === "refuse") {
    u.note = { bad: true, text: d.why };
    u.menu = null;
    return A.redraw();
  }
  if (d.kind === "offer") {
    u.offer = { ...d, id: String(id) };
    u.menu = null;
    return A.redraw();
  }
  u.undo = null; // a single change ends the offer to undo the last Assign in order (NBA spotSet)
  return send(A, { set: d.set, expect: d.expect });
}

function moveOrSwap(A, which) {
  const u = spotUi(A),
    o = u.offer;
  if (!o?.[which]) return;
  const byId = new Map(A.lineups().map((l) => [String(l.id), l]));
  const text =
    which === "swap"
      ? `${o.spot} went to ${A.nameOf(byId.get(o.id))}, and ${o.from} to ${A.nameOf(byId.get(o.holder))}.`
      : `${o.spot} went to ${A.nameOf(byId.get(o.id))}; ${A.nameOf(byId.get(o.holder))} has no spot now.`;
  const change = o[which];
  send(A, change, () => {
    u.undo = { text, change, warnings: [] };
  });
}

const WIRED = new WeakMap(); // screen box -> the adapter of its last draw
/** The clicks of the chips, the menu, the bar and the banners, by one listener on the screen's box (`root`). */
export function wireSpots(A, root) {
  if (!root) return;
  if (A.writable) loadSpotEntries(A); // the site has none of Adam's entries files: it shows the published spots only
  placeSpotMenu(root);
  const had = WIRED.has(root);
  WIRED.set(root, A); // the listener below acts through the adapter of the last draw (its slate, its lineups), never the first one's
  if (had || typeof root.addEventListener !== "function") return;
  root.addEventListener("click", (ev) => {
    const A = WIRED.get(root);
    if (!A) return undefined;
    const u = spotUi(A),
      el = ev.target?.closest?.("[data-spot-op]");
    if (!el) {
      if (u.menu && !ev.target?.closest?.(".spw")) {
        u.menu = null;
        A.redraw();
      }
      return;
    } // a click anywhere else closes the menu
    const op = el.dataset.spotOp;
    if (op === "replace") {
      u.replace = el.checked === true;
      return undefined;
    }
    ev.preventDefault?.();
    if (u.busy && !["filter", "dismiss", "keep", "cancel"].includes(op)) return undefined;
    if (op === "menu") {
      u.menu = u.menu === el.dataset.id ? null : el.dataset.id;
      u.offer = null;
      return A.redraw();
    }
    if (op === "pick") return pick(A, el.dataset.id, el.dataset.spot);
    if (op === "filter") {
      u.filter = el.dataset.spot;
      return A.redraw();
    }
    if (op === "order") return assignInOrder(A, root);
    if (op === "move" || op === "swap") return moveOrSwap(A, op);
    if (op === "cancel") {
      u.offer = null;
      return A.redraw();
    }
    if (op === "undo") {
      const c = u.undo?.change;
      u.undo = null;
      return c
        ? send(A, undoOf(c), () => {
            u.note = { text: "Undone: the spots are back as they were." };
          })
        : undefined;
    }
    if (op === "keep") {
      u.undo = null;
      return A.redraw();
    }
    if (op === "dismiss") {
      u.note = null;
      return A.redraw();
    }
    if (op === "entries") {
      u.entries = { ...u.entries, status: "idle" };
      return loadSpotEntries(A);
    }
    return undefined;
  });
}

/** Places an open menu. On a desktop it always opens downward and is scrolled into view; elsewhere it stays inside the cards' box, opening upward when there is more room above, its list scrolling inside (NBA placeSpotMenu). Browser only. */
export function placeSpotMenu(root) {
  const m = root?.querySelector?.(".spmenu");
  if (!m?.getBoundingClientRect || typeof window === "undefined") return;
  if (window.matchMedia?.(DESKTOP_SAVED_QUERY).matches) {
    m.classList.remove("up", "side-left");
    // The main slate's menu opens beside its card (look.css), over the next one; on the last card of a row that would leave the window, so it opens to the left.
    const card = m.closest(".lc");
    if (card && card.getBoundingClientRect().right + m.offsetWidth + remPx(4) > document.documentElement.clientWidth)
      m.classList.add("side-left");
    // after the redraw has put the scroll back where it was
    window.requestAnimationFrame(() => m.scrollIntoView({ block: "nearest" }));
    return;
  }
  const a = m.parentElement.getBoundingClientRect(),
    box = m.closest(".lt-cards, .sdl-main")?.getBoundingClientRect?.();
  const top = Math.max(0, box?.top ?? 0),
    bottom = Math.min(window.innerHeight, box?.bottom ?? window.innerHeight);
  const below = bottom - a.bottom,
    above = a.top - top,
    need = m.getBoundingClientRect().height;
  const up = need > below && above > below;
  m.classList.toggle("up", up);
  m.style.maxHeight = `${Math.max(remPx(140), Math.floor((up ? above : below) - remPx(8)))}px`; // G71: the floor and the gap are design pixels
}
