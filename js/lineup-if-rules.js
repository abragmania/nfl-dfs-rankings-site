// The classic GPP Optimizer's group limits and if-then rules, the screen side (Adam 2:13 PM 12-24; the shared NBA and NFL design, stage one). They sit in the "Team, game and lineup
// rules" section under the Team and game limits grid. Each rule is a line: its on/off box, its name and its sentence; Edit opens it as a sentence of choices (dropdowns, a number box,
// player pickers): IF a group of tests (all of / any of, each test or group with its own "not", nested), THEN one or more effects (require at least, allow at most, require exactly, forbid,
// and stage two's raise or cut the projection of a set by N% for that lineup's scoring, the set also the IF man's teammates, opponents or game when the IF names one man).
// A man is added to a rule from his row: "Pick from list" on a player test or a picked-players set arms the pool, and a click on any row adds him (a click on his Lock, Exclude or a box
// keeps its own job). The rule logic (the shape, the check, the words) is server/lineup/if-rules.js, served to the page through server.js SHARED_SERVER_FILES and copied to the site
// through tools/publish.mjs PAGE_MODULES_WITH_SERVER_IMPORTS. Rules are kept in the browser per slate with the other GPP settings (lineup-memory.js); an unfinished rule is kept, said
// beside its line and left out of the Build with a note. Pure apart from the console warning in cleanStoredLineupRules and the wiring, which takes its page state as arguments.
// Showdown reuses this editor (Adam 8:22 PM 12-24; public/js/showdown/rules-view.js): with `view.showdown` the check is Showdown's format (six seats, K a position) and every man
// and every set carries a seat picker (Captain, FLEX or Either); the game sets are left out (a showdown is one game). Without it, classic's editor is exactly as it was.
import { escapeHtml } from "./format.js?v=74551f09b1";
import { teamLogoHtml } from "./player-row.js?v=74551f09b1";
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
} from "../server/lineup/if-rules.js?v=74551f09b1";

/** Page-only state: the rules open for editing (by id), the armed "Pick from list" ({ id, path, f }), and the last refusal's sentence. */
export const lrUi = { open: new Set(), pick: null, msg: "" };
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

/** A new rule: a group limit ("Every lineup: at most 3 of <first team> players") or an if-then rule whose test still needs its man. */
export function addLineupRule(rules, kind, parts) {
  if ((rules ?? []).length >= MAX_LINEUP_RULES)
    return { msg: `At most ${MAX_LINEUP_RULES} group limits and if-then rules work together.` };
  const id = newRuleId(rules);
  const n = (rules ?? []).length + 1;
  const rule =
    kind === "if"
      ? {
          id,
          name: `If-then rule ${n}`,
          on: true,
          if: { and: [{ has: null }] },
          then: [{ set: defaultSet(parts), op: "atLeast", n: 1 }],
        }
      : { id, name: `Group limit ${n}`, on: true, if: null, then: [{ set: defaultSet(parts), op: "atMost", n: 3 }] };
  return { rules: [...(rules ?? []), rule], id };
}

