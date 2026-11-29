export const THEME_KEY = "mm-theme";

export const THEMES = [
  { id: "light", label: "Light", stored: "LIGHT" },
  { id: "dark", label: "Dark", stored: "DARK" },
  { id: "dark-green", label: "Dark Green", stored: "DARK_GREEN" },
] as const;

export type ThemeId = (typeof THEMES)[number]["id"];
export type StoredTheme = (typeof THEMES)[number]["stored"];

export function isThemeId(value: string | null | undefined): value is ThemeId {
  return value === "light" || value === "dark" || value === "dark-green";
}

export function toStored(id: ThemeId): StoredTheme {
  return THEMES.find((item) => item.id === id)?.stored ?? "LIGHT";
}

export function fromStored(value: string | null | undefined): ThemeId | null {
  return THEMES.find((item) => item.stored === value)?.id ?? null;
}

export function readTheme(): ThemeId {
  if (typeof window === "undefined") return "light";
  try {
    const stored = localStorage.getItem(THEME_KEY);
    return isThemeId(stored) ? stored : "light";
  } catch {
    return "light";
  }
}

export function writeTheme(id: ThemeId) {
  try {
    localStorage.setItem(THEME_KEY, id);
  } catch {
    /* private mode */
  }
}

export const themeBoot = `(function(){try{var p=location.pathname;var t="light";if(p==="/app"||p.indexOf("/app/")===0){var s=localStorage.getItem("${THEME_KEY}");if(s==="dark"||s==="dark-green"||s==="light")t=s;}document.documentElement.setAttribute("data-theme",t);}catch(e){}})();`;
