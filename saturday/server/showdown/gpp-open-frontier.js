// The open frontier: the best projection at each number of copies on this board under the GPP tab's own rules, with none of Adam's
// seats held (his 12-29 "showing the tradeoff between unique and optimal"). The lineup meter's "just as unique at" figure (public/js/showdown/spot-verdict.js)
// draws it as a line. It is Fill the rest's own walk (./gpp-fill.js fillFrontier) with no lock, asked by POST .../lineup/gpp-fill
// with `frontier: true`, inside the same time budget. Pure.

// Below this a copies figure reads "<0.01" on screen (public/js/showdown/field-explain.js COPIES_FLOOR), so the walk ends there.
export const FRONTIER_MIN_COPIES = 0.01;

/**
 * `walk`: fillFrontier; `args`: its arguments as the fill route has them (rows, excludes, team limits, stacks, rules, withinPct,
 * measure, now). Returns { kind: "gpp", points: [{ proj, copies }] in the walk's order (copies falling), stoppedBy }.
 * A lineup holding a man at 0% ownership measures exactly 0 copies: that is a hole in the ownership list, not uniqueness, and one
 * such man (a kicker TwoGun's board leaves out) would make every level of uniqueness look free. Those lineups are left off the line.
 */
export function openFrontier(walk, args) {
  const { measure } = args;
  const found = walk({
    ...args,
    lockIds: [],
    includePeople: [],
    measure: (six) => {
      const copies = measure(six);
      return copies > 0 ? copies : null;
    },
    minCopies: FRONTIER_MIN_COPIES,
    maxShown: Infinity,
  });
  return {
    kind: "gpp",
    points: found.steps.map((s) => ({ proj: s.proj, copies: s.copies })),
    stoppedBy: found.stoppedBy,
  };
}
