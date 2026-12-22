import React, { useEffect } from "react";
import { AlertTriangle, Check, Info, Siren, VolumeX, X } from "lucide-react";

const POPUP_STYLES = {
  CRITICAL: {
    border: "border-rose-500/80",
    bg: "from-rose-950/95 via-cockpit-950/95 to-rose-900/90",
    badge: "bg-rose-500 text-white",
    bar: "bg-rose-500",
    iconColor: "text-rose-400",
    glow: "shadow-[0_12px_40px_-6px_rgba(244,63,94,0.55)]",
    autoMs: 0 // Stays pinned until dismissed/acknowledged
  },
  HIGH: {
    border: "border-orange-500/75",
    bg: "from-orange-950/95 via-cockpit-950/95 to-orange-900/85",
    badge: "bg-orange-500 text-white",
    bar: "bg-orange-400",
    iconColor: "text-orange-300",
    glow: "shadow-[0_12px_36px_-6px_rgba(249,115,22,0.45)]",
    autoMs: 10000
  },
  MEDIUM: {
    border: "border-amber-500/70",
    bg: "from-amber-950/95 via-cockpit-950/95 to-amber-900/85",
    badge: "bg-amber-400 text-slate-950",
    bar: "bg-amber-400",
    iconColor: "text-amber-300",
    glow: "shadow-[0_12px_32px_-6px_rgba(245,158,11,0.4)]",
    autoMs: 7500
  },
  LOW: {
    border: "border-teal-400/60",
    bg: "from-cockpit-900/95 via-cockpit-950/95 to-teal-950/90",
    badge: "bg-teal-400 text-cockpit-950",
    bar: "bg-teal-400",
    iconColor: "text-teal-300",
    glow: "shadow-[0_12px_28px_-6px_rgba(45,212,191,0.35)]",
    autoMs: 5500
  }
};

function PopupItem({ popup, onDismiss, onAcknowledge, onMute }) {
  const sev = String(popup.severity || "MEDIUM").toUpperCase();
  const style = POPUP_STYLES[sev] || POPUP_STYLES.MEDIUM;

  useEffect(() => {
    if (!style.autoMs) return undefined;
    const timer = setTimeout(() => onDismiss?.(popup._popupId), style.autoMs);
    return () => clearTimeout(timer);
  }, [popup._popupId, style.autoMs, onDismiss]);

  const Icon = sev === "CRITICAL" ? Siren : sev === "LOW" ? Info : AlertTriangle;

  return (
    <div
      role="alert"
      className={`animate-popup-in pointer-events-auto relative overflow-hidden rounded-2xl border bg-gradient-to-br backdrop-blur-xl ${style.border} ${style.bg} ${style.glow}`}
    >
      <div className="p-4 space-y-2.5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-black/35">
              <Icon className={`h-4 w-4 ${style.iconColor} ${sev === "CRITICAL" ? "animate-pulse" : ""}`} />
            </div>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider ${style.badge}`}>
                  {sev}
                </span>
                <span className="text-[11px] font-bold uppercase tracking-wide text-slate-200">
                  {String(popup.category || "alert").replace("_", " ")}
                </span>
              </div>
              <p className="text-sm font-bold leading-snug text-white">
                {popup.summary}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onDismiss?.(popup._popupId)}
            className="rounded-lg p-1 text-slate-300/75 transition hover:bg-white/10 hover:text-white"
            aria-label="Close popup"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {popup.disclaimer && (
          <p className="rounded-lg bg-black/30 px-2.5 py-1.5 text-[10px] leading-relaxed text-slate-200/85">
            {popup.disclaimer}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
          <span className="font-mono text-[10px] text-slate-300/80">
            {popup.timeLabel || new Date().toLocaleTimeString()}
          </span>

          <div className="flex items-center gap-1.5">
            {onMute && (sev === "HIGH" || sev === "CRITICAL") && (
              <button
                type="button"
                onClick={() => onMute()}
                className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-black/30 px-2.5 py-1 text-[10px] font-semibold text-slate-200 transition hover:bg-white/15"
              >
                <VolumeX className="h-3 w-3" />
                Stop Sound
              </button>
            )}
            {popup.incident_id && onAcknowledge && (
              <button
                type="button"
                onClick={() => onAcknowledge(popup)}
                className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/90 px-2.5 py-1 text-[10px] font-bold text-slate-950 transition hover:bg-emerald-400"
              >
                <Check className="h-3 w-3" />
                Acknowledge
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Auto-dismiss countdown progress bar */}
      {style.autoMs > 0 ? (
        <div className="h-1 w-full bg-black/30">
          <div
            className={`h-full ${style.bar}`}
            style={{
              animation: `popup-shrink ${style.autoMs}ms linear forwards`
            }}
          />
        </div>
      ) : (
        <div className="h-1 w-full animate-pulse bg-rose-500" />
      )}
    </div>
  );
}

/**
 * Fixed floating popup toast container rendered above the entire viewport.
 */
export default function AlertPopup({
  popups = [],
  onDismiss,
  onAcknowledge,
  onMute
}) {
  if (!popups.length) return null;

  return (
    <div
      className="pointer-events-none fixed right-4 top-20 z-[60] flex w-[min(92vw,390px)] flex-col gap-3"
      aria-live="assertive"
    >
      {popups.map((popup) => (
        <PopupItem
          key={popup._popupId}
          popup={popup}
          onDismiss={onDismiss}
          onAcknowledge={onAcknowledge}
          onMute={onMute}
        />
      ))}
    </div>
  );
}
