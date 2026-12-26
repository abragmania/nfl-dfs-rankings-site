// The Optimizer engine's per-lineup lists: exposure caps, then dominance trimming (split from multi-search.js under R87 when R88's Max total own
// pushed it past 600 lines, moved not edited; see multi.js for the search's description). multi-search.js re-exports both names it exported.
// Internal to multi.js under R87: import through multi.js, never from this file.
import { MAX_AT } from "./soft.js?v=33e504a4c6"; // pure; Min % and soft rules
import { POSITIONS, cmpId, ownStackActive, oppStackActive } from "./multi-settings.js?v=33e504a4c6";

// --------------------------------------------------------------------------------------------------------
// Per-lineup lists: exposure caps, then dominance trimming
// --------------------------------------------------------------------------------------------------------

/** Per-player Max % (D74, this batch only) as lineup counts by DK key; two rows of one man take the smaller cap. */
function playerCapsByKey(keyOfId, playerCap) {
  const out = new Map();
  for (const [id, { n }] of playerCap) {
    const key = keyOfId.get(id);
    if (key !== undefined) out.set(key, Math.min(n, out.get(key) ?? Infinity));
  }
  return out;
}

function availableLists(st, opts, counts, prev) {
  const out = { trimmed: 0, overCap: new Set() };
  const playerCapN = st.playerCapN;
  for (const pos of POSITIONS) {
    let capN = opts.capCount[pos];
    if (pos === "DST" && st.spreadCap !== null) capN = Math.min(capN ?? Infinity, st.spreadCap);
    let list = st.byPos[pos];
    // Adam 2026-10-18: a must teammate is exempt from his position's cap; at or over it he is listed in overCap, which
    // searchOne's canAdd opens only behind a quarterback whose rule names him. His own Max % below still holds.
    if (capN !== undefined) {
      list = list.filter((c) => {
        if ((counts.get(c.key) ?? 0) < capN) return true;
        if (pos === "DST" || !st.mustKeys.has(c.key)) return false; // Spread defenses' cap is not a Max % and stays
        out.overCap.add(c.key);
        return true;
      });
    }
    if (playerCapN.size)
      list = list.filter((c) => !playerCapN.has(c.key) || (counts.get(c.key) ?? 0) < playerCapN.get(c.key));
    if (!opts.noTrim) {
      const kept = trimPosition(list, pos, st, opts, prev);
      out.trimmed += list.length - kept.length;
      list = kept;
    }
    out[pos] = list;
  }
  return out;
}

/**
 * Drops the players at one position that can never be in the best lineup. Player p is dropped when it has
 * "dominators": players q of the same position, not locked, still available, in no earlier lineup, with
 * salary(q) <= salary(p) and projection(q) >= projection(p), strictly better on one of them or tied on both with
 * a smaller id. For any legal lineup M holding p,
 * M - p + q is cheaper or equal, projects at least as much and ranks strictly ahead of M; it is legal whenever
 * q is not already in M and q's team is not blocked by a team rule. So p can go once, for every possible M, at
 * least one dominator survives both:
 *   - at most need - 1 dominators are in M already (need = the most non-locked players of this position a
 *     lineup can hold);
 *   - the team rules block at most `b` whole teams: the quarterback's team and the team he faces while a D73 stack
 *     count binds (1 each, since a player from either changes the counts), the other backs' teams (2) and games
 *     (4 teams), the defense's opponent (1), teams at the per-team cap (8 / cap), and the one game the rest of M
 *     might sit in (2). For a defense: the teams of M's
 *     eight offensive players (8), the game (2), the per-team cap. D76: the per-team cap never blocks the
 *     quarterback's team or the team he faces, so it blocks only other teams, each holding `cap` of M's eight
 *     others; 8 / cap still bounds them, and a replacement from an exempt team is fine for the cap (any stack
 *     effect is already counted above). Cash mode job 1, 2026-10-17: with capAllTeams every team is capped, the
 *     quarterback's included; a team at the cap still holds `cap` of M's eight others, so 8 / cap stays a valid
 *     bound, and with the stacks and roster rules off the stack and rule terms (and the stack-counted guard) drop to 0.
 *     A team's own at-most rule replaces the cap for that team (Adam 12:58 PM 12-06, multi-search.js teamCapsOf); 8 / cap still holds unchanged: a
 *     cross-team dominator must share p's rule signature, so it never comes from a team with a team rule, and every team it can come from keeps `cap`.
 *   A dominator from p's OWN team keeps every team rule and both stack counts exactly as they were (every back,
 *   receiver and tight end counts alike, D55 as amended 2026-10-17), so `need` same-team dominators are always
 *   enough. Cross-team dominators are not used for a quarterback (his team decides the stack) or for a player who
 *   may count toward the stack (taking him out would change the count). A dominator in an
 *   earlier lineup could make M - p + q a repeat, so only unused players count. The test file checks that
 *   trimming never changes the answer.
 *   Per-QB entries (qb-stacks.js): marked players and entry QBs are never dropped or used as replacements; their teams are guarded as stack teams.
 *   R88 Max total own: with the limit set a dominator must also own no more than p, so M - p + q keeps M's own total or less.
 *   Group limits and if-then rules: a dominator must sit in exactly the same counted sets as p, so M - p + q leaves every set's count, and so every rule's IF and THEN, as in M.
 *   Raises and cuts: their sets are counted sets too, so q takes the same factor as p in M - p + q and every other man keeps his; q's own figure (plainScore) must be at least p's
 *   as well as his search bound, so q's raised or cut figure is at least p's (a factor never below zero keeps the order).
 */
