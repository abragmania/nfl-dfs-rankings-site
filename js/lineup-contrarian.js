// How popular is this GPP lineup against the field? Plain arithmetic on the nine men's Own, set against what the slate's own Own figures say the field holds.
// No field model and no verdict: the card shows one figure, the hover its parts. Three readings:
//   TOTAL: the nine men's Own total against the field total = sum over all the slate's men of own * own / 100. The card's line and the sort.
//   STACK: the QB, his same-team WR and TE, and the opponent's men except its DST (a runback); the same-team RB is not in it. Figure = geometric mean of
//          their Own (a figure under 0.1 counts as 0.1) divided by qbAvg = sum over the slate's QBs of own * own / 100. No catcher and no runback: `Stack: none`.
//   REST:  the other men (all nine when there is no stack): mean Own divided by the slate's average man = the field total / 9.
// Own is the board's projected Own before lock; once the week has an accepted actual-ownership file (board.actualOwnership, rows' actualOwn, server/rank/actual-own.js)
// on the main slate, the read uses actualOwn on all nine men and the field figures from actualOwn (standard D20); the Own column itself never changes. A man with no
// figure on the basis in use, in any of the nine, is `Own not in yet`: no figure, never a floor or a mix of the two bases; fewer than nine men or a man
// off the slate is a dash with the reason. Pure apart from readBasisFor's board lookup; the app and the public site share it.
import { escapeHtml, dec1 } from "./format.js?v=72b7866ab1";
import { activeSlate, activeSlateRows } from "./state.js?v=72b7866ab1";

const LINEUP_MEN = 9;
const OWN_FLOOR = 0.1;

const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const floored = (v) => Math.max(v, OWN_FLOOR);
const mean = (xs) => xs.reduce((s, x) => s + x, 0) / xs.length;

/** The card's line for the nine's total Own as a multiple of the field's: `20% less popular than the field`, `12% more popular than the field`, or
 *  `As popular as the field` when the difference rounds to 0%. */
export function popularityText(multiple) {
  const diff = Math.round((multiple - 1) * 100);
  if (diff === 0) return "As popular as the field";
  return `${Math.abs(diff)}% ${diff < 0 ? "less" : "more"} popular than the field`;
}

/** The slate's averages from its rows, each man's figure read from `field` ("own" or "actualOwn"): { qbAvg, fieldTotal (sum of own^2/100 over all men with a figure), perMan (fieldTotal / 9) };
 *  null when no man has a figure or no QB does. */
export function slateAverages(rows, field = "own") {
  let fieldTotal = 0;
  let qbAvg = 0;
  let any = false;
  let anyQb = false;
  for (const r of rows ?? []) {
    const own = num(r?.[field]);
    if (own === null) continue;
    any = true;
    const sq = (own * own) / 100;
    fieldTotal += sq;
    if (r.pos === "QB") {
      qbAvg += sq;
      anyQb = true;
    }
  }
  return any && anyQb && qbAvg > 0 ? { qbAvg, fieldTotal, perMan: fieldTotal / LINEUP_MEN } : null;
}

const basisCache = new WeakMap(); // board -> Map(active slate key -> basis)
/**
 * Which Own the readings use on this board, and the slate's averages from it: { kind: "actual" | "projected", contest ({contestId, contest, entries} or null), avgs, note }.
 * Actual only with an accepted contest file on the board AND the main slate on screen; a second slate stays projected (the file is the main slate's) and says so.
 * Kept per board and slate so each card does not re-sum the slate.
 */
export function readBasisFor(board) {
  if (!board) return { kind: "projected", contest: null, avgs: null, note: "" };
  const key = activeSlate(board)?.key ?? "main";
  let byKey = basisCache.get(board);
  if (!byKey) basisCache.set(board, (byKey = new Map()));
  if (!byKey.has(key)) {
    const rows = activeSlateRows(board);
    const filed = board.actualOwnership ?? null;
    const actual = Boolean(filed) && key === "main";
    byKey.set(key, {
      kind: actual ? "actual" : "projected",
      contest: actual ? filed : null,
      avgs: slateAverages(rows, actual ? "actualOwn" : "own"),
      note:
        filed && !actual
          ? "Contest results are filed, but they are for the main slate, so this slate's read stays projected."
          : "",
    });
  }
  return byKey.get(key);
}

/** A board row's Own on the basis in use (null when it has none, or no row); `basis` from readBasisFor. */
export const ownFor = (row, basis) => (row ? num(basis?.kind === "actual" ? row.actualOwn : row.own) : null);

/** One man for the read from a board row (or null for a man no longer on the board, named by `fallbackName`). `own` is his figure on the basis in use (ownFor). */
export function contrarianMan(row, fallbackName = "a man", own = row?.own) {
  return row
    ? {
        name: row.name ?? fallbackName,
        pos: row.pos ?? null,
        team: row.team ?? null,
        opp: row.opp ?? null,
        own: num(own),
      }
    : { name: fallbackName, pos: null, team: null, opp: null, own: null, gone: true };
}

/** The stack men of a nine (QB first), or { why } when a stack cannot be told. A stack with no catcher and no runback is `men: [qb]` with `none: true`. */
function stackOf(men) {
  const qbs = men.filter((m) => m.pos === "QB");
  if (qbs.length !== 1)
    return { why: qbs.length ? "the lineup has more than one quarterback" : "the lineup has no quarterback" };
  const qb = qbs[0];
  if (!qb.team || !qb.opp) return { why: `${qb.name}'s opponent is not known` };
  const catchers = men.filter((m) => m !== qb && m.team === qb.team && (m.pos === "WR" || m.pos === "TE"));
  const runback = men.filter((m) => m.team === qb.opp && m.pos !== "DST");
  return { qb, catchers, runback, men: [qb, ...catchers, ...runback], none: catchers.length + runback.length === 0 };
}

