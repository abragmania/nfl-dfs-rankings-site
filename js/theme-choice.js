// NBA parity batch 13 (rules repo 1:17 PM 11-29), item 13: the third theme. NBA's switch offers Dark, Light and Navy (a dark one); this is the one list of the
// page's themes and the pure decisions on it, shared by the header's switch and button, the logo variant and the tests. The inline scripts that set <html data-theme>
// before first paint cannot import a module, so each spells the same list; tests/theme-choice.test.mjs runs each of them against this list.

/** The themes in the order the switch shows them: the default first. */
export const THEMES = Object.freeze(["dark", "light", "navy"]);
export const DEFAULT_THEME = "dark";
/** The two dark ones: team logos draw their dark-background art on both. */
const DARK_THEMES = Object.freeze(["dark", "navy"]);

/** A stored or typed value as a theme: a known one stays, anything else (nothing saved, a damaged value, an older page's word) is Dark. */
export const themeOrDefault = (value) => (THEMES.includes(value) ? value : DEFAULT_THEME);

/** Whether `theme` has a dark page (Dark and Navy): the logos and the team colours lifted for a dark card follow it. */
export const isDarkTheme = (theme) => DARK_THEMES.includes(theme);

/** The theme a one-button toggle goes to next, round the list. */
export const nextTheme = (theme) => THEMES[(THEMES.indexOf(themeOrDefault(theme)) + 1) % THEMES.length];

/** The switch's labels: "Dark", "Light", "Navy". */
export const themeLabel = (theme) => theme.charAt(0).toUpperCase() + theme.slice(1);
