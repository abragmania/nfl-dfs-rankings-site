// Where the page goes after a DraftKings salary file was uploaded: onto that slate's own tab. The main slate and a second slate are tabs of this page; a slate
// with its own games is another copy of the app (server/slate/side-setup.js), so the page says how its set-up stands and opens it once it is ready.
import { sideSlateTileText } from "./header.js?v=b1fd608384";

const POLL_MS = 1500;
const GIVE_UP_MS = 10 * 60_000;

/** The one line shown for a slate with its own games: what the app is doing now, or what stopped it. { text, error, ready, over }. Pure. */
export function sideSetupLine(side) {
  const name = sideSlateTileText(side);
  const s = side?.setup;
  if (!s) return { text: `Saved as its own slate: ${name}.`, error: false, ready: false, over: false };
  if (s.state === "failed")
    return { text: `${name}: ${s.problems?.[0] ?? "not set up"}`, error: true, ready: false, over: true };
  if (s.state === "done") return { text: `${name} is ready.`, error: false, ready: true, over: true };
  return {
    text: `Saved as its own slate: ${name}. Getting its page ready${s.step ? ` (${s.step})` : ""}...`,
    error: false,
    ready: Boolean(s.ready),
    over: false,
  };
}

/**
 * Follows a side slate's set-up and opens its page. getSide(key): GET /api/slate/side; say(text, isError): the status line; open(): goes to its page;
 * moved(): true once Adam has gone to another tab, and then nothing is opened over what he is doing. sleep, now: injectable for tests.
 */
export async function followSideSlate(
  side,
  {
    getSide,
    say,
    open,
    moved = () => false,
    sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
    now = () => Date.now(),
  },
) {
  const end = now() + GIVE_UP_MS;
  let seen = side;
  while (now() < end) {
    try {
      const data = await getSide(side.key);
      if (data?.ok) seen = data.sideSlate;
    } catch {
      // the app was busy for a moment: asked again below, until the time is up
    }
    const line = sideSetupLine(seen);
    if (line.over) {
      say(line.ready && moved() ? `${line.text} Its tile is in the bar above.` : line.text, line.error);
      if (line.ready && !moved()) open();
      return;
    }
    if (!moved()) say(line.text, line.error);
    await sleep(POLL_MS);
  }
  say(`${sideSlateTileText(side)} is still being set up; its tile is in the bar above.`, false);
}
