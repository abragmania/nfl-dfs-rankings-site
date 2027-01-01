// What blocks a lineup (the tester's crawl, section D item 7): when no legal lineup holds Adam's settings, the answer names the
// one setting that blocks it, "No legal lineup: Jalen Hurts locked", in place of a sentence listing every kind of setting.
// The blocker is found by lifting each single lock, include, exclude, NO and team limit in turn: a lift that makes a legal
// lineup possible names that setting. When none does alone, the answer says the settings block it together. Classic and
// Showdown both call this; each slate passes its own lineup check (`canBuild`). Pure and browser-safe: no node: import.

export const NO_LEGAL = "No legal lineup";
export const TOGETHER = `${NO_LEGAL}: too many settings together`;
// At most this many single blockers are named; past it the first ones are named, in the trials' order.
export const MAX_NAMED = 3;

const KIND_WORD = Object.freeze({
  lock: "locked",
  include: "included",
  exclude: "excluded",
  no: "on NO",
});

/**
 * The single settings to try lifting, in the order they are tried and named: his locks, his includes, the team limits, his
 * excludes, then his NO men. `locks`, `includes`, `excludes`, `no`: [{ id, name }]; `teamLimits`: [{ team, min, max }] for
 * the teams with a limit of their own (min above 0 or max under the slate's own, the caller's reading); `settings`: any other
 * single setting the slate has, [{ key, label }] (classic's "max 3 per team"), tried after the team limits. Returns
 * [{ kind, id?, team?, key?, label }]; a man with no name is labelled by his id. `lockWord`: what a held man is called (a
 * Fill the rest holds seated men as locks, so it says "in your lineup"). Pure.
 */
export function blockerTrials({
  locks = [],
  includes = [],
  teamLimits = [],
  settings = [],
  excludes = [],
  no = [],
  lockWord = KIND_WORD.lock,
} = {}) {
  const men = (list, kind) =>
    list.map((m) => ({
      kind,
      id: String(m.id),
      label: `${m.name || String(m.id)} ${kind === "lock" ? lockWord : KIND_WORD[kind]}`,
    }));
  const limits = teamLimits.map((l) => {
    const parts = [];
    if (l.min > 0) parts.push(`min ${l.min}`);
    if (l.max !== null && l.max !== undefined) parts.push(`max ${l.max}`);
    return { kind: "team", team: l.team, label: `${l.team} ${parts.join(" ")}`.trim() };
  });
  return [
    ...men(locks, "lock"),
    ...men(includes, "include"),
    ...limits,
    ...settings.map((s) => ({ kind: "setting", key: s.key, label: s.label })),
    ...men(excludes, "exclude"),
    ...men(no, "no"),
  ];
}

/**
 * The sentence for a lineup no setting set allows: `trials` (blockerTrials) are tried in order with `canBuild(trial)`, which
 * answers whether a legal lineup exists with that one setting lifted: true, false, or null when it could not be told (the
 * check ran out of time). Returns:
 *   "No legal lineup: <label>" (or up to MAX_NAMED labels joined by " or ") for the lifts that each alone allow one;
 *   "No legal lineup: too many settings together" when every lift was checked and none alone allows one;
 *   "No legal lineup" when there is nothing to lift, or some lift could not be checked and none was found.
 * Tries stop once MAX_NAMED are found. Pure apart from what `canBuild` does.
 */
export function blockerSentence(trials, canBuild) {
  const list = Array.isArray(trials) ? trials : [];
  if (!list.length) return NO_LEGAL;
  const found = [];
  let unknown = false;
  for (const t of list) {
    const ok = canBuild(t);
    if (ok === true) {
      found.push(t.label);
      if (found.length >= MAX_NAMED) break;
    } else if (ok !== false) unknown = true;
  }
  if (found.length) return `${NO_LEGAL}: ${found.join(" or ")}`;
  return unknown ? NO_LEGAL : TOGETHER;
}
