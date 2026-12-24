// The Showdown GPP build mode's shape logic (Adam 12-24: "close enough to optimal, but unique enough"; lineups that "make
// sense (CPTN QB + multiple pass catchers) but that doesn't mean cookie cutter"). Shapes follow what the players Adam
// tracks build: data/showdown-field/gpp-tracked-shapes.json (tools/sd_tracked_shapes.mjs) holds their share of lineups per
// shape, every night weighted the same. No profit, rank or result ever steers a shape, and nothing is left out for
// looking odd: a shape is drawn in proportion to how often tracked players built it, so one they essentially never
// build is essentially never drawn. Pure: no files, no clock. The one copy of the shape key, which the tool imports.
//
// THE SHAPE KEY (a plain string, the parts joined by spaces), read from the Captain's side:
//   CPT-<pos>      the Captain's position: QB, RB, WR, TE, K or DST
//   <n>-<6-n>      team split: men from the Captain's team, then from the other team (5-1, 4-2, 3-3, 2-4, 1-5)
//   ownQB-<v>      the Captain's team's QB in the lineup: yes / no / cpt (the Captain is that QB)
//   oppQB-<v>      the other team's QB in the lineup (any seat): yes / no
//   WRTE-<n>       the Captain's team's WR and TE in the five FLEX seats: 0, 1, 2 or 3+
//   DST-<v>        a DST in FLEX: no / own (the Captain's team's) / opp (the defense facing the Captain's team) / both
//   K-<v>          a kicker in FLEX: no / own / opp / both
// e.g. "CPT-WR 4-2 ownQB-yes oppQB-no WRTE-1 DST-opp K-no".

export const POSITIONS = Object.freeze(["QB", "RB", "WR", "TE", "K", "DST"]);
const POS_SET = new Set(POSITIONS);

// Game-total groups, from the board's total (the line): low 41.5 or under, mid 42 to 46.5, high 47 or more. A total
// between 41.5 and 47 that is not on the half point (none is posted that way) counts as mid.
export const TOTAL_GROUPS = Object.freeze(["low", "mid", "high"]);
export const LOW_MAX = 41.5;
export const HIGH_MIN = 47;

// THE BACK-OFF RULE: a shape's rate in a total group is its group share (the tracked share over that group's nights,
// each night equal) only when tracked players built it on at least GROUP_MIN_NIGHTS of that group's nights; one night
// alone is one slate's quirk. Otherwise, or when the group itself has fewer than GROUP_MIN_NIGHTS nights, or the board
// has no total, the shape's all-nights rate is used. The rates are then drawn in proportion to their sum.
export const GROUP_MIN_NIGHTS = 2;

/** "low", "mid" or "high" for a game total, or null when the total is not a finite number. */
export function totalGroup(total) {
  if (typeof total !== "number" || !Number.isFinite(total)) return null;
  if (total <= LOW_MAX) return "low";
  if (total >= HIGH_MIN) return "high";
  return "mid";
}

/** The parts' key string. */
export function keyOfParts(p) {
  return `CPT-${p.cpt} ${p.split} ownQB-${p.ownQB} oppQB-${p.oppQB} WRTE-${p.catchers} DST-${p.dst} K-${p.k}`;
}

/** "no" / "own" / "opp" / "both" for the FLEX men of one position, by side. */
function sideOf(flex, pos, own) {
  const mine = flex.some((x) => x.pos === pos && x.team === own);
  const theirs = flex.some((x) => x.pos === pos && x.team !== own);
  return mine && theirs ? "both" : mine ? "own" : theirs ? "opp" : "no";
}

/**
 * One lineup's shape from its six men, the Captain first, each { team, pos } (pos his football position). Returns
 * { key, parts } or { key: null, reason } when a man has no team or no known position, or the lineup holds more than two
 * teams.
 */
