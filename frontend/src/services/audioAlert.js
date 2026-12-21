let audioCtx = null;

function ensureContext() {
  if (!audioCtx && typeof window !== "undefined") {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (AudioCtx) {
      audioCtx = new AudioCtx();
    }
  }
  if (audioCtx && audioCtx.state === "suspended") {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function beep(freq, startOffset, duration, volume = 0.14, type = "sine") {
  const ctx = ensureContext();
  if (!ctx) return;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(0.0001, ctx.currentTime + startOffset);
  gain.gain.exponentialRampToValueAtTime(volume, ctx.currentTime + startOffset + 0.02);
  gain.gain.exponentialRampToValueAtTime(
    0.0001,
    ctx.currentTime + startOffset + duration
  );
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(ctx.currentTime + startOffset);
  osc.stop(ctx.currentTime + startOffset + duration + 0.02);
}

export function playAlertSound(severity, muted = false) {
  if (muted) return;
  const sev = String(severity || "").toUpperCase();
  if (sev === "LOW") {
    beep(520, 0, 0.18, 0.08, "sine");
  } else if (sev === "MEDIUM") {
    beep(660, 0, 0.16, 0.12, "triangle");
    beep(660, 0.22, 0.16, 0.12, "triangle");
  } else if (sev === "HIGH") {
    beep(880, 0, 0.2, 0.18, "sawtooth");
    beep(740, 0.24, 0.2, 0.18, "sawtooth");
    beep(880, 0.48, 0.22, 0.18, "sawtooth");
  } else if (sev === "CRITICAL") {
    for (let i = 0; i < 4; i++) {
      beep(i % 2 === 0 ? 1040 : 720, i * 0.22, 0.2, 0.22, "square");
    }
  }
}
