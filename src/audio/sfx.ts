/**
 * Proceduralsound effects (docs/02 §14, docs/03 §8).
 *
 * No audio files: every sound is synthesised with WebAudio oscillators and noise
 * buffers generated in code. The graph is
 *
 *   voice -> gain -> compressor -> destination
 *
 * and voices are limited to a fixed pool (docs/03 §8: 6-8 simultaneous) so a wave of
 * 60 simultaneous deaths cannot clip or stutter on Safari/iOS.
 *
 * The module is inert until `unlock()` runs from a user gesture (browser autoplay
 * policy) and it fails silently on devices without WebAudio — audio must never be a
 * reason the game breaks.
 */

export type SfxId =
  | 'hit'
  | 'hitHeavy'
  | 'kill'
  | 'dash'
  | 'wardenHurt'
  | 'wardenDown'
  | 'wardenRevive'
  | 'leak'
  | 'waveStart'
  | 'ultimateReady'
  | 'build'
  | 'sell'
  | 'refuse'
  | 'ui';

export interface Sfx {
  /** Creates/resumes the AudioContext; safe to call repeatedly. */
  unlock(): void;
  play(id: SfxId, intensity?: number): void;
  setVolume(volume: number): void;
  /** Diagnostics for the debug overlay. */
  readonly activeVoices: number;
  readonly ready: boolean;
  dispose(): void;
}

const MAX_VOICES = 8;
/** Slight random delay avoids phase-stacking when 8 hits land on the same frame. */
const MIN_DELAY_MS = 10;
const MAX_DELAY_MS = 25;

interface VoiceSpec {
  readonly type: OscillatorType;
  readonly fromHz: number;
  readonly toHz: number;
  readonly duration: number;
  readonly gain: number;
  readonly noise: number;
}

const VOICES: Readonly<Record<SfxId, VoiceSpec>> = Object.freeze({
  hit: { type: 'square', fromHz: 420, toHz: 150, duration: 0.09, gain: 0.16, noise: 0.25 },
  hitHeavy: { type: 'sawtooth', fromHz: 240, toHz: 70, duration: 0.16, gain: 0.24, noise: 0.35 },
  kill: { type: 'triangle', fromHz: 180, toHz: 60, duration: 0.22, gain: 0.2, noise: 0.5 },
  dash: { type: 'sine', fromHz: 620, toHz: 240, duration: 0.14, gain: 0.14, noise: 0.1 },
  wardenHurt: { type: 'sawtooth', fromHz: 160, toHz: 90, duration: 0.18, gain: 0.2, noise: 0.2 },
  wardenDown: { type: 'sine', fromHz: 220, toHz: 45, duration: 0.7, gain: 0.26, noise: 0.15 },
  wardenRevive: { type: 'sine', fromHz: 180, toHz: 720, duration: 0.55, gain: 0.2, noise: 0.05 },
  leak: { type: 'square', fromHz: 120, toHz: 60, duration: 0.3, gain: 0.22, noise: 0.3 },
  waveStart: { type: 'triangle', fromHz: 130, toHz: 320, duration: 0.5, gain: 0.18, noise: 0.1 },
  ultimateReady: { type: 'triangle', fromHz: 320, toHz: 900, duration: 0.6, gain: 0.16, noise: 0.05 },
  ui: { type: 'sine', fromHz: 520, toHz: 520, duration: 0.06, gain: 0.1, noise: 0 },
  // P3 economy cues: two rising notes for a build, one falling note for a sale, and a
  // dry low thud for a refusal. All three are short enough to sit under combat.
  build: { type: 'triangle', fromHz: 330, toHz: 520, duration: 0.16, gain: 0.16, noise: 0 },
  sell: { type: 'triangle', fromHz: 440, toHz: 262, duration: 0.18, gain: 0.15, noise: 0 },
  refuse: { type: 'square', fromHz: 150, toHz: 110, duration: 0.12, gain: 0.1, noise: 0.1 },
});

export function createSfx(): Sfx {
  let context: AudioContext | null = null;
  let master: GainNode | null = null;
  let compressor: DynamicsCompressorNode | null = null;
  let noiseBuffer: AudioBuffer | null = null;
  let activeVoices = 0;
  let volume = 0.8;

  const ensureContext = (): boolean => {
    if (context) {
      if (context.state === 'suspended') void context.resume();
      return true;
    }
    try {
      const Ctor: typeof AudioContext | undefined =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return false;
      context = new Ctor();

      compressor = context.createDynamicsCompressor();
      compressor.threshold.value = -18;
      compressor.knee.value = 24;
      compressor.ratio.value = 8;
      compressor.attack.value = 0.003;
      compressor.release.value = 0.22;

      master = context.createGain();
      master.gain.value = volume;

      master.connect(compressor);
      compressor.connect(context.destination);

      // 0.4s of white noise, generated once and reused by every noisy voice.
      const length = Math.floor(context.sampleRate * 0.4);
      noiseBuffer = context.createBuffer(1, length, context.sampleRate);
      const channel = noiseBuffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) {
        // Deterministic pseudo-noise: a bug report sounds identical on replay.
        const n = Math.sin(i * 12.9898) * 43758.5453;
        channel[i] = (n - Math.floor(n)) * 2 - 1;
      }
      return true;
    } catch (error) {
      console.warn('[audio] WebAudio unavailable; running silent', error);
      context = null;
      return false;
    }
  };

  const play = (id: SfxId, intensity = 1): void => {
    if (!context || !master) return;
    if (activeVoices >= MAX_VOICES) return; // voice limiting (docs/03 §8)
    const spec = VOICES[id];
    if (!spec) return;

    const now = context.currentTime + (MIN_DELAY_MS + Math.random() * (MAX_DELAY_MS - MIN_DELAY_MS)) / 1000;
    const level = Math.max(0, Math.min(1.5, intensity));
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, spec.gain * level), now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + spec.duration);
    gain.connect(master);

    const oscillator = context.createOscillator();
    oscillator.type = spec.type;
    oscillator.frequency.setValueAtTime(spec.fromHz, now);
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, spec.toHz), now + spec.duration);
    oscillator.connect(gain);

    let noiseSource: AudioBufferSourceNode | null = null;
    if (spec.noise > 0 && noiseBuffer) {
      noiseSource = context.createBufferSource();
      noiseSource.buffer = noiseBuffer;
      const noiseGain = context.createGain();
      noiseGain.gain.value = spec.noise * level * 0.6;
      noiseSource.connect(noiseGain);
      noiseGain.connect(gain);
      noiseSource.start(now);
      noiseSource.stop(now + spec.duration);
    }

    activeVoices += 1;
    const release = (): void => {
      activeVoices = Math.max(0, activeVoices - 1);
      gain.disconnect();
      oscillator.disconnect();
      noiseSource?.disconnect();
    };
    oscillator.onended = release;
    oscillator.start(now);
    oscillator.stop(now + spec.duration + 0.02);
  };

  return {
    get activeVoices(): number {
      return activeVoices;
    },
    get ready(): boolean {
      return context !== null;
    },
    unlock(): void {
      ensureContext();
    },
    play,
    setVolume(next: number): void {
      volume = Math.max(0, Math.min(1, next));
      if (master) master.gain.value = volume;
    },
    dispose(): void {
      try {
        void context?.close();
      } catch {
        // Closing an already-closed context is not an error worth reporting.
      }
      context = null;
      master = null;
      compressor = null;
      noiseBuffer = null;
      activeVoices = 0;
    },
  };
}
