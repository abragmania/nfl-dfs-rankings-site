// The Sources page where there is no /api/source-selection: the public site and sample data (D71). On the site the main slate's page keeps its
// choices in the visitor's browser and the board is made there by the app's own ranking code (makeSiteMainApi -> site-src/site-main-sources.js,
// per season and week), and a Showdown game's page the same way (makeSiteShowdownApi -> site-src/site-sd-sources.js, per game); nothing is sent to
// a server. A slate or game whose inputs were not published, and sample data, get the read-only page built from the board it already holds
// (selectionFromBoard). Also the names a source gave that matched nobody on the slate (D27), which the rows show as a small expander.
import { escapeHtml } from "./format.js?v=7e144f0537";
import { activeSlateRows } from "./state.js?v=7e144f0537";
import { slateTeamSet, unmatchedPartsHtml } from "./unmatched.js?v=7e144f0537";
import { sourceIsTicked } from "./sources-page-html.js?v=7e144f0537";
import { SHORT_LABEL } from "./source-labels.js?v=7e144f0537";

export const SAMPLE_NOTE = "This is sample data, so the sources cannot be changed here.";
export const SHOWDOWN_SITE_NOTE =
  "This game's source choices are made in the app: its inputs were not published with it. This shows the sources the published board was built from.";
export const MAIN_SITE_NOTE =
  "The main slate's source choices are made in the app: its inputs were not published with it. This shows the sources the published board was built from.";
export const SITE_QUIET =
  "Changes re-rank the board in your browser from the data published with it. They are kept in this browser only.";
const OFF_WHY = "This source was switched off when the board was published, so nothing was pulled for it.";

// Board source status -> the page's: the board says live/file/ok for a good pull, stale for a kept copy (as server/sources/selection-view.js does).
const BOARD_STATUS = { ok: "ok", live: "ok", file: "ok", stale: "cached", failed: "failed" }; // anything else ("not run", "disabled", ...) reads "not fetched"

/** Whether a board source's weight, or the weight it keeps while unticked, differs from the published one a board carries beside it (publishedWeight, publishedStoredWeight; selectionFromBoard's `edit` form). */
export const isLocallyChanged = (s) =>
  (s.publishedWeight != null && Number(s.publishedWeight) !== Number(s.weight)) ||
  (s.publishedStoredWeight != null &&
    s.storedWeight != null &&
    Number(s.publishedStoredWeight) !== Number(s.storedWeight));

function boardRow(s, total, edit) {
  const positive = [Number(s.weight), Number(s.publishedWeight ?? s.weight)].find((w) => Number.isFinite(w) && w > 0);
  const can = edit.on && s.enabled !== false;
  const whyNot = can ? null : !edit.on ? edit.note : OFF_WHY;
  // TwoGun's cards count as the app's page counts them (selection-view.js twogunRow): the men his board matched, or for ownership the men he lists a number for.
  const matched = s.id === "twogun" ? (s.kind === "ownership" ? s.recordCount : s.matched) : s.matchedCount;
  return {
    id: s.id,
    label: s.label ?? s.id,
    use: sourceIsTicked(s),
    weight: Number(s.storedWeight) > 0 ? Number(s.storedWeight) : (positive ?? 1), // an unticked source shows the weight it keeps
    canTick: can,
    whyNot,
    lastPulled: s.fetchedAt ?? null,
    posted: s.pageUpdated ? { text: String(s.pageUpdated), where: null } : null,
    coverage: Number.isFinite(matched) && total > 0 ? { matched, total } : null,
    status: BOARD_STATUS[s.status] ?? "not fetched",
    note: s.note ?? "",
  };
}

// The classic Ownership box shows a source's short name with its own label as the hover (labelFull), as the app's page does (👁 round 5, V5).
const shortNamed = (kind, row) =>
  kind === "ownership" && SHORT_LABEL[row.id] && SHORT_LABEL[row.id] !== row.label
    ? { ...row, label: SHORT_LABEL[row.id], labelFull: row.label }
    : row;

const boardSection = (kind, title, method, list, total, edit) => ({
  kind,
  title,
  method,
  gaps: null,
  sources: list.map((s) => shortNamed(kind, boardRow(s, total, edit))),
});

function presetOf(mode, changed) {
  if (mode == null) return null; // the board does not say: the page draws no preset control
  if (changed > 0) return "custom";
  return mode === "twogun" ? "twogun" : mode === "current" ? "ours" : "custom";
}

/**
 * The selection shape built from the board a page already holds. `opts.edit`: true on the public site's classic page, where ticks and weights
 * are kept in the browser; otherwise (a Showdown game whose inputs were not published, sample data) the page is read-only with `opts.note` saying why.
 * A kicker card is not a row. "posted" is the card's pageUpdated where it has one, else not stated.
 */