/**
 * The numbers of the three readings for nine men ({name, pos, team, opp, own}, every own a number) against `avgs` (slateAverages), no words and no hover. Returns
 * { why } when a stack cannot be told, else { stack: {none, men, gm, multiple}, rest: {men, mean, multiple}, total: {own, field, multiple} }.
 */
function readNumbers(nine, avgs) {
  const s = stackOf(nine);
  if (s.why) return { why: s.why };
  let stack = { none: true, men: [s.qb], gm: null, multiple: null };
  if (!s.none) {
    const gm = Math.exp(mean(s.men.map((m) => Math.log(floored(m.own)))));
    stack = { none: false, men: s.men, gm, multiple: gm / avgs.qbAvg };
  }
  const restMen = stack.none ? nine : nine.filter((m) => !stack.men.includes(m));
  const restMean = mean(restMen.map((m) => m.own));
  const rest = { men: restMen, mean: restMean, multiple: restMean / avgs.perMan };
  const totalOwn = nine.reduce((t, m) => t + m.own, 0);
  const total = { own: totalOwn, field: avgs.fieldTotal, multiple: totalOwn / avgs.fieldTotal };
  return { stack, rest, total };
}

const quiet = (why, notIn = false) => ({ ok: false, notIn, value: null, why, title: why });

/**
 * The readings for `men` ([{name, pos, team, opp, own, gone?}]) against `basis` (readBasisFor). Returns { ok: false, notIn, why, title } for a dash (`notIn`: a man has no Own on
 * the basis in use, or the slate has none yet), else { ok: true, stack, rest, total, text (the card's line), value (the total's multiple: the sort figure), title }.
 */
export function contrarianRead(men, basis) {
  const nine = Array.isArray(men) ? men : [];
  if (nine.length !== LINEUP_MEN)
    return quiet(
      nine.length === 0
        ? "No man in this lineup yet; the readings need all nine."
        : `Needs all nine men; this lineup has ${nine.length}.`,
    );
  const gone = nine.filter((m) => m.gone);
  if (gone.length)
    return quiet(`${gone.map((m) => `${m.name} is no longer on this slate`).join("; ")}, so there is no reading.`);
  const actual = basis?.kind === "actual";
  const lacking = nine.filter((m) => num(m?.own) === null);
  if (lacking.length) {
    const who = lacking
      .map((m) => (actual ? `${m.name} is not in the results of ${basis.contest.contest}` : `${m.name} has no Own yet`))
      .join("; ");
    return quiet(
      `Own not in yet: ${who}. There is no reading until all nine men have one; it is never a partial figure.`,
      true,
    );
  }
  if (!basis?.avgs) return quiet("Own not in yet: the slate has no Own figures to set this lineup against.", true);
  const n = readNumbers(nine, basis.avgs);
  if (n.why) return quiet(`${n.why[0].toUpperCase()}${n.why.slice(1)}, so there is no reading.`);
  return {
    ok: true,
    ...n,
    text: popularityText(n.total.multiple),
    value: n.total.multiple,
    title: titleOf(n, basis),
  };
}

const pct = (v) => `${dec1(v)}%`;
const basisLine = (basis) =>
  basis.kind === "actual"
    ? `Actual Own from ${basis.contest.contest}${basis.contest.entries > 0 ? ` (${basis.contest.entries.toLocaleString("en-US")} entries)` : ""}.`
    : `Projected Own.${basis.note ? ` ${basis.note}` : ""}`;

function stackLine(stack, avgs) {
  const qb = stack.men[0];
  if (stack.none)
    return `Stack: none. ${qb.name} has no same-team WR or TE and no man from his opponent (not its defense).`;
  const role = (m) => (m === qb ? "QB" : m.team === qb.team ? m.pos : `${m.pos}, runback`);
  const floor = stack.men.some((m) => m.own < OWN_FLOOR) ? " A figure under 0.1% counts as 0.1%." : "";
  return `Stack: ${stack.men.map((m) => `${m.name} (${role(m)})`).join(", ")}. Their geometric mean Own ${pct(stack.gm)} is ${stack.multiple.toFixed(2)}x the slate's average quarterback, ${pct(avgs.qbAvg)}.${floor}`;
}

/** The hover: the nine's total Own against the field's, the Stack's and the Rest's own multiples with their men, and which Own was used. */
function titleOf({ stack, rest, total }, basis) {
  return [
    `The nine men's Own adds to ${pct(total.own)}; the field's adds to ${pct(total.field)}.`,
    stackLine(stack, basis.avgs),
    `Rest: ${rest.men.map((m) => m.name).join(", ")}. Their mean Own ${pct(rest.mean)} is ${rest.multiple.toFixed(2)}x the slate's average man, ${pct(basis.avgs.perMan)}.`,
    basisLine(basis),
  ].join("\n");
}

/** The read as it sits on a card: the one plain line, its parts on the hover. `Own not in yet` when a man has no Own on the basis in use, or `Own vs field —` with the
 *  reason for any other dash. */
export function contrarianHtml(read) {
  if (!read?.ok)
    return `<span class="cv-dash" title="${escapeHtml(read?.title ?? "")}">${read?.notIn ? "Own not in yet" : "Own vs field —"}</span>`;
  return `<span class="cv" title="${escapeHtml(read.title)}">${read.text}</span>`;
}
