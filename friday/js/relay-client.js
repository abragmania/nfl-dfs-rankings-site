// The browser's side of the pull relay, for both public sites to copy: one file, no imports.
//   const relay = createRelay("https://<the relay's address>");
//   await relay.startPull("nba")                      { ok, run, joined, since } ; run is null until GitHub shows it: then readRun("nba", { since })
//   await relay.readRun("nba", { id } or { since })   { ok, run: { id, state, result, steps, upload, ... } } or { ok, run: null, start: "waiting" | "failed" | "lost" }
//   await relay.sendUpload("nba", file)               a named device: as startPull, with path. Any other: { ok, unnamed: true, kept: true, run: null, why }, and there is no run to
//                                                     follow: show why. NFL's kind is given: sendUpload("nfl", file, { kind: "main" })
//   relay.noteVisit("nba", { pulled: false })         returns at once and never throws
// Every answer has ok. When the relay gave none in time: { ok: false, code: "relay_silent", why, mayHaveStarted }. With mayHaveStarted true, ask readRun with `since` (a minute
// before the press, since this device's clock is not GitHub's) before starting anything another way, or one press could make two runs.

/** The browser key both sites keep the device's id under: they share one address, so one device has one id. */
export const DEVICE_KEY = "dfs-device";
const LIMIT_MS = 8_000;
const FILE_MAX = 5 * 1024 * 1024; // the largest file either site's relay takes; each site's own limit is checked by the relay
const DEVICE = /^[0-9a-f]{32}$/;

/** 128 random bits as 32 hex characters: the id is what proves a device is the one Adam named, so it must not be guessable. */
const newDevice = () =>
  [...globalThis.crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");

/** Phone, tablet or computer. An iPad calls itself a Mac, but a Mac has no touch screen. Pure. */
export function deviceKind({ userAgent = "", maxTouchPoints = 0 } = {}) {
  if (/iPad|Tablet/i.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1)) return "tablet";
  if (/Android/.test(userAgent)) return /Mobile/.test(userAgent) ? "phone" : "tablet";
  return /iPhone|iPod|Mobile/.test(userAgent) ? "phone" : "computer";
}

/** The browser's plain name. The order matters: most name Chrome or Safari as well as themselves. Pure. */
export function browserName(userAgent = "") {
  const names = [
    [/Edg(e|A|iOS)?\//, "Edge"],
    [/OPR\/|Opera|OPiOS\//, "Opera"],
    [/SamsungBrowser\//, "Samsung Internet"],
    [/Firefox\/|FxiOS\//, "Firefox"],
    [/Chrome\/|CriOS\//, "Chrome"],
    [/Safari\//, "Safari"],
  ];
  return names.find(([re]) => re.test(userAgent))?.[1] ?? "Other";
}

/** address: the relay's own, with no path. The rest is for tests: storage (the browser's own when left out), fetchImpl, nav, limitMs. */
export function createRelay(address, { storage, fetchImpl, nav = globalThis.navigator, limitMs = LIMIT_MS } = {}) {
  const base = `${String(address).replace(/\/+$/, "")}/v1`;
  const send = fetchImpl ?? ((...a) => globalThis.fetch(...a));
  let device = null;

  /** This browser's id: the kept one, or a new one, used from memory when the browser keeps nothing. */
  function deviceId() {
    if (device) return device;
    try {
      const store = storage ?? globalThis.localStorage;
      const kept = store.getItem(DEVICE_KEY);
      device = DEVICE.test(kept ?? "") ? kept : newDevice();
      if (device !== kept) store.setItem(DEVICE_KEY, device);
    } catch {
      device ??= newDevice(); // storage is refused (a private window): this page's own id serves until it closes
    }
    return device;
  }

  const post = (body, extra = {}) => ({
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    ...extra,
  });

  /** One request, answered within limitMs. starts: whether a request with no answer may have begun a run. Never throws. */
  async function ask(path, init, { starts = false } = {}) {
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), limitMs);
    try {
      const r = await send(`${base}${path}`, { cache: "no-store", credentials: "omit", ...init, signal: stop.signal });
      const answer = await r.json();
      if (typeof answer?.ok === "boolean") return answer;
    } catch {
      /* no answer, not in time, or not the relay's: all three are the one result below */
    } finally {
      clearTimeout(timer);
    }
    return { ok: false, code: "relay_silent", why: "The pull relay did not answer.", mayHaveStarted: starts };
  }

  return {
    startPull: (app) => ask("/pull", post({ app, device: deviceId() }), { starts: true }),

    readRun(app, { id, since } = {}) {
      const query = new URLSearchParams(id != null ? { app, id } : { app, since });
      return ask(`/run?${query}`, { method: "GET" });
    },

    async sendUpload(app, file, { kind = "salary" } = {}) {
      if (file.size > FILE_MAX)
        return { ok: false, code: "too_big", why: "Not saved: the file is over 5 MB.", saved: false };
      let text;
      try {
        text = new TextDecoder("utf-8", { ignoreBOM: true }).decode(await file.arrayBuffer());
      } catch {
        return { ok: false, code: "unreadable", why: "Not saved: the browser could not read the file.", saved: false };
      }
      return ask("/upload", post({ app, kind, name: file.name, text, device: deviceId() }), { starts: true });
    },

    noteVisit(app, { pulled = false } = {}) {
      try {
        const visit = {
          app,
          device: deviceId(),
          kind: deviceKind(nav),
          browser: browserName(nav?.userAgent),
          pulled: Boolean(pulled),
        };
        void ask("/visit", post(visit, { keepalive: true })); // the page has nothing to do with the answer, and ask never throws
      } catch {
        /* a visit that cannot be noted must not touch the page */
      }
    },
  };
}
