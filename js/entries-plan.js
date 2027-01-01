// The pure logic of the Entries section's lineup-to-entry assignment: who holds what, what blocks a lineup in a contest
// (PROJECT.md Part 4 "Optimizer" Entries; RULES.md D56, D57, D75). Browser-loadable leaf module, imported by entries.js;
// its imports are the label leaf lineup-tags.js (one copy of the oldest-first order) and lineupModeOf from lineup-cash.js
// (the one browser copy; lineup-cash.js imports only format.js, totals.js and out.js, so there is no cycle), and the spot rules of the leaf
// spots-core.js (NBA parity batch 12: the spots Adam gives saved lineups on Saved lead the suggestions, planFill).
import { byAge } from "./lineup-tags.js?v=5afbd55f43";
import { lineupModeOf } from "./lineup-cash.js?v=5afbd55f43";
import { spotHolders, spotName, parseSpot, spotRangeText } from "./spots-core.js?v=5afbd55f43";

export { lineupModeOf };

/** Per-contest use of lineups: true when `lineupId` is already picked by ANOTHER entry of the same contest. */
export function lineupUsedElsewhere(entries, assigned, entry, lineupId) {
  for (const e of entries ?? []) {
    if (e.entryId === entry.entryId) continue;
    if (contestKey(e) === contestKey(entry) && assigned?.[e.entryId] === lineupId) return true;
  }
  return false;
}

/** The DraftKings id at the end of a roster cell `Name (44312211)`; "" when there is none. */
export function cellId(cell) {
  const m = /\((\d+)\)(?:\s*\(LOCKED\))?\s*$/i.exec(String(cell ?? ""));
  return m ? m[1] : "";
}

/** The file ids of a classic lineup's nine slots, in the slots' order: the main slate's ids are the board's own; a second
 *  slate's come through its `dkIds` map in `slates` (board.slates). Null when it is not nine slots or a man has no id in that
 *  slate's file. The one copy of the mapping: lineupFileKey below and the DK CSV (dk-lineup-csv.js) both read it. */
export function classicFileIds(slots, slateKey, slates) {
  if (!Array.isArray(slots) || slots.length !== 9) return null;
  const map = !slateKey || slateKey === "main" ? null : ((slates ?? []).find((s) => s?.key === slateKey)?.dkIds ?? {});
  const ids = [];
  for (const s of slots) {
    const main = String(s?.playerId ?? "");
    const id = map ? (Object.prototype.hasOwnProperty.call(map, main) ? String(map[main]) : "") : main;
    if (!id) return null;
    ids.push(id);
  }
  return ids;
}

/** The ids the entries file uses for a saved lineup's nine players, sorted and joined: the main slate's ids are the
 *  board's own; a second slate's come through its `dkIds` map (board.slates). Null when the lineup is not nine
 *  players or any player has no id in that slate's file. Showdown Entries plan 2026-10-20 (step 3): `fileContext` may instead
 *  be a file-id context, a function fileKeyOf(lineup) giving the lineup's file ids or null (showdownFileKeyOf below); the
 *  key is then those ids sorted and joined, `slateKey` unused. An array keeps the classic path above unchanged. */
export function lineupFileKey(lineup, slateKey, fileContext) {
  if (typeof fileContext === "function") {
    const fileIds = fileContext(lineup);
    return Array.isArray(fileIds) && fileIds.length ? [...fileIds].map(String).sort().join(",") : null;
  }
  const ids = classicFileIds(lineup?.slots, slateKey, fileContext);
  return ids ? ids.sort().join(",") : null;
}

/** Showdown Entries plan 2026-10-20 (step 3): the file-id context of one Showdown game, built from its board `rows`. The
 *  answer, fileKeyOf(lineup), gives a saved lineup's six DraftKings file ids, Captain first: the Captain slot's man by his
 *  CPT row's id (row.cptId), each FLEX slot's man by his FLEX row's id (row.id). A slot may name its man by either id (the
 *  batch save sends the Captain under his FLEX id; buildShowdownSnapshot reads both the same way, D13). Null when the
 *  lineup is not one Captain and five FLEX, a man is on no row or twice, or the Captain has no CPT row. */
