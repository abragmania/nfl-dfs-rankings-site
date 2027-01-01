// A hover does not exist on an iPad or a phone, so a text Adam may need that lives in a title opens on a tap there, in a small box
// under it; a second tap, a tap elsewhere or a scroll closes it. A mouse keeps the plain hover and nothing here runs.

/** What opens on a tap: anything marked .tap-tip, plus the figures and headings whose explanation is only their title. */
export const TAP_SELECTOR = [
  ".tap-tip[title]",
  "sup.tg-marker[title]", // the orange dot: what TwoGun's figures say differently about him
  ".miss[title]",
  ".lt-adj[title]",
  "td.ex-pct[title]",
  ".sdl-build-title[title]",
  "#lineups .lt-bh b[title]",
  "#lineups .lt-sum b[title]",
  ":is(#lineups,#sd-lineups-panel) .cap :is(.cv,.cv-dash)[title]",
  "#lineups .cap .lt-med [title]",
  ".ent .mh .t[title]",
  ".sp-asof-stamps tr[title]",
  // Not the Showdown list's Proj and Own figures: a tap on a row adds the player, and that tap stays his.
].join(",");

/** The marked text a tap landed on, or null: a figure that is its own editor keeps the tap for typing. */
export function tipOf(target) {
  const el = target?.closest?.(TAP_SELECTOR) ?? null;
  if (!el) return null;
  return target.closest(".editable-cell, input, select") ? null : el;
}

/** What one tap does, given the element whose box is open (or null) and the tapped element with a text (or null):
 *  "open" the tapped one's, "close" the open one, or "pass" (the tap is not ours). */
export function tapAction(openFor, tapped) {
  if (tapped && tapped !== openFor) return "open";
  return openFor ? "close" : "pass";
}

export function wireTapTips(doc = document, win = window) {
  const touch = win.matchMedia("(hover: none), (pointer: coarse)");
  let box = null;
  let openFor = null;
  const close = () => {
    box?.remove();
    box = null;
    openFor = null;
  };
  const open = (el) => {
    close();
    box = doc.createElement("div");
    box.className = "tap-pop";
    box.setAttribute("role", "tooltip");
    box.textContent = el.getAttribute("title");
    doc.body.append(box);
    openFor = el;
    // Under the text, or over it when there is no room below; never past a side of the screen.
    const at = el.getBoundingClientRect();
    const { offsetWidth: w, offsetHeight: h } = box;
    const view = doc.documentElement;
    const top = at.bottom + h > view.clientHeight && at.top > h ? at.top - h : at.bottom;
    box.style.left = `${Math.max(0, Math.min(at.left, view.clientWidth - w))}px`;
    box.style.top = `${top}px`;
  };
  // Capture, so a tap on a marked text never also sorts the column or adds the player under it.
  doc.addEventListener(
    "click",
    (e) => {
      // A mouse keeps the plain hover, except on a mark that is only its title (.tip-press: the "i"), which a press opens too.
      const hit = tipOf(e.target);
      const tapped = touch.matches || hit?.matches(".tip-press") ? hit : null;
      if (!touch.matches && !tapped && !openFor) return;
      const action = tapAction(openFor, tapped);
      if (tapped) {
        e.preventDefault();
        e.stopPropagation();
      }
      if (action === "open") open(tapped);
      else if (action === "close") close();
    },
    true,
  );
  win.addEventListener("scroll", close, true);
  win.addEventListener("resize", close);
  win.addEventListener("hashchange", close);
}
