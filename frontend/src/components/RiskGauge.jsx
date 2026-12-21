import React from "react";

const SEVERITY_CONFIG = {
  NORMAL: {
    stroke: "#10b981",
    glow: "rgba(16,185,129,0.45)",
    badge: "bg-emerald-500/15 text-emerald-300 border-emerald-500/40",
    label: "Driver Alert"
  },
  LOW: {
    stroke: "#2dd4bf",
    glow: "rgba(45,212,191,0.45)",
    badge: "bg-teal-500/15 text-teal-400 border-teal-400/40",
    label: "Minor Fatigue Cue"
  },
  MEDIUM: {
    stroke: "#f59e0b",
    glow: "rgba(245,158,11,0.5)",
    badge: "bg-amber-500/15 text-amber-300 border-amber-500/40",
    label: "Stay Focused"
  },
  HIGH: {
    stroke: "#f97316",
    glow: "rgba(249,115,22,0.55)",
    badge: "bg-orange-500/15 text-orange-300 border-orange-500/40",
    label: "Take a Break Now"
  },
  CRITICAL: {
    stroke: "#f43f5e",
    glow: "rgba(244,63,94,0.65)",
    badge: "bg-rose-500/20 text-rose-200 border-rose-500/50 animate-pulse",
    label: "Emergency Alert"
  }
};

function SubBar({ label, value, color }) {
  const pct = Math.max(0, Math.min(100, Number(value) || 0));
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-slate-400">{label}</span>
        <span className="font-mono font-semibold text-slate-200">
          {pct.toFixed(0)}
        </span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-cockpit-800">
        <div
          className="h-full rounded-full transition-all duration-300"
          style={{ width: `${pct}%`, backgroundColor: color }}
        />
      </div>
    </div>
  );
}

export default function RiskGauge({
  score = 0,
  severity = "NORMAL",
  drowsinessScore = 0,
  alcoholScore = 0,
  distressScore = 0
}) {
  const clamped = Math.max(0, Math.min(100, Number(score) || 0));
  const radius = 62;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (clamped / 100) * circumference;
  const cfg = SEVERITY_CONFIG[severity] || SEVERITY_CONFIG.NORMAL;

  return (
    <div className="panel p-5 space-y-4">
      <div className="flex flex-col items-center">
        <div className="relative h-40 w-40">
          <svg className="h-40 w-40 -rotate-90" viewBox="0 0 156 156">
            <defs>
              <filter id="gaugeGlow" x="-30%" y="-30%" width="160%" height="160%">
                <feGaussianBlur stdDeviation="3.5" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>
            <circle
              cx="78"
              cy="78"
              r={radius}
              fill="none"
              stroke="#142038"
              strokeWidth="12"
            />
            <circle
              cx="78"
              cy="78"
              r={radius}
              fill="none"
              stroke={cfg.stroke}
              strokeWidth="12"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              filter="url(#gaugeGlow)"
              style={{ transition: "stroke-dashoffset 280ms ease, stroke 280ms ease" }}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="metric-value text-4xl font-extrabold text-white">
              {clamped.toFixed(0)}
            </span>
            <span className="text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-400">
              Risk / 100
            </span>
          </div>
        </div>

        <div className="mt-2 flex flex-col items-center gap-1">
          <span
            className={`rounded-full border px-3.5 py-1 text-xs font-bold tracking-wider ${cfg.badge}`}
          >
            {severity}
          </span>
          <p className="text-[11px] text-slate-400">{cfg.label}</p>
        </div>
      </div>

      <div className="space-y-2.5 border-t border-cockpit-700/70 pt-3.5">
        <SubBar label="Drowsiness Risk" value={drowsinessScore} color="#2dd4bf" />
        <SubBar label="Alcohol-Risk Cues" value={alcoholScore} color="#f59e0b" />
        <SubBar label="Medical Distress" value={distressScore} color="#f43f5e" />
      </div>
    </div>
  );
}
