const STORAGE_KEY = "dms_preferences_v1";

export const DEFAULT_PREFERENCES = {
  // Camera
  mirrored: true,
  frameIntervalMs: 160, // 140 (fast) | 180 (balanced) | 300 (battery saver)
  jpegQuality: 0.72,    // 0.55 | 0.72 | 0.85

  // Audio, Voice & Popups
  audioEnabled: true,
  voiceEnabled: true,
  volume: 0.8,
  popupsEnabled: true,
  osPopups: false
};

export function loadPreferences() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PREFERENCES };
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_PREFERENCES,
      ...(parsed && typeof parsed === "object" ? parsed : {})
    };
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

export function savePreferences(partial) {
  const merged = { ...loadPreferences(), ...partial };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
    window.dispatchEvent(
      new CustomEvent("dms:prefs-updated", { detail: merged })
    );
  } catch {
    // Ignore storage quota errors
  }
  return merged;
}

export function resetPreferences() {
  try {
    localStorage.removeItem(STORAGE_KEY);
    window.dispatchEvent(
      new CustomEvent("dms:prefs-updated", { detail: { ...DEFAULT_PREFERENCES } })
    );
  } catch {
    // Ignore storage errors
  }
  return { ...DEFAULT_PREFERENCES };
}
