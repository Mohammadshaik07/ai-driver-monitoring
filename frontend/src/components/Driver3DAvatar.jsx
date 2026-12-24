import React, { useEffect, useRef, useState } from "react";
import { Box, RotateCcw } from "lucide-react";

const SEVERITY_THEME = {
  LOW: {
    primary: "#2dd4bf",
    glow: "rgba(45, 212, 191, 0.35)",
    wire: "rgba(45, 212, 191, 0.42)",
    fill: "rgba(13, 148, 136, 0.14)",
    badge: "border-teal-400/35 bg-teal-500/15 text-teal-300"
  },
  MEDIUM: {
    primary: "#fbbf24",
    glow: "rgba(251, 191, 36, 0.38)",
    wire: "rgba(251, 191, 36, 0.48)",
    fill: "rgba(217, 119, 6, 0.16)",
    badge: "border-amber-400/40 bg-amber-500/15 text-amber-300"
  },
  HIGH: {
    primary: "#fb923c",
    glow: "rgba(251, 146, 60, 0.42)",
    wire: "rgba(251, 146, 60, 0.55)",
    fill: "rgba(234, 88, 12, 0.18)",
    badge: "border-orange-400/45 bg-orange-500/15 text-orange-300"
  },
  CRITICAL: {
    primary: "#fb7185",
    glow: "rgba(244, 63, 94, 0.52)",
    wire: "rgba(251, 113, 133, 0.62)",
    fill: "rgba(225, 29, 72, 0.22)",
    badge: "border-rose-400/50 bg-rose-500/20 text-rose-200 animate-pulse"
  }
};

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function degToRad(d) {
  return (d * Math.PI) / 180;
}

function rotatePoint([x, y, z], pitch, yaw, roll) {
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  let y1 = y * cp - z * sp;
  let z1 = y * sp + z * cp;
  let x1 = x;

  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  let x2 = x1 * cy + z1 * sy;
  let z2 = -x1 * sy + z1 * cy;
  let y2 = y1;

  const cr = Math.cos(roll);
  const sr = Math.sin(roll);
  return [x2 * cr - y2 * sr, x2 * sr + y2 * cr, z2];
}

