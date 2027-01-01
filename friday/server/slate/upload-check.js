// The checks on an uploaded DraftKings salary file, one copy for the app's two upload routes (server/app-upload.js, server/showdown/routes.js), the public site's browser
// (site-src/site-pull.js, before anything is sent) and the cloud job (tools/cloud_upload.mjs, before anything is saved). Pure: no disk, no network, so the browser loads it
// as it is (tools/publish.mjs enginePlan). A file is refused only as the app refuses it; dates and kickoffs are taken as the file writes them (D13, D30).
import { detectSlateType } from "./slate-type.js?v=355418967d";
import { parseSalaries } from "./parse-salaries.js?v=355418967d";
import { parseShowdownSalaries } from "../showdown/parse-file.js?v=355418967d";

/** The largest salary file taken, in the app and from the site. */
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
export const TOO_LARGE_MESSAGE = "CSV upload exceeds 5 MB.";

const MIXED_MESSAGE =
  "This file mixes showdown (Captain/FLEX) rows with classic rows; upload one DraftKings export at a time.";
const WRONG_MESSAGE = {
  main: "This is a showdown file; it is loaded as a showdown, not as the classic slate.",
  showdown: "This is not a showdown file (it has no Captain/FLEX rows); use the classic Upload CSV.",
};

/** Classic and showdown never overlap (D39): { code, message } when `text` is not the kind of file asked for ("main" or "showdown"), else null. */
export function wrongSlateType(kind, text) {
  const type = detectSlateType(text);
  if (type === "mixed") return { code: "WRONG_SLATE_TYPE", message: MIXED_MESSAGE };
  return (type === "showdown") === (kind === "showdown")
    ? null
    : { code: "WRONG_SLATE_TYPE", message: WRONG_MESSAGE[kind] };
}

/** The file read with `parse`: { slate }, or { refusal: { code, message } } for one that cannot be read or holds no players (a junk file must never replace a good slate). */
export function readSalaryUpload(parse, text, now = new Date()) {
  let slate;
  try {
    slate = parse(text, { now });
  } catch (e) {
    return { refusal: { code: "PARSE_FAILED", message: `Could not parse CSV: ${e.message}` } };
  }
  if (!Array.isArray(slate?.players) || slate.players.length === 0)
    return { refusal: { code: "PARSE_FAILED", message: "The CSV parsed but contained no players." } };
  return { slate };
}

/** Every check together, as the site and the cloud job make them on a file's text: { slate } or { refusal: { code, message } }. kind: "main" or "showdown". */
export function checkUpload(kind, text, now = new Date()) {
  if (new TextEncoder().encode(text).length > MAX_UPLOAD_BYTES)
    return { refusal: { code: "PAYLOAD_TOO_LARGE", message: TOO_LARGE_MESSAGE } };
  const wrong = wrongSlateType(kind, text);
  if (wrong) return { refusal: wrong };
  return readSalaryUpload(kind === "showdown" ? parseShowdownSalaries : parseSalaries, text, now);
}

// ---------- where a file sent from the site waits for the cloud job ----------
/** Each file sent from the site gets its own folder here: data/cloud/uploads/salary/<UTC stamp>-<8 hex>/<main|showdown>.csv. The cloud job removes it once it is dealt with. */
export const UPLOAD_PREFIX = "data/cloud/uploads/salary/";
const UPLOAD_PATH = /^(data\/cloud\/uploads\/salary\/\d{8}T\d{6}Z-[0-9a-f]{8})\/(main|showdown)\.csv$/;

/** The path the site writes: nowMs (the browser's clock, only a label), tag (8 hex characters, so two files in one second never meet), kind. */
export function uploadPath({ nowMs, tag, kind }) {
  const stamp = new Date(nowMs)
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d+Z$/, "Z");
  return `${UPLOAD_PREFIX}${stamp}-${tag}/${kind}.csv`;
}

/** The path the cloud job was started with, checked: { rel, folder, kind }, or null for anything the site does not write. No other path is ever read. */
export function readUploadPath(p) {
  const m = typeof p === "string" ? UPLOAD_PATH.exec(p) : null;
  return m ? { rel: p, folder: m[1], kind: m[2] } : null;
}
