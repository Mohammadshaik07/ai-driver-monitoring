import React, { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  Activity,
  Bell,
  BellOff,
  Clock,
  Compass,
  Eye,
  FlipHorizontal2,
  HeartPulse,
  Mic,
  MicOff,
  Play,
  ShieldAlert,
  Square,
  User,
  Volume2,
  VolumeX,
  Wine
} from "lucide-react";
import AlertBanner from "../components/AlertBanner";
import AlertPopup from "../components/AlertPopup";
import { LiveTelemetryChart } from "../components/Charts";
import DisclaimerBanner from "../components/DisclaimerBanner";
import Driver3DAvatar from "../components/Driver3DAvatar";
import RiskGauge from "../components/RiskGauge";
import SafetyPrecautions from "../components/SafetyPrecautions";
import VideoFeed from "../components/VideoFeed";
import { api } from "../services/api";
import {
  playAlertSound,
  stopAllAlerts,
  unlockAudio
} from "../services/audioAlert";
import { loadPreferences, savePreferences } from "../services/preferences";
import { MonitorSocketClient } from "../services/ws";

function StatusPill({ label, active, note }) {
  return (
    <div
      className={`rounded-xl border px-3 py-2.5 text-xs ${
        active
          ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-200"
          : "border-amber-500/35 bg-amber-500/10 text-amber-200"
      }`}
      title={note || ""}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-semibold">{label}</span>
        <span
          className={`rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider ${
            active ? "bg-emerald-500/20 text-emerald-300" : "bg-amber-500/20 text-amber-300"
          }`}
        >
          {active ? "Active" : "Offline"}
        </span>
      </div>
      {note && <p className="mt-1 text-[10px] leading-snug opacity-75">{note}</p>}
    </div>
  );
}

function MeterRow({ label, valueText, pct, color }) {
  const clamped = Math.max(0, Math.min(100, Number(pct) || 0));
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-xs">
        <span className="text-slate-400">{label}</span>
        <span className="metric-value font-semibold text-white">{valueText}</span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-cockpit-800">
        <div
          className="h-full rounded-full transition-all duration-200"
          style={{ width: `${clamped}%`, backgroundColor: color }}
        />
      </div>
    </div>
  );
}

