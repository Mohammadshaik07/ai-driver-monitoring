import React, { useEffect, useRef } from "react";

// Optional real video auto-loader:
// Drop any highway driving MP4 at `frontend/src/assets/highway.mp4`
// and it automatically loops muted in the background on /login and /register.
const localVideos = import.meta.glob("../assets/highway.{mp4,webm}", {
  eager: true,
  import: "default"
});
const LOCAL_VIDEO_SRC = Object.values(localVideos)[0] || "";

function drawRoundedRect(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

/**
 * Full-screen vivid dusk/night highway driving background for /login and /register.
 * Uses inline positioning styles so Tailwind cache issues can never hide it.
 */
export default function HighwayBackground() {
  const canvasRef = useRef(null);

  useEffect(() => {
    if (LOCAL_VIDEO_SRC) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let animId = 0;
    let width = 1280;
    let height = 720;

    const poles = Array.from({ length: 14 }, (_, i) => ({
      z: i / 14,
      side: i % 2 === 0 ? -1 : 1
    }));

    const clouds = Array.from({ length: 6 }, (_, i) => ({
      x: (i * 0.21) % 1.2 - 0.1,
      y: 0.08 + (i % 3) * 0.08,
      w: 0.18 + (i % 2) * 0.09,
      speed: 0.008 + (i % 3) * 0.004
    }));

    // Passing vehicles in adjacent lanes
    const traffic = [
      { z: 0.12, lane: 1.02, speed: 0.34, dir: 1, body: "#e2e8f0", trim: "#64748b", kind: "sedan" },
      { z: 0.58, lane: 1.02, speed: 0.24, dir: 1, body: "#14b8a6", trim: "#0f766e", kind: "truck" },
      { z: 0.30, lane: -1.08, speed: 0.42, dir: -1, body: "#f8fafc", trim: "#475569", kind: "oncoming" },
      { z: 0.78, lane: -1.08, speed: 0.38, dir: -1, body: "#fef3c7", trim: "#475569", kind: "oncoming" }
    ];

    const resize = () => {
      const parent = canvas.parentElement;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = (parent && parent.clientWidth) || window.innerWidth || 1280;
      height = (parent && parent.clientHeight) || window.innerHeight || 720;
      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener("resize", resize);
    const ro =
      typeof ResizeObserver !== "undefined" && canvas.parentElement
        ? new ResizeObserver(resize)
        : null;
    if (ro && canvas.parentElement) ro.observe(canvas.parentElement);

    let lastTime = performance.now();
    let dashOffset = 0;
    let t = 0;

    const project = (wx, z, vpX, vpY, roadHalfBottom) => {
      const p = Math.pow(Math.max(0.01, z), 1.75);
      const scale = 0.05 + p * 0.95;
      return {
        x: vpX + wx * roadHalfBottom * scale,
        y: vpY + p * (height - vpY + 30),
        s: scale
      };
    };

    const drawVehicle = (cx, cy, w, h, bodyColor, trimColor, isLead, isTruck) => {
      // Headlight beam ahead
      if (isLead) {
        const beam = ctx.createLinearGradient(cx, cy - h * 0.3, cx, cy - h * 2.4);
        beam.addColorStop(0, "rgba(255, 255, 235, 0.34)");
        beam.addColorStop(1, "rgba(45, 212, 191, 0)");
        ctx.fillStyle = beam;
        ctx.beginPath();
        ctx.moveTo(cx - w * 0.45, cy - h * 0.1);
        ctx.lineTo(cx - w * 1.4, cy - h * 2.4);
        ctx.lineTo(cx + w * 1.4, cy - h * 2.4);
        ctx.lineTo(cx + w * 0.45, cy - h * 0.1);
        ctx.closePath();
        ctx.fill();
      }

      // Ground shadow
      ctx.fillStyle = "rgba(0, 0, 0, 0.58)";
      ctx.beginPath();
      ctx.ellipse(cx, cy + h * 0.06, w * 0.56, h * 0.14, 0, 0, Math.PI * 2);
      ctx.fill();

      // Tires
      const wheelW = w * 0.16;
      const wheelH = h * 0.28;
      ctx.fillStyle = "#090d0e";
      ctx.fillRect(cx - w * 0.45, cy - wheelH * 0.65, wheelW, wheelH);
      ctx.fillRect(cx + w * 0.45 - wheelW, cy - wheelH * 0.65, wheelW, wheelH);

      if (isTruck) {
        // Cargo box
        ctx.fillStyle = "#e2e8f0";
        drawRoundedRect(ctx, cx - w * 0.48, cy - h * 1.25, w * 0.96, h * 1.12, w * 0.05);
        ctx.fill();
        ctx.fillStyle = "#0d9488";
        ctx.fillRect(cx - w * 0.48, cy - h * 0.72, w * 0.96, h * 0.16);
      } else {
        // Body
        const bg = ctx.createLinearGradient(cx, cy - h, cx, cy);
        bg.addColorStop(0, bodyColor);
        bg.addColorStop(0.55, trimColor);
        bg.addColorStop(1, "#0f1e20");
        ctx.fillStyle = bg;
        drawRoundedRect(ctx, cx - w * 0.48, cy - h * 0.62, w * 0.96, h * 0.56, w * 0.09);
        ctx.fill();

        // Roof/cabin
        ctx.fillStyle = bodyColor;
        ctx.beginPath();
        ctx.moveTo(cx - w * 0.4, cy - h * 0.6);
        ctx.lineTo(cx - w * 0.28, cy - h);
        ctx.lineTo(cx + w * 0.28, cy - h);
        ctx.lineTo(cx + w * 0.4, cy - h * 0.6);
        ctx.closePath();
        ctx.fill();

        // Rear windshield
        ctx.fillStyle = "#0a2226";
        ctx.beginPath();
        ctx.moveTo(cx - w * 0.33, cy - h * 0.64);
        ctx.lineTo(cx - w * 0.24, cy - h * 0.92);
        ctx.lineTo(cx + w * 0.24, cy - h * 0.92);
        ctx.lineTo(cx + w * 0.33, cy - h * 0.64);
        ctx.closePath();
        ctx.fill();

        // Windshield sheen
        ctx.fillStyle = "rgba(45, 212, 191, 0.25)";
        ctx.beginPath();
        ctx.moveTo(cx - w * 0.2, cy - h * 0.9);
        ctx.lineTo(cx - w * 0.05, cy - h * 0.9);
        ctx.lineTo(cx - w * 0.16, cy - h * 0.66);
        ctx.lineTo(cx - w * 0.28, cy - h * 0.66);
        ctx.closePath();
        ctx.fill();
      }

      // Plate
      ctx.fillStyle = "#f8fafc";
      ctx.fillRect(cx - w * 0.12, cy - h * 0.32, w * 0.24, h * 0.1);

      // Glowing red taillights
      const tailY = cy - h * 0.44;
      [-0.34, 0.34].forEach((offset) => {
        const g = ctx.createRadialGradient(
          cx + w * offset, tailY, 1,
          cx + w * offset, tailY, w * 0.32
        );
        g.addColorStop(0, "rgba(255, 65, 85, 1)");
        g.addColorStop(0.35, "rgba(244, 63, 94, 0.5)");
        g.addColorStop(1, "rgba(244, 63, 94, 0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(cx + w * offset, tailY, w * 0.32, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.fillStyle = "#ff4d6d";
      ctx.fillRect(cx - w * 0.44, tailY - 2.5, w * 0.22, 5);
      ctx.fillRect(cx + w * 0.22, tailY - 2.5, w * 0.22, 5);

      // Asphalt red reflections
      const refl = ctx.createLinearGradient(cx, cy, cx, cy + h * 0.85);
      refl.addColorStop(0, "rgba(244, 63, 94, 0.35)");
      refl.addColorStop(1, "rgba(244, 63, 94, 0)");
      ctx.fillStyle = refl;
      ctx.fillRect(cx - w * 0.44, cy + 2, w * 0.22, h * 0.82);
      ctx.fillRect(cx + w * 0.22, cy + 2, w * 0.22, h * 0.82);

      // ADAS tracking brackets around lead SUV
      if (isLead) {
        const bx = cx - w * 0.6;
        const by = cy - h * 1.14;
        const bw = w * 1.2;
        const bh = h * 1.26;
        const cLen = 14;
        ctx.strokeStyle = "#2dd4bf";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(bx, by + cLen); ctx.lineTo(bx, by); ctx.lineTo(bx + cLen, by);
        ctx.moveTo(bx + bw - cLen, by); ctx.lineTo(bx + bw, by); ctx.lineTo(bx + bw, by + cLen);
        ctx.moveTo(bx + bw, by + bh - cLen); ctx.lineTo(bx + bw, by + bh); ctx.lineTo(bx + bw - cLen, by + bh);
        ctx.moveTo(bx + cLen, by + bh); ctx.lineTo(bx, by + bh); ctx.lineTo(bx, by + bh - cLen);
        ctx.stroke();

        ctx.fillStyle = "rgba(6, 19, 20, 0.82)";
        ctx.fillRect(bx, by - 22, 134, 18);
        ctx.font = "bold 10px 'JetBrains Mono', monospace";
        ctx.fillStyle = "#2dd4bf";
        ctx.fillText("AI TRACK • 68 km/h", bx + 6, by - 9);
      }
    };

    const drawOncoming = (p) => {
      const r = 4 + p.s * 24;
      [-0.78, 0.78].forEach((side) => {
        const lx = p.x + side * r;
        const g = ctx.createRadialGradient(lx, p.y, 1, lx, p.y, r * 2.2);
        g.addColorStop(0, "rgba(255, 252, 224, 1)");
        g.addColorStop(0.32, "rgba(253, 230, 138, 0.45)");
        g.addColorStop(1, "rgba(45, 212, 191, 0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(lx, p.y, r * 2.2, 0, Math.PI * 2);
        ctx.fill();
      });
    };

    const render = (now) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      t += dt;
      dashOffset = (dashOffset + dt * 1.45) % 1;

      const vpX = width * 0.46;
      const vpY = height * 0.42;
      const roadHalfBottom = Math.max(width * 0.52, 420);

      // Vivid dusk-teal sky
      const sky = ctx.createLinearGradient(0, 0, 0, vpY + 60);
      sky.addColorStop(0, "#081c20");
      sky.addColorStop(0.55, "#11373d");
      sky.addColorStop(1, "#1e6361");
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, width, height);

      // Soft horizon glow
      const sun = ctx.createRadialGradient(vpX, vpY, 12, vpX, vpY, width * 0.46);
      sun.addColorStop(0, "rgba(94, 234, 212, 0.45)");
      sun.addColorStop(0.4, "rgba(20, 184, 166, 0.16)");
      sun.addColorStop(1, "rgba(6, 19, 20, 0)");
      ctx.fillStyle = sun;
      ctx.fillRect(0, 0, width, height);

      // Drifting clouds
      clouds.forEach((cl) => {
        cl.x += cl.speed * dt;
        if (cl.x > 1.2) cl.x = -0.25;
        ctx.fillStyle = "rgba(153, 246, 228, 0.08)";
        ctx.beginPath();
        ctx.ellipse(cl.x * width, cl.y * height, cl.w * width * 0.5, 24, 0, 0, Math.PI * 2);
        ctx.fill();
      });

      // Distant hills
      ctx.fillStyle = "#0a2426";
      ctx.beginPath();
      ctx.moveTo(0, vpY + 12);
      ctx.quadraticCurveTo(width * 0.15, vpY - 62, width * 0.34, vpY - 4);
      ctx.quadraticCurveTo(width * 0.54, vpY - 76, width * 0.74, vpY - 6);
      ctx.quadraticCurveTo(width * 0.9, vpY - 44, width, vpY + 8);
      ctx.lineTo(width, height);
      ctx.lineTo(0, height);
      ctx.closePath();
      ctx.fill();

      // Roadside landscape
      const ground = ctx.createLinearGradient(0, vpY, 0, height);
      ground.addColorStop(0, "#0f2e2c");
      ground.addColorStop(1, "#071616");
      ctx.fillStyle = ground;
      ctx.fillRect(0, vpY, width, height - vpY);

      // Highway asphalt (rich visible slate!)
      const roadLeft = project(-1.85, 1, vpX, vpY, roadHalfBottom);
      const roadRight = project(1.85, 1, vpX, vpY, roadHalfBottom);
      const roadGrad = ctx.createLinearGradient(0, vpY, 0, height);
      roadGrad.addColorStop(0, "#243b3d");
      roadGrad.addColorStop(0.55, "#19292b");
      roadGrad.addColorStop(1, "#101b1c");
      ctx.fillStyle = roadGrad;
      ctx.beginPath();
      ctx.moveTo(vpX - 10, vpY);
      ctx.lineTo(vpX + 10, vpY);
      ctx.lineTo(roadRight.x, height);
      ctx.lineTo(roadLeft.x, height);
      ctx.closePath();
      ctx.fill();

      // Shoulder lines
      ctx.strokeStyle = "#2dd4bf";
      ctx.lineWidth = 3;
      [-1.58, 1.58].forEach((edge) => {
        const top = project(edge, 0.02, vpX, vpY, roadHalfBottom);
        const bot = project(edge, 1, vpX, vpY, roadHalfBottom);
        ctx.beginPath();
        ctx.moveTo(top.x, top.y);
        ctx.lineTo(bot.x, bot.y);
        ctx.stroke();
      });

      // Bright moving dashed lanes
      const dashCount = 12;
      ctx.strokeStyle = "#f0fdfa";
      [-0.52, 0.52].forEach((laneX) => {
        for (let i = 0; i < dashCount; i++) {
          const zStart = (i / dashCount + dashOffset / dashCount) % 1;
          const zEnd = Math.min(1, zStart + 0.048);
          if (zEnd <= zStart) continue;
          const p1 = project(laneX, zStart, vpX, vpY, roadHalfBottom);
          const p2 = project(laneX, zEnd, vpX, vpY, roadHalfBottom);
          ctx.lineWidth = Math.max(1.5, p2.s * 6);
          ctx.beginPath();
          ctx.moveTo(p1.x, p1.y);
          ctx.lineTo(p2.x, p2.y);
          ctx.stroke();
        }
      });

      // Passing streetlamps
      poles.forEach((post) => {
        post.z += dt * 0.52;
        if (post.z > 1) post.z -= 1;
        const base = project(post.side * 1.98, post.z, vpX, vpY, roadHalfBottom);
        const poleH = base.s * 200;
        ctx.strokeStyle = `rgba(148, 163, 184, ${0.35 + post.z * 0.5})`;
        ctx.lineWidth = Math.max(1, base.s * 5);
        ctx.beginPath();
        ctx.moveTo(base.x, base.y);
        ctx.lineTo(base.x, base.y - poleH);
        ctx.stroke();

        const lampR = 3 + base.s * 26;
        const lg = ctx.createRadialGradient(
          base.x, base.y - poleH, 1,
          base.x, base.y - poleH, lampR
        );
        lg.addColorStop(0, "rgba(255, 251, 235, 0.95)");
        lg.addColorStop(0.35, "rgba(94, 234, 212, 0.45)");
        lg.addColorStop(1, "rgba(20, 184, 166, 0)");
        ctx.fillStyle = lg;
        ctx.beginPath();
        ctx.arc(base.x, base.y - poleH, lampR, 0, Math.PI * 2);
        ctx.fill();
      });

      // Traffic vehicles sorted back-to-front
      traffic.forEach((car) => {
        car.z += dt * car.speed * car.dir;
        if (car.z > 1.08) car.z = 0.04;
        if (car.z < 0.03) car.z = 1.02;
      });
      const sorted = [...traffic].sort((a, b) => a.z - b.z);

      const leadZ = 0.54 + Math.sin(t * 0.55) * 0.04;
      const drawLead = () => {
        const lp = project(Math.sin(t * 1.1) * 0.06, leadZ, vpX, vpY, roadHalfBottom);
        drawVehicle(
          lp.x,
          lp.y + Math.sin(t * 7) * 1.6,
          64 + lp.s * 165,
          40 + lp.s * 94,
          "#cbd5e1",
          "#334155",
          true,
          false
        );
      };

      let leadDrawn = false;
      sorted.forEach((car) => {
        if (!leadDrawn && car.z > leadZ) {
          drawLead();
          leadDrawn = true;
        }
        const p = project(car.lane, car.z, vpX, vpY, roadHalfBottom);
        if (car.kind === "oncoming") {
          drawOncoming(p);
        } else {
          drawVehicle(
            p.x,
            p.y,
            40 + p.s * 145,
            26 + p.s * 82,
            car.body,
            car.trim,
            false,
            car.kind === "truck"
          );
        }
      });
      if (!leadDrawn) drawLead();

      // Subtle readability tint on left edge only (keeps road vivid!)
      const scrim = ctx.createLinearGradient(0, 0, width, 0);
      scrim.addColorStop(0, "rgba(6, 19, 20, 0.55)");
      scrim.addColorStop(0.45, "rgba(6, 19, 20, 0.10)");
      scrim.addColorStop(1, "rgba(6, 19, 20, 0.35)");
      ctx.fillStyle = scrim;
      ctx.fillRect(0, 0, width, height);

      animId = requestAnimationFrame(render);
    };

    animId = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener("resize", resize);
      if (ro) ro.disconnect();
    };
  }, []);

  if (LOCAL_VIDEO_SRC) {
    return (
      <>
        <video
          src={LOCAL_VIDEO_SRC}
          autoPlay
          loop
          muted
          playsInline
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            objectFit: "cover",
            zIndex: 0,
            pointerEvents: "none"
          }}
          aria-hidden="true"
        />
        <div
          style={{
            position: "absolute",
            inset: 0,
            zIndex: 0,
            pointerEvents: "none",
            background:
              "linear-gradient(90deg, rgba(6,19,20,0.68) 0%, rgba(6,19,20,0.28) 50%, rgba(6,19,20,0.62) 100%)"
          }}
          aria-hidden="true"
        />
      </>
    );
  }

  return (
    <canvas
      ref={canvasRef}
      style={{
        position: "absolute",
        inset: 0,
        width: "100%",
        height: "100%",
        display: "block",
        zIndex: 0,
        pointerEvents: "none"
      }}
      aria-hidden="true"
    />
  );
}
