// The classic GPP Optimizer's team, game and ownership rules, the screen side (ARCHIVE.md "Monday 11-16 orders" items 8 and 9; NBA's Low-owned control and team limits, pinned
// commit a39b37e, server/board/settings-panel.js lowOwnedHtml, addLowRule and lowRuleOk): a line of chips with × to remove each, a "+ rule" button and a small form with Add and Cancel.
// The team and game rules are drawn as the Team and game limits grid instead (Adam 2:07 PM 12-24): every game and team on the slate with Min and Max boxes, and Apply all for Max per team.
// The rule logic itself (what counts, the limits, the contradictions, why a lineup is impossible) is server/lineup/count-rules.js, run by the Build's request check and the engine on the
// app and on the site alike; this file imports the chip text, the limits and validateCountRules from it (served to the page through server.js SHARED_SERVER_FILES and copied to the site through
// tools/publish.mjs PAGE_MODULES_WITH_SERVER_IMPORTS, as variance-pos.js does for sd-variance.js) and only reads the typed boxes into a rule, refuses what it can see at once, and draws.
// Rules are kept in the browser per slate with the other GPP settings (lineup-memory.js), GPP only. Pure apart from the console warning in cleanStoredRules; the wiring takes its page state as arguments.
import { escapeHtml } from "./format.js?v=ad2c626766";
import {
  ruleChip,
  ruleWords,
  MAX_OWN_RULES,
  MAX_TEAM_GAME_RULES,
  LINEUP_SIZE,
  validateCountRules,
} from "../server/lineup/count-rules.js?v=ad2c626766";

/** The open form and what was typed in it, page-only: a redraw (which any click makes) puts the typed boxes back. */
export const crUi = {
  open: null,
  msg: "",
  own: { op: "atLeast", count: "", side: "under", pct: "" },
  allMax: null, // the Apply-all box as typed, until Apply all (null: it shows Max per team)
};

const upper = (v) =>
  String(v ?? "")
    .trim()
    .toUpperCase();
const whole = (t) => {
  const s = String(t ?? "")
    .replace(/,/g, "")
    .trim();
  return /^\d+$/.test(s) ? Number(s) : NaN;
};
const decimal = (t) => {
  const s = String(t ?? "")
    .replace(/,/g, "")
    .trim();
  return /^\d+(\.\d+)?$/.test(s) ? Number(s) : NaN;
};
const isOwn = (r) => r.kind === "own";

/**
 * A remembered rule list read back: { rules, dropped }, each stored rule held to the server's own check (validateCountRules) together with the ones kept before it, so a malformed, repeated,
 * contradicting or over-the-limit rule is left out. `dropped` counts them, {own, other}, for the closed lines to say ("n remembered rules could not be read"), with a console warning (like NBA's readLowRules).
 */
export function cleanStoredRules(raw) {
  const none = { own: 0, other: 0 };
  if (raw === undefined || raw === null) return { rules: [], dropped: none };
  if (!Array.isArray(raw)) {
    console.warn("nfldfs: the remembered team, game and ownership rules are not a list; ignored");
    return { rules: [], dropped: { own: 0, other: 1 } };
  }
  let rules = [];
  const dropped = { ...none };
  for (const r of raw) {
    const checked = validateCountRules([...rules, r]);
    if (checked.error) dropped[r?.kind === "own" ? "own" : "other"]++;
    else rules = checked.rules;
  }
  if (dropped.own + dropped.other)
    console.warn(
      `nfldfs: ${dropped.own + dropped.other} remembered team, game or ownership rule(s) could not be read (malformed, repeated, contradicting or over the limit); left out`,
    );
  return { rules, dropped };
}

/** The slate on screen as the form offers it: `teams` (sorted codes) and `games` (ids such as "KC@BUF"). */
export function slateParts(rows, games) {
  return {
    teams: [...new Set((rows ?? []).map((r) => upper(r.team)).filter(Boolean))].sort(),
    games: (games ?? []).map((g) => upper(g?.id ?? g)).filter(Boolean),
  };
}

