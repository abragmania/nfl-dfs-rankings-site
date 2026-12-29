// The classic GPP Optimizer's group limits and if-then rules, the screen side (Adam 2:13 PM 12-24; the shared NBA and NFL design, stage one). They sit in the "Team, game and lineup
// rules" section under the Team and game limits grid. Each rule is a line: its on/off box, its name and its sentence; Edit opens it as a sentence of choices (dropdowns, a number box,
// player pickers): IF a group of tests (all of / any of, each test or group with its own "not", nested), THEN one or more effects (require at least, allow at most, require exactly, forbid,
// and stage two's raise or cut the projection of a set by N% for that lineup's scoring, the set also the IF man's teammates, opponents or game when the IF names one man).
// Stage three: "+ stack" and "+ position limit" add the two ready-made position sentences (a line of choices each), and every open rule but a raise or cut has a LINEUPS line:
// its share of lineups and, on a group limit, its maximum exposure (blank is none; the explanation is the hover, and a tap on a touch screen through tap-tip.js's .tap-tip).
// A man is added to a rule from his row: "Pick from list" on a player test or a picked-players set arms the pool, and a click on any row adds him (a click on his Lock, Exclude or a box
// keeps its own job). The rule logic (the shape, the check, the words) is server/lineup/if-rules.js, served to the page through server.js SHARED_SERVER_FILES and copied to the site
// through tools/publish.mjs PAGE_MODULES_WITH_SERVER_IMPORTS. Rules are kept in the browser per slate with the other GPP settings (lineup-memory.js); an unfinished rule is kept, said
// beside its line and left out of the Build with a note. Pure apart from the console warning in cleanStoredLineupRules and the wiring, which takes its page state as arguments.
// GPP only (Adam 12-29): a short form on top ("if X is in / is NOT in, raise / cut these men by N%") saves an ordinary if-then rule; "exactly" in an IF, price and ownership
// groups and the IF man's teammates or opponents in a count are offered here too. A view with `cash` (Showdown's Cash tab) shows none of them.
// Showdown reuses this editor (Adam 8:22 PM 12-24; public/js/showdown/rules-view.js): with `view.showdown` the check is Showdown's format (six seats, K a position) and every man
// and every set carries a seat picker (Captain, FLEX or Either); the game sets are left out (a showdown is one game). Without it, classic's editor is exactly as it was.
import { escapeHtml } from "./format.js?v=fb41a375d0";
import { teamLogoHtml } from "./player-row.js?v=fb41a375d0";
import {
  validateLineupRules,
  incompleteWhy,
  ruleSentence,
  MAX_LINEUP_RULES,
  MAX_EFFECTS,
  MAX_TESTS,
  MAX_DEPTH,
  LINEUP_SIZE,
  BOOST_OPS,
  BOOST_MAX,
  ruleTrigger,
  SHOWDOWN_FORMAT,
  MAX_UNLESS,
  impossibleWords,
  COUNT_REL_KINDS,
} from "../server/lineup/if-rules.js?v=fb41a375d0";

/** Page-only state: the rules open for editing (by id), the armed "Pick from list" ({ id, path, f }), and the last refusal's sentence. */
export const lrUi = { open: new Set(), pick: null, msg: "", off: new Map() };
const LR_UI = lrUi; // the same object, for the wiring, whose own `lrUi` is the caller's
/** The page state a view draws with: Showdown passes its own (`view.ui`), so its open rules and armed pick never mix with classic's. */
const uiOf = (view) => view?.ui ?? lrUi;
/** The shared check's options for a view: Showdown's format when `view.showdown`. */
const checkOpts = (view) => (view?.showdown ? { showdown: true } : {});
// Showdown's seat choices, beside each man and on each set (Adam 8:22 PM 12-24): "" is either seat.
const ROLE_CHOICES = Object.freeze([
  ["", "either seat"],
  ["cpt", "Captain"],
  ["flex", "FLEX"],
]);
const SD_POS_CHOICES = Object.freeze([
  ["QB", "QB"],
  ["RB", "RB"],
  ["WR", "WR"],
  ["TE", "TE"],
  ["K", "K"],
  ["DST", "DST"],
  ["WR/TE", "WR or TE"],
  ["RB/WR/TE", "RB, WR or TE"],
]);
const SD_SET_KINDS = Object.freeze([
  ["players", "players I pick"],
  ["team", "a team"],
  ["pos", "a position"],
  ["posteam", "a position on a team"],
  ["seat", "anyone"],
]);
const SD_TEST_CHOICES = Object.freeze([
  ["has", "this player"],
  ["atLeast", "at least"],
  ["atMost", "at most"],
]);

const POS_CHOICES = Object.freeze([
  ["QB", "QB"],
  ["RB", "RB"],
  ["WR", "WR"],
  ["TE", "TE"],
  ["DST", "DST"],
  ["WR/TE", "WR or TE"],
  ["RB/WR/TE", "RB, WR or TE"],
]);
const SET_KINDS = Object.freeze([
  ["players", "players I pick"],
  ["team", "a team"],
  ["game", "a game"],
  ["pos", "a position"],
  ["posteam", "a position on a team"],
  ["posgame", "a position in a game"],
]);
// GPP only (Adam 12-29): groups by price or ownership, and "exactly" in an IF.
const RANGE_SET_KINDS = Object.freeze([
  ["price", "players by price"],
  ["own", "players by ownership"],
]);
const EXACT_TEST = Object.freeze(["exactly", "exactly"]);
// The IF man's own sets, offered on a raise or cut only when the IF names one man (stage two).
const REL_SET_KINDS = Object.freeze([
  ["mates", "his teammates"],
  ["opps", "his opponents"],
  ["ingame", "the others in his game"],
]);
const REL_OF_KIND = Object.freeze({ mates: "mates", opps: "opps", ingame: "game" });
const ANY_POS = "";
const EFFECT_CHOICES = Object.freeze([
  ["atLeast", "require at least"],
  ["atMost", "allow at most"],
  ["exactly", "require exactly"],
  ["none", "forbid"],
  ["raise", "raise"],
  ["cut", "cut"],
]);
const isBoost = (op) => BOOST_OPS.includes(op);
const BOOST_DEFAULT_PCT = 10;
const TEST_CHOICES = Object.freeze([
  ["has", "this player is in the lineup"],
  ["atLeast", "at least"],
  ["atMost", "at most"],
]);
// The two ready-made position sentences (stage three): their own choices.
const EVERY_CHOICES = Object.freeze([
  ["every", "every"],
  ["one", "one"],
]);
const STACK_OP_CHOICES = Object.freeze([
  ["atLeast", "at least"],
  ["atMost", "at most"],
  ["exactly", "exactly"],
]);
const STACK_SIDE_CHOICES = Object.freeze([
  ["team", "the same team"],
  ["opp", "the opposing team"],
  ["game", "the same game"],
]);
const LIMIT_SIDE_CHOICES = Object.freeze([
  ["team", "team"],
  ["game", "game"],
]);
const PAIR_SIDE_CHOICES = Object.freeze([
  ["team", "same team"],
  ["opp", "opposing"],
]);
const JOIN_CHOICES = Object.freeze([
  ["or", "any of these"],
  ["and", "all of these"],
]);
// The quick player limit (Adam 2:32 PM 12-26): "At most / at least / exactly [N] of [these men]", and with "at most" an "except in stacks" tick.
const PICK_OP_CHOICES = Object.freeze([
  ["atMost", "At most"],
  ["atLeast", "At least"],
  ["exactly", "Exactly"],
]);
const PICK_STACK_TIP =
  "Ticked: a picked man whose own team's QB is in the lineup does not count toward this limit; the picked men whose QB is not in are still held to it. On Showdown the QB counts at Captain or FLEX.";
// Said on the hover only: a share or a maximum shapes a batch, so the one-lineup tools leave it out and keep every other rule.
const ONE_LINEUP_WORDS =
  "A share of lineups and a maximum shape Build only: Swaps, Fill the rest and the hint keep every other rule, and treat a 0% maximum as a forbid.";
const SHARE_TIP = `Blank: every lineup. A percent: the rule holds in at least that share of the lineups it applies to (for an if-then rule, the lineups its IF holds in); the rest are free. ${ONE_LINEUP_WORDS}`;
const MAX_TIP = `Blank: no limit. A percent: at most that share of this build's lineups meet this group. ${ONE_LINEUP_WORDS}`;
const clone = (v) => JSON.parse(JSON.stringify(v));
const isGroup = (c) => c !== null && typeof c === "object" && ("and" in c || "or" in c);
const whole = (t) => {
  const s = String(t ?? "").trim();
  return /^\d+$/.test(s) ? Number(s) : NaN;
};

/**
 * A remembered rule list read back: { rules, dropped }. Each rule is held to the shared check in its draft form (a man not picked yet is allowed), so a malformed one is left out,
 * counted (the section's closed line says it) and warned about, never thrown; a repeated id is given a fresh one. `opts`: { showdown } for Showdown's remembered rules.
 */
