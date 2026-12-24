import React from "react";
import { AlertTriangle, CheckCircle2, Siren, Trash2, X } from "lucide-react";

const STYLES = {
  CRITICAL:
    "border-rose-500/70 bg-gradient-to-r from-rose-950/90 to-rose-900/50 text-rose-50",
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
      <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3.5 py-2 text-xs text-emerald-200 backdrop-blur-sm">
        <div className="flex items-center gap-2">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
          <span className="font-medium">
            All systems nominal — no active safety alerts.
          </span>
        </div>
        <span className="hidden text-[10px] uppercase tracking-wider text-emerald-300/70 sm:inline">
          Real-Time Guard
        </span>
      </div>
    );
  }

  return (
    <div className="space-y-1.5">
      <div className="max-h-48 space-y-1.5 overflow-y-auto pr-1">
        {alerts.map((alert, idx) => {
          const cls = STYLES[alert.severity] || STYLES.MEDIUM;
          const isCritical = alert.severity === "CRITICAL";
          return (
            <div
              key={`${alert.incident_id || idx}-${alert.category}`}
              className={`rounded-xl border px-3 py-2 backdrop-blur-md transition ${cls}`}
            >
              <div className="flex items-center justify-between gap-2.5">
                <div className="flex min-w-0 items-center gap-2.5">
                  <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-black/25">
                    {isCritical ? (
                      <Siren className="h-3.5 w-3.5 animate-pulse text-rose-300" />
                    ) : (
                      <AlertTriangle className="h-3.5 w-3.5 text-amber-300" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded bg-black/35 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider">
                        {alert.severity}
                      </span>
                      <span className="text-[10px] font-semibold uppercase tracking-wide opacity-80">
                        {String(alert.category || "").replace("_", " ")}
                      </span>
                      <span className="truncate text-xs font-semibold">
                        {alert.summary}
                      </span>
                    </div>
                    {alert.disclaimer && (
                      <p className="truncate text-[10px] opacity-75">
                        {alert.disclaimer}
                      </p>
                    )}
                  </div>
                </div>
                {onDismiss && (
                  <button
                    type="button"
                    onClick={() => onDismiss(idx)}
                    className="shrink-0 rounded-md p-1 opacity-70 transition hover:bg-black/25 hover:opacity-100"
                    aria-label="Dismiss alert"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Clear option placed directly under the alert messages */}
      {onClearAll && (
        <div className="flex items-center justify-between px-1 pt-0.5">
          <span className="text-[11px] text-slate-400">
            {alerts.length} active {alerts.length === 1 ? "alert" : "alerts"}
          </span>
          <button
            type="button"
            onClick={onClearAll}
            className="inline-flex items-center gap-1.5 rounded-lg border border-cockpit-700 bg-cockpit-900/80 px-2.5 py-1 text-[11px] font-semibold text-slate-200 transition hover:border-rose-500/40 hover:bg-rose-500/15 hover:text-rose-200"
          >
            <Trash2 className="h-3 w-3" />
            {alerts.length > 1 ? `Clear All (${alerts.length})` : "Clear"}
          </button>
        </div>
      )}
    </div>
  );
}
