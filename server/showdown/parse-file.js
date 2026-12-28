// The Showdown salary file's reader, with no disk and no network, so the app, the tools and the public site's browser read a file with the same code (server/showdown/parse.js
// hands all of it on and adds the week, which needs ESPN). The rules it carries over from classic (D13, D27, D4) are listed there.
import { parseSalaries } from "../slate/parse-salaries.js?v=11b095b291";

/** <season>-w<NN|XX>-<AWAY><HOME>, e.g. 2026-w03-ATLGB. */
export const SHOWDOWN_KEY_RE = /^\d{4}-w(\d{2}|XX)-[A-Z]{2,3}[A-Z]{2,3}$/;

export function isShowdownKey(s) {
  return typeof s === "string" && SHOWDOWN_KEY_RE.test(s);
}

/** The folder / file key for one showdown slate: data/showdown/<key>/. Throws when the slate has no single game. */
export function showdownKey(slate) {
  const game = slate?.games?.length === 1 ? slate.games[0] : null;
  if (!game) throw new Error("showdownKey: the slate must carry exactly one game");
  if (!Number.isInteger(slate.season)) throw new Error("showdownKey: the slate has no season");
  const ww = Number.isInteger(slate.week) ? String(slate.week).padStart(2, "0") : "XX";
  return `${slate.season}-w${ww}-${game.away}${game.home}`;
}

const pairKey = (p) => `${p.nameKey}|${p.team}|${p.pos}`;
const slotOf = (p) => {
  const rp = (p.rosterPositions ?? []).map((s) => String(s).trim().toUpperCase());
  if (rp.includes("CPT")) return "CPT";
  if (rp.includes("FLEX")) return "FLEX";
  return null;
};

function person(flex, cpt) {
  const base = flex ?? cpt;
  return {
    // The FLEX row's DraftKings ID is the person's id; an orphan Captain row uses its own ID (D27: kept).
    id: flex ? flex.id : cpt.id,
    cptId: cpt ? cpt.id : null,
    name: base.name,
    nameKey: base.nameKey,
    lastKey: base.lastKey,
    team: base.team,
    opp: base.opp ?? null,
    pos: base.pos,
    status: base.status ?? null,
    ...(Object.hasOwn(base, "salaryStatus") ? { salaryStatus: flex?.salaryStatus ?? cpt?.salaryStatus ?? null } : {}), // DraftKings' Status column as written, file content only, never a status (Adam 12:13 AM 11-26: only salaries come from the DraftKings upload; injuries come from injury sources)
    salary: flex ? flex.salary : null,
    cptSalary: cpt ? cpt.salary : null,
    avgPointsPerGame: base.avgPoints ?? null,
    // The same number under the salary file's parsed name; a column, never a projection (blend.js).
    avgPoints: base.avgPoints ?? null,
    gameId: base.gameId ?? null,
    kickoffUtc: base.kickoffUtc ?? null,
  };
}

/**
 * Parses a showdown CSV. Returns { season, week: null, games: [one game], players: [person], warnings }.
 * Throws (code NOT_SHOWDOWN) unless the file holds exactly one game. The week is always null here, as in
 * classic; parse.js resolveShowdownWeek() fills it in.
 */
export function parseShowdownSalaries(text, { now } = {}) {
  const slate = parseSalaries(text, { now });
  if (slate.games.length !== 1) {
    const e = new Error(`A showdown CSV holds exactly one game; this file has ${slate.games.length}.`);
    e.code = "NOT_SHOWDOWN";
    throw e;
  }
  const warnings = [...slate.warnings];
  const flexByKey = new Map();
  const cptByKey = new Map();
  const order = [];
  const push = (map, key, p) => {
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(p);
  };
  for (const p of slate.players) {
    const key = pairKey(p);
    if (!order.includes(key)) order.push(key);
    let slot = slotOf(p);
    if (!slot) {
      warnings.push({
        code: "NOT_SHOWDOWN_ROW",
        message: `Roster Position "${(p.rosterPositions ?? []).join("/")}" for ${p.name} is neither CPT nor FLEX; kept as a FLEX row`,
        id: p.id,
        name: p.name,
      });
      slot = "FLEX";
    }
    push(slot === "CPT" ? cptByKey : flexByKey, key, p);
  }

  // Fold in CSV order of first appearance; two same-name rows on one team at one position pair up in file order.
  const players = [];
  for (const key of order) {
    const flexes = flexByKey.get(key) ?? [];
    const cpts = cptByKey.get(key) ?? [];
    const n = Math.max(flexes.length, cpts.length);
    for (let i = 0; i < n; i++) {
      const f = flexes[i] ?? null;
      const c = cpts[i] ?? null;
      if (!f)
        warnings.push({
          code: "ORPHAN_CPT",
          message: `${c.name} (${c.team}) has a Captain row but no FLEX row; kept with no FLEX price`,
          id: c.id,
          name: c.name,
        });
      if (!c)
        warnings.push({
          code: "ORPHAN_FLEX",
          message: `${f.name} (${f.team}) has a FLEX row but no Captain row; kept with no Captain price`,
          id: f.id,
          name: f.name,
        });
      players.push(person(f, c));
    }
  }
  return { season: slate.season, week: null, games: slate.games, players, warnings };
}