export function shapeParts(men) {
  if (!Array.isArray(men) || men.length !== 6) return { key: null, reason: "not six men" };
  if (men.some((x) => !x || !x.team)) return { key: null, reason: "a man with no team" };
  if (men.some((x) => !POS_SET.has(x.pos))) return { key: null, reason: "a man with no known position" };
  if (new Set(men.map((x) => x.team)).size > 2) return { key: null, reason: "more than two teams" };
  const cap = men[0];
  const own = cap.team;
  const flex = men.slice(1);
  const nOwn = men.filter((x) => x.team === own).length;
  const catchers = flex.filter((x) => x.team === own && (x.pos === "WR" || x.pos === "TE")).length;
  const parts = {
    cpt: cap.pos,
    split: `${nOwn}-${6 - nOwn}`,
    ownQB: cap.pos === "QB" ? "cpt" : flex.some((x) => x.team === own && x.pos === "QB") ? "yes" : "no",
    oppQB: men.some((x) => x.team !== own && x.pos === "QB") ? "yes" : "no",
    catchers: catchers >= 3 ? "3+" : String(catchers),
    dst: sideOf(flex, "DST", own),
    k: sideOf(flex, "K", own),
  };
  return { key: keyOfParts(parts), parts };
}

/** A side's positions in plain words: "WR + TE", "2 WR + K" (the positions in QB RB WR TE K DST order). */
function sideWords(men) {
  const out = [];
  for (const pos of POSITIONS) {
    const n = men.filter((m) => m.pos === pos).length;
    if (n === 1) out.push(pos);
    else if (n > 1) out.push(`${n} ${pos}`);
  }
  return out.join(" + ");
}

/** A lineup's shape in plain words for its card, from its six men (Captain first, { team, pos }):
 *  "QB captain, own WR + TE + K, opp 2 WR". A side with no FLEX man is left out. */
export function shapeWords(men) {
  const cap = men[0];
  const flex = men.slice(1);
  const own = sideWords(flex.filter((m) => m.team === cap.team));
  const opp = sideWords(flex.filter((m) => m.team !== cap.team));
  return [`${cap.pos} captain`, own ? `own ${own}` : "", opp ? `opp ${opp}` : ""].filter(Boolean).join(", ");
}

/**
 * The rate each shape is drawn at for a total group, under the back-off rule above. `file`: gpp-tracked-shapes.json as read
 * ({ groups: { low: { nights }, ... }, shapes: [{ key, parts, tracked, groups: { low: { tracked, nights }, ... } }] });
 * `group`: totalGroup of the board's total, or null. Returns [{ key, parts, rate, basis: "group" | "all" }] with rate
 * above 0 only, most built first (ties by key).
 */
