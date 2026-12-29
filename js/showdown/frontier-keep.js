// The meter's frontier (its "just as unique at" figure), asked for once and kept (Adam 12-29). It depends on the board and the GPP tab's rules, never on the six
// men, so every lineup measured on the same board and rules reads the one answer and no click sends a request. A failed or timed-out
// answer is kept too, as no line, and logged: it never puts an error over the meter's figures.

const KEEP = 20; // answers kept; the oldest go first past this
const PAUSE_MS = 300; // a limit typed digit by digit sends one request, for where it ends
const kept = new Map(); // sig -> { points: [{ proj, copies }] or null }
let waiting = null; // { sig, timer }: the one request not yet sent

const sigOf = (key, board, body) =>
  JSON.stringify([key, board?.generatedAt ?? null, board?.figures?.key ?? null, body]);

/**
 * The frontier's points for this board and `body` (frontier-body.js), or null: not in yet, failed, or no body (a rule that cannot be
 * read). The first call for a board and rules sends `post(key, body)` after a short pause; `onLand` runs when its points are in.
 */
export function frontierFor({ key, board, body, post, onLand = () => {}, delayMs = PAUSE_MS }) {
  const sig = body ? sigOf(key, board, body) : null;
  if (waiting && waiting.sig !== sig) {
    clearTimeout(waiting.timer);
    waiting = null;
  }
  if (sig === null) return null;
  const known = kept.get(sig);
  if (known) return known.points;
  if (waiting) return null;
  waiting = {
    sig,
    timer: setTimeout(() => {
      waiting = null;
      const entry = { points: null };
      kept.set(sig, entry);
      if (kept.size > KEEP) kept.delete(kept.keys().next().value);
      ask(post, key, body).then((points) => {
        entry.points = points;
        if (points) onLand();
      });
    }, delayMs),
  };
  return null;
}

/** One request: its points, or null with the reason logged. Never throws. */
async function ask(post, key, body) {
  try {
    const a = await post(key, body);
    if (a?.error || a?.ok === false) throw new Error(a?.error?.message ?? "the server refused the request");
    if (!Array.isArray(a?.points)) throw new Error(a?.reason ?? "the answer had no points");
    if (a.stoppedBy === "time") throw new Error("the search ran out of time");
    return a.points.length ? a.points : null;
  } catch (e) {
    console.warn("Showdown meter: no frontier line", e?.message ?? e);
    return null;
  }
}
