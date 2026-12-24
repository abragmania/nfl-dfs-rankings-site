// The recently generated builds kept on the server (NBA parity batch 11, rules repo 1:17 PM 11-29: "Builds and saved lineups kept on the server, not the
// browser"): the pure rules, shared by the server's store (server/lineups/builds-store.js, builds-routes.js) and the page (kept-builds.js, the classic and
// Showdown Lineups tabs). Pure and browser-safe: no imports, no I/O, no clock read.
//
// What is kept, NBA's way (its recent-builds.js keepRecent and the builds route): per slate (a classic slate of a week, or one Showdown game), the newest build
// of each mode, one GPP and one Cash. A build is one Build press: {id, mode, at, lineups: [{index, ...}], ...what the page draws it with}.
// Identity: a build is its id (the page's newBuildId: the time it was made in base 36 and four random characters); a lineup inside it is its `index`, its place
//   in the build as made, which never changes when other cards are discarded.
// Merge: the server applies one change at a time (put a new build, discard lineups of a build, remove a build, copy up the browser's old builds), each read and
//   written in one step, so two windows never write over each other's change. Which build is newer is the SERVER's clock alone (code review of batch 11,
//   finding 1): each build is stamped `keptAt` when it arrives and only that is compared; the browser's `at` is for display. A new build of a mode replaces
//   the one kept (the older id is remembered as gone); a put stamped before the kept one (the server's clock went back) is refused (NEWER_BUILD); a copy-up
//   never replaces a kept build. A discard names its lineups by index, so two windows discarding different cards both hold; a removed or replaced build is
//   never brought back by a late write or a copy-up (GONE_BUILD).
// Caps: one build per mode per slate, 500 lineups a build (classic's build limit since upgrade C item O5, Adam 2:48 PM 12-24), 20 men a lineup, 1.5 MB a build
// as JSON, 10 builds a copy-up, the last 200 gone ids.

export const KEPT_CAPS = Object.freeze({
  perMode: 1,
  lineups: 500,
  slots: 20,
  recordBytes: 1_500_000,
  idChars: 40,
  copyUp: 10,
  gone: 200,
});
export const BUILD_MODES = Object.freeze(["gpp", "cash"]);

export const NEWER_BUILD = "NEWER_BUILD";
export const NO_BUILD = "NO_BUILD";
export const GONE_BUILD = "GONE_BUILD";
export const BUILDS_READ_FAILED = "BUILDS_READ_FAILED"; // the file could not be opened now (busy, locked): unknown, the page tries again; never started again

/** The removed-build ids a damaged store file's text still holds (code review of batch 11, finding 6): the whole text parsed when it can be, else its first
 *  "gone": [...] list alone; only strings, the last 200; [] when none can be read. */
export function goneFromText(text) {
  const strings = (v) => (Array.isArray(v) ? v.filter((g) => typeof g === "string").slice(-KEPT_CAPS.gone) : []);
  try {
    const whole = JSON.parse(text);
    if (whole && typeof whole === "object" && !Array.isArray(whole)) return strings(whole.gone);
  } catch {
    /* damaged: try the list alone below */
  }
  const m = /"gone"\s*:\s*(\[[^\][]*\])/.exec(String(text));
  if (!m) return [];
  try {
    return strings(JSON.parse(m[1]));
  } catch {
    return [];
  }
}
export const BUILDS_UNREADABLE = "BUILDS_UNREADABLE";