/** The rules a Build sends and the ones it cannot (a team or game that is not on this slate): `live` goes in the request, `off` is said on the page with a ×. */
export function splitLive(rules, parts) {
  const teams = new Set(parts.teams),
    games = new Set(parts.games);
  const live = [],
    off = [];
  for (const r of rules) (isOwn(r) || (r.kind === "team" ? teams.has(r.team) : games.has(r.game)) ? live : off).push(r);
  return { live, off };
}

/** Adds a rule to a list: { rules } with it added, or { msg } with the server's own reason (validateCountRules: a duplicate, the limits, rules that cannot both be met). */
export function addRule(rules, rule) {
  const checked = validateCountRules([...rules, rule]);
  return checked.error ? { msg: checked.error } : { rules: checked.rules };
}

/** An ownership rule typed in the form (NBA's addLowRule, widened): { op, count, side, pct } as the boxes hold them. */
export function ownRuleFromForm(rules, form) {
  const n = whole(form.count),
    pct = decimal(form.pct);
  if (!Number.isInteger(n) || n < 1 || n > LINEUP_SIZE)
    return { msg: `The count is a whole number from 1 to ${LINEUP_SIZE}.` };
  if (!Number.isFinite(pct) || pct > 100) return { msg: "The ownership line is a percentage from 0 to 100." };
  return addRule(rules, {
    kind: "own",
    side: form.side === "over" ? "over" : "under",
    pct,
    op: form.op === "atMost" ? "atMost" : "atLeast",
    n,
  });
}

/**
 * One box of the Team and game limits grid typed (Adam 2:07 PM 12-24): `box` = { kind ("team" or "game"), subject (a team code or a game id), op ("atLeast" for Min, "atMost" for Max) }.
 * A blank box (or a Min of 0) is no limit and removes that bound; a whole number sets it, in its place when it was already set. Returns { rules } or { msg } with the server's own
 * reason (validateCountRules: a Min over its Max, a team's Min over its game's Max, Mins asking more than nine men).
 */
export function setLimit(rules, box, text, parts) {
  const kind = box.kind === "game" ? "game" : "team";
  const subject = upper(box.subject);
  const op = box.op === "atLeast" ? "atLeast" : "atMost";
  if (!(kind === "game" ? parts.games : parts.teams).includes(subject))
    return { msg: `${subject || "That"} is not on this slate.` };
  const same = (r) => r.kind === kind && r[kind] === subject && r.op === op;
  const t = String(text ?? "").trim();
  const n = t === "" ? null : whole(t);
  if (n === null || (op === "atLeast" && n === 0)) return { rules: rules.filter((r) => !same(r)) };
  const lo = op === "atLeast" ? 1 : 0;
  const hi = op === "atLeast" ? LINEUP_SIZE : LINEUP_SIZE - 1;
  if (!Number.isInteger(n) || n < lo || n > hi)
    return {
      msg: `${subject} ${op === "atLeast" ? "Min" : "Max"} is a whole number from ${op === "atLeast" ? 0 : lo} to ${hi}, or blank for no limit.`,
    };
  const at = rules.findIndex(same);
  const next =
    at >= 0 ? rules.map((r, i) => (i === at ? { ...r, n } : r)) : [...rules, { kind, [kind]: subject, op, n }];
  const checked = validateCountRules(next);
  return checked.error ? { msg: checked.error } : { rules: checked.rules };
}

/** The most Max per team can be (the request's own limit, generate-request.js). */
export const MAX_PER_TEAM_TOP = 8;

/**
 * Apply all: the typed Max becomes Max per team for every team (D76, Adam 2:11 PM 12-24: the quarterback's team and the team he faces stay exempt), and every team's own Max typed
 * by hand is cleared so each team's box shows it again; blank is no limit. The Mins and the game limits stay. Returns { maxPerTeam ("" or "1".."8"), rules } or { msg }.
 */
export function applyAllMax(rules, text) {
  const t = String(text ?? "").trim();
  const keep = rules.filter((r) => !(r.kind === "team" && r.op === "atMost"));
  if (t === "") return { maxPerTeam: "", rules: keep };
  const n = whole(t);
  if (!Number.isInteger(n) || n < 1 || n > MAX_PER_TEAM_TOP)
    return { msg: `Max per team is a whole number from 1 to ${MAX_PER_TEAM_TOP}, or blank for no limit.` };
  return { maxPerTeam: String(n), rules: keep };
}

