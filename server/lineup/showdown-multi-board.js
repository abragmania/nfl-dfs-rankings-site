// The Showdown Optimizer engine's board and its proofs, moved out of showdown-multi.js unchanged when that file passed the
// 600-line cap (RULES.md R87, 2026-11-30): the $50,000 cap, Max per team's test and the locked men's team check, a lineup's
// man-and-slot identity (slotKey), the board's candidates and lookups (showdownBoard), the hard-rule checker run on every
// lineup (checkShowdownLineup), the Max % / Min % reader (pctMap), a figure build's projection total, the batch's Captain and
// FLEX exposure (exposureOf), and the small number and id helpers the engine shares with them. showdown-multi.js imports these
// and re-exports the public ones, so every caller still imports from showdown-multi.js. Pure: no network, no clock, no file.
import { showdownCandidates, rosterable, SHOWDOWN_SLOTS, SHOWDOWN_MAX_FROM_TEAM, CPT_MULTIPLIER } from "./showdown.js?v=d67cc79675";

export const SHOWDOWN_CAP = 50000;

export const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);
export const round2 = (n) => Math.round(n * 100) / 100;
export const cmpId = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const hasId = (v) => v !== null && v !== undefined && String(v) !== "";

export const MAX_PER_TEAM_SENTENCE = "Max per team must be 3, 4 or 5.";
/** Max per team is the whole number 3, 4 or 5 (the request route and the engine share this one test). */
export const maxPerTeamOk = (v) => v === 3 || v === 4 || v === 5;
/** `teams`: the team of each locked man. The sentence when more of them share one team than Max per team allows, else null. */
export function lockedTeamBreak(teams, maxPerTeam) {
  const n = new Map();
  for (const t of teams) n.set(t, (n.get(t) ?? 0) + 1);
  const over = [...n].find(([, k]) => k > maxPerTeam);
  return over ? `${over[1]} of the locked men are from ${over[0]} but Max per team is ${maxPerTeam}.` : null;
}

/** A lineup's identity pair for one man: his slot and his person id (Adam 2026-10-18). One function, so the identity
 *  rule has one home. */
export function slotKey(slot, personId) {
  return `${slot === "CPT" ? "CPT" : "FLEX"}:${personId}`;
}

export function idList(value) {
  if (value === null || value === undefined) return [];
  const arr = Array.isArray(value) ? value : [value];
  const out = [];
  for (const item of arr) {
    const id = item && typeof item === "object" ? (item.id ?? item.playerId) : item;
    if (!hasId(id)) continue;
    const s = String(id).trim();
    if (s !== "" && !out.includes(s)) out.push(s);
  }
  return out;
}

/**
 * The board's candidates and lookups, shared by the engine and the checker: every row becomes a Captain and a FLEX
 * candidate (showdown.js showdownCandidates). personOf maps a FLEX id or a Captain id to the row's person id; a FLEX id
 * in `excludes` takes the person out (both roles), a Captain id only his Captain.
 */
export function showdownBoard(rows, excludesInput = []) {
  const byCand = new Map();
  const rowOfPerson = new Map();
  const personOf = new Map();
  const candidates = [];
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!row || !hasId(row.id)) continue;
    const person = String(row.id);
    rowOfPerson.set(person, row);
    personOf.set(person, person);
    if (hasId(row.cptId)) personOf.set(String(row.cptId), person);
    for (const c of showdownCandidates(row)) {
      candidates.push(c);
      byCand.set(c.id, c);
    }
  }
  const excludeIds = new Set(idList(excludesInput));
  const personOut = new Set([...excludeIds].filter((id) => rowOfPerson.has(id)));
  const excluded = new Set(excludeIds);
  for (const c of candidates) if (personOut.has(c.personId)) excluded.add(c.id);
  return {
    candidates,
    byCand,
    rowOfPerson,
    personOf,
    excluded,
    teams: [...new Set(candidates.map((c) => c.team))].sort(),
  };
}

