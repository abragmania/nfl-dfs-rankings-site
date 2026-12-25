// NBA parity batch 8 (rules repo 1:17 PM 11-29; NBA lineups-tab.js sameTag / viewModel, lineups-list.js starredCounts and starStripHtml, buildHeadHtml, read at NBA commit b430e7c).
// Three compact marks on the Lineups screens, classic and Showdown alike, each a pure decision with a direct test (tests/lineup-card-marks.test.mjs):
//   sameLabels: a GPP lineup whose men are exactly a Cash lineup's carries "same as Cash N" (marked, never hidden);
//   starCounts / starStripHtml: the strip above the cards, every starred man with "in N of M lineups", "in 0" in red;
//   buildStale / staleNoteHtml: a build's header says "Built on the earlier pull" when the data was pulled again since the build, or TwoGun has updated since the last pull.
// Markup only; the screens (look-lineups.js, showdown/lineups-view.js) decide where each goes. Everything user-facing is escaped.
import { escapeHtml } from "./format.js?v=adb875fc31";
import { lineupPrefix } from "./lineup-tags.js?v=adb875fc31";

const AUTO_NAME = /^(lineup|cash)\s*\d+$/i;

/** A saved lineup's short label as the screen numbers it: the Entries number and letter for the name the app gave it, else his own name ("3 · B", "Sunday core"). Pure. */
export function savedLabel(lineup, numbers = null) {
  const prefix = lineupPrefix(lineup, numbers);
  const name = String(lineup?.name ?? "").trim();
  return prefix && (!name || AUTO_NAME.test(name)) ? prefix : name || prefix || "saved";
}

/** A lineup's men as one comparable key whatever the seat order: the ids sorted and joined. `ids` is a list of anything with a string form (classic: the DraftKings identities). Pure. */
export const menKey = (ids) => [...new Set((ids ?? []).map(String))].sort().join("|");

/**
 * Which GPP lineups hold exactly a Cash lineup's men. `entries`: [{ id, mode: "cash" | "gpp", key, label }] (`key` the lineup's men as one key; an empty key never matches; `label` how the
 * Cash lineup is named on screen, "Cash 1"). Answers a Map of the GPP entry's id to the label of the FIRST Cash lineup with the same key (NBA's all.find). A Cash lineup is never marked. Pure.
 */
export function sameLabels(entries) {
  return new Map([...sameMatches(entries)].map(([id, hit]) => [id, hit.label]));
}

/** sameLabels' answer with the whole Cash entry (so a screen can say where it is: its `where`), the GPP entry's id to the first Cash entry with the same key. Pure. */
export function sameMatches(entries) {
  const out = new Map();
  const cash = (entries ?? []).filter((e) => e?.mode === "cash" && e.key);
  for (const e of entries ?? []) {
    if (e?.mode !== "gpp" || !e.key) continue;
    const hit = cash.find((c) => c.key === e.key);
    if (hit) out.set(e.id, hit);
  }
  return out;
}

/**
 * Classic's built lineups: Map of a GPP lineup's uid to "Cash N" when its nine men equal a lineup of the Cash batch (N its card number there, position + 1). `gpp`, `cash`: batches' lineups
 * ({ uid, players: [{ id }] }); `keyOf(id)`: a board id as the DraftKings identity (lineup-optimizer.js identityOf), so the same man under two ids is one. Pure.
 */
export function builtSameMap(gpp, cash, keyOf) {
  const key = (l) => menKey((l.players ?? []).map((p) => keyOf(p.id)));
  return sameLabels([
    ...(cash ?? []).map((l, i) => ({ id: `cash:${i}`, mode: "cash", key: key(l), label: `Cash ${i + 1}` })),
    ...(gpp ?? []).map((l) => ({ id: l.uid, mode: "gpp", key: key(l) })),
  ]);
}

/** Classic's saved lineups: Map of a saved GPP lineup's id to "Cash <its label>" when its men equal a saved Cash lineup's. `modeOf(lineup)`: "cash" or "gpp" (lineup-cash.js lineupModeOf). Pure. */
export function savedSameMap(saved, numbers, keyOf, modeOf) {
  return sameLabels(
    (saved ?? []).map((l) => ({
      id: l.id,
      mode: modeOf(l),
      key: menKey((l.slots ?? []).map((s) => keyOf(s.playerId))),
      label: `Cash ${savedLabel(l, numbers)}`,
    })),
  );
}