export function showdownFileKeyOf(rows) {
  const rowOf = new Map();
  for (const r of Array.isArray(rows) ? rows : []) {
    if (r?.id == null) continue;
    rowOf.set(String(r.id).trim(), r);
    if (r.cptId != null && String(r.cptId).trim() !== "") rowOf.set(String(r.cptId).trim(), r);
  }
  return (lineup) => {
    const slots = Array.isArray(lineup?.slots) ? lineup.slots : [];
    if (slots.length !== 6) return null;
    const cpt = [];
    const flex = [];
    const men = new Set();
    for (const s of slots) {
      const row = rowOf.get(String(s?.playerId ?? "").trim());
      if (!row || men.has(String(row.id))) return null;
      men.add(String(row.id));
      const slot = String(s?.slot ?? "")
        .trim()
        .toUpperCase();
      const cptId = row.cptId == null ? "" : String(row.cptId).trim();
      if (slot === "CPT" && cptId !== "") cpt.push(cptId);
      // A man with only a Captain row has id === cptId (server/showdown/parse.js person()); he has no FLEX row, as the server's
      // showdownSlotsFor refuses (🔵 step 3 review), so his lineup has no key and is never proposed.
      else if (slot === "FLEX" && !(cptId !== "" && String(row.id).trim() === cptId)) flex.push(String(row.id).trim());
      else return null;
    }
    return cpt.length === 1 && flex.length === 5 ? [...cpt, ...flex] : null;
  };
}

/** What the server will treat as already in each contest: the lineup sitting in every entry that is NOT being
 *  changed (not picked here, and not `exceptEntryId`, the row whose picker is being drawn, because picking it would
 *  free its own lineup). Keys are `${contestId}|${sorted file ids}`; a row with a blank or unreadable cell holds
 *  nothing. Mirrors planExport in server/entries/routes.js. */
export function heldLineupKeys(entries, assigned, exceptEntryId = null) {
  const held = new Set();
  for (const e of entries ?? []) {
    if (e.entryId === exceptEntryId || assigned?.[e.entryId]) continue;
    if (!Array.isArray(e.current)) continue;
    const ids = e.current.map(cellId);
    if (ids.length === 0 || ids.some((id) => id === "")) continue;
    held.add(`${String(e.contestId).trim()}|${[...ids].sort().join(",")}`);
  }
  return held;
}

/** True when `lineup` cannot go on `entry`: another picked row of the contest has it, or an untouched row of the
 *  contest already holds that exact lineup in the file. */
export function lineupBlockedFor(entries, assigned, entry, lineup, slateKey, fileContext) {
  if (lineupUsedElsewhere(entries, assigned, entry, lineup.id)) return true;
  const key = lineupFileKey(lineup, slateKey, fileContext);
  if (key === null) return false;
  return heldLineupKeys(entries, assigned, entry.entryId).has(`${String(entry.contestId).trim()}|${key}`);
}

/** The contest an entry belongs to, as the server keys it (trimmed Contest ID). */
export function contestKey(entry) {
  return String(entry?.contestId ?? "").trim();
}

/** The file's entries grouped by contest, contests in the order they first appear and entries in file order:
 *  [{ contestId, contestName, displayName, fee, entries }]. `displayName` is the name, plus the end of the Contest ID
 *  ("NFL $5 Double Up (#…4417)", the fewest of 4 to 6 digits that tell them apart, else the whole id) when two or
 *  more contests of the file share a name; it is what every header, checkbox and skip sentence shows. */
