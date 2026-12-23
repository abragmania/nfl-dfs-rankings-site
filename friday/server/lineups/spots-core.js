// Spots on Saved, the pure decisions (NBA parity batch 12 (rules repo 1:17 PM 11-29); NBA server/board/assign-order.js, lineups-tab.js
// and lineups-panel.js at b430e7c). A spot is one of Adam's DraftKings contest entries seen from the lineup side: "GPP #3" is the third
// entry of every GPP contest in the uploaded entries file (the n-th entry rule, data/findings/entries-spots-plan-2026-10-22.md section 1),
// "Cash #1" the first of every cash contest. The spot is kept ON the saved lineup record (`spot`), beside its letter, so the saved lineups
// file is the one record of which lineup fills which entry: the Entries tab's suggestions read it (public/js/entries-plan.js planFill), the
// server checks every change (./spots-routes.js), and a lineup holds at most one spot, a spot at most one lineup.
// One copy for the server, the page (public/js/spots-core.js re-exports it; served by server.js SHARED_SERVER_FILES) and the public site
// (site-src/site-lineups.js, copied to out/server/ by tools/publish.mjs): no imports, no DOM, no clock, no storage.

/** The most spots of one class: one per contest entry Adam can hold in a contest (DraftKings' 150-entry cap, NBA spot-name.js MAX_SPOTS). */
export const SPOT_MAX = 150;
/** The most lineups one change may name (Assign in order with Replace over a full slate, both modes). */
export const SPOT_SET_MAX = 400;
export const SPOT_CLASSES = Object.freeze(["gpp", "cash"]);
const SPOT_RE = /^(GPP|Cash) #([1-9]\d{0,2})$/;

/** "GPP #3" or "Cash #1". */
export const spotName = (cls, n) => `${cls === "cash" ? "Cash" : "GPP"} #${n}`;

/** { cls, n } of a spot name, or null for anything else (n from 1 to SPOT_MAX). */
export function parseSpot(name) {
  const m = typeof name === "string" ? SPOT_RE.exec(name) : null;
  if (!m || Number(m[2]) > SPOT_MAX) return null;
  return { cls: m[1] === "Cash" ? "cash" : "gpp", n: Number(m[2]) };
}

/** The class of spot a saved lineup may hold: its mode's (a lineup with no mode is GPP, lineupModeOf). */
export const spotClassOf = (lineup) => (lineup?.mode === "cash" ? "cash" : "gpp");

/** What a lineup's stored `spot` says: { spot } (a readable name of its own class), { none: true }, or { bad: value } (anything else: shown as unreadable, never overwritten unasked). */
export function spotOf(lineup) {
  const v = lineup?.spot;
  if (v === undefined || v === null) return { none: true };
  const p = parseSpot(v);
  return p && p.cls === spotClassOf(lineup) ? { spot: v } : { bad: v };
}

const idOf = (l) => String(l?.id ?? "");
const spotOrder = (a, b) => {
  const x = parseSpot(a),
    y = parseSpot(b);
  return SPOT_CLASSES.indexOf(x.cls) - SPOT_CLASSES.indexOf(y.cls) || x.n - y.n;
};

/** Who holds what: bySpot (name -> [ids], in list order), byId (id -> readable spot), clashes (names held by two or more lineups, sorted), bad ([{ id, value }]). */
export function spotHolders(lineups) {
  const bySpot = new Map(),
    byId = new Map(),
    bad = [];
  for (const l of Array.isArray(lineups) ? lineups : []) {
    if (!l || l.id == null) continue;
    const s = spotOf(l);
    if (s.bad !== undefined) {
      bad.push({ id: idOf(l), value: s.bad });
      continue;
    }
    if (!s.spot) continue;
    byId.set(idOf(l), s.spot);
    bySpot.set(s.spot, [...(bySpot.get(s.spot) ?? []), idOf(l)]);
  }
  const clashes = [...bySpot]
    .filter(([, ids]) => ids.length > 1)
    .map(([n]) => n)
    .sort(spotOrder);
  return { bySpot, byId, clashes, bad };
}

