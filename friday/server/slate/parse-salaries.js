// DraftKings salary CSV -> slate model. The CSV is the single source of truth for players, teams, prices
// and games (PROJECT.md D13). No network access here; pure parsing plus season derivation from the dates
// already present in the file (never hard-coded, per CLAUDE.md). Week is always resolved elsewhere (see
// server/slate/week.js), so the `week` key here is always null; callers fill it in.
import { parseCsv } from "../lib/csv.js?v=9aaff98822";
import { nameKey, lastKey } from "../lib/names.js?v=9aaff98822";
import { seasonFromDate } from "../lib/season-date.js?v=9aaff98822";
import { kickoffStrings } from "../lib/et.js?v=9aaff98822";

const GAME_INFO_RE = /^(\w+)@(\w+)\s+(\d{2})\/(\d{2})\/(\d{4})\s+(\d{1,2}):(\d{2})(AM|PM)\s+ET$/i;

// A junk or empty upload (wrong export, wrong file entirely) must fail loudly rather than silently
// producing an empty or garbled slate.
export const REQUIRED_HEADERS = ["Position", "Name", "ID", "Roster Position", "Salary", "Game Info", "TeamAbbrev"];

export function parseGameInfo(raw) {
  const m = GAME_INFO_RE.exec((raw ?? "").trim());
  if (!m) return null;
  const [, away, home, mm, dd, yyyy, hh12Str, min, ampm] = m;
  const year = Number(yyyy),
    month1 = Number(mm),
    day = Number(dd);
  let hour = Number(hh12Str) % 12;
  if (ampm.toUpperCase() === "PM") hour += 12;
  const minute = Number(min);
  const { kickoffUtc, kickoffEt } = kickoffStrings(year, month1, day, hour, minute);
  return {
    away: away.toUpperCase(),
    home: home.toUpperCase(),
    kickoffEt,
    kickoffUtc,
    gameId: `${away.toUpperCase()}@${home.toUpperCase()}`,
  };
}

// Blank or non-numeric -> null, never 0 (a real 0 salary or 0 average would be indistinguishable from
// missing data downstream).
function n(s) {
  const str = (s ?? "").trim();
  if (str === "") return null;
  const num = Number(str);
  return Number.isFinite(num) ? num : null;
}

export function parseSalaries(text, { now } = {}) {
  const { headers, rows, warnings: csvWarnings } = parseCsv(text);

  const missingHeaders = REQUIRED_HEADERS.filter((h) => !headers.includes(h));
  if (missingHeaders.length) {
    const e = new Error(`Missing required column${missingHeaders.length > 1 ? "s" : ""}: ${missingHeaders.join(", ")}`);
    e.code = "PARSE_FAILED";
    throw e;
  }

  const warnings = [...csvWarnings];
  const players = [];
  const gamesById = new Map();
  const idCounts = new Map();

  let rowNumber = 0;
  for (const row of rows) {
    rowNumber++;
    const name = (row.Name ?? "").trim();
    const rawGameInfo = row["Game Info"] ?? "";
    const parsedGame = parseGameInfo(rawGameInfo);
    // D27: a row whose Game Info cannot be parsed still appears on the board (with no game), never dropped.
    if (!parsedGame) {
      warnings.push({
        code: "BAD_GAME_INFO",
        message: `Could not parse Game Info "${rawGameInfo}" for ${name || "row " + rowNumber}`,
        name,
        gameInfo: rawGameInfo,
      });
    } else if (!gamesById.has(parsedGame.gameId)) {
      gamesById.set(parsedGame.gameId, {
        id: parsedGame.gameId,
        away: parsedGame.away,
        home: parsedGame.home,
        kickoffEt: parsedGame.kickoffEt,
        kickoffUtc: parsedGame.kickoffUtc,
      });
    }

    const rawId = (row.ID ?? "").trim();
    const dkId = rawId || null;
    let id;
    if (!rawId) {
      id = `row-${rowNumber}`;
      warnings.push({ code: "MISSING_ID", message: `Missing ID for ${name || "row " + rowNumber}`, id, name });
    } else {
      const seenCount = (idCounts.get(rawId) ?? 0) + 1;
      idCounts.set(rawId, seenCount);
      if (seenCount === 1) {
        id = rawId;
      } else {
        id = `${rawId}#${seenCount}`;
        warnings.push({ code: "DUPLICATE_ID", message: `Duplicate player ID ${rawId} (${name})`, id, name });
      }
    }

    const team = (row.TeamAbbrev ?? "").trim().toUpperCase();
    let opp;
    if (!parsedGame) opp = null;
    else if (team === parsedGame.away) opp = parsedGame.home;
    else if (team === parsedGame.home) opp = parsedGame.away;
    else {
      opp = null;
      warnings.push({
        code: "TEAM_NOT_IN_GAME",
        message: `Team ${team || "(blank)"} is not part of game ${parsedGame.gameId} for ${name || id}`,
        id,
        name,
        team,
        gameId: parsedGame.gameId,
      });
    }

    const rosterPositions = (row["Roster Position"] ?? "")
      .split("/")
      .map((s) => s.trim())
      .filter(Boolean);

    const salary = n(row.Salary);
    if (salary === null)
      warnings.push({ code: "MISSING_SALARY", message: `Missing or invalid Salary for ${name || id}`, id, name });
    const avgPoints = n(row.AvgPointsPerGame);
    if (avgPoints === null)
      warnings.push({
        code: "MISSING_AVG_POINTS",
        message: `Missing or invalid AvgPointsPerGame for ${name || id}`,
        id,
        name,
      });

    players.push({
      id,
      dkId,
      name,
      nameKey: nameKey(name),
      lastKey: lastKey(name),
      pos: (row.Position ?? "").trim(),
      rosterPositions,
      salary,
      team,
      opp,
      gameId: parsedGame ? parsedGame.gameId : null,
      kickoffUtc: parsedGame ? parsedGame.kickoffUtc : null,
      avgPoints,
      status: null,
      // DraftKings' Status column as written, kept ONLY as file content for the salary file's fingerprint (slate/content-key.js, publish guard D). It is never a player's status:
      // Adam 12:13 AM 11-26, only salaries come from the DraftKings upload; injuries come from injury sources.
      ...(headers.includes("Status") ? { salaryStatus: (row.Status ?? "").trim() || null } : {}),
    });
  }

  const games = [...gamesById.values()].sort((a, b) => a.kickoffUtc.localeCompare(b.kickoffUtc));
  const earliest = games[0]?.kickoffUtc;
  const season = earliest ? seasonFromDate(new Date(earliest)) : seasonFromDate(now ?? new Date());

  return { season, week: null, games, players, warnings };
}
