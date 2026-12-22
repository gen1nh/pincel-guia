export type StudioSoundKind = 'success' | 'complete' | 'error';

let audioCtx: AudioContext | null = null;
let soundEnabled = false;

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
    if (kind === 'success') {
      // Gentle two-note completion chime (conclusão)
      playTone(ctx, 523.25, 523.25, 0, 0.14, 0.075, 'sine');
      playTone(ctx, 659.25, 659.25, 0.07, 0.2, 0.08, 'sine');
    } else if (kind === 'complete') {
      // Celebratory major triad + octave shimmer (parabenização / meta alcançada)
      playTone(ctx, 523.25, 523.25, 0, 0.14, 0.08, 'sine');
      playTone(ctx, 659.25, 659.25, 0.06, 0.16, 0.08, 'sine');
      playTone(ctx, 783.99, 783.99, 0.12, 0.18, 0.075, 'sine');
      playTone(ctx, 1046.5, 1046.5, 0.18, 0.28, 0.085, 'triangle');
    } else if (kind === 'error') {
      // Subtle low two-step alert (erro / falha)
      playTone(ctx, 260, 210, 0, 0.13, 0.075, 'triangle');
      playTone(ctx, 200, 155, 0.1, 0.18, 0.07, 'triangle');
    }
  } catch {
    /* Audio feedback is strictly non-blocking. */
  }
}
