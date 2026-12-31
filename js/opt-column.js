// The desktop Optimizer column, main slate and Showdown (NBA's Build screen fix, Adam 12-31): as tall as the window below where it starts, so Build,
// the Build settings, the working lineup's head and Save are in view the moment the page opens; the working lineup is what scrolls inside it, and a
// wheel over the column never moves the player list. The look is look.css's block of the same query. A phone and an iPad are left as they are.
export const DESKTOP_COLUMN_QUERY = "(min-width:1831px), (pointer:fine) and (min-width:1180px)";

export const desktopColumn = () =>
  typeof window !== "undefined" && window.matchMedia?.(DESKTOP_COLUMN_QUERY)?.matches === true;

const shownColumn = () =>
  [...document.querySelectorAll(".work > .opt")].find((el) => el.getClientRects().length) ?? null;

// Where the seats do not all fit between the lineup's head and its pinned totals, the box is cut to end on a whole seat.
function fitSeats(column) {
  const box = column.querySelector(".lu.wk");
  if (!box) return;
  const scrolled = box.scrollTop;
  box.style.maxHeight = "";
  const totals = box.querySelector(".cap");
  if (desktopColumn() && totals && box.scrollHeight > box.clientHeight + 1) {
    const top = box.getBoundingClientRect().top + box.clientTop - box.scrollTop;
    const room = box.clientHeight - totals.offsetHeight;
    const ends = [...box.querySelectorAll(".crow.wkr")].map((seat) => seat.getBoundingClientRect().bottom - top + 1);
    const whole = ends.filter((end) => end <= room);
    if (whole.length && whole.length < ends.length)
      box.style.maxHeight = `${whole.at(-1) + totals.offsetHeight + box.offsetHeight - box.clientHeight}px`;
  }
  box.scrollTop = scrolled;
}

// The column's top moves with the page's scroll until it sticks, and with whatever opens above it: CSS cannot know either, so --opt-top says it.
function fit() {
  const column = shownColumn();
  if (!column) return;
  const stuck = parseFloat(getComputedStyle(column).top) || 0; // at the list's end the column rides up: it must not grow then
  const top = `${Math.max(stuck, Math.round(column.getBoundingClientRect().top))}px`;
  const root = document.documentElement;
  if (root.style.getPropertyValue("--opt-top") !== top) root.style.setProperty("--opt-top", top);
  fitSeats(column);
}

// A wheel over the column stays in it: when nothing under the pointer inside it can scroll that way, the wheel is taken and goes nowhere.
function holdWheel(e) {
  if (e.ctrlKey || !e.deltaY) return;
  const column = e.target?.closest?.(".work > .opt");
  if (!column || !desktopColumn() || getComputedStyle(column).position !== "sticky") return;
  for (let el = e.target; el && el !== column.parentNode; el = el.parentNode) {
    if (el.nodeType !== 1) continue;
    const room = e.deltaY > 0 ? el.scrollHeight - el.clientHeight - el.scrollTop > 1 : el.scrollTop > 0;
    if (room && /auto|scroll/.test(getComputedStyle(el).overflowY)) return;
  }
  e.preventDefault();
}

function install() {
  let queued = false;
  const soon = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      fit();
    });
  };
  window.addEventListener("scroll", soon, { passive: true });
  window.addEventListener("resize", soon);
  document.addEventListener("wheel", holdWheel, { passive: false });
  // A redraw, a tab, a fold or a line opening above moves it with no scroll.
  new MutationObserver(soon).observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["hidden"],
  });
  new ResizeObserver(soon).observe(document.body);
  soon();
}

if (desktopColumn() && typeof MutationObserver === "function" && typeof ResizeObserver === "function" && document.body)
  install();
