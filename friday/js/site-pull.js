// The public site's Pull now (rules repo order 11:49 AM 12-04, Adam's yes 11:54 AM 12-04; D71 amended; modelled on NBA's site-pull.js at 515b6b85): the header's button
// (classic and Showdown) starts the cloud job (.github/workflows/cloud-pull.yml on main, no inputs) through GitHub's API with a fine-grained key Adam pastes once
// (Actions read and write on abragmania/NFLDFSRankings), kept in this browser's localStorage only and sent only to api.github.com in a header, never in an address,
// never logged; "Forget key" removes it. It follows the run every 5 s for up to 15 minutes and says each stage in plain words. Whether the run published is judged
// by the site repo's baked/meta.json (public, read without the key) being newer than before the press, never by a step's conclusion. A newer publish is waited for
// until the site's own page serves it, then the page reloads (this site's data layer reads one meta per page load, site-fetch.js, so a reload is how new data comes
// in). A run that finished but published nothing says why from the step the workflow names "Site not published — <why>" (G62: nothing silent). The runner is
// called "cloud" in every sentence. The pure parts are tested in tests/site-pull.test.mjs.
// The two upload buttons run through the same press (uploadThroughCloud; ./site-upload.js has their steps): the file is checked and sent first, the job is started
// with its path, and its answer leads. Both Refresh buttons are the same press as Pull now (refreshThroughCloud): the job's cycle sends the app's own Refresh for the
// main slate and for each Showdown not kicked off. An upload's and a Refresh's words go to the page's status line, a pull's to the pull line.
// With the pull relay set (./relay-pull.js RELAY_ADDRESS) Pull now and Refresh go through it and ask for no key; the key and what is said of it above are then only for
// the uploads, and for a press the relay could not serve in a browser that still keeps one.
import { publishMeta } from "./site-fetch.js?v=16b5c3d8ff";
import { createRelayPull, siteRelay } from "./relay-pull.js?v=16b5c3d8ff";
import { CONTENTS_PERMISSION, randomTag, saidStore, sendUpload, uploadOutcome } from "./site-upload.js?v=16b5c3d8ff";
import { checkUpload } from "../server/slate/upload-check.js?v=16b5c3d8ff";

export const DATA_REPO = "abragmania/NFLDFSRankings";
export const SITE_REPO = "abragmania/nfl-dfs-rankings-site";
export const WORKFLOW = "cloud-pull.yml";
export const POLL_MS = 5_000,
  MAX_MS = 15 * 60_000;
export const FIND_AFTER_ERROR_MS = 60_000; // after a dispatch error that may still have started a run, how long the runs list is watched for it
export const POLL_ERRORS = 3; // GitHub errors in a row while following a run before the answer is "unknown"
export const PAGES_WAIT_MS = 2 * 60_000; // how long the site's own page is given to serve a new publish before the press stops waiting for it
export const STORE_KEY = "nfldfs.githubKey";
export const NOT_PUBLISHED = "Site not published";
// How the cloud job words a run whose read found nothing new (tools/cloud_publish.mjs NOT_NEEDED): a good pull, never a problem.
export const NOTHING_NEW = "no file the site is built from changed in this run and the live site already matches";
const API = "https://api.github.com";
const META_FILE = "baked/meta.json"; // the site repo's publish stamp, read through GitHub's contents API
const CHECK_ACTIONS = "check Actions on GitHub before pressing again";

// ---------- the key, in this browser only ----------
export function keyStore(storage = globalThis.localStorage) {
  return {
    get() {
      try {
        return storage?.getItem(STORE_KEY) || null;
      } catch {
        return null;
      }
    },
    set(v) {
      try {
        storage?.setItem(STORE_KEY, v);
        return true;
      } catch {
        return false;
      }
    },
    forget() {
      try {
        storage?.removeItem(STORE_KEY);
      } catch {
        /* nothing kept to remove: this browser keeps nothing */
      }
    },
  };
}

