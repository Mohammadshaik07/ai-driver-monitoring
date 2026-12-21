import React from "react";
import { AlertTriangle, CheckCircle2, Siren, X } from "lucide-react";

const STYLES = {
  CRITICAL:
    "border-rose-500/70 bg-gradient-to-r from-rose-950/90 to-rose-900/50 text-rose-50 shadow-glow-rose",
  HIGH:
    "border-orange-500/70 bg-gradient-to-r from-orange-950/85 to-orange-900/40 text-orange-50",
  MEDIUM:
    "border-amber-500/60 bg-gradient-to-r from-amber-950/80 to-amber-900/35 text-amber-50",
  LOW:
    "border-teal-500/50 bg-gradient-to-r from-teal-950/70 to-teal-900/30 text-teal-50"
};

export default function AlertBanner({ alerts = [], onDismiss, onClearAll }) {
  if (!alerts.length) {
    return (
      <div className="flex items-center justify-between gap-2 rounded-2xl border border-emerald-500/25 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200 backdrop-blur-sm">
        <div className="flex items-center gap-2.5">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
          <span className="font-medium">
            All systems nominal — no active safety alerts.
          </span>
        </div>
        <span className="hidden text-[11px] uppercase tracking-wider text-emerald-300/70 sm:inline">
          Real-Time Guard
        </span>
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      {alerts.length > 1 && onClearAll && (
        <div className="flex justify-end">
          <button
            onClick={onClearAll}
            className="text-[11px] font-medium text-slate-400 underline-offset-2 hover:text-white hover:underline"
          >
            Dismiss all ({alerts.length})
          </button>
        </div>
      )}
      {alerts.map((alert, idx) => {
        const cls = STYLES[alert.severity] || STYLES.MEDIUM;
        const isCritical = alert.severity === "CRITICAL";
        return (
          <div
            key={`${alert.incident_id || idx}-${alert.category}`}
            className={`rounded-2xl border px-4 py-3.5 backdrop-blur-md transition ${cls} ${
              isCritical ? "animate-pulse" : ""
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-black/25">
                  {isCritical ? (
                    <Siren className="h-5 w-5 text-rose-300" />
                  ) : (
                    <AlertTriangle className="h-5 w-5 text-amber-300" />
                  )}
                </div>
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md bg-black/35 px-2 py-0.5 text-[10px] font-bold uppercase tracking-widest">
                      {alert.severity}
                    </span>
                    <span className="text-xs font-semibold uppercase tracking-wide opacity-90">
                      {String(alert.category || "").replace("_", " ")}
                    </span>
                  </div>
                  <p className="text-sm font-semibold">{alert.summary}</p>
                  {alert.disclaimer && (
                    <p className="text-xs opacity-80">{alert.disclaimer}</p>
                  )}
                </div>
              </div>
              {onDismiss && (
                <button
                  onClick={() => onDismiss(idx)}
                  className="rounded-lg p-1.5 opacity-70 transition hover:bg-black/25 hover:opacity-100"
                  aria-label="Dismiss alert"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
