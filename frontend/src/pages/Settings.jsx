import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Bell,
  Camera,
  CheckCircle2,
  Eye,
  RotateCcw,
  Save,
  Settings as SettingsIcon,
  ShieldCheck,
  Trash2,
  Volume2
} from "lucide-react";
import { api } from "../services/api";
import { playAlertSound, stopAllAlerts, unlockAudio } from "../services/audioAlert";
import {
  loadPreferences,
  resetPreferences,
  savePreferences
} from "../services/preferences";

function ToggleRow({ title, description, checked, onChange }) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-xl border border-cockpit-700/60 bg-cockpit-950/60 px-4 py-3">
      <div className="space-y-0.5">
        <p className="text-xs font-semibold text-white">{title}</p>
        <p className="text-[11px] text-slate-400">{description}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative h-6 w-11 shrink-0 rounded-full transition ${
          checked ? "bg-teal-500" : "bg-cockpit-700"
        }`}
      >
        <span
          className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
            checked ? "translate-x-5" : "translate-x-0"
          }`}
        />
      </button>
    </div>
  );
}

export default function Settings() {
  const [prefs, setPrefs] = useState(() => loadPreferences());
  const [baselineEar, setBaselineEar] = useState(0.28);
  const [sensitivity, setSensitivity] = useState("standard");
  const [escalation, setEscalation] = useState(null);
  const [savingCal, setSavingCal] = useState(false);
  const [resettingData, setResettingData] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [twoFAEnabled, setTwoFAEnabled] = useState(false);
  const [twoFAPending, setTwoFAPending] = useState(null); // { masked_email, delivery_mode, dev_otp_preview }
  const [twoFACode, setTwoFACode] = useState("");
  const [disablePassword, setDisablePassword] = useState("");
  const [twoFABusy, setTwoFABusy] = useState(false);

  useEffect(() => {
    Promise.all([
      api.getProfile(),
      api.getEscalationStatus().catch(() => null),
      api.me().catch(() => null)
    ])
      .then(([profile, esc, meUser]) => {
        setBaselineEar(Number(profile.baseline_ear ?? 0.28));
        setSensitivity(profile.alert_sensitivity || "standard");
        setEscalation(esc);
        if (meUser) setTwoFAEnabled(Boolean(meUser.two_factor_enabled));
      })
      .catch((err) => setError(err.message || "Failed to load settings."));
  }, []);

  const flash = (msg) => {
    setNotice(msg);
    setTimeout(() => setNotice(""), 3500);
  };

  const updatePref = (key, value) => {
    const next = savePreferences({ [key]: value });
    setPrefs(next);
    flash("Preference saved automatically.");
  };

  const handleOsPopupToggle = async (enable) => {
    if (!enable) {
      updatePref("osPopups", false);
      return;
    }
    if (typeof window === "undefined" || !("Notification" in window)) {
      setError("Desktop notifications are not supported by this browser.");
      return;
    }
    if (Notification.permission === "granted") {
      updatePref("osPopups", true);
      return;
    }
    const perm = await Notification.requestPermission().catch(() => "denied");
    if (perm === "granted") {
      updatePref("osPopups", true);
    } else {
      setError("Browser notification permission was blocked.");
      updatePref("osPopups", false);
    }
  };

  const saveCalibration = async (e) => {
    e.preventDefault();
    setSavingCal(true);
    setError("");
    try {
      await api.updateProfile({
        baseline_ear: Number(baselineEar),
        alert_sensitivity: sensitivity
      });
      flash("AI detection calibration saved to your profile.");
    } catch (err) {
      setError(err.message || "Could not save calibration.");
    } finally {
      setSavingCal(false);
    }
  };

  const handleResetPrefs = () => {
    const defaults = resetPreferences();
    setPrefs(defaults);
    flash("Local website settings restored to defaults.");
  };

  const handleResetMyData = async () => {
    if (!window.confirm("Delete all your recorded incidents, alert logs, and completed sessions? Your profile and photo stay safe.")) {
      return;
    }
    setResettingData(true);
    setError("");
    try {
      const res = await api.resetData("mine");
      flash(
        `Cleared ${res.deleted_incidents} incidents, ${res.deleted_alert_logs} alert logs, and ${res.deleted_sessions} sessions.`
      );
    } catch (err) {
      setError(err.message || "Data reset failed.");
    } finally {
      setResettingData(false);
    }
  };

  const handleRequest2FA = async () => {
    setTwoFABusy(true);
    setError("");
    try {
      const res = await api.requestEnable2FA();
      if (res.status === "already_enabled") {
        setTwoFAEnabled(true);
        return;
      }
      setTwoFAPending(res);
      setTwoFACode("");
      flash(`Verification code sent to ${res.masked_email}.`);
    } catch (err) {
      setError(err.message || "Could not send verification code.");
    } finally {
      setTwoFABusy(false);
    }
  };

  const handleConfirm2FA = async (e) => {
    e.preventDefault();
    setTwoFABusy(true);
    setError("");
    try {
      await api.confirmEnable2FA(twoFACode.trim());
      setTwoFAEnabled(true);
      setTwoFAPending(null);
      setTwoFACode("");
      flash("Two-Step Email Verification enabled for your account!");
    } catch (err) {
      setError(err.message || "Invalid verification code.");
    } finally {
      setTwoFABusy(false);
    }
  };

  const handleDisable2FA = async (e) => {
    e.preventDefault();
    setTwoFABusy(true);
    setError("");
    try {
      await api.disable2FA(disablePassword);
      setTwoFAEnabled(false);
      setDisablePassword("");
      flash("Two-Step Email Verification disabled.");
    } catch (err) {
      setError(err.message || "Could not disable 2FA.");
    } finally {
      setTwoFABusy(false);
    }
  };

  const closedThreshold = Math.max(0.16, Math.min(0.28, Number(baselineEar) * 0.78));

  return (
    <div className="mx-auto max-w-[1200px] space-y-6 px-4 py-6 sm:px-6">
      <div className="panel flex flex-wrap items-center justify-between gap-3 px-5 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-teal-400/35 bg-teal-500/15 text-teal-300 shadow-glow">
            <SettingsIcon className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-extrabold text-white">Website Settings</h1>
            <p className="text-xs text-slate-400">
              Customize AI sensitivity, camera quality, sound/voice alerts, popups, and privacy
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleResetPrefs}
          className="btn-secondary text-xs"
        >
          <RotateCcw className="h-4 w-4" />
          Restore Defaults
        </button>
      </div>

      {notice && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-200">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
          {error}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Two-Step Email Verification (2FA) */}
        <div className="panel space-y-4 p-6 lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-white">
              <ShieldCheck className="h-4 w-4 text-teal-400" />
              <h2 className="text-sm font-bold">Two-Step Email Verification (2FA)</h2>
            </div>
            <span
              className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                twoFAEnabled
                  ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                  : "border-slate-600 bg-cockpit-950 text-slate-400"
              }`}
            >
              {twoFAEnabled ? "Enabled" : "Disabled"}
            </span>
          </div>

          {!twoFAEnabled ? (
            !twoFAPending ? (
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-cockpit-700/70 bg-cockpit-950/60 p-4">
                <p className="max-w-xl text-xs text-slate-300">
                  Protect your account by requiring a 6-digit email verification code
                  each time you sign in with your password.
                </p>
                <button
                  type="button"
                  disabled={twoFABusy}
                  onClick={handleRequest2FA}
                  className="btn-primary text-xs"
                >
                  {twoFABusy ? "Sending code..." : "Enable Email 2FA"}
                </button>
              </div>
            ) : (
              <form
                onSubmit={handleConfirm2FA}
                className="space-y-3 rounded-xl border border-teal-500/35 bg-cockpit-950/70 p-4"
              >
                <p className="text-xs text-slate-200">
                  We sent a 6-digit code to{" "}
                  <strong className="text-teal-300">{twoFAPending.masked_email}</strong>.
                  Check your inbox (and Spam folder) and enter it below:
                </p>
                <div className="flex flex-wrap items-center gap-2.5">
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    placeholder="000000"
                    value={twoFACode}
                    onChange={(e) =>
                      setTwoFACode(e.target.value.replace(/\D/g, "").slice(0, 6))
                    }
                    className="input-field w-40 text-center font-mono text-base font-bold tracking-[0.35em]"
                  />
                  <button
                    type="submit"
                    disabled={twoFABusy || twoFACode.length !== 6}
                    className="btn-primary text-xs"
                  >
                    {twoFABusy ? "Verifying..." : "Confirm & Enable"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTwoFAPending(null);
                      setTwoFACode("");
                    }}
                    className="btn-secondary text-xs"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )
          ) : (
            <form
              onSubmit={handleDisable2FA}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4"
            >
              <p className="text-xs text-emerald-200">
                Email OTP verification is active on sign-in. Enter your password to disable it.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="password"
                  required
                  placeholder="Current password"
                  value={disablePassword}
                  onChange={(e) => setDisablePassword(e.target.value)}
                  className="input-field w-48 py-2 text-xs"
                />
                <button
                  type="submit"
                  disabled={twoFABusy}
                  className="btn-secondary border-rose-500/40 text-xs text-rose-300 hover:bg-rose-500/15"
                >
                  {twoFABusy ? "Disabling..." : "Disable 2FA"}
                </button>
              </div>
            </form>
          )}
        </div>

        {/* AI Detection & Calibration */}
        <form onSubmit={saveCalibration} className="panel space-y-4 p-6">
          <div className="flex items-center gap-2 text-white">
            <Eye className="h-4 w-4 text-teal-400" />
            <h2 className="text-sm font-bold">AI Detection Calibration</h2>
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between text-xs">
              <span className="text-slate-300">Baseline Open-Eye EAR</span>
              <span className="font-mono font-semibold text-teal-300">
                {Number(baselineEar).toFixed(2)}
              </span>
            </div>
            <input
              type="range"
              min="0.18"
              max="0.40"
              step="0.01"
              value={baselineEar}
              onChange={(e) => setBaselineEar(Number(e.target.value))}
              className="w-full accent-teal-400"
            />
            <p className="text-[11px] text-slate-400">
              Live eye-closed trigger threshold:{" "}
              <code className="font-mono text-teal-300">
                EAR &lt; {closedThreshold.toFixed(3)}
              </code>
            </p>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs text-slate-300">
              Alert Sensitivity Level
            </label>
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: "low", label: "Low", desc: "Fewer alerts" },
                { id: "standard", label: "Standard", desc: "Balanced" },
                { id: "high", label: "High", desc: "Strictest" }
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSensitivity(opt.id)}
                  className={`rounded-xl border px-3 py-2.5 text-center transition ${
                    sensitivity === opt.id
                      ? "border-teal-400 bg-teal-500/20 text-teal-200"
                      : "border-cockpit-700 bg-cockpit-950/70 text-slate-400 hover:border-teal-500/40"
                  }`}
                >
                  <p className="text-xs font-bold">{opt.label}</p>
                  <p className="text-[10px] opacity-75">{opt.desc}</p>
                </button>
              ))}
            </div>
          </div>

          <button type="submit" disabled={savingCal} className="btn-primary w-full text-xs">
            <Save className="h-4 w-4" />
            {savingCal ? "Saving..." : "Save Calibration to Account"}
          </button>
        </form>

        {/* Camera & Stream Preferences */}
        <div className="panel space-y-4 p-6">
          <div className="flex items-center gap-2 text-white">
            <Camera className="h-4 w-4 text-teal-400" />
            <h2 className="text-sm font-bold">Camera &amp; Stream Preferences</h2>
          </div>

          <ToggleRow
            title="Mirror Camera Preview"
            description="Flip webcam horizontally like a car rear-view mirror."
            checked={prefs.mirrored}
            onChange={(val) => updatePref("mirrored", val)}
          />

          <div className="space-y-1.5">
            <label className="block text-xs text-slate-300">
              AI Frame Sampling Speed
            </label>
            <select
              className="input-field py-2 text-xs"
              value={prefs.frameIntervalMs}
              onChange={(e) =>
                updatePref("frameIntervalMs", Number(e.target.value))
              }
            >
              <option value={140}>Fast (every 140 ms — highest responsiveness)</option>
              <option value={160}>Balanced (every 160 ms — recommended)</option>
              <option value={300}>Battery Saver (every 300 ms — lower CPU)</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs text-slate-300">
              Video Frame Quality
            </label>
            <select
              className="input-field py-2 text-xs"
              value={prefs.jpegQuality}
              onChange={(e) =>
                updatePref("jpegQuality", Number(e.target.value))
              }
            >
              <option value={0.55}>Low (55% — fastest upload)</option>
              <option value={0.72}>Standard (72% — balanced)</option>
              <option value={0.85}>High (85% — sharper night/low-light detail)</option>
            </select>
          </div>
        </div>

        {/* Sound, Voice & Popups */}
        <div className="panel space-y-4 p-6">
          <div className="flex items-center gap-2 text-white">
            <Volume2 className="h-4 w-4 text-teal-400" />
            <h2 className="text-sm font-bold">Alerts, Voice &amp; Popups</h2>
          </div>

          <ToggleRow
            title="Enable Alert Audio"
            description="Play tiered Web Audio alarms (chime, radar, klaxon, siren)."
            checked={prefs.audioEnabled}
            onChange={(val) => updatePref("audioEnabled", val)}
          />

          <ToggleRow
            title="Enable Spoken Voice Warnings"
            description="Speak safety warnings aloud using browser speech synthesis."
            checked={prefs.voiceEnabled}
            onChange={(val) => updatePref("voiceEnabled", val)}
          />

          <ToggleRow
            title="Desktop OS Popup Notifications"
            description="Show system notifications even when another tab is focused."
            checked={prefs.osPopups}
            onChange={handleOsPopupToggle}
          />

          <div className="space-y-1.5">
            <div className="flex justify-between text-xs">
              <span className="text-slate-300">Master Volume</span>
              <span className="font-mono font-semibold text-teal-300">
                {Math.round(prefs.volume * 100)}%
              </span>
            </div>
            <input
              type="range"
              min="0.1"
              max="1.0"
              step="0.05"
              value={prefs.volume}
              onChange={(e) => updatePref("volume", Number(e.target.value))}
              className="w-full accent-teal-400"
            />
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                unlockAudio();
                playAlertSound("MEDIUM", {
                  muted: false,
                  voiceEnabled: prefs.voiceEnabled,
                  volume: prefs.volume,
                  forceVoice: true
                });
              }}
              className="btn-secondary flex-1 text-xs"
            >
              <Bell className="h-3.5 w-3.5" />
              Test Alarm
            </button>
            <button
              type="button"
              onClick={() => stopAllAlerts()}
              className="btn-secondary text-xs text-rose-300"
            >
              Stop
            </button>
          </div>
        </div>

        {/* Escalation & Privacy */}
        <div className="panel space-y-4 p-6">
          <div className="flex items-center gap-2 text-white">
            <ShieldCheck className="h-4 w-4 text-teal-400" />
            <h2 className="text-sm font-bold">Escalation, Privacy &amp; Data</h2>
          </div>

          <div className="space-y-2 rounded-xl border border-cockpit-700/70 bg-cockpit-950/70 p-4 text-xs">
            <p className="font-semibold text-slate-200">
              Continuous Critical Escalation Rule
            </p>
            <p className="text-slate-400">
              Triggers SMS &amp; Email to all emergency contacts after{" "}
              <strong className="text-teal-300">
                {escalation?.critical_streak_threshold ?? 2} critical alerts
              </strong>{" "}
              within{" "}
              <strong className="text-teal-300">
                {escalation?.critical_window_s ?? 120}s
              </strong>
              .
            </p>
            <div className="flex flex-wrap gap-3 pt-1 text-[11px]">
              <span className="text-slate-400">
                SMS:{" "}
                <strong className="text-slate-200">
                  {escalation?.channels?.sms || "checking..."}
                </strong>
              </span>
              <span className="text-slate-400">
                Email:{" "}
                <strong className="text-slate-200">
                  {escalation?.channels?.email || "checking..."}
                </strong>
              </span>
            </div>
            <Link
              to="/profile"
              className="inline-block pt-1 font-semibold text-teal-400 hover:text-teal-300"
            >
              Manage Emergency Contacts &rarr;
            </Link>
          </div>

          <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-3.5 text-[11px] leading-relaxed text-emerald-200">
            <strong>Privacy-by-design active:</strong> Webcam video is processed
            strictly in memory and immediately discarded (<code>STORE_RAW_VIDEO=false</code>).
          </div>

          <button
            type="button"
            disabled={resettingData}
            onClick={handleResetMyData}
            className="btn-secondary w-full border-rose-500/35 text-xs text-rose-300 hover:border-rose-500/60 hover:bg-rose-500/15"
          >
            <Trash2 className="h-4 w-4" />
            {resettingData ? "Resetting..." : "Reset My Monitoring Data"}
          </button>
        </div>
      </div>
    </div>
  );
}