/** The starred men of a board's rows as starCounts takes them: { key (the identity, `keyOf(row)`), id, name }. Only a row with starred === true; a missing star is not a star. Pure. */
export const starredOf = (rows, keyOf) =>
  [...(rows ?? [])]
    .filter((r) => r?.starred === true && r.id != null)
    .map((r) => ({ key: keyOf(r), id: r.id, name: r.name }));

/** The tag on a GPP lineup's heading: "same as Cash 1" with the hover saying what it means; "" with no label. `where`: how the Cash lineup is found when its label alone is not enough ("built 5:43 PM ET"). Pure. */
export function sameTagHtml(label, where = "") {
  if (!label) return "";
  return `<span class="lt-same" title="${escapeHtml(`This GPP lineup holds exactly the men of ${label}${where ? ` (${where})` : ""}`)}">same as ${escapeHtml(label)}</span>`;
}

/**
 * Per starred man: how many of the lineups hold him (0 included, never left out). `starred`: [{ key, id, name }] (`key` as the lineups' men are keyed, `id` what opens his card); `lineups`: a list of lists
 * of keys, the lineups the screen is showing (before the player filter). A man twice in `starred` counts once. Name order. Pure.
 */
export function starCounts(starred, lineups) {
  const sets = (lineups ?? []).map((ids) => new Set((ids ?? []).map(String)));
  const seen = new Set();
  const out = [];
  for (const s of starred ?? []) {
    const key = String(s?.key ?? "");
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push({
      key,
      id: s.id ?? key,
      name: s.name ?? key,
      count: sets.filter((set) => set.has(key)).length,
      total: sets.length,
    });
  }
  return out.sort((a, b) => String(a.name).localeCompare(String(b.name)));
}

/** The strip above the cards: every starred man lit, "in N of M lineups"; "in 0" in red for a man in none. "" with nobody starred or no lineups. His name opens his card (data-card-id). Pure. */
export function starStripHtml(counts) {
  if (!counts?.length || !counts[0].total) return "";
  const chip = (r) => {
    const title = r.count
      ? `${r.name} is in ${r.count} of ${r.total} lineups`
      : `${r.name} is starred and is in none of these lineups`;
    return `<span class="stc${r.count ? "" : " zero"}" data-card-id="${escapeHtml(String(r.id))}" title="${escapeHtml(title)}"><i>★</i><button type="button" class="pn player-name">${escapeHtml(r.name)}</button><em>${r.count ? `in ${r.count} of ${r.total} lineup${r.total === 1 ? "" : "s"}` : "in 0"}</em></span>`;
  };
  return `<div class="lt-stars">${counts.map(chip).join("")}</div>`;
}

/** A pull status answer as the page can use it: { known, lastMs, lightChanged }. `known` is false on the public site (no pull there) and for an answer that says nothing about a last pull. Pure. */
export function pullFactsOf(status) {
  if (!status || status.site) return { known: false, lastMs: null, lightChanged: false };
  const lastMs = Number.isFinite(status.last?.atMs) ? status.last.atMs : null;
  return {
    known: lastMs !== null,
    lastMs,
    lightChanged: status.light?.state === "changed" && (status.light.changes?.length ?? 0) > 0,
  };
}

const etClock = (ms) =>
  new Date(ms).toLocaleTimeString("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" });

/**
 * Whether a build shows an older pull's figures: { text, title } or null. `builtMs`: when the build was made; `facts`: pullFactsOf's. Stale when the data was pulled again after the build,
 * or when TwoGun's light check names a change since the last pull. Nothing is said when the build's time or the pull status is unknown (the header's own tag says the status is unknown). Pure.
 */
export function buildStale({ builtMs, facts }) {
  if (!facts?.known || !Number.isFinite(builtMs)) return null;
  const text = "Built on the earlier pull";
  if (facts.lastMs > builtMs)
    return {
      text,
      title: `The data was pulled again at ${etClock(facts.lastMs)} ET, after this build was made; its cards show the earlier pull's figures`,
    };
  if (facts.lightChanged)
    return {
      text,
      title: "TwoGun has updated since the last pull; this build's cards show the figures of the pull it was made on",
    };
  return null;
}

/** The note on a build's header, "" when the build is current or nothing is known. Pure. */
export function staleNoteHtml(args) {
  const s = buildStale(args);
  return s ? `<span class="lt-bp" title="${escapeHtml(s.title)}">${escapeHtml(s.text)}</span>` : "";
}