const modeWord = (mode) => (mode === "cash" ? "Cash" : "GPP");
/** The refusal words, one copy (the server's 409 and the page's note say the same). */
export const REFUSAL_WORDS = Object.freeze({
  [NEWER_BUILD]: (mode) =>
    `A newer ${modeWord(mode)} build is already kept for this slate (made in another window), so this one was not kept; the page now shows the newer one.`,
  [NO_BUILD]: () =>
    "That build is no longer kept on the server (removed or replaced in another window); the page now shows what is kept.",
  [GONE_BUILD]: () => "That build was removed or replaced earlier, so it is not kept again.",
});

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const ID_RE = /^[A-Za-z0-9._-]{1,40}$/;
const SLATE_KEY_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/; // a second slate's key (D57), as server/entries/routes.js SLATE_KEY
const SHOWDOWN_KEY_RE = /^\d{4}-w(\d{2}|XX)-[A-Z]{2,3}[A-Z]{2,3}$/; // server/showdown/parse.js SHOWDOWN_KEY_RE (tests/kept-builds-core.test.mjs pins the two equal)
const CLASSIC_ID_RE = /^c-(\d{4})-w(\d{2})-([a-z0-9]+(?:-[a-z0-9]+)*)$/;

/** The slate id of a classic slate: "c-2026-w12-main", "c-2026-w12-<second slate key>"; null when the season, week or key cannot make one. */
export function classicSlateId(season, week, slateKey = "main") {
  const key = slateKey || "main";
  if (
    !/^\d{4}$/.test(String(season)) ||
    !/^\d{1,2}$/.test(String(week)) ||
    Number(week) < 1 ||
    !SLATE_KEY_RE.test(key) ||
    key.length > 40
  )
    return null;
  return `c-${season}-w${String(Number(week)).padStart(2, "0")}-${key}`;
}
/** The slate id of a Showdown game: "sd-2026-w11-PHIWAS"; null for a key that is not a Showdown key. */
export const showdownSlateId = (key) => (SHOWDOWN_KEY_RE.test(String(key ?? "")) ? `sd-${key}` : null);

/** What a slate id names: {kind: "classic", season, week, slateKey} or {kind: "showdown", key}, or {error}. */
export function readSlateId(id) {
  if (typeof id !== "string")
    return { error: "slate must be a slate id such as c-2026-w12-main or sd-2026-w11-PHIWAS" };
  const c = CLASSIC_ID_RE.exec(id);
  if (c && c[3].length <= 40) return { kind: "classic", season: Number(c[1]), week: Number(c[2]), slateKey: c[3] };
  if (id.startsWith("sd-") && SHOWDOWN_KEY_RE.test(id.slice(3))) return { kind: "showdown", key: id.slice(3) };
  return {
    error: `slate ${JSON.stringify(id.slice(0, 60))} is not a slate id such as c-2026-w12-main or sd-2026-w11-PHIWAS`,
  };
}

const timeOf = (b) => {
  const t = Date.parse(b?.at);
  return Number.isFinite(t) ? t : -Infinity;
}; // the browser's time: only to order one browser's own old builds (a copy-up)
const keptOf = (b) => {
  const t = Date.parse(b?.keptAt);
  return Number.isFinite(t) ? t : -Infinity;
}; // the server's arrival stamp: the one order between builds

/** One build checked at the boundary: {build} or {error}. `sizeOf` (the JSON length) is passed so a caller that has the text need not stringify twice. */
export function checkBuild(b, sizeOf = (v) => JSON.stringify(v).length) {
  if (!isObject(b)) return { error: "a build must be an object" };
  if (typeof b.id !== "string" || !ID_RE.test(b.id))
    return { error: `build id must be 1 to ${KEPT_CAPS.idChars} letters, digits, dots, dashes or underscores` };
  if (!BUILD_MODES.includes(b.mode)) return { error: "build mode must be gpp or cash" };
  if (typeof b.at !== "string" || !Number.isFinite(Date.parse(b.at)))
    return { error: "build at must be the time it was made (an ISO time)" };
  if (!Array.isArray(b.lineups) || b.lineups.length < 1 || b.lineups.length > KEPT_CAPS.lineups)
    return { error: `a build holds 1 to ${KEPT_CAPS.lineups} lineups` };
  const seen = new Set();
  for (const l of b.lineups) {
    if (!isObject(l) || !Number.isInteger(l.index) || l.index < 0 || seen.has(l.index))
      return { error: "every lineup of a build needs its own whole-number index" };
    seen.add(l.index);
    const men = Array.isArray(l.slots) ? l.slots : l.ids;
    if (!Array.isArray(men) || men.length < 1 || men.length > KEPT_CAPS.slots)
      return { error: `every lineup of a build holds 1 to ${KEPT_CAPS.slots} men` };
  }
  let size;
  try {
    size = sizeOf(b);
  } catch {
    return { error: "a build must be plain JSON" };
  }
  if (size > KEPT_CAPS.recordBytes) return { error: `a build is at most ${KEPT_CAPS.recordBytes} characters as JSON` };
  return { build: b };
}