export function groupByContest(entries) {
  const groups = [];
  const byKey = new Map();
  for (const e of entries ?? []) {
    const k = contestKey(e);
    let g = byKey.get(k);
    if (!g) {
      const contestName = String(e?.contestName ?? "").trim() || `Contest ${k}`;
      g = { contestId: k, contestName, displayName: contestName, fee: String(e?.fee ?? "").trim(), entries: [] };
      byKey.set(k, g);
      groups.push(g);
    }
    g.entries.push(e);
  }
  const byName = new Map();
  for (const g of groups) byName.set(g.contestName, [...(byName.get(g.contestName) ?? []), g]);
  for (const same of byName.values()) {
    if (same.length < 2) continue;
    let n = 4;
    while (n < 6 && new Set(same.map((g) => g.contestId.slice(-n))).size < same.length) n++;
    const distinct = new Set(same.map((g) => g.contestId.slice(-n))).size === same.length;
    for (const g of same) {
      const tail = distinct && g.contestId.length > n ? `…${g.contestId.slice(-n)}` : g.contestId;
      g.displayName = `${g.contestName} (#${tail})`;
    }
  }
  return groups;
}

// ---- The fill proposal (RULES.md D75 as amended 2026-10-17; PROJECT.md Part 4 Entries) -----------------------------

const CLASSES = new Set(["cash", "gpp"]);

export function isCashLineup(lineup) {
  return lineupModeOf(lineup) === "cash";
}

/** D75: a contest is cash only by these whole words in its name (Adam 2026-10-18: head to heads, double ups, 50/50s; anything else is GPP). */
export function classifyContest(contestName) {
  return /\b(double[ -]up|50[/-]50|head[ -]to[ -]head|h2h)\b/i.test(String(contestName ?? "")) ? "cash" : "gpp";
}

function classFor(classes, contestId, contestName) {
  return CLASSES.has(classes?.[contestId]) ? classes[contestId] : classifyContest(contestName);
}

/** The localStorage namespace of the classic Entries tab; a second Entries tab passes its own (Showdown Entries plan step 3),
 *  so neither tab's pruning reaches the other's keys. Every storage key function takes it last, classic by default. */
export const ENTRIES_STORAGE_NS = "nfldfs.entries";

export function classesStorageKey(fileName, ns = ENTRIES_STORAGE_NS) {
  return `${ns}.classes.v1:${fileName}`;
}

/** D75: stored class overrides, only contests still in the file and only cash or gpp; unreadable gives {}. */
export function restoreClasses(raw, groups) {
  let obj;
  try {
    obj = typeof raw === "string" ? JSON.parse(raw) : raw;
  } catch {
    return {};
  }
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return {};
  const out = {};
  for (const g of groups ?? []) {
    if (Object.prototype.hasOwnProperty.call(obj, g.contestId) && CLASSES.has(obj[g.contestId]))
      out[g.contestId] = obj[g.contestId];
  }
  return out;
}

/** D75: each contest's class, Adam's override else the call from its name. */
export function effectiveClasses(groups, overrides) {
  const out = {};
  for (const g of groups ?? []) out[g.contestId] = classFor(overrides, g.contestId, g.contestName);
  return out;
}

/** D75: complete lineups in the screen's `order` of ids when given (unlisted ones after), else oldest saved first.
 *  `fileContext` (Showdown Entries plan step 3): a file-id context function judges completeness instead; an array (or none)
 *  keeps the classic main-slate check. */
export function orderedFillLineups(lineups, order = null, fileContext = []) {
  const rank = Array.isArray(order) ? new Map(order.map((id, i) => [String(id), i])) : null;
  const r = (l) => rank.get(String(l.id)) ?? Infinity;
  const context = typeof fileContext === "function" ? fileContext : [];
  // 🔵 2026-10-17: complete = lineupFileKey on the main slate; the stable sort by the screen's order keeps byAge within a rank.
  const aged = byAge(
    (Array.isArray(lineups) ? lineups : []).filter(
      (l) => l && l.id != null && lineupFileKey(l, "main", context) !== null,
    ),
  );
  const sorted = rank ? aged.sort((a, b) => (r(a) === r(b) ? 0 : r(a) < r(b) ? -1 : 1)) : aged;
  return { cash: sorted.filter(isCashLineup), gpp: sorted.filter((l) => !isCashLineup(l)) };
}

