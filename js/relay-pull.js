// The public site's Pull now and Refresh through the pull relay (the small service NBA DFS runs; the browser's side is ./relay-client.js, NBA's file as it is), so any device
// can press with no key. site-pull.js uses this in place of its own GitHub calls when RELAY_ADDRESS is set; what a finished run published is judged there, the same way as
// with a key, and the old way with a key stays there for a service that gives no answer. A press starts a run or joins the one going. The device's id stays inside
// relay-client.js and never reaches a line or a log. Tested in tests/relay-pull.test.mjs, where the service is a fake.
import { createRelay } from "./relay-client.js?v=7e2807344b";
import { MAX_MS, POLL_MS, runVerdict, stageSentence } from "./site-pull.js?v=7e2807344b";
import { uploadOutcome } from "./site-upload.js?v=7e2807344b";

/** The relay's address, with no path. The one place it is set; empty: the site pulls with a key, as before the relay. */
export const RELAY_ADDRESS = "https://dfs-pull-relay.abragmania.workers.dev";
/** Whether salary files go through the relay too. Off until the relay takes NFL files: an upload goes to GitHub with the key. */
export const RELAY_UPLOADS = false;

const APP = "nfl";
export const READ_STEP = "cycle"; // the workflow step that reads the sources (.github/workflows/cloud-pull.yml)
const SKEW_MS = 5_000; // a run created this little before the press still counts as the press's own: the two clocks differ
const SINCE_BACK_MS = 60_000; // a run of this press is looked for from here before it (this device's clock is not GitHub's)
const ASKS = 4, // how often the relay is asked for this press's run when it did not answer the press
  ASK_MS = 3_000;
const SLOW_AFTER_MS = 3 * 60_000,
  SLOW_POLL_MS = 15_000; // every open page spends the one GitHub key's allowance
const ROUNDS = 20;
const AGAIN = "Press Pull now to try again.";

const iso = (ms) => new Date(ms).toISOString();

export const siteRelay = (address = RELAY_ADDRESS, options) => (address ? createRelay(address, options) : null);

/** The relay's run in the shape GitHub gives one, which site-pull.js's readers take. Pure. */
export const asGitHubRun = (run) => ({
  id: run.id,
  status: run.state === "done" ? "completed" : run.state === "running" ? "in_progress" : "queued",
  conclusion: run.result ?? null,
  created_at: run.created_at,
  run_started_at: run.started_at,
});

/** The relay's steps as GitHub's job list. Pure. */
export const asJobs = (steps) => [
  {
    steps: (steps ?? []).map((s) => ({
      name: s.name,
      status: s.state === "done" ? "completed" : s.state === "running" ? "in_progress" : "queued",
      conclusion: s.result ?? null,
    })),
  },
];

const readStep = (run) => (run.steps ?? []).find((s) => s.name === READ_STEP);
const ran = (step) => Boolean(step) && step.state !== "queued" && step.result !== "skipped";

/** Whether the run has begun to read its sources. Steps that could not be read count as begun: a pull too many is safer than old numbers. Pure. */
export function readingBegan(run) {
  if (run.state === "queued") return false;
  return ran(readStep(run)) || Boolean(run.steps_why);
}

/** Whether a run that ended well, or only refused a salary file, never read the sources (a scheduled wake with nothing due is one). Pure. */
export function readNothing(run) {
  if (run.state !== "done" || run.steps_why || ran(readStep(run))) return false;
  return run.result === "success" || uploadOutcome(asJobs(run.steps))?.state === "refused";
}

/** Whether a joined run may have read its sources before the press: false when the first answer settles it, null when its steps must be read. Pure. */
export function readBefore({ run, joined }, pressMs) {
  if (!joined || !run || run.state === "queued") return false;
  return Date.parse(run.created_at) >= pressMs - SKEW_MS ? false : null;
}

/** The relay's own sentence as the page says it: "relay" is a word of ours, not the reader's. Pure. */
const plain = (why) =>
  String(why ?? "no reason was given")
    .replace(/^The pull was not started\. /, "")
    .replace(/\bThe (?:pull )?relay\b/g, "The pull service")
    .replace(/\bthe (?:pull )?relay\b/g, "the pull service")
    .replace(/[.\s]+$/, "");