/** The spot names held among `lineups`, GPP first, each class by number: the Spot filter's buttons. */
export const heldSpotNames = (lineups) => [...spotHolders(lineups).bySpot.keys()].sort(spotOrder);

/** The Spot filter: "All", "None" (holds no readable spot) or a spot's name. */
export function spotFilterPass(lineup, filter) {
  if (filter == null || filter === "All") return true;
  const s = spotOf(lineup);
  return filter === "None" ? !s.spot : s.spot === filter;
}

/** How many spots of each class the entries file has: the largest contest of that class, { gpp, cash }. `groups`: [{ cls, n }] (a contest's class and its entry count). */
export function inPlayOf(groups) {
  const out = { gpp: 0, cash: 0 };
  for (const g of groups ?? [])
    if (SPOT_CLASSES.includes(g?.cls) && Number.isInteger(g.n) && g.n > out[g.cls]) out[g.cls] = g.n;
  return out;
}

/** A spot against the entries file: "in" (it fills entries), "past" (the file has fewer entries of its class) or "unknown" (no readable entries file: never "none"). */
export function spotStatus(spot, inPlay) {
  const p = parseSpot(spot);
  if (!p || !inPlay || !Number.isInteger(inPlay[p.cls])) return "unknown";
  return p.n <= inPlay[p.cls] ? "in" : "past";
}

/** Spot numbers as short words: "GPP #1 to #12, #15" (runs of three or more are a range). */
export function spotRangeText(names) {
  const by = new Map();
  for (const n of [...new Set(names)].filter(parseSpot).sort(spotOrder)) {
    const p = parseSpot(n);
    by.set(p.cls, [...(by.get(p.cls) ?? []), p.n]);
  }
  return [...by]
    .map(([cls, ns]) => {
      const parts = [];
      for (let i = 0; i < ns.length;) {
        let j = i;
        while (j + 1 < ns.length && ns[j + 1] === ns[j] + 1) j++;
        if (j - i >= 2) parts.push(`#${ns[i]} to #${ns[j]}`);
        else for (let k = i; k <= j; k++) parts.push(`#${ns[k]}`);
        i = j + 1;
      }
      return `${cls === "cash" ? "Cash" : "GPP"} ${parts.join(", ")}`;
    })
    .join("; ");
}

/** The one-click menu's rows for a lineup: its class's spots 1 to max(the file's count, the highest held), each with who holds it, then the next new one. */
export function menuRows(lineups, lineup, inPlay) {
  const cls = spotClassOf(lineup),
    h = spotHolders(lineups);
  const held = [...h.bySpot.keys()]
    .map(parseSpot)
    .filter((p) => p.cls === cls)
    .map((p) => p.n);
  const top = Math.min(SPOT_MAX, Math.max(Number.isInteger(inPlay?.[cls]) ? inPlay[cls] : 0, ...held, 0));
  const rows = [];
  for (let n = 1; n <= top; n++) {
    const name = spotName(cls, n),
      ids = h.bySpot.get(name) ?? [];
    rows.push({ spot: name, holders: ids, mine: ids.includes(idOf(lineup)), status: spotStatus(name, inPlay) });
  }
  return { rows, next: top < SPOT_MAX ? spotName(cls, top + 1) : null };
}

/**
 * One click on a spot in a lineup's menu (NBA lineups-panel.js spotSet): the lineup already holds it -> release; nobody holds it -> take (its own
 * old spot, if any, frees in the same change); another lineup holds it -> an offer, never done unasked: `move` gives it here and leaves the
 * holder with none, `swap` (when this lineup holds a spot) gives the holder this lineup's old spot. `refuse` for a spot of the other class or a
 * spot two lineups hold already (that must be sorted by hand first). Each change is { set, expect } as the server takes it.
 */