export function cleanStoredLineupRules(raw, opts = {}) {
  if (raw === undefined || raw === null) return { rules: [], dropped: 0 };
  if (!Array.isArray(raw)) {
    console.warn("nfldfs: the remembered group limits and if-then rules are not a list; ignored");
    return { rules: [], dropped: 1 };
  }
  const rules = [];
  let dropped = 0;
  for (const r of raw.slice(0, MAX_LINEUP_RULES)) {
    const checked = validateLineupRules([r], { draft: true, showdown: Boolean(opts.showdown) });
    if (checked.error) {
      dropped++;
      continue;
    }
    const rule = checked.rules[0];
    if (rules.some((x) => x.id === rule.id)) rule.id = newRuleId(rules);
    rules.push(rule);
  }
  dropped += Math.max(0, raw.length - MAX_LINEUP_RULES);
  if (dropped) console.warn(`nfldfs: ${dropped} remembered group limit or if-then rule(s) could not be read; left out`);
  return { rules, dropped };
}

/**
 * Keeps on the editor's page state `ui` the rules the last Build switched off as impossible (its answer's `rulesOff` ids), each tied to the rule as that Build sent it, so a rule
 * changed or replaced since is no longer marked. Every Build answer replaces the marks; none clears them.
 */
export function markRulesOff(ui, sentRules, offIds) {
  const ids = new Set(Array.isArray(offIds) ? offIds.map(String) : []);
  ui.off = new Map(
    (Array.isArray(sentRules) ? sentRules : [])
      .filter((r) => ids.has(String(r?.id)))
      .map((r) => [r.id, JSON.stringify(r)]),
  );
}

/** True when the last Build switched `rule` off as impossible and the rule is still as it sent it (markRulesOff). */
export const switchedOff = (rule, ui) => ui?.off?.get(rule.id) === JSON.stringify(rule);

/** The first "rN" id no rule holds. */
export function newRuleId(rules) {
  const used = new Set((rules ?? []).map((r) => r.id));
  let n = 1;
  while (used.has(`r${n}`)) n++;
  return `r${n}`;
}

/** What a Build sends and what it cannot: `live` (switched on and complete, sent as they are), `incomplete` ([{ rule, why }], switched on but unfinished: said in the Build's notes).
 *  `opts`: { showdown } for Showdown's rules. */
export function usableLineupRules(rules, opts = {}) {
  const live = [];
  const incomplete = [];
  for (const r of rules ?? []) {
    if (!r.on) continue;
    const why = incompleteWhy(r, opts);
    if (why) incomplete.push({ rule: r, why });
    else live.push(clone(r));
  }
  return { live, incomplete };
}

/** The Build's note for each unfinished rule (G62: never left out silently). */
export const incompleteNotes = (incomplete) =>
  incomplete.map(({ rule, why }) => `The rule "${rule.name}" is not finished, so this Build did not use it: ${why}`);

/** The section's closed-line words for the rules: "2 if-then rules (1 off)", "" for none; `dropped` remembered rules that could not be read are counted. */
export function lineupRulesSummary(rules, dropped = 0) {
  const list = rules ?? [];
  const off = list.filter((r) => !r.on).length;
  const unread = dropped ? `${dropped} remembered ${dropped === 1 ? "rule" : "rules"} could not be read` : "";
  if (!list.length) return unread;
  const words = `${list.length} ${list.length === 1 ? "rule" : "rules"}${off ? ` (${off} off)` : ""}`;
  return unread ? `${words}; ${unread}` : words;
}

/** The hover summary's words for the rules a Build sends (lineup-settings.js activeRulesSummary): "2 if-then rules", "" for none. */
export const lineupRulesRequestText = (live) =>
  live.length
    ? `${live.length} group limit${live.length === 1 ? "" : "s"} or if-then rule${live.length === 1 ? "" : "s"}`
    : "";

// ---------------------------------------------------------------------------------------------------------------
// Editing (pure: each returns { rules } or { msg })
// ---------------------------------------------------------------------------------------------------------------

const defaultSet = (parts) => (parts.teams?.length ? { team: parts.teams[0] } : { pos: ["WR"] });

/**
 * A new rule: a group limit ("Every lineup: at most 3 of <first team> players"), an if-then rule whose test still needs its man, or one of the two ready-made position sentences
 * (`kind` "stack": "Stack every QB with at least 1 WR/TE from the same team"; "poslimit": "Limit RB/WR/TE from the same team to 2").
 */
export function addLineupRule(rules, kind, parts) {
  if ((rules ?? []).length >= MAX_LINEUP_RULES)
    return { msg: `At most ${MAX_LINEUP_RULES} group limits and if-then rules work together.` };
  const id = newRuleId(rules);
  const n = (rules ?? []).length + 1;
  const sentence =
    kind === "stack"
      ? { kind: "stack", every: true, pos: ["QB"], op: "atLeast", n: 1, with: ["WR", "TE"], side: "team" }
      : kind === "poslimit"
        ? { kind: "limit", pos: ["RB", "WR", "TE"], side: "team", n: 2, unless: [], join: "or" }
        : kind === "pick"
          ? { kind: "pick", op: "atMost", n: 1, who: [], stack: false }
          : null;
  if (sentence) {
    const name = `${kind === "stack" ? "Stack" : kind === "pick" ? "Player limit" : "Position limit"} ${n}`;
    return { rules: [...(rules ?? []), { id, name, on: true, if: null, then: [], sentence }], id };
  }
  const rule =
    kind === "if"
      ? {
          id,
          name: `If-then rule ${n}`,
          on: true,
          if: { and: [{ has: null }] },
          then: [{ set: { who: [] }, op: "atLeast", n: 1 }], // no team chosen for him: he says who it is about
        }
      : { id, name: `Group limit ${n}`, on: true, if: null, then: [{ set: defaultSet(parts), op: "atMost", n: 3 }] };
  return { rules: [...(rules ?? []), rule], id };
}

// ---------------------------------------------------------------------------------------------------------------
// The short form (pure): "if X is in / is NOT in, raise / cut these men by N%"
// ---------------------------------------------------------------------------------------------------------------

const QUICK_ID = "quick"; // the armed pick's id while "Pick from list" fills the short form
const QUICK_DEFAULT_PCT = "10";
const emptyQuick = (pct = QUICK_DEFAULT_PCT) => ({ x: null, not: false, men: [], pct });
/** The short form's half-filled state, kept with the page state so a redraw keeps it. */
export const quickOf = (ui) => (ui.quick ??= emptyQuick());

/** A man picked for the short form: the first is X, each one after him is a man to raise or cut. */
export function quickAdd(quick, id, slot = quick.x === null ? "x" : "men") {
  if (slot === "x") return { ...quick, x: id, men: quick.men.filter((m) => m !== id) };
  return id === quick.x || quick.men.includes(id) ? quick : { ...quick, men: [...quick.men, id] };
}

/** True when this man is in the short form, as X or as a man to raise or cut. */
export const inQuickForm = (ui, id) => ui.quick != null && (ui.quick.x === id || ui.quick.men.includes(id));

/** A press on a man's `Add to a rule` (and the form's own ×): in the form he comes out, else he goes in. */
export function toggleQuickMan(ui, id) {
  const q = quickOf(ui);
  ui.quick = inQuickForm(ui, id)
    ? { ...q, x: q.x === id ? null : q.x, men: q.men.filter((m) => m !== id) }
    : quickAdd(q, id);
  ui.msg = "";
}

/** After a man goes in: the Optimizer panel, where it scrolls on its own, moves just far enough to show the form. The page never moves. */
export function showQuickForm(ui) {
  if (ui.quick?.x == null || typeof document === "undefined") return;
  requestAnimationFrame(() => {
    const form = [...document.querySelectorAll(".opt .lr-quick")].find((el) => el.offsetParent !== null);
    const panel = form?.closest(".opt");
    if (!panel || panel.scrollHeight <= panel.clientHeight) return;
    const below =
      form.getBoundingClientRect().bottom - Math.min(panel.getBoundingClientRect().bottom, window.innerHeight);
    if (below > 0) panel.scrollTop += below + 48; // clear of the fade at the panel's foot
  });
}

/** The `Add to a rule` button on a name's line in a player list, after his tags, lit while he is in the form; its zero-width holder moves nothing in the row (look/rules.css). */
export function addToRuleHtml(ui, id) {
  const on = inQuickForm(ui, String(id));
  const title = on ? "In the rule. Click to take him out" : "Add to a rule";
  return `<span class="lr-plus"><button type="button" class="lr-addto" data-action="add-to-rule" data-id="${escapeHtml(String(id))}" aria-pressed="${on}" title="${title}" aria-label="${title}">+</button></span>`;
}

/** The ordinary if-then rule the short form saves, added to `rules`: { rules, id } or { msg }. `op`: "raise" or "cut". */
export function quickRule(rules, quick, op, view) {
  const list = rules ?? [];
  if (list.length >= MAX_LINEUP_RULES)
    return { msg: `At most ${MAX_LINEUP_RULES} group limits and if-then rules work together.` };
  if (quick.x === null) return { msg: "Pick the player the rule is about." };
  if (!quick.men.length) return { msg: `Pick at least one player to ${op}.` };
  const pct = Number(String(quick.pct ?? "").trim());
  if (!(pct >= 1 && pct <= BOOST_MAX[op])) return { msg: `A ${op} is a percent from 1 to ${BOOST_MAX[op]}.` };
  const has = { has: quick.x };
  const id = newRuleId(list);
  const rule = {
    id,
    name: `If-then rule ${list.length + 1}`,
    on: true,
    if: { and: [quick.not ? { not: has } : has] },
    then: [{ set: { who: [...quick.men] }, op, pct }],
  };
  const checked = validateLineupRules([rule], checkOpts(view));
  if (checked.error) return { msg: checked.error };
  return { rules: [...list, checked.rules[0]], id };
}

