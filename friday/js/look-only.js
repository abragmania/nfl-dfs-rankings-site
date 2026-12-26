// A page opened with ?look=1 sends X-Look-Only: 1 on every request, so the app answers from what it already holds and
// changes nothing (server/lib/look-only.js). The one place for it: fetch itself is wrapped, so a module that calls fetch
// directly is covered too. Imported first by each page's entry module, before anything asks the app.
export const LOOK_ONLY_PAGE = new URLSearchParams(globalThis.location?.search ?? "").get("look") === "1";

if (LOOK_ONLY_PAGE) {
  const send = globalThis.fetch.bind(globalThis);
  globalThis.fetch = (input, init = {}) => {
    const headers = new Headers(init.headers ?? input?.headers);
    headers.set("X-Look-Only", "1");
    return send(input, { ...init, headers });
  };
}