export function spotClick({ lineups, id, spot }) {
  const list = Array.isArray(lineups) ? lineups : [];
  const me = list.find((l) => idOf(l) === String(id));
  const p = parseSpot(spot);
  if (!me) return { kind: "refuse", why: "That lineup is no longer saved on this slate." };
  const word = spotClassOf(me) === "cash" ? "Cash" : "GPP";
  if (!p || p.cls !== spotClassOf(me))
    return { kind: "refuse", why: `${spot} is not a ${word} spot; a ${word} lineup takes ${word} spots only.` };
  const h = spotHolders(list),
    holders = h.bySpot.get(spot) ?? [],
    mine = me.spot ?? null,
    meId = idOf(me);
  if (holders.length > 1)
    return { kind: "refuse", why: `${spot} is on ${holders.length} lineups; take it off all but one first.` };
  if (holders[0] === meId) return { kind: "release", set: { [meId]: null }, expect: { [meId]: mine } };
  if (!holders.length) return { kind: "take", set: { [meId]: spot }, expect: { [meId]: mine } };
  const other = holders[0],
    otherNow = list.find((l) => idOf(l) === other)?.spot ?? null;
  const mySpot = h.byId.get(meId) ?? null;
  return {
    kind: "offer",
    spot,
    holder: other,
    from: mySpot,
    move: { set: { [meId]: spot, [other]: null }, expect: { [meId]: mine, [other]: otherNow } },
    swap: mySpot ? { set: { [meId]: spot, [other]: mySpot }, expect: { [meId]: mine, [other]: otherNow } } : null,
  };
}

/** The change that puts back what `change` did, valid while nothing else moved since (the server checks `expect`). */
export const undoOf = (change) => ({ set: { ...change.expect }, expect: { ...change.set } });

/**
 * Assign in order (NBA assign-order.js planInOrder): the saved lineups shown, in screen order, take their class's spots in turn. By default only
 * lineups holding no spot are placed, on the free spots in number order (GPP #1 up); with `replace` every shown lineup is placed, the k-th of its
 * class on #k, and a lineup not shown that held one of those spots loses it. A lineup whose stored spot is unreadable is never touched here.
 * shown: lineups in screen order; lineups: every saved lineup of the slate. Returns { set, expect, placed: [{ id, spot }], cleared: [id],
 * left: [id] (no spot left under SPOT_MAX), unreadable: [id] }.
 */
export function planInOrder({ shown, lineups, replace = false }) {
  const all = Array.isArray(lineups) ? lineups : [];
  const h = spotHolders(all);
  const rawOf = new Map(all.map((l) => [idOf(l), l.spot ?? null]));
  const badIds = new Set(h.bad.map((b) => b.id));
  const set = {},
    placed = [],
    cleared = [],
    left = [],
    unreadable = [];
  const seen = new Set();
  const order = (Array.isArray(shown) ? shown : []).filter(
    (l) => l && l.id != null && !seen.has(idOf(l)) && seen.add(idOf(l)),
  );
  for (const l of order) if (badIds.has(idOf(l))) unreadable.push(idOf(l));
  for (const cls of SPOT_CLASSES) {
    const mine = order.filter((l) => spotClassOf(l) === cls && !badIds.has(idOf(l)));
    if (!mine.length) continue;
    if (!replace) {
      const taken = new Set(
        [...h.bySpot.keys()]
          .map(parseSpot)
          .filter((p) => p.cls === cls)
          .map((p) => p.n),
      );
      let n = 1;
      for (const l of mine.filter((x) => !h.byId.has(idOf(x)))) {
        while (taken.has(n)) n++;
        if (n > SPOT_MAX) {
          left.push(idOf(l));
          continue;
        }
        taken.add(n);
        set[idOf(l)] = spotName(cls, n);
        placed.push({ id: idOf(l), spot: spotName(cls, n) });
      }
      continue;
    }
    const target = new Map();
    mine.forEach((l, i) => {
      if (i < SPOT_MAX) target.set(idOf(l), spotName(cls, i + 1));
      else left.push(idOf(l));
    });
    const given = new Set(target.values());
    for (const [spot, ids] of h.bySpot)
      for (const other of ids)
        if (given.has(spot) && target.get(other) !== spot && !target.has(other)) {
          set[other] = null;
          cleared.push(other);
        }
    for (const [lid, spot] of target) {
      if (h.byId.get(lid) !== spot) set[lid] = spot;
      placed.push({ id: lid, spot });
    }
  }
  const expect = Object.fromEntries(Object.keys(set).map((k) => [k, rawOf.get(k) ?? null]));
  return { set, expect, placed, cleared, left, unreadable };
}

