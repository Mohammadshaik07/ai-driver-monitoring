const THEME_KEY = "dms_theme";
const VALID_MODES = ["light", "dark", "system"];
let mediaQueryBound = false;

export function getStoredTheme() {
  try {
    const val = localStorage.getItem(THEME_KEY);
    return VALID_MODES.includes(val) ? val : "dark";
  } catch {
    return "dark";
  }
}

export function resolveEffectiveTheme(mode) {
  if (mode === "light" || mode === "dark") return mode;
  if (typeof window !== "undefined" && window.matchMedia) {
    return window.matchMedia("(prefers-color-scheme: dark)").matches
      ? "dark"
      : "light";
  }
  return "dark";
}

function bindSystemListener() {
  if (mediaQueryBound || typeof window === "undefined" || !window.matchMedia) {
    return;
  }
  mediaQueryBound = true;
  const mq = window.matchMedia("(prefers-color-scheme: dark)");
  const handler = () => {
    if (getStoredTheme() === "system") {
      const effective = mq.matches ? "dark" : "light";
      document.documentElement.setAttribute("data-theme", effective);
      document.documentElement.setAttribute("data-theme-mode", "system");
      window.dispatchEvent(
        new CustomEvent("dms:theme-changed", {
          detail: { mode: "system", effective }
        })
      );
    }
  };
  if (mq.addEventListener) mq.addEventListener("change", handler);
  else if (mq.addListener) mq.addListener(handler);
}

export function applyTheme(mode) {
  const nextMode = VALID_MODES.includes(mode) ? mode : "dark";
  const effective = resolveEffectiveTheme(nextMode);
  if (typeof document !== "undefined") {
    document.documentElement.setAttribute("data-theme", effective);
    document.documentElement.setAttribute("data-theme-mode", nextMode);
  }
  try {
    localStorage.setItem(THEME_KEY, nextMode);
  } catch {
    // Ignore storage errors
  }
  bindSystemListener();
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent("dms:theme-changed", {
        detail: { mode: nextMode, effective }
      })
    );
  }
  return nextMode;
}

export function initTheme() {
  return applyTheme(getStoredTheme());
}

export function cycleTheme() {
  const current = getStoredTheme();
  const next =
    current === "dark" ? "light" : current === "light" ? "system" : "dark";
  return applyTheme(next);
}
