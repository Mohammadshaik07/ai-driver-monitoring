import React, { useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  Eye,
  HeartPulse,
  Moon,
  ShieldCheck,
  Wine
} from "lucide-react";

const PRECAUTION_GROUPS = [
  {
    title: "Fatigue & Drowsiness",
    icon: Eye,
    accent: "text-teal-400 border-teal-500/30 bg-teal-500/10",
    dot: "bg-teal-400",
    tips: [
      "Get 7–8 hours of sleep before long journeys.",
      "Take a 15-minute break every 2 hours or 160 km.",
      "Pull over safely to rest if you yawn repeatedly or feel heavy eyelids."
    ]
  },
  {
    title: "Alcohol & Focus",
    icon: Wine,
    accent: "text-amber-300 border-amber-500/30 bg-amber-500/10",
    dot: "bg-amber-400",
    tips: [
      "Never drive after consuming alcohol or drowsy medication.",
      "Use a cab, rideshare, or designated driver if impaired.",
      "Keep both hands on the wheel and avoid mobile distractions."
    ]
  },
  {
    title: "Medical Distress",
    icon: HeartPulse,
    accent: "text-rose-300 border-rose-500/30 bg-rose-500/10",
    dot: "bg-rose-400",
    tips: [
      "Turn on hazard lights and pull over safely if you feel dizzy or unwell.",
      "Call emergency services (112 / 108 / 911) immediately if symptoms persist.",
      "Keep your emergency contact details updated in Profile."
    ]
  },
  {
    title: "Night & Low Light",
    icon: Moon,
    accent: "text-sky-300 border-sky-500/30 bg-sky-500/10",
    dot: "bg-sky-400",
    tips: [
      "Keep the windshield, headlights, and cabin camera lens clean.",
      "Slow down in dark, foggy, or rainy conditions and keep extra distance.",
      "Avoid staring directly into oncoming high-beam headlights."
    ]
  }
];

export default function SafetyPrecautions() {
  const [expanded, setExpanded] = useState(true);

  return (
    <div className="panel overflow-hidden">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="flex w-full items-center justify-between gap-3 px-5 py-3.5 text-left transition hover:bg-cockpit-800/40"
      >
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-teal-400/35 bg-teal-500/15 text-teal-400">
            <ShieldCheck className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-100">
              Driving Precaution Measures &amp; Safety Notes
            </h3>
            <p className="text-[11px] text-slate-400">
              Essential reminders to stay alert, sober, and safe on the road
            </p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full border border-cockpit-600 bg-cockpit-950/80 px-2.5 py-1 text-[10px] font-semibold text-slate-300">
          {expanded ? (
            <>
              Hide <ChevronUp className="h-3.5 w-3.5" />
            </>
          ) : (
            <>
              Show <ChevronDown className="h-3.5 w-3.5" />
            </>
          )}
        </span>
      </button>

      {expanded && (
        <div className="grid gap-3 border-t border-cockpit-700/70 p-4 sm:grid-cols-2 xl:grid-cols-4">
          {PRECAUTION_GROUPS.map((group) => {
            const Icon = group.icon;
            return (
              <div
                key={group.title}
                className="rounded-xl border border-cockpit-700/70 bg-cockpit-950/70 p-3.5 space-y-2.5"
              >
                <div className="flex items-center gap-2">
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border ${group.accent}`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                  </span>
                  <h4 className="text-xs font-bold text-white">{group.title}</h4>
                </div>
                <ul className="space-y-1.5 text-[11px] leading-relaxed text-slate-300">
                  {group.tips.map((tip) => (
                    <li key={tip} className="flex items-start gap-2">
                      <span
                        className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${group.dot}`}
                      />
                      <span>{tip}</span>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
