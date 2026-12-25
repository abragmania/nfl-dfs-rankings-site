// NO on the Showdown player list (NBA parity batch 2 item 1, rules repo 1:17 PM 11-29): classic's NO (../no-picks.js, Monday 11-23 item 4) on the
// Showdown pool, the same button between Lock and Exclude, the pink row, the NO tag by his name and the red chip over the list naming the open mode's NO
// men (each with its own ✕, and clear all), in classic's classes (optimizer-rows.css). NO is per man, so the Captain list's button and the FLEX list's
// are one NO: the build leaves him out of both seats unless he is locked or included, or held to his Min % share (server/lineup/showdown-no.js).
// Kept per game and mode with the Lock and Exclude picks (optimizer-state.js `no`); the buttons carry data-sd-opt, so optimizer.js wirePoolControls
// wires them as it wires Lock and Exclude. Markup only, pure.
import { escapeHtml, lastName } from "../format.js?v=3d25546265";

const modeWord = (mode) => (mode === "cash" ? "Cash" : "GPP");

/** The row's NO button (classic noCellHtml's button and words; `attrs`: the Showdown pool's data attributes, already escaped). */
export function noButtonHtml(row, on, attrs) {
  const name = escapeHtml(row?.name ?? "");
  const title = on
    ? `Clear NO: builds may use ${name} again`
    : `NO: build lineups without ${name} as Captain or FLEX (his exclude, projection and exposures stay as they are)`;
  return `<button type="button" class="nob${on ? " on" : ""}" ${attrs} aria-pressed="${on}" title="${title}" aria-label="${title}">NO</button>`;
}

/**
 * The red chip over the pool: "🚫 NO · GPP", each NO man with his own ✕ (a press takes his NO off), and clear all; "" with nobody on NO.
 * `men`: the board rows on the open mode's NO list, in board order. classic noChipHtml's markup and classes.
 */
export function sdNoChipHtml({ mode, men }) {
  if (!men.length) return "";
  const word = modeWord(mode);
  const each = men
    .map((r) => {
      const id = escapeHtml(String(r.id));
      const name = escapeHtml(r.name ?? String(r.id));
      return `<span class="nonm">${escapeHtml(lastName(r.name ?? String(r.id)))}<button type="button" class="nox" data-sd-opt="no" data-kind="flex" data-id="${id}" title="Clear NO on ${name}" aria-label="Clear NO on ${name}">✕</button></span>`;
    })
    .join("");
  const clear =
    men.length === 1
      ? ""
      : `<button type="button" class="noclr" data-sd-opt="no-clear" data-kind="flex" data-id="${escapeHtml(String(men[0].id))}">clear all</button>`;
  return `<div class="nobar"><span class="nochip" role="group" aria-label="NO list, ${word}" title="Builds in ${word} leave these men out as Captain and at FLEX, unless locked or included, or held to his Min % share. Their excludes, projections and exposures are untouched."><span class="nolbl">Not in ${word}:</span>${each}${clear}</span></div>`;
}