function add3(a, b) {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

export default function Driver3DAvatar({
  yaw = 0,
  pitch = 0,
  roll = 0,
  ear = 0.3,
  mar = 0.05,
  eyesClosed = false,
  yawning = false,
  lateralCollapse = false,
  containerDetected = false,
  severity = "LOW",
  available = false
}) {
  const canvasRef = useRef(null);
  const liveRef = useRef({
    yaw,
    pitch,
    roll,
    ear,
    mar,
    eyesClosed,
    yawning,
    lateralCollapse,
    containerDetected,
    severity,
    available
  });
  const orbitRef = useRef({ rx: -0.06, ry: 0.16, dragging: false, lastX: 0, lastY: 0 });
  const smoothRef = useRef({
    yaw: 0,
    pitch: 0,
    roll: 0,
    eyeOpen: 1,
    mouthOpen: 0.05,
    slump: 0
  });
  const [customOrbit, setCustomOrbit] = useState(false);

  useEffect(() => {
    liveRef.current = {
      yaw,
      pitch,
      roll,
      ear,
      mar,
      eyesClosed,
      yawning,
      lateralCollapse,
      containerDetected,
      severity: severity || "LOW",
      available: Boolean(available)
    };
  }, [yaw, pitch, roll, ear, mar, eyesClosed, yawning, lateralCollapse, containerDetected, severity, available]);

  const resetOrbit = () => {
    orbitRef.current.rx = -0.06;
    orbitRef.current.ry = 0.16;
    setCustomOrbit(false);
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext("2d");
    let rafId = 0;

    const headRx = 0.88;
    const headRy = 1.12;
    const headRz = 0.94;
    const latCount = 7;
    const lonCount = 12;

    const headPoint = (lat, lon) => [
      headRx * Math.cos(lat) * Math.sin(lon),
      headRy * Math.sin(lat),
      headRz * Math.cos(lat) * Math.cos(lon)
    ];

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(260, Math.floor(rect.width));
      const h = Math.max(220, Math.floor(rect.height));
      if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
        canvas.width = w * dpr;
        canvas.height = h * dpr;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      return { w, h };
    };

    const drawFrame = (nowMs) => {
      const { w, h } = resize();
      const t = nowMs * 0.001;
      const state = liveRef.current;
      const theme = SEVERITY_THEME[state.severity] || SEVERITY_THEME.LOW;

      let targetYaw = 0;
      let targetPitch = 0;
      let targetRoll = 0;
      let targetEye = 1;
      let targetMouth = 0.04;
      let targetSlump = 0;

      if (state.available) {
        targetYaw = degToRad(clamp(-(Number(state.yaw) || 0), -42, 42));
        targetPitch = degToRad(clamp(Number(state.pitch) || 0, -35, 42));
        targetRoll = degToRad(clamp(Number(state.roll) || 0, -38, 38));
        if (state.eyesClosed) {
          targetEye = 0.06;
        } else {
          targetEye = clamp(((Number(state.ear) || 0.28) - 0.14) / 0.18, 0.12, 1.0);
        }
        targetMouth = state.yawning
          ? clamp((Number(state.mar) || 0.6) * 1.15, 0.55, 1.0)
          : clamp(((Number(state.mar) || 0.05) - 0.12) * 1.1, 0.03, 0.65);
        targetSlump = state.lateralCollapse
          ? 0.85
          : clamp(Math.max(0, (Number(state.pitch) || 0) - 14) / 28, 0, 0.7);
      } else {
        targetYaw = Math.sin(t * 0.55) * 0.26;
        targetPitch = Math.sin(t * 0.9) * 0.06;
        targetRoll = Math.sin(t * 0.38) * 0.05;
        const blinkPhase = t % 4.2;
        targetEye = blinkPhase > 4.02 ? 0.08 : 1.0;
        targetMouth = 0.04 + Math.max(0, Math.sin(t * 0.45)) * 0.03;
        targetSlump = 0;
      }

      const s = smoothRef.current;
      const lerp = 0.14;
      s.yaw += (targetYaw - s.yaw) * lerp;
      s.pitch += (targetPitch - s.pitch) * lerp;
      s.roll += (targetRoll - s.roll) * lerp;
      s.eyeOpen += (targetEye - s.eyeOpen) * 0.26;
      s.mouthOpen += (targetMouth - s.mouthOpen) * 0.22;
      s.slump += (targetSlump - s.slump) * 0.1;

      const orbit = orbitRef.current;
      const cx = w * 0.5;
      const cy = h * 0.49;
      const focal = Math.min(w, h) * 1.18;
      const camDist = 5.4;

      const project = (pt3) => {
        const cam = rotatePoint(pt3, orbit.rx, orbit.ry, 0);
        const z = cam[2] + camDist;
        const scale = focal / Math.max(0.8, z);
        return { x: cx + cam[0] * scale, y: cy - cam[1] * scale, z: cam[2], scale };
      };

      ctx.clearRect(0, 0, w, h);
      const bgGrad = ctx.createRadialGradient(cx, cy - 12, 10, cx, cy, Math.max(w, h) * 0.72);
      bgGrad.addColorStop(0, theme.fill);
      bgGrad.addColorStop(0.55, "rgba(6, 22, 24, 0.75)");
      bgGrad.addColorStop(1, "rgba(4, 14, 16, 0.98)");
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, w, h);

      ctx.lineWidth = 1;
      for (let gx = -3; gx <= 3; gx += 1) {
        const a = project([gx * 0.85, -2.25, -2.2]);
        const b = project([gx * 0.85, -2.25, 2.2]);
        ctx.strokeStyle = "rgba(45, 212, 191, 0.08)";
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
      for (let gz = -2; gz <= 2; gz += 1) {
        const a = project([-2.55, -2.25, gz * 0.9]);
        const b = project([2.55, -2.25, gz * 0.9]);
        ctx.strokeStyle = "rgba(45, 212, 191, 0.08)";
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }

      const pulse = 1 + ((t * 0.65) % 1) * 0.55;
      const pulseAlpha = (1 - ((t * 0.65) % 1)) * 0.35;
      ctx.strokeStyle = state.severity === "CRITICAL"
        ? `rgba(251, 113, 133, ${pulseAlpha})`
        : `rgba(45, 212, 191, ${pulseAlpha})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let i = 0; i <= 40; i += 1) {
        const ang = (i / 40) * Math.PI * 2;
        const p = project([Math.cos(ang) * 1.45 * pulse, -2.22, Math.sin(ang) * 1.45 * pulse]);
        if (i === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      }
      ctx.stroke();

      const breathY = Math.sin(t * 2.1) * 0.035;
      const bodyRoll = s.roll * 0.35 + (state.lateralCollapse ? 0.24 : 0);
      const bodyPitch = s.slump * 0.32;
      const neckBase = [0, -1.05 + breathY, 0];
      const bodyPoint = (pt) => add3(rotatePoint(pt, bodyPitch, s.yaw * 0.2, bodyRoll), [0, breathY, 0]);

      ctx.lineWidth = 2.6;
      ctx.strokeStyle = "rgba(148, 163, 184, 0.26)";
      ctx.beginPath();
      for (let i = 0; i <= 32; i += 1) {
        const ang = -Math.PI * 0.1 + (i / 32) * Math.PI * 1.2;
        const p = project([Math.cos(ang) * 1.05, -1.62 + Math.sin(ang) * 0.42, 1.55]);
        if (i === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      }
      ctx.stroke();

      ctx.lineWidth = 1.4;
      ctx.strokeStyle = "rgba(100, 116, 139, 0.35)";
      const seatTop = [
        [-0.95, 1.25, -1.25],
        [-1.25, -2.15, -1.15],
        [1.25, -2.15, -1.15],
        [0.95, 1.25, -1.25]
      ];
      ctx.beginPath();
      seatTop.forEach((pt, idx) => {
        const p = project(pt);
        if (idx === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      });
      ctx.closePath();
      ctx.stroke();

      const shoulderRibs = [
        { y: -1.15, rx: 0.42, rz: 0.34 },
        { y: -1.42, rx: 1.18, rz: 0.56 },
        { y: -1.78, rx: 1.32, rz: 0.62 },
        { y: -2.15, rx: 1.18, rz: 0.58 }
      ];
      shoulderRibs.forEach((rib) => {
        ctx.beginPath();
        ctx.lineWidth = 1.25;
        ctx.strokeStyle = theme.wire;
        for (let i = 0; i <= 28; i += 1) {
          const ang = (i / 28) * Math.PI * 2;
          const p = project(bodyPoint([Math.cos(ang) * rib.rx, rib.y, Math.sin(ang) * rib.rz]));
          if (i === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        }
        ctx.stroke();
      });

      for (let k = 0; k < 6; k += 1) {
        const ang = (k / 6) * Math.PI * 2;
        ctx.beginPath();
        ctx.lineWidth = 1;
        ctx.strokeStyle = "rgba(148, 163, 184, 0.2)";
        shoulderRibs.forEach((rib, idx) => {
          const p = project(bodyPoint([Math.cos(ang) * rib.rx, rib.y, Math.sin(ang) * rib.rz]));
          if (idx === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        });
        ctx.stroke();
      }

      const headCenter = add3(
        bodyPoint([0, -0.95, 0]),
        rotatePoint([0, 1.18, 0.08 + s.slump * 0.28], s.pitch * 0.55, s.yaw * 0.2, s.roll * 0.45)
      );
      const toWorldHead = (pt) => add3(rotatePoint(pt, s.pitch, s.yaw, s.roll), headCenter);

      const hc = project(headCenter);
      const headGlow = ctx.createRadialGradient(hc.x, hc.y - 6, hc.scale * 0.2, hc.x, hc.y, hc.scale * 1.18);
      headGlow.addColorStop(0, theme.glow);
      headGlow.addColorStop(0.6, theme.fill);
      headGlow.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = headGlow;
      ctx.beginPath();
      ctx.arc(hc.x, hc.y, hc.scale * 1.18, 0, Math.PI * 2);
      ctx.fill();

      for (let i = 1; i < latCount; i += 1) {
        const lat = -Math.PI * 0.44 + (i / latCount) * Math.PI * 0.88;
        for (let j = 0; j < lonCount * 2; j += 1) {
          const lon0 = (j / (lonCount * 2)) * Math.PI * 2;
          const lon1 = ((j + 1) / (lonCount * 2)) * Math.PI * 2;
          const p0 = project(toWorldHead(headPoint(lat, lon0)));
          const p1 = project(toWorldHead(headPoint(lat, lon1)));
          const frontFactor = clamp((p0.z + 1.2) / 2.2, 0.12, 1.0);
          ctx.strokeStyle = theme.primary;
          ctx.globalAlpha = 0.14 + frontFactor * 0.34;
          ctx.lineWidth = frontFactor > 0.6 ? 1.25 : 0.7;
          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(p1.x, p1.y);
          ctx.stroke();
        }
      }

      for (let j = 0; j < lonCount; j += 1) {
        const lon = (j / lonCount) * Math.PI * 2;
        for (let i = 0; i < 16; i += 1) {
          const lat0 = -Math.PI * 0.48 + (i / 16) * Math.PI * 0.96;
          const lat1 = -Math.PI * 0.48 + ((i + 1) / 16) * Math.PI * 0.96;
          const p0 = project(toWorldHead(headPoint(lat0, lon)));
          const p1 = project(toWorldHead(headPoint(lat1, lon)));
          const frontFactor = clamp((p0.z + 1.2) / 2.2, 0.12, 1.0);
          ctx.strokeStyle = theme.primary;
          ctx.globalAlpha = 0.12 + frontFactor * 0.28;
          ctx.lineWidth = frontFactor > 0.6 ? 1.15 : 0.65;
          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(p1.x, p1.y);
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;

      const nb = project(neckBase);
      ctx.strokeStyle = theme.wire;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(nb.x, nb.y);
      ctx.lineTo(hc.x, hc.y + hc.scale * 0.85);
      ctx.stroke();

      const eyeOpenH = 0.13 * s.eyeOpen;
      const browDrop = state.eyesClosed ? 0.05 : 0;
      [-0.32, 0.32].forEach((ex) => {
        const b0 = project(toWorldHead([ex - 0.17, 0.33 - browDrop, 0.86]));
        const b1 = project(toWorldHead([ex, 0.37 - browDrop, 0.9]));
        const b2 = project(toWorldHead([ex + 0.17, 0.32 - browDrop, 0.86]));
        ctx.strokeStyle = "#e2e8f0";
        ctx.globalAlpha = 0.8;
        ctx.lineWidth = 2.1;
        ctx.beginPath();
        ctx.moveTo(b0.x, b0.y);
        ctx.quadraticCurveTo(b1.x, b1.y, b2.x, b2.y);
        ctx.stroke();

        const left = project(toWorldHead([ex - 0.16, 0.14, 0.87]));
        const right = project(toWorldHead([ex + 0.16, 0.14, 0.87]));
        const top = project(toWorldHead([ex, 0.14 + eyeOpenH, 0.91]));
        const bot = project(toWorldHead([ex, 0.14 - eyeOpenH, 0.91]));

        ctx.strokeStyle = state.eyesClosed ? "#fb7185" : theme.primary;
        ctx.globalAlpha = 0.95;
        ctx.lineWidth = state.eyesClosed ? 2.6 : 1.9;
        ctx.beginPath();
        ctx.moveTo(left.x, left.y);
        ctx.quadraticCurveTo(top.x, top.y, right.x, right.y);
        ctx.quadraticCurveTo(bot.x, bot.y, left.x, left.y);
        ctx.stroke();

        if (s.eyeOpen > 0.28) {
          const iris = project(toWorldHead([ex, 0.14, 0.93]));
          ctx.fillStyle = theme.primary;
          ctx.globalAlpha = 0.9;
          ctx.beginPath();
          ctx.arc(iris.x, iris.y, Math.max(2, iris.scale * 0.068 * s.eyeOpen), 0, Math.PI * 2);
          ctx.fill();
        }
      });
      ctx.globalAlpha = 1;

      const noseTop = project(toWorldHead([0, 0.18, 0.92]));
      const noseTip = project(toWorldHead([0, -0.1, 1.12]));
      ctx.strokeStyle = "#f1f5f9";
      ctx.lineWidth = 2;
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      ctx.moveTo(noseTop.x, noseTop.y);
      ctx.lineTo(noseTip.x, noseTip.y);
      ctx.stroke();

      const rayEnd = project(toWorldHead([0, -0.1, 1.95]));
      ctx.strokeStyle = theme.primary;
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(noseTip.x, noseTip.y);
      ctx.lineTo(rayEnd.x, rayEnd.y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = theme.primary;
      ctx.beginPath();
      ctx.arc(rayEnd.x, rayEnd.y, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;

      const mouthOpenH = 0.04 + s.mouthOpen * 0.24;
      const mLeft = project(toWorldHead([-0.24, -0.44, 0.82]));
      const mRight = project(toWorldHead([0.24, -0.44, 0.82]));
      const mTop = project(toWorldHead([0, -0.44 + mouthOpenH * 0.55, 0.89]));
      const mBot = project(toWorldHead([0, -0.44 - mouthOpenH, 0.86]));

      ctx.strokeStyle = state.yawning ? "#fbbf24" : theme.primary;
      ctx.lineWidth = state.yawning ? 2.5 : 1.9;
      ctx.beginPath();
      ctx.moveTo(mLeft.x, mLeft.y);
      ctx.quadraticCurveTo(mTop.x, mTop.y, mRight.x, mRight.y);
      ctx.quadraticCurveTo(mBot.x, mBot.y, mLeft.x, mLeft.y);
      ctx.stroke();

      if (s.mouthOpen > 0.22) {
        ctx.fillStyle = state.yawning ? "rgba(251, 191, 36, 0.28)" : "rgba(45, 212, 191, 0.18)";
        ctx.fill();
      }

      if (state.containerDetected) {
        const ringY = 1.45 + Math.sin(t * 4) * 0.06;
        ctx.strokeStyle = "rgba(251, 191, 36, 0.9)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let i = 0; i <= 24; i += 1) {
          const ang = (i / 24) * Math.PI * 2;
          const p = project([Math.cos(ang) * 0.6, ringY, Math.sin(ang) * 0.6]);
          if (i === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        }
        ctx.stroke();
      }

      rafId = window.requestAnimationFrame(drawFrame);
    };

    rafId = window.requestAnimationFrame(drawFrame);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  const handlePointerDown = (e) => {
    orbitRef.current.dragging = true;
    orbitRef.current.lastX = e.clientX;
    orbitRef.current.lastY = e.clientY;
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const handlePointerMove = (e) => {
    if (!orbitRef.current.dragging) return;
    const dx = e.clientX - orbitRef.current.lastX;
    const dy = e.clientY - orbitRef.current.lastY;
    orbitRef.current.lastX = e.clientX;
    orbitRef.current.lastY = e.clientY;
    orbitRef.current.ry = clamp(orbitRef.current.ry + dx * 0.008, -1.35, 1.35);
    orbitRef.current.rx = clamp(orbitRef.current.rx + dy * 0.008, -0.75, 0.65);
    if (!customOrbit) setCustomOrbit(true);
  };

  const handlePointerUp = () => {
    orbitRef.current.dragging = false;
  };

  const theme = SEVERITY_THEME[severity] || SEVERITY_THEME.LOW;

  return (
    <div className="panel overflow-hidden p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-slate-200">
          <Box className="h-4 w-4 text-teal-400" />
          <h3 className="text-xs font-bold uppercase tracking-wider">
            3D Driver Twin
          </h3>
        </div>
        <div className="flex items-center gap-2">
          {customOrbit && (
            <button
              type="button"
              onClick={resetOrbit}
              className="inline-flex items-center gap-1 rounded-full border border-cockpit-600 bg-cockpit-900 px-2 py-0.5 text-[10px] font-medium text-slate-300 transition hover:border-teal-400/50 hover:text-white"
              title="Reset 3D camera angle"
            >
              <RotateCcw className="h-2.5 w-2.5" />
              Reset
            </button>
          )}
          <span
            className={`rounded-full border px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider ${
              available ? theme.badge : "border-cockpit-600 bg-cockpit-950 text-slate-400"
            }`}
          >
            {available ? "Live Sync" : "Idle Preview"}
          </span>
        </div>
      </div>

      <div className="keep-dark relative overflow-hidden rounded-xl border border-cockpit-700/80 bg-cockpit-950">
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="h-56 w-full cursor-grab touch-none active:cursor-grabbing"
          aria-label="Interactive 3D animation of the driver reacting to live monitoring telemetry"
        />

        {containerDetected && (
          <div className="pointer-events-none absolute left-2.5 top-2.5 rounded-full border border-amber-400/50 bg-amber-500/20 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-200 backdrop-blur-sm">
            Container Detected
          </div>
        )}

        <div className="pointer-events-none absolute bottom-2 left-2.5 right-2.5 flex items-center justify-between text-[10px] font-mono text-slate-400">
          <span>
            Y {yaw != null ? `${Number(yaw).toFixed(0)}°` : "0°"} &bull; P{" "}
            {pitch != null ? `${Number(pitch).toFixed(0)}°` : "0°"} &bull; R{" "}
            {roll != null ? `${Number(roll).toFixed(0)}°` : "0°"}
          </span>
          <span className="text-slate-500">Drag to orbit</span>
        </div>
      </div>
    </div>
  );
}
