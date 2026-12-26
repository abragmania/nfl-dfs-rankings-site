// The one player row (RULES.md D80): every list that names a player draws him with these functions and never builds its own cell.
import { escapeHtml, textColourFor, logoFor } from "./format.js?v=9645830649";
import { TEAM_BY_ABBR } from "./teams-data.js?v=9645830649";
import { opponentLabel, outTagHtml, lineupOutTagHtml, statusTagsHtml } from "./table.js?v=9645830649";

const SINGLE_POSITIONS = new Set(["QB", "RB", "WR", "TE", "DST", "K"]);

export function showPos(listFilter) {
  if (Array.isArray(listFilter))
    return (
      new Set(
        listFilter
          .map((p) =>
            String(p ?? "")
              .trim()
              .toUpperCase(),
          )
          .filter(Boolean),
      ).size !== 1
    );
  return !SINGLE_POSITIONS.has(
    String(listFilter ?? "")
      .trim()
      .toUpperCase(),
  );
}

// A logo whose dark-background art (logoDark) is extreme in tone carries logo-tone-light or logo-tone-dark, so the CSS lifts it (a light mark on a lineup card's plate, a dark one on a dark pool row);
// the class is set only when logoFor picked that logoDark art (the light theme draws the other file, which reads on a light row as it is).
export function logoToneClass(t, src) {
  return t && t.logoTone && src && src === t.logoDark && t.logoDark !== t.logo ? ` logo-tone-${t.logoTone}` : "";
}

export function teamLogoHtml(team, cls, size) {
  const t = TEAM_BY_ABBR[team];
  const src = logoFor(t);
  if (!src) return "";
  return `<img class="${cls}${logoToneClass(t, src)}" src="${escapeHtml(src)}" alt="${escapeHtml(team)}" title="${escapeHtml(team)}" width="${size}" height="${size}" />`;
}

export function teamChipHtml(team, { plain = false } = {}) {
  const abbr = String(team ?? "").trim();
  if (!abbr) return "";
  if (plain) return `<span class="team-chip-mini team-chip-plain">${escapeHtml(abbr)}</span>`;
  const t = TEAM_BY_ABBR[abbr];
  const primary = t?.colourPrimary ?? "#333333";
  return `<span class="team-chip-mini" style="background:${primary};color:${textColourFor(primary, t?.colourSecondary ?? "#ffffff")}">${escapeHtml(abbr)}</span>`;
}

export function posChipHtml(pos, posHtml = null) {
  const label = String(pos ?? "").trim();
  if (!label) return "";
  return posHtml ? posHtml(label) : `<span class="pos-mini">${escapeHtml(label)}</span>`;
}

export function playerTagHtml(row) {
  return lineupOutTagHtml(row) || statusTagsHtml(row);
}

/**
 * One player's identity, in the one order: logo, name (always class player-name), status tag, team abbreviation (Adam 2026-10-18 Q3: the tag
 * sits right after the name), then the position chip when `opts.pos` (a list sets it from showPos). The team abbreviation is drawn only when the row has no logo
 * (D80 as amended 2026-10-25, Adam 7:12 PM: "we have the logo ... so I can see people's names"; `chip` is accepted and ignored). Options: logo false (this builder draws no logo), logoShown (the caller draws the team logo itself, as the lineup cards do, so no chip), chip (accepted, inert: no logo draws the chip, a logo never does), nameCls, nameHtml, titled, chipPlain, posHtml, tagCls, and `tag`: false for none,
 * "out" for the red OUT alone (lineups), "main" for TwoGun's OUT rule plus the status badges (main-slate lists), else R82's OUT or the badges; `tagWrap(tagHtml)` draws the tag's place itself (null keeps it).
 */
export function playerIdentityHtml(row, opts = {}) {
  const r = row ?? {};
  const logo = opts.logo === false ? "" : teamLogoHtml(r.team, "player-logo", 20);
  const name = `<span class="player-name${opts.nameCls ? ` ${opts.nameCls}` : ""}"${opts.titled ? ` title="${escapeHtml(r.name ?? "")}"` : ""}>${opts.nameHtml ?? escapeHtml(r.name ?? "")}</span>`;
  const chip = logo || opts.logoShown ? "" : teamChipHtml(r.team, { plain: opts.chipPlain }); // D80, Adam 2026-10-25 7:12 PM: "we have the logo ... so I can see people's names"; only a row with no logo draws the chip
  const tagDrawn =
    opts.tag === false
      ? ""
      : opts.tag === "out"
        ? lineupOutTagHtml(r)
        : opts.tag === "main"
          ? outTagHtml(r) || statusTagsHtml(r)
          : playerTagHtml(r);
  const tagInner = typeof opts.tagWrap === "function" ? (opts.tagWrap(tagDrawn) ?? tagDrawn) : tagDrawn; // a pool wraps the tag in its In / Out switch (status-switch.js, Adam 2026-11-12)
  const tag = tagInner && opts.tagCls ? `<span class="${opts.tagCls}">${tagInner}</span>` : tagInner;
  const pos = opts.pos ? posChipHtml(r.pos, opts.posHtml) : "";
  return `${logo}${name}${tag}${chip}${pos}`; // Adam 2026-10-18 Q3: the tag's place is this one line, right after the name
}

export function num1(n) {
  return Number.isFinite(n) ? String(Math.round(n * 10) / 10) : null;
}

export function matchupPillText(row) {
  const opp = opponentLabel(row);
  const team = num1(row?.impliedTotal); // his team's implied points only (tester's D36): no game total, no spread
  return [opp, team === null ? "" : `${team} pts`].filter(Boolean).join(" · ");
}

