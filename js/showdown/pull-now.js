// The Showdown header's Pull now button (NBA parity batch 2 item 4, rules repo 1:17 PM 11-29): classic's button and freshness tag (../pull-now.js wirePullNow,
// NBA's green / amber / red rule) pulling the game on screen's TwoGun Showdown board (POST /api/pull-now?key=, server/pullnow/showdown.js). The freshness reads that
// game's last pull and its kickoff. The app rebuilds the game's board as part of the pull, so when a read ends the page only reads that board again (`onNewBoard`),
// whoever started it.
// The requests are ./api.js's; on the public site its stand-in (site-src/showdown-api.js) starts the cloud pull. The site's status is told by its `data`
// (site-src/site-pull.js status).
import { wirePullNow } from "../pull-now.js?v=045af79656";
import { getShowdownPullStatus, postShowdownPullNow } from "./api.js?v=045af79656";

const NO_GAME = Object.freeze({ ok: true, running: null, last: null, lastWhy: "No Showdown game is on screen." });

/** The status for `key`, or none without a game on screen. */
const statusFor = (key) => (key ? getShowdownPullStatus(key) : Promise.resolve(NO_GAME));

/**
 * Wires the button. els: { btn, infoEl }; o: { key() (the game on screen), board() (its board, for the kickoff), onNewBoard() }. Returns wirePullNow's { refresh, redraw, stop }:
 * view.js calls refresh when another game comes on screen.
 */
export function wireShowdownPullNow(
  { btn, infoEl },
  { key, board, getStatus = statusFor, post = postShowdownPullNow, ...rest } = {},
) {
  return wirePullNow(
    { btn, infoEl },
    {
      getStatus: () => getStatus(key()),
      post: () => post(key()),
      slateGames: () => (board()?.game ? [board().game] : []),
      shownBoard: board,
      panel: { kind: "showdown", key },
      ...rest,
    },
  ); // NBA parity batch 9: the same tag and panel as classic's
}
