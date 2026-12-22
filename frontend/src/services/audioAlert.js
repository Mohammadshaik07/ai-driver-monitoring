/**
 * Upgraded Cockpit Sound & Voice Alert System.
 * - Multi-tone Web Audio API synthesizer with smooth frequency sweeps & pulsing alarms
 * - Optional Web Speech API voice announcements (English spoken warnings)
 * - Master volume control (0.0 - 1.0) and clean stop/cancellation (zero overlap)
 */

let audioCtx = null;
let activeNodes = [];
let lastSpokenAt = 0;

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

export function unlockAudio() {
  ensureContext();
}

export function stopAllAlerts() {
  activeNodes.forEach((node) => {
    try {
      node.stop();
      node.disconnect();
    } catch {
      // Ignore already stopped nodes
    }
  });
  activeNodes = [];
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore speech cancellation errors
    }
  }
}

function playTone(freqStart, freqEnd, startOffset, duration, gainPeak, type = "sine") {
  const ctx = ensureContext();
  if (!ctx) return;

  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;

  const t0 = ctx.currentTime + startOffset;
  osc.frequency.setValueAtTime(freqStart, t0);
  if (freqEnd !== freqStart) {
    osc.frequency.exponentialRampToValueAtTime(
      Math.max(40, freqEnd),
      t0 + duration
    );
  }

  const peak = Math.max(0.001, Math.min(0.85, gainPeak));
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.linearRampToValueAtTime(peak, t0 + 0.025);
  gain.gain.setValueAtTime(peak * 0.85, t0 + Math.max(0.03, duration - 0.05));
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(t0);
  osc.stop(t0 + duration + 0.03);

  activeNodes.push(osc);
  osc.onended = () => {
    activeNodes = activeNodes.filter((n) => n !== osc);
  };
}

function buildVoiceMessage(severity, category) {
  const cat = String(category || "").toLowerCase();
  if (cat.includes("distress") || cat.includes("cardiac")) {
    return "Emergency alert. Possible driver distress or unresponsiveness detected. Check the driver immediately.";
  }
  if (cat.includes("alcohol")) {
    return "Safety warning. Suspected impairment risk indicators detected. Pull over safely.";
  }
  if (cat.includes("drows")) {
    return severity === "CRITICAL" || severity === "HIGH"
      ? "Warning! Drowsiness detected. Please wake up and take a break."
      : "Caution. Early signs of fatigue detected.";
  }
  const bySev = {
    LOW: "Caution. Minor driver safety cue detected.",
    MEDIUM: "Warning. Please keep your eyes on the road.",
    HIGH: "Urgent warning! Driver alertness is critically low.",
    CRITICAL: "Emergency alert! Immediate driver attention required."
  };
  return bySev[severity] || "Driver safety alert.";
}

export function speakAlert(text, volume = 0.85, force = false) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  const now = Date.now();
  if (!force && now - lastSpokenAt < 5000) return;
  lastSpokenAt = now;

  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.rate = 1.04;
    utter.pitch = 1.0;
    utter.volume = Math.max(0.1, Math.min(1.0, Number(volume) || 0.8));
    window.speechSynthesis.speak(utter);
  } catch {
    // Ignore browser speech synthesis failures
  }
}

/**
 * Play a tiered cockpit alert sound + optional spoken voice alert.
 */
export function playAlertSound(
  severity,
  options = {}
) {
  // Backwards-compatible if caller passes boolean `muted` as 2nd arg
  const opts = typeof options === "boolean" ? { muted: options } : options;
  const {
    muted = false,
    voiceEnabled = true,
    volume = 0.75,
    category = "",
    message = "",
    forceVoice = false
  } = opts;

  if (muted) return;
  const vol = Math.max(0.05, Math.min(1.0, Number(volume) || 0.75));
  const sev = String(severity || "").toUpperCase();

  stopAllAlerts();

  if (sev === "LOW") {
    // Soft two-note cockpit chime
    playTone(587, 587, 0.0, 0.16, 0.18 * vol, "sine");
    playTone(880, 880, 0.14, 0.24, 0.16 * vol, "sine");
  } else if (sev === "MEDIUM") {
    // Pulsing radar double-beep
    playTone(720, 680, 0.0, 0.16, 0.28 * vol, "triangle");
    playTone(720, 680, 0.22, 0.16, 0.28 * vol, "triangle");
    playTone(880, 880, 0.44, 0.2, 0.26 * vol, "triangle");
  } else if (sev === "HIGH") {
    // Urgent alternating cockpit klaxon
    playTone(880, 660, 0.0, 0.2, 0.42 * vol, "sawtooth");
    playTone(660, 880, 0.22, 0.2, 0.42 * vol, "sawtooth");
    playTone(988, 740, 0.44, 0.22, 0.44 * vol, "sawtooth");
    playTone(740, 988, 0.68, 0.24, 0.44 * vol, "sawtooth");
  } else if (sev === "CRITICAL") {
    // Full emergency siren sweep (3 cycles)
    for (let i = 0; i < 3; i++) {
      const base = i * 0.56;
      playTone(640, 1320, base, 0.26, 0.52 * vol, "sawtooth");
      playTone(1320, 640, base + 0.27, 0.26, 0.52 * vol, "square");
    }
  }

  if (voiceEnabled && (sev === "MEDIUM" || sev === "HIGH" || sev === "CRITICAL" || forceVoice)) {
    const delayMs = sev === "CRITICAL" ? 550 : sev === "HIGH" ? 420 : 280;
    const spoken = message || buildVoiceMessage(sev, category);
    setTimeout(() => {
      speakAlert(spoken, vol, forceVoice);
    }, delayMs);
  }
}
