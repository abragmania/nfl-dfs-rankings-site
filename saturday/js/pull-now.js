// The header's Pull now button (Adam 11-06, copied from NBA 179cfd9 and a26ec65, app half): one press runs the unattended cycle on the
// computer the app runs on (server/pullnow/route.js). Says "Pulling..." until the sources are read, whether the press started the run or the scheduled cycle
// did; then the page reads its board again. In the app it can be pressed at any time: a press during a run joins it or gets a fresh read after it. Beside it,
// NBA's freshness tag (NBA b430e7c board/pull-now.js freshnessOf; ARCHIVE.md "Monday 11-23 complaints" item 3): green when current, amber or red when not,
// the reason its hover; the button's outline turns amber or red with it. A source that was not read is named in amber beside the time; red is a pull that read nothing.
// The tag is the header's one clock. In the app it says when the sources were last read, never how the save or the publish after it went (the foot of the
// panel); on the public site, when the published data was read (site-src/site-pull.js `data`), never when it was published. One rule (updateIsOld) turns
// both red on a game day. On the site the button starts the cloud pull (D71).
import { getPullStatus, postPullNow } from "./api.js?v=720f2a34fe";
import { localStamp, escapeHtml } from "./format.js?v=720f2a34fe";
import { store } from "./state.js?v=720f2a34fe";
import { postedOf, postedClock } from "./posted.js?v=720f2a34fe";
import { pullPanelHtml, tagButtonHtml, wirePanel } from "./pull-panel.js?v=720f2a34fe";
import { rememberPull, forgetPull } from "./pull-known.js?v=720f2a34fe"; // NBA parity batch 8: the Lineups build headers read the last pull's time and the light check
import { NEW_VERSION, isTyping, pageCode } from "./page-code.js?v=720f2a34fe";
import { PULL_FINISHED_EVENT } from "./log-tab.js?v=720f2a34fe"; // Adam 12-14: the event the Log tab reloads on

export const POLL_IDLE_MS = 30_000;
export const POLL_RUNNING_MS = 2_000; // the new numbers go on screen this soon after the read

// NBA's rule (freshnessOf): the age limits bite only from 2 hours before the slate's first kickoff on (NBA: first tip); 30 to 60 minutes is amber, over 60 red.
export const FRESH_WINDOW_MS = 2 * 3_600_000;
export const FRESH_AMBER_MS = 30 * 60_000;
export const FRESH_RED_MS = 60 * 60_000;
const FRESH_REASON_MAX = 60;

/** The earliest kickoff among `games` as an instant (the stored kickoffUtc, as stamps.js lockStamp reads it; D30), or null when none can be read. Pure. */
export function firstKickoffMsOf(games) {
  const t = (Array.isArray(games) ? games : []).map((g) => Date.parse(g?.kickoffUtc)).filter(Number.isFinite);
  return t.length ? Math.min(...t) : null;
}

/** The latest kickoff among `games` as an instant, or null when none can be read. Pure. */
export function lastKickoffMsOf(games) {
  const t = kickoffsOf(games);
  return t.length ? Math.max(...t) : null;
}

// Red past 4 hours since the last update, from 4 hours before a game day's first kickoff until its last one; the rest of the week an old age is only said.
export const OLD_MS = 4 * 3_600_000;
export const GAME_DAY_LEAD_MS = 4 * 3_600_000;

/** Every readable kickoff among `games` as instants (a slate's game or a listed Showdown: its stored kickoffUtc, else its Eastern stamp with its offset). Pure. */
export function kickoffsOf(games) {
  return (Array.isArray(games) ? games : [])
    .map((g) => Date.parse(g?.kickoffUtc ?? g?.kickoffEt))
    .filter(Number.isFinite);
}