/** The headers every GitHub call carries; the key goes only here. Pure. */
export const ghHeaders = (key, accept = "application/vnd.github+json") => ({
  Accept: accept,
  ...(key ? { Authorization: `Bearer ${key}` } : {}),
  "X-GitHub-Api-Version": "2022-11-28",
});

/** The dispatch call: the workflow on main, with no inputs for a pull and the sent file's path (salary_upload) for an upload. Pure. */
export const dispatchRequest = (key, salaryUpload = null) => ({
  url: `${API}/repos/${DATA_REPO}/actions/workflows/${WORKFLOW}/dispatches`,
  init: {
    method: "POST",
    headers: { ...ghHeaders(key), "Content-Type": "application/json" },
    body: JSON.stringify({ ref: "main", ...(salaryUpload ? { inputs: { salary_upload: salaryUpload } } : {}) }),
  },
});

/** What a refused GitHub answer means, as a sentence; `key` true when the key itself is the problem. Pure. */
export function refusal(status, message = "") {
  if (status === 401) return { key: true, why: "GitHub refused the key (401): it is wrong or expired" };
  if (status === 403)
    return {
      key: true,
      why: `GitHub refused the key (403${message ? `: ${message}` : ""}): it needs Actions read and write on ${DATA_REPO}, or it has expired`,
    };
  if (status === 404)
    return {
      key: true,
      why: `GitHub could not find the cloud job with this key (404): it needs Actions read and write on ${DATA_REPO}`,
    };
  return { key: false, why: `GitHub answered ${status}${message ? ` (${message})` : ""}` };
}

/** The run this press started: the newest workflow_dispatch run that was not there before the press. Null until it shows. Pure. */
export function pickRun(runs, knownIds) {
  const known = new Set(knownIds);
  return (
    (runs ?? []).filter((r) => r?.event === "workflow_dispatch" && !known.has(r.id)).sort((a, b) => b.id - a.id)[0] ??
    null
  );
}

/** A run's stage in plain words, for the line while it is followed. secs: seconds since the press. Pure. */
export function stageSentence(run, secs) {
  if (!run) return `Cloud pull asked for ${secs} s ago; GitHub has not started it yet…`;
  if (run.status === "completed") return "Cloud pull finished; reading its result…";
  if (["queued", "waiting", "pending", "requested"].includes(run.status))
    return `Cloud pull waiting in GitHub's queue… ${secs} s`;
  return `Cloud pull running… ${secs} s`;
}

/** Where a finished run ended: { done, ok, why }. jobs only name a failed step. A cancelled run is said as replaced. Pure. */
export function runVerdict(run, jobs) {
  if (!run || run.status !== "completed") return { done: false, ok: false, why: null };
  if (run.conclusion === "success") return { done: true, ok: true, why: null };
  const bad = (jobs ?? []).flatMap((j) => j?.steps ?? []).find((s) => s?.conclusion === "failure");
  const why =
    run.conclusion === "cancelled"
      ? "the run was cancelled (a newer run may have replaced it while it waited)"
      : bad
        ? `the step "${bad.name}" failed`
        : `the run ended ${run.conclusion ?? "without a result"}`;
  return { done: true, ok: false, why };
}

/**
 * Why a finished run did not update the site, from its steps' names: the workflow names the step "Site not published — <why>" (a skipped step is a step that did not run, so
 * it says nothing). null when no step names a reason or GitHub showed the name unexpanded. Pure.
 */
export function notPublishedWhy(jobs) {
  const steps = (jobs ?? []).flatMap((j) => j?.steps ?? []).filter((s) => s?.conclusion !== "skipped");
  const named = steps.find((s) => typeof s?.name === "string" && s.name.startsWith(NOT_PUBLISHED));
  if (!named) return null;
  const why = named.name
    .slice(NOT_PUBLISHED.length)
    .replace(/^\s*[—–-]+\s*/, "")
    .trim()
    .replace(/\.+$/, "");
  return why && !why.includes("${{") ? why : null;
}

