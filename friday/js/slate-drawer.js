// The slates as one button and a drawer (Adam 12-29: "more like a drawer with a go button so no accidental clicks"). A press in the drawer only picks; Go is what
// changes the slate. On a phone, a tablet or a narrow window the tiles are drawn as before (look/topbar.css hides the button and Go) and a press goes straight there.
import { isDeskBar } from "./more-menu.js?v=04c8080c63";

let open = false;
let picked = null; // the picked tile's slate, by its own link or key, so a redraw of the row keeps it
let goingThere = false;
let listening = false;

const idOf = (tile) => tile.dataset.navHref ?? tile.dataset.slateKey ?? tile.dataset.sdKey ?? tile.dataset.mode ?? null;

function paint(row) {
  const now = row.querySelector(".slate-now");
  const drawer = row.querySelector(".slate-drawer");
  const go = row.querySelector(".slate-go");
  if (!now || !drawer || !go) return;
  const tiles = [...drawer.querySelectorAll(".mode-tile")];
  const onScreen = tiles.find((t) => t.classList.contains("active"));
  const pick = tiles.find((t) => idOf(t) === picked && t !== onScreen) ?? null;
  if (!pick) picked = null;
  for (const t of tiles) t.classList.toggle("picked", t === pick);
  drawer.classList.toggle("open", open);
  now.setAttribute("aria-expanded", String(open));
  now.querySelector("span").textContent = onScreen?.title || onScreen?.textContent || "Slates";
  go.disabled = !pick;
}

/** Wire the row `renderModeRow` has just drawn. */
export function wireSlateDrawer(row) {
  const drawer = row.querySelector(".slate-drawer");
  if (!drawer) return;
  const close = () => {
    open = false;
    picked = null;
    paint(row);
  };
  row.querySelector(".slate-now").addEventListener("click", () => {
    open = !open;
    picked = null;
    paint(row);
  });
  // Before the tile's own press: in the drawer it only picks.
  drawer.addEventListener(
    "click",
    (e) => {
      const tile = e.target.closest(".mode-tile");
      if (!tile || goingThere || !isDeskBar()) return;
      e.stopPropagation();
      e.preventDefault();
      picked = idOf(tile);
      paint(row);
    },
    true,
  );
  row.querySelector(".slate-go").addEventListener("click", () => {
    const tile = drawer.querySelector(".mode-tile.picked");
    if (!tile) return;
    close();
    goingThere = true;
    try {
      tile.click();
    } finally {
      goingThere = false;
    }
  });
  if (!listening) {
    listening = true;
    document.addEventListener("mousedown", (e) => {
      if (open && !row.contains(e.target)) close();
    });
    document.addEventListener("keydown", (e) => {
      if (open && e.key === "Escape") close();
    });
  }
  paint(row);
}