/** The entry's assigned lineup, only if it is still one of `lineups` (a deleted or other-slate lineup is dropped).
 *  Ids compare as strings. The one copy; entries.js re-exports it (plan item 7). */
export function effectiveAssignments(entries, lineups, assigned) {
  const ids = new Set((Array.isArray(lineups) ? lineups : []).filter((l) => l?.id != null).map((l) => String(l.id)));
  const out = {};
  for (const e of entries ?? []) {
    const id = assigned?.[e.entryId];
    if (id && ids.has(String(id))) out[e.entryId] = id;
  }
  return out;
}

/** What one entry row holds and shows (Adam 2026-10-18: "choose which lineup goes where without it getting overridden"; D75).
 *  The one decision. `pick`: the row's effective app pick or null; `kept`: the row is in the fill's keep set (a hand pick or
 *  "(leave as is)"); `proposedId`: the fill's pending proposal for the row or null. A row with a pick that is kept is a HAND PICK:
 *  it holds and shows its pick, a proposal for it is ignored (never shown, never confirmed), whatever Replace says.
 *  Returns { lineupId, state: "proposed"|"assigned"|"kept"|"none", hand }. */
export function rowHolds({ pick = null, kept = false, proposedId = null } = {}) {
  const hand = Boolean(pick) && Boolean(kept);
  if (!hand && proposedId != null && proposedId !== "") return { lineupId: proposedId, state: "proposed", hand: false };
  if (pick) return { lineupId: pick, state: "assigned", hand };
  return { lineupId: null, state: kept ? "kept" : "none", hand: false };
}

// D75: lineupBlockedFor, or a different saved lineup with the same nine players already in the contest.
function fillBlocked(entries, merged, entry, lineup, byId, slateKey, fileContext) {
  if (lineupBlockedFor(entries, merged, entry, lineup, slateKey, fileContext)) return true;
  const key = lineupFileKey(lineup, slateKey, fileContext);
  if (key === null) return false;
  const c = contestKey(entry);
  for (const e of entries) {
    if (e.entryId === entry.entryId || contestKey(e) !== c || !merged[e.entryId]) continue;
    const other = byId.get(String(merged[e.entryId]));
    if (other && other.id !== lineup.id && lineupFileKey(other, slateKey, fileContext) === key) return true;
  }
  return false;
}

export function plural(n, one, many) {
  return `${n} ${n === 1 ? one : many}`;
}

/** D75 fill (PROJECT.md Part 4 Entries). Adam 2026-10-18 (replaces the lead-lineup order): every contest of a class takes that
 *  class's lineups in the screen's number order, 1..k, one per entry top to bottom; a contest never holds one lineup twice.
 *  `keep`: entry ids never opened, even with Replace; a kept row with no pick holds its file lineup (🔵 2026-10-17).
 *  `prior`: the last proposal { entryId: lineupId }; a row of a multi-entry contest takes its prior lineup first when still a
 *  candidate and not blocked, so one hand change never reshuffles the untouched rows (👁 2026-10-17). */
