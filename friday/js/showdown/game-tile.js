// The Showdown's one game, as one line in the filter bar's empty right half (Adam 2:48 PM 12-24; it was a tile of its own band): both teams with
// logo and implied total, the favourite's spread, the total and the weather. Every figure is the board's own (payload.game, never re-derived);
// a missing implied total, total or weather reads a dash, never zero, and a missing spread is left out. Pure markup.
import { escapeHtml, dec1, logoFor } from "../format.js?v=dc41e66b56";
import { spreadLabel, weatherText } from "../gamestrip.js?v=dc41e66b56";
import { TEAM_BY_ABBR } from "../teams-data.js?v=dc41e66b56";

/** The line for `game` (board.game: away, home, total, spread, favorite, implied {team: n}, weather); "" without one. */
export function gameTileHtml(game) {
  if (!game) return "";
  const lineMissing = game.total == null;
  const team = (abbr) => {
    const logo = logoFor(TEAM_BY_ABBR[abbr]);
    const img = logo ? `<img class="sd-gl-logo" src="${escapeHtml(logo)}" alt="" />` : "";
    const spread = spreadLabel(game, abbr).replace(/[()]/g, "");
    const implied = lineMissing || game.implied?.[abbr] == null ? "—" : dec1(game.implied[abbr]);
    return `${img}<b>${escapeHtml(abbr)}</b>${spread ? `<span class="sd-gl-mu">${escapeHtml(spread)}</span>` : ""}<b class="sd-gl-implied">${escapeHtml(implied)}</b>`;
  };
  const total = lineMissing ? "—" : dec1(game.total);
  // The Showdown board's game carries the roof only on its weather record, not as the classic board's `roof`.
  const roof = game.roof ?? (game.weather?.indoor === true ? "indoor" : undefined);
  const wx = weatherText({ ...game, roof }).replaceAll(" · ", " ") || "weather unknown"; // an outdoor game with no forecast says so
  return `<span class="sd-gl" id="sd-game-tile">${team(game.away)}<span class="sd-gl-mu">@</span>${team(game.home)}<span class="sd-gl-mu">· O/U</span><b>${escapeHtml(total)}</b><span class="sd-gl-mu">· ${escapeHtml(wx)}</span></span>`;
}