const ms = (iso) => {
  const t = Date.parse(iso ?? "");
  return Number.isNaN(t) ? null : t;
};

/**
 * Whether the site's baked/meta.json `after` is a newer publish than `before` (the read before the press). Newer when its publishedAt is later than before's; with no readable
 * before, when it is later than the run's start. { newer, why } where why says what could not be judged. Pure.
 */
export function newerMeta(before, after, runStartedAt = null) {
  const a = ms(after?.publishedAt);
  if (a === null) return { newer: false, why: "the site's baked/meta.json could not be read or has no publish time" };
  const b = ms(before?.publishedAt);
  if (b !== null) return { newer: a > b, why: null };
  const start = ms(runStartedAt);
  return start === null
    ? { newer: false, why: "the site's publish time before the press could not be read" }
    : { newer: a > start, why: null };
}

/** The pull line's sentence for a run that finished, saved, but did not update the site. Pure. */
export function savedLine(at, why, readWhy = null) {
  if (why) return `Cloud pull done at ${at}: the site was not updated: ${why}.`;
  if (readWhy)
    return `Cloud pull done at ${at}: could not read why the site was not updated: ${String(readWhy).replace(/\.+$/, "")}.`;
  return `Cloud pull done at ${at}: the site shows no publish from this run and the run named no reason.`;
}

const etNow = (t) =>
  new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" })
    .format(t)
    .replace(/[  ]/g, " ") + " ET";

/**
 * The site's runner. deps: { fetchImpl, store, now, sleep, ask(text) (resolves the pasted key or null), line(text, actions) (the pull line's words),
 * pagesMeta() (the site page's own baked/meta.json, read now), shownMeta() (the one this page was loaded from), reload(hash) (hash: the tab an upload opens, absent for
 * a pull), said (an upload's answer kept over the reload), tag(), busy(on) (a press starts or ends: the buttons show it), relay (relay-pull.js siteRelay's, or null: every
 * press goes to GitHub with the key), relayUploads (tests) }. Returns { press, status, actions }.
 */