export function planFill({
  entries,
  lineups,
  assigned,
  classes,
  overwrite = false,
  keep = null,
  prior: priorIn = null,
  lineupIds = null,
  contestIds = null,
  order = null,
  slateKey = "main",
  fileContext = [],
} = {}) {
  const list = Array.isArray(entries) ? entries : [];
  const all = (Array.isArray(lineups) ? lineups : []).filter((l) => l && l.id != null);
  const byId = new Map(all.map((l) => [String(l.id), l]));
  const usable = all.filter((l) => lineupFileKey(l, slateKey, fileContext) !== null);
  const tickL = lineupIds == null ? null : new Set(Array.from(lineupIds, String));
  const tickC = contestIds == null ? null : new Set(Array.from(contestIds, String));
  const saved = orderedFillLineups(usable, order, fileContext);
  const pool = orderedFillLineups(
    usable.filter((l) => !tickL || tickL.has(String(l.id))),
    order,
    fileContext,
  );
  const groups = groupByContest(list).filter((g) => !tickC || tickC.has(g.contestId));
  const classOf = new Map(groups.map((g) => [g.contestId, classFor(classes, g.contestId, g.contestName)]));
  const picks = effectiveAssignments(list, all, assigned);
  const merged = { ...picks };
  const proposed = {};
  const counts = { cash: 0, gpp: 0 };
  const left = new Map();
  const kept = new Set(Array.from(keep ?? [], String));
  const open = (e) => !kept.has(String(e.entryId)) && (overwrite || !picks[e.entryId]);
  const take = (e, cls, l) => {
    if (merged[e.entryId] !== l.id) {
      proposed[e.entryId] = l.id;
      counts[cls]++;
    }
    merged[e.entryId] = l.id;
  };
  const choose = (e, candidates, usePrior) => {
    const was = usePrior ? priorIn?.[e.entryId] : null;
    const p = was == null ? -1 : candidates.findIndex((l) => String(l.id) === String(was));
    if (p >= 0 && !fillBlocked(list, merged, e, candidates[p], byId, slateKey, fileContext)) return candidates[p];
    return candidates.find((l) => !fillBlocked(list, merged, e, l, byId, slateKey, fileContext)) ?? null;
  };
  const leaveOne = (e) => left.set(contestKey(e), (left.get(contestKey(e)) ?? 0) + 1);
  const place = (e, cls, candidates, usePrior) => {
    const l = choose(e, candidates, usePrior);
    if (l) take(e, cls, l);
    else leaveOne(e);
  };
  // 🔵 second review of batch 12, note B: with Replace on, a contest's open rows that hold a pick are marked as being changed first, so their own old
  // picks never block the number order (L3, L1, L2 over L1, L2, L3 used to change nothing); a row that then finds no lineup keeps its pick and the contest
  // runs again with it staying, so a lineup never lands twice. Replace off takes `place` exactly as before.
  const placeNumbered = (rows, cls, usePrior) => {
    const staying = new Set();
    for (;;) {
      for (const e of rows) {
        if (staying.has(e) || !picks[e.entryId]) {
          if (picks[e.entryId]) merged[e.entryId] = picks[e.entryId];
          else delete merged[e.entryId];
        } else merged[e.entryId] = PLACING;
      }
      const got = new Map();
      let failed = null;
      for (const e of rows) {
        if (staying.has(e)) continue;
        const l = choose(e, pool[cls], usePrior);
        if (l) {
          merged[e.entryId] = l.id;
          got.set(e, l);
        } else if (picks[e.entryId]) {
          failed = e;
          break;
        }
      }
      if (failed) {
        staying.add(failed);
        continue;
      }
      for (const e of rows) {
        if (picks[e.entryId]) merged[e.entryId] = picks[e.entryId];
        else delete merged[e.entryId];
      }
      for (const e of rows) {
        if (got.has(e)) take(e, cls, got.get(e));
        else leaveOne(e);
      }
      return;
    }
  };
  // NBA parity batch 12: a class where any saved lineup holds a spot is filled by the spots: entry k of each contest takes the lineup on "GPP #k" (or "Cash #k").
  const bySpot = spotPlacer(all, pool, take, {
    merged,
    picks,
    blocked: (e, l) => fillBlocked(list, merged, e, l, byId, slateKey, fileContext),
  });
  // Adam 2026-10-18: each contest starts again at its class's lineup 1 (a single-entry contest never uses `prior`, so it always gets lineup 1).
  for (const g of groups) {
    const cls = classOf.get(g.contestId);
    if (!pool[cls].length) continue;
    if (bySpot.on[cls]) {
      bySpot.placeContest(
        g.entries.map((e, k) => ({ e, k: k + 1 })).filter((r) => open(r.e)),
        cls,
      );
      continue;
    }
    if (overwrite) {
      placeNumbered(g.entries.filter(open), cls, g.entries.length > 1);
      continue;
    }
    for (const e of g.entries) if (open(e)) place(e, cls, pool[cls], g.entries.length > 1);
  }
  const existing = orderedFillLineups(all, order, fileContext);
  return { proposed, notes: [...bySpot.notes(), ...fillNotes(groups, classOf, existing, saved, pool, left)], counts };
}