/** The kind of set the dropdown shows. */
export function setKind(set) {
  if (set?.rel === "mates") return "mates";
  if (set?.rel === "opps") return "opps";
  if (set?.rel === "game") return "ingame";
  if (Array.isArray(set?.who)) return "players";
  if (set?.price) return "price";
  if (set?.own) return "own";
  if (set?.pos && set.team) return "posteam";
  if (set?.pos && set.game) return "posgame";
  if (set?.team) return "team";
  if (set?.game) return "game";
  if (set?.role && !set.pos) return "seat"; // Showdown: anyone at a seat
  return "pos";
}

/** A set of `kind`, keeping what it can of `set` (its team, game or positions; in Showdown its seat). */
function setOfKind(kind, set, parts) {
  const team = set?.team ?? parts.teams?.[0];
  const game = set?.game ?? parts.games?.[0];
  const pos = set?.pos ?? ["WR"];
  if (REL_OF_KIND[kind]) return set?.pos ? { rel: REL_OF_KIND[kind], pos: set.pos } : { rel: REL_OF_KIND[kind] };
  // Showdown's seat on the set goes with it to the new kind; classic's sets carry none, so theirs are as before.
  const seated = (s) => (set?.role ? { ...s, role: set.role } : s);
  if (kind === "seat") return { role: set?.role ?? "cpt" };
  if (kind === "players") return seated({ who: [] });
  if (kind === "price" || kind === "own") return seated(set?.pos ? { [kind]: {}, pos: set.pos } : { [kind]: {} });
  if (kind === "team") return seated({ team });
  if (kind === "game") return seated({ game });
  if (kind === "posteam") return seated({ pos, team });
  if (kind === "posgame") return seated({ pos, game });
  return seated({ pos });
}

/** The rule's IF as a group (the editor always edits a group at the top; a rule written by hand may hold one test). */
const rootGroup = (rule) => (rule.if === null ? null : isGroup(rule.if) ? rule.if : { and: [rule.if] });

/** The node at `path` ("c" the IF's top group, "c.0.2" a child inside it, "e.1" an effect) with its parent list and index; `node` may be { not: X }. */
function locate(rule, path) {
  const parts = path.split(".");
  if (parts[0] === "e") {
    const i = Number(parts[1]);
    return { list: rule.then, index: i, node: rule.then[i] };
  }
  let group = rule.if;
  let list = null;
  let index = -1;
  let node = group;
  for (const step of parts.slice(1)) {
    const inner = node.not ?? node;
    list = inner.and ?? inner.or;
    index = Number(step);
    node = list[index];
    group = node;
  }
  return { list, index, node };
}

/** The test or group at `node`, with any "not" taken off. */
const bare = (node) => (node && "not" in node ? node.not : node);
/** Puts `value` back at the located place, keeping its "not". */
function replaceAt(rule, at, value) {
  const wrapped = at.node && "not" in at.node ? { not: value } : value;
  if (at.list === null) rule.if = wrapped;
  else at.list[at.index] = wrapped;
}

/** The set a node holds (a count test's or an effect's), or null. */
const setOf = (node) => node?.count ?? node?.set ?? null;

/** How deep the node at `path` sits (the top group is 1). */
const depthOf = (path) => path.split(".").length;
/** The simple tests in a condition. */
const testCount = (c) =>
  !c ? 0 : "not" in c ? testCount(c.not) : isGroup(c) ? (c.and ?? c.or).reduce((s, x) => s + testCount(x), 0) : 1;

/** One edit to a ready-made sentence `s` (changed in place): null when made, or { msg } with the reason. */
function editSentence(s, field, value, view) {
  const size = view.showdown ? SHOWDOWN_FORMAT.size : LINEUP_SIZE;
  if (field === "s-every") s.every = value === "every";
  else if (field === "s-pos") s.pos = String(value).split("/");
  else if (field === "s-with") s.with = String(value).split("/");
  else if (field === "s-op") {
    s.op = String(value);
    if (s.op === "atLeast" && s.n < 1) s.n = 1; // "at least 0" stacks nothing
    if (s.kind === "pick" && s.op !== "atMost") s.stack = false; // "except in stacks" goes with "at most" only
  } else if (field === "s-stack" && s.kind === "pick") s.stack = Boolean(value);
  else if (field === "s-n") {
    const n = whole(value);
    if (!Number.isInteger(n) || n > size - 1) return { msg: `The count is a whole number from 0 to ${size - 1}.` };
    s.n = n;
  } else if (field === "s-side") {
    s.side = String(value);
    // A game has no opposing team: a limit laid over games pairs with men of that game.
    if (s.kind === "limit" && s.side === "game") s.unless = s.unless.map((u) => ({ ...u, side: "team" }));
  } else if (field === "s-join") s.join = value === "and" ? "and" : "or";
  else if (field === "add-unless") {
    if (s.unless.length >= MAX_UNLESS) return { msg: `A limit has at most ${MAX_UNLESS} pairings.` };
    s.unless.push({ pos: ["QB"], side: "team" });
  } else return { msg: "That choice is not one this rule knows." };
  return null;
}

/**
 * One edit to the rule `id`: `path` ("" the rule itself, "c..." its IF, "e.N" an effect), `field` and the typed or picked `value`. `view`: { parts: {teams, games}, idOf(text) the player
 * id for a picker's text or null, nameOf(id) }. Returns { rules } or { msg } with the reason (nothing is changed then).
 */