export function createSitePull({
  fetchImpl = (url, init = {}) => fetch(url, { ...init, cache: "no-cache" }),
  /* every read revalidates (site-fetch-fresh scan) */ store = keyStore(),
  now = Date.now,
  sleep = (t) => new Promise((r) => setTimeout(r, t)),
  ask,
  line = () => {},
  pagesMeta = () => Promise.resolve(null),
  shownMeta = pagesMeta,
  reload = (hash) => {
    if (hash !== undefined && globalThis.location) globalThis.location.hash = hash;
    globalThis.location?.reload();
  },
  said = saidStore(),
  tag = randomTag,
  busy = () => {},
  relay = null,
  relayUploads,
} = {}) {
  let visited = false;
  let pressing = false,
    lastKeyProblem = false,
    outcome = null,
    tell = line; // where the press in hand says its stages: the pull line, or an upload's own status line
  const gh = async (key, url, init = {}) => {
    const r = await fetchImpl(url, {
      cache: "no-store",
      ...init,
      headers: { ...ghHeaders(key), ...(init.headers ?? {}) },
    });
    if (!r.ok && r.status !== 204) {
      let message = "";
      try {
        message = (await r.json())?.message ?? "";
      } catch {
        message = "";
      }
      const said = refusal(r.status, message);
      throw Object.assign(new Error(said.why), { keyProblem: said.key, status: r.status });
    }
    return r;
  };
  /** The site repo's baked/meta.json through the contents API at once (Pages lags a minute); public, so no key. Null when unreadable. */
  const siteMeta = async () => {
    try {
      const r = await gh(null, `${API}/repos/${SITE_REPO}/contents/${META_FILE}?ref=main`, {
        headers: { Accept: "application/vnd.github.raw+json" },
      });
      return JSON.parse(await r.text());
    } catch {
      return null;
    }
  };
  const runsUrl = `${API}/repos/${DATA_REPO}/actions/workflows/${WORKFLOW}/runs?event=workflow_dispatch&per_page=10`;
  const listRuns = async (key) => (await (await gh(key, runsUrl)).json())?.workflow_runs ?? [];
  const jobsOf = async (key, id) => {
    try {
      return {
        jobs: (await (await gh(key, `${API}/repos/${DATA_REPO}/actions/runs/${id}/jobs`)).json())?.jobs ?? null,
        jobsWhy: null,
      };
    } catch (e) {
      return { jobs: null, jobsWhy: `GitHub's list of the run's steps could not be read (${e.message})` };
    }
  };
  const fail = (reason) => ({ ok: false, state: "failed", reason });
  const unknown = (why) => ({ ok: false, state: "unknown", reason: why });

  /** Follows the run; resolves { run, jobs } when it finished, or an answer to hand back when it did not. */
  async function follow(key, runId, known, started) {
    let errors = 0;
    while (now() - started < MAX_MS) {
      await sleep(POLL_MS);
      const secs = Math.round((now() - started) / 1000);
      try {
        if (runId === null) {
          runId = pickRun(await listRuns(key), known)?.id ?? null;
          if (runId === null) {
            tell(stageSentence(null, secs));
            errors = 0;
            continue;
          }
        }
        const run = await (
          await gh(key, `${API}/repos/${DATA_REPO}/actions/runs/${runId}`).catch((e) => {
            if (e.status === 404) throw Object.assign(e, { replaced: true });
            throw e;
          })
        ).json();
        errors = 0;
        tell(stageSentence(run, secs));
        if (run.status !== "completed") continue;
        const jobs = run.conclusion === "success" ? [] : ((await jobsOf(key, runId)).jobs ?? []);
        return { run, jobs, runId };
      } catch (e) {
        if (e.replaced)
          return { answer: unknown(`the cloud run was replaced or removed while it was followed; ${CHECK_ACTIONS}`) };
        errors += 1;
        if (errors >= POLL_ERRORS)
          return {
            answer: unknown(
              `GitHub stopped answering while the cloud pull was followed (${e.message}); it may still finish, and the site then updates by itself; ${CHECK_ACTIONS}`,
            ),
          };
      }
    }
    return {
      answer: unknown(
        `the cloud pull had not finished after ${MAX_MS / 60_000} minutes; it may still finish, and the site then updates by itself`,
      ),
    };
  }

  /** Waits until the site's own page serves the publish `after`; true when it does within PAGES_WAIT_MS. */
  async function pagesCaughtUp(after) {
    const want = ms(after?.publishedAt),
      until = now() + PAGES_WAIT_MS;
    while (now() < until) {
      let m = null;
      try {
        m = await pagesMeta();
      } catch {
        m = null;
      }
      const got = ms(m?.publishedAt);
      if (got !== null && want !== null && got >= want) return true;
      tell("Cloud pull published; waiting for the site page to serve it…");
      await sleep(POLL_MS);
    }
    return false;
  }

  /** `upload`: uploadOutcome's answer when the run saved a file, whose tab the new page opens; null for a pull. */
  async function afterSuccess(before, run, readJobs, upload = null) {
    const after = await siteMeta();
    const verdict = newerMeta(before, after, run?.run_started_at ?? run?.created_at);
    if (verdict.newer) {
      if (!(await pagesCaughtUp(after)))
        return {
          ok: true,
          state: "saved",
          reason: null,
          note: `Cloud pull published at ${etNow(now())}; the site page has not caught up yet, reload it in a minute.`,
        };
      tell("Cloud pull done; loading the new board…");
      if (upload) {
        said.keep(upload.line);
        reload(upload.tab);
      } else reload();
      return { ok: true, state: "pulled" };
    }
    const { jobs, jobsWhy } = await readJobs();
    const named = jobs ? notPublishedWhy(jobs) : null;
    // Nothing newer at the sources, but this page may have been open since before the last publish: then its numbers are the old ones and it loads the site's.
    const shown = named === NOTHING_NEW ? await Promise.resolve(shownMeta?.()).catch(() => null) : null;
    if (shown && newerMeta(shown, after).newer) {
      reload(upload?.tab);
      return { ok: true, state: "pulled" };
    }
    if (named === NOTHING_NEW) return { ok: true, state: "same", note: `Read at ${etNow(now())}; nothing new.` };
    const readWhy = named ? null : jobs ? (verdict.why ?? null) : jobsWhy;
    return { ok: false, state: "saved", reason: savedLine(etNow(now()), named, readWhy) };
  }

  /** What an upload's finished run did, the file's own answer first. A file that was saved is never called failed: what went wrong after it follows its answer. */
  async function afterUpload(before, theRun, verdict, readJobs) {
    const { jobs, jobsWhy } = await readJobs();
    const got = uploadOutcome(jobs);
    if (!got && theRun.conclusion === "cancelled")
      return {
        ok: true,
        state: "waiting",
        note: "Your file is sent and kept. Its cloud run was cancelled, as happens when another run takes its place in the queue; the next cloud pull saves it, so there is no need to send it again.",
      };
    if (!got) {
      const why = verdict.ok ? (jobsWhy ?? "its run names no answer about the file") : verdict.why;
      return unknown(`${why}. Look for its slate, and upload it again if it is not there`);
    }
    if (got.state === "refused") return fail(got.line);
    if (!verdict.ok)
      return {
        ok: true,
        state: "saved",
        note: `${got.line} The pull after it did not finish (${verdict.why}), so press Pull now to put it on the site.`,
      };
    const r = await afterSuccess(before, theRun, readJobs, got);
    return { ok: true, state: r.state, note: [got.line, r.note ?? r.reason].filter(Boolean).join(" ") };
  }

  /** upload: { kind: "main" | "showdown", text } for a salary file, null for a pull. */
  async function run(upload) {
    if (upload) {
      const { refusal: bad } = checkUpload(upload.kind, upload.text, new Date(now()));
      if (bad) return fail(bad.message);
    }
    lastKeyProblem = false;
    if (relayPull && (!upload || relayPull.uploads)) return relayPull.press(upload);
    return keyRun(upload);
  }

  /**
   * The press with the visitor's own key, asked for when this browser keeps none. atPress: what the site showed when the button was pressed, when the pull service was
   * tried first; a publish that came while that service was waited for then counts as new.
   */
  async function keyRun(upload, atPress = null) {
    let key = store.get();
    if (!key) {
      key = await ask?.(
        `Paste a GitHub key with Actions read and write${upload ? ` and ${CONTENTS_PERMISSION}` : ""} on ${DATA_REPO}; it stays in this browser only.`,
      );
      if (!key)
        return fail(
          upload ? "No GitHub key was given, so nothing was sent." : "no GitHub key was given, so nothing was started",
        );
      key = key.trim();
      if (!store.set(key)) tell("This browser will not keep the key; it is used for this press only.");
    }
    lastKeyProblem = false;
    const started = now();
    let before = null,
      runs = [];
    try {
      before = (await atPress) ?? (await siteMeta());
      runs = await listRuns(key);
    } catch (e) {
      lastKeyProblem = Boolean(e.keyProblem);
      return fail(e.message);
    }
    const known = runs.map((r) => r.id);
    // A run is going already (started before this page was reloaded, or on another device): it is followed, never doubled. What it published counts against what this page shows.
    const going = upload ? null : runs.find((r) => r.status && r.status !== "completed");
    if (going) {
      tell("A cloud pull is already running; following it…");
      const shown = (await shownMeta().catch(() => null)) ?? before; // what this page shows, read before the run ends
      const f = await follow(key, going.id, known, started);
      // That run was for a salary file that was refused, so it pulled nothing: it is no pull's problem, and the pull asked for here starts now.
      if (f.answer || uploadOutcome(f.jobs)?.state !== "refused" || runVerdict(f.run, f.jobs).ok)
        return ended(key, shown, f, null);
      tell("The run going was for a file that was refused; starting your pull…");
    }
    // The file goes only now, once the key is known to read the runs, and it is in the data repo before the job starts.
    let sentPath = null;
    if (upload) {
      const put = (url, init) =>
        fetchImpl(url, { cache: "no-store", ...init, headers: { ...ghHeaders(key), ...init.headers } });
      const sent = await sendUpload(upload, { put, repo: DATA_REPO, tag: tag(), nowMs: now() });
      if (!sent.ok) {
        lastKeyProblem = sent.keyProblem;
        return fail(sent.line);
      }
      sentPath = sent.path;
    }
    const d = dispatchRequest(key, sentPath);
    let runId = null;
    try {
      await gh(key, d.url, d.init);
    } catch (e) {
      if (e.keyProblem) {
        lastKeyProblem = true;
        return fail(
          upload
            ? `${e.message}. The file is sent and kept, but no job was started for it; the next cloud pull saves it.`
            : e.message,
        );
      } // refused: nothing started
      const until = now() + FIND_AFTER_ERROR_MS; // any other error: the run may have started all the same, so the runs list is watched for it before anything is said
      while (now() < until && runId === null) {
        await sleep(POLL_MS);
        tell(`GitHub's answer to the start was unclear (${e.message}); looking for the run…`);
        try {
          runId = pickRun(await listRuns(key), known)?.id ?? null;
        } catch {
          runId = null;
        }
      }
      if (runId === null) return unknown(`the cloud job may have started (${e.message}); ${CHECK_ACTIONS}`);
    }
    tell(`${upload ? "File sent; cloud" : "Cloud"} pull asked for; waiting for GitHub to start it…`);
    return finish(key, before, runId, known, started, upload);
  }

  /** Follows the run to its end and answers for it. */
  async function finish(key, before, runId, known, started, upload) {
    return ended(key, before, await follow(key, runId, known, started), upload);
  }

  /** The answer for a run that was followed. */
  async function ended(key, before, f, upload) {
    if (f.answer) return f.answer;
    const v = runVerdict(f.run, f.jobs);
    const readJobs = () => jobsOf(key, f.runId);
    if (upload) return afterUpload(before, f.run, v, readJobs);
    if (!v.ok) return fail(`cloud pull: ${v.why}`);
    return afterSuccess(before, f.run, readJobs);
  }

  /**
   * One press at a time; the answer is wirePullNow's: { ok, state, reason? }. The line keeps the outcome until the next press. A press with its own status line
   * (`say`: an upload, a Refresh) says its stages there and its caller says its answer; only a key to replace then shows on the pull line. A refused file is never shown
   * as a pull's problem.
   */
  async function press({ upload = null, say = line } = {}) {
    if (pressing) return { ok: false, state: "busy", by: "press" };
    pressing = true;
    busy(true);
    tell = say;
    try {
      const answer = await run(upload);
      if (!upload) outcome = { atMs: now(), ok: answer.ok, reason: answer.reason ?? null };
      if (say !== line) line(lastKeyProblem ? "The GitHub key needs a change." : "", lastKeyProblem ? actions() : []);
      else
        line(
          answer.reason ?? answer.note ?? (answer.ok ? "Cloud pull done." : "Cloud pull did not finish."),
          relayPull && !upload && !lastKeyProblem ? [] : actions(), // through the relay nothing is said of keys, unless a kept one was used and refused
        );
      return answer;
    } finally {
      pressing = false;
      busy(false);
    }
  }

  /** The line's controls: replace the key after a refusal, and forget it. Each returns the line's new words. */
  function actions() {
    if (!store.get()) return [];
    const forget = {
      label: "Forget key",
      run: () => {
        store.forget();
        return "The GitHub key was removed from this browser.";
      },
    };
    return lastKeyProblem
      ? [
          {
            label: "Replace key",
            run: () => {
              store.forget();
              return "Key removed; the next press asks for a new one.";
            },
          },
          forget,
        ]
      : [forget];
  }

  /**
   * The status wirePullNow reads: `data` is when the published data was read from its sources (meta.dataReadAt) and when it was published, never the one for
   * the other: a publish can carry older data, and a check that finds nothing new publishes nothing. `last` is the last press's problem when it had one, else
   * the data's read. Never throws.
   */
  async function status() {
    // The visit is noted once per page load, at the first status read: the header is drawn by then. It returns at once and never throws.
    if (relayPull && !visited) {
      visited = true;
      relayPull.noteVisit();
    }
    if (pressing) return { ok: true, running: { by: "press" }, last: null };
    const kept = said.peek(); // what the last page's upload did, said once the pull line is on screen
    if (kept && line(kept)) said.drop();
    let m = null;
    try {
      m = (await shownMeta()) ?? (await pagesMeta()); // the data on the page is the page load's: a publish since then shows after a reload
    } catch {
      m = null;
    }
    const data = { atMs: ms(m?.dataReadAt), publishedMs: ms(m?.publishedAt) };
    if (outcome && !outcome.ok)
      return {
        ok: true,
        running: null,
        data,
        last: { atMs: outcome.atMs, result: "problems", reason: outcome.reason },
      };
    return data.atMs === null
      ? {
          ok: true,
          running: null,
          data,
          last: null,
          lastWhy: "The site does not say when its data was read; Pull now starts the cloud pull.",
        }
      : { ok: true, running: null, data, last: { atMs: data.atMs, result: "ok" } };
  }

  // The relay's press, judged by this module's own reading of the published site, with its key press as the way back (relay-pull.js).
  const relayPull =
    relay &&
    createRelayPull({
      relay,
      now,
      sleep,
      tell: (words) => tell(words),
      uploads: relayUploads,
      host: {
        siteMeta,
        shownMeta: async () => shownMeta(),
        keep: (words) => said.keep(words),
        afterSuccess,
        afterUpload,
        oldWay: async (upload, atPress) => (store.get() ? keyRun(upload, atPress) : null),
      },
    });

  return { press, status, actions, hasKey: () => Boolean(store.get()) };
}