/** NBA parity batch 12 (rules repo 1:17 PM 11-29): the spots on the saved lineups (spots-core.js) as the fill's source. `on[cls]`: some lineup of
 *  that class holds a spot. placeContest(rows, cls) takes one contest's OPEN rows ({ e, k }: entry k of the contest) and gives each the lineup on
 *  spot k when there is exactly one and it is in the pool (ticked, fits the file); anything else leaves the row as it is and is counted in a note,
 *  never filled from another lineup. 🔵 review of batch 12, finding 1: the rows being placed are judged only against the contest's rows that stay
 *  (not open, or open with nothing to place), so spots given in a new order replace the old order; a row whose lineup the staying rows already
 *  hold keeps its own and the pass runs again, so a lineup never lands twice in one contest. ctx: { merged, picks, blocked(e, l) }. */
const PLACING = "\u0000placing"; // a row being placed: it holds no lineup and is not "untouched in the file" (heldLineupKeys) while the others are judged

/**
 * One contest's rows that each want one lineup (`cand`: [{ e, l }]), judged together (🔵 review of batch 12, findings 1 and D): each is judged against the
 * rows that stay and the ones accepted before it, never against the old pick of a row that is itself being changed. A turned-down row keeps what it holds
 * and the pass runs again; once nothing more is turned down, the rows turned down earlier are tried again (each once), since a later refusal may have freed
 * what blocked them. Returns { inn, out } in the order given; `merged` is left as it was (the caller writes the accepted ones). `blocked(e, l)` reads merged.
 */
function settleRows(cand, merged, picks, blocked) {
  const restore = (e) => {
    if (picks[e.entryId]) merged[e.entryId] = picks[e.entryId];
    else delete merged[e.entryId];
  };
  let inn = [...cand],
    out = [];
  const retried = new Set();
  for (;;) {
    for (const r of inn) merged[r.e.entryId] = PLACING;
    const bad = inn.find((r) => {
      if (blocked(r.e, r.l)) return true;
      merged[r.e.entryId] = r.l.id;
      return false;
    });
    if (bad) {
      restore(bad.e);
      inn = inn.filter((r) => r !== bad);
      out.push(bad);
      continue;
    }
    const back = out.find((r) => {
      if (retried.has(r)) return false;
      merged[r.e.entryId] = PLACING;
      const fits = !blocked(r.e, r.l);
      restore(r.e);
      return fits;
    });
    if (!back) break;
    retried.add(back);
    out = out.filter((r) => r !== back);
    inn = cand.filter((r) => r === back || inn.includes(r));
  }
  for (const r of inn) restore(r.e);
  return { inn, out };
}

