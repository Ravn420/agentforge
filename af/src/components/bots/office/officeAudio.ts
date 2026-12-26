// Lightweight procedural Web Audio cues for Agent Office (strictly opt-in, off by default)

let ctx: AudioContext | null = null;
let humGain: GainNode | null = null;
let humOsc: OscillatorNode | null = null;
let enabled = false;

function ensureContext(): AudioContext | null {
  if (!enabled) return null;
  if (typeof window === "undefined") return null;
  if (!ctx) {
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    try {
      ctx = new AudioCtx();
    } catch {
      return null;
    }
  }
  if (ctx.state === "suspended") {
    void ctx.resume().catch(() => {});
  }
  return ctx;
}

export function setOfficeAudioEnabled(next: boolean): void {
  enabled = next;
  if (!next) {
    stopMcpHum();
    return;
  }
  const ac = ensureContext();
  if (ac) {
    // Soft confirmation tone
    playTone(520, 0.08, 0.035, "sine", 0);
  }
}

export function isOfficeAudioEnabled(): boolean {
  return enabled;
}

function playTone(
  freq: number,
  duration: number,
  peakGain: number,
  type: OscillatorType,
  delaySec: number
) {
  const ac = ensureContext();
  if (!ac) return;
  try {
    const now = ac.currentTime + delaySec;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(peakGain, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ac.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  } catch {
    // ignore audio playback restrictions
  }
}

export function playApprovalChime() {
  playTone(587.33, 0.18, 0.04, "sine", 0); // D5
  playTone(880, 0.24, 0.032, "sine", 0.09); // A5
}

export function playKanbanClick() {
  playTone(340, 0.06, 0.035, "triangle", 0);
}

export function playHandoffBlip() {
  playTone(440, 0.11, 0.028, "sine", 0);
  playTone(554.37, 0.13, 0.025, "sine", 0.07);
}

export function playBrainChime() {
  playTone(659.25, 0.12, 0.024, "sine", 0);
}

export function updateMcpRackHum(volume: number) {
  if (!enabled) {
    stopMcpHum();
    return;
  }
  const ac = ensureContext();
  if (!ac) return;
  const clamped = Math.max(0, Math.min(0.018, volume * 0.018));
  if (clamped < 0.001) {
    if (humGain) {
      humGain.gain.setTargetAtTime(0.0001, ac.currentTime, 0.18);
    }
    return;
  }
  if (!humOsc || !humGain) {
    try {
      humOsc = ac.createOscillator();
      humGain = ac.createGain();
      humOsc.type = "sine";
      humOsc.frequency.setValueAtTime(110, ac.currentTime);
      humGain.gain.setValueAtTime(0.0001, ac.currentTime);
      humOsc.connect(humGain);
      humGain.connect(ac.destination);
      humOsc.start();
    } catch {
      return;
    }
  }
  humGain.gain.setTargetAtTime(clamped, ac.currentTime, 0.2);
}

export function stopMcpHum() {
  if (humGain && ctx) {
    try {
      humGain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.05);
    } catch {}
  }
}

export function disposeOfficeAudio() {
  stopMcpHum();
  if (humOsc) {
    try {
      humOsc.stop();
      humOsc.disconnect();
    } catch {}
    humOsc = null;
  }
  if (humGain) {
    try {
      humGain.disconnect();
    } catch {}
    humGain = null;
  }
  if (ctx) {
    void ctx.close().catch(() => {});
    ctx = null;
  }
  enabled = false;
}