/** The key prompt: a small panel fixed under the header's top right, a password box with Save and Cancel. Resolves the key, or null. */
export function askPanel(doc = globalThis.document) {
  return (text) =>
    new Promise((resolve) => {
      doc.getElementById("pnAsk")?.remove();
      const box = doc.createElement("div");
      box.id = "pnAsk";
      box.className = "site-pull-ask";
      const p = doc.createElement("div");
      p.textContent = text;
      const input = doc.createElement("input");
      input.type = "password";
      input.autocomplete = "off";
      input.placeholder = "github_pat_…";
      input.setAttribute("aria-label", "GitHub key");
      const save = doc.createElement("button"),
        cancel = doc.createElement("button");
      save.type = cancel.type = "button";
      save.textContent = "Save";
      cancel.textContent = "Cancel";
      save.className = cancel.className = "chip";
      const end = (v) => {
        box.remove();
        resolve(v);
      };
      save.addEventListener("click", () => end(input.value.trim() || null));
      cancel.addEventListener("click", () => end(null));
      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter") end(input.value.trim() || null);
        if (e.key === "Escape") end(null);
      });
      box.append(p, input, save, cancel);
      doc.body.append(box);
      input.focus();
    });
}

/** The pull line: a small span in each visible Pull now group, holding the stage words and, after a press, the key controls; empty words take it away. Returns
 *  line(text, actions), which answers whether a group was there to show it. */