export function editLineupRule(rules, id, path, field, value, view) {
  const at0 = rules.findIndex((r) => r.id === id);
  if (at0 < 0) return { msg: "That rule is no longer there." };
  const rule = clone(rules[at0]);
  if (rule.if !== null) rule.if = rootGroup(rule);
  // Every edit is held to the shared check in its draft form before it is kept, so the editor can never make a rule the remembered list would have to drop on reload.
  const done = () => {
    const checked = validateLineupRules([rule], { draft: true, ...checkOpts(view) });
    if (checked.error) return { msg: checked.error.replace(/^Rule 1\b/, `Rule "${rule.name}"`) };
    return { rules: rules.map((r, i) => (i === at0 ? rule : r)) };
  };
  const parts = view.parts ?? { teams: [], games: [] };
  if (path === "") {
    if (field === "on") rule.on = Boolean(value);
    else if (field === "name") {
      const name = String(value ?? "").trim();
      if (!name) return { msg: "A rule needs a name." };
      if (name.length > 60) return { msg: "A rule's name is at most 60 characters." };
      rule.name = name;
    } else if (field === "kind") {
      rule.if = value === "if" ? { and: [{ has: null }] } : null;
      if (rule.if) delete rule.maxExposure; // a maximum exposure is a group limit's only
    } else if (field === "add-effect") {
      if (rule.then.length >= MAX_EFFECTS) return { msg: `A rule has at most ${MAX_EFFECTS} THEN parts.` };
      rule.then.push({ set: defaultSet(parts), op: "atMost", n: 1 });
    } else if (field === "share" || field === "maxExposure") {
      // Blank is none: the rule holds in every lineup (share) or has no cap (maximum exposure).
      const text = String(value ?? "").trim();
      const lo = field === "share" ? 1 : 0;
      const pct = whole(text);
      if (text === "") delete rule[field];
      else if (!Number.isInteger(pct) || pct < lo || pct > 99)
        return {
          msg: `${field === "share" ? "A share of lineups" : "A maximum exposure"} is a whole percent from ${lo} to 99, or blank for none.`,
        };
      else rule[field] = pct;
    } else if (rule.sentence) {
      const made = editSentence(rule.sentence, field, value, view);
      if (made) return made;
    }
    return done();
  }
  if (path === "p" && rule.sentence?.kind === "pick") {
    // The player limit's picked men: one added by name or from the list, or ×.
    const s = rule.sentence;
    if (field === "who-add") {
      const pid = view.idOf(value);
      if (pid === null) return { msg: `No player called ${String(value).trim() || "that"} is on this slate.` };
      if (!s.who.includes(pid)) s.who.push(pid);
    } else if (field === "who-del") s.who = s.who.filter((x) => x !== String(value));
    else return { msg: "That choice is not one this rule knows." };
    return done();
  }
  if (path.startsWith("u.") && rule.sentence?.kind === "limit") {
    // One pairing of a limit sentence's "unless paired with": its positions, its side, or ×.
    const i = Number(path.slice(2));
    const pair = rule.sentence.unless[i];
    if (!pair) return { msg: "That pairing is no longer there." };
    if (field === "del-node") rule.sentence.unless.splice(i, 1);
    else if (field === "u-pos") pair.pos = String(value).split("/");
    else if (field === "u-side") pair.side = String(value);
    else return { msg: "That choice is not one this rule knows." };
    return done();
  }
  const at = locate(rule, path);
  const node = bare(at.node);
  if (!node) return { msg: "That part of the rule is no longer there." };
  if (field === "not") {
    if (at.list === null) return { msg: "Put the not on a part inside the IF." };
    replaceAt(rule, { ...at, node: null }, value ? { not: node } : node);
    return done();
  }
  if (field === "match") {
    const kids = node.and ?? node.or;
    replaceAt(rule, at, value === "or" ? { or: kids } : { and: kids });
    return done();
  }
  if (field === "add-test" || field === "add-group") {
    const kids = node.and ?? node.or;
    if (testCount(rule.if) >= MAX_TESTS) return { msg: `An IF has at most ${MAX_TESTS} tests.` };
    if (field === "add-group" && depthOf(path) >= MAX_DEPTH) return { msg: `An IF nests at most ${MAX_DEPTH} levels.` };
    kids.push(field === "add-group" ? { or: [{ has: null }] } : { has: null });
    return done();
  }
  if (field === "del-node") {
    if (path.startsWith("e.")) {
      if (rule.then.length <= 1) return { msg: "A rule needs at least one THEN part." };
      rule.then.splice(at.index, 1);
    } else {
      if (at.list === null) return { msg: "The IF's top group stays; switch the rule to Every lineup to drop its IF." };
      if (at.list.length <= 1) return { msg: "A group needs at least one test." };
      at.list.splice(at.index, 1);
    }
    return done();
  }
  if (field === "test") {
    const set = setOf(node) ?? defaultSet(parts);
    const kept = Number.isInteger(node.n) ? node.n : 1;
    const n = value === "atLeast" ? Math.max(1, kept) : kept; // "at least 0" tests nothing
    replaceAt(rule, at, value === "has" ? { has: null } : { count: set, op: value, n });
    return done();
  }
  if (field === "eop") {
    // His game is a raise or cut's set only; a count or forbid keeps his teammates or opponents (GPP), else takes the default set.
    const rel = node.set?.rel;
    const countSet = rel !== undefined && (view.cash || !COUNT_REL_KINDS.includes(rel)) ? defaultSet(parts) : node.set;
    if (isBoost(value)) {
      const pct = typeof node.pct === "number" ? Math.min(node.pct, BOOST_MAX[value]) : BOOST_DEFAULT_PCT;
      replaceAt(rule, at, { set: node.set, op: value, pct });
      // A raise or cut counts in every lineup its IF holds in: no share of lineups or maximum exposure goes with it.
      delete rule.share;
      delete rule.maxExposure;
    } else if (value === "none") replaceAt(rule, at, { set: countSet, op: "none" });
    else {
      const kept = Number.isInteger(node.n) ? node.n : 1;
      replaceAt(rule, at, { set: countSet, op: value, n: value === "atLeast" ? Math.max(1, kept) : kept }); // "at least 0" is no rule
    }
    return done();
  }
  if (field === "pct") {
    const pct = Number(String(value ?? "").trim());
    const most = BOOST_MAX[node.op] ?? BOOST_MAX.raise;
    if (!isBoost(node.op) || String(value ?? "").trim() === "" || !Number.isFinite(pct) || pct < 1 || pct > most)
      return { msg: `A ${node.op === "cut" ? "cut" : "raise"} is a percent from 1 to ${most}.` };
    node.pct = pct;
    return done();
  }
  if (field === "n") {
    const size = view.showdown ? SHOWDOWN_FORMAT.size : LINEUP_SIZE;
    const n = whole(value);
    if (!Number.isInteger(n) || n > size) return { msg: `The count is a whole number from 0 to ${size}.` };
    node.n = n;
    return done();
  }
  if (field === "has") {
    const pid = view.idOf(value);
    if (pid === null) return { msg: `No player called ${String(value).trim() || "that"} is on this slate.` };
    replaceAt(rule, at, node.role ? { has: pid, role: node.role } : { has: pid }); // Showdown: his seat stays
    return done();
  }
  if (field === "role") {
    // Showdown: the test's man at Captain, at FLEX or either.
    const { role: _old, ...rest } = node;
    replaceAt(rule, at, value ? { ...rest, role: String(value) } : rest);
    return done();
  }
  const set = setOf(node);
  if (!set) return { msg: "That part of the rule has no set of players." };
  const put = (next) => {
    if ("count" in node) node.count = next;
    else node.set = next;
  };
  if (field === "skind") put(setOfKind(value, set, parts));
  else if (field === "team") put({ ...set, team: String(value) });
  else if (field === "game") put({ ...set, game: String(value) });
  else if (field === "pos" && String(value) === ANY_POS) {
    const { pos: _any, ...rest } = set;
    put(rest);
  } else if (field === "min" || field === "max") {
    const kind = set.price ? "price" : set.own ? "own" : null;
    if (!kind) return { msg: "That part of the rule has no price or ownership range." };
    const text = String(value ?? "").replace(/[$,%\s]/g, "");
    if (text !== "" && !/^\d+(\.\d+)?$/.test(text))
      return {
        msg: kind === "price" ? "A price is a whole number of dollars." : "Ownership is a percent from 0 to 100.",
      };
    const range = { ...set[kind] };
    if (text === "") delete range[field];
    else range[field] = Number(text);
    put({ ...set, [kind]: range });
  } else if (field === "pos") put({ ...set, pos: String(value).split("/") });
  else if (field === "who-add") {
    const pid = view.idOf(value);
    if (pid === null) return { msg: `No player called ${String(value).trim() || "that"} is on this slate.` };
    if (!set.who.includes(pid)) put({ ...set, who: [...set.who, pid] }); // a set's seat (Showdown) stays; classic's picked set holds only its men
  } else if (field === "who-del") {
    const gone = String(value);
    const next = { ...set, who: set.who.filter((x) => x !== gone) };
    if (set.roles) {
      const roles = { ...set.roles };
      delete roles[gone];
      if (Object.keys(roles).length) next.roles = roles;
      else delete next.roles;
    }
    put(next);
  } else if (field === "srole") {
    // Showdown: the whole set at Captain, at FLEX or either; a picked set's own seats per man give way to it.
    const { role: _r, roles: _m, ...rest } = set;
    put(value ? { ...rest, role: String(value) } : rest);
  } else if (field === "mrole") {
    // Showdown: one picked man's own seat ("<id>|<cpt, flex or blank>"); a seat the whole set had becomes each man's own first.
    const [pid, seat] = String(value).split("|");
    const roles = {};
    for (const id of set.who) {
      const own = set.roles?.[id] ?? set.role;
      if (own) roles[id] = own;
    }
    if (seat) roles[pid] = seat;
    else delete roles[pid];
    const { role: _r, roles: _m, ...rest } = set;
    put(Object.keys(roles).length ? { ...rest, roles } : rest);
  } else return { msg: "That choice is not one this rule knows." };
  return done();
}

/** A pool row picked while "Pick from list" is armed: the man joins the armed test (which then disarms) or set. Returns { rules, keep } (keep: stay armed) or { msg }. */
export function pickIntoRule(rules, pick, playerId, view) {
  const label = view.labelOf(playerId);
  const made = editLineupRule(rules, pick.id, pick.path, pick.f === "has" ? "has" : "who-add", label, view);
  return made.msg ? made : { rules: made.rules, keep: pick.f !== "has" };
}

// ---------------------------------------------------------------------------------------------------------------
// Drawing
// ---------------------------------------------------------------------------------------------------------------

const opts = (list, current) =>
  list
    .map(
      ([v, label]) =>
        `<option value="${escapeHtml(v)}"${v === current ? " selected" : ""}>${escapeHtml(label)}</option>`,
    )
    .join("");
const field = (rid, path, f) => `data-lr-rule="${escapeHtml(rid)}" data-lr-path="${escapeHtml(path)}" data-lr-f="${f}"`;
const sel = (rid, path, f, list, current, label) =>
  `<select ${field(rid, path, f)} aria-label="${escapeHtml(label)}">${opts(list, current)}</select>`;
const btn = (rid, path, op, text, title = "") =>
  `<button type="button" class="lr-btn" data-lr-rule="${escapeHtml(rid)}" data-lr-path="${escapeHtml(path)}" data-lr-op="${op}"${title ? ` title="${escapeHtml(title)}" aria-label="${escapeHtml(title)}"` : ""}>${text}</button>`;
const numBox = (rid, path, n) =>
  `<input class="lr-n" ${field(rid, path, "n")} inputmode="numeric" maxlength="1" autocomplete="off" value="${escapeHtml(n ?? "")}" aria-label="How many" />`;
/** A word and its control held together, so a line breaks only between such groups. */
const grp = (...parts) => `<span class="lr-count">${parts.join("")}</span>`;
/** The last refusal, drawn right under the box it is about: "" for every other box. */
const under = (rid, path, f, view) => {
  const { msg, at } = uiOf(view);
  return msg && at?.id === rid && at.path === path && at.f === f
    ? `<span class="ovmsg lr-msg">${escapeHtml(msg)}</span>`
    : "";
};
const isPicking = (rid, path, f, view) => {
  const ui = uiOf(view);
  return ui.pick?.id === rid && ui.pick.path === path && ui.pick.f === f;
};
const pickBtn = (rid, path, f, view) =>
  isPicking(rid, path, f, view)
    ? `<button type="button" class="lr-btn lr-picking" data-lr-op="pick-done">Done picking</button><span class="lr-hint">click players in the list</span>`
    : `<button type="button" class="lr-btn" data-lr-rule="${escapeHtml(rid)}" data-lr-path="${escapeHtml(path)}" data-lr-op="pick" data-lr-target="${f}" title="Then click players in the list to add them">Pick from list</button>`;
/** The name boxes' shared list of the slate's players: Showdown's has its own id, so the two never share one. */
const listIdOf = (view) => (view?.showdown ? "sd-lr-players" : "lr-players");
const nameBox = (rid, path, f, placeholder, view) =>
  `<input class="lr-who" ${field(rid, path, f)} list="${listIdOf(view)}" autocomplete="off" placeholder="${escapeHtml(placeholder)}" aria-label="${escapeHtml(placeholder)}" />`;
