// The page's side of the builds kept on the server (NBA parity batch 11, rules repo 1:17 PM 11-29; NBA's lineups-panel.js readBuildsFor and sendBuild): per slate
// id, the kept builds as the server last answered them with this page's own changes laid on top, the one read, and the writes sent one at a time in order.
// The classic Lineups tab (classic-kept-builds.js) and the Showdown one (showdown/lineups-store.js) both use it. The rules are kept-builds-core.js's.
//   - Until a read is answered the list is unknown ("reading"), never "none"; a failed read says so ("failed"), is tried again on a timer (code review of
//     batch 11, finding 3), and the page still sends its own builds.
//   - A change shows at once on the page, then is sent. A build whose write has not been answered, or that the server did not keep (refused as older, or
//     failed), stays on the page marked "not kept on the server" with the reason until the page is closed (finding 1): a Build press never appears to make
//     nothing. A discard or remove another window raced reads the slate again.
//   - A read answered while this page still has writes on their way is not taken; the slate is read again after the last one answers (finding 4).
//   - Builds the server's file held but could not use are counted with why (finding 2, G62).
//   - The site's stand-in, and the app in sample mode, answer keptInBrowser: `backend` is then "browser" and the caller keeps its builds as it did before.
import { getKeptBuilds, postKeptBuilds } from "./api.js?v=3ea885b55c";
import { mergeRead, applyDiscard, applyRemove, droppedWords, NO_BUILD, GONE_BUILD } from "./kept-builds-core.js?v=3ea885b55c";

export const READING_WORDS = "Reading the recently generated lineups kept on the server.";
export const readFailedWords = (why) =>
  `Could not read the recently generated lineups kept on the server (${why}); builds made earlier may be missing here. The page tries again.`;
export const notKeptWords = (why) =>
  `Not kept on the server: ${why} The build stays on this page until the page is closed.`;
export const replacedWords = (copy) =>
  `The recently generated lineups kept for this slate could not be read, so a new file was started; the old file is kept at ${copy}.`;
const REREAD = new Set([NO_BUILD, GONE_BUILD]); // a discard or remove of a build another window removed or replaced: read what is kept
const RETRY_MS = 5000;

const messageOf = (answer, fallback) =>
  String(answer?.error?.message ?? fallback)
    .replace(/\s+/g, " ")
    .slice(0, 300);
const sentence = (t) => (/[.!?]$/.test(t) ? t : `${t}.`);
const networkAnswer = (e) => ({
  ok: false,
  error: { code: "NETWORK", message: `could not reach the server: ${e.message}` },
});

// `ctx` is one client's state: {get, post, retryMs, slates: Map(id -> slot), listeners: Set}.
function slotOf(ctx, id) {
  if (!ctx.slates.has(id))
    ctx.slates.set(id, {
      backend: "unknown",
      error: null,
      note: "",
      list: [],
      pending: new Set(),
      notKept: new Set(),
      waiting: [],
      queue: Promise.resolve(),
      queued: 0,
      reading: null,
      readAfter: false,
      retries: 0,
      dropped: 0,
      droppedWhy: [],
      keptAside: null,
    });
  return ctx.slates.get(id);
}
const notify = (ctx, id) => {
  for (const fn of [...ctx.listeners]) fn(id);
};
/** The server's list taken, with this page's builds still on their way or not kept laid in front. */
const take = (s, builds) => {
  s.list = mergeRead(s.list, builds, new Set([...s.pending, ...s.notKept]));
};
/** What the server's answer says of builds its file could not use. */
function takeDropped(s, answer) {
  if (Number.isInteger(answer?.dropped)) {
    s.dropped = answer.dropped;
    s.droppedWhy = Array.isArray(answer.droppedWhy) ? answer.droppedWhy : [];
  }
  if (answer?.keptAside) s.keptAside = answer.keptAside;
}

/** What one write's answer does to the slot. */
function takeAnswer(ctx, id, s, putId, answer) {
  s.queued -= 1;
  if (putId) s.pending.delete(putId);
  if (answer?.ok !== false && Array.isArray(answer?.builds)) {
    if (putId) s.notKept.delete(putId);
    s.note = answer.replaced?.copy ? replacedWords(answer.replaced.copy) : "";
    takeDropped(s, answer);
    if (s.queued === 0) take(s, answer.builds); // a later write still on its way answers with the newer list
  } else if (putId) {
    s.notKept.add(putId); // finding 1: refused (older, removed) or failed, the page keeps its build on screen and says why
    s.note = notKeptWords(sentence(messageOf(answer, "no answer")));
  } else if (REREAD.has(answer?.error?.code)) {
    s.note = messageOf(answer, "another window changed these builds");
    s.readAfter = true;
  } else {
    s.note = `A change to the recently generated lineups was not kept on the server (${messageOf(answer, "no answer")}).`;
  }
  if (s.queued === 0 && s.readAfter) {
    s.readAfter = false;
    s.reading = null;
    read(ctx, id);
  } // finding 4: read again once nothing of this page is on its way
  notify(ctx, id);
  return answer;
}

/** Sends one write behind the slate's earlier ones; resolves to its answer. */
function sendNow(ctx, id, body) {
  const s = slotOf(ctx, id);
  const putId = body.put?.id ?? null;
  s.queued += 1;
  const run = s.queue.then(() => ctx.post({ slate: id, ...body })).then((answer) => answer, networkAnswer);
  s.queue = run.then(() => undefined);
  return run.then((answer) => takeAnswer(ctx, id, s, putId, answer));
}