/** The newest `perMode` builds of each mode by the server's stamp, newest first (an older file holding more reads as these only). */
export function newestPerMode(list) {
  const newest = [...list].sort((a, b) => keptOf(b) - keptOf(a));
  const seen = { gpp: 0, cash: 0 };
  return newest.filter((b) => BUILD_MODES.includes(b.mode) && ++seen[b.mode] <= KEPT_CAPS.perMode);
}

export const emptyStore = () => ({ builds: [], gone: [] });

/** A parsed store file made safe: {store, dropped, droppedWhy}. `dropped` counts the builds left out (one that failed checkBuild, with its reason, or one past
 *  the one-a-mode cap); never silent: the page says it (droppedWords) and the server keeps a copy of the file before a write would lose them. Throws nothing;
 *  a value that is not an object is the caller's unreadable file. */
export function cleanStore(raw) {
  const builds = Array.isArray(raw?.builds) ? raw.builds : [];
  const why = [];
  const good = builds.filter((b) => {
    const e = checkBuild(b).error;
    if (e) why.push(e);
    return !e;
  });
  const kept = newestPerMode(good);
  if (good.length > kept.length) why.push("more than one build of a mode");
  const gone = Array.isArray(raw?.gone) ? raw.gone.filter((g) => typeof g === "string").slice(-KEPT_CAPS.gone) : [];
  return { store: { builds: kept, gone }, dropped: builds.length - kept.length, droppedWhy: [...new Set(why)] };
}

/** The time a build's header shows (batch 11 review): the server's stamp for a kept build, so a fast browser clock never shows there; the browser's own time
 *  only for a build not kept yet, or not kept at all. */
export const shownTime = (b) => (typeof b?.keptAt === "string" && b.keptAt ? b.keptAt : b?.at);

/** What the Lineups tab says of builds the server's file held but could not use (G62), or "". `copy`: where the server kept the file before changing it. */
export function droppedWords(n, why, copy) {
  if (!n) return "";
  return `${n} kept build${n === 1 ? "" : "s"} in the server's file could not be used (${(why ?? []).join("; ") || "unknown reason"}) and ${n === 1 ? "is" : "are"} left out${copy ? `; the file was copied to ${copy} before it changed` : "; the file is copied aside before it changes"}.`;
}

const withGone = (gone, ids) => [...gone.filter((g) => !ids.includes(g)), ...ids].slice(-KEPT_CAPS.gone);

/** Puts one checked build, stamped `keptAt` = `nowIso` (the server's clock when it arrived; any stamp the browser sent is replaced): {store, outcome: "kept" |
 *  "updated"} or {code, message} (NEWER_BUILD, GONE_BUILD). The same id again is a retried write: it keeps its first stamp. The input store is never changed. */