export function lineWriter(doc = globalThis.document) {
  return (text, actions = []) => {
    let shown = false;
    for (const group of doc.querySelectorAll(".pull-group")) {
      const btn = group.querySelector("button");
      if (!btn || btn.offsetParent === null) continue;
      shown = true;
      let el = group.querySelector(".site-pull-line");
      if (!text) {
        el?.remove();
        continue;
      }
      if (!el) {
        el = doc.createElement("span");
        el.className = "site-pull-line";
        el.setAttribute("role", "status");
        group.append(el);
      }
      el.replaceChildren(doc.createTextNode(text));
      el.title = text; // the desktop header shows one line, so the whole sentence is on the hover
      el.classList?.toggle("has-acts", actions.length > 0);
      for (const a of actions) {
        const b = doc.createElement("button");
        b.type = "button";
        b.className = "site-pull-act";
        b.textContent = a.label;
        b.addEventListener("click", () => {
          el.replaceChildren(doc.createTextNode(a.run()));
        });
        el.append(" ", b);
      }
    }
    return shown;
  };
}

/**
 * A salary file from either upload button, in place of the app's upload routes (kind "main": POST /api/slate/upload; "showdown": POST /api/showdown/upload). say(text): the
 * page's upload status line. Answers { ok: true, cloudLine } (what the cloud job did with it) or the routes' { ok: false, error: { code, message } }.
 */
