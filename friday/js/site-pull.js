// The public site's Pull now (rules repo order 11:49 AM 12-04, Adam's yes 11:54 AM 12-04; D71 amended; modelled on NBA's site-pull.js at 515b6b85): the header's button
// (classic and Showdown) starts the cloud job (.github/workflows/cloud-pull.yml on main, no inputs) through GitHub's API with a fine-grained key Adam pastes once
// (Actions read and write on abragmania/NFLDFSRankings), kept in this browser's localStorage only and sent only to api.github.com in a header, never in an address,
// never logged; "Forget key" removes it. It follows the run every 5 s for up to 15 minutes and says each stage in plain words. Whether the run published is judged
// by the site repo's baked/meta.json (public, read without the key) being newer than before the press, never by a step's conclusion. A newer publish is waited for
// until the site's own page serves it, then the page reloads (this site's data layer reads one meta per page load, site-fetch.js, so a reload is how new data comes
// in). A run that finished but published nothing says why from the step the workflow names "Site not published — <why>" (G62: nothing silent). The runner is
// called "cloud" in every sentence. Imports only the page load's one meta read; the pure parts are tested in tests/site-pull.test.mjs.
import { publishMeta } from "./site-fetch.js?v=a69faefdcb";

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

/** The dispatch call: the workflow on main, no inputs (NFL's workflow has none). Pure. */
export const dispatchRequest = (key) => ({
  url: `${API}/repos/${DATA_REPO}/actions/workflows/${WORKFLOW}/dispatches`,
  init: {
    method: "POST",
    headers: { ...ghHeaders(key), "Content-Type": "application/json" },
    body: JSON.stringify({ ref: "main" }),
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
 * pagesMeta() (the site page's own baked/meta.json, read now), shownMeta() (the one this page was loaded from), reload() }. Returns { press, status, actions }.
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
  reload = () => globalThis.location?.reload(),
} = {}) {
  let pressing = false,
    lastKeyProblem = false,
    outcome = null;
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
            line(stageSentence(null, secs));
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
        if (run.status !== "completed") {
          line(stageSentence(run, secs));
          continue;
        }
        line(stageSentence(run, secs));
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
      line("Cloud pull published; waiting for the site page to serve it…");
      await sleep(POLL_MS);
    }
    return false;
  }

  async function afterSuccess(key, before, run, runId) {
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
      line("Cloud pull done; loading the new board…");
      reload();
      return { ok: true, state: "pulled" };
    }
    const { jobs, jobsWhy } = await jobsOf(key, runId);
    const named = jobs ? notPublishedWhy(jobs) : null;
    const readWhy = named ? null : jobs ? (verdict.why ?? null) : jobsWhy;
    return { ok: false, state: "saved", reason: savedLine(etNow(now()), named, readWhy) };
  }

  async function run() {
    let key = store.get();
    if (!key) {
      key = await ask?.(
        `Paste a GitHub key with Actions read and write on ${DATA_REPO}; it stays in this browser only.`,
      );
      if (!key) return fail("Not pulled: no GitHub key was given.");
      key = key.trim();
      if (!store.set(key)) line("This browser will not keep the key; it is used for this press only.");
    }
    lastKeyProblem = false;
    const started = now();
    let before = null,
      known = [];
    try {
      before = await siteMeta();
      known = (await listRuns(key)).map((r) => r.id);
    } catch (e) {
      lastKeyProblem = Boolean(e.keyProblem);
      return fail(e.message);
    }
    const d = dispatchRequest(key);
    let runId = null;
    try {
      await gh(key, d.url, d.init);
    } catch (e) {
      if (e.keyProblem) {
        lastKeyProblem = true;
        return fail(e.message);
      } // refused: nothing started
      const until = now() + FIND_AFTER_ERROR_MS; // any other error: the run may have started all the same, so the runs list is watched for it before anything is said
      while (now() < until && runId === null) {
        await sleep(POLL_MS);
        line(`GitHub's answer to the start was unclear (${e.message}); looking for the run…`);
        try {
          runId = pickRun(await listRuns(key), known)?.id ?? null;
        } catch {
          runId = null;
        }
      }
      if (runId === null) return unknown(`the cloud job may have started (${e.message}); ${CHECK_ACTIONS}`);
    }
    line("Cloud pull asked for; waiting for GitHub to start it…");
    const f = await follow(key, runId, known, started);
    if (f.answer) return f.answer;
    const v = runVerdict(f.run, f.jobs);
    if (!v.ok) return fail(`cloud pull: ${v.why}`);
    return afterSuccess(key, before, f.run, f.runId);
  }

  /** One press at a time; the answer is wirePullNow's: { ok, state, reason? }. The line keeps the outcome until the next press. */
  async function press() {
    if (pressing) return { ok: false, state: "busy", by: "press" };
    pressing = true;
    try {
      const answer = await run();
      outcome = { atMs: now(), ok: answer.ok, reason: answer.reason ?? null };
      line(answer.reason ?? answer.note ?? (answer.ok ? "Cloud pull done." : "Cloud pull did not finish."), actions());
      return answer;
    } finally {
      pressing = false;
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
              return "Key removed; press Pull now to paste a new one.";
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
    if (pressing) return { ok: true, running: { by: "press" }, last: null };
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

/** The pull line: a small span in each visible Pull now group, holding the stage words and, after a press, the key controls. Returns line(text, actions). */
export function lineWriter(doc = globalThis.document) {
  return (text, actions = []) => {
    for (const group of doc.querySelectorAll(".pull-group")) {
      const btn = group.querySelector("button");
      if (!btn || btn.offsetParent === null) continue;
      let el = group.querySelector(".site-pull-line");
      if (!el) {
        el = doc.createElement("span");
        el.className = "site-pull-line";
        el.setAttribute("role", "status");
        group.append(el);
      }
      el.replaceChildren(doc.createTextNode(text));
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
    });
  }
  return shared;
}