/** Showdown's seat picker (Captain, FLEX or Either) for field `f`; `current` the seat as the rule holds it (null: the group's men differ, shown as "mixed" so any choice is a change),
 *  `prefix` the value's prefix (a picked man's id and a bar). */
const roleSel = (rid, path, f, current, label, prefix = "") => {
  const mixed = current === null ? `<option value="mixed" disabled selected>mixed</option>` : "";
  const choices = ROLE_CHOICES.map(
    ([v, text]) =>
      `<option value="${escapeHtml(`${prefix}${v}`)}"${current !== null && v === (current ?? "") ? " selected" : ""}>${escapeHtml(text)}</option>`,
  ).join("");
  return `<select class="lr-role" ${field(rid, path, f)} aria-label="${escapeHtml(label)}" title="${escapeHtml(label)}">${mixed}${choices}</select>`;
};

/**
 * A set's choices: its kind, then its team, game, positions or price or ownership range, or its picked men as chips with × and a name box. `rel` (a THEN part's set only):
 * { offer, who, game } where `offer` says the IF names one man, so his teammates and opponents are offered (with `game`, for a raise or cut, the others in his game), and
 * `who` is his name ("his" before he is picked).
 */
function setHtml(rid, path, set, view, rel = null) {
  const sd = Boolean(view.showdown);
  const posChoices = sd ? SD_POS_CHOICES : POS_CHOICES;
  const kind = setKind(set);
  const isRel = Boolean(REL_OF_KIND[kind]);
  const relKinds =
    rel && (rel.offer || isRel)
      ? REL_SET_KINDS.filter(([v]) => v !== "ingame" || (!sd && rel.game)).map(([v, label]) => [
          v,
          rel.who ? label.replace(/^his /, `${rel.who}'s `).replace(/ his /, ` ${rel.who}'s `) : label,
        ])
      : [];
  const ranged = kind === "price" || kind === "own";
  const kinds = [...(sd ? SD_SET_KINDS : SET_KINDS), ...(view.cash && !ranged ? [] : RANGE_SET_KINDS), ...relKinds];
  const out = [sel(rid, path, "skind", kinds, kind, "Which players")];
  // "a position" and its dropdown stay on one line.
  if (kind === "posteam" || kind === "posgame" || kind === "pos")
    out.push(grp(out.pop(), sel(rid, path, "pos", posChoices, (set.pos ?? ["WR"]).join("/"), "Position")));
  if (isRel || ranged)
    // Not held to the group's dropdown: held, the pair left "exactly 1 of" alone on its line.
    out.push(sel(rid, path, "pos", [[ANY_POS, "any position"], ...posChoices], (set.pos ?? []).join("/"), "Position"));
  if (ranged) {
    const box = (f, label) =>
      `<input class="lr-n lr-pct" ${field(rid, path, f)} inputmode="decimal" maxlength="6" autocomplete="off" value="${escapeHtml(set[kind][f] ?? "")}" placeholder="${f}" aria-label="${label}" />`;
    const [pre, mid, post] = kind === "price" ? ["$", "to $", ""] : ["", "to", "%"];
    const word = kind === "price" ? "price" : "ownership";
    const span = (text) => (text ? `<span>${text}</span>` : "");
    out.push(
      `<span class="lr-count lr-range">${span(pre)}${box("min", `Least ${word}`)}${span(mid)}${box("max", `Most ${word}`)}${span(post)}</span>`,
      under(rid, path, "min", view),
      under(rid, path, "max", view),
    );
  }
  if (kind === "team" || kind === "posteam") {
    const teams = view.parts.teams.includes(set.team) ? view.parts.teams : [set.team, ...view.parts.teams];
    out.push(
      sel(
        rid,
        path,
        "team",
        teams.map((t) => [t, t]),
        set.team,
        "Team",
      ),
    );
  }
  if (kind === "game" || kind === "posgame") {
    const games = view.parts.games.includes(set.game) ? view.parts.games : [set.game, ...view.parts.games];
    out.push(
      sel(
        rid,
        path,
        "game",
        games.map((g) => [g, g.replace("@", " @ ")]),
        set.game,
        "Game",
      ),
    );
  }
  if (kind === "players") {
    // One man per line (logo, name, his seat, ×), under the group's setter and over the box that adds the next: the block sits below the count's line (CSS order).
    const manSeat = (pid) =>
      sd
        ? roleSel(rid, path, "mrole", set.roles?.[pid] ?? set.role ?? "", `${view.nameOf(pid)}'s seat`, `${pid}|`)
        : "";
    const chips = set.who
      .map(
        (pid) =>
          `<span class="ovc lr-chip lr-row">${manLogo(view, pid)}<span class="lr-nm">${escapeHtml(view.nameOf(pid))}</span>${manSeat(pid)}<button type="button" data-lr-rule="${escapeHtml(rid)}" data-lr-path="${escapeHtml(path)}" data-lr-op="who-del" data-lr-who="${escapeHtml(pid)}" title="Take ${escapeHtml(view.nameOf(pid))} out of this rule">×</button></span>`,
      )
      .join("");
    const all =
      sd && set.who.length > 1
        ? `<span class="lr-all">Set every man to ${roleSel(rid, path, "srole", set.roles ? null : (set.role ?? ""), "Set every man to")}</span>`
        : "";
    const add = `<span class="lr-add">${nameBox(rid, path, "who-add", "add a player", view)}${pickBtn(rid, path, "who", view)}${under(rid, path, "who-add", view)}</span>`;
    out.push(`<span class="lr-men">${all}${chips}${add}</span>`);
  } else if (sd && !isRel)
    out.push(
      `<span class="lr-at"><span>at</span>${roleSel(rid, path, "srole", set.role ?? "", "The group's seat")}</span>`,
    );
  return out.join("");
}

/** A named man's team logo before his chip's name; "" when the view knows no team for him. */
const manLogo = (view, id) => teamLogoHtml(view.teamOf?.(id), "opt-tlogo", 16);

/** One IF part: a test (its "not", its kind, its man or count and set, ×) or a group (its "not", all of / any of, its parts indented, + test, + group, ×). */
function condHtml(rid, path, node, view, top) {
  const negated = node && "not" in node;
  const inner = negated ? node.not : node;
  // The top group has no "not" of its own (a "not" goes on the parts inside it), so the editor always holds a group at the top.
  const notBox = top
    ? ""
    : `<label class="lr-not" title="Turn this part around: it holds when it is false"><input type="checkbox" ${field(rid, path, "not")}${negated ? " checked" : ""} />not</label>`;
  const del = top ? "" : btn(rid, path, "del-node", "×", "Remove this part");
  if (isGroup(inner)) {
    const join = "and" in inner ? "and" : "or";
    const kids = inner[join].map((kid, i) => condHtml(rid, `${path}.${i}`, kid, view, false)).join("");
    const deep = depthOf(path) >= MAX_DEPTH;
    return `<div class="lr-group"><div class="lr-line">${notBox}${sel(
      rid,
      path,
      "match",
      [
        ["and", "all of these hold"],
        ["or", "any of these holds"],
      ],
      join,
      "All or any",
    )}${del}</div><div class="lr-kids">${kids}<div class="lr-line">${btn(rid, path, "add-test", "+ test")}${deep ? "" : btn(rid, path, "add-group", "+ group")}</div></div></div>`;
  }
  const kind = "has" in inner ? "has" : inner.op;
  // Showdown: the man's seat beside him ("Smith at Captain", "McKee at FLEX", "Stroud anywhere").
  const hasSeat = view.showdown
    ? `<span class="lr-at"><span>at</span>${roleSel(rid, path, "role", inner.role ?? "", "His seat")}</span>`
    : "";
  const tests = view.showdown ? SD_TEST_CHOICES : TEST_CHOICES;
  const choices = view.cash && kind !== "exactly" ? tests : [...tests, EXACT_TEST];
  const test = `${notBox}${sel(rid, path, "test", choices, kind, "Test")}`;
  if (kind !== "has")
    return `<div class="lr-line">${test}${grp(numBox(rid, path, inner.n), "<span>of</span>")}${under(rid, path, "n", view)}${setHtml(rid, path, inner.count, view)}<span>are in the lineup</span>${del}</div>`;
  // The chosen man, his seat and × stay on one line of their own; the box that names or changes him and Pick from list on the next.
  const named = inner.has !== null;
  const man = named
    ? `<span class="lr-man"><span class="ovc lr-chip">${manLogo(view, inner.has)}${escapeHtml(view.nameOf(inner.has))}</span>${hasSeat}${del}</span>`
    : "";
  // Unnamed, × ends the name box's line: after the test and seat pickers it fell to a line of its own in a narrow panel.
  const pick = `<span class="lr-add">${nameBox(rid, path, "has", named ? "change player" : "a player", view)}${pickBtn(rid, path, "has", view)}${named ? "" : del}${under(rid, path, "has", view)}</span>`;
  return `<div class="lr-line">${test}${named ? "" : hasSeat}${man}${pick}</div>`;
}