export function selectionFromBoard(board, showdown, opts = {}) {
  const edit = {
    on: Boolean(opts.edit) && !showdown,
    note: opts.note ?? (showdown ? SHOWDOWN_SITE_NOTE : SAMPLE_NOTE),
  };
  const total = (board?.rows ?? []).length;
  const sources = board?.sources ?? [];
  const sections = [
    boardSection(
      "projection",
      "Projections",
      board?.recipes?.projection ?? "",
      sources.filter((s) => s.kind === "projection"),
      total,
      edit,
    ),
  ];
  if (showdown) {
    const own = (board?.ownershipSources ?? []).map((s) => ({
      ...s,
      matchedCount: (s.rows ?? []).length,
      status: s.status ?? ((s.rows ?? []).length ? "ok" : "not run"),
    }));
    sections.push(
      boardSection("sdOwnFlex", "Ownership, FLEX", "", own, total, edit),
      boardSection("sdOwnCpt", "Ownership, Captain", "", own, total, edit),
    );
  } else {
    sections.push(
      boardSection(
        "ownership",
        "Ownership",
        board?.recipes?.ownership ?? "",
        sources.filter((s) => s.kind === "ownership"),
        total,
        edit,
      ),
    );
  }
  const changed = edit.on ? sources.filter(isLocallyChanged).length : 0;
  return {
    preset: presetOf(board?.mode?.active, changed),
    appliesTo: "",
    writable: edit.on,
    note: edit.on ? "" : edit.note,
    quiet: edit.on ? SITE_QUIET : "",
    sections,
    shownOnly: [],
    siteLocal: { changed },
    // Each game keeps its own choices (Adam 2026-10-20): a Showdown page says so and keeps its "apply to every game" button. A page built
    // here is never editable for a Showdown game (edit.on is false), so the button is drawn disabled, and the page's note says why: on the
    // public site that this game's inputs were not published (D71), on sample data that nothing can be changed.
    scopeKind: showdown ? "showdown" : "classic",
  };
}

// ---------- the main slate's page on the site ----------

/**
 * The page's api (get/post) for the main slate on the public site (D71): the choices are kept in the visitor's browser and the board is made again there by the
 * app's own ranking code (site-src/site-main-sources.js, reached through the site's postSources with { slate: "main", op }). `fns`: { postSources }. Each call answers
 * the page body the app's route would, or throws the app's own sentence. `probe()` says whether the slate's inputs were published: { ok: true } or { problem }
 * (the sentence the read-only page shows). The classic page has no "apply to every game" (the app's has none either).
 */
export function makeSiteMainApi(fns) {
  const body = async (patch) => {
    const r = await fns.postSources({ slate: "main", ...patch });
    if (!r || r.ok === false || !r.body)
      throw new Error(r?.error?.message ?? "The source choices could not be read on this device.");
    return { ...r.body, quiet: SITE_QUIET, siteLocal: { changed: r.body.siteLocal?.changed ?? 0 } };
  };
  return {
    get: () => body({ op: "read" }),
    post: (_slate, change) => body({ op: "change", change }),
    probe: async () => {
      const r = await fns.postSources({ slate: "main", op: "probe" });
      return r && r.ok !== false ? { ok: true } : { problem: r?.error?.message ?? MAIN_SITE_NOTE };
    },
  };
}

// ---------- a Showdown game's page on the site ----------

/**
 * The page's api (get/post/applyAll) for a Showdown game on the public site (D71): the choices are kept in the visitor's browser and the game's board is made again there
 * (site-src/site-sd-sources.js, reached through the site's postSources with { showdown: <game key>, op }). `fns`: { postSources }. Each call answers the page body the app's
 * route would, or throws the app's own sentence. `probe(slate)` says whether the game's inputs were published: { ok: true } or { problem } (the sentence the read-only page shows).
 */
export function makeSiteShowdownApi(fns) {
  const body = async (patch) => {
    const r = await fns.postSources(patch);
    if (!r || r.ok === false || !r.body)
      throw new Error(r?.error?.message ?? "The source choices could not be read on this device.");
    // As the classic page on the site: the line that changes are kept in this browser only, and (with the visitor's own choices showing) the count and the one button that puts them back.
    return { ...r.body, quiet: SITE_QUIET, siteLocal: { changed: r.body.siteLocal?.changed ?? 0 } };
  };
  return {
    get: (slate) => body({ showdown: slate, op: "read" }),
    post: (slate, change) => body({ showdown: slate, op: "change", change }),
    applyAll: (slate) => body({ showdown: slate, op: "apply-all" }),
    probe: async (slate) => {
      const r = await fns.postSources({ showdown: slate, op: "probe" });
      return r && r.ok !== false ? { ok: true } : { problem: r?.error?.message ?? SHOWDOWN_SITE_NOTE };
    },
  };
}

// ---------- the names no player matched (D27) ----------

function slateOf(ctx) {
  const board = ctx.board;
  const gameTeams = ctx.showdown ? [board?.game?.away, board?.game?.home].filter(Boolean) : [];
  if (gameTeams.length === 2)
    return { teams: slateTeamSet(gameTeams.map((team) => ({ team }))), rows: board.rows ?? [] };
  const rows = ctx.showdown ? (board?.rows ?? []) : activeSlateRows(board);
  return { teams: slateTeamSet(rows), rows };
}

/**
 * Row key ("projection/sleeper") -> the expander HTML for the names that source gave and no player matched: those that could be on the slate
 * in the open list, the rest behind a closed list with its count (D27 as amended 2026-10-10). A source with none gets no entry. A kicker
 * card "k:<id>" adds its names to the row of the projection source <id>.
 */
export function unmatchedRows(ctx, data) {
  const out = new Map();
  const cards = ctx.board?.sources ?? [];
  const { teams, rows } = slateOf(ctx);
  for (const sec of data?.sections ?? []) {
    if (sec.kind !== "projection" && sec.kind !== "ownership") continue;
    for (const s of sec.sources) {
      const own = cards.find((c) => c.id === s.id && c.kind === sec.kind);
      const kick = sec.kind === "projection" ? cards.find((c) => c.kind === "kicker" && c.id === `k:${s.id}`) : null;
      const names = [...(own?.unmatchedNames ?? []), ...(kick?.unmatchedNames ?? [])];
      const parts = unmatchedPartsHtml(names, teams, rows, escapeHtml);
      if (parts.listHtml || parts.offSlateHtml)
        out.set(`${sec.kind}/${s.id}`, `${parts.listHtml}${parts.offSlateHtml}`);
    }
  }
  return out;
}
