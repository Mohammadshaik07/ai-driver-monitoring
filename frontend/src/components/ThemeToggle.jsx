import React, { useEffect, useState } from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { cycleTheme, getStoredTheme, resolveEffectiveTheme } from "../services/theme";

const MODE_META = {
  light: {
    label: "Light",
    nextLabel: "System",
    Icon: Sun,
    btnClass:
      "border-amber-400/75 bg-amber-50 text-amber-800 shadow-sm hover:bg-amber-100",
    iconClass: "text-amber-500"
  },
  dark: {
    label: "Dark",
    nextLabel: "Light",
    Icon: Moon,
    btnClass:
      "border-cockpit-600 bg-cockpit-900/90 text-slate-100 hover:border-teal-400/60 hover:text-white",
    iconClass: "text-teal-400"
  },
  system: {
    label: "System",
    nextLabel: "Dark",
    Icon: Monitor,
    btnClass:
      "border-sky-400/60 bg-sky-500/15 text-sky-300 hover:border-sky-400 hover:bg-sky-500/20",
    iconClass: "text-sky-400"
  }
};

export default function ThemeToggle({ className = "" }) {
  const [mode, setMode] = useState(() => getStoredTheme());
  const [effective, setEffective] = useState(() =>
    resolveEffectiveTheme(getStoredTheme())
  );

  useEffect(() => {
    const onChange = (e) => {
      const detail = e.detail;
      if (detail && typeof detail === "object") {
        setMode(detail.mode);
        setEffective(detail.effective);
      }
    };
    window.addEventListener("dms:theme-changed", onChange);
    return () => window.removeEventListener("dms:theme-changed", onChange);
  }, []);

  const meta = MODE_META[mode] || MODE_META.dark;
  const { Icon } = meta;
  const systemLightClass =
    mode === "system" && effective === "light"
      ? "border-sky-500/50 bg-sky-50 text-sky-800 hover:bg-sky-100"
      : meta.btnClass;

  return (
    <button
      type="button"
      onClick={() => {
        const nextMode = cycleTheme();
        setMode(nextMode);
        setEffective(resolveEffectiveTheme(nextMode));
      }}
      aria-label={`Theme: ${meta.label}. Click to switch to ${meta.nextLabel}`}
      title={`Theme: ${meta.label}${mode === "system" ? ` (${effective})` : ""} — click to switch to ${meta.nextLabel}`}
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition duration-150 ${systemLightClass} ${className}`}
    >
      <Icon className={`h-3.5 w-3.5 shrink-0 ${mode === "system" && effective === "light" ? "text-sky-600" : meta.iconClass}`} />
      <span className="hidden sm:inline">{meta.label}</span>
    </button>
  );
}