/**
 * The settings row's closed line: the chips' text in order ("KC ≥ 2 · KC@BUF ≤ 3"), "none", how many are off this slate, and how many remembered rules could not be read (`dropped`:
 * {own, other} from cleanStoredRules; the ownership line says its own, the team and game line the rest).
 */
export function summaryText(rules, parts, own, dropped = { own: 0, other: 0 }) {
  const mine = rules.filter((r) => isOwn(r) === own);
  const off = own ? 0 : splitLive(mine, parts).off.length;
  const unread = own ? dropped.own : dropped.other;
  const notes = [
    off ? `${off} off this slate` : "",
    unread ? `${unread} remembered ${unread === 1 ? "rule" : "rules"} could not be read` : "",
  ].filter(Boolean);
  return `${mine.length ? mine.map(ruleChip).join(" · ") : "none"}${notes.length ? ` (${notes.join("; ")})` : ""}`;
}

/** The sentence for the Build's hover summary (lineup-settings.js activeRulesSummary): the rules this Build sends, "" for none. */
export function requestText(live) {
  return live.length ? `rules ${live.map(ruleChip).join(", ")}` : "";
}

const chipsHtml = (rules, parts, own) =>
  rules
    .map((r, i) => ({ r, i }))
    .filter(({ r }) => isOwn(r) === own)
    .map(({ r, i }) => {
      const off = !own && splitLive([r], parts).off.length > 0;
      const title = off
        ? `${ruleWords(r)}: that ${r.kind} is not on this slate, so this rule is not used. Remove it with the ×.`
        : ruleWords(r);
      return `<span class="ovc${off ? " cr-off" : ""}" title="${escapeHtml(title)}">${escapeHtml(ruleChip(r))}<button type="button" data-cr-op="del" data-cr-i="${i}" title="Remove ${escapeHtml(ruleWords(r))}">×</button></span>`;
    })
    .join("");

const optionsHtml = (list, current, text = (v) => v) =>
  list
    .map(
      ([v, label]) =>
        `<option value="${escapeHtml(v)}"${v === current ? " selected" : ""}>${escapeHtml(label ?? text(v))}</option>`,
    )
    .join("");
const box = (field, value, mode = "numeric") =>
  `<input data-cr="${field}" inputmode="${mode}" autocomplete="off" placeholder="—" value="${escapeHtml(value)}" />`;
const addBtns = (add) =>
  `<button type="button" class="ol sm" data-cr-op="${add}">Add</button><button type="button" class="ol sm" data-cr-op="cancel">Cancel</button><span class="ovmsg">${escapeHtml(crUi.msg)}</span>`;

/** The Ownership rules line (NBA's Low-owned line, widened to at least or at most, under or over): chips, "+ rule", and the form when open. */
export function ownBodyHtml(rules) {
  const mine = rules.filter(isOwn);
  const full = mine.length >= MAX_OWN_RULES;
  const f = crUi.own;
  const form =
    crUi.open === "own"
      ? `<div class="ovf cr-form"><select data-cr="op" aria-label="At least or at most">${optionsHtml(
          [
            ["atLeast", "at least"],
            ["atMost", "at most"],
          ],
          f.op,
        )}</select>${box("count", f.count)}<span>players</span><select data-cr="side" aria-label="Under or over">${optionsHtml(
          [
            ["under", "under"],
            ["over", "over"],
          ],
          f.side,
        )}</select>${box("pct", f.pct, "decimal")}<span>% owned</span>${addBtns("own-add")}</div>`
      : "";
  const add = `<button type="button" class="ov" data-cr-op="own-open"${full ? ` disabled title="At most ${MAX_OWN_RULES} ownership rules"` : ""}>+ rule</button>`;
  return `<div class="teams cr-line"><span class="tl">Ownership:</span><span class="ovs">${chipsHtml(rules, null, true) || "<span>none</span>"}</span>${add}</div>${form}`;
}

