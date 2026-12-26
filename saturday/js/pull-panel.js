// The Pull status detail panel (NBA parity batch 9, rules repo 1:17 PM 11-29; NBA b430e7c server/board/pull-now.js statHtml and panelHtml): the freshness tag
// beside Pull now is a button, and pressing it opens this panel under the header: the most recent pull, whether one runs now, what the last cycle did for
// each source (the server's rows, server/pullnow/steps.js), the refresh's own sources, and the light check. A failed source is red, a skipped or unknown
// one amber, each with its reason (G62); explanations live here, never in the header row. Both headers (classic and Showdown) draw it. Pure.
import { escapeHtml as esc, localStamp } from "./format.js?v=4680a7ae71";

/** A time as "Nov 29 22:07 ET", or "unknown". Pure. */
export function whenText(ms) {
  if (!Number.isFinite(ms)) return "unknown";
  const t = localStamp(new Date(ms).toISOString());
  return t ? `${t.monthDay} ${t.clock} ET` : "unknown";
}
const isoWhen = (iso) => {
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? whenText(ms) : null;
};

const MARK = { bad: "pnbad", miss: "pnmiss", "": "" };
const kv = (k, v, mark = "") =>
  `<div class="pnrow"><span>${esc(k)}</span><b${MARK[mark] ? ` class="${MARK[mark]}"` : ""}>${esc(v)}</b></div>`;
const det = (text, mark = "") =>
  text ? `<div class="pndet${MARK[mark] ? ` ${MARK[mark]}` : ""}">${esc(text)}</div>` : "";

/** The light check's words for its row: { words, mark, why }. Pure. */
export function lightWords(light) {
  switch (light?.state) {
    case "changed":
      return { words: "TwoGun updated since your pull", mark: "miss", why: null };
    case "same":
      return { words: "no change since your pull", mark: "", why: null };
    case "unknown":
      return {
        words: "unknown",
        mark: "miss",
        why: "some of TwoGun could not be read, so a change cannot be ruled out",
      };
    case "off":
      return { words: "off", mark: "", why: light.why };
    case "idle":
      return { words: "not checked", mark: "miss", why: light.why };
    default:
      return { words: "unknown", mark: "miss", why: "the status carries no light check" };
  }
}

function lightHtml(light) {
  const w = lightWords(light),
    out = [
      "<h5>Light check</h5>",
      kv(Number.isFinite(light?.atMs) ? `Checked ${whenText(light.atMs)}` : "TwoGun", w.words, w.mark),
      det(w.why),
    ];
  for (const c of light?.changes ?? []) out.push(kv(c.source, c.text, "miss"));
  for (const u of light?.unknown ?? []) out.push(kv(u.source, "not read", "miss"), det(u.why, "miss"));
  for (const n of light?.notes ?? []) out.push(det(`${n.source}: ${n.text}`));
  return out.join("");
}

function stepsHtml(steps, key) {
  const mine = (steps ?? []).filter((r) => !key || !r.key || r.key === key); // a Showdown header shows its own game's rows and the shared ones
  if (!mine.length)
    return [
      "<h5>Last cycle, per source</h5>",
      kv("Sources", "unknown", "miss"),
      det("no finished cycle is recorded on this computer"),
    ].join("");
  const out = ["<h5>Last cycle, per source</h5>"];
  for (const r of mine) {
    out.push(kv(r.label, r.words ?? r.result, r.mark ?? "miss"), det(r.text));
    for (const n of r.notes ?? []) out.push(det(n, r.mark === "bad" ? "bad" : "miss"));
  }
  return out.join("");
}

function refreshHtml(refresh, why) {
  if (!refresh)
    return ["<h5>Refreshed sources</h5>", kv("Sources", "unknown", "miss"), det(why ?? "no record")].join("");
  const out = [`<h5>Refreshed sources · ${esc(whenText(refresh.atMs))}</h5>`];
  for (const r of refresh.rows ?? []) {
    out.push(kv(r.label, r.words, r.mark));
    if (r.mark)
      out.push(
        det(
          [r.note, r.fetchedAt ? `last good ${isoWhen(r.fetchedAt) ?? r.fetchedAt}` : null].filter(Boolean).join("; "),
          r.mark,
        ),
      );
  }
  if (refresh.off?.length) out.push(kv(`Off (${refresh.off.length})`, refresh.off.join(", ")));
  return out.join("");
}

/** The app's own sync with GitHub (server/sync/app-sync.js), at the foot of the classic panel: when, what it did, why it skipped, what it dropped or restarted. Empty when the app does not sync. Pure. */
function syncHtml(sync) {
  if (!sync) return "";
  const skipped = sync.state === "skipped";
  const out = [
    "<h5>Synced from GitHub</h5>",
    kv("Last sync", `${whenText(sync.atMs)} · ${sync.text ?? sync.state}`, skipped ? "miss" : ""),
  ];
  if (skipped) out.push(det(sync.reason, "miss"));
  for (const note of sync.notes ?? []) out.push(det(note));
  if (sync.cleared?.length) out.push(det(`Dropped so the new files show: ${sync.cleared.join(", ")}`));
  if (sync.restart) out.push(det(sync.restart, "miss"));
  return out.join("");
}

/** The Showdown header's own section: the game's copy and this server's last press for it. Pure. */
function gameHtml(s) {
  const out = ["<h5>This game's TwoGun copy</h5>", kv("Copy saved", whenText(s.copy?.atMs), s.copy ? "" : "miss")];
  if (!s.copy) out.push(det(s.lastWhy ?? "this game has no TwoGun copy yet"));
  if (s.press)
    out.push(
      kv(
        "Last press here",
        `${whenText(s.press.atMs)} · ${s.press.result === "ok" ? "ok" : "problems"}`,
        s.press.result === "ok" ? "" : "bad",
      ),
      det(s.press.reason, "bad"),
    );
  return out.join("");
}

