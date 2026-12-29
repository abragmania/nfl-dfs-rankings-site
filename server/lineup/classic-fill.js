// Classic Fill the rest (the tester's crawl F19; rules repo ruling 11:21 PM 12-24): from the men Adam has seated or locked on the Classic
// working lineup, the best finishes ranked by the tab's own Build score, best first, as Showdown's Cash Fill the rest does, with figures that
// already exist (no copies estimate, no new model step). It works on both Classic tabs.
//
// The finishes are the Classic engine's own (./multi.js generateLineups): the tab's Build request, his start as locks, FILL_COUNT lineups,
// each differing from every earlier one by at least one man (minimum unique 1, no saved lineups counted), and no bend (`_noBend`): each
// lineup of the batch is the best one no earlier lineup equals that keeps every setting, so the batch is the true top FILL_COUNT by the
// Build's score, and it ends where no other legal finish is left. Settings that shape a batch of lineups (the exposure caps, Min % and Max %,
// Spread defenses, Variance, minimum unique, a rule's share of lineups or maximum exposure above 0) do not apply to one lineup's finishes: they are left out and named in the answer's notes (G62).
//
// Pure and browser-safe: no node modules, no network, no storage, no logging. The route runs the two engine calls in its worker
// (server/app-lineup-routes.js handleLineupFill); a test runs them in line.
//   POST /api/lineup/fill   body {slate, settings}: the Classic Build request as the page sends it (settings.locks his start); writes nothing
import { prepareGenerate } from "./generate-request.js?v=e708989895";

export const FILL_COUNT = 8;
// A start is one to eight men: none leaves nothing to fill around, nine leaves no seat.
const MAX_START = 8;
const round2 = (n) => Math.round(n * 100) / 100;
const RULES_OFF = { starredQbOnly: false, noSameTeamRbs: false, noSameGameRbs: false, noDstVsOwnPlayers: false };
const isNum = (v) => typeof v === "number" && Number.isFinite(v);

// The batch-only settings, with the words the note uses; each is named only when it was set to something.
const BATCH_ONLY = [
  { key: "maxExposure", words: "position caps", set: (v) => v && typeof v === "object" && Object.keys(v).length > 0 },
  {
    key: "playerMaxExposure",
    words: "Max %",
    set: (v) => v && typeof v === "object" && Object.keys(v).length > 0,
  },
  {
    key: "playerMinExposure",
    words: "Min %",
    set: (v) => v && typeof v === "object" && Object.keys(v).length > 0,
  },
  { key: "spreadDst", words: "Spread defenses", set: (v) => v === true },
  { key: "variancePos", words: "Variance", set: (v) => v && typeof v === "object" && Object.keys(v).length > 0 },
  { key: "variance", words: "Variance", set: (v) => isNum(v) && v > 0 },
  { key: "minUnique", words: "Min unique", set: (v) => isNum(v) && v > 1 },
];

const pctOf = (v) => (v && typeof v === "object" && isNum(v.pct) ? v.pct : null);
const idsOf = (v) => (Array.isArray(v) ? v.map(String) : []);

/**
 * The batch settings that say the same for one lineup as for a batch, turned into what they mean for it before the rest are left out: a man's
 * Max % of 0 is an exclude (one he holds keeps his 0, so the engine answers it as Build does: ignored with a note when locked, refused for an Every lineup man), a Min % of 100 an Every lineup man, and a
 * position cap of 0 (as a percent or a count) excludes every man of that position he does not hold. `rows`: the board rows, for positions.
 * Returns { out (the settings with those added and those entries taken out), max, min, caps (the entries left, still batch-only) }. Pure.
 */
function meaningForOne(raw, rows) {
  const out = { ...raw };
  const held = new Set([...idsOf(raw.locks), ...idsOf(raw.includes)]);
  const excludes = new Set(idsOf(raw.excludes));
  const includes = new Set(idsOf(raw.includes));
  const max = {};
  const keptMax = {};
  for (const [id, v] of Object.entries(raw.playerMaxExposure ?? {})) {
    if (pctOf(v) === 0 && held.has(String(id))) keptMax[id] = v;
    else if (pctOf(v) === 0) excludes.add(String(id));
    else if (pctOf(v) === null || pctOf(v) < 100) max[id] = v;
  }
  const min = {};
  for (const [id, v] of Object.entries(raw.playerMinExposure ?? {})) {
    if (pctOf(v) !== null && pctOf(v) >= 100) includes.add(String(id));
    else if (!(pctOf(v) === 0)) min[id] = v;
  }
  const caps = {};
  for (const [pos, v] of Object.entries(raw.maxExposure ?? {})) {
    const zero = v && typeof v === "object" && (v.pct === 0 || v.count === 0);
    if (!zero) {
      if (!(pctOf(v) !== null && pctOf(v) >= 100)) caps[pos] = v;
      continue;
    }
    for (const r of Array.isArray(rows) ? rows : []) {
      const id = String(r?.id ?? "");
      if (id && String(r.pos ?? "").toUpperCase() === pos && !held.has(id)) excludes.add(id);
    }
  }
  if (excludes.size) out.excludes = [...excludes];
  if (includes.size) out.includes = [...includes]; // one also excluded is refused by the request check, as Build refuses a Min % on an excluded man
  if (Object.keys(keptMax).length) out.playerMaxExposure = keptMax;
  const rules = rulesForOne(raw.lineupRules);
  if (rules.shares.length || rules.maxes.length) out.lineupRules = rules.kept;
  return { out, max, min, caps, rules };
}