const ET_DATE = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" });
/** True from 4 hours before the first kickoff of an Eastern day until that day's last kickoff. Pure. */
export function onGameDay(kickoffsMs, nowMs) {
  const days = new Map();
  for (const k of kickoffsMs ?? []) {
    const day = ET_DATE.format(new Date(k));
    days.set(day, [...(days.get(day) ?? []), k]);
  }
  return [...days.values()].some((d) => nowMs >= Math.min(...d) - GAME_DAY_LEAD_MS && nowMs <= Math.max(...d));
}

/** The one rule for an update too old to trust, for the app and the site alike: more than 4 hours since it, on a game day. Pure. */
export const updateIsOld = ({ atMs, nowMs, kickoffsMs }) => nowMs - atMs > OLD_MS && onGameDay(kickoffsMs, nowMs);

/** How long, as words: "3 min", "1 h 20 min", from two days on "2 days". Pure. */
export function spanWords(ms) {
  const m = Math.floor(Math.max(0, ms) / 60_000);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60),
    r = m % 60;
  if (h >= 48) return `${Math.floor(h / 24)} days`;
  return `${h} h${r ? ` ${r} min` : ""}`;
}

/** An age as words: "just now", "3 min ago", "1 h 20 min ago" (NBA's ageWords). Pure. */
export const ageWords = (ms) => (ms < 60_000 ? "just now" : `${spanWords(ms)} ago`);

const ET_CLOCK = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  weekday: "short",
  month: "numeric",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});
