/**
 * Pure Web Audio API chime synthesizer for turn-approaching (position <= 2),
 * counter-called alerts, TV board advances, and staff QR check-in outcomes
 * without external sound asset dependencies.
 */

let sharedCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedCtx) {
    sharedCtx = new AudioCtx();
  }
  if (sharedCtx.state === "suspended") {
    void sharedCtx.resume();
  }
  return sharedCtx;
}

/** Explicit user-gesture unlock helper for TV displays & mobile browsers. */
export async function unlockAudio(): Promise<boolean> {
  const ctx = getAudioContext();
  if (!ctx) return false;
  try {
    await ctx.resume();
    return ctx.state === "running";
  } catch {
    return false;
  }
}

export function playTurnChime(kind: "approaching" | "called" | "points"): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  const notes =
    kind === "called"
      ? [587.33, 783.99, 1046.5] // D5 -> G5 -> C6 bright counter chime
      : kind === "approaching"
        ? [523.25, 659.25] // C5 -> E5 gentle nudge
        : [659.25, 880.0]; // E5 -> A5 reward ding

  const start = ctx.currentTime;
  notes.forEach((freq, idx) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, start + idx * 0.14);

    gain.gain.setValueAtTime(0.001, start + idx * 0.14);
    gain.gain.exponentialRampToValueAtTime(0.22, start + idx * 0.14 + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, start + idx * 0.14 + 0.36);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start + idx * 0.14);
    osc.stop(start + idx * 0.14 + 0.38);
  });
}

export type CheckInToneKind = "valid" | "replay" | "expired" | "wrong_store" | "invalid";

export function playCheckInTone(kind: CheckInToneKind): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  const start = ctx.currentTime;
  if (kind === "valid") {
    [523.25, 659.25, 783.99].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, start + idx * 0.09);
      gain.gain.setValueAtTime(0.001, start + idx * 0.09);
      gain.gain.exponentialRampToValueAtTime(0.22, start + idx * 0.09 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + idx * 0.09 + 0.24);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start + idx * 0.09);
      osc.stop(start + idx * 0.09 + 0.26);
    });
    return;
  }

  // Distinct low double-buzz for rejection states
  const freqs = kind === "expired" ? [320, 260] : [220, 180];
  freqs.forEach((freq, idx) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(freq, start + idx * 0.16);
    gain.gain.setValueAtTime(0.001, start + idx * 0.16);
    gain.gain.exponentialRampToValueAtTime(0.14, start + idx * 0.16 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, start + idx * 0.16 + 0.14);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start + idx * 0.16);
    osc.stop(start + idx * 0.16 + 0.15);
  });
}