/** Whether an answer means the service itself could not do it (the old way may then), and not that what was sent was refused. Pure. */
const serviceTrouble = (code) => /^(relay_|github_|internal$|not_set_up$|not_allowed$)/.test(code ?? "");

/** An answer with a sentence added to the words it shows. Pure. */
function withWords(answer, words) {
  const key = answer.reason ? "reason" : "note";
  const had = answer[key] ? `${String(answer[key]).replace(/\.+$/, "")}. ` : "";
  return { ...answer, [key]: `${had}${words}` };
}

/**
 * deps: { relay (siteRelay's), now, sleep, tell(words) (the press's line), host }. host, site-pull.js's: { siteMeta(), shownMeta(), keep(words) (said on the page after a
 * reload), afterSuccess(before, run, readJobs), afterUpload(before, run, verdict, readJobs), oldWay(upload, atPress) (the press with the key kept in this browser, judged against the site at the press, or null
 * when none is kept) }.
 */
export function createRelayPull({ relay, now, sleep, tell, host, uploads = RELAY_UPLOADS }) {
  /** Sends the press: the relay's answer (ok), or { fail }. With no clear answer the relay is asked for this press's run before anything else, so one press never makes two. */
  async function begin(send, upload) {
    const since = iso(now() - SINCE_BACK_MS);
    let a = await send(),
      resent = false;
    for (let i = 0; !a.ok && i < ASKS; i++) {
      if (a.started === false || "saved" in a) break; // the relay says how far it got: no run was started
      tell(`The pull service is slow to answer; looking for your ${upload ? "upload" : "pull"}…`);
      if (i > 0) await sleep(ASK_MS);
      const r = await relay.readRun(APP, { since });
      if (!r.ok) continue;
      if (r.run && r.run.upload === upload) return { ok: true, run: r.run, joined: true, since };
      if (a.code !== "relay_silent") break;
      if (upload || resent) continue;
      resent = true;
      a = await send(); // it answers again and knows of no run: it joins or starts, and never makes a second
    }
    return a.ok ? a : { fail: a };
  }

  /** Follows the turn's run: { run } once it ended, { none: why } when there turned out to be no run, or { late: answer } when it cannot be followed to its end. */
  async function follow(st) {
    const { turn, upload } = st;
    let id = turn.run?.id ?? null,
      fails = 0;
    for (let first = turn.joined; ; first = false) {
      if (!first) await sleep(now() - st.fromMs < SLOW_AFTER_MS ? POLL_MS : SLOW_POLL_MS);
      if (now() - st.fromMs >= MAX_MS)
        return {
          late: {
            ok: false,
            state: "unknown",
            reason: `${fails ? "the pull service stopped answering while the cloud pull was followed" : `the cloud pull had not finished after ${MAX_MS / 60_000} minutes`}; it may still finish, and the site then updates by itself`,
          },
        };
      const secs = Math.round((now() - st.pressMs) / 1000);
      const r = await relay.readRun(APP, id === null ? { since: turn.since } : { id });
      if (!r.ok) {
        fails += 1;
        if (r.code === "no_run" && fails >= 3) return { none: r.why };
        tell(`Cloud pull: its progress cannot be read right now, still looking… ${secs} s`);
        continue;
      }
      fails = 0;
      if (!r.run || (id === null && r.run.upload !== upload)) {
        if (r.start === "failed" || r.start === "lost") return { none: r.why };
        tell(stageSentence(null, secs));
        continue;
      }
      const run = r.run;
      turn.run = run;
      id = run.id;
      turn.readBefore ??= readingBegan(run);
      if (run.state === "done") return { run };
      tell(
        turn.readBefore
          ? `The pull already running had read its sources before your press; a fresh one follows it… ${secs} s`
          : stageSentence(asGitHubRun(run), secs),
      );
    }
  }

  /** The press's answer from a run that ended. */
  async function finish(run, st) {
    const theRun = asGitHubRun(run),
      jobs = asJobs(run.steps),
      verdict = runVerdict(theRun, jobs),
      readJobs = async () => ({ jobs: run.steps_why ? null : jobs, jobsWhy: run.steps_why ?? null });
    // A joined run is judged against what this page shows: it may have published before the press.
    const before = (st.joined ? await st.shown : null) ?? (await st.site);
    if (st.upload) return host.afterUpload(before, theRun, verdict, readJobs);
    if (!verdict.ok) return { ok: false, state: "failed", reason: `cloud pull: ${verdict.why}` };
    return host.afterSuccess(before, theRun, readJobs);
  }

  /** A sentence that must be read even when the answer reloads the page. */
  const said = (answer, words) => {
    if (answer.state === "pulled") host.keep(words);
    return withWords(answer, words);
  };

  /** No run came of the press: the old way when a key is kept here, else the numbers of the pull before it if there was one, else one plain line. */
  async function trouble(st, fail, upload) {
    const silent = fail.code === "relay_silent",
      reason = silent ? "the pull service did not answer" : plain(fail.why);
    if (serviceTrouble(fail.code)) {
      const lead = silent ? "The pull service did not answer" : "The pull service could not start it";
      tell(`${lead}; trying the key kept in this browser…`);
      const out = await host.oldWay(upload, st.site);
      if (out) return said(out, `${lead}, so the key kept in this browser was used.`);
    }
    if (st.prior) return said(await finish(st.prior, st), `The fresh pull after it did not start: ${reason}. ${AGAIN}`);
    if (st.upload) {
      if (silent || fail.code === "internal")
        return {
          ok: false,
          state: "unknown",
          reason: `${silent ? reason : "the pull service had a fault"}; upload it again`,
        };
      return { ok: false, state: "failed", reason: `${plain(fail.why)}.` };
    }
    if (silent && fail.mayHaveStarted)
      return {
        ok: false,
        state: "unknown",
        reason: `the pull service did not answer, so it is not known whether the pull started. ${AGAIN}`,
      };
    return { ok: false, state: "failed", reason: `Not pulled: ${reason}. ${AGAIN}` };
  }

  return {
    uploads,

    /** A press. upload: { kind, text } for a salary file, null for a pull. Answers as site-pull.js's own run does. */
    async press(upload = null) {
      const st = {
        upload: Boolean(upload),
        pressMs: now(),
        fromMs: 0,
        joined: false,
        turn: null,
        prior: null,
        lastId: null,
        site: host.siteMeta(), // what the site showed at the press; the press does not wait for it
        shown: host.shownMeta().catch(() => null),
      };
      let noted = false;
      const send = async () => {
        const a = await (upload
          ? relay.sendUpload(APP, new File([upload.text], `${upload.kind}.csv`), { kind: upload.kind })
          : relay.startPull(APP));
        if (!upload && !noted) relay.noteVisit(APP, { pulled: true }); // after the press's own answer, so the note never slows it
        noted = true;
        return a;
      };
      tell(upload ? "Sending your salary file…" : "Asking for the cloud pull…");
      for (let round = 0; ; round++) {
        st.fromMs = now();
        const b = await begin(send, st.upload);
        if (b.fail) return trouble(st, b.fail, upload);
        if (b.unnamed) return { ok: true, state: "saved", note: b.why };
        st.turn = { run: b.run, since: b.since, joined: b.joined, readBefore: readBefore(b, st.pressMs) };
        st.joined ||= b.joined;
        tell(`${st.upload ? "File sent; cloud" : "Cloud"} pull asked for; waiting for GitHub to start it…`);
        const got = await follow(st);
        if (got.late) return got.late;
        if (got.none) return trouble(st, { code: "relay_lost", why: got.none }, upload);
        const again = !st.upload && st.turn.joined && (st.turn.readBefore || readNothing(got.run));
        if (!again || round >= ROUNDS) return finish(got.run, st);
        if (st.lastId === got.run.id) await sleep(POLL_MS); // GitHub's list still shows the ended run as going
        st.lastId = got.run.id;
        if (!readNothing(got.run)) st.prior = got.run;
      }
    },

    noteVisit: () => relay.noteVisit(APP, { pulled: false }),
  };
}