function trimPosition(list, pos, st, opts, prev) {
  if (list.length <= 1) return list;
  const rules = opts.rules;
  const countRules = st.countRules?.length > 0;
  const lineupRules = st.lineupRules?.length > 0;
  const ownLimited = st.maxOwnU !== null && st.maxOwnU !== undefined;
  const need = Math.max(1, MAX_AT[pos] - st.locksAt[pos]);
  const perTeamCap = opts.maxPerTeam ? Math.floor(8 / opts.maxPerTeam) : 0;
  const globalOwn = ownStackActive(opts);
  const globalOpp = oppStackActive(opts);
  const ownActive = globalOwn || st.entryOwnTeams.size > 0;
  const oppActive = globalOpp || st.entryOppTeams.size > 0;
  let b;
  if (pos === "QB") b = Infinity;
  else if (pos === "DST") b = (rules.noDstVsOwnPlayers ? 8 : 0) + 2 + perTeamCap;
  else {
    // D73: a replacement from the quarterback's team or the team he faces could change the stack counts.
    b = (ownActive ? 1 : 0) + (oppActive ? 1 : 0) + (rules.noDstVsOwnPlayers ? 1 : 0) + 2 + perTeamCap;
    if (pos === "RB") {
      b += (rules.noSameTeamRbs ? 2 : 0) + (rules.noSameGameRbs ? 4 : 0);
    }
  }
  const fixed = (c) => st.protectedKeys.has(c.key) || (pos === "QB" && c.rule);
  const usable = list.filter((q) => !prev.usedKeys.has(q.key) && !fixed(q));
  const kept = [];
  for (const p of list) {
    if (fixed(p)) {
      kept.push(p);
      continue;
    }
    const entryOwn = st.entryOwnTeams.has(p.teamIx);
    let sameTeam = 0;
    let total = 0;
    const byTeam = new Map();
    for (const q of usable) {
      if (q === p) continue;
      // D76: a quarterback's game decides which teams the per-team cap skips, so his dominator must face the same team.
      if (pos === "QB" && q.oppIx !== p.oppIx) continue;
      if (q.salary > p.salary || q.score < p.score) continue;
      if (q.salary === p.salary && q.score === p.score && cmpId(q.id, p.id) >= 0) continue;
      if (countRules && q.crSig !== p.crSig) continue; // a swap must leave every team, game and ownership count as it was
      if (lineupRules && q.lrSig !== p.lrSig) continue; // and every count a group limit or if-then rule reads, so each rule's IF and THEN come out the same
      if (st.boosting && (q.plainScore ?? q.score) < (p.plainScore ?? p.score)) continue; // raises and cuts: in the same sets, q's own figure at least p's scores at least his in every lineup
      if (ownLimited && q.ownU > p.ownU) continue; // R88: M - p + q must stay under Max total own, so q owns no more than p
      total++;
      if (q.teamIx === p.teamIx) sameTeam++;
      byTeam.set(q.teamIx, (byTeam.get(q.teamIx) ?? 0) + 1);
    }
    if (sameTeam >= need) continue; // same-team replacement: always safe
    // A player who may count toward the stack (a back, receiver or tight end of a possible quarterback's team, or any offensive
    // player of a team a possible quarterback faces) is only ever replaced from his own team.
    const stackCounted =
      (p.stackOk && ((globalOwn && st.qbTeams.has(p.teamIx)) || entryOwn)) ||
      (globalOpp && st.qbOppTeams.has(p.teamIx)) ||
      st.entryOppTeams.has(p.teamIx);
    if (b !== Infinity && !stackCounted && total >= need) {
      const counts = [...byTeam.values()].sort((x, y) => y - x);
      let blocked = 0;
      for (let i = 0; i < Math.min(b, counts.length); i++) blocked += counts[i];
      if (total - blocked >= need) continue;
    }
    kept.push(p);
  }
  return kept;
}

export { playerCapsByKey, availableLists };