function spotPlacer(all, pool, take, ctx) {
  const h = spotHolders(all);
  const on = { gpp: false, cash: false };
  for (const name of h.bySpot.keys()) on[parseSpot(name).cls] = true;
  const why = { empty: [], clash: [], unused: [], blocked: [] }; // spot names, one per entry left
  const placeContest = (rows, cls) => {
    let cand = [];
    for (const r of rows) {
      const name = spotName(cls, r.k),
        ids = h.bySpot.get(name) ?? [];
      if (ids.length !== 1) {
        why[ids.length ? "clash" : "empty"].push(name);
        continue;
      }
      const l = pool[cls].find((x) => String(x.id) === ids[0]);
      if (!l) {
        why.unused.push(name);
        continue;
      }
      cand.push({ ...r, l, name });
    }
    const { inn, out } = settleRows(cand, ctx.merged, ctx.picks, ctx.blocked);
    for (const r of out) why.blocked.push(r.name); // it keeps what it holds
    for (const r of inn) take(r.e, cls, r.l);
  };
  const unspotted = { gpp: 0, cash: 0 };
  for (const cls of ["gpp", "cash"]) unspotted[cls] = pool[cls].filter((l) => !h.byId.has(String(l.id))).length;
  const notes = () => {
    const out = [];
    const line = (names, text) => {
      if (names.length)
        for (const cls of ["gpp", "cash"]) {
          const mine = names.filter((n) => parseSpot(n).cls === cls);
          if (mine.length) out.push({ contestId: null, cls, text: text(mine.length, spotRangeText(mine)) });
        }
    };
    for (const cls of ["gpp", "cash"])
      if (on[cls])
        out.push({
          contestId: null,
          cls,
          text: `The ${cls === "cash" ? "Cash" : "GPP"} suggestions follow the spots on the Saved lineups: entry 1 of each contest takes ${spotName(cls, 1)}, entry 2 ${spotName(cls, 2)}, and so on.`,
        });
    // 🔵 review finding 2 (G62): the saved lineups of a spot-led class that hold no spot are never suggested; say how many.
    for (const cls of ["gpp", "cash"])
      if (on[cls] && unspotted[cls]) {
        const n = unspotted[cls],
          w = cls === "cash" ? "Cash" : "GPP";
        out.push({
          contestId: null,
          cls,
          text: `${n} saved ${w} lineup${n === 1 ? " holds" : "s hold"} no spot, so the suggestions do not use ${n === 1 ? "it" : "them"}; give ${n === 1 ? "it a spot" : "them spots"} on Saved.`,
        });
      }
    line(
      why.empty,
      (n, r) =>
        `${n} ${n === 1 ? "entry is" : "entries are"} left as ${n === 1 ? "it is" : "they are"}: no saved lineup holds ${r}.`,
    );
    line(
      why.clash,
      (n, r) =>
        `${n} ${n === 1 ? "entry is" : "entries are"} left as ${n === 1 ? "it is" : "they are"}: ${r} ${n === 1 ? "is" : "are"} on two lineups; take the spot off one on Saved.`,
    );
    line(
      why.unused,
      (n, r) =>
        `${n} ${n === 1 ? "entry is" : "entries are"} left as ${n === 1 ? "it is" : "they are"}: the lineup on ${r} is not ticked here or does not fit this file's slate.`,
    );
    line(
      why.blocked,
      (n, r) =>
        `${n} ${n === 1 ? "entry is" : "entries are"} left as ${n === 1 ? "it is" : "they are"}: the lineup on ${r} is already in that contest.`,
    );
    return out;
  };
  return { on, placeContest, notes };
}