/**
 * The hard rules, proved on one finished lineup. `lineup`: { slots: [{slot, id}], salary, proj } (candidate ids, the
 * Captain's being his Captain id). `ctx`: { board (showdownBoard), cap, locks: Set, excludes? (board.excluded),
 * maxPerTeam? (default 5), teamLimits? (Map team -> {min, max}, showdown.js readTeamLimits; a team's Max replaces
 * maxPerTeam for it), canRoster? (candidate -> boolean, default rosterable; a median build passes its own),
 * includes? (Set of person ids: each must be in the lineup once, at either role; showdown-includes.js) }.
 * Returns the broken rules as sentences; an empty list means the lineup is legal. Pure.
 */
export function checkShowdownLineup(lineup, ctx) {
  const problems = [];
  const { board } = ctx;
  const cap = Math.min(SHOWDOWN_CAP, num(ctx.cap) ?? SHOWDOWN_CAP); // never above DraftKings' $50,000 (Adam 2026-10-18)
  const locks = ctx.locks ?? new Set();
  const includes = ctx.includes ?? new Set();
  const slots = Array.isArray(lineup?.slots) ? lineup.slots : [];
  if (slots.length !== SHOWDOWN_SLOTS.length)
    problems.push(`the lineup has ${slots.length} men, not ${SHOWDOWN_SLOTS.length}`);
  if (slots.filter((s) => s.slot === "CPT").length !== 1) problems.push("the lineup does not have exactly one Captain");
  if (slots.filter((s) => s.slot === "FLEX").length !== SHOWDOWN_SLOTS.length - 1)
    problems.push(`the lineup does not have exactly ${SHOWDOWN_SLOTS.length - 1} FLEX`);
  const men = [];
  const seen = new Set();
  let salary = 0;
  let proj = 0;
  for (const s of slots) {
    const c = board.byCand.get(String(s.id));
    if (!c) {
      problems.push(`${s.id} is not a candidate on this board`);
      continue;
    }
    men.push(c);
    if ((s.slot === "CPT") !== (c.pos === "CPT"))
      problems.push(`${c.name} is in a ${s.slot} slot but his ${c.pos === "CPT" ? "Captain" : "FLEX"} row`);
    if (seen.has(c.personId)) problems.push(`${c.name} is in the lineup twice`);
    seen.add(c.personId);
    const row = board.rowOfPerson.get(c.personId);
    const price = c.pos === "CPT" ? row.cptSalary : row.salary;
    if (num(price) === null || c.salary !== price)
      problems.push(`${c.name}'s price is not the salary file's ${c.pos === "CPT" ? "Captain" : "FLEX"} price`);
    salary += num(c.salary) ?? 0;
    if (c.pos === "CPT") {
      const base = num(row.proj);
      if (base !== null && Math.abs(c.proj - base * CPT_MULTIPLIER) > 1e-9)
        problems.push(`${c.name}'s Captain points are not ${CPT_MULTIPLIER}x his projection`);
    }
    proj += num(c.proj) ?? 0;
    // Adam 2026-10-18 and D45: status never filters; a projection of 0 or less, or none, is never auto-rostered.
    if (!locks.has(c.id) && !includes.has(c.personId) && !(ctx.canRoster ?? rosterable)(c))
      problems.push(`${c.name} has no projection above 0 or no price and is not locked`);
    if (board.excluded.has(c.id)) problems.push(`${c.name} is excluded`);
  }
  if (salary > cap)
    problems.push(`the lineup costs $${salary.toLocaleString("en-US")}, over the $${cap.toLocaleString("en-US")} cap`);
  if (lineup && num(lineup.salary) !== null && lineup.salary !== salary)
    problems.push(`the lineup reports $${lineup.salary} but its men cost $${salary}`);
  if (lineup && num(lineup.proj) !== null && Math.abs(lineup.proj - proj) > 0.011)
    problems.push(`the lineup reports ${lineup.proj} points but its men score ${round2(proj)}`);
  const perTeam = new Map();
  for (const c of men) perTeam.set(c.team, (perTeam.get(c.team) ?? 0) + 1);
  for (const team of board.teams) if (!perTeam.get(team)) problems.push(`the lineup has no one from ${team}`);
  // A team's own Max (ctx.teamLimits, already lifted for the locks) replaces Max per team for it; its Min is proved too.
  for (const [team, n] of perTeam)
    if (n > (ctx.teamLimits?.get(team)?.max ?? ctx.maxPerTeam ?? SHOWDOWN_MAX_FROM_TEAM))
      problems.push(`the lineup has ${n} men from ${team}`);
  for (const [team, l] of ctx.teamLimits ?? [])
    if ((perTeam.get(team) ?? 0) < l.min)
      problems.push(`the lineup has ${perTeam.get(team) ?? 0} men from ${team}, under its Min of ${l.min}`);
  for (const id of locks)
    if (!slots.some((s) => String(s.id) === id))
      problems.push(`the locked ${board.byCand.get(id)?.name ?? id} is missing`);
  for (const p of includes)
    if (!men.some((c) => c.personId === p))
      problems.push(`the included ${board.rowOfPerson.get(p)?.name ?? p} is missing`);
  return problems;
}