function HeadPoseCompass({ yaw = 0, pitch = 0, roll = 0, available = false }) {
  const clamp = (v, max) => Math.max(-max, Math.min(max, Number(v) || 0));
  const dotX = 50 - clamp(yaw, 35) * 0.95; // mirror-friendly left/right
  const dotY = 50 + clamp(pitch, 35) * 0.95;
  return (
    <div className="panel p-4 space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-slate-200">
          <Compass className="h-4 w-4 text-teal-400" />
          <h3 className="text-xs font-bold uppercase tracking-wider">Head Pose Orientation</h3>
        </div>
        <span className="text-[10px] text-slate-400">
          {available ? "Live" : "Standby"}
        </span>
      </div>

      <div className="flex items-center gap-4">
        <div className="relative h-24 w-24 shrink-0 rounded-full border border-cockpit-600 bg-cockpit-950/90">
          {/* Crosshairs */}
          <div className="absolute left-1/2 top-1 bottom-1 w-px -translate-x-1/2 bg-cockpit-700" />
          <div className="absolute top-1/2 left-1 right-1 h-px -translate-y-1/2 bg-cockpit-700" />
          <div className="absolute inset-4 rounded-full border border-dashed border-cockpit-700/70" />
          <div
            className={`absolute h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full transition-all duration-150 ${
              available ? "bg-teal-400 shadow-glow" : "bg-slate-600"
            }`}
            style={{ left: `${dotX}%`, top: `${dotY}%` }}
          />
        </div>

        <div className="flex-1 space-y-1.5 text-xs">
          <div className="flex justify-between">
            <span className="text-slate-400">Yaw</span>
            <span className="metric-value text-white">
              {yaw != null ? `${Number(yaw).toFixed(1)}°` : "--"}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Pitch</span>
            <span className="metric-value text-white">
              {pitch != null ? `${Number(pitch).toFixed(1)}°` : "--"}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Roll</span>
            <span className="metric-value text-white">
              {roll != null ? `${Number(roll).toFixed(1)}°` : "--"}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

function formatDuration(seconds) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export default function Monitor() {
  const videoRef = useRef(null);
  const captureCanvasRef = useRef(null);
  const streamRef = useRef(null);
  const wsRef = useRef(null);
  const timerRef = useRef(null);
  const clockRef = useRef(null);
  const inFlightRef = useRef(false);
  const inFlightTimerRef = useRef(null);
  const mutedRef = useRef(false);
  const voiceRef = useRef(true);
  const volumeRef = useRef(0.8);
  const frameCounterRef = useRef(0);

  const [monitoring, setMonitoring] = useState(false);
  const [sessionId, setSessionId] = useState(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [frameCount, setFrameCount] = useState(0);
  const [capabilities, setCapabilities] = useState(null);
  const [driverProfile, setDriverProfile] = useState(null);
  const [telemetry, setTelemetry] = useState(null);
  const [historySamples, setHistorySamples] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [popups, setPopups] = useState([]);
  const [initialPrefs] = useState(() => loadPreferences());
  const frameIntervalRef = useRef(initialPrefs.frameIntervalMs);
  const jpegQualityRef = useRef(initialPrefs.jpegQuality);

  const [popupsEnabled, setPopupsEnabled] = useState(
    () => initialPrefs.popupsEnabled !== false
  );
  const popupsEnabledRef = useRef(initialPrefs.popupsEnabled !== false);
  const [osPopupEnabled, setOsPopupEnabled] = useState(
    () =>
      Boolean(initialPrefs.osPopups) &&
      typeof window !== "undefined" &&
      "Notification" in window &&
      Notification.permission === "granted"
  );
  const [muted, setMuted] = useState(!initialPrefs.audioEnabled);

  useEffect(() => {
    popupsEnabledRef.current = popupsEnabled;
    if (!popupsEnabled) {
      setPopups([]);
    }
  }, [popupsEnabled]);

  const togglePopups = useCallback((nextVal) => {
    setPopupsEnabled((prev) => {
      const enabled = typeof nextVal === "boolean" ? nextVal : !prev;
      popupsEnabledRef.current = enabled;
      savePreferences({ popupsEnabled: enabled });
      if (!enabled) setPopups([]);
      return enabled;
    });
  }, []);

  const pushPopups = useCallback((items) => {
    const stamped = items.map((item, idx) => ({
      ...item,
      _popupId: `${item.incident_id || Date.now()}-${idx}-${Math.random().toString(36).slice(2, 7)}`,
      timeLabel: new Date().toLocaleTimeString()
    }));

    if (popupsEnabledRef.current) {
      setPopups((prev) => [...stamped, ...prev].slice(0, 2));
    }

    if (
      popupsEnabledRef.current &&
      typeof window !== "undefined" &&
      "Notification" in window &&
      Notification.permission === "granted"
    ) {
      const top = stamped[0];
      if (top) {
        try {
          new Notification(`[${top.severity}] AI Driver Monitoring`, {
            body: top.summary
          });
        } catch {
          // Ignore notification errors in restricted contexts
        }
      }
    }
  }, []);

  const dismissPopup = useCallback((popupId) => {
    setPopups((prev) => prev.filter((p) => p._popupId !== popupId));
  }, []);

  const acknowledgePopup = useCallback(async (popup) => {
    stopAllAlerts();
    dismissPopup(popup._popupId);
    if (popup.incident_id) {
      try {
        await api.acknowledgeIncident(popup.incident_id);
      } catch {
        // Ignore if already acknowledged
      }
    }
  }, [dismissPopup]);

  const toggleOsPopups = async () => {
    if (typeof window === "undefined" || !("Notification" in window)) return;
    if (Notification.permission === "granted") {
      setOsPopupEnabled((v) => !v);
      return;
    }
    const perm = await Notification.requestPermission().catch(() => "denied");
    setOsPopupEnabled(perm === "granted");
  };
  const [voiceEnabled, setVoiceEnabled] = useState(initialPrefs.voiceEnabled);
  const [volume, setVolume] = useState(initialPrefs.volume);
  const [showSoundPanel, setShowSoundPanel] = useState(false);
  const [mirrored, setMirrored] = useState(initialPrefs.mirrored);
  const [cameraError, setCameraError] = useState("");
  const [statusError, setStatusError] = useState("");
  const [wsState, setWsState] = useState("disconnected"); // disconnected | connecting | connected

  // Keep audio refs in sync so WebSocket onMessage never reads stale state
  useEffect(() => {
    mutedRef.current = muted;
    if (muted) stopAllAlerts();
  }, [muted]);

  useEffect(() => {
    voiceRef.current = voiceEnabled;
  }, [voiceEnabled]);

  useEffect(() => {
    volumeRef.current = volume;
  }, [volume]);

  useEffect(() => {
    api
      .monitorStatus()
      .then((res) => {
        setCapabilities(res.capabilities);
      })
      .catch((err) => {
        setStatusError(
          err.message || "Unable to reach FastAPI backend on port 8000."
        );
      });
    api
      .getProfile()
      .then((prof) => setDriverProfile(prof))
      .catch(() => {});

    const onAvatar = (e) => {
      setDriverProfile((prev) =>
        prev ? { ...prev, avatar_url: e.detail?.avatarUrl || "" } : prev
      );
    };
    const onPrefs = (e) => {
      const p = e.detail;
      if (!p) return;
      setMirrored(Boolean(p.mirrored));
      setMuted(!p.audioEnabled);
      setVoiceEnabled(Boolean(p.voiceEnabled));
      setVolume(Number(p.volume) || 0.8);
      setOsPopupEnabled(Boolean(p.osPopups));
      frameIntervalRef.current = Number(p.frameIntervalMs) || 160;
      jpegQualityRef.current = Number(p.jpegQuality) || 0.72;
    };
    window.addEventListener("dms:avatar-updated", onAvatar);
    window.addEventListener("dms:prefs-updated", onPrefs);
    return () => {
      window.removeEventListener("dms:avatar-updated", onAvatar);
      window.removeEventListener("dms:prefs-updated", onPrefs);
    };
  }, []);

  const stopMonitoring = useCallback(async () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (clockRef.current) {
      clearInterval(clockRef.current);
      clockRef.current = null;
    }
    if (inFlightTimerRef.current) {
      clearTimeout(inFlightTimerRef.current);
      inFlightTimerRef.current = null;
    }
    inFlightRef.current = false;
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setMonitoring(false);
    setWsState("disconnected");
    stopAllAlerts();
    if (sessionId) {
      try {
        await api.stopSession(sessionId);
      } catch {
        // Ignore if session already closed
      }
      setSessionId(null);
    }
  }, [sessionId]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      if (clockRef.current) clearInterval(clockRef.current);
      if (inFlightTimerRef.current) clearTimeout(inFlightTimerRef.current);
      if (wsRef.current) wsRef.current.close();
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const startMonitoring = async () => {
    setCameraError("");
    setStatusError("");
    setAlerts([]);
    setTelemetry(null);
    setHistorySamples([]);
    setElapsedSec(0);
    setFrameCount(0);
    frameCounterRef.current = 0;
    inFlightRef.current = false;
    unlockAudio();

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 640 },
          height: { ideal: 480 },
          facingMode: "user"
        },
        audio: false
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
    } catch (err) {
      setCameraError(
        err?.message || "Permission denied or no webcam found on this device."
      );
      return;
    }

    clockRef.current = setInterval(() => {
      setElapsedSec((s) => s + 1);
    }, 1000);

    let createdSessionId = null;
    try {
      const sess = await api.startSession();
      createdSessionId = sess.session_id;
      setSessionId(sess.session_id);
      if (sess.capabilities) setCapabilities(sess.capabilities);
    } catch (err) {
      setStatusError(
        `Backend session failed: ${err.message}. Local webcam preview active.`
      );
      setMonitoring(true);
      return;
    }

    setWsState("connecting");
    const client = new MonitorSocketClient(createdSessionId, {
      onOpen: () => setWsState("connected"),
      onClose: () => setWsState("disconnected"),
      onError: () => setWsState("disconnected"),
      onMessage: (data) => {
        if (data.type === "ready") {
          setCapabilities(data.capabilities);
          return;
        }
        if (data.type === "telemetry") {
          inFlightRef.current = false;
          if (inFlightTimerRef.current) {
            clearTimeout(inFlightTimerRef.current);
            inFlightTimerRef.current = null;
          }
          frameCounterRef.current += 1;
          setFrameCount(frameCounterRef.current);
          setTelemetry(data);

          const label = new Date().toLocaleTimeString([], {
            minute: "2-digit",
            second: "2-digit"
          });
          setHistorySamples((prev) => [
            ...prev.slice(-39),
            {
              label,
              ear: data.drowsiness?.ear ?? null,
              mar: data.drowsiness?.mar ?? null,
              risk: data.risk?.composite_score ?? 0
            }
          ]);

          if (Array.isArray(data.alerts) && data.alerts.length > 0) {
            setAlerts((prev) => [...data.alerts, ...prev].slice(0, 6));
            pushPopups(data.alerts);
            const top = data.alerts[0];
            playAlertSound(top.severity, {
              muted: mutedRef.current,
              voiceEnabled: voiceRef.current,
              volume: volumeRef.current,
              category: top.category
            });
          }
        }
      }
    });
    wsRef.current = client;
    client.connect();

    // Send frames with backpressure guard (~6 FPS max when backend responds fast)
    timerRef.current = setInterval(() => {
      const video = videoRef.current;
      if (!video || video.readyState < 2 || inFlightRef.current) return;
      if (!captureCanvasRef.current) {
        captureCanvasRef.current = document.createElement("canvas");
      }
      const c = captureCanvasRef.current;
      const targetW = 480;
      const vw = video.videoWidth || 640;
      const vh = video.videoHeight || 480;
      const scale = targetW / vw;
      c.width = targetW;
      c.height = Math.round(vh * scale);
      const ctx = c.getContext("2d");
      ctx.drawImage(video, 0, 0, c.width, c.height);
      const b64 = c.toDataURL("image/jpeg", jpegQualityRef.current || 0.72);

      const sent = client.sendFrame(b64, Date.now() / 1000);
      if (sent) {
        inFlightRef.current = true;
        // Safety release in case a packet is dropped
        inFlightTimerRef.current = setTimeout(() => {
          inFlightRef.current = false;
        }, 2500);
      }
    }, frameIntervalRef.current || 160);

    setMonitoring(true);
  };

  const d = telemetry?.drowsiness || {};
  const a = telemetry?.alcohol_risk || {};
  const m = telemetry?.cardiac_distress || {};
  const r = telemetry?.risk || {
    composite_score: 0,
    severity: "NORMAL",
    drowsiness_score: 0,
    alcohol_risk_score: 0,
    distress_score: 0,
    factors: []
  };

  return (
    <div className="mx-auto max-w-[1440px] space-y-5 px-4 py-6 sm:px-6">
      <AlertPopup
        popups={popupsEnabled ? popups : []}
        onDismiss={dismissPopup}
        onClearAll={() => setPopups([])}
        onAcknowledge={acknowledgePopup}
        onMute={() => stopAllAlerts()}
        onDisablePopups={() => togglePopups(false)}
      />
      {/* Control Header */}
      <div className="panel flex flex-wrap items-center justify-between gap-4 px-5 py-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-lg font-extrabold tracking-tight text-white sm:text-xl">
              Live Cockpit Monitor
            </h1>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                wsState === "connected"
                  ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                  : wsState === "connecting"
                  ? "border-amber-500/40 bg-amber-500/10 text-amber-300"
                  : "border-slate-600/50 bg-slate-800/70 text-slate-400"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  wsState === "connected"
                    ? "bg-emerald-400 animate-pulse"
                    : wsState === "connecting"
                    ? "bg-amber-400 animate-pulse"
                    : "bg-slate-400"
                }`}
              />
              {wsState === "connected"
                ? `Streaming #${sessionId}`
                : wsState === "connecting"
                ? "Connecting WS..."
                : "Standby"}
            </span>
          </div>
          <p className="flex flex-wrap items-center gap-3 text-xs text-slate-400">
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3.5 w-3.5 text-teal-400" />
              Session: <strong className="font-mono text-slate-200">{formatDuration(elapsedSec)}</strong>
            </span>
            <span>&bull; In-memory processing only (zero video retention)</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setMirrored((p) => !p)}
            className={`btn-secondary px-3 py-2 text-xs ${
              mirrored ? "border-teal-400/50 text-teal-400" : ""
            }`}
            title="Flip camera horizontally"
          >
            <FlipHorizontal2 className="h-4 w-4" />
            <span className="hidden sm:inline">Mirror</span>
          </button>

          <button
            type="button"
            onClick={() => togglePopups()}
            className={`btn-secondary px-3 py-2 text-xs ${
              popupsEnabled
                ? "border-teal-400/50 text-teal-300"
                : "border-rose-500/40 text-rose-300"
            }`}
            title={
              popupsEnabled
                ? "Click to disable floating popup messages"
                : "Popups disabled — click to re-enable"
            }
          >
            {popupsEnabled ? (
              <Bell className="h-4 w-4" />
            ) : (
              <BellOff className="h-4 w-4" />
            )}
            <span className="hidden sm:inline">
              {popupsEnabled ? "Popups On" : "Popups Off"}
            </span>
          </button>

          <button
            onClick={() => {
              unlockAudio();
              setShowSoundPanel((prev) => !prev);
            }}
            className={`btn-secondary px-3 py-2 text-xs ${
              showSoundPanel ? "border-teal-400/50 text-teal-300" : ""
            }`}
            title="Open sound & voice alert controls"
          >
            <Bell className="h-4 w-4" />
            <span className="hidden sm:inline">Alert Audio</span>
          </button>

          <button
            onClick={() => setVoiceEnabled((prev) => !prev)}
            className={`btn-secondary px-3 py-2 text-xs ${
              !voiceEnabled ? "border-amber-500/40 text-amber-300" : ""
            }`}
            title="Toggle spoken voice warnings"
          >
            {voiceEnabled ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
            <span className="hidden sm:inline">{voiceEnabled ? "Voice On" : "Voice Off"}</span>
          </button>

          <button
            onClick={() => setMuted((prev) => !prev)}
            className={`btn-secondary px-3 py-2 text-xs ${
              muted ? "border-amber-500/40 text-amber-300" : ""
            }`}
            title="Mute or unmute live alerts"
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            <span>{muted ? "Muted" : "Audio On"}</span>
          </button>

          {!monitoring ? (
            <button onClick={startMonitoring} className="btn-primary px-5">
              <Play className="h-4 w-4 fill-current" />
              Start Monitoring
            </button>
          ) : (
            <button onClick={stopMonitoring} className="btn-danger px-5">
              <Square className="h-4 w-4 fill-current" />
              Stop Session
            </button>
          )}
        </div>
      </div>

      {showSoundPanel && (
        <div className="panel flex flex-wrap items-center justify-between gap-4 px-5 py-3.5 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-bold uppercase tracking-wider text-teal-400">
              Alert Audio Mixer
            </span>
            <label className="flex items-center gap-2 text-slate-300">
              <span>Volume {Math.round(volume * 100)}%</span>
              <input
                type="range"
                min="0.1"
                max="1.0"
                step="0.05"
                value={volume}
                onChange={(e) => setVolume(Number(e.target.value))}
                className="w-28 accent-teal-400"
              />
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {["LOW", "MEDIUM", "HIGH", "CRITICAL"].map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => {
                  pushPopups([
                    {
                      severity: lvl,
                      category:
                        lvl === "CRITICAL"
                          ? "cardiac_distress"
                          : lvl === "HIGH"
                          ? "drowsiness"
                          : "alert_test",
                      summary: `Sound & popup check (${lvl} alert level)`,
                      disclaimer: "Manual test popup — not a live AI detection."
                    }
                  ]);
                  playAlertSound(lvl, {
                    muted: false,
                    voiceEnabled,
                    volume,
                    forceVoice: true
                  });
                }}
                className="btn-secondary px-2.5 py-1.5 text-[11px]"
              >
                Test {lvl}
              </button>
            ))}
            <button
              type="button"
              onClick={toggleOsPopups}
              className={`btn-secondary px-2.5 py-1.5 text-[11px] ${
                osPopupEnabled ? "border-teal-400/50 text-teal-300" : ""
              }`}
              title="Enable desktop browser popup notifications"
            >
              {osPopupEnabled ? "OS Popups On" : "Enable OS Popups"}
            </button>
            <button
              type="button"
              onClick={() => stopAllAlerts()}
              className="btn-secondary border-rose-500/40 px-2.5 py-1.5 text-[11px] text-rose-300"
            >
              Stop Sound
            </button>
          </div>
        </div>
      )}

      {statusError && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
          {statusError}
        </div>
      )}

      <AlertBanner
        alerts={alerts}
        onDismiss={(idx) => setAlerts((prev) => prev.filter((_, i) => i !== idx))}
        onClearAll={() => setAlerts([])}
      />

      {/* Main Grid */}
      <div className="grid gap-5 xl:grid-cols-12">
        {/* Left: Video + Live Waveform + 3 Detectors */}
        <div className="space-y-5 xl:col-span-8">
          <VideoFeed
            videoRef={videoRef}
            active={monitoring}
            telemetry={telemetry}
            cameraError={cameraError}
            mirrored={mirrored}
            frameCount={frameCount}
          />

          <LiveTelemetryChart samples={historySamples} />

          {/* Three Detector Panels */}
          <div className="grid gap-4 md:grid-cols-3">
            <div
              className={`panel-interactive space-y-3 p-4 ${
                d.eyes_closed ? "border-rose-500/50 shadow-glow-rose" : ""
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-teal-400">
                  <Eye className="h-4 w-4" />
                  <h3 className="text-xs font-bold uppercase tracking-wider">
                    Drowsiness
                  </h3>
                </div>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    d.eyes_closed
                      ? "bg-rose-500/20 text-rose-300 animate-pulse"
                      : "bg-emerald-500/15 text-emerald-300"
                  }`}
                >
                  {d.face_detected ? (d.eyes_closed ? "CLOSED" : "OPEN") : "IDLE"}
                </span>
              </div>
              {/* Live Drowsiness Eye Blink Animation */}
              <div className="flex items-center justify-between rounded-xl border border-cockpit-700/70 bg-cockpit-950/75 px-3 py-2">
                <svg viewBox="0 0 80 34" className="h-8 w-20" aria-hidden="true">
                  <g className={d.eyes_closed ? "" : "dms-eye-blink"}>
                    <path
                      d={
                        d.eyes_closed
                          ? "M6 17 Q40 20 74 17 Q40 20 6 17"
                          : "M6 17 Q40 1 74 17 Q40 33 6 17 Z"
                      }
                      fill={d.eyes_closed ? "rgba(244,63,94,0.18)" : "rgba(45,212,191,0.12)"}
                      stroke={d.eyes_closed ? "#fb7185" : "#2dd4bf"}
                      strokeWidth="2"
                      strokeLinejoin="round"
                    />
                    {!d.eyes_closed && (
                      <>
                        <circle cx="40" cy="17" r="7.5" fill="rgba(45,212,191,0.35)" stroke="#2dd4bf" strokeWidth="1.5" />
                        <circle cx="40" cy="17" r="3.2" fill="#2dd4bf" />
                        <circle cx="37.5" cy="14.5" r="1.2" fill="#ffffff" />
                      </>
                    )}
                  </g>
                </svg>
                <div className="text-right">
                  <p className={`text-[10px] font-bold uppercase tracking-wider ${
                    d.eyes_closed ? "text-rose-300" : d.yawning ? "text-amber-300" : "text-teal-300"
                  }`}>
                    {d.eyes_closed ? "Eyes Closed" : d.yawning ? "Yawn Active" : "Eye Scan Live"}
                  </p>
                  <p className="text-[10px] text-slate-400">
                    {d.face_detected ? "Tracking EAR/MAR" : "Standby blink"}
                  </p>
                </div>
              </div>
              <div className="space-y-2.5">
                <MeterRow
                  label="EAR (Eye Ratio)"
                  valueText={d.ear != null ? d.ear.toFixed(3) : "--"}
                  pct={d.ear != null ? (d.ear / 0.4) * 100 : 0}
                  color={d.eyes_closed ? "#f43f5e" : "#2dd4bf"}
                />
                <MeterRow
                  label="MAR (Mouth Ratio)"
                  valueText={d.mar != null ? d.mar.toFixed(3) : "--"}
                  pct={d.mar != null ? (d.mar / 1.0) * 100 : 0}
                  color={d.yawning ? "#f59e0b" : "#34d399"}
                />
                <MeterRow
                  label="PERCLOS (60s)"
                  valueText={
                    d.perclos_60s != null
                      ? `${(d.perclos_60s * 100).toFixed(0)}%`
                      : "--"
                  }
                  pct={(d.perclos_60s || 0) * 100}
                  color="#a78bfa"
                />
                <div className="flex justify-between pt-1 text-xs">
                  <span className="text-slate-400">Blink Rate</span>
                  <span className="metric-value text-white">
                    {d.blinks_per_minute != null ? `${d.blinks_per_minute}/min` : "--"}
                  </span>
                </div>
              </div>
            </div>

            <div
              className={`panel-interactive space-y-3 p-4 ${
                a.container_detected || a.abnormal_behaviour
                  ? "border-amber-500/50"
                  : ""
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-amber-400">
                  <Wine className="h-4 w-4" />
                  <h3 className="text-xs font-bold uppercase tracking-wider">
                    Alcohol Risk
                  </h3>
                </div>
                <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                  {a.yolo_available ? "YOLO ON" : "SWAY ONLY"}
                </span>
              </div>
              {/* Live Alcohol Risk Radar & Sway Animation */}
              <div className="flex items-center justify-between rounded-xl border border-cockpit-700/70 bg-cockpit-950/75 px-3 py-2">
                <svg viewBox="0 0 48 48" className="h-8 w-8 shrink-0" aria-hidden="true">
                  <circle cx="24" cy="24" r="20" fill="rgba(245,158,11,0.06)" stroke="rgba(245,158,11,0.35)" strokeWidth="1.2" />
                  <circle cx="24" cy="24" r="12" fill="none" stroke="rgba(245,158,11,0.22)" strokeWidth="1" strokeDasharray="3 3" />
                  <g className={a.container_detected || a.abnormal_behaviour ? "dms-radar-spin-fast" : "dms-radar-spin"}>
                    <path d="M24 24 L24 4 A20 20 0 0 1 41 14 Z" fill="rgba(245,158,11,0.32)" />
                    <line x1="24" y1="24" x2="24" y2="4" stroke="#fbbf24" strokeWidth="1.5" />
                  </g>
                  <circle
                    cx={a.container_detected ? 33 : 24}
                    cy={a.container_detected ? 14 : 24}
                    r={a.container_detected ? 3.2 : 2}
                    fill={a.container_detected ? "#fbbf24" : "#f59e0b"}
                    className={a.container_detected ? "animate-ping" : ""}
                  />
                </svg>
                <div className={`text-right ${a.abnormal_behaviour ? "dms-sway-tilt" : ""}`}>
                  <p className={`text-[10px] font-bold uppercase tracking-wider ${
                    a.container_detected ? "text-amber-300" : a.abnormal_behaviour ? "text-orange-300" : "text-slate-300"
                  }`}>
                    {a.container_detected
                      ? "Container Hit"
                      : a.abnormal_behaviour
                      ? "Sway Detected"
                      : "Radar Scanning"}
                  </p>
                  <p className="text-[10px] text-slate-400">
                    {a.yolo_available ? "YOLO + Pose Sway" : "Sway Analysis"}
                  </p>
                </div>
              </div>
              <div className="space-y-2.5">
                <MeterRow
                  label="Pose Sway Score"
                  valueText={a.sway_score != null ? a.sway_score.toFixed(2) : "--"}
                  pct={(a.sway_score || 0) * 100}
                  color="#f59e0b"
                />
                <div className="flex justify-between text-xs">
                  <span className="text-slate-400">Containers (30s)</span>
                  <span className="metric-value text-white">
                    {a.container_count_30s != null ? a.container_count_30s : "--"}
                  </span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-slate-400">Active Indicators</span>
                  <span className="metric-value text-white">
                    {a.indicator_count != null ? a.indicator_count : "--"}
                  </span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-slate-400">Classification</span>
                  <span className="truncate pl-2 font-semibold text-amber-200">
                    {a.classification || "standby"}
                  </span>
                </div>
              </div>
            </div>

            <div
              className={`panel-interactive space-y-3 p-4 ${
                m.distress_flag ? "border-rose-500/55 shadow-glow-rose" : ""
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-rose-400">
                  <HeartPulse className={`h-4 w-4 ${m.distress_flag ? "animate-ping" : "animate-pulse"}`} />
                  <h3 className="text-xs font-bold uppercase tracking-wider">
                    Medical Distress
                  </h3>
                </div>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    m.distress_flag
                      ? "bg-rose-500/20 text-rose-300 animate-pulse"
                      : "bg-emerald-500/15 text-emerald-300"
                  }`}
                >
                  {m.distress_flag ? "ALERT" : "CLEAR"}
                </span>
              </div>
              {/* Live ECG Pulse Wave Animation */}
              <div className="flex items-center justify-between gap-2 rounded-xl border border-cockpit-700/70 bg-cockpit-950/75 px-3 py-2">
                <svg viewBox="0 0 120 30" className="h-8 flex-1" aria-hidden="true">
                  <path
                    d="M0 16 L22 16 L29 10 L35 22 L42 4 L49 26 L56 16 L76 16 L83 11 L89 20 L95 7 L101 23 L107 16 L120 16"
                    fill="none"
                    stroke="rgba(244,63,94,0.18)"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M0 16 L22 16 L29 10 L35 22 L42 4 L49 26 L56 16 L76 16 L83 11 L89 20 L95 7 L101 23 L107 16 L120 16"
                    fill="none"
                    stroke={m.distress_flag ? "#fb7185" : "#34d399"}
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className={m.distress_flag ? "dms-ecg-line-alert" : "dms-ecg-line"}
                  />
                </svg>
                <div className="text-right shrink-0">
                  <p className={`text-[10px] font-bold uppercase tracking-wider ${
                    m.distress_flag ? "text-rose-300" : "text-emerald-300"
                  }`}>
                    {m.distress_flag ? "Distress Pulse" : "Posture Clear"}
                  </p>
                  <p className="text-[10px] text-slate-400">
                    {m.distress_flag ? "Check driver" : "Monitoring"}
                  </p>
                </div>
              </div>
              <div className="space-y-2.5">
                <MeterRow
                  label="Unresponsive (5s max)"
                  valueText={
                    m.unresponsive_duration_s != null
                      ? `${m.unresponsive_duration_s}s`
                      : "--"
                  }
                  pct={((m.unresponsive_duration_s || 0) / 5.0) * 100}
                  color="#f43f5e"
                />
                <MeterRow
                  label="Head Droop (2.5s max)"
                  valueText={
                    m.head_droop_duration_s != null
                      ? `${m.head_droop_duration_s}s`
                      : "--"
                  }
                  pct={((m.head_droop_duration_s || 0) / 2.5) * 100}
                  color="#fb923c"
                />
                <MeterRow
                  label="Lateral Tilt (2.5s max)"
                  valueText={
                    m.lateral_collapse_duration_s != null
                      ? `${m.lateral_collapse_duration_s}s`
                      : "--"
                  }
                  pct={((m.lateral_collapse_duration_s || 0) / 2.5) * 100}
                  color="#f59e0b"
                />
                <div className="flex justify-between text-xs">
                  <span className="text-slate-400">Drop Velocity</span>
                  <span className="metric-value text-white">
                    {m.drop_velocity_norm_per_s != null
                      ? `${m.drop_velocity_norm_per_s}/s`
                      : "--"}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right Sidebar */}
        <div className="space-y-5 xl:col-span-4">
          <RiskGauge
            score={r.composite_score}
            severity={r.severity}
            drowsinessScore={r.drowsiness_score}
            alcoholScore={r.alcohol_risk_score}
            distressScore={r.distress_score}
          />

          <Driver3DAvatar
            yaw={d.yaw}
            pitch={d.pitch}
            roll={d.roll}
            ear={d.ear}
            mar={d.mar}
            eyesClosed={Boolean(d.eyes_closed)}
            yawning={Boolean(d.yawning)}
            lateralCollapse={Boolean(m.lateral_collapse)}
            containerDetected={Boolean(a.container_detected)}
            severity={r.severity}
            available={Boolean(d.face_detected)}
          />

          <HeadPoseCompass
            yaw={d.yaw}
            pitch={d.pitch}
            roll={d.roll}
            available={Boolean(d.face_detected)}
          />

          <div className="panel space-y-3 p-4">
            <div className="flex items-center gap-2 text-slate-200">
              <ShieldAlert className="h-4 w-4 text-teal-400" />
              <h3 className="text-xs font-bold uppercase tracking-wider">
                Explainable Risk Factors
              </h3>
            </div>
            {r.factors && r.factors.length > 0 ? (
              <ul className="space-y-1.5 text-xs text-amber-200">
                {r.factors.map((f, i) => (
                  <li
                    key={i}
                    className="rounded-lg border border-amber-500/25 bg-amber-500/10 px-3 py-1.5"
                  >
                    &bull; {f}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-slate-500">
                No abnormal behavioural cues inside the current rolling temporal window.
              </p>
            )}
          </div>

          <div className="panel space-y-3 p-4">
            <div className="flex items-center gap-2 text-slate-200">
              <Activity className="h-4 w-4 text-teal-400" />
              <h3 className="text-xs font-bold uppercase tracking-wider">
                AI Model Runtime Status
              </h3>
            </div>
            {capabilities ? (
              <div className="space-y-2">
                <StatusPill
                  label="MediaPipe Face Mesh"
                  active={capabilities.drowsiness?.available}
                  note={capabilities.drowsiness?.message}
                />
                <StatusPill
                  label="YOLOv8 / YOLO11 Containers"
                  active={capabilities.alcohol_risk?.yolo_available}
                  note={capabilities.alcohol_risk?.message}
                />
                <StatusPill
                  label="Posture / Distress Dynamics"
                  active={capabilities.cardiac_distress?.available}
                  note={capabilities.cardiac_distress?.message}
                />
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                Waiting for FastAPI backend response...
              </p>
            )}

            {driverProfile && (
              <div className="space-y-2.5 border-t border-cockpit-700/70 pt-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-300">
                    <User className="h-3.5 w-3.5 text-teal-400" />
                    <span>Driver Details</span>
                  </div>
                  <Link
                    to="/profile"
                    className="text-[11px] font-medium text-teal-400 hover:text-teal-400/80"
                  >
                    Edit Profile
                  </Link>
                </div>

                <div className="flex items-center gap-3 rounded-xl border border-cockpit-700/70 bg-cockpit-950/75 p-3">
                  {driverProfile.avatar_url ? (
                    <img
                      src={api.resolveAssetUrl(driverProfile.avatar_url)}
                      alt={driverProfile.full_name}
                      className="h-11 w-11 shrink-0 rounded-full border border-teal-400/60 object-cover"
                    />
                  ) : (
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-teal-400/40 bg-teal-500/20 text-xs font-bold text-teal-400">
                      {(driverProfile.full_name || "D")
                        .split(/\s+/)
                        .slice(0, 2)
                        .map((p) => p[0]?.toUpperCase() || "")
                        .join("")}
                    </div>
                  )}
                  <div className="min-w-0 flex-1 space-y-0.5 text-xs">
                    <p className="truncate font-semibold text-white">
                      {driverProfile.full_name}
                    </p>
                    <p className="truncate text-[11px] text-slate-400">
                      {driverProfile.email}
                    </p>
                    <div className="flex flex-wrap gap-2 pt-0.5 text-[10px] text-slate-300">
                      <span className="rounded bg-teal-500/20 px-1.5 py-0.5 font-semibold uppercase text-teal-400">
                        {driverProfile.role}
                      </span>
                      {driverProfile.vehicle_id && (
                        <span className="rounded bg-cockpit-800 px-1.5 py-0.5 font-mono">
                          {driverProfile.vehicle_id}
                        </span>
                      )}
                      {driverProfile.phone && (
                        <span className="rounded bg-cockpit-800 px-1.5 py-0.5 font-mono">
                          {driverProfile.phone}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      <SafetyPrecautions />

      <DisclaimerBanner />
    </div>
  );
}
