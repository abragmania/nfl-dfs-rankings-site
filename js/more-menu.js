// The top bar's More button (Adam 12-29: the bar rethought): the uploads, Refresh and the other pages, which are pressed once a week or less, in one small menu.
// On a screen where the bar draws them as plain buttons (look/topbar.css) the More button is not drawn and this does nothing.
const DESK_BAR = "(min-width: 1400px) and (pointer: fine)"; // look/topbar.css's own condition
/** The one-row desktop bar is on screen. */
export const isDeskBar = () => Boolean(globalThis.matchMedia?.(DESK_BAR).matches);

export function wireMoreMenu(btn, menu, doc = globalThis.document) {
  if (!btn || !menu) return;
  // On a desktop the theme switch sits in the menu; on a narrower or touch screen it is back at the end of the bar, where those layouts place it.
  const themes = doc.getElementById("theme-switch");
  const bar = themes?.parentElement;
  const wide = globalThis.matchMedia?.(DESK_BAR);
  const place = () => (wide?.matches ? menu : bar).append(themes);
  if (themes && wide) {
    place();
    wide.addEventListener("change", place);
  }
  const set = (open) => {
    menu.classList.toggle("open", open);
    btn.setAttribute("aria-expanded", String(open));
  };
  btn.addEventListener("click", () => set(!menu.classList.contains("open")));
  // A pick closes it; the click has already reached the button or the file box.
  menu.addEventListener("click", (e) => {
    if (e.target.closest("button, label")) setTimeout(() => set(false), 0);
  });
  doc.addEventListener("mousedown", (e) => {
    if (!menu.contains(e.target) && !btn.contains(e.target)) set(false);
  });
  doc.addEventListener("keydown", (e) => {
    if (e.key === "Escape") set(false);
  });
}