/** One Max % or Min % setting ({"<id>": {pct}}) as a Map of candidate id -> {n, pct} for one role. The engine's own
 *  guard for callers that skip the route's checks (generate-request.js); classic multi.js keeps its own copy. */
export function pctMap(given, role, count, toLineups, board, word, notes) {
  const out = new Map();
  for (const [rawId, raw] of Object.entries(given && typeof given === "object" && !Array.isArray(given) ? given : {})) {
    if (raw === undefined || raw === null) continue;
    const id = String(rawId).trim();
    const pct = raw && typeof raw === "object" ? num(raw.pct) : null;
    if (!id || pct === null || pct < 0 || pct > 100) {
      notes.push(
        `The ${role === "CPT" ? "Captain" : "FLEX"} ${word} exposure for player ${id} must be given as {pct} from 0 to 100; ${JSON.stringify(raw)} was ignored.`,
      );
      continue;
    }
    const person = board.personOf.get(id);
    const row = person === undefined ? null : board.rowOfPerson.get(person);
    const candId = row ? (role === "CPT" ? (hasId(row.cptId) ? String(row.cptId) : null) : String(row.id)) : null;
    // A Captain-only row's id is his Captain id, so the candidate's own role must match the setting's.
    const cand = candId === null ? null : board.byCand.get(candId);
    if (!cand || (cand.pos === "CPT") !== (role === "CPT")) {
      notes.push(
        `The ${role === "CPT" ? "Captain" : "FLEX"} ${word} exposure for player ${id} was ignored: he has no ${role === "CPT" ? "Captain" : "FLEX"} row on this board.`,
      );
      continue;
    }
    out.set(candId, { n: toLineups(pct, count), pct });
  }
  return out;
}

export const roleWord = (c) => (c.pos === "CPT" ? "Captain" : "FLEX");

/** A figure build's projection total: null when any of the six men has no projection of his own (flagged "no projection"
 *  or none), never a partial sum (cash 2b fix, 2026-10-17). */
export function projTotal(men) {
  const known = (c) =>
    num(c.proj) !== null && (num(c.override?.proj) !== null || !(c.flags ?? []).includes("no projection"));
  return men.every(known) ? round2(men.reduce((a, c) => a + c.proj, 0)) : null;
}

/** Per man, how many lineups of this batch held him as Captain and how many as FLEX: two figures, never summed (Adam
 *  2026-10-18). Most Captain lineups first, then most FLEX, then id. */
export function exposureOf(lineups) {
  const byPerson = new Map();
  for (const l of lineups) {
    for (const sl of l.slots) {
      const e = byPerson.get(sl.personId) ?? { personId: sl.personId, cpt: 0, flex: 0 };
      if (sl.slot === "CPT") e.cpt++;
      else e.flex++;
      byPerson.set(sl.personId, e);
    }
  }
  return [...byPerson.values()].sort((a, b) => b.cpt - a.cpt || b.flex - a.flex || cmpId(a.personId, b.personId));
}