/** The lineups as they would stand after `set` (a new array; ids not in `set` are the same objects). */
export function applySet(lineups, set) {
  return (Array.isArray(lineups) ? lineups : []).map((l) => {
    if (!Object.hasOwn(set, idOf(l))) return l;
    const v = set[idOf(l)];
    if (v === null) {
      const { spot, ...rest } = l;
      return rest;
    }
    return { ...l, spot: v };
  });
}

/**
 * The count warnings after an assignment (NBA orderSummary's entries line, both ways): spots held past what the entries file has, and the
 * file's spots left empty, for each class `classes` names. inPlay null: the file is unknown, said so, never read as no entries.
 */
export function countWarnings(lineups, inPlay, classes = SPOT_CLASSES) {
  if (!inPlay)
    return ["No entries file is read for this slate, so whether these spots match your contest entries is not known."];
  const held = heldSpotNames(lineups);
  const out = [];
  for (const cls of classes) {
    const m = inPlay[cls] ?? 0,
      word = cls === "cash" ? "Cash" : "GPP";
    const past = held.filter((n) => parseSpot(n).cls === cls && parseSpot(n).n > m);
    const empty = [];
    for (let n = 1; n <= m; n++) if (!held.includes(spotName(cls, n))) empty.push(spotName(cls, n));
    if (past.length)
      out.push(
        `${spotRangeText(past)} ${past.length === 1 ? "is" : "are"} past the ${m} ${word} spot${m === 1 ? "" : "s"} your entries file has: ${past.length === 1 ? "that lineup fills" : "those lineups fill"} no entry.`,
      );
    if (empty.length)
      out.push(
        `${spotRangeText(empty)} ${empty.length === 1 ? "holds" : "hold"} no lineup: ${empty.length === 1 ? "its" : "their"} entries stay as DraftKings has them.`,
      );
  }
  return out;
}

/** The line that says what Assign in order did: "Assigned 12 lineups to GPP #1 to #12. Took the spot off 2 lineups not shown." `nameOf(id)` names a lineup. */
export function orderSummary(plan, nameOf = (id) => id) {
  const moved = plan.placed.filter((p) => Object.hasOwn(plan.set, p.id));
  const n = moved.length;
  const head = n
    ? `Assigned ${n} lineup${n === 1 ? "" : "s"} to ${spotRangeText(moved.map((p) => p.spot))}.`
    : "Every lineup shown already held its spot.";
  const off = plan.cleared.length
    ? ` Took the spot off ${plan.cleared.length === 1 ? nameOf(plan.cleared[0]) : `${plan.cleared.length} lineups not shown (${plan.cleared.map(nameOf).join(", ")})`}.`
    : "";
  const left = plan.left.length ? ` ${plan.left.length} had no spot left (at most ${SPOT_MAX} of a class).` : "";
  const bad = plan.unreadable.length
    ? ` ${plan.unreadable.length} with an unreadable spot ${plan.unreadable.length === 1 ? "was" : "were"} left alone.`
    : "";
  return `${head}${off}${left}${bad}`;
}

/** Why Assign in order has nothing to do, in words, or null when it has. */
export function nothingToAssign(plan, shownCount, replace) {
  if (Object.keys(plan.set).length) return null;
  if (!shownCount) return "Nothing to assign: no saved lineup is shown.";
  if (plan.unreadable.length === shownCount)
    return "Nothing to assign: every lineup shown has an unreadable spot; give each one a spot from its menu.";
  return replace
    ? "Nothing to assign: every lineup shown already holds its spot in this order."
    : "Nothing to assign: every lineup shown already holds a spot (tick Replace current to give them spots in this order).";
}

