// The public site's Upload DraftKings CSV and Upload Showdown CSV (D71; the shape is NBA's site-src/site-upload.js). The page's own upload code reads the file and tells its kind,
// as in the app; then site-pull.js run(upload) does the rest with the parts below:
//   1. the text is checked in the browser with the app's own checks (server/slate/upload-check.js); a refusal says why and nothing is sent;
//   2. the text the app would have been sent goes, unchanged, into the private data repo as one new file at data/cloud/uploads/salary/<stamp>-<tag>/<main|showdown>.csv,
//      through GitHub's contents API with the key Adam pasted once (kept in this browser, sent only to api.github.com in a header). That needs the key's Contents permission;
//   3. the cloud job is started with salary_upload=<that path>: it saves the file through the app's own upload route, then pulls and publishes as Pull now does
//      (tools/cloud_upload.mjs, .github/workflows/cloud-pull.yml);
//   4. its answer is read from the name of the workflow step that carries it (uploadOutcome).
// Pure but for the one call sendUpload is handed; tested in tests/site-upload.test.mjs, where every GitHub answer is a fake.
import { uploadPath } from "../server/slate/upload-check.js?v=84f41c9a55";

/** The permission an upload needs, as GitHub's page for these keys names it. */
export const CONTENTS_PERMISSION = "Contents: Read and write";

const STEP_NAME = /^Salary upload \((saved|refused)(?: ((?:sd|slate)=[A-Za-z0-9-]{1,60}))?\) — (.+)$/;

/** Bytes as base64, as GitHub's contents API takes them. Pure. */
export function toBase64(bytes) {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** What a refused write means, in one line; the missing permission is named for 403 and 404 (GitHub answers 404 for a repo a key may not write). Pure. */
export function putRefusal(status, message, repo) {
  const said = message ? `: ${String(message).replace(/\.+$/, "")}` : "";
  if (status === 401) return "GitHub refused the key (401): it is wrong or expired. Nothing was sent.";
  if (status === 403 || status === 404)
    return `The GitHub key may not write files (${status}${said}). On github.com give this key the permission ${CONTENTS_PERMISSION} on ${repo}, then upload again.`;
  return `GitHub answered ${status}${said} when the file was sent, so nothing was started. Upload it again.`;
}

/**
 * Step 2. put(url, init): GitHub's answer to the call with the key's headers added, or a throw when there was none. { ok: true, path } or { ok: false, line, keyProblem }.
 * A new file only: with no sha GitHub refuses a path that is already there. Never throws, never tries twice.
 */
export async function sendUpload({ kind, text }, { put, repo, tag, nowMs }) {
  const path = uploadPath({ nowMs, tag, kind });
  const body = {
    message: `site upload: a DraftKings ${kind === "showdown" ? "Showdown " : ""}salary file for the cloud job to save`,
    content: toBase64(new TextEncoder().encode(text)),
    branch: "main",
  };
  let r;
  try {
    r = await put(`https://api.github.com/repos/${repo}/contents/${path}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch (e) {
    return {
      ok: false,
      keyProblem: false,
      line: `GitHub did not answer when the file was sent (${e?.message ?? e}), so nothing was started. Upload it again.`,
    };
  }
  if (r.status === 200 || r.status === 201) return { ok: true, path };
  let message = "";
  try {
    message = (await r.json())?.message ?? "";
  } catch {
    message = ""; // no readable body: the status alone is said
  }
  return { ok: false, line: putRefusal(r.status, message, repo), keyProblem: [401, 403, 404].includes(r.status) };
}

/** 8 hex characters from the browser's random source, so two files sent in one second get two folders. */
export const randomTag = () =>
  [...globalThis.crypto.getRandomValues(new Uint8Array(4))].map((b) => b.toString(16).padStart(2, "0")).join("");

/** The cloud job's answer about the file, from its run's steps: { state, tab, line } (tab: "sd=<key>", "slate=<key>" or "" for the main slate), or null when no step carries one. Pure. */
export function uploadOutcome(jobs) {
  for (const s of (jobs ?? []).flatMap((j) => j?.steps ?? [])) {
    if (s?.conclusion === "skipped" || typeof s?.name !== "string" || s.name.includes("${{")) continue;
    const m = STEP_NAME.exec(s.name.trim());
    if (m) return { state: m[1], tab: m[2] ?? "", line: m[3].trim() };
  }
  return null;
}

const SAID_KEY = "nfldfs.uploadSaid";
/** The answer kept over the page's reload, in this tab only, so a line about rows that need a look is not lost with the old page. */
export function saidStore(storageOf = () => globalThis.sessionStorage) {
  const quietly = (fn) => {
    try {
      return fn(storageOf()) ?? null;
    } catch {
      return null; // storage switched off: the new slate shows without the line
    }
  };
  return {
    keep: (text) => quietly((s) => s?.setItem(SAID_KEY, text)),
    peek: () => quietly((s) => s?.getItem(SAID_KEY)),
    drop: () => quietly((s) => s?.removeItem(SAID_KEY)),
  };
}
