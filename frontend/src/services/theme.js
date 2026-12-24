const THEME_KEY = "dms_theme";

export function getStoredTheme() {
  try {
    const val = localStorage.getItem(THEME_KEY);
    return val === "light" ? "light" : "dark";
  } catch {
    return "dark";
  }
}

export function applyTheme(theme) {
  const next = theme === "light" ? "light" : "dark";
  if (typeof document !== "undefined") {
    document.documentElement.setAttribute("data-theme", next);
  }
  try {
    localStorage.setItem(THEME_KEY, next);
  } catch {
    // Ignore storage errors
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("dms:theme-changed", { detail: next }));
  }
  return next;
}

export function initTheme() {
  return applyTheme(getStoredTheme());
}

export function toggleTheme() {
  return applyTheme(getStoredTheme() === "light" ? "dark" : "light");
}