export function matchupPillHtml(row) {
  const text = matchupPillText(row);
  return text ? `<span class="meta-pill">${escapeHtml(text)}</span>` : "";
}

/**
 * The pool rows' matchup (the Player cell's `.l2`, classic and Showdown): the second line of the row, small and dim, the opponent and the kickoff, as NBA's.
 * `opp` is opponentLabel's text ("v KC", "@LV", or ""); `when` the kickoff as card-gone.js chipTime writes it, null when the slate file has none.
 */
export function poolMatchupHtml(row, opp, when = null) {
  const text = [opp, when].filter(Boolean).join(" · ");
  return text ? `<span class="mu">${escapeHtml(text)}</span>` : "";
}

/** A greyed row's small badge on the name line, from seat-picker's few words (`short`): no projection, Captain or locked. A row too dear or with no seat left is
 *  only dimmed (its sentence stays the row's hover): no line is ever added under a name. */
export function poolWhyHtml(whyText) {
  const t = String(whyText ?? "");
  const badge = /no projection/i.test(t) ? "no proj" : /locked/i.test(t) ? "locked" : /captain/i.test(t) ? "CPT" : "";
  return badge ? `<span class="pbadge">${badge}</span>` : "";
}

/** The classic pool's badge for a greyed row, on the name line (no line under the name): the Showdown badge's words plus "over $" (too dear), "no seat" (no open seat takes him or the
 *  lineup is full) and "no salary". `short` is lineup-fit.js's few words; `reason` the full sentence, its hover and, on a touch screen, its tap (tap-tip.js). "" for any other word. */
export function poolReasonBadgeHtml(short, reason = "") {
  const t = String(short ?? "");
  const badge = /over your|too dear/i.test(t)
    ? "over $"
    : /seat|lineup full/i.test(t)
      ? "no seat"
      : /no salary/i.test(t)
        ? "no salary"
        : "";
  if (!badge) return poolWhyHtml(short);
  const tip = reason ? ` tap-tip" title="${escapeHtml(reason)}` : "";
  return `<span class="pbadge${tip}">${badge}</span>`;
}

/** The "Fits" chip of a pool row (classic, by hand): the row is clickable into an open seat within the salary left, and at least one man is seated (none on an empty lineup). */
export function fitsChipShown(pickAction, seatedCount) {
  return pickAction === "add" && seatedCount > 0;
}
export const fitsChipHtml = (pickAction, seatedCount) =>
  fitsChipShown(pickAction, seatedCount)
    ? `<span class="pbadge fitchip tap-tip" title="Fits an open seat within the salary you have left">Fits</span>`
    : "";

/** The highest ownership on the slate's rows (percent), or null when no row has one: the Own bar's full width. */
export function ownScaleMax(rows) {
  let max = null;
  for (const r of rows ?? []) {
    const own = typeof r?.own === "number" && Number.isFinite(r.own) ? r.own : null;
    if (own !== null && (max === null || own > max)) max = own;
  }
  return max !== null && max > 0 ? max : null;
}

/** The Own bar's width in percent of the cell: null for a missing ownership (no bar), 0 when it is 0 (or the slate has no figure). */
export function ownBarPct(own, max) {
  if (typeof own !== "number" || !Number.isFinite(own)) return null;
  if (max == null || !(max > 0)) return 0;
  return Math.max(0, Math.min(100, (own / max) * 100));
}

/** The men whose typed projection differs from TwoGun's number for him (at the one decimal both are shown to): [{id, name, typed, twogun}], none when TwoGun's number is not on the row. Pure. */
export function checkListOf(rows) {
  const out = [];
  for (const r of rows ?? []) {
    const typed = r?.override?.proj;
    const tg = r?.projBySource?.twogun;
    if (typeof typed !== "number" || !Number.isFinite(typed) || typeof tg !== "number" || !Number.isFinite(tg))
      continue;
    if (Math.round(typed * 10) === Math.round(tg * 10)) continue;
    out.push({ id: String(r.id), name: r.name ?? "", typed, twogun: tg });
  }
  return out;
}

/** The "Check" chip: how many typed projections differ from TwoGun's, the two numbers per man on the hover and tap; "" when there are none. */
export function checkChipHtml(list) {
  if (!list.length) return "";
  const tip = list.map((m) => `${m.name}: yours ${num1(m.typed)}, TwoGun ${num1(m.twogun)}`).join("; ");
  return `<span class="chkchip tap-tip" title="${escapeHtml(`Your typed projection differs from TwoGun's: ${tip}`)}">Check ${list.length}</span>`;
}

/** The position chip of a pool row: one class per position (`pos-qb`, `pos-rb`, `pos-wr`, `pos-te`, `pos-dst`, `pos-k`) so look.css can colour each its own. */
export function poolPosHtml(pos) {
  const label = String(pos ?? "").trim();
  if (!label) return "";
  const key = label.toLowerCase().replace(/[^a-z]/g, "");
  return `<span class="pos${key ? ` pos-${key}` : ""}">${escapeHtml(label)}</span>`;
}

/** The team abbreviation chip for a pool row whose team has no logo (the logo already names the team; D80); "" otherwise. */
export function poolNoLogoTeamHtml(row) {
  return logoFor(TEAM_BY_ABBR[row?.team]) ? "" : teamChipHtml(row?.team);
}

export function playerLineHtml(row, opts = {}) {
  return `${playerIdentityHtml(row, opts)}${opts.pill === false ? "" : matchupPillHtml(opts.pillRow ?? row)}`;
}
