import React, { useEffect } from "react";
import { AlertTriangle, BellOff, Check, Info, Siren, Trash2, VolumeX, X } from "lucide-react";

const POPUP_STYLES = {
  CRITICAL: {
    border: "border-rose-500/80",
    bg: "from-rose-950/95 via-cockpit-950/95 to-rose-900/90",
    badge: "bg-rose-500 text-white",
    bar: "bg-rose-500",
    iconColor: "text-rose-400",
    glow: "shadow-[0_8px_24px_-6px_rgba(244,63,94,0.45)]",
    autoMs: 12000 // Auto-dismisses after 12s so it never blocks the screen
  },
  HIGH: {
    border: "border-orange-500/75",
    bg: "from-orange-950/95 via-cockpit-950/95 to-orange-900/85",
    badge: "bg-orange-500 text-white",
    bar: "bg-orange-400",
    iconColor: "text-orange-300",
    glow: "shadow-[0_8px_22px_-6px_rgba(249,115,22,0.38)]",
    autoMs: 7000
  },
  MEDIUM: {
    border: "border-amber-500/70",
    bg: "from-amber-950/95 via-cockpit-950/95 to-amber-900/85",
    badge: "bg-amber-400 text-slate-950",
    bar: "bg-amber-400",
    iconColor: "text-amber-300",
    glow: "shadow-[0_8px_20px_-6px_rgba(245,158,11,0.32)]",
    autoMs: 5000
  },
  LOW: {
    border: "border-teal-400/60",
    bg: "from-cockpit-900/95 via-cockpit-950/95 to-teal-950/90",
    badge: "bg-teal-400 text-cockpit-950",
    bar: "bg-teal-400",
    iconColor: "text-teal-300",
    glow: "shadow-[0_8px_18px_-6px_rgba(45,212,191,0.28)]",
    autoMs: 4000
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
      className={`keep-dark animate-popup-in pointer-events-auto relative overflow-hidden rounded-xl border bg-gradient-to-br backdrop-blur-xl ${style.border} ${style.bg} ${style.glow}`}
    >
      <div className="space-y-2 p-3">
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-start gap-2">
            <div className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-black/35">
              <Icon className={`h-3.5 w-3.5 ${style.iconColor} ${sev === "CRITICAL" ? "animate-pulse" : ""}`} />
            </div>
            <div className="min-w-0 space-y-0.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className={`rounded px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wider ${style.badge}`}>
                  {sev}
                </span>
                <span className="text-[10px] font-bold uppercase tracking-wide text-slate-200">
                  {String(popup.category || "alert").replace("_", " ")}
                </span>
              </div>
              <p className="text-xs font-bold leading-snug text-white">
                {popup.summary}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onDismiss?.(popup._popupId)}
            className="shrink-0 rounded p-0.5 text-slate-300/75 transition hover:bg-white/10 hover:text-white"
            aria-label="Close popup"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        {popup.escalated && (
          <div
            className={`rounded-md border px-2 py-1 text-[10px] font-bold ${
              popup.escalation_status === "sent"
                ? "border-emerald-400/50 bg-emerald-500/20 text-emerald-200"
                : "border-amber-400/50 bg-amber-500/20 text-amber-200"
            }`}
          >
            {popup.escalation_status === "sent"
              ? `Contacts notified (SMS/Email) • x${popup.critical_streak}`
              : `Escalation logged (dry-run) • x${popup.critical_streak}`}
          </div>
        )}

        {popup.disclaimer && (
          <p className="line-clamp-2 rounded bg-black/30 px-2 py-1 text-[9.5px] leading-snug text-slate-200/80">
            {popup.disclaimer}
          </p>
        )}

        <div className="flex items-center justify-between gap-2 pt-0.5">
          <span className="font-mono text-[9.5px] text-slate-300/75">
            {popup.timeLabel || new Date().toLocaleTimeString()}
          </span>

          <div className="flex items-center gap-1">
            {onMute && (sev === "HIGH" || sev === "CRITICAL") && (
              <button
                type="button"
                onClick={() => onMute()}
                className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-black/30 px-2 py-0.5 text-[9.5px] font-semibold text-slate-200 transition hover:bg-white/15"
              >
                <VolumeX className="h-2.5 w-2.5" />
                Mute
              </button>
            )}
            {popup.incident_id && onAcknowledge && (
              <button
                type="button"
                onClick={() => onAcknowledge(popup)}
                className="inline-flex items-center gap-1 rounded-md bg-emerald-500/90 px-2 py-0.5 text-[9.5px] font-bold text-slate-950 transition hover:bg-emerald-400"
              >
                <Check className="h-2.5 w-2.5" />
                Ack
              </button>
            )}
            <button
              type="button"
              onClick={() => onDismiss?.(popup._popupId)}
              className="rounded-md border border-white/15 bg-black/30 px-2 py-0.5 text-[9.5px] font-semibold text-slate-200 transition hover:bg-white/15"
            >
              Clear
            </button>
          </div>
        </div>
      </div>

      {/* Auto-dismiss countdown progress bar */}
      {style.autoMs > 0 ? (
        <div className="h-0.5 w-full bg-black/30">
          <div
            className={`h-full ${style.bar}`}
            style={{
              animation: `popup-shrink ${style.autoMs}ms linear forwards`
            }}
          />
        </div>
      ) : (
        <div className="h-0.5 w-full animate-pulse bg-rose-500" />
      )}
    </div>
  );
}

/**
 * Compact floating popup toast container rendered above the viewport.
 */
export default function AlertPopup({
  popups = [],
  onDismiss,
  onClearAll,
  onAcknowledge,
  onMute,
  onDisablePopups
}) {
  if (!popups.length) return null;

  return (
    <div
      className="pointer-events-none fixed bottom-4 right-4 z-[60] flex w-[min(88vw,285px)] flex-col-reverse gap-1.5"
      aria-live="assertive"
    >
      {popups.slice(0, 2).map((popup) => (
        <PopupItem
          key={popup._popupId}
          popup={popup}
          onDismiss={onDismiss}
          onAcknowledge={onAcknowledge}
          onMute={onMute}
        />
      ))}

      {/* Quick actions under the compact bottom-right popup stack */}
      <div className="pointer-events-auto flex items-center justify-end gap-1.5">
        {onDisablePopups && (
          <button
            type="button"
            onClick={onDisablePopups}
            className="inline-flex items-center gap-1 rounded-lg border border-cockpit-700 bg-cockpit-950/95 px-2.5 py-1 text-[10px] font-semibold text-slate-300 shadow-lg backdrop-blur transition hover:border-amber-400/50 hover:text-amber-200"
            title="Hide floating popup notifications (inline alert banner remains active)"
          >
            <BellOff className="h-3 w-3" />
            Disable Popups
          </button>
        )}
        {onClearAll && popups.length > 1 && (
          <button
            type="button"
            onClick={onClearAll}
            className="inline-flex items-center gap-1 rounded-lg border border-cockpit-700 bg-cockpit-950/95 px-2.5 py-1 text-[10px] font-semibold text-slate-200 shadow-lg backdrop-blur transition hover:border-rose-500/50 hover:text-rose-200"
          >
            <Trash2 className="h-3 w-3" />
            Clear All ({popups.length})
          </button>
        )}
      </div>
    </div>
  );
}