export function applyPut(store, b, nowIso) {
  if (store.gone.includes(b.id)) return { code: GONE_BUILD, message: REFUSAL_WORDS[GONE_BUILD]() };
  const held = store.builds.find((x) => x.mode === b.mode);
  if (held && held.id === b.id)
    return {
      store: { ...store, builds: store.builds.map((x) => (x.id === b.id ? { ...b, keptAt: held.keptAt } : x)) },
      outcome: "updated",
    };
  const stamped = { ...b, keptAt: nowIso };
  if (held && keptOf(stamped) < keptOf(held)) return { code: NEWER_BUILD, message: REFUSAL_WORDS[NEWER_BUILD](b.mode) }; // the server's clock went back
  const builds = newestPerMode([stamped, ...store.builds.filter((x) => x.mode !== b.mode)]);
  return { store: { builds, gone: held ? withGone(store.gone, [held.id]) : store.gone }, outcome: "kept" };
}

/** Takes lineups out of a kept build by index: {store, outcome: "discarded" | "emptied", missing} (an index already gone is counted in `missing`, never an error:
 *  another window discarded it first) or {code: NO_BUILD}. A build left with no lineups goes, and its id is remembered as gone. */
export function applyDiscard(store, id, indexes) {
  const held = store.builds.find((x) => x.id === id);
  if (!held) return { code: NO_BUILD, message: REFUSAL_WORDS[NO_BUILD]() };
  const out = new Set(indexes);
  const lineups = held.lineups.filter((l) => !out.has(l.index));
  const missing = indexes.length - (held.lineups.length - lineups.length);
  if (!lineups.length)
    return {
      store: { builds: store.builds.filter((x) => x.id !== id), gone: withGone(store.gone, [id]) },
      outcome: "emptied",
      missing,
    };
  return {
    store: { ...store, builds: store.builds.map((x) => (x.id === id ? { ...held, lineups } : x)) },
    outcome: "discarded",
    missing,
  };
}

/** Removes a kept build: {store, outcome: "removed" | "already"}; a build not kept is "already" (another window removed it), its id remembered as gone either way. */
export function applyRemove(store, id) {
  const had = store.builds.some((x) => x.id === id);
  return {
    store: { builds: store.builds.filter((x) => x.id !== id), gone: withGone(store.gone, [id]) },
    outcome: had ? "removed" : "already",
  };
}

/**
 * The browser's old builds copied up (each page load until one copy-up is answered): {store, report: {kept, already, gone, older, unusable}}, each a list of ids
 * ({id, why} for unusable). A build the server already holds (same id) is "already", never a second copy; one removed or replaced before is "gone"; one of a
 * mode the server already keeps a build for is "older" (a copy-up never replaces a kept build); one that fails the boundary check is "unusable" with its
 * reason. Of one browser's own old builds of a mode, its newest (by its own `at`) goes first, so it is the one kept. Kept ones are stamped `nowIso`.
 */
export function applyCopyUp(store, list, nowIso) {
  const report = { kept: [], already: [], gone: [], older: [], unusable: [] };
  let work = store;
  const items = (Array.isArray(list) ? list : []).map((b) => ({ b, checked: checkBuild(b) }));
  items.sort((x, y) => timeOf(y.b) - timeOf(x.b));
  for (const { b, checked } of items) {
    if (checked.error) {
      report.unusable.push({ id: typeof b?.id === "string" ? b.id.slice(0, 40) : null, why: checked.error });
      continue;
    }
    if (work.builds.some((x) => x.id === b.id)) {
      report.already.push(b.id);
      continue;
    }
    if (work.gone.includes(b.id)) {
      report.gone.push(b.id);
      continue;
    }
    if (work.builds.some((x) => x.mode === b.mode)) {
      report.older.push(b.id);
      continue;
    }
    work = applyPut(work, b, nowIso).store;
    report.kept.push(b.id);
  }
  return { store: work, report };
}