const givenPct = (v) => !(v === undefined || v === null || v === "");

/**
 * The lineup rules for one lineup's finishes: a rule held to a share of the lineups, or to a maximum exposure above 0, shapes a batch, so it is taken out (its name kept for the
 * note); a 0% maximum is a forbid in every lineup and stays, held in each finish (the engine never gives it way in a fill: multi-batch.js noBend). A rule he switched off, or a
 * value the request check refuses, is passed on as it is. Returns { kept, shares, maxes } (the names taken out).
 */
function rulesForOne(rules) {
  const kept = [];
  const shares = [];
  const maxes = [];
  if (!Array.isArray(rules)) return { kept: rules, shares, maxes };
  for (const r of rules) {
    const live = r && typeof r === "object" && r.on !== false;
    if (!live || r.maxExposure === 0) kept.push(r);
    else if (givenPct(r.share)) shares.push(String(r.name ?? ""));
    else if (givenPct(r.maxExposure)) maxes.push(String(r.name ?? ""));
    else kept.push(r);
  }
  return { kept, shares, maxes };
}

const ruleNamesWords = (names) => names.map((n) => `"${n}"`).join(", ");

/**
 * The Build request's settings for a fill: a man's Max % of 0, a Min % of 100 and a position cap of 0 kept as what they mean for one lineup
 * (meaningForOne), the other batch-only keys taken out and the count set to FILL_COUNT: { settings, notes } (notes: the one sentence naming what
 * was really left out, or none). `rows`: the board rows (positions for a cap of 0). A settings value that is not an object is passed on as it is,
 * for the request check to refuse.
 */
export function fillRequestSettings(raw, rows = []) {
  if (raw === undefined || raw === null) return { settings: { count: FILL_COUNT }, notes: [] };
  if (typeof raw !== "object" || Array.isArray(raw)) return { settings: raw, notes: [] };
  const one = meaningForOne(raw, rows);
  const out = one.out;
  const left = [];
  const leftOf = { maxExposure: one.caps, playerMaxExposure: one.max, playerMinExposure: one.min };
  for (const { key, words, set } of BATCH_ONLY) {
    const value = Object.hasOwn(leftOf, key) ? leftOf[key] : raw[key];
    if (set(value) && !left.includes(words)) left.push(words);
    if (key === "playerMaxExposure" && out.playerMaxExposure !== raw.playerMaxExposure) continue; // a held man's 0, kept for the engine's own answer
    delete out[key];
  }
  if (one.rules.shares.length) left.push(`the share of lineups on ${ruleNamesWords(one.rules.shares)}`);
  if (one.rules.maxes.length) left.push(`the maximum exposure on ${ruleNamesWords(one.rules.maxes)}`);
  out.count = FILL_COUNT;
  const notes = left.length ? [`Not used for finishes, as they shape a batch of lineups: ${left.join(", ")}.`] : [];
  return { settings: out, notes };
}

/**
 * The fill request checked against the board: { error } or { rows, rowById, mode, fillSettings, bestSettings, notes }. `boardRows`, `secondSlate`
 * as prepareGenerate takes them; `rawSettings` the Build request's settings. The checks are the Build's own (prepareGenerate), then the start: one to
 * eight men. fillSettings: the engine's settings for the finishes; bestSettings: the best legal lineup under his excludes alone (count 1), which
 * each finish's percent off best is read against.
 */