/** The Team and game limits row's closed line: Max per team when set, then the limits in force ("max 2 per team · KC ≤ 3 · KC@BUF ≥ 2"), as summaryText says them. */
export function limitsSummary(rules, parts, maxPerTeam, dropped) {
  const text = summaryText(rules, parts, false, dropped);
  const all = String(maxPerTeam ?? "") === "" ? "" : `max ${maxPerTeam} per team`;
  if (!all) return text;
  return text.startsWith("none") ? `${all}${text.slice("none".length)}` : `${all} · ${text}`;
}

/** The teams of a game id "AWAY@HOME", away first. */
const sidesOf = (game) => game.split("@");

/**
 * The Team and game limits grid (Adam 2:07 PM 12-24): one line per game, its own Min and Max (both teams' men) and then each team's Min and Max; over it one Max box with Apply all,
 * which sets Max per team for every team (D76: the quarterback's team and his opponent exempt). A team box with no Max of its own shows Max per team greyed; a number typed in it is
 * that team's own Max, which always holds. A team or game rule off this slate stays a chip with × under the grid (kept, said, not sent).
 */
export function limitsBodyHtml(rules, parts, maxPerTeam, ruleListHtml = "") {
  const valueOf = (kind, subject, op) => {
    const r = rules.find((x) => x.kind === kind && x[kind] === subject && x.op === op);
    return r ? String(r.n) : "";
  };
  const all = String(maxPerTeam ?? "");
  const boxHtml = (kind, subject, op) => {
    const words = `${kind === "game" ? subject.replace("@", " @ ") : subject} ${op === "atLeast" ? "minimum" : "maximum"}`;
    const shown = kind === "team" && op === "atMost" && all !== "" ? all : "—";
    return `<input class="tgl-box" data-tgl-kind="${kind}" data-tgl-subject="${escapeHtml(subject)}" data-tgl-op="${op}" inputmode="numeric" maxlength="1" autocomplete="off" placeholder="${escapeHtml(shown)}" value="${escapeHtml(valueOf(kind, subject, op))}" aria-label="${escapeHtml(words)}" />`;
  };
  const teamCells = (t) =>
    t
      ? `<span class="tgl-team">${escapeHtml(t)}</span>${boxHtml("team", t, "atLeast")}${boxHtml("team", t, "atMost")}`
      : "<span></span><span></span><span></span>";
  const inGame = new Set(parts.games.flatMap(sidesOf));
  const lines = parts.games.map(
    (g) =>
      `<div class="tgl-row"><span class="tgl-game">${escapeHtml(g.replace("@", " @ "))}</span>${boxHtml("game", g, "atLeast")}${boxHtml("game", g, "atMost")}${teamCells(sidesOf(g)[0])}${teamCells(sidesOf(g)[1])}</div>`,
  );
  for (const t of parts.teams.filter((x) => !inGame.has(x)))
    lines.push(
      `<div class="tgl-row"><span class="tgl-game">${escapeHtml(t)}</span><span></span><span></span>${teamCells(t)}${teamCells(null)}</div>`,
    );
  const head = `<div class="tgl-row tgl-head"><span>Game</span><span>Min</span><span>Max</span><span>Away</span><span>Min</span><span>Max</span><span>Home</span><span>Min</span><span>Max</span></div>`;
  const draft = crUi.allMax ?? all;
  const top = `<div class="tgl-top"><label>Max per team<input id="tgl-all" data-cr="allMax" class="tgl-box" inputmode="numeric" maxlength="1" autocomplete="off" placeholder="none" value="${escapeHtml(draft)}" aria-label="Max per team for every team" /></label><button type="button" class="ol sm" data-cr-op="apply-all">Apply all</button><span class="tgl-hint">Not applied to the QB's team or his opponent; a team's own Max always holds. Blank is no limit.</span></div>`;
  const offChips = rules
    .map((r, i) => ({ r, i }))
    .filter(({ r }) => !isOwn(r) && splitLive([r], parts).off.length > 0)
    .map(
      ({ r, i }) =>
        `<span class="ovc cr-off" title="${escapeHtml(`${ruleWords(r)}: that ${r.kind} is not on this slate, so this rule is not used. Remove it with the ×.`)}">${escapeHtml(ruleChip(r))}<button type="button" data-cr-op="del" data-cr-i="${i}" title="Remove ${escapeHtml(ruleWords(r))}">×</button></span>`,
    )
    .join("");
  const offLine = offChips
    ? `<div class="teams cr-line"><span class="tl">Off this slate:</span><span class="ovs">${offChips}</span></div>`
    : "";
  const msg = crUi.msg && crUi.open === null ? `<div class="ovmsg tgl-msg">${escapeHtml(crUi.msg)}</div>` : "";
  // Adam 2:13 PM 12-24: this section holds the rules ("Team, game and lineup rules", apart from the Build rules' switches); the team and game limits are its first part, and the
  // group limits and if-then rules come under them (`ruleListHtml`, lineup-if-rules.js lineupRulesHtml).
  return `<div class="opt-subtitle">Team and game limits</div>${top}${msg}<div class="tgl-grid">${head}${lines.join("")}</div>${offLine}<div class="opt-rule-list" data-rule-list>${ruleListHtml}</div>`;
}