/** A failed read tried again after a wait that grows to a minute (finding 3); a page never shows it as empty meanwhile. */
function retryLater(ctx, id, s) {
  const wait = ctx.retryMs * Math.min(2 ** s.retries, 12);
  s.retries += 1;
  const t = setTimeout(() => read(ctx, id), wait);
  t?.unref?.();
}

/** What a read's answer does to the slot. */
function takeRead(ctx, id, s, answer) {
  if (answer?.keptInBrowser === true) {
    s.backend = "browser";
  } else if (answer?.ok !== false && Array.isArray(answer?.builds)) {
    s.backend = "server";
    s.error = null;
    s.retries = 0;
    takeDropped(s, answer);
    if (s.queued > 0)
      s.readAfter = true; // finding 4: this list may be from before a write of this page; read again after the last one answers
    else take(s, answer.builds);
  } else {
    if (s.backend !== "server") s.backend = "failed"; // a re-read that fails after a good one keeps the list it has
    s.error = messageOf(answer, "no answer");
    s.reading = null;
    retryLater(ctx, id, s);
  }
  if (s.backend !== "browser") for (const w of s.waiting.splice(0)) sendNow(ctx, id, w.body);
  notify(ctx, id);
  return s;
}

/** Reads the slate's builds once (again after a failure, or when a refused write asks): resolves to the slot. */
function read(ctx, id) {
  const s = slotOf(ctx, id);
  if (s.reading) return s.reading;
  s.reading = Promise.resolve()
    .then(() => ctx.get(id))
    .then((answer) => answer, networkAnswer)
    .then((answer) => takeRead(ctx, id, s, answer));
  return s.reading;
}

/** One change: shown on the page's list at once, then sent (held until the first read says where builds live). Returns the slot. */
function change(ctx, id, body, extra = {}) {
  const s = slotOf(ctx, id);
  const store = { builds: s.list, gone: [] };
  if (body.put)
    s.list = [body.put, ...s.list.filter((b) => b.mode !== body.put.mode && b.id !== body.put.id)]; // the page's build replaces its mode's on screen, whatever the clocks
  else {
    const done = body.discard
      ? applyDiscard(store, body.discard.id, body.discard.index)
      : body.remove
        ? applyRemove(store, body.remove)
        : null;
    if (done?.store) s.list = done.store.builds;
  }
  if (s.backend === "browser") return s;
  if (body.put) s.pending.add(body.put.id);
  if (s.backend === "unknown") s.waiting.push({ body, ...extra });
  else sendNow(ctx, id, body);
  notify(ctx, id);
  return s;
}

/** Copies a browser's old builds up one build a request (finding 6: two large builds never pass the body cap together), one after another: resolves to
 *  {ok, report} with the reports joined; ok false when any request failed (the caller then asks again next load; the server keeps no second copy). */
async function copyUp(ctx, id, builds) {
  const report = { kept: [], already: [], gone: [], older: [], unusable: [] };
  let ok = true;
  for (const b of builds) {
    const answer = await sendNow(ctx, id, { copyUp: [b] });
    if (answer?.ok === false) {
      ok = false;
      continue;
    }
    for (const k of Object.keys(report)) report[k].push(...(answer?.report?.[k] ?? []));
  }
  return { ok, report };
}

/** "reading", "failed" or "" (known): what a page shows instead of "none". */
function blocking(ctx, id) {
  const s = slotOf(ctx, id);
  return s.backend === "unknown" ? "reading" : s.backend === "failed" && !s.list.length ? "failed" : "";
}

/** The sentence for the slate: reading, a failed read, a refused or failed write, a replaced file, builds the file could not use; "" with none. */
function words(ctx, id) {
  const s = slotOf(ctx, id);
  const state = s.backend === "unknown" ? READING_WORDS : s.backend === "failed" ? readFailedWords(s.error) : "";
  return [state, s.note, droppedWords(s.dropped, s.droppedWhy, s.keptAside)].filter(Boolean).join(" ");
}

/** The one client of a page (classic and Showdown each make theirs). `get` and `post` are api.js's (a test passes its own, and `retryMs`). */
export function createKeptBuilds({ get = getKeptBuilds, post = postKeptBuilds, retryMs = RETRY_MS } = {}) {
  const ctx = { get, post, retryMs, slates: new Map(), listeners: new Set() };
  return {
    read: (id) => read(ctx, id),
    slot: (id) => slotOf(ctx, id),
    change: (id, body, extra) => change(ctx, id, body, extra),
    copyUp: (id, builds) => copyUp(ctx, id, builds),
    onChange(fn) {
      ctx.listeners.add(fn);
      return () => ctx.listeners.delete(fn);
    },
    blocking: (id) => blocking(ctx, id),
    words: (id) => words(ctx, id),
    /** Whether the build is on the page but not kept on the server (finding 1: its header says so). */
    notKept: (id, buildId) => slotOf(ctx, id).notKept.has(buildId),
    /** Only what is said of builds the server's file could not use (finding 2), or "". */
    droppedText: (id) => {
      const s = slotOf(ctx, id);
      return droppedWords(s.dropped, s.droppedWhy, s.keptAside);
    },
    /** Test hook: forget every slate. */
    reset: () => ctx.slates.clear(),
  };
}
