import React, { useEffect, useState } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import {
  Activity,
  History,
  LogOut,
  Settings,
  ShieldCheck,
  UserCog,
  Video
} from "lucide-react";
import { api, clearAuthSession } from "../services/api";
import ThemeToggle from "./ThemeToggle";

export default function Navbar({ user, onLogout }) {
  const navigate = useNavigate();
  const [apiOnline, setApiOnline] = useState(null);
  const [avatarUrl, setAvatarUrl] = useState("");

  useEffect(() => {
    let cancelled = false;
    api
      .getProfile()
      .then((p) => {
        if (!cancelled) setAvatarUrl(p.avatar_url || "");
      })
      .catch(() => {});

    const onAvatar = (e) => {
      setAvatarUrl(e.detail?.avatarUrl || "");
    };
    window.addEventListener("dms:avatar-updated", onAvatar);
    return () => {
      cancelled = true;
      window.removeEventListener("dms:avatar-updated", onAvatar);
    };
  }, [user?.id]);

  useEffect(() => {
    let cancelled = false;
    const check = () => {
      api
        .health()
        .then(() => {
          if (!cancelled) setApiOnline(true);
        })
        .catch(() => {
          if (!cancelled) setApiOnline(false);
        });
    };
    check();
    const id = setInterval(check, 15000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, []);

  const handleLogout = () => {
    clearAuthSession();
    onLogout?.();
    navigate("/login");
  };

  const linkClass = ({ isActive }) =>
    `inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-medium transition duration-150 ${
      isActive
        ? "bg-teal-500/20 text-teal-400 border border-teal-400/40 shadow-sm"
        : "text-slate-300 hover:bg-cockpit-800/80 hover:text-white border border-transparent"
    }`;

  return (
    <header className="sticky top-0 z-40 border-b border-cockpit-700/70 bg-cockpit-950/80 backdrop-blur-xl">
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-3">
          <div className="relative flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-teal-400 to-teal-600 text-cockpit-950 shadow-glow">
            <Activity className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <p className="text-sm font-extrabold tracking-wide text-white">
                AI Driver Monitoring
              </p>
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
                  apiOnline === true
                    ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                    : apiOnline === false
                    ? "border-rose-500/40 bg-rose-500/10 text-rose-300"
                    : "border-slate-600/50 bg-slate-800/60 text-slate-400"
                }`}
                title="FastAPI Backend Status"
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    apiOnline === true
                      ? "bg-emerald-400 animate-pulse"
                      : apiOnline === false
                      ? "bg-rose-400"
                      : "bg-slate-400"
                  }`}
                />
                {apiOnline === true
                  ? "API Live"
                  : apiOnline === false
                  ? "API Offline"
                  : "Checking"}
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              AI Video Safety Suite &bull; MediaPipe + YOLO
            </p>
          </div>
        </div>

        <nav className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-cockpit-700/60 bg-cockpit-900/70 p-1">
          <NavLink to="/monitor" className={linkClass}>
            <Video className="h-4 w-4" />
            <span>Monitor</span>
          </NavLink>
          <NavLink to="/history" className={linkClass}>
            <History className="h-4 w-4" />
            <span>History</span>
          </NavLink>
          <NavLink to="/profile" className={linkClass}>
            <UserCog className="h-4 w-4" />
            <span>Profile</span>
          </NavLink>
          <NavLink to="/settings" className={linkClass}>
            <Settings className="h-4 w-4" />
            <span>Settings</span>
          </NavLink>
          {user?.role === "admin" && (
            <NavLink to="/admin" className={linkClass}>
              <ShieldCheck className="h-4 w-4" />
              <span>Admin</span>
            </NavLink>
          )}
        </nav>

        <div className="flex items-center gap-2.5">
          <ThemeToggle />
          <NavLink
            to="/profile"
            className="hidden items-center gap-2.5 rounded-xl px-2 py-1 transition hover:bg-cockpit-800/70 sm:flex"
            title="Open Driver Profile"
          >
            {avatarUrl ? (
              <img
                src={api.resolveAssetUrl(avatarUrl)}
                alt={user?.full_name || "Driver"}
                className="h-8 w-8 rounded-full border border-teal-400/60 object-cover"
              />
            ) : (
              <div className="flex h-8 w-8 items-center justify-center rounded-full border border-teal-400/40 bg-teal-500/20 text-[11px] font-bold text-teal-400">
                {(user?.full_name || "D")
                  .split(/\s+/)
                  .slice(0, 2)
                  .map((p) => p[0]?.toUpperCase() || "")
                  .join("")}
              </div>
            )}
            <div className="text-right">
              <p className="text-xs font-semibold text-slate-100">
                {user?.full_name || "Driver"}
              </p>
              <p className="text-[10px] font-semibold uppercase tracking-widest text-teal-400">
                {user?.role || "driver"}
              </p>
            </div>
          </NavLink>
          <button
            onClick={handleLogout}
            className="btn-secondary px-3 py-2 text-xs"
            title="Sign out"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Logout</span>
          </button>
        </div>
      </div>
    </header>
  );
}
