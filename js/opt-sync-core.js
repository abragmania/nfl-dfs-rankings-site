// The pure half of keeping the Optimizer's settings on the app (upgrade job D; the page half is opt-sync.js, the app's store server/opt-settings/store.js).
// A scope is one slate or one Showdown game of the loaded week:
//   classic:<season>-w<week>|<slate>  the browser memory's slate entry (memory.js: filters, sort, the GPP and Cash lineups with their locks and excludes, and
//                                     the settings: counts, caps, rules, team and game limits, stacks), plus lineup.js's Max % and Min % boxes and Cash's Want list of that slate
//   showdown:<game key>               showdown/optimizer-state.js's settings of the game (both tabs: locks, excludes, team limits, Min/Max %) and the memory's game entry
// The app's copy wins once it has moved on from the stamp this browser last saw, per scope. No DOM, no network, no storage: each function is handed what it reads.

// The browser keys this reads and writes, each the one its owner defines (memory.js MEMORY_KEY, lineup.js STORAGE_KEY, showdown/optimizer-state.js
// STORAGE_KEY); tests/opt-sync.test.mjs holds them equal to those.
export const MEMORY_KEY = "nfldfs.memory.v1";
export const BUILDER_KEY = "nfldfs.lineupBuilder.v1";
export const SHOWDOWN_KEY = "nfldfs.sdOptimizer.v1";
export const SYNC_KEY = "nfldfs.optSync.v1"; // {v, scopes: {key: {stamp, hash, sent?}}}: the app's stamp of each scope this browser last saw, what it held then, and the fingerprints of writes not yet answered
export const BOX_TEXT_MAX = 20; // server/opt-settings/store.js: a Min % or Max % box's text
export const ID_MAX = 40;

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const pad2 = (n) => String(n).padStart(2, "0");