/** The kind of set the dropdown shows. */
export function setKind(set) {
  if (set?.rel === "mates") return "mates";
  if (set?.rel === "opps") return "opps";
  if (set?.rel === "game") return "ingame";
  if (Array.isArray(set?.who)) return "players";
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
    } else if (field === "kind") rule.if = value === "if" ? { and: [{ has: null }] } : null;
    else if (field === "add-effect") {
      if (rule.then.length >= MAX_EFFECTS) return { msg: `A rule has at most ${MAX_EFFECTS} THEN parts.` };
      rule.then.push({ set: defaultSet(parts), op: "atMost", n: 1 });
    }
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
    replaceAt(
      rule,
      at,
      value === "has" ? { has: null } : { count: set, op: value === "atMost" ? "atMost" : "atLeast", n: 1 },
    );
    return done();
  }
  if (field === "eop") {
    // The IF man's teammates, opponents or game are a raise or cut's sets only: a count or forbid takes the default set instead.
    const countSet = node.set?.rel !== undefined ? defaultSet(parts) : node.set;
    if (isBoost(value)) {
      const pct = typeof node.pct === "number" ? Math.min(node.pct, BOOST_MAX[value]) : BOOST_DEFAULT_PCT;
      replaceAt(rule, at, { set: node.set, op: value, pct });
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
  else if (field === "pos" && set.rel !== undefined && String(value) === ANY_POS) put({ rel: set.rel });
  else if (field === "pos") put({ ...set, pos: String(value).split("/") });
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
 * A set's choices: its kind, then its team, game or positions, or its picked men as chips with × and a name box. `rel` (a raise or cut's set only): { offer, who } where `offer` says
 * the IF names one man, so his teammates, opponents and game are offered, and `who` is his name ("his" before he is picked).
 */
function setHtml(rid, path, set, view, rel = null) {
  const sd = Boolean(view.showdown);
  const posChoices = sd ? SD_POS_CHOICES : POS_CHOICES;
  const kind = setKind(set);
  const isRel = Boolean(REL_OF_KIND[kind]);
  const relKinds =
    rel && (rel.offer || isRel)
      ? REL_SET_KINDS.filter(([v]) => !sd || v !== "ingame").map(([v, label]) => [
          v,
          rel.who ? label.replace(/^his /, `${rel.who}'s `).replace(/ his /, ` ${rel.who}'s `) : label,
        ])
      : [];
  const out = [sel(rid, path, "skind", [...(sd ? SD_SET_KINDS : SET_KINDS), ...relKinds], kind, "Which players")];
  if (kind === "posteam" || kind === "posgame" || kind === "pos")
    out.push(sel(rid, path, "pos", posChoices, (set.pos ?? ["WR"]).join("/"), "Position"));
  if (isRel)
    out.push(sel(rid, path, "pos", [[ANY_POS, "any position"], ...posChoices], (set.pos ?? []).join("/"), "Position"));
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
    const add = `<span class="lr-add">${nameBox(rid, path, "who-add", "add a player", view)}${pickBtn(rid, path, "who", view)}</span>`;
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
  const test = `${notBox}${sel(rid, path, "test", view.showdown ? SD_TEST_CHOICES : TEST_CHOICES, kind, "Test")}`;
  if (kind !== "has")
    return `<div class="lr-line">${test}<span class="lr-count">${numBox(rid, path, inner.n)}<span>of</span></span>${setHtml(rid, path, inner.count, view)}<span>are in the lineup</span>${del}</div>`;
  // The chosen man, his seat and × stay on one line of their own; the box that names or changes him and Pick from list on the next.
  const named = inner.has !== null;
  const man = named
    ? `<span class="lr-man"><span class="ovc lr-chip">${manLogo(view, inner.has)}${escapeHtml(view.nameOf(inner.has))}</span>${hasSeat}${del}</span>`
    : "";
  // Unnamed, × ends the name box's line: after the test and seat pickers it fell to a line of its own in a narrow panel.
  const pick = `<span class="lr-add">${nameBox(rid, path, "has", named ? "change player" : "type a name", view)}${pickBtn(rid, path, "has", view)}${named ? "" : del}</span>`;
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
  if (isBoost(e.op)) {
    const trigger = rule.if ? ruleTrigger(rule.if) : null;
    const rel = { offer: offersTrigger(rule.if), who: trigger === null ? null : view.nameOf(trigger) };
    return `<div class="lr-line">${sel(rid, path, "eop", EFFECT_CHOICES, e.op, "Effect")}${setHtml(rid, path, e.set, view, rel)}<span>by</span>${pctBox(rid, path, e.pct)}<span>%</span>${del}</div>`;
  }
  return `<div class="lr-line">${sel(rid, path, "eop", EFFECT_CHOICES, e.op, "Effect")}${e.op === "none" ? "" : `<span class="lr-count">${numBox(rid, path, e.n)}<span>of</span></span>`}${setHtml(rid, path, e.set, view)}${del}</div>`;
}

/** One rule: closed, its line (on/off, name, sentence, Edit, ×); open, the sentence of choices. */
function ruleHtml(rule, view) {
  const rid = rule.id;
  const open = uiOf(view).open.has(rid);
  const why = incompleteWhy(rule, checkOpts(view));
  const onBox = `<input type="checkbox" class="lr-on" ${field(rid, "", "on")}${rule.on ? " checked" : ""} aria-label="${escapeHtml(`${rule.name} on or off`)}" title="On or off" />`;
  const sentence = ruleSentence(rule, view.nameOf);
  const flag = why ? `<span class="lr-unfinished" title="${escapeHtml(why)}">not finished, not used</span>` : "";
  const head = `<div class="lr-head">${onBox}${
    open
      ? `<input class="lr-name" ${field(rid, "", "name")} maxlength="60" value="${escapeHtml(rule.name)}" aria-label="Rule name" />${sel(
          rid,
          "",
          "kind",
          [
            ["always", "Every lineup"],
            ["if", "If ... then"],
          ],
          rule.if === null ? "always" : "if",
          "Group limit or if-then rule",
        )}`
      : `<span class="lr-title">${escapeHtml(rule.name)}</span><span class="lr-text" title="${escapeHtml(sentence)}">${escapeHtml(sentence)}</span>`
  }${flag}${btn(rid, "", "edit", open ? "Close" : "Edit")}${btn(rid, "", "del", "×", `Remove ${rule.name}`)}</div>`;
  if (!open) return `<div class="lr-rule${rule.on ? "" : " lr-offrule"}">${head}</div>`;
  const root = rootGroup(rule);
  const ifPart = root
    ? `<div class="lr-part"><span class="lr-key">IF</span>${condHtml(rid, "c", root, view, true)}</div>`
    : "";
  const thenPart = `<div class="lr-part"><span class="lr-key">${root ? "THEN" : "EVERY LINEUP"}</span><div>${rule.then.map((e, i) => effectHtml(rid, i, e, view, rule.then.length === 1, rule)).join("")}${rule.then.length < MAX_EFFECTS ? `<div class="lr-line">${btn(rid, "", "add-effect", "+ THEN part")}</div>` : ""}</div></div>`;
  return `<div class="lr-rule lr-open${rule.on ? "" : " lr-offrule"}">${head}${ifPart}${thenPart}</div>`;
}

/**
 * The rule list under the grid. `view` = { parts: {teams, games}, players: [{id, label}] for the name boxes' list, nameOf(id) }. The two add buttons, each rule's line, the last
 * refusal's sentence, and one shared list of the slate's players for the name boxes.
 */
export function lineupRulesHtml(rules, view, dropped = 0) {
  const list = rules ?? [];
  const full = list.length >= MAX_LINEUP_RULES;
  const add = `<div class="lr-line lr-adds"><button type="button" class="ov" data-lr-op="add-limit"${full ? " disabled" : ""}>+ group limit</button><button type="button" class="ov" data-lr-op="add-if"${full ? " disabled" : ""}>+ if-then rule</button>${dropped ? `<span class="lr-hint">${dropped} remembered ${dropped === 1 ? "rule" : "rules"} could not be read</span>` : ""}</div>`;
  const ui = uiOf(view);
  const msg = ui.msg ? `<div class="ovmsg lr-msg">${escapeHtml(ui.msg)}</div>` : "";
  const players = `<datalist id="${listIdOf(view)}">${view.players.map((p) => `<option value="${escapeHtml(p.label)}"></option>`).join("")}</datalist>`;
  const title = view.title ?? "Group limits and if-then rules"; // Showdown's panel names it in two words
  return `<div class="opt-subtitle">${escapeHtml(title)}</div>${list.map((r) => ruleHtml(r, view)).join("")}${add}${msg}${players}`;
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
  const byName = new Map();
  for (const [id, { name }] of byId) {
    const key = String(name).toLowerCase();
    byName.set(key, byName.has(key) ? null : id); // two men of one name: only the full label finds either
  }
  return {
    players,
    nameOf: (id) => byId.get(String(id))?.name ?? `player ${id}`,
    teamOf: (id) => byId.get(String(id))?.team ?? "",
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

/**
 * The clicks and choices of the rule list, once per draw: `ctx` = { get() the rules, set(rules) keeps them, view() as lineupRulesHtml's plus idOf and labelOf, active() false on
 * Cash, commit() redraws }; Showdown adds ui (its own page state, as its view's) and pool (its player table, whose rows carry data-id).
 * A choice or a typed box is read on change: kept, or refused with the reason under the list. "Pick from list" arms the pool table (#lineup-pool): a click on a row there, but not on
 * its buttons or boxes, adds that man to the armed part instead of the lineup.
 */
export function wireLineupRules(root, ctx) {
  const lrUi = ctx.ui ?? LR_UI; // the classic page's state unless the caller has its own
  const apply = (made, after) => {
    lrUi.msg = made.msg ?? "";
    if (!made.msg) {
      ctx.set(made.rules);
      after?.(made);
    }
    ctx.commit();
  };
  root.querySelectorAll("[data-lr-f]").forEach((el) => {
    el.addEventListener("change", () => {
      const value = el.type === "checkbox" ? el.checked : el.value;
      apply(editLineupRule(ctx.get(), el.dataset.lrRule, el.dataset.lrPath, el.dataset.lrF, value, ctx.view()));
    });
  });
  root.querySelectorAll("[data-lr-op]").forEach((b) => {
    b.addEventListener("click", () => {
      const op = b.dataset.lrOp;
      const rid = b.dataset.lrRule;
      const path = b.dataset.lrPath ?? "";
      if (op === "add-limit" || op === "add-if") {
        let added = null;
        apply(addLineupRule(ctx.get(), op === "add-if" ? "if" : "limit", ctx.view().parts), (made) => {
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
  const pool = ctx.pool ?? root.querySelector("#lineup-pool");
  if (pool && !pool.dataset.lrPickWired) {
    pool.dataset.lrPickWired = "1";
    pool.addEventListener(
      "click",
      (ev) => {
        if (!lrUi.pick || ctx.active?.() === false) return; // Cash has no rules: its row clicks stay its own
        const target = ev.target;
        if (target?.closest?.("button, input, select, a, label")) return; // Lock, Exclude, the boxes keep their own jobs
        const row = target?.closest?.("tr[data-id]");
        if (!row) return;
        ev.preventDefault();
        ev.stopPropagation();
        const made = pickIntoRule(ctx.get(), lrUi.pick, row.dataset.id, ctx.view());
        if (!made.msg && !made.keep) lrUi.pick = null;
        apply(made);
      },
      true,
    );
  }
}