// D75: one note per ticked contest left short. 👁 2026-10-17: a note naming no contest shows once (contestId null); contests
// left short the same way share one line naming them all (contestId null); a note of one contest keeps its contestId.
function fillNotes(groups, classOf, existing, saved, pool, left) {
  const lines = new Map(); // note key -> { text } or { n, why, groups }, in first-seen order
  for (const g of groups) {
    const cls = classOf.get(g.contestId);
    const label = cls === "cash" ? "cash" : "GPP";
    if (!pool[cls].length) {
      const why = saved[cls].length ? "are ticked" : existing[cls].length ? "fit this slate's file" : "are saved";
      const text = `No ${label} lineups ${why}, so the ${label} entries are left as they are.`;
      if (!lines.has(text)) lines.set(text, { text, cls });
      continue;
    }
    const n = left.get(g.contestId) ?? 0;
    if (!n) continue;
    const m = pool[cls].length;
    const why = `${plural(m, `${label} lineup`, `${label} lineups`)} ${m === 1 ? "is" : "are"} ticked, and a contest never takes one twice.`;
    const key = `${n}|${why}`;
    if (!lines.has(key)) lines.set(key, { n, why, cls, groups: [] });
    lines.get(key).groups.push(g);
  }
  // 🔵 2026-10-18: each note carries its class (`cls`), so the GPP and Cash tabs filter on it, not on the text.
  return [...lines.values()].map(({ text, n, why, cls, groups: gs }) => {
    if (text) return { contestId: null, text, cls };
    const each = gs.length > 1 ? " each" : "";
    const count = n === 1 ? `1 entry${each} left as it is` : `${n} entries${each} left as they are`;
    if (gs.length === 1) return { contestId: gs[0].contestId, text: `${count}: ${why}`, cls };
    return {
      contestId: null,
      text: `${gs.length} contests (${gs.map((g) => g.displayName).join(", ")}): ${count}: ${why}`,
      cls,
    };
  });
}

/** D75: the proposals still valid at render (row, saved lineup, its class, its file key, no twin in the contest).
 *  🔵 2026-10-17: `assigned` is ALL the picks and `merged` starts as them, so a dropped proposal keeps its old pick and later
 *  rows are judged as Confirm's { ...picks, ...proposals } writes them; `overwrite` opens picked rows, `keep` rows never. */
export function validProposals(
  proposed,
  entries,
  lineups,
  assigned,
  classes = null,
  slateKey = "main",
  fileContext = [],
  { overwrite = false, keep = null, dropped = null } = {},
) {
  const list = Array.isArray(entries) ? entries : [];
  const byId = new Map(
    (Array.isArray(lineups) ? lineups : []).filter((l) => l && l.id != null).map((l) => [String(l.id), l]),
  );
  const picks = effectiveAssignments(list, lineups, assigned);
  const kept = new Set(Array.from(keep ?? [], String));
  const merged = { ...picks };
  // 🔵 review of batch 12, note D: `dropped` (an array, optional) receives each proposal turned down here with the reason, so the fill's notes can say it.
  const drop = (e, id, why) => dropped?.push({ entryId: e.entryId, lineupId: id, why });
  const cand = [];
  for (const e of list) {
    const id = proposed?.[e.entryId];
    if (typeof id !== "string" || id === "") continue;
    if (picks[e.entryId] && !overwrite) {
      drop(e, id, "the row holds its own pick and Replace is off");
      continue;
    }
    if (kept.has(String(e.entryId))) {
      drop(e, id, "the row is kept as it is");
      continue;
    }
    const l = byId.get(id);
    if (!l) {
      drop(e, id, "the lineup is no longer saved");
      continue;
    }
    if (lineupModeOf(l) !== classFor(classes, contestKey(e), e.contestName)) {
      drop(e, id, "the lineup's mode is not the contest's class");
      continue;
    }
    if (lineupFileKey(l, slateKey, fileContext) === null) {
      drop(e, id, "the lineup does not fit this file's slate");
      continue;
    }
    cand.push({ e, id, l });
  }
  // 🔵 review of batch 12, finding 1: each proposal is judged against the rows that stay (picks not being replaced, kept rows) and the proposals
  // accepted before it, never against the old pick of a row that is itself being replaced (settleRows).
  const { inn, out } = settleRows(cand, merged, picks, (e, l) =>
    fillBlocked(list, merged, e, l, byId, slateKey, fileContext),
  );
  for (const c of out) drop(c.e, c.id, "that contest already holds the lineup");
  return Object.fromEntries(inn.map((c) => [c.e.entryId, c.id]));
}