const isPlain = (v) => typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * The server's check of one change (POST /api/lineup-spots or .../lineups/spots { set, expect }), all or nothing: `lineups` are the slate's saved
 * lineups. Every id names one of them, `expect` holds each one's stored spot now (else SPOTS_CHANGED: another window or tab moved it), every new
 * spot is a spot name of the lineup's own class, and afterwards no spot this change gives is on two lineups (SPOT_TAKEN). Returns { lineups }
 * (the slate's, changed) or { code, errors }.
 */
export function checkSpotChange({ lineups, set, expect }) {
  const bad = (code, errors) => ({ code, errors });
  if (!isPlain(set) || !isPlain(expect))
    return bad("VALIDATION_ERROR", [
      'Send { set, expect }: each an object of saved lineup ids to a spot name such as "GPP #3", or null.',
    ]);
  const ids = Object.keys(set);
  if (!ids.length) return bad("VALIDATION_ERROR", ["set names no lineup."]);
  if (ids.length > SPOT_SET_MAX)
    return bad("VALIDATION_ERROR", [`set names ${ids.length} lineups; at most ${SPOT_SET_MAX} in one change.`]);
  if (Object.keys(expect).length !== ids.length || ids.some((id) => !Object.hasOwn(expect, id)))
    return bad("VALIDATION_ERROR", [
      "expect must name exactly the lineups set names, each with the spot it holds now (or null).",
    ]);
  const byId = new Map((Array.isArray(lineups) ? lineups : []).map((l) => [idOf(l), l]));
  // 🔵 review of batch 12, finding 6: an id that appears twice in the file (a damaged file) would put one spot on both copies: refused, named.
  const seen = new Map();
  for (const l of Array.isArray(lineups) ? lineups : []) seen.set(idOf(l), (seen.get(idOf(l)) ?? 0) + 1);
  const twice = ids.filter((id) => (seen.get(id) ?? 0) > 1);
  if (twice.length)
    return bad(
      "VALIDATION_ERROR",
      twice.map(
        (id) =>
          `The saved lineup ${JSON.stringify(id.slice(0, 40))} appears ${seen.get(id)} times in the saved lineups file, so its spot cannot be changed until the file is mended; nothing was changed.`,
      ),
    );
  const errors = [];
  let changed = false;
  for (const id of ids) {
    const l = byId.get(id);
    if (!l) {
      errors.push(`There is no saved lineup ${JSON.stringify(id.slice(0, 40))} on this slate.`);
      continue;
    }
    if ((l.spot ?? null) !== expect[id]) changed = true;
    const v = set[id];
    if (v === null) continue;
    const p = parseSpot(v);
    if (!p) {
      errors.push(
        `${JSON.stringify(String(v).slice(0, 40))} is not a spot; spots are "GPP #1" to "GPP #${SPOT_MAX}" and "Cash #1" to "Cash #${SPOT_MAX}".`,
      );
      continue;
    }
    if (p.cls !== spotClassOf(l))
      errors.push(
        `${l.name ?? id} is a ${spotClassOf(l) === "cash" ? "Cash" : "GPP"} lineup; ${v} takes ${p.cls === "cash" ? "Cash" : "GPP"} lineups only.`,
      );
  }
  if (errors.length) return bad("VALIDATION_ERROR", errors);
  if (changed)
    return bad("SPOTS_CHANGED", [
      "The spots changed since this page read them (another window or tab); nothing was changed.",
    ]);
  const next = applySet(lineups, set);
  // Only a spot this change gives can be refused: two lineups already on one spot (a damaged file) never block an unrelated change, and are shown on their cards.
  const given = new Set(ids.map((id) => set[id]).filter((v) => v !== null));
  const after = spotHolders(next);
  const clashes = after.clashes.filter((n) => given.has(n));
  if (clashes.length)
    return bad(
      "SPOT_TAKEN",
      clashes.map(
        (n) =>
          `${n} would be on ${after.bySpot.get(n).length} lineups; a spot holds one lineup. Take it off the other in the same change.`,
      ),
    );
  return { lineups: next };
}