/** The tag's clock in full: when the last full update finished and, while something is held back, since when and why. Empty for a status that carries neither. Pure. */
function updatesHtml(s) {
  if (!("full" in s)) return "";
  const out = ["<h5>Updates</h5>"];
  if (s.block) out.push(kv("Blocked since", whenText(s.block.sinceMs), "bad"), det(s.block.reason, "bad"));
  out.push(kv("Last full update", s.full ? whenText(s.full.atMs) : "none on record", s.full ? "" : "miss"));
  return out.join("");
}

/** The public site's panel: its data's read time and its publish time, the two facts it has; the cycle's own rows are the app's. Pure. */
function siteHtml(s) {
  const problem = s.last && s.last.result !== "ok" ? s.last.reason : null;
  const time = (ms) => [whenText(ms), Number.isFinite(ms) ? "" : "miss"];
  return `<div class="pnin"><h5>This site's data</h5>${kv("Data as of", ...time(s.data.atMs))}${kv("Published", ...time(s.data.publishedMs))}${det("A check that finds nothing new does not publish, so the data may have been checked since.")}${problem ? kv("Last press here", "problems", "bad") : ""}${det(problem, "bad")}</div>`;
}

/**
 * The panel's markup for a status answer. o: { kind: "classic" | "showdown", key (the Showdown game), error (why the last status read failed, or null) }.
 * The classic answer's last pull is the cycle's; the Showdown answer's is the game's copy, with the cycle's in cycleLast. Pure.
 */
export function pullPanelHtml(s, { kind = "classic", key = null, error = null } = {}) {
  if (!s)
    return `<div class="pnin">${kv("Status", error ? "unknown" : "checking…", error ? "miss" : "")}${det(error, "miss")}</div>`;
  if (s.data) return siteHtml(s);
  const out = [];
  if (kind === "showdown") out.push(gameHtml(s));
  out.push(updatesHtml(s));
  const cycle = kind === "showdown" ? s.cycleLast : s.last;
  out.push("<h5>Most recent pull (the update cycle)</h5>");
  if (cycle)
    out.push(
      kv("When", whenText(cycle.atMs)),
      kv("Result", cycle.result === "ok" ? "ok" : "problems", cycle.result === "ok" ? "" : "bad"),
      det(cycle.reason, "bad"),
    );
  else out.push(kv("When", "unknown", "miss"), det(s.lastWhy));
  const run = s.running;
  out.push(
    kv(
      "Running now",
      run
        ? `yes, ${run.by === "cycle" ? "the update cycle" : run.by === "other" ? "another pull" : "this pull"} since ${whenText(run.startedMs)}`
        : "no",
      run ? "miss" : "",
    ),
  );
  out.push(
    stepsHtml(s.steps, kind === "showdown" ? key : null),
    refreshHtml(s.refresh, s.refreshWhy),
    lightHtml(s.light),
    kind === "showdown" ? "" : syncHtml(s.sync),
  );
  out.push(
    `<div class="pnread">Status read ${esc(whenText(s.readAtMs))}${error ? esc(`; the latest read failed (${error}), so this is the earlier one`) : ""}</div>`,
  );
  return `<div class="pnin">${out.join("")}</div>`;
}

/**
 * Wires the tag's toggle and its panel, made once right after the tag (inside the header's pull group, which places it): a press on the tag opens or closes
 * it, Escape or a press outside closes it. onToggle() redraws. Returns { isOpen(), close(), draw(html) } (draw(null) hides it). With no document (node) it is inert.
 */
export function wirePanel(infoEl, { onToggle = () => {} } = {}) {
  const doc = infoEl?.ownerDocument ?? null;
  let open = false,
    panel = null;
  const ensure = () => {
    if (!panel && doc && infoEl.insertAdjacentElement) {
      panel = doc.createElement("div");
      panel.className = "pnpanel";
      panel.setAttribute("role", "region");
      panel.setAttribute("aria-label", "Pull status");
      panel.hidden = true;
      infoEl.insertAdjacentElement("afterend", panel);
    }
    return panel;
  };
  const set = (v) => {
    if (open !== v) {
      open = v;
      onToggle();
    }
  };
  infoEl?.addEventListener?.("click", (e) => {
    if (e.target?.closest?.("[data-pn-toggle]")) {
      open = !open;
      onToggle();
    }
  });
  doc?.addEventListener?.("keydown", (e) => {
    if (e.key === "Escape") set(false);
  });
  doc?.addEventListener?.("mousedown", (e) => {
    // On an upright phone the header's buttons are part of this menu (look.css): closing on their press would hide them before the click landed.
    const inMenu =
      doc.defaultView?.matchMedia?.("(max-width: 599px)").matches && e.target?.closest?.(".header-actions");
    if (open && !inMenu && !infoEl.contains(e.target) && !panel?.contains(e.target)) set(false);
  });
  return {
    isOpen: () => open,
    close: () => set(false),
    draw(html) {
      const p = ensure();
      if (!p) return;
      if (open && html) p.innerHTML = html;
      p.hidden = !(open && html);
    },
  };
}

/** The tag's inner markup as NBA's toggle: the dot, the words and a caret, one button. tagHtml: pull-now.js pullTagHtml's. Pure. */
export function tagButtonHtml(tagHtml, { open = false, title = "" } = {}) {
  return tagHtml
    ? `<button type="button" class="pnsum" data-pn-toggle aria-expanded="${open ? "true" : "false"}"${title ? ` title="${esc(title)}"` : ""}>${tagHtml}<span class="pncaret"></span></button>`
    : "";
}