export function prepareFill(boardRows, secondSlate, rawSettings) {
  const stripped = fillRequestSettings(rawSettings, boardRows);
  const checked = prepareGenerate(boardRows, secondSlate, stripped.settings);
  if (checked.error) return { error: checked.error };
  const locks = checked.settings.locks ?? [];
  if (locks.length < 1) return { error: "Put a man in the lineup or lock one first; the rest is filled around him." };
  if (locks.length > MAX_START) return { error: "Every seat is filled, so there is nothing to fill." };
  const fillSettings = { ...checked.settings, count: FILL_COUNT, _noBend: true };
  // The best as Showdown's fill reads it: the best legal lineup under his excludes (NO men among them) alone, none of his locks, includes,
  // team limits, stacks or rules, so every finish is at or under it and percent off best is never negative.
  const bestSettings = {
    mode: checked.settings.mode,
    count: 1,
    excludes: checked.settings.excludes ?? [],
    ...(checked.settings.mode === "cash"
      ? {}
      : { rules: { ...RULES_OFF }, stackOwn: 0, stackOwnOrMore: true, stackOpp: 0, stackOppOrMore: true }),
    _noBend: true,
  };
  return {
    rows: checked.rows,
    rowById: checked.rowById,
    mode: checked.settings.mode === "cash" ? "cash" : "gpp",
    fillSettings,
    bestSettings,
    notes: [...stripped.notes, ...checked.notes],
  };
}

/** A built lineup's score on the basis it was ranked by: TwoGun's median on a Cash median build, the raised or cut total where a rule changed it, else the projection; null when missing. */
export function fillScoreOf(lineup, basis) {
  if (basis === "median") return isNum(lineup?.median) ? lineup.median : null;
  if (isNum(lineup?.boost?.proj)) return lineup.boost.proj;
  return isNum(lineup?.proj) ? lineup.proj : null;
}

/**
 * The fill's answer from the two engine results: `fill` (generateLineups on fillSettings) and `best` (on bestSettings; null when not run). Returns {
 *   kind: "gpp" | "cash", basis: "proj" | "median",
 *   finishes: [{ ids (DraftKings slot order), players (enrichGenerateResult's), salary, proj, median?, boost?, score, offBestPct }], best first,
 *   best: the best lineup's score or null, reason: "No legal lineup..." when there is no finish, else null,
 *   stoppedBy: "count" (FILL_COUNT found) | "all" (every legal finish is shown) | "time" (the search's limit ended it), notes }.
 * offBestPct: percent under `best` (two decimals), 0 at it; null when there is no best. `enrich(result)`: the route's enrichGenerateResult over
 * the board (players' names, teams, salaries, projections and ownership). `requestNotes`: prepareFill's notes.
 */
export function classicFillAnswer({ fill, best = null, mode = "gpp", enrich, requestNotes = [] }) {
  const kind = mode === "cash" ? "cash" : "gpp";
  const basis = fill?.basis === "median" ? "median" : "proj";
  const engineNotes = Array.isArray(fill?.notes) ? fill.notes : [];
  // A bent lineup never reaches here (the fill asks for none); one would break a setting, so the list stops before it.
  const made = [];
  for (const l of Array.isArray(fill?.lineups) ? fill.lineups : []) {
    if (l.bent !== undefined && l.bent !== null) break;
    made.push(l);
  }
  const enriched = enrich({ ...fill, lineups: made, notes: [] }).lineups;
  const bestLineup = Array.isArray(best?.lineups) ? best.lineups[0] : null;
  const bestScore = bestLineup && !bestLineup.bent ? fillScoreOf(bestLineup, basis) : null;
  // A search ended early (its time limit, Stop, a failed worker: build-control.js stopSentence) is said as it is, never as no legal lineup.
  const ended = engineNotes.find((n) => /minute limit|^Stopped:|failed part way/.test(String(n))) ?? null;
  const finishes = enriched.map((l) => {
    const score = fillScoreOf(l, basis);
    // Off best on the plain figure (no raise or cut), as the best is read: no rule touches it.
    const plain = basis === "median" ? l.median : l.proj;
    return {
      ...l,
      score,
      offBestPct:
        isNum(bestScore) && bestScore > 0 && isNum(plain) ? round2(((bestScore - plain) / bestScore) * 100) : null,
    };
  });
  let reason = null;
  const notes = [...requestNotes];
  if (!finishes.length) {
    // The engine's "No legal lineup" sentence (its blocker named); else its last note, the pool's own refusal (prepare's fatal sentence).
    const legal = engineNotes.find((n) => String(n).startsWith("No legal lineup"));
    const last = engineNotes.length ? String(engineNotes[engineNotes.length - 1]) : "";
    const used = ended ?? legal ?? last;
    reason = ended
      ? ended
      : legal
        ? legal
        : last
          ? `No legal lineup: ${last.replace(/^./, (c) => c.toLowerCase())}`
          : "No legal lineup.";
    notes.push(...engineNotes.filter((n) => n !== used));
  } else notes.push(...engineNotes);
  return {
    kind,
    basis,
    finishes,
    best: isNum(bestScore) ? round2(bestScore) : null,
    reason,
    stoppedBy: finishes.length >= FILL_COUNT ? "count" : ended ? "time" : "all",
    notes,
  };
}
