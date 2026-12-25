// Lineups saved on the public site (DECISIONS.md D69): kept only in the visitor's browser (this device), one
// localStorage entry per season, week and slate, never sent anywhere and never merged into the app's saved lineups
// (those stay baked and read-only). tools/publish.mjs copies this file to out/js/site-lineups.js.
//
// Browser storage can be missing, switched off or full, and reading it can throw: every access is guarded, a read
// that fails is "no device lineups", a write that fails is a plain refusal. `storage` is passed in (the page's
// localStorage, or a test double); null means unavailable.
//
// Saving follows POST /api/lineups (server/server.js handleLineupsPost, lineups/store.js buildLineupEntry): the
// route's own slot, name, mode, tag and slate checks and snapshot builder (server/lineups/validate.js, copied beside the engine)
// run on the published board, "Lineup N" for a blank name. A device lineup's id starts with "device-" and it carries
// device: true; site.css marks it "saved on this device" and gives it a Delete button by that id.
// A letter tag is unique among this device's lineups of the slate (releaseLineupTag, PROJECT.md Part 4 Entries, Adam
// 2026-10-17); the baked app lineups are read-only here (D69, D71), so their letters are never cleared.
import {
  validateLineupSlots,
  validateLineupName,
  validateLineupMode,
  validateLineupTag,
  validateLineupBuild,
  validateLineupLabel,
  validateMoveToTop,
  savedRoomError,
  LINEUPS_FULL,
  releaseLineupTag,
  findLineupSlate,
  buildLineupSnapshot,
  applyLineupPatch,
} from "../server/lineups/validate.js?v=8d6bcc3fb3";
import { DUPLICATE_CODE, findDuplicate, duplicateAfterEdit, duplicateMessage } from "../server/lineups/duplicate.js?v=8d6bcc3fb3";
import { checkSpotChange } from "../server/lineups/spots-core.js?v=8d6bcc3fb3"; // NBA parity batch 12: the route's own spot rules

/**
 * NBA parity batch 12 (rules repo 1:17 PM 11-29): POST /api/lineup-spots (or a Showdown game's .../lineups/spots) for the lineups of one storage list,
 * as server/lineups/spots-routes.js does it: the whole change or none, checked over this list and the app's baked lineups of the same slate or game
 * (`appLineups`, whose spots count, so a device lineup never takes one an app lineup holds). The baked lineups stay as published: a change naming one
 * is refused. Returns { status: "updated" } | { status: "refused" } (no storage, the write failed) | { code, error }.
 */
export function spotDeviceList(storage, key, appLineups, change) {
  if (!storage) return { status: "refused" };
  const app = Array.isArray(appLineups) ? appLineups : [];
  const appIds = new Set(app.map((l) => l.id));
  const named = Object.keys(change?.set ?? {}).filter((id) => appIds.has(id));
  if (named.length)
    return {
      code: "APP_LINEUP",
      error: "Only the lineups saved on this device take a spot here; the published lineups keep theirs.",
    };
  const device = readKey(storage, key);
  const out = checkSpotChange({ lineups: [...app, ...device], set: change?.set, expect: change?.expect });
  if (!out.lineups) return { code: out.code, error: out.errors.join(" ") };
  return writeKey(
    storage,
    key,
    out.lineups.filter((l) => !appIds.has(l.id)),
  )
    ? { status: "updated" }
    : { status: "refused" };
}

export const STORAGE_PREFIX = "nfldfs-site-lineups:";
export const DEVICE_ID_PREFIX = "device-";
export const STORAGE_UNAVAILABLE_MESSAGE =
  "This browser is not letting the site keep lineups (storage is switched off or full), so nothing was saved.";

/** The page's localStorage, or null when the browser refuses it (reading the property itself can throw). */
export function pageStorage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

function weekPart(season, week) {
  return `${season}-w${String(week).padStart(2, "0")}`;
}

/** The storage key for one season, week and slate ("main" or a second slate's key). */
export function storageKey(season, week, slateKey) {
  return `${STORAGE_PREFIX}${weekPart(season, week)}:${slateKey || "main"}`;
}

export function readKey(storage, key) {
  try {
    const raw = storage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed?.lineups) ? parsed.lineups.filter((l) => l && typeof l.id === "string") : [];
  } catch {
    return [];
  }
}

