import React from "react";
import { ShieldAlert } from "lucide-react";

export default function DisclaimerBanner({ compact = false }) {
  return (
    <div
      className={`rounded-2xl border border-amber-500/25 bg-gradient-to-r from-amber-500/10 via-amber-500/5 to-transparent text-amber-100 backdrop-blur-sm ${
        compact ? "px-3.5 py-2.5 text-xs" : "px-4 py-3.5 text-xs sm:text-sm"
      }`}
    >
      <div className="flex items-start gap-3">
        <div className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-amber-500/15 text-amber-400">
          <ShieldAlert className="h-4 w-4" />
        </div>
        <div className="space-y-0.5">
          <p className="font-semibold text-amber-200">
            Assistive Safety &amp; Medical Disclaimer
          </p>
          <p className="leading-relaxed text-amber-100/80">
            This vision system provides <strong>non-diagnostic alerts only</strong>.
            It <strong>cannot confirm alcohol consumption / BAC</strong> and{" "}
            <strong>cannot diagnose a heart attack</strong>. Alcohol warnings denote{" "}
            <em>suspected impairment risk</em>; cardiac distress warnings denote{" "}
            <em>possible unresponsiveness / posture distress</em> requiring human
            verification and medical assessment.
          </p>
        </div>
      </div>
    </div>
  );
}
