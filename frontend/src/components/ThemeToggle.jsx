import React, { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";
import { getStoredTheme, toggleTheme } from "../services/theme";

export default function ThemeToggle({ className = "" }) {
  const [theme, setTheme] = useState(() => getStoredTheme());

  useEffect(() => {
    const onChange = (e) => {
      setTheme(e.detail === "light" ? "light" : "dark");
    };
    window.addEventListener("dms:theme-changed", onChange);
    return () => window.removeEventListener("dms:theme-changed", onChange);
  }, []);

  const isLight = theme === "light";

  return (
    <button
      type="button"
      onClick={() => setTheme(toggleTheme())}
      aria-label={isLight ? "Switch to dark theme" : "Switch to light theme"}
      title={isLight ? "Switch to Dark theme" : "Switch to Light theme"}
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-xs font-semibold transition duration-150 ${
        isLight
          ? "border-amber-400/70 bg-amber-50 text-amber-800 shadow-sm hover:bg-amber-100"
          : "border-cockpit-600 bg-cockpit-900/90 text-slate-200 hover:border-teal-400/60 hover:text-white"
      } ${className}`}
    >
      <Sun
        className={`h-3.5 w-3.5 transition ${
          isLight ? "scale-110 text-amber-500" : "text-slate-500"
        }`}
      />
      <span className="hidden sm:inline">{isLight ? "Light" : "Dark"}</span>
      <Moon
        className={`h-3.5 w-3.5 transition ${
          !isLight ? "scale-110 text-teal-400" : "text-slate-400"
        }`}
      />
    </button>
  );
}
