export type StudioSoundKind = 'tap' | 'drop' | 'success';

let audioCtx: AudioContext | null = null;
let soundEnabled = true;

export function setStudioSoundEnabled(enabled: boolean) {
  soundEnabled = enabled;
}

export function isStudioSoundEnabled(): boolean {
  return soundEnabled;
}

function getContext(): AudioContext | null {
  if (!soundEnabled || typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctor) return null;
  if (!audioCtx) {
    try {
      audioCtx = new Ctor();
    } catch {
      return null;
    }
  }
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(
  ctx: AudioContext,
  startFreq: number,
  endFreq: number,
  delaySec: number,
  durationSec: number,
  peakGain: number,
  type: OscillatorType = 'sine',
) {
  const now = ctx.currentTime + delaySec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(startFreq, now);
  osc.frequency.exponentialRampToValueAtTime(
    Math.max(40, endFreq),
    now + durationSec,
  );
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(peakGain, now + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + durationSec + 0.01);
}

export function playStudioSound(kind: StudioSoundKind) {
  const ctx = getContext();
  if (!ctx) return;
  try {
    if (kind === 'tap') {
      playTone(ctx, 560, 260, 0, 0.045, 0.024, 'triangle');
    } else if (kind === 'drop') {
      playTone(ctx, 410, 650, 0, 0.065, 0.032, 'sine');
    } else if (kind === 'success') {
      playTone(ctx, 523.25, 523.25, 0, 0.14, 0.032, 'sine');
      playTone(ctx, 659.25, 659.25, 0.055, 0.15, 0.028, 'sine');
      playTone(ctx, 783.99, 783.99, 0.11, 0.2, 0.026, 'sine');
    }
  } catch {
    /* Audio playback is optional UX feedback and never blocks actions. */
  }
}