/** "Tue 12:04 PM" in Eastern time, with the date ("Tue 12/8 12:04 PM") once the weekday alone could mean another week. Pure. */
export function dayClock(ms, nowMs) {
  const p = Object.fromEntries(ET_CLOCK.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  const date = nowMs - ms >= 6 * 24 * 3_600_000 ? `${p.month}/${p.day} ` : "";
  return `${p.weekday} ${date}${p.hour}:${p.minute} ${p.dayPeriod}`;
}

const shortReason = (t) => {
  const x = String(t ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\.+$/, "");
  const c = x.charAt(0).toUpperCase() + x.slice(1);
  return c.length > FRESH_REASON_MAX ? `${c.slice(0, FRESH_REASON_MAX - 1).trimEnd()}…` : c;
};

function stampOf(ms, withDay) {
  const t = localStamp(new Date(ms).toISOString());
  return t ? `${withDay ? `${t.monthDay} ` : ""}${t.clock}` : "an unknown time";
}

const IDLE = Object.freeze({ label: "Pull now", disabled: false, site: false });
const plainWords = (t) =>
  String(t ?? "no reason given")
    .replace(/\s+/g, " ")
    .trim();

/** The site's tag: the published data's own read time. Red by updateIsOld; green while under 4 hours old; older on another day, plain (level "old"). Pure. */
function siteView(status, { nowMs, kickoffsMs }) {
  const { atMs, publishedMs } = status.data;
  const published = Number.isFinite(publishedMs) ? `Published ${dayClock(publishedMs, nowMs)} ET` : null;
  const say = (level, info, ...why) => ({
    ...IDLE,
    info,
    title: [...why, published].filter(Boolean).join(". "),
    level,
  });
  const partial = status.last?.result === "partial";
  if (status.last && status.last.result !== "ok" && !partial) {
    const reason = plainWords(status.last.reason);
    return say("red", `Pull had a problem: ${shortReason(reason)}`, `Pull had a problem: ${reason}`);
  }
  if (!Number.isFinite(atMs)) return say("unk", "Data time unknown", "The site does not say when its data was read");
  // The time is the oldest read of the live sources (injuries, news), not when the projections were posted.
  const when = `Injuries and news as of ${dayClock(atMs, nowMs)} (${ageWords(nowMs - atMs)})`;
  const note = "A check that finds nothing new does not publish, so the data may have been checked since";
  if (updateIsOld({ atMs, nowMs, kickoffsMs }))
    return say("red", `Old: data is from ${spanWords(nowMs - atMs)} ago`, `${when}: over 4 hours, on a game day`, note);
  if (partial) {
    const missed = shortReason(missedWords(status.last.sources));
    return {
      ...say("amber", `Injuries and news as of ${dayClock(atMs, nowMs)} · ${missed}`, when, missed),
      tail: ` · ${missed}`,
    };
  }
  return say(nowMs - atMs > OLD_MS ? "old" : "green", when, when, note);
}

/** The sources a pull did not read, in the tag's few words: "TwoGun: 11:52 AM copy, new read failed", or their names when there are several. Pure. */
export function missedWords(sources) {
  const missed = (sources ?? []).filter((s) => s && s.ok === false && !s.due); // due: he has not filed yet, or its games have kicked off
  if (!missed.length) return "a source was not read";
  if (missed.length > 1) return `${missed.map((s) => s.name).join(", ")}: new read failed`;
  return `${missed[0].name}: ${missed[0].asOf ? `${missed[0].asOf} copy, ` : ""}new read failed`;
}

/**
 * The words for a status answer: { label, disabled, info, title, site, level }. level (NBA's freshness tag): "green" | "amber" | "red" for a known last update,
 * "busy" while one runs, "unk" when the status or the last update is unknown. The time shown is when the sources were last read (status.full; a status without
 * that field reads its last pull). Red, in this order: the last pull read nothing, the read is over 60 min old from 2 hours before the slate's first kickoff
 * until its last, or over 4 hours old on a game day (updateIsOld). Amber: a source was not read (last.result "partial", named beside the time), TwoGun has
 * changed since, or 30 to 60 min old in that 2-hour window; green otherwise. The save and the publish are never here, they are at the foot of the panel.
 * With `posted` (posted.js postedOf the board on screen) the words are when its projections were posted instead of when the sources were read: withPosted.
 * clock: { nowMs, firstKickoffMs, lastKickoffMs (the slate on screen; null: no limit), kickoffsMs (the slate's and the listed Showdowns') }. Pure.
 */
export function pullView(status, { posted = null, nowMs = Date.now(), ...clock } = {}) {
  return withPosted(readView(status, { nowMs, ...clock }), posted, nowMs);
}

const NEWER = "newer ones ready";
/** The one freshness line: "Projections posted 3:05 PM, newer ones ready". A pull that failed, is running or is too old keeps its own words; newer projections are
 *  still named after a red one. Pure. */
function withPosted(v, posted, nowMs) {
  if (!posted || v.level === "busy") return v;
  const newer = posted.newer || v.newer;
  if (v.level === "red") return posted.newer ? { ...v, info: `${v.info} · newer projections ready` } : v;
  const said = `Projections posted ${posted.stamp}`;
  return {
    ...v,
    info: `Projections posted ${postedClock(posted.stamp, nowMs)}${newer ? `, ${NEWER}` : (v.tail ?? "")}`,
    title: [newer ? `${said}. TwoGun has newer ones up: press Pull now` : said, v.info, v.title]
      .filter(Boolean)
      .join(". "),
    level: newer ? "amber" : v.level,
  };
}

function readView(status, { nowMs, firstKickoffMs = null, lastKickoffMs = null, kickoffsMs = [] }) {
  if (status?.running) {
    const onSite = status.running.by === "press"; // the site's own run (site-src/site-pull.js) takes one press at a time
    const by = status.running.by === "cycle" ? "The scheduled update is running." : "A pull is running.";
    return {
      label: "Pulling…",
      disabled: onSite,
      info: "Pulling…",
      title: onSite ? by : `${by} A press now reads again right after it.`,
      site: false,
      level: "busy",
    };
  }
  if (status?.data) return siteView(status, { nowMs, kickoffsMs });
  const last = status?.last;
  const idle = IDLE;
  const fullMs = status && "full" in status ? (status.full?.atMs ?? null) : (last?.atMs ?? null);
  const fullWords =
    fullMs === null
      ? "No full update is on record"
      : `Last full update ${stampOf(fullMs, true)} ET (${ageWords(nowMs - fullMs)})`;
  if (!last)
    return {
      ...idle,
      info: "Last update unknown",
      title: status?.lastWhy ?? "Runs the TwoGun pulls, a refresh, the save and the site publish.",
      level: "unk",
    };
  const RESULT = { ok: "ok", partial: "a source was not read" };
  const detail = `Last pull ${stampOf(last.atMs, true)} ET (${ageWords(nowMs - last.atMs)}): ${RESULT[last.result] ?? "problems"}`;
  const mk = (level, info, why) => ({
    ...idle,
    info,
    title: [why, detail, fullWords].filter(Boolean).join(". "),
    level,
  });
  const partial = last.result === "partial";
  if (last.result !== "ok" && !partial)
    return mk(
      "red",
      `Pull had a problem: ${shortReason(last.reason ?? "no reason given")}`,
      last.reason ? `Pull had a problem: ${plainWords(last.reason)}` : null,
    );
  if (fullMs === null) return mk("unk", "Last full update unknown", null);
  const age = Math.max(0, nowMs - fullMs),
    ageW = ageWords(age);
  const inWindow =
    Number.isFinite(firstKickoffMs) &&
    nowMs >= firstKickoffMs - FRESH_WINDOW_MS &&
    !(Number.isFinite(lastKickoffMs) && nowMs > lastKickoffMs);
  if (inWindow && age > FRESH_RED_MS)
    return mk(
      "red",
      `Stale: updated ${ageW}`,
      "More than 60 minutes since the last full update, and the first kickoff is within 2 hours or past",
    );
  if (updateIsOld({ atMs: fullMs, nowMs, kickoffsMs }))
    return mk("red", `Stale: updated ${ageW}`, "More than 4 hours since the last full update, on a game day");
  if (partial)
    return {
      ...mk(
        "amber",
        `Updated ${dayClock(fullMs, nowMs)} · ${shortReason(missedWords(last.sources))}`,
        plainWords(last.reason),
      ),
      tail: ` · ${shortReason(missedWords(last.sources))}`,
    };
  const light = status?.light; // NBA parity batch 9 (NBA freshnessOf): the light check naming a change since the pull is amber, after red and before the age amber
  if (light?.state === "changed" && light.changes?.length)
    return {
      ...mk(
        "amber",
        LIGHT_AMBER,
        `TwoGun updated since your pull: ${light.changes.map((c) => `${c.source} ${c.text}`).join(", ")}`,
      ),
      newer: light.changes.some((c) => c.text === "new board"),
      tail: ", newer ownership ready",
    };
  if (inWindow && age >= FRESH_AMBER_MS)
    return {
      ...mk(
        "amber",
        `Updated ${ageW}: press Pull now`,
        "30 to 60 minutes since the last full update, and the first kickoff is within 2 hours or past",
      ),
      tail: `, checked ${ageW}`,
    };
  return mk("green", `Updated ${dayClock(fullMs, nowMs)} (${ageW})`, lightTitle(light));
}

export const LIGHT_AMBER = "TwoGun updated since your pull: press Pull now";
/** The green tag's hover words for the light check: "no change" only when every part was read; unknown is said as unknown, never as no change. Pure. */
export function lightTitle(light) {
  if (light?.state === "same") return "The light check sees no change at TwoGun since";
  if (light?.state === "unknown")
    return "The light check could not tell whether TwoGun changed (open the status for why)";
  return null;
}

/** The status shape for a press that failed or was refused: the reason on the hover, the button free again. Pure. */
export function pressFailedView(answer, error) {
  if (answer?.state === "busy") return pullView({ running: { by: answer.by } });
  if (error)
    return {
      label: "Pull now",
      disabled: false,
      info: "Pull unknown",
      title: `The request did not get an answer (${error.message}); whether the pull started is not known, check the status before pressing again.`,
      site: false,
      level: "unk",
    };
  const reason = answer?.reason ?? answer?.error?.message ?? "no reason given";
  return {
    label: "Pull now",
    disabled: false,
    info: `Pull ${answer?.state === "unknown" ? "unknown" : "problems"}`,
    title: reason,
    site: false,
    level: answer?.state === "unknown" ? "unk" : "red",
  };
}

/** The tag's markup beside the button: NBA's dot and words; "" with nothing to say. Pure. */
export function pullTagHtml(v) {
  if (!v.info) return "";
  // A tablet's header shows the short words (look.css): the age and "Injuries and news as of" give way there.
  const words = escapeHtml(v.info)
    .replace(/^Projections posted /, '<span class="pn-full">$&</span><span class="pn-short">Posted </span>')
    .replace(/^Injuries and news as of /, '<span class="pn-full">$&</span><span class="pn-short">News </span>')
    .replace(/ \((?:just now|[^()]* ago)\)$/, '<span class="pn-full">$&</span>');
  return `<i class="pndot"></i><span class="pntext">${words}</span>`;
}

let listedGames = [];
const redraws = []; // one per wired header
/** app-showdown.js names the listed Showdown games here as it reads the list, so both headers' tags know every game day. */
export function setListedGames(games) {
  listedGames = Array.isArray(games) ? games : [];
  for (const redraw of redraws) redraw();
}

/** A box as a redraw's new copy of it can be found: by its id, else by its data attributes; null when it has neither. Pure. */
function boxSelector(el) {
  if (el.id) return `[id=${JSON.stringify(el.id)}]`;
  const data = [...(el.attributes ?? [])].filter((a) => a.name.startsWith("data-"));
  return data.length
    ? `${el.tagName.toLowerCase()}${data.map((a) => `[${a.name}=${JSON.stringify(a.value)}]`).join("")}`
    : null;
}

/** After a redraw took `el` out while he was in it: his text and cursor go into the new copy, which still saves when he leaves it. */
export function carryBox(el, doc = globalThis.document) {
  if (el.isConnected !== false) return;
  const selector = boxSelector(el);
  const found = selector ? doc.querySelectorAll(selector) : [];
  if (found.length !== 1 || (doc.activeElement && doc.activeElement !== doc.body)) return; // the table's own editor carries its box itself (typed-edit.js)
  const [box] = found;
  if (box.value !== el.value) {
    box.value = el.value;
    let told = false;
    box.addEventListener("change", () => (told = true), { once: true });
    // Text put in by a script fires no change of its own when he leaves the box.
    box.addEventListener("blur", () => told || box.dispatchEvent(new Event("change", { bubbles: true })), {
      once: true,
    });
  }
  box.focus({ preventScroll: true });
  try {
    box.setSelectionRange(el.selectionStart, el.selectionEnd);
  } catch {
    // a number box has no cursor place to set
  }
}

/** Runs `fn` now, or, while he is in a box, when he leaves it or `quietMs` after his last key, so a redraw never takes a half-typed number away and never waits long. */
export function whenNotTyping(fn, doc = globalThis.document, quietMs = 5000) {
  const el = doc?.activeElement;
  if (!isTyping(doc)) return void fn();
  let timer = null;
  const go = () => {
    clearTimeout(timer);
    el.removeEventListener("blur", go);
    el.removeEventListener("input", wait);
    return fn();
  };
  const wait = () => {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      await go();
      carryBox(el, doc);
    }, quietMs);
  };
  el.addEventListener("blur", go);
  el.addEventListener("input", wait);
  wait();
}

