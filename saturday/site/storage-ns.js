// The saturday/ build of the public site shares one browser origin and the same season and week with the main page, so
// the saved lineups, typed numbers, stars, source choices and kept builds each page keeps in localStorage would mix.
// This module is loaded first on every page of that build (tools/publish-side.mjs puts it before the page's own scripts);
// it replaces window.localStorage with a view whose keys all carry the build's prefix. Only the theme choice stays shared.
// One choke point instead of a prefix in every site-src and public/js key, so a key added later is separated too.

export const SHARED_KEYS = Object.freeze(["nfldfs-theme"]);

/** A Storage-shaped view of `base` that reads and writes only keys under `prefix` (plus the shared keys, unprefixed). Pure but for `base`. */
export function namespacedStorage(base, prefix, shared = SHARED_KEYS) {
  const real = (key) => (shared.includes(key) ? key : `${prefix}${key}`);
  const names = () => {
    const out = [];
    for (let i = 0; i < base.length; i++) {
      const k = base.key(i);
      if (k === null) continue;
      if (shared.includes(k)) out.push(k);
      else if (k.startsWith(prefix)) out.push(k.slice(prefix.length));
    }
    return out;
  };
  const methods = {
    getItem: (key) => base.getItem(real(String(key))),
    setItem: (key, value) => base.setItem(real(String(key)), String(value)),
    removeItem: (key) => base.removeItem(real(String(key))),
    key: (i) => names()[i] ?? null,
    clear: () => {
      for (const k of names()) if (!shared.includes(k)) base.removeItem(real(k));
    },
  };
  return new Proxy(methods, {
    get: (target, prop) => {
      if (prop === "length") return names().length;
      if (prop in target) return target[prop];
      return typeof prop === "string" ? (base.getItem(real(prop)) ?? undefined) : undefined;
    },
    set: (_t, prop, value) => {
      if (typeof prop === "string") base.setItem(real(prop), String(value));
      return true;
    },
    ownKeys: () => names(),
    getOwnPropertyDescriptor: (_t, prop) =>
      typeof prop === "string" && names().includes(prop) ? { enumerable: true, configurable: true } : undefined,
  });
}

/** Puts the view in place of window.localStorage; false (and storage untouched) when the browser refuses it. */
export function installStorageNamespace(win, prefix) {
  try {
    const view = namespacedStorage(win.localStorage, prefix);
    Object.defineProperty(win, "localStorage", { value: view, configurable: true });
    return true;
  } catch {
    return false; // storage blocked: every page already treats that as "not kept"
  }
}

if (typeof window !== "undefined" && typeof window.__NFLDFS_STORAGE_NS === "string")
  installStorageNamespace(window, window.__NFLDFS_STORAGE_NS);