export async function uploadThroughCloud(kind, text, { say } = {}, runner = sitePull()) {
  const a = await runner.press({ upload: { kind, text }, say });
  if (a.ok) return { ok: true, cloudLine: a.note };
  if (a.state === "unknown")
    return { ok: true, cloudLine: `It is not known yet whether your file was saved: ${a.reason}.` }; // never called failed: it may have been saved
  const message =
    a.state === "busy" ? "A cloud pull is running. Upload the file again when it is done; nothing was sent." : a.reason;
  return { ok: false, generatedAt: new Date().toISOString(), stale: [], error: { code: "UPLOAD_FAILED", message } };
}

/**
 * Either Refresh button, in place of POST /api/refresh and POST /api/showdown/<key>/refresh: the cloud pull, whose cycle sends those very requests to its own app. say(text): the
 * page's status line. Answers { ok: true, cloudLine } once the job has answered (it finished, whether or not there was anything new to publish), or the routes' { ok: false, error }.
 */
export async function refreshThroughCloud({ say } = {}, runner = sitePull()) {
  const a = await runner.press({ say });
  if (a.state === "pulled") return { ok: true, cloudLine: "Refreshed." }; // the page is loading the new board
  if (a.ok || a.state === "saved") return { ok: true, cloudLine: a.note ?? a.reason };
  if (a.state === "unknown")
    return { ok: true, cloudLine: `It is not known yet whether the refresh finished: ${a.reason}.` };
  const message = a.state === "busy" ? "a cloud pull is already running" : a.reason;
  return { ok: false, generatedAt: new Date().toISOString(), stale: [], error: { code: "REFRESH_FAILED", message } };
}