/** A POST /api/builds body checked: {slate, op: "put", build} | {slate, op: "discard", id, indexes} | {slate, op: "remove", id} | {slate, op: "copyUp", builds}, or {error}. */
export function checkBuildsBody(body) {
  if (!isObject(body)) return { error: "the body must be a JSON object" };
  const extra = Object.keys(body).filter((k) => !["slate", "put", "discard", "remove", "copyUp"].includes(k));
  if (extra.length) return { error: `unknown field ${JSON.stringify(extra[0])}` };
  const slate = readSlateId(body.slate);
  if (slate.error) return { error: slate.error };
  const ops = ["put", "discard", "remove", "copyUp"].filter((k) => body[k] !== undefined);
  if (ops.length !== 1) return { error: "the body names exactly one of put, discard, remove or copyUp" };
  const op = ops[0];
  if (op === "put") {
    const c = checkBuild(body.put);
    return c.error ? { error: c.error } : { slate: body.slate, op, build: c.build };
  }
  if (op === "remove")
    return typeof body.remove === "string" && ID_RE.test(body.remove)
      ? { slate: body.slate, op, id: body.remove }
      : { error: "remove names a build id" };
  if (op === "discard") {
    const d = body.discard;
    if (!isObject(d) || typeof d.id !== "string" || !ID_RE.test(d.id)) return { error: "discard names a build id" };
    if (
      !Array.isArray(d.index) ||
      d.index.length < 1 ||
      d.index.length > KEPT_CAPS.lineups ||
      !d.index.every((i) => Number.isInteger(i) && i >= 0)
    )
      return { error: `discard names 1 to ${KEPT_CAPS.lineups} lineup indexes` };
    return { slate: body.slate, op, id: d.id, indexes: [...new Set(d.index)] };
  }
  if (!Array.isArray(body.copyUp) || body.copyUp.length < 1 || body.copyUp.length > KEPT_CAPS.copyUp)
    return { error: `copyUp is a list of 1 to ${KEPT_CAPS.copyUp} builds` };
  return { slate: body.slate, op, builds: body.copyUp };
}

/** The builds a page shows after a server answer: the server's, except that a build made on this page whose write has not been answered yet, or that the
 *  server did not keep (`keepIds`), stays on screen in place of the server's build of its mode (code review of batch 11, finding 1: a Build press never
 *  appears to make nothing). One build a mode. `local` and `server` are lists of builds, newest first. */
export function mergeRead(local, server, keepIds) {
  const have = new Set(server.map((b) => b.id));
  const mine = [];
  for (const b of local) if (keepIds.has(b.id) && !have.has(b.id) && !mine.some((m) => m.mode === b.mode)) mine.push(b);
  return [...mine, ...server.filter((b) => !mine.some((m) => m.mode === b.mode))];
}

/** The builds of a browser's old store that the server does not hold: what a copy-up sends (none when the server holds them all), the browser's newest first
 *  (sent one a request, so of two of one mode the newer arrives first and is the one kept). */
export const copyUpList = (local, serverIds, goneIds = []) =>
  (Array.isArray(local) ? local : [])
    .filter((b) => isObject(b) && !serverIds.has(b.id) && !goneIds.includes(b.id))
    .sort((a, b) => timeOf(b) - timeOf(a))
    .slice(0, KEPT_CAPS.copyUp);

/** The page's words for a copy-up's report: what was not taken, counted with why (G62); "" when everything was taken or was already there. */
export function copyUpWords(report) {
  const builds = (n) => `${n} build${n === 1 ? "" : "s"}`;
  const parts = [];
  const bad = report?.unusable?.length ?? 0,
    older = report?.older?.length ?? 0,
    gone = report?.gone?.length ?? 0;
  if (bad)
    parts.push(`${builds(bad)} could not be used (${[...new Set(report.unusable.map((u) => u.why))].join("; ")})`);
  if (older)
    parts.push(
      `${builds(older)} older than the build kept for ${older === 1 ? "its" : "their"} mode ${older === 1 ? "was" : "were"} not copied (one build a mode)`,
    );
  if (gone) parts.push(`${builds(gone)} removed or replaced earlier ${gone === 1 ? "was" : "were"} not copied again`);
  if (!parts.length) return "";
  return `Of the builds this browser kept before they moved to the server, ${parts.join("; ")}; this browser's own copy is left as it was.`;
}