/**
 * Wires the button. els: { btn, infoEl }. api: { getStatus, post, now, slateGames() (the games on screen) } (the real ones unless a test injects); panel: { kind, key() } for the
 * detail panel the tag opens (NBA parity batch 9, ./pull-panel.js). Returns { refresh, redraw (the board on screen changed), stop }.
 */
export function wirePullNow(
  { btn, infoEl },
  {
    getStatus = getPullStatus,
    post = postPullNow,
    setTimer = setTimeout,
    clearTimer = clearTimeout,
    now = Date.now,
    slateGames = () => store.get().board?.games,
    shownBoard = () => store.get().board,
    onNewBoard = () => {},
    code = pageCode,
    panel: panelOpts = { kind: "classic", key: () => null },
  } = {},
) {
  if (!btn) return { refresh: async () => {}, redraw() {}, stop() {} };
  let timer = null,
    pressing = false,
    stopped = false,
    lastView = null,
    lastStatus = null,
    lastError = null,
    wasRunning = false,
    seenRead = null, // { key, id }: the read last seen for the game on screen (key null on classic)
    seenNew = "", // the copies the light check last named as having a newer board up
    drawnFor = null; // the kickoffs and the posting the tag on screen was judged by; null while it shows something other than a read status
  const panel = wirePanel(infoEl, { onToggle: () => lastView && paint(lastView) });
  // The drop-down's own Pull now presses the row's button, so both run the one pull.
  infoEl?.parentElement?.addEventListener?.("click", (e) => {
    if (e.target?.closest?.("[data-pn-pull]")) btn.click();
  });
  // A tap on the header's dot-only copy opens the drop-down of whichever status is on screen (each header's wiring answers only for its own).
  infoEl
    ?.closest?.(".top")
    ?.querySelector?.(".pn-mini")
    ?.addEventListener?.("click", () => {
      if (infoEl.offsetParent === null) return;
      infoEl.querySelector?.("[data-pn-toggle]")?.click();
    });
  const paint = (view) => {
    lastView = view;
    const v = code.waiting() ? { ...view, info: NEW_VERSION, title: NEW_VERSION } : view; // a new version waits for him to finish what he is in
    btn.textContent = v.label;
    btn.disabled = v.disabled;
    btn.title = v.title;
    btn.classList.toggle("site-app-only", v.site);
    btn.classList.toggle("fa", v.level === "amber");
    btn.classList.toggle("fr", v.level === "red");
    if (!infoEl) return;
    if (!v.info || v.site) panel.close();
    infoEl.innerHTML = tagButtonHtml(pullTagHtml(v), { open: panel.isOpen() });
    infoEl.title = v.title;
    for (const l of ["green", "amber", "red", "busy", "unk"]) infoEl.classList.toggle(`f${l}`, v.level === l);
    // The header's dot-only copy (shown on a phone on its side, where the full status is behind the swipe) follows the status on screen.
    const mini = infoEl.closest?.(".top")?.querySelector?.(".pn-mini");
    if (mini && (infoEl.offsetParent !== null || !mini.dataset.level)) {
      mini.dataset.level = v.level ?? "";
      mini.title = v.title ?? "";
    }
    infoEl.classList.toggle("pn-tag", Boolean(v.info));
    panel.draw(
      v.info && !v.site
        ? pullPanelHtml(lastStatus, { kind: panelOpts.kind, key: panelOpts.key?.() ?? null, error: lastError }) +
            // shown only on a phone on its side, where the row's own Pull now is behind the swipe (rules repo 1:41 AM 12-25)
            `<button type="button" class="pn-inpull" data-pn-pull${v.disabled ? " disabled" : ""}>${escapeHtml(v.label)}</button>`
        : null,
    );
  };
  const clock = () => ({
    nowMs: now(),
    posted: postedOf(shownBoard()),
    firstKickoffMs: firstKickoffMsOf(slateGames()),
    lastKickoffMs: lastKickoffMsOf(slateGames()),
    kickoffsMs: [...kickoffsOf(store.get().board?.games), ...kickoffsOf(slateGames()), ...kickoffsOf(listedGames)],
  });
  const judgedBy = (c) => `${c.kickoffsMs.join()}/${c.posted?.stamp ?? ""}/${c.posted?.newer ?? ""}`;
  // The status usually arrives before the board and the Showdown list: the tag is judged again the moment their kickoffs are known, not at the next poll.
  const redraw = () => {
    if (drawnFor === null || pressing || stopped) return;
    const c = clock(),
      key = judgedBy(c);
    if (key === drawnFor) return;
    drawnFor = key;
    paint(pullView(lastStatus, c));
  };
  store.subscribe(redraw);
  redraws.push(redraw);
  const refresh = async () => {
    clearTimer(timer);
    let v;
    drawnFor = null;
    try {
      lastStatus = await getStatus();
      lastError = null;
      code.look(lastStatus);
      const c = clock();
      v = pullView(lastStatus, c);
      drawnFor = judgedBy(c);
      rememberPull(panelOpts.kind, lastStatus);
      // A board or ownership newer than the copy just seen: the page re-reads its board once, so the stale banner appears without a reload.
      const light = lastStatus?.light;
      const newer = (light?.changes ?? []).map((x) => `${x.source} ${x.text}`).join();
      if (newer && newer !== seenNew) onNewBoard();
      if (newer || light?.state === "same") seenNew = newer;
    } catch (e) {
      forgetPull(panelOpts.kind);
      lastError = e.message;
      v = {
        label: "Pull now",
        disabled: pressing,
        info: "Pull status unknown",
        title: `The pull status could not be read (${e.message})`,
        site: false,
        level: "unk",
      };
    }
    if (pressing) v = { ...v, label: "Pulling…", disabled: true, info: "Pulling…", level: "busy" };
    noteRead();
    paint(v);
    if (!stopped && !v.site) timer = setTimer(refresh, v.level === "busy" ? POLL_RUNNING_MS : POLL_IDLE_MS);
  };
  /** The moment a read ends its new numbers go on screen by themselves (rules repo 1:35 PM 12-27), a run that began and ended between two looks included. */
  const noteRead = () => {
    if (lastError !== null) return; // not known: the next answer tells
    const key = panelOpts.key?.() ?? null,
      id = lastStatus?.read?.id ?? null,
      running = Boolean(lastStatus?.running);
    const sameGame = seenRead !== null && seenRead.key === key;
    const ended = sameGame && ((id !== null && id !== seenRead.id) || (wasRunning && !running));
    seenRead = { key, id };
    wasRunning = running;
    if (!ended) return;
    whenNotTyping(onNewBoard);
    if (typeof window !== "undefined" && typeof window.dispatchEvent === "function")
      window.dispatchEvent(new CustomEvent(PULL_FINISHED_EVENT)); // Adam 12-14: the Log tab reloads after a pull finishes (log-tab.js)
  };
  btn.addEventListener("click", async () => {
    if (btn.disabled || pressing) return;
    pressing = true;
    drawnFor = null;
    paint({
      label: "Pulling…",
      disabled: true,
      info: "Pulling…",
      title: "A pull is running.",
      site: false,
      level: "busy",
    });
    let answer = null,
      error = null;
    try {
      answer = await post();
    } catch (e) {
      error = e;
    } // never retried: an unclear end is "unknown" (the route says it)
    pressing = false;
    if (answer?.state === "busy") return paint(pressFailedView(answer));
    if (error || !answer?.ok)
      paint(pressFailedView(answer, error)); // an answer that never came is "unknown", not "problems"
    else {
      wasRunning = true; // a read that ends before the next look is still one that ended
      await refresh();
    }
  });
  // A page that comes back into view asks at once: the app then makes a timed pull that is due (server/pullnow/auto-pull.js) without waiting for the next look.
  const doc = globalThis.document;
  const onShown = () => {
    if (doc.visibilityState === "visible" && !pressing) refresh();
  };
  doc?.addEventListener?.("visibilitychange", onShown);
  refresh();
  return {
    refresh,
    redraw,
    stop() {
      stopped = true;
      clearTimer(timer);
      doc?.removeEventListener?.("visibilitychange", onShown);
    },
  };
}