/** True when the IF can name one man for a raise or cut of his teammates, opponents or game: its "is in the lineup" tests all name him, or one still waits for its man. */
function offersTrigger(cond) {
  if (!cond) return false;
  if (ruleTrigger(cond) !== null) return true;
  const open = (c) =>
    !c
      ? false
      : "has" in c
        ? c.has === null
        : "not" in c
          ? open(c.not)
          : isGroup(c)
            ? (c.and ?? c.or).some(open)
            : false;
  const named = (c) =>
    !c
      ? 0
      : "has" in c
        ? c.has === null
          ? 0
          : 1
        : "not" in c
          ? named(c.not)
          : isGroup(c)
            ? (c.and ?? c.or).reduce((s, x) => s + named(x), 0)
            : 0;
  return open(cond) && named(cond) === 0;
}

/** A raise or cut's percent box. */
const pctBox = (rid, path, pct) =>
  `<input class="lr-n lr-pct" ${field(rid, path, "pct")} inputmode="decimal" maxlength="5" autocomplete="off" value="${escapeHtml(pct ?? "")}" aria-label="Percent" />`;

/** One THEN part: require at least / allow at most / require exactly / forbid, its count, its set, ×; or raise / cut the projection of a set by N% (stage two). `rule`: its rule. */
function effectHtml(rid, i, e, view, only, rule) {
  const path = `e.${i}`;
  const del = only ? "" : btn(rid, path, "del-node", "×", "Remove this THEN part");
  const trigger = rule.if ? ruleTrigger(rule.if) : null;
  const rel = {
    offer: offersTrigger(rule.if),
    who: trigger === null ? null : view.nameOf(trigger),
    game: isBoost(e.op),
  };
  if (isBoost(e.op)) {
    return `<div class="lr-line">${sel(rid, path, "eop", EFFECT_CHOICES, e.op, "Effect")}${setHtml(rid, path, e.set, view, rel)}${grp("<span>by</span>", pctBox(rid, path, e.pct), "<span>%</span>")}${under(rid, path, "pct", view)}${del}</div>`;
  }
  return `<div class="lr-line">${sel(rid, path, "eop", EFFECT_CHOICES, e.op, "Effect")}${e.op === "none" ? "" : `${grp(numBox(rid, path, e.n), "<span>of</span>")}${under(rid, path, "n", view)}`}${setHtml(rid, path, e.set, view, view.cash ? null : rel)}${del}</div>`;
}

/** True when a rule has a share of lineups or a maximum exposure set (blank is none), so it is not held in every lineup. */
const pacedLimit = (rule) => (rule.share ?? null) !== null || (rule.maxExposure ?? null) !== null;

// A name the app gave: the closed line keeps only its number, which a build's notes use ("If-then rule 2").
const DEFAULT_NAME = /^(If-then rule|Group limit|Stack|Player limit|Position limit|Rule) (\d+)$/;

/** One rule: closed, its line (on/off, its sentence, which opens it on a tap, ×); open, the sentence of choices. */
function ruleHtml(rule, view) {
  const rid = rule.id;
  const open = uiOf(view).open.has(rid);
  const why = incompleteWhy(rule, checkOpts(view));
  const onBox = `<input type="checkbox" class="lr-on" ${field(rid, "", "on")}${rule.on ? " checked" : ""} aria-label="${escapeHtml(`${rule.name} on or off`)}" title="On or off" />`;
  const sentence = ruleSentence(rule, view.nameOf, { teamOf: view.teamOf, qbOf: view.qbOf });
  // The last Build switched it off as impossible: said on its header as an unfinished rule is, the reason on the hover and on a tap (tap-tip.js), no note line under it.
  const offTag =
    !why && switchedOff(rule, uiOf(view))
      ? `<span class="lr-unfinished tap-tip" title="${escapeHtml(impossibleWords(rule.name))}">Impossible</span>`
      : "";
  const flag = why ? `<span class="lr-unfinished" title="${escapeHtml(why)}">not finished, not used</span>` : offTag;
  // A ready-made sentence keeps its kind: no Every lineup / If ... then choice. A group limit held to a share or a maximum is in only some lineups, so it is never called "Every lineup".
  const kindSel = rule.sentence
    ? ""
    : sel(
        rid,
        "",
        "kind",
        [
          ["always", pacedLimit(rule) ? "Group limit" : "Every lineup"],
          ["if", "If ... then"],
        ],
        rule.if === null ? "always" : "if",
        "Group limit or if-then rule",
      );
  const auto = DEFAULT_NAME.exec(rule.name);
  const named = auto ? `<span class="lr-num">${auto[2]}</span> ` : `<b class="lr-title">${escapeHtml(rule.name)}:</b> `;
  const head = `<div class="lr-head">${onBox}${
    open
      ? `<input class="lr-name" ${field(rid, "", "name")} maxlength="60" value="${escapeHtml(rule.name)}" aria-label="Rule name" />${kindSel}`
      : `<button type="button" class="lr-btn lr-text" data-lr-rule="${escapeHtml(rid)}" data-lr-path="" data-lr-op="edit" title="${escapeHtml(`Open ${rule.name}`)}">${named}${escapeHtml(sentence)}</button>`
  }${flag}${open ? btn(rid, "", "edit", "Close") : ""}${btn(rid, "", "del", "×", `Remove ${rule.name}`)}</div>${under(rid, "", "name", view)}`;
  if (!open) return `<div class="lr-rule${rule.on ? "" : " lr-offrule"}">${head}</div>`;
  if (rule.sentence)
    return `<div class="lr-rule lr-open${rule.on ? "" : " lr-offrule"}">${head}${sentenceHtml(rule, view)}${paceHtml(rule, view)}</div>`;
  const root = rootGroup(rule);
  const ifPart = root
    ? `<div class="lr-part"><span class="lr-key">IF</span>${condHtml(rid, "c", root, view, true)}</div>`
    : "";
  const thenPart = `<div class="lr-part"><span class="lr-key">${root ? "THEN" : pacedLimit(rule) ? "GROUP LIMIT" : "EVERY LINEUP"}</span><div>${rule.then.map((e, i) => effectHtml(rid, i, e, view, rule.then.length === 1, rule)).join("")}${rule.then.length < MAX_EFFECTS ? `<div class="lr-line">${btn(rid, "", "add-effect", "+ THEN part")}</div>` : ""}</div></div>`;
  return `<div class="lr-rule lr-open${rule.on ? "" : " lr-offrule"}">${head}${ifPart}${thenPart}${paceHtml(rule, view)}</div>`;
}

/** A position choice for a sentence: the shared list, plus the rule's own combination when the list lacks it (a rule written by hand). */
function posSel(rid, path, f, pos, view, label) {
  const list = view.showdown ? SD_POS_CHOICES : POS_CHOICES;
  const current = pos.join("/");
  const choices = list.some(([v]) => v === current) ? list : [[current, current], ...list];
  return sel(rid, path, f, choices, current, label);
}

/** A ready-made sentence as a line of choices: "Stack [every] [QB] with [at least] [1] [WR or TE] from [the same team]", or "Limit [RB, WR or TE] from the same [team] to [2],
 *  unless paired with [QB] [same team] ×, ... + pairing". A showdown is one game, so its sides leave the game out. */
function sentenceHtml(rule, view) {
  const rid = rule.id;
  const s = rule.sentence;
  const box = (f, n) =>
    `<input class="lr-n" ${field(rid, "", f)} inputmode="numeric" maxlength="1" autocomplete="off" value="${escapeHtml(n ?? "")}" aria-label="How many" />`;
  const sides = (list) => (view.showdown ? list.filter(([v]) => v !== "game") : list);
  if (s.kind === "pick") {
    // "[At most] [1] of", the picked men one per line with ×, the box that adds the next, and with "at most" the "except in stacks" tick, its meaning on the hover and a tap.
    const head = `<div class="lr-line">${grp(sel(rid, "", "s-op", PICK_OP_CHOICES, s.op, "At most, at least or exactly"), box("s-n", s.n), "<span>of</span>")}${under(rid, "", "s-n", view)}</div>`;
    const chips = s.who
      .map(
        (pid) =>
          `<span class="ovc lr-chip lr-row">${manLogo(view, pid)}<span class="lr-nm">${escapeHtml(view.nameOf(pid))}</span><button type="button" data-lr-rule="${escapeHtml(rid)}" data-lr-path="p" data-lr-op="who-del" data-lr-who="${escapeHtml(pid)}" title="Take ${escapeHtml(view.nameOf(pid))} out of this rule">×</button></span>`,
      )
      .join("");
    const add = `<span class="lr-add">${nameBox(rid, "p", "who-add", "add a player", view)}${pickBtn(rid, "p", "who", view)}${under(rid, "p", "who-add", view)}</span>`;
    const men = `<div class="lr-line"><span class="lr-men">${chips}${add}</span></div>`;
    const tick =
      s.op === "atMost"
        ? `<div class="lr-line"><span class="lr-count"><input type="checkbox" ${field(rid, "", "s-stack")}${s.stack ? " checked" : ""} aria-label="Except in stacks" /><span class="tap-tip" title="${escapeHtml(PICK_STACK_TIP)}">except in stacks</span></span></div>`
        : "";
    return `<div class="lr-part"><span class="lr-key">PLAYERS</span><div>${head}${men}${tick}</div></div>`;
  }
  if (s.kind === "stack") {
    const line = `<div class="lr-line">${grp("<span>Stack</span>", sel(rid, "", "s-every", EVERY_CHOICES, s.every ? "every" : "one", "Every or one"))}${posSel(rid, "", "s-pos", s.pos, view, "Position stacked")}${grp("<span>with</span>", sel(rid, "", "s-op", STACK_OP_CHOICES, s.op, "At least, at most or exactly"), box("s-n", s.n))}${under(rid, "", "s-n", view)}${posSel(rid, "", "s-with", s.with, view, "Positions with him")}${grp("<span>from</span>", sel(rid, "", "s-side", sides(STACK_SIDE_CHOICES), s.side, "Which side"))}</div>`;
    return `<div class="lr-part"><span class="lr-key">STACK</span><div>${line}</div></div>`;
  }
  const head = `<div class="lr-line">${grp("<span>Limit</span>", posSel(rid, "", "s-pos", s.pos, view, "Positions limited"))}${grp("<span>from the same</span>", sel(rid, "", "s-side", sides(LIMIT_SIDE_CHOICES), s.side, "Team or game"))}${grp("<span>to</span>", box("s-n", s.n))}${under(rid, "", "s-n", view)}</div>`;
  const pairSides = s.side === "game" ? PAIR_SIDE_CHOICES.filter(([v]) => v !== "opp") : PAIR_SIDE_CHOICES;
  const pairs = s.unless
    .map(
      (u, i) =>
        `<div class="lr-line">${posSel(rid, `u.${i}`, "u-pos", u.pos, view, "Paired position")}${sel(rid, `u.${i}`, "u-side", pairSides, u.side, "Same team or opposing")}${btn(rid, `u.${i}`, "del-node", "×", "Remove this pairing")}</div>`,
    )
    .join("");
  const join =
    s.unless.length > 1
      ? `<div class="lr-line">${sel(rid, "", "s-join", JOIN_CHOICES, s.join, "Any or all of the pairings")}</div>`
      : "";
  const add =
    s.unless.length < MAX_UNLESS ? `<div class="lr-line">${btn(rid, "", "add-unless", "+ pairing")}</div>` : "";
  return `<div class="lr-part"><span class="lr-key">LIMIT</span><div>${head}</div></div><div class="lr-part"><span class="lr-key">UNLESS PAIRED WITH</span><div>${join}${pairs}${add}</div></div>`;
}