export function shapeRates(file, group) {
  const groupNights = group ? (file?.groups?.[group]?.nights ?? 0) : 0;
  const groupUsable = group !== null && groupNights >= GROUP_MIN_NIGHTS;
  const out = [];
  for (const s of file?.shapes ?? []) {
    const g = groupUsable ? s.groups?.[group] : null;
    const useGroup = Boolean(g) && g.nights >= GROUP_MIN_NIGHTS;
    const rate = useGroup ? g.tracked : s.tracked;
    if (typeof rate === "number" && Number.isFinite(rate) && rate > 0)
      out.push({ key: s.key, parts: s.parts, rate, basis: useGroup ? "group" : "all" });
  }
  out.sort((a, b) => b.rate - a.rate || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  return out;
}

/**
 * How many of `count` lineups each shape gets, in proportion to its rate: each shape's quota count x rate / sum,
 * rounded down, then the lineups left over go one each to the largest remainders (ties to the more built shape).
 * `rates`: shapeRates's list (most built first). Returns a Map key -> lineups (shapes given none are left out).
 */
export function allocateDraws(rates, count) {
  const sum = rates.reduce((a, r) => a + r.rate, 0);
  const out = new Map();
  if (!(sum > 0) || !(count > 0)) return out;
  const quotas = rates.map((r, i) => {
    const q = (count * r.rate) / sum;
    return { key: r.key, i, n: Math.floor(q), rem: q - Math.floor(q) };
  });
  let left = count - quotas.reduce((a, q) => a + q.n, 0);
  const byRem = [...quotas].sort((a, b) => b.rem - a.rem || a.i - b.i);
  for (const q of byRem) {
    if (left <= 0) break;
    q.n++;
    left--;
  }
  for (const q of quotas) if (q.n > 0) out.set(q.key, q.n);
  return out;
}

/**
 * The draw plan of one build: which shape each lineup is tried in, and where a failed shape's draws go. `rates`:
 * shapeRates's list; `count`: the lineups asked for. next(made) gives the shape for the next lineup (the alive shape
 * furthest behind its share of the lineups made so far, ties to the more built), or null when every shape is dead;
 * done(key) counts a lineup made in it; fail(key) marks the shape dead (no lineup of it passes the dials and the rules)
 * and moves its draws not yet made to the next alive shape down the rate order (wrapping to the top), returning
 * { key, moved, to } (to null when no shape is alive).
 */
export function drawPlan(rates, count) {
  const order = rates.map((r) => r.key);
  const target = allocateDraws(rates, count);
  const drawn = new Map();
  const dead = new Set();
  const behind = (key, made) => ((target.get(key) ?? 0) * (made + 1)) / count - (drawn.get(key) ?? 0);
  return {
    target,
    next(made) {
      let best = null;
      let bestBehind = -Infinity;
      for (const key of order) {
        if (dead.has(key) || (drawn.get(key) ?? 0) >= (target.get(key) ?? 0)) continue;
        const b = behind(key, made);
        if (b > bestBehind + 1e-12) {
          best = key;
          bestBehind = b;
        }
      }
      return best;
    },
    done(key) {
      drawn.set(key, (drawn.get(key) ?? 0) + 1);
    },
    fail(key) {
      dead.add(key);
      const moved = Math.max(0, (target.get(key) ?? 0) - (drawn.get(key) ?? 0));
      target.set(key, drawn.get(key) ?? 0);
      const at = order.indexOf(key);
      let to = null;
      for (let step = 1; step <= order.length; step++) {
        const k = order[(at + step) % order.length];
        if (!dead.has(k)) {
          to = k;
          break;
        }
      }
      if (to !== null && moved > 0) target.set(to, (target.get(to) ?? 0) + moved);
      return { key, moved, to };
    },
  };
}

// ---------- the two dials, as pure functions ----------

/** The lowest score a lineup may have under "within X% of the best": best x (1 - X/100). `withinPct` from 0 to 100. */
export function scoreFloor(best, withinPct) {
  if (typeof best !== "number" || !Number.isFinite(best)) return null;
  return best * (1 - withinPct / 100);
}

/** The "within X% of the best" dial: true when `score` is at or above the floor (a hair of rounding allowed). */
export function withinDial(score, floor) {
  return typeof score === "number" && floor !== null && score >= floor - 1e-9;
}

/** The "at most N estimated copies" dial: true when the lineup's copies are a number at or under `max` (null: no limit);
 *  a lineup with no copies figure never passes a set limit (it cannot be shown to be under it). */
export function copiesDial(copies, max) {
  if (max === null || max === undefined) return true;
  return typeof copies === "number" && Number.isFinite(copies) && copies <= max;
}

// ---------- the search gate (showdown.js exactSearch's ruleGate) ----------

/**
 * A search gate with no shape: the build's lineup-rules gate (`inner`, or null) plus a last check on the finished lineup
 * (`leafCheck(men)`, the six candidates with the Captain first). GPP build mode's fallback for a lineup holding Adam's
 * locks or includes that no tracked shape fits.
 */
export function leafGate(leafCheck, inner = null) {
  return (capt, held, flex) => {
    const g = inner ? inner(capt, held, flex) : null;
    const men = [...held];
    return {
      open: (start, left) => (g ? g.open(start, left) : true),
      leaf: () => (g ? g.leaf() : true) && leafCheck([capt, ...men]),
      add(c) {
        men.push(c);
        g?.add(c);
      },
      remove(c) {
        const i = men.lastIndexOf(c);
        if (i >= 0) men.splice(i, 1);
        g?.remove(c);
      },
    };
  };
}

/** The FLEX-side targets of a shape's parts: counts each side must reach exactly, at least, or not at all. */
function targetsOf(parts) {
  const [own, opp] = parts.split.split("-").map(Number);
  const side = (v) => ({ own: v === "own" || v === "both", opp: v === "opp" || v === "both" });
  const dst = side(parts.dst);
  const k = side(parts.k);
  return {
    own,
    opp,
    ownQB: parts.ownQB === "yes",
    noOwnQB: parts.ownQB !== "yes", // "no", or "cpt" (no second QB of his team in FLEX)
    oppQB: parts.oppQB === "yes",
    catchersMin: parts.catchers === "3+" ? 3 : Number(parts.catchers),
    catchersMax: parts.catchers === "3+" ? 5 : Number(parts.catchers),
    ownDST: dst.own,
    oppDST: dst.opp,
    ownK: k.own,
    oppK: k.opp,
  };
}

/**
 * A search gate for one shape (exactSearch's ruleGate: (capt, held, flex) -> { open(start, left), leaf(), add(c),
 * remove(c) }), composed with the build's own lineup-rules gate (`inner`, or null) and a last check on the finished
 * lineup (`leafCheck(men)`, men the six candidates with the Captain first; the copies dial), both of which must pass
 * too. A candidate's football position is its realPos (the Captain candidate's pos is "CPT"). open() cuts a branch that
 * has already broken the shape or can no longer reach it; leaf() re-reads the whole lineup's key, so the shape is exact.
 */
export function shapeGate(parts, { inner = null, leafCheck = null } = {}) {
  const key = keyOfParts(parts);
  const t = targetsOf(parts);
  const posOf = (c) => c.realPos ?? c.pos;
  return (capt, held, flex) => {
    const innerGate = inner ? inner(capt, held, flex) : null;
    const team = capt.team;
    const capOk = posOf(capt) === parts.cpt;
    const men = [...held];
    const n = { own: 1, opp: 0, ownQB: 0, oppQB: 0, catchers: 0, ownDST: 0, oppDST: 0, ownK: 0, oppK: 0 };
    const count = (c, d) => {
      const mine = c.team === team;
      const pos = posOf(c);
      n[mine ? "own" : "opp"] += d;
      if (pos === "QB") n[mine ? "ownQB" : "oppQB"] += d;
      if (mine && (pos === "WR" || pos === "TE")) n.catchers += d;
      if (pos === "DST") n[mine ? "ownDST" : "oppDST"] += d;
      if (pos === "K") n[mine ? "ownK" : "oppK"] += d;
    };
    for (const c of held) count(c, 1);
    const open = (start, left) => {
      if (!capOk) return false;
      if (n.own > t.own || n.opp > t.opp) return false;
      if (t.noOwnQB && n.ownQB > 0) return false;
      if (!t.oppQB && n.oppQB > 0) return false;
      if (n.catchers > t.catchersMax) return false;
      if ((!t.ownDST && n.ownDST > 0) || (!t.oppDST && n.oppDST > 0)) return false;
      if ((!t.ownK && n.ownK > 0) || (!t.oppK && n.oppK > 0)) return false;
      const needOwn = t.own - n.own;
      const needOpp = t.opp - n.opp;
      if (needOwn + needOpp !== left) return false;
      const owedOwn =
        (t.ownQB && n.ownQB === 0 ? 1 : 0) +
        Math.max(0, t.catchersMin - n.catchers) +
        (t.ownDST && n.ownDST === 0 ? 1 : 0) +
        (t.ownK && n.ownK === 0 ? 1 : 0);
      const owedOpp =
        (t.oppQB && n.oppQB === 0 ? 1 : 0) + (t.oppDST && n.oppDST === 0 ? 1 : 0) + (t.oppK && n.oppK === 0 ? 1 : 0);
      if (owedOwn > needOwn || owedOpp > needOpp) return false;
      return innerGate ? innerGate.open(start, left) : true;
    };
    return {
      open,
      leaf() {
        const six = [capt, ...men];
        if (six.length !== 6) return false;
        const s = shapeParts(six.map((c) => ({ team: c.team, pos: posOf(c) })));
        if (s.key !== key) return false;
        if (innerGate && !innerGate.leaf()) return false;
        return leafCheck ? leafCheck(six) : true;
      },
      add(c) {
        men.push(c);
        count(c, 1);
        innerGate?.add(c);
      },
      remove(c) {
        const i = men.lastIndexOf(c);
        if (i >= 0) men.splice(i, 1);
        count(c, -1);
        innerGate?.remove(c);
      },
    };
  };
}