/** The week's storage keys, all slates; null when storage cannot be listed. */
export function weekKeys(storage, season, week) {
  const prefix = `${STORAGE_PREFIX}${weekPart(season, week)}:`;
  const keys = [];
  try {
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i);
      if (typeof k === "string" && k.startsWith(prefix)) keys.push(k);
    }
  } catch {
    return null;
  }
  return keys;
}

/** Every device lineup of the week, all slates. Empty when storage is unavailable or unreadable. */
export function readDeviceLineups(storage, season, week) {
  if (!storage) return [];
  const keys = weekKeys(storage, season, week);
  return keys ? keys.flatMap((k) => readKey(storage, k)) : [];
}

/** Writes one slate's list. Returns true, or false when the browser refused. */
export function writeKey(storage, key, lineups) {
  if (!storage) return false;
  try {
    if (lineups.length) storage.setItem(key, JSON.stringify({ lineups }));
    else storage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

/** Newest first by savedAt (lineups/store.js sortedNewestFirst). */
export function sortedNewestFirst(lineups) {
  return [...lineups].sort((a, b) => new Date(b.savedAt).getTime() - new Date(a.savedAt).getTime());
}

// lineups/store.js nextLineupName
export function nextLineupName(lineups) {
  const used = new Set(lineups.map((l) => l.name));
  let n = 1;
  while (used.has(`Lineup ${n}`)) n++;
  return `Lineup ${n}`;
}

export function makeDeviceId(existing) {
  const ids = new Set(existing.map((l) => l.id));
  for (;;) {
    const bytes = new Uint8Array(6);
    globalThis.crypto.getRandomValues(bytes);
    const id = DEVICE_ID_PREFIX + [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
    if (!ids.has(id)) return id;
  }
}

/**
 * Builds a device lineup from a POST /api/lineups body against the published board. `others`: every lineup the
 * visitor sees this week (baked and device), for the "Lineup N" name. Returns {error} or {entry, slateKey}.
 */
export function buildDeviceLineup(body, board, others = []) {
  body = body ?? {};
  const slotsResult = validateLineupSlots(body.slots);
  if (slotsResult.error) return { error: slotsResult.error };
  const nameResult = validateLineupName(body.name);
  if (nameResult.error) return { error: nameResult.error };
  const modeResult = validateLineupMode(body.mode);
  if (modeResult.error) return { error: modeResult.error };
  const tagResult = validateLineupTag(body.tag);
  if (tagResult.error) return { error: tagResult.error };
  const buildResult = validateLineupBuild(body.build); // ChatGPT wish g, Adam 2026-10-17
  if (buildResult.error) return { error: buildResult.error };
  const labelResult = validateLineupLabel(body.label); // upgrade C item L3
  if (labelResult.error) return { error: labelResult.error };
  // Upgrade C item O5: this device keeps at most 1,000 lineups a week, as the app's file does (the baked app lineups are not this device's).
  const full = savedRoomError((others ?? []).filter((l) => String(l?.id ?? "").startsWith(DEVICE_ID_PREFIX)).length);
  if (full) return { error: full, code: LINEUPS_FULL };
  const slateFound = findLineupSlate(body.slate, Array.isArray(board?.slates) ? board.slates : []);
  if (slateFound.error) return { error: slateFound.error };
  const { lineupSlate, lineupSecondSlate } = slateFound;
  const taken = appLetterHolder(tagResult.tag, lineupSlate, others);
  if (taken) return { error: letterTakenMessage(tagResult.tag, taken) };
  const rowById = new Map((board?.rows ?? []).map((r) => [String(r.id), r]));
  const snapshot = buildLineupSnapshot(slotsResult.slots, rowById, lineupSecondSlate);
  if (snapshot.error) return { error: snapshot.error };
  const dup = findDuplicate(snapshot.slots, modeResult.mode, lineupSlate, others);
  if (dup) return duplicateRefusal(dup);
  const trimmed = (nameResult.name ?? "").trim();
  const entry = {
    id: makeDeviceId(others),
    name: trimmed === "" ? nextLineupName(others) : trimmed,
    savedAt: new Date().toISOString(),
    slots: snapshot.slots,
    salaryUsed: snapshot.salaryUsed,
    totalProj: snapshot.totalProj,
    device: true,
  };
  if (typeof lineupSlate === "string" && lineupSlate !== "") entry.slate = lineupSlate;
  if (modeResult.mode !== undefined) entry.mode = modeResult.mode;
  if (typeof tagResult.tag === "string") entry.tag = tagResult.tag;
  if (buildResult.build) entry.build = buildResult.build;
  if (typeof labelResult.label === "string") entry.label = labelResult.label;
  return { entry, slateKey: typeof lineupSlate === "string" && lineupSlate !== "" ? lineupSlate : "main" };
}

/**
 * The app's baked lineup that already holds letter `tag` on `slate` ("main" when none), or null. A device lineup cannot take that letter: the app's lineups are read-only here, so the
 * letter could not be moved off them and two lineups would carry it (releaseLineupTag moves a letter among device lineups only). `others`: every lineup the visitor sees.
 */
export function appLetterHolder(tag, slate, others) {
  if (typeof tag !== "string" || tag === "") return null;
  return (
    (others ?? []).find(
      (l) =>
        l?.tag === tag && !String(l.id ?? "").startsWith(DEVICE_ID_PREFIX) && (l.slate || "main") === (slate || "main"),
    ) ?? null
  );
}

/** The refusal sentence for a letter an app lineup holds. */
export const letterTakenMessage = (tag, holder) =>
  `Letter ${tag} is on the app's lineup ${holder?.name ?? holder?.id}; pick another.`;

/** The patch a PUT /api/lineups/<id> body asks of device lineup `existing`, refusing what handleLineupUpdate refuses
 *  (PROJECT.md Part 4 Lineups). `others`: every lineup the visitor sees, for a blank name. {error} or {patch}. */
export function buildDevicePatch(body, board, existing, others = []) {
  body = body ?? {};
  const hasSlots = body.slots !== undefined;
  const hasSlate = body.slate !== undefined && body.slate !== null;
  // Adam 2026-10-17: a lineup's mode is fixed at save, no crossover; only a new lineup sets it.
  if (body.mode !== undefined)
    return { error: "mode is set when a lineup is saved; cash lineups stay cash and GPP lineups stay GPP" };
  if (
    body.name === undefined &&
    !hasSlots &&
    !hasSlate &&
    body.tag === undefined &&
    body.label === undefined &&
    body.moveToTop === undefined
  )
    return { error: "nothing to change" };
  const slotsResult = hasSlots ? validateLineupSlots(body.slots) : {};
  if (slotsResult.error) return { error: slotsResult.error };
  const nameResult = validateLineupName(body.name);
  if (nameResult.error) return { error: nameResult.error };
  const tagResult = validateLineupTag(body.tag);
  if (tagResult.error) return { error: tagResult.error };
  const labelResult = validateLineupLabel(body.label); // upgrade C item L3, as handleLineupUpdate
  if (labelResult.error) return { error: labelResult.error };
  const topResult = validateMoveToTop(body.moveToTop);
  if (topResult.error) return { error: topResult.error };
  const slates = Array.isArray(board?.slates) ? board.slates : [];
  const slateFound = findLineupSlate(body.slate, slates);
  if (slateFound.error) return { error: slateFound.error };
  // A9 (round 5), as server.js handleLineupUpdate: a lineup never changes slate. One saved on a slate is refused a PUT naming another (it would write that slate's men over it); one with no slate recorded is the
  // main slate's, listed on a second slate only when every man is in its games: a PUT from there is checked against that slate and does not move it; only a PUT naming "main" records the slate.
  const existingSlate = typeof existing.slate === "string" ? existing.slate : "";
  if (hasSlate && existingSlate !== "" && slateFound.lineupSlate !== existingSlate) {
    return {
      error: `This lineup belongs to the ${existingSlate} slate and cannot be changed from the ${slateFound.lineupSlate} slate; save the men as a new lineup instead.`,
    };
  }
  const patchSlate = existingSlate === "" && slateFound.lineupSlate !== "main" ? undefined : slateFound.lineupSlate;
  const taken = appLetterHolder(tagResult.tag, patchSlate || existingSlate, others);
  if (taken) return { error: letterTakenMessage(tagResult.tag, taken) };
  const rowById = new Map((board?.rows ?? []).map((r) => [String(r.id), r]));
  const patch = {};
  if (nameResult.name !== undefined) {
    const trimmed = nameResult.name.trim();
    patch.name = trimmed === "" ? nextLineupName(others.filter((l) => l.id !== existing.id)) : trimmed;
  }
  if (slotsResult.slots) {
    const check = hasSlate ? slateFound : findLineupSlate(existing.slate, slates);
    if (check.error)
      return {
        error: `This lineup was saved to the ${existing.slate} slate, which is not loaded this week, so it cannot be changed until it is.`,
      };
    const snapshot = buildLineupSnapshot(slotsResult.slots, rowById, check.lineupSecondSlate);
    if (snapshot.error) return { error: snapshot.error };
    Object.assign(patch, { slots: snapshot.slots, salaryUsed: snapshot.salaryUsed, totalProj: snapshot.totalProj });
  }
  if (typeof patchSlate === "string" && patchSlate !== "") patch.slate = patchSlate;
  if (tagResult.tag !== undefined) patch.tag = tagResult.tag; // null clears the letter
  if (labelResult.label !== undefined) patch.label = labelResult.label; // null clears the label; either removes the old letter (applyLineupPatch)
  if (topResult.moveToTop) patch.topAt = new Date().toISOString();
  const dup = duplicateAfterEdit(existing, patch.slots, patch.slate, others);
  if (dup) return duplicateRefusal(dup);
  return { patch };
}

/** Edits device lineup `id` in place as store.js updateLineup does (PROJECT.md Part 4 Lineups); a slate naming another
 *  list moves it (buildDevicePatch, the route's gate, no longer lets a PUT name another slate: this storage step keeps the move for data that still names one). {status: "updated", entry} | "missing" (not a device lineup) | "refused" (no storage, write failed). */
export function updateDeviceLineup(storage, season, week, id, patch) {
  if (!storage) return { status: "refused" };
  if (typeof id !== "string" || !id.startsWith(DEVICE_ID_PREFIX)) return { status: "missing" };
  const keys = weekKeys(storage, season, week);
  if (!keys) return { status: "refused" };
  for (const key of keys) {
    const list = readKey(storage, key);
    const idx = list.findIndex((l) => l.id === id);
    if (idx === -1) continue;
    const entry = applyLineupPatch(list[idx], patch); // validate.js: the one copy of the edit, shared with store.js updateLineup
    const destKey = typeof entry.slate === "string" && entry.slate !== "" ? storageKey(season, week, entry.slate) : key;
    if (destKey === key) {
      const next = [...list];
      next[idx] = entry;
      return writeKey(storage, key, releaseLineupTag(next, id)) ? { status: "updated", entry } : { status: "refused" };
    }
    const destBefore = readKey(storage, destKey); // 🔵 2026-10-17: captured so the undo restores the holder's letter
    if (!writeKey(storage, destKey, releaseLineupTag([entry, ...destBefore], id))) return { status: "refused" };
    if (
      writeKey(
        storage,
        key,
        list.filter((l) => l.id !== id),
      )
    )
      return { status: "updated", entry };
    writeKey(storage, destKey, destBefore); // undo the copy
    return { status: "refused" };
  }
  return { status: "missing" };
}

// The 409 of POST and PUT /api/lineups (Adam 2026-10-18: "One saved copy only"), among every lineup the visitor sees: the device's own
// and the app's baked ones (a device copy of a baked lineup is refused too, 2026-11-09). Cash and GPP stay separate (findDuplicate).
const duplicateRefusal = (dup) => ({ error: duplicateMessage(dup), code: DUPLICATE_CODE, duplicateOf: dup.id });

/** Adds `entry` to its slate's list (its letter, if any, leaves any other device lineup there in the same write).
 *  Returns true, or false when storage is unavailable or refused the write. */
export function saveDeviceLineup(storage, season, week, slateKey, entry) {
  if (!storage) return false;
  const key = storageKey(season, week, slateKey);
  return writeKey(storage, key, releaseLineupTag([entry, ...readKey(storage, key)], entry.id));
}

/**
 * Removes the device lineup `id` of the week. Returns "deleted", "missing" (no device lineup with that id, which
 * includes every baked app lineup) or "refused" (storage unavailable or the write failed).
 */
export function deleteDeviceLineup(storage, season, week, id) {
  if (!storage) return "refused";
  if (typeof id !== "string" || !id.startsWith(DEVICE_ID_PREFIX)) return "missing";
  const keys = weekKeys(storage, season, week);
  if (!keys) return "refused";
  for (const key of keys) {
    const list = readKey(storage, key);
    if (list.some((l) => l.id === id))
      return writeKey(
        storage,
        key,
        list.filter((l) => l.id !== id),
      )
        ? "deleted"
        : "refused";
  }
  return "missing";
}