/** The rule's share of lineups and, on a group limit, its maximum exposure: "in [ ]% of lineups", "at most [ ]% of lineups". A raise or cut takes neither. */
function paceHtml(rule, view) {
  if (rule.then.some((e) => isBoost(e.op))) return "";
  const rid = rule.id;
  const box = (f, v, label) =>
    `<input class="lr-n lr-pct" ${field(rid, "", f)} inputmode="numeric" maxlength="2" autocomplete="off" value="${escapeHtml(v ?? "")}" placeholder="all" aria-label="${escapeHtml(label)}" />`;
  // Two lines, the share and then the maximum, each phrase held whole beside its box (a shared line wrapped and parted "at most" from its box).
  const share = `<div class="lr-line"><span class="lr-count"><span>in</span>${box("share", rule.share, "Share of lineups")}<span class="tap-tip" title="${escapeHtml(SHARE_TIP)}">% of lineups</span></span>${under(rid, "", "share", view)}</div>`;
  const groupLimit = rule.if === null && !rule.sentence;
  const most = groupLimit
    ? `<div class="lr-line"><span class="lr-count"><span>at most</span>${box("maxExposure", rule.maxExposure, "Maximum exposure")}<span class="tap-tip" title="${escapeHtml(MAX_TIP)}">% of lineups</span></span>${under(rid, "", "maxExposure", view)}</div>`
    : "";
  return `<div class="lr-part"><span class="lr-key">LINEUPS</span><div>${share}${most}</div></div>`;
}

/** The short form, on top of the list: X and "is in / is NOT in" on one line, the men on the next, then the percent and the Raise and Cut buttons that save it. */
function quickHtml(view, full) {
  const q = quickOf(uiOf(view));
  const op = (name, text, extra = "") =>
    `<button type="button" class="lr-btn" data-lr-rule="${QUICK_ID}" data-lr-op="${name}"${extra}>${text}</button>`;
  const chip = (pid) =>
    `<span class="ovc lr-chip">${manLogo(view, pid)}<span class="lr-nm">${escapeHtml(view.nameOf(pid))}</span><button type="button" data-lr-op="q-del" data-lr-who="${escapeHtml(pid)}" title="Take ${escapeHtml(view.nameOf(pid))} out">×</button></span>`;
  const box = (slot, placeholder) =>
    `<input class="lr-who" data-lr-q="${slot}" list="${listIdOf(view)}" autocomplete="off" placeholder="${placeholder}" aria-label="${placeholder}" />`;
  const seg = (name, text, on) => op(name, text, ` aria-pressed="${on}"`);
  const x = q.x === null ? box("x", "a player") : chip(q.x);
  const men = q.men.map(chip).join("");
  const off = full ? " disabled" : "";
  return `<div class="lr-quick"><div class="lr-line"><span>If</span>${x}<span class="lr-seg">${seg("q-in", "is in", !q.not)}${seg("q-not", "is NOT in", q.not)}</span></div><div class="lr-line">${men}${box("men", q.men.length ? "add another" : "players to raise or cut")}</div><div class="lr-line"><span class="lr-count"><span>by</span><input class="lr-n lr-pct" data-lr-q="pct" inputmode="decimal" maxlength="5" autocomplete="off" value="${escapeHtml(q.pct)}" aria-label="Percent" /><span>%</span></span>${op("q-raise", "Raise", off)}${op("q-cut", "Cut", off)}${pickBtn(QUICK_ID, "", "quick", view)}</div></div>`;
}

/**
 * The rule list under the grid. `view` = { parts: {teams, games}, players: [{id, label}] for the name boxes' list, nameOf(id) }. The two add buttons, each rule's line, the last
 * refusal's sentence, and one shared list of the slate's players for the name boxes.
 */
export function lineupRulesHtml(rules, view, dropped = 0) {
  const list = rules ?? [];
  const full = list.length >= MAX_LINEUP_RULES;
  const add = `<div class="lr-line lr-adds"><button type="button" class="ov" data-lr-op="add-limit"${full ? " disabled" : ""}>+ group limit</button><button type="button" class="ov" data-lr-op="add-if"${full ? " disabled" : ""}>+ if-then rule</button><button type="button" class="ov" data-lr-op="add-stack"${full ? " disabled" : ""}>+ stack</button><button type="button" class="ov" data-lr-op="add-poslimit"${full ? " disabled" : ""}>+ position limit</button><button type="button" class="ov" data-lr-op="add-pick"${full ? " disabled" : ""}>+ player limit</button>${dropped ? `<span class="lr-hint">${dropped} remembered ${dropped === 1 ? "rule" : "rules"} could not be read</span>` : ""}</div>`;
  const ui = uiOf(view);
  const body = list.map((r) => ruleHtml(r, view)).join("");
  // A refusal already drawn under its box is not said again; one with no box (an add button's) stays here.
  const said = ui.msg && !body.includes("ovmsg lr-msg") ? `<div class="ovmsg lr-msg">${escapeHtml(ui.msg)}</div>` : "";
  const fromQuick = ui.at?.id === QUICK_ID; // the short form's refusal stands under the form
  const msg = fromQuick ? "" : said;
  const quick = view.cash ? "" : `${quickHtml(view, full)}${fromQuick ? said : ""}`;
  const players = `<datalist id="${listIdOf(view)}">${view.players.map((p) => `<option value="${escapeHtml(p.label)}"></option>`).join("")}</datalist>`;
  const title = view.title ?? "Group limits and if-then rules"; // Showdown's panel names it in two words
  return `<div class="opt-subtitle">${escapeHtml(title)}</div>${quick}${body}${add}${msg}${players}`;
}

/** The name boxes' list and lookups for the slate on screen: { players: [{id, label}], nameOf(id), idOf(text), labelOf(id) }; a man no longer on the board keeps his id as his name. */
export function playerView(rows) {
  const players = [];
  const byId = new Map();
  const byLabel = new Map();
  for (const r of rows ?? []) {
    if (!r || r.id === null || r.id === undefined) continue;
    const id = String(r.id);
    if (byId.has(id)) continue;
    const label = `${r.name ?? id} (${String(r.pos ?? "").toUpperCase()} ${String(r.team ?? "").toUpperCase()})`;
    byId.set(id, { name: r.name ?? id, label, team: String(r.team ?? "").toUpperCase() });
    if (!byLabel.has(label.toLowerCase())) byLabel.set(label.toLowerCase(), id);
    players.push({ id, label });
  }
  // A team's QB for a player limit's words ("except in a stack with Burrow"): its QB with the highest projection, the one the board expects to play; with no QB projected
  // (an Out starter's salary can still be the highest) none is named and the words say "their QB".
  const qbByTeam = new Map();
  for (const r of rows ?? []) {
    if (!r || String(r.pos ?? "").toUpperCase() !== "QB") continue;
    const team = String(r.team ?? "").toUpperCase();
    const proj = Number(r.override?.proj ?? r.proj);
    if (!(proj > 0)) continue;
    const best = qbByTeam.get(team);
    if (!best || proj > best.proj) qbByTeam.set(team, { name: r.name ?? String(r.id), proj });
  }
  const byName = new Map();
  for (const [id, { name }] of byId) {
    const key = String(name).toLowerCase();
    byName.set(key, byName.has(key) ? null : id); // two men of one name: only the full label finds either
  }
  return {
    players,
    nameOf: (id) => byId.get(String(id))?.name ?? `player ${id}`,
    teamOf: (id) => byId.get(String(id))?.team ?? "",
    qbOf: (team) => qbByTeam.get(String(team ?? "").toUpperCase())?.name ?? null,
    labelOf: (id) => byId.get(String(id))?.label ?? String(id),
    idOf: (text) => {
      const t = String(text ?? "")
        .trim()
        .toLowerCase();
      if (!t) return null;
      return byLabel.get(t) ?? byName.get(t) ?? null;
    },
  };
}