const RUN_BUTTONS = [
  ["pull-now-btn", "Pull now", "Pulling…"],
  ["sd-pull-now-btn", "Pull now", "Pulling…"],
  ["refresh-btn", "Refresh", "Refreshing…"],
  ["sd-refresh-btn", "Refresh", "Refreshing…"],
];
/** While a press runs, whichever button or upload started it, both Pull now and both Refresh buttons say so and cannot be pressed. Returns busy(on). */
export function buttonMarker(doc = globalThis.document) {
  return (on) => {
    for (const [id, idle, running] of RUN_BUTTONS) {
      const b = doc.getElementById(id);
      if (!b) continue;
      b.disabled = on;
      b.textContent = on ? running : idle;
      b.title = on ? "A cloud pull is running." : "";
    }
  };
}

let shared = null;
/** The page's one runner, made on first use (nothing touches the network or the page at import time). */
export function sitePull() {
  if (!shared) {
    shared = createSitePull({
      ask: askPanel(),
      line: lineWriter(),
      pagesMeta: async () => (await fetch(`${META_FILE}?t=${Date.now()}`, { cache: "no-cache" })).json(),
      shownMeta: publishMeta,
      busy: buttonMarker(),
      relay: globalThis.document ? siteRelay() : null, // only a page reaches the relay: a test that imports the site's api must not
    });
  }
  return shared;
}