/** JSON with every object's keys sorted, so the same settings always give the same text whatever order they were written in. */
export function canonicalJson(v) {
  if (Array.isArray(v)) return `[${v.map((x) => (x === undefined ? "null" : canonicalJson(x))).join(",")}]`;
  if (isObject(v))
    return `{${Object.keys(v)
      .filter((k) => v[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonicalJson(v[k])}`)
      .join(",")}}`;
  return JSON.stringify(v ?? null);
}

/** A short fingerprint of a scope's data (FNV-1a over its canonical JSON, with the length). */
export function dataHash(data) {
  const text = canonicalJson(data);
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `${text.length.toString(36)}-${h.toString(36)}`;
}

/** The scope key prefixes of a week: the classic memory key's week is unpadded (memory.js classicMemoryKey), a Showdown key's is two digits. */
export function weekPrefixes(season, week) {
  return { classic: `${season}-w${Number(week)}|`, showdown: `${season}-w${pad2(week)}-` };
}

/** A box map ({id: typed text}) as the app keeps it: only string texts of BOX_TEXT_MAX characters or fewer, under ids of ID_MAX or fewer. */
function boxMap(raw) {
  if (!isObject(raw)) return null;
  const out = {};
  for (const [id, text] of Object.entries(raw))
    if (id.length <= ID_MAX && typeof text === "string" && text.length <= BOX_TEXT_MAX) out[id] = text;
  return Object.keys(out).length ? out : null;
}

/**
 * Every scope of the week the browser holds: {key: data}. `stores` is the three parsed browser values {memory, builder, sd} (each an object, {} when missing).
 * A classic scope exists for each slate the memory has an entry for; a Showdown scope for each game of the week either store has. Pure.
 */
export function localScopes(stores, season, week, showdownWeeks = []) {
  // season and week are null when no main slate is loaded: then only the listed Showdown weeks' games count
  const cPre = week === null ? null : weekPrefixes(season, week).classic;
  const sPres = (week === null ? showdownWeeks : [{ season, week }, ...showdownWeeks]).map(
    (w) => weekPrefixes(w.season, w.week).showdown,
  );
  const out = {};
  const slates = isObject(stores.memory?.classic?.slates) ? stores.memory.classic.slates : {};
  for (const [mk, entry] of Object.entries(slates)) {
    if (cPre === null || !mk.startsWith(cPre) || !isObject(entry)) continue;
    const slate = mk.slice(cPre.length);
    const data = { memory: entry };
    const max = boxMap(stores.builder?.playerMax?.[slate]);
    const min = boxMap(stores.builder?.playerMin?.[slate]);
    const want = stores.builder?.cash?.want?.[slate];
    if (max) data.playerMax = max;
    if (min) data.playerMin = min;
    if (Array.isArray(want) && want.length)
      data.want = [...new Set(want.map(String))].filter((id) => id.length <= ID_MAX);
    out[`classic:${mk}`] = data;
  }
  const games = isObject(stores.memory?.showdown?.games) ? stores.memory.showdown.games : {};
  const sd = isObject(stores.sd) ? stores.sd : {};
  for (const key of new Set([...Object.keys(games), ...Object.keys(sd)])) {
    if (!sPres.some((p) => key.startsWith(p))) continue;
    const data = {};
    if (isObject(sd[key])) data.state = sd[key];
    if (isObject(games[key])) data.memory = games[key];
    if (Object.keys(data).length) out[`showdown:${key}`] = data;
  }
  return out;
}

/**
 * Puts one scope's data (the app's copy, which won) into the three parsed browser values, replacing that slate's or game's sections whole: a section the
 * app's copy lacks is removed here too. Mutates `stores`; returns it. Pure apart from that.
 */
export function applyScope(stores, key, data) {
  const memory = stores.memory;
  if (key.startsWith("classic:")) {
    const mk = key.slice("classic:".length);
    const slate = mk.slice(mk.indexOf("|") + 1);
    memory.classic = isObject(memory.classic) ? memory.classic : {};
    memory.classic.slates = isObject(memory.classic.slates) ? memory.classic.slates : {};
    if (isObject(data.memory)) memory.classic.slates[mk] = data.memory;
    else delete memory.classic.slates[mk];
    const b = stores.builder;
    for (const name of ["playerMax", "playerMin"]) {
      b[name] = isObject(b[name]) ? b[name] : {};
      if (isObject(data[name])) b[name][slate] = data[name];
      else delete b[name][slate];
    }
    b.cash = isObject(b.cash) ? b.cash : {};
    b.cash.want = isObject(b.cash.want) ? b.cash.want : {};
    if (Array.isArray(data.want)) b.cash.want[slate] = data.want;
    else delete b.cash.want[slate];
    return stores;
  }
  const game = key.slice("showdown:".length);
  memory.showdown = isObject(memory.showdown) ? memory.showdown : {};
  memory.showdown.games = isObject(memory.showdown.games) ? memory.showdown.games : {};
  if (isObject(data.memory)) memory.showdown.games[game] = data.memory;
  else delete memory.showdown.games[game];
  if (isObject(data.state)) stores.sd[game] = data.state;
  else delete stores.sd[game];
  return stores;
}

// The pages' starting values that are not blank, as their owners define them (lineup-memory-sync.js defaultSettings, showdown/optimizer-state.js
// defaultModeState). Copied, since this file loads before any page module; tests/opt-sync.test.mjs holds the owners' fresh values to "untouched".
const CLASSIC_DEFAULTS = {
  count: "5",
  minUnique: "1",
  rules: { noSameTeamRbs: true, noSameGameRbs: true, noDstVsOwnPlayers: true },
  cashCount: "5",
};
// The stacks' fresh value (public/js/showdown/optimizer-state.js defaultStacks): without it every new page's N box "1" read as a choice and was sent.
const SHOWDOWN_STACK_DEFAULTS = {
  cptQb: { on: false, n: "1" },
  flexQb: { on: false, n: "1" },
  bringBack: { on: false, n: "1" },
  rbs: false,
};
// rules: each tab's group limits and if-then rules (optimizer-state.js defaultModeState), none until he adds one.
const SHOWDOWN_CASH_DEFAULTS = { count: "5", maxPerTeam: "5", stacks: SHOWDOWN_STACK_DEFAULTS, rules: [] };
const SHOWDOWN_GPP_DEFAULTS = {
  ...SHOWDOWN_CASH_DEFAULTS,
  minUnique: "1",
  objective: "proj",
  gppWithin: "16",
  gppCopies: "3",
};

/** True when `v` holds something other than its default `d`; with no default, anything but null, "", false and containers of only those. */
function differs(v, d) {
  if (v === undefined || v === null) return false;
  if (isObject(v)) return Object.keys(v).some((k) => differs(v[k], d?.[k]));
  if (d !== undefined) return canonicalJson(v) !== canonicalJson(d);
  if (Array.isArray(v)) return v.some((x) => differs(x));
  return v !== "" && v !== false;
}

/**
 * True when a scope's data holds no hand-made choice: no filled slot, lock, exclude, NO, include, Min or Max box, Want entry or team limit, and no setting
 * off its default. What a page only looks at (filters, sorts, the GPP or Cash tab) is no choice. Pure.
 */
export function isUntouched(data) {
  const memory = data?.memory ?? {};
  // The slate-wide stack numbers an older page saved are no longer read (lineup-memory.js), so they are no choice either.
  const { exp, countsV, stackOwn, stackOwnOrMore, stackOpp, stackOppOrMore, ...settings } = memory.settings ?? {};
  const { mode, countsV: stateCountsV, gpp, cash, ...state } = data?.state ?? {};
  return !(
    differs(settings, CLASSIC_DEFAULTS) ||
    differs([memory.lineups, memory.lineup, memory.lineupCash, data?.playerMax, data?.playerMin, data?.want]) ||
    differs(state) ||
    differs(gpp, SHOWDOWN_GPP_DEFAULTS) ||
    differs(cash, SHOWDOWN_CASH_DEFAULTS)
  );
}

/**
 * The merge rule, per scope. `local` is {key: data}; `records` the sync key's {key: {stamp, hash}}: the app's stamp this browser last saw and what it held
 * then; `server` is {key: {stamp, data}}. This browser's copy is sent only when the app's has not moved on since it was seen; otherwise the app's is newer
 * and goes into the browser, and a change made here meanwhile is named in `lost`. Two exceptions, so a blank never wins: an untouched copy this browser never
 * synced is not sent, and an untouched app copy gives way to a touched one that was never synced or has a change not yet sent. A blank the browser did sync
 * and then changed is a clearing by hand, and one it holds unchanged gives way to the app's newer clearing. Returns {apply: {key: entry},
 * push: {key: {base, data}} (base: the app's stamp the change was made on, 0 for none), same: [keys equal on both], lost: [keys]}. Pure.
 */
export function planMerge(local, records, server) {
  const apply = {};
  const push = {};
  const same = [];
  const lost = [];
  for (const key of new Set([...Object.keys(local ?? {}), ...Object.keys(server ?? {})])) {
    const mine = local?.[key];
    const theirs = server?.[key];
    const rec = records?.[key];
    const synced = isObject(rec) && Number.isFinite(rec.stamp);
    const touched = mine !== undefined && !isUntouched(mine);
    if (!theirs) {
      if (synced || touched) push[key] = { base: 0, data: mine };
      continue;
    }
    if (!mine) {
      apply[key] = theirs;
      continue;
    }
    const hash = dataHash(mine);
    const changed = synced && rec.hash !== hash;
    if (hash === dataHash(theirs.data)) same.push(key);
    // the app holds a write of this browser's own whose answer never came back: not another device's news, so what the browser holds now (a Clear) goes on top
    else if (rec?.sent?.includes(dataHash(theirs.data))) push[key] = { base: theirs.stamp, data: mine };
    else if (changed && rec.stamp === theirs.stamp) push[key] = { base: theirs.stamp, data: mine };
    else if (touched && (!synced || changed) && isUntouched(theirs.data))
      push[key] = { base: theirs.stamp, data: mine };
    else {
      apply[key] = theirs;
      if (changed || (!synced && touched)) lost.push(key);
    }
  }
  return { apply, push, same, lost };
}

/**
 * The public site's published scopes that may go into this browser: one it holds no copy of or never synced, and one published since the publish its record
 * names (stamps are milliseconds that only move forward, per slate or game). The same publish, or an older file still in a cache, is left out, so what was
 * built on this device stays. Pure.
 */
export function newerPublished(local, records, published) {
  return Object.fromEntries(
    Object.entries(published).filter(([key, entry]) => {
      const stamp = records?.[key]?.stamp;
      return !local?.[key] || !Number.isFinite(stamp) || entry.stamp > stamp;
    }),
  );
}

/**
 * The scopes changed since the app last confirmed them: {key: {stamp, base, data}}, base the app's stamp last seen (0 for none), stamp now or one past
 * base so it always moves forward. An untouched scope with no record and no write in `onWire` was never a choice and is not sent. Pure.
 */
export function changedScopes(scopes, records, now, onWire = new Set()) {
  const out = {};
  for (const [key, data] of Object.entries(scopes)) {
    const rec = records?.[key];
    // with a write still unanswered the app may hold that one, so even a return to the confirmed data is sent
    if (isObject(rec) && !rec.sent && rec.hash === dataHash(data)) continue;
    if (!isObject(rec) && !onWire.has(key) && isUntouched(data)) continue;
    const base = isObject(rec) && Number.isFinite(rec.stamp) ? rec.stamp : 0;
    out[key] = { stamp: Math.max(now, base + 1), base, data };
  }
  return out;
}

/**
 * Splits a write into request bodies a closing page can send with fetch keepalive (the browser allows about 64 KB in flight): one body when it fits,
 * else one scope a body. Pure.
 */
export function writeBodies(scopes, limit = 60000) {
  const whole = JSON.stringify({ scopes });
  if (whole.length <= limit) return [whole];
  return Object.entries(scopes).map(([key, entry]) => JSON.stringify({ scopes: { [key]: entry } }));
}

// ---------- the restart wait ----------

export const RESTART_WAIT_MS = 60000;
export const RESTART_TEXT = "App restarting, loading again…";

/** The wait before the next try after `attempt` failed tries (0 for the first): 0.5 s, doubling, at most 5 s; null when it would pass `limitMs` since the start. Pure. */
export function restartDelay(attempt, elapsedMs, limitMs = RESTART_WAIT_MS) {
  const delay = Math.min(500 * 2 ** attempt, 5000);
  return elapsedMs + delay > limitMs ? null : delay;
}

/** True when an answer means the app is not up yet: the request threw (`threw`), or it answered 503. */
export const isRestartAnswer = (answer, threw = false) =>
  threw || answer?.status === 503 || answer?.restarting === true;

/**
 * Asks until the app answers: `ask()` resolves the answer (or throws while the app is down). While it does not answer, `say(RESTART_TEXT)` is called once and
 * the tries go on with restartDelay's waits; after about a minute it gives up and resolves null, so the page loads as it would have. `say("")` is called when
 * it ends after having said the line. `sleep(ms)` and `now()` are handed in, so the wait is tested without a clock.
 */
export async function waitForApp({ ask, sleep, now, say = () => {}, limitMs = RESTART_WAIT_MS }) {
  const start = now();
  let said = false;
  for (let attempt = 0; ; attempt++) {
    let answer = null;
    let threw = false;
    try {
      answer = await ask();
    } catch (e) {
      threw = true;
    }
    if (!isRestartAnswer(answer, threw)) {
      if (said) say("");
      return answer;
    }
    const delay = restartDelay(attempt, now() - start, limitMs);
    if (delay === null) {
      if (said) say("");
      return null;
    }
    if (!said) {
      say(RESTART_TEXT);
      said = true;
    }
    await sleep(delay);
  }
}