/** True when `text` names exactly one player and no longer name starts with it (he may still be typing a "III"). */
export function isWholeName(view, text) {
  const t = String(text ?? "")
    .trim()
    .toLowerCase();
  const id = view.idOf(t);
  return Boolean(id) && !view.players.some((p) => p.id !== id && p.label.toLowerCase().startsWith(t));
}

/** An open editor lets the Optimizer panel grow and leave its pinned place (rules.css), so the rule just opened is brought back on screen once the redraw has happened. */
function showRule(id) {
  globalThis.requestAnimationFrame?.(() => {
    // Classic's and Showdown's editors are both in the page with the same ids: the one on screen.
    const el = [...globalThis.document.querySelectorAll(".lr-open [data-lr-rule]")].find(
      (x) => x.dataset.lrRule === id && x.offsetParent,
    );
    el?.closest(".lr-rule")?.scrollIntoView({ block: "nearest" });
  });
}

/** The add buttons' kinds of new rule (addLineupRule). */
const ADD_KIND = Object.freeze({
  "add-limit": "limit",
  "add-if": "if",
  "add-stack": "stack",
  "add-poslimit": "poslimit",
  "add-pick": "pick",
});

/**
 * The clicks and choices of the rule list, once per draw: `ctx` = { get() the rules, set(rules) keeps them, view() as lineupRulesHtml's plus idOf and labelOf, active() false on
 * Cash, commit() redraws }; Showdown adds ui (its own page state, as its view's) and pool (its player table, whose rows carry data-id).
 * A choice or a typed box is read on change: kept, or refused with the reason under the list. "Pick from list" arms the pool table (#lineup-pool): a click on a row there, but not on
 * its buttons or boxes, adds that man to the armed part instead of the lineup.
 */
export function wireLineupRules(root, ctx) {
  const lrUi = ctx.ui ?? LR_UI; // the classic page's state unless the caller has its own
  const apply = (made, after, at = null) => {
    lrUi.msg = made.msg ?? "";
    lrUi.at = at; // the box the refusal is drawn under
    if (!made.msg) {
      ctx.set(made.rules);
      after?.(made);
    }
    ctx.commit();
  };
  const quickPick = (slot, id) => {
    lrUi.quick = quickAdd(quickOf(lrUi), id, slot);
    lrUi.msg = "";
    ctx.commit();
  };
  // The short form's boxes. The percent is kept as it is typed with no redraw, so the press on Raise or Cut that follows is not lost.
  root.querySelectorAll("[data-lr-q]").forEach((el) => {
    const slot = el.dataset.lrQ;
    if (slot === "pct") {
      el.addEventListener("input", () => {
        quickOf(lrUi).pct = el.value;
      });
      return;
    }
    let taken = false;
    const read = () => {
      const id = ctx.view().idOf(el.value);
      taken = true;
      if (id !== null) return quickPick(slot, id);
      lrUi.msg = `No player called ${el.value.trim()} is on this slate.`;
      lrUi.at = { id: QUICK_ID };
      ctx.commit();
    };
    el.addEventListener("change", () => {
      if (!taken && el.value.trim()) read();
    });
    el.addEventListener("input", () => {
      if (!taken && isWholeName(ctx.view(), el.value)) read();
    });
  });
  root.querySelectorAll("[data-lr-f]").forEach((el) => {
    let taken = false; // the redraw drops the box, and a browser may still send its change
    const f0 = el.dataset.lrF;
    const read = () => {
      const value = el.type === "checkbox" ? el.checked : el.value;
      const { lrRule: id, lrPath: path, lrF: f } = el.dataset;
      const made = editLineupRule(ctx.get(), id, path, f, value, ctx.view());
      if ((f === "min" || f === "max") && !made.msg) {
        lrUi.msg = "";
        ctx.set(made.rules);
        el.closest(".lr-range").dataset.dirty = "1";
      } else apply(made, undefined, { id, path, f });
    };
    const range = f0 === "min" || f0 === "max";
    el.addEventListener("change", () => {
      if (!taken) read();
    });
    // A range's two boxes are redrawn once he leaves the pair, so going from the least to the most keeps his place.
    if (range)
      el.addEventListener("focusout", (ev) => {
        const pair = el.closest(".lr-range");
        if (!pair?.dataset.dirty || pair.contains(ev.relatedTarget)) return;
        delete pair.dataset.dirty;
        ctx.commit();
      });
    // A name box takes a whole name as it is typed, without waiting for Tab.
    if (el.getAttribute?.("list"))
      el.addEventListener("input", () => {
        if (taken || !isWholeName(ctx.view(), el.value)) return;
        taken = true;
        read();
      });
  });
  root.querySelectorAll("[data-lr-op]").forEach((b) => {
    b.addEventListener("click", () => {
      const op = b.dataset.lrOp;
      const rid = b.dataset.lrRule;
      const path = b.dataset.lrPath ?? "";
      if (op === "q-in" || op === "q-not") {
        quickOf(lrUi).not = op === "q-not";
        ctx.commit();
      } else if (op === "q-del") {
        toggleQuickMan(lrUi, b.dataset.lrWho);
        ctx.commit();
      } else if (op === "q-raise" || op === "q-cut") {
        const q = quickOf(lrUi);
        const made = quickRule(ctx.get(), q, op.slice(2), ctx.view());
        apply(
          made,
          () => {
            lrUi.quick = emptyQuick(q.pct);
            lrUi.pick = null;
          },
          { id: QUICK_ID },
        );
      } else if (ADD_KIND[op]) {
        let added = null;
        apply(addLineupRule(ctx.get(), ADD_KIND[op], ctx.view().parts), (made) => {
          added = made.id;
          lrUi.open.add(made.id);
        });
        if (added) showRule(added);
      } else if (op === "edit") {
        if (lrUi.open.has(rid)) lrUi.open.delete(rid);
        else lrUi.open.add(rid);
        lrUi.pick = null;
        ctx.commit();
        if (lrUi.open.has(rid)) showRule(rid);
      } else if (op === "del") {
        lrUi.open.delete(rid);
        if (lrUi.pick?.id === rid) lrUi.pick = null;
        apply({ rules: ctx.get().filter((r) => r.id !== rid) });
      } else if (op === "pick") {
        lrUi.pick = { id: rid, path, f: b.dataset.lrTarget };
        lrUi.msg = "";
        ctx.commit();
      } else if (op === "pick-done") {
        lrUi.pick = null;
        ctx.commit();
      } else if (op === "who-del") {
        apply(editLineupRule(ctx.get(), rid, path, "who-del", b.dataset.lrWho, ctx.view()));
      } else {
        apply(editLineupRule(ctx.get(), rid, path, op, null, ctx.view()));
      }
    });
  });
  // "Pick from list": one listener per editor state, on the window in the capture phase, so it runs before every listener on the page (the name's card, the row's seat-on-click,
  // a tap's tip) and a tap anywhere on a pool row, his name included, only adds him to the rule. It reads this draw's wiring when it runs, so a pool or rules block drawn
  // again since is still the one it serves.
  const pool = ctx.pool ?? root.querySelector("#lineup-pool");
  const poolSel = pool?.id ? `#${pool.id}` : "#lineup-pool";
  const had = PICK_WIRING.has(lrUi);
  PICK_WIRING.set(lrUi, { ctx, apply, quickPick, poolSel });
  if (!had)
    globalThis.addEventListener?.(
      "click",
      (ev) => {
        const w = PICK_WIRING.get(lrUi);
        if (!lrUi.pick || !w || w.ctx.active?.() === false) return; // Cash has no rules: its row clicks stay its own
        const id = pickRowId(ev.target, w.poolSel);
        if (id === null) return;
        ev.preventDefault();
        ev.stopImmediatePropagation();
        if (lrUi.pick.id === QUICK_ID) return w.quickPick(undefined, id);
        const made = pickIntoRule(w.ctx.get(), lrUi.pick, id, w.ctx.view());
        if (!made.msg && !made.keep) lrUi.pick = null;
        w.apply(made);
      },
      true,
    );
}

/** Each editor state's latest wiring for its "Pick from list" listener (wireLineupRules). */
const PICK_WIRING = new Map();

/**
 * The player id a tap picks while "Pick from list" is on: the id of the pool row (inside `poolSel`) the tap landed in, anywhere on it, his name included; null for a tap on one
 * of the row's real controls (Lock, Exclude, the star, a box, a link), which keep their jobs, or outside the pool.
 */
export function pickRowId(target, poolSel = "#lineup-pool") {
  if (!target?.closest) return null;
  if (target.closest("button, input, select, textarea, a, label")) return null;
  const row = target.closest("tr[data-id]");
  if (!row || !row.closest?.(poolSel)) return null;
  return row.dataset?.id ?? null;
}
