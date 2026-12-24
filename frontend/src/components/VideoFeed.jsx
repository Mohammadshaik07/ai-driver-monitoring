import React, { useEffect, useRef } from "react";
import { Camera, CameraOff, ScanFace } from "lucide-react";

/**
 * Live webcam viewer with mirrored selfie view and pixel-accurate canvas
 * overlay rendering MediaPipe face box, eye landmarks, and YOLO detections.
 */
export default function VideoFeed({
  videoRef,
  active,
  telemetry,
  cameraError,
  mirrored = true,
  frameCount = 0
}) {
  const overlayRef = useRef(null);

  useEffect(() => {
    const canvas = overlayRef.current;
    const video = videoRef.current;
    if (!canvas || !video) return;

    const ctx = canvas.getContext("2d");
    const width = video.videoWidth || 640;
    const height = video.videoHeight || 480;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }

    ctx.clearRect(0, 0, width, height);
    if (!active || !telemetry) return;

    const mapX = (nx) => (mirrored ? (1 - nx) * width : nx * width);

    // 1. Face bounding box from MediaPipe Face Mesh
    const faceBox = telemetry.drowsiness?.face_bbox;
    if (faceBox && faceBox.length === 4) {
      const [nx1, ny1, nx2, ny2] = faceBox;
      const x1 = Math.min(mapX(nx1), mapX(nx2));
      const x2 = Math.max(mapX(nx1), mapX(nx2));
      const y1 = ny1 * height;
      const y2 = ny2 * height;
      const bw = x2 - x1;
      const bh = y2 - y1;
      const eyesClosed = telemetry.drowsiness?.eyes_closed;
      const yawning = telemetry.drowsiness?.yawning;
      const accent = eyesClosed
        ? "#f43f5e"
        : yawning
        ? "#f59e0b"
        : "#2dd4bf";

      // Clean corner brackets instead of clunky full rectangle
      const cLen = Math.max(14, Math.min(bw, bh) * 0.18);
      ctx.strokeStyle = accent;
      ctx.lineWidth = 3;
      ctx.beginPath();
      // Top-left
      ctx.moveTo(x1, y1 + cLen);
      ctx.lineTo(x1, y1);
      ctx.lineTo(x1 + cLen, y1);
      // Top-right
      ctx.moveTo(x2 - cLen, y1);
      ctx.lineTo(x2, y1);
      ctx.lineTo(x2, y1 + cLen);
      // Bottom-right
      ctx.moveTo(x2, y2 - cLen);
      ctx.lineTo(x2, y2);
      ctx.lineTo(x2 - cLen, y2);
      // Bottom-left
      ctx.moveTo(x1 + cLen, y2);
      ctx.lineTo(x1, y2);
      ctx.lineTo(x1, y2 - cLen);
      ctx.stroke();

      // Subtle fill
      ctx.fillStyle = eyesClosed
        ? "rgba(244,63,94,0.08)"
        : "rgba(56,189,248,0.04)";
      ctx.fillRect(x1, y1, bw, bh);

      // Pill label (always readable left-to-right)
      const label = `${eyesClosed ? "EYES CLOSED" : yawning ? "YAWNING" : "FACE OK"}  EAR ${
        telemetry.drowsiness?.ear ?? "--"
      }  MAR ${telemetry.drowsiness?.mar ?? "--"}`;
      ctx.font = "bold 12px 'JetBrains Mono', monospace";
      const tw = ctx.measureText(label).width + 14;
      const ly = Math.max(24, y1 - 8);
      ctx.fillStyle = "rgba(5, 9, 17, 0.85)";
      ctx.fillRect(x1, ly - 18, tw, 22);
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1;
      ctx.strokeRect(x1, ly - 18, tw, 22);
      ctx.fillStyle = accent;
      ctx.fillText(label, x1 + 7, ly - 3);
    }

    // 2. Eye landmarks
    const eyePts = telemetry.drowsiness?.eye_landmarks_norm || [];
    if (eyePts.length) {
      ctx.fillStyle = telemetry.drowsiness?.eyes_closed ? "#fb7185" : "#34d399";
      eyePts.forEach(([nx, ny]) => {
        ctx.beginPath();
        ctx.arc(mapX(nx), ny * height, 2.8, 0, Math.PI * 2);
        ctx.fill();
      });
    }

    // 3. YOLO container bounding boxes
    const detections = telemetry.alcohol_risk?.detections || [];
    detections.forEach((det) => {
      const [nx1, ny1, nx2, ny2] = det.bbox_norm || [];
      const x1 = Math.min(mapX(nx1), mapX(nx2));
      const x2 = Math.max(mapX(nx1), mapX(nx2));
      const y1 = ny1 * height;
      const y2 = ny2 * height;
      ctx.strokeStyle = "#f59e0b";
      ctx.lineWidth = 2.5;
      ctx.strokeRect(x1, y1, x2 - x1, y2 - y1);
      const label = `${det.label} ${(det.confidence * 100).toFixed(0)}%`;
      ctx.font = "bold 12px Inter, sans-serif";
      const tw = ctx.measureText(label).width + 12;
      ctx.fillStyle = "#f59e0b";
      ctx.fillRect(x1, Math.max(0, y1 - 21), tw, 21);
      ctx.fillStyle = "#050911";
      ctx.fillText(label, x1 + 6, Math.max(14, y1 - 6));
    });
  }, [active, telemetry, videoRef, mirrored]);

  const noFaceWarning =
    active &&
    telemetry?.drowsiness?.available &&
    telemetry?.drowsiness?.face_detected === false;

  return (
    <div className="keep-dark panel relative aspect-[4/3] w-full overflow-hidden bg-cockpit-950 sm:aspect-video">
      {/* Subtle inner frame */}
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        className={`h-full w-full object-contain ${mirrored ? "-scale-x-100" : ""} ${
          active ? "block" : "hidden"
        }`}
      />
      <canvas
        ref={overlayRef}
        className="pointer-events-none absolute inset-0 h-full w-full object-contain"
      />

      {/* Standby / Error view */}
      {!active && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-gradient-to-b from-cockpit-900/50 to-cockpit-950 p-6 text-center">
          <div className="relative flex h-20 w-20 items-center justify-center rounded-3xl border border-cockpit-700 bg-cockpit-900/90 shadow-inner">
            {cameraError ? (
              <CameraOff className="h-9 w-9 text-rose-400" />
            ) : (
              <Camera className="h-9 w-9 text-teal-400/90" />
            )}
          </div>
          {cameraError ? (
            <div className="space-y-1.5">
              <p className="text-sm font-bold text-rose-300">
                Camera Access Blocked or Unavailable
              </p>
              <p className="max-w-md text-xs text-slate-400">{cameraError}</p>
            </div>
          ) : (
            <div className="space-y-1.5">
              <p className="text-base font-bold text-slate-100">
                Cockpit Camera Standby
              </p>
              <p className="max-w-md text-xs leading-relaxed text-slate-400">
                Click <strong className="text-teal-300">Start Monitoring</strong>{" "}
                above to activate MediaPipe Face Mesh tracking. Video stays strictly
                in memory and is never recorded.
              </p>
            </div>
          )}
        </div>
      )}

      {/* Top HUD Badges */}
      {active && (
        <div className="pointer-events-none absolute left-3 right-3 top-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-600/90 px-2.5 py-1 text-[10px] font-bold uppercase tracking-widest text-white shadow">
              <span className="h-2 w-2 animate-pulse rounded-full bg-white" />
              LIVE
            </span>
            <span className="rounded-full border border-white/10 bg-black/65 px-2.5 py-1 font-mono text-[11px] font-medium text-teal-300 backdrop-blur">
              {telemetry?.fps != null ? `${telemetry.fps} FPS` : "Waiting"}
            </span>
            {telemetry?.inference_ms != null && (
              <span className="rounded-full border border-white/10 bg-black/65 px-2.5 py-1 font-mono text-[11px] text-slate-200 backdrop-blur">
                {telemetry.inference_ms} ms
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {telemetry?.lighting?.condition && (
              <span
                className={`rounded-full border px-2.5 py-1 text-[11px] font-medium backdrop-blur ${
                  telemetry.lighting.condition === "normal"
                    ? "border-emerald-500/40 bg-emerald-950/70 text-emerald-300"
                    : "border-amber-500/40 bg-amber-950/70 text-amber-200"
                }`}
              >
                Light: {telemetry.lighting.condition}
              </span>
            )}
            {telemetry?.lighting?.enhancement_applied &&
              telemetry.lighting.enhancement_applied !== "none" && (
                <span className="rounded-full border border-teal-400/50 bg-teal-950/80 px-2.5 py-1 text-[11px] font-semibold text-teal-300 backdrop-blur">
                  Night Boost ON
                </span>
              )}
            <span className="rounded-full border border-white/10 bg-black/65 px-2.5 py-1 font-mono text-[11px] text-slate-300 backdrop-blur">
              #{frameCount}
            </span>
          </div>
        </div>
      )}

      {/* Helpful No-Face Guidance */}
      {noFaceWarning && (
        <div className="pointer-events-none absolute bottom-4 left-1/2 -translate-x-1/2">
          <div className="flex items-center gap-2 rounded-full border border-amber-400/50 bg-cockpit-950/90 px-4 py-2 text-xs font-medium text-amber-200 shadow-lg backdrop-blur">
            <ScanFace className="h-4 w-4 text-amber-400" />
            <span>No face detected — center your face and ensure good lighting</span>
          </div>
        </div>
      )}
    </div>
  );
}
