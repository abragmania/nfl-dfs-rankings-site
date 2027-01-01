// The GM tab's six columns for one club (QB, RB, WR1, WR2, WR3, TE), from its NFLDepthCharts team file and the board's
// rows. Pure, no DOM: gm-tab.js draws it. The depth order is theirs; salary, projection and Out are the app's board's.
import { resolvePlayer } from "../server/playercard/resolve.js?v=25668d8741";
import { outForBuild } from "./out.js?v=25668d8741";
import { outReasonText } from "./table.js?v=25668d8741";

export const GM_COLUMNS = Object.freeze(["QB", "RB", "WR1", "WR2", "WR3", "TE"]);
const SKILL = new Set(["QB", "RB", "WR", "TE"]);
// Only for a man the salary file does not list (an injured reserve man, mostly): the board has no word on him, so the depth file's does.
const DEPTH_OUT = new Set(["OUT", "IR", "PUP", "NFI", "INACTIVE"]);

/** His newest game in the file, or null when there is none or he did not dress for it. */
function lastSnaps(p) {
  const games = (Array.isArray(p.snapHistory) ? p.snapHistory : []).filter((g) => Number.isFinite(g?.week));
  const last = games.sort((a, b) => b.week - a.week)[0];
  return last && !last.absent && Number.isFinite(last.pct)
    ? { week: last.week, opponent: last.opponent ?? null, pct: last.pct }
    : null;
}

function manOf(p, row) {
  const out = row ? outForBuild(row) : DEPTH_OUT.has(p.status?.code) || p.role === "STARTER_OUT";
  return {
    key: p.playerKey,
    name: row?.name ?? p.name,
    row,
    salary: row?.salary ?? null,
    proj: row?.proj ?? null,
    snaps: lastSnaps(p),
    out,
    // The hover says what his player card says; the depth file's word stands in only for a man the salary file lacks.
    outWhy: out ? (row ? outReasonText(row) : (p.status?.label ?? null)) : null,
    fillInFor: null,
  };
}

/**
 * `teamFile`: the club's NFLDepthCharts team file; `rows`: the board's rows of that club. Answers {columns: [{key, starter,
 * backups}], unplaced}: a column with nobody listed has a null starter. When the listed starter is out, the next man in his
 * column who is not out is the starter and carries fillInFor (the listed man's name), and the listed man leads the backups;
 * with nobody left to fill in, he stays the starter. `unplaced`: skill rows that are in no column.
 */
export function gmColumns(teamFile, rows) {
  const skill = rows.filter((r) => SKILL.has(String(r.pos).toUpperCase()));
  const rowOf = new Map();
  for (const row of skill) {
    const hit = resolvePlayer(row, teamFile);
    if (hit.found && !rowOf.has(hit.player.playerKey)) rowOf.set(hit.player.playerKey, row);
  }
  const placed = new Set();
  const columns = GM_COLUMNS.map((key) => {
    const seen = new Set();
    const men = [];
    // Some clubs list two TE slots: every slot of the label, in order, once each.
    for (const slot of teamFile?.units?.OFF ?? []) {
      if (slot.label !== key) continue;
      for (const p of slot.players) {
        if (seen.has(p.playerKey)) continue;
        seen.add(p.playerKey);
        const row = rowOf.get(p.playerKey) ?? null;
        if (row) placed.add(row);
        men.push(manOf(p, row));
      }
    }
    const fillIn = men[0]?.out ? men.find((m) => !m.out) : null;
    if (fillIn) fillIn.fillInFor = men[0].name;
    const starter = fillIn ?? men[0] ?? null;
    return { key, starter, backups: men.filter((m) => m !== starter) };
  });
  return { columns, unplaced: skill.filter((r) => !placed.has(r)) };
}