const FORM_OF = { "own-add": "own" };

/**
 * The clicks of the Ownership line and the Team and game limits grid, once on the panel: `ctx` = { get() the rules, set(rules) puts them on screen and keeps them, parts() the slate's
 * teams and games, getMax() and setMax(text) Max per team, commit() redraws }.
 * Typing keeps the ownership form and the Apply-all box in crUi without a redraw (input and change events); Add reads the form, refuses with a sentence under the line or adds and closes
 * it; × removes; Cancel closes and forgets what was typed. A grid box is read when it is left or Enter is pressed (change): kept, or refused with the reason over the grid and put back.
 * Apply all sets Max per team and clears every team's own Max.
 */
export function wireCountRules(root, ctx) {
  const close = () => {
    crUi.open = null;
    crUi.msg = "";
    crUi.own = { op: "atLeast", count: "", side: "under", pct: "" };
  };
  root.querySelectorAll("[data-cr]").forEach((el) => {
    const keep = () => {
      if (el.dataset.cr === "allMax") crUi.allMax = el.value;
      else crUi.own[el.dataset.cr] = el.value;
    };
    el.addEventListener("input", keep);
    el.addEventListener("change", keep);
  });
  root.querySelectorAll("[data-tgl-kind]").forEach((el) => {
    el.addEventListener("change", () => {
      const made = setLimit(
        ctx.get(),
        { kind: el.dataset.tglKind, subject: el.dataset.tglSubject, op: el.dataset.tglOp },
        el.value,
        ctx.parts(),
      );
      const hadMsg = crUi.msg !== "";
      crUi.open = null;
      crUi.msg = made.msg ?? "";
      if (made.msg || hadMsg) {
        if (!made.msg) ctx.set(made.rules);
        ctx.commit(); // puts the refused box back and shows why, or clears an old reason
        return;
      }
      ctx.set(made.rules);
      // No redraw, so Tab goes on to the next box: only the closed line follows.
      const closed = root.querySelector('[data-setop="team-game"] em');
      if (closed) {
        const more = ctx.moreSummary?.() ?? ""; // the group limits and if-then rules' count, which shares this closed line
        const text = limitsSummary(made.rules, ctx.parts(), ctx.getMax(), ctx.dropped?.());
        closed.textContent = more ? `${text} · ${more}` : text;
      }
    });
  });
  root.querySelectorAll("[data-cr-op]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const op = btn.dataset.crOp;
      if (op === "own-open") {
        close();
        crUi.open = "own";
      } else if (op === "cancel") close();
      else if (op === "del") ctx.set(ctx.get().filter((_, i) => i !== Number(btn.dataset.crI)));
      else if (op === "apply-all") {
        const made = applyAllMax(ctx.get(), crUi.allMax ?? ctx.getMax());
        crUi.open = null;
        crUi.msg = made.msg ?? "";
        if (!made.msg) {
          crUi.allMax = null;
          ctx.setMax(made.maxPerTeam);
          ctx.set(made.rules);
        }
      } else if (FORM_OF[op]) {
        const made = ownRuleFromForm(ctx.get(), crUi[FORM_OF[op]]);
        if (made.msg) crUi.msg = made.msg;
        else {
          ctx.set(made.rules);
          close();
        }
      }
      ctx.commit();
    });
  });
}
