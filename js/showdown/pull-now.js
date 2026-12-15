// The Showdown header's Pull now button (NBA parity batch 2 item 4, rules repo 1:17 PM 11-29): classic's button and freshness tag (../pull-now.js wirePullNow,
// NBA's green / amber / red rule) pulling the game on screen's TwoGun Showdown board (POST /api/pull-now?key=, server/pullnow/showdown.js). The freshness reads that
// game's last pull and its kickoff. When a pull this page started ends well, `onPulled` re-reads the board (the Showdown Refresh), as classic's cycle refreshes.
// The requests are ./api.js's; on the public site its stand-in (site-src/showdown-api.js) answers as classic's does, so the button keeps its place disabled with the sentence (D71).
import { wirePullNow, firstKickoffMsOf } from "../pull-now.js";
import { getShowdownPullStatus, postShowdownPullNow } from "./api.js";

const NO_GAME = Object.freeze({ ok: true, running: null, last: null, lastWhy: "No Showdown game is on screen." });

/** The status for `key`, or none without a game on screen. */
const statusFor = (key) => (key ? getShowdownPullStatus(key) : Promise.resolve(NO_GAME));

/**
 * Wires the button. els: { btn, infoEl }; o: { key() (the game on screen), board() (its board, for the kickoff), onPulled() }. Returns wirePullNow's { refresh, stop }:
 * view.js calls refresh when another game comes on screen. A run this page started that ends with "ok" calls onPulled once.
 */
export function wireShowdownPullNow(
  { btn, infoEl },
  { key, board, onPulled, getStatus = statusFor, post = postShowdownPullNow, ...timers } = {},
) {
  let pressedFor = null; // the game whose press is still running
  const status = async () => {
    const k = key();
    const s = await getStatus(k);
    if (pressedFor && pressedFor === k && !s?.running) {
      pressedFor = null;
      if (s?.last?.result === "ok") onPulled?.();
    }
    return s;
  };
  const press = async () => {
    const k = key();
    const answer = await post(k);
    if (answer?.ok) pressedFor = k;
    return answer;
  };
  return wirePullNow(
    { btn, infoEl },
    {
      getStatus: status,
      post: press,
      firstKickoffMs: () => firstKickoffMsOf(board()?.game ? [board().game] : []),
      panel: { kind: "showdown", key },
      ...timers,
    },
  ); // NBA parity batch 9: the same tag and panel as classic's
}
