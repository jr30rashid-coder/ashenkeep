/** محرك الصوت: مؤثرات إجرائية (Web Audio) + موسيقى أجواء */

export type SfxName =
  | 'uiClick' | 'uiDeny' | 'build' | 'upgrade' | 'sell'
  | 'shotSniper' | 'flame' | 'frost' | 'storm'
  | 'heroSlash' | 'heroHit' | 'abilityBlast' | 'abilityShield' | 'dash'
  | 'enemyDie' | 'enemyHit' | 'keepHit' | 'waveStart' | 'bossRoar'
  | 'levelUp' | 'victory' | 'defeat' | 'towerDestroyed';

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterSfx: GainNode | null = null;
  private masterMusic: GainNode | null = null;
  private musicTimer: number | null = null;
  private musicStep = 0;
  private started = false;

  sfxVolume = 0.7;
  musicVolume = 0.5;

  /** يجب استدعاؤه بعد تفاعل المستخدم (سياسة المتصفح) */
  unlock(): void {
    if (this.started) {
      void this.ctx?.resume();
      return;
    }
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    this.ctx = new Ctx();
    this.masterSfx = this.ctx.createGain();
    this.masterSfx.gain.value = this.sfxVolume;
    this.masterSfx.connect(this.ctx.destination);
    this.masterMusic = this.ctx.createGain();
    this.masterMusic.gain.value = this.musicVolume * 0.4;
    this.masterMusic.connect(this.ctx.destination);
    this.started = true;
  }

  setSfxVolume(v: number): void {
    this.sfxVolume = v;
    if (this.masterSfx) this.masterSfx.gain.value = v;
  }

  setMusicVolume(v: number): void {
    this.musicVolume = v;
    if (this.masterMusic) this.masterMusic.gain.value = v * 0.4;
  }

  private noiseBuffer(): AudioBuffer {
    const ctx = this.ctx!;
    const len = ctx.sampleRate * 0.5;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    return buf;
  }

  private tone(
    freq: number, dur: number,
    type: OscillatorType = 'sine',
    gain = 0.3, slideTo?: number, delay = 0,
  ): void {
    if (!this.ctx || !this.masterSfx) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo !== undefined) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(this.masterSfx);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  private noise(dur: number, gain = 0.2, filterFreq = 1200, delay = 0, type: BiquadFilterType = 'lowpass'): void {
    if (!this.ctx || !this.masterSfx) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer();
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = filterFreq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter).connect(g).connect(this.masterSfx);
    src.start(t0);
    src.stop(t0 + dur + 0.05);
  }

  play(name: SfxName): void {
    if (!this.ctx || !this.started) return;
    switch (name) {
      case 'uiClick':
        this.tone(660, 0.07, 'triangle', 0.18, 880);
        break;
      case 'uiDeny':
        this.tone(180, 0.16, 'square', 0.12, 120);
        break;
      case 'build':
        this.tone(220, 0.22, 'triangle', 0.25, 440);
        this.noise(0.18, 0.16, 900, 0.02);
        break;
      case 'upgrade':
        this.tone(440, 0.12, 'triangle', 0.2, 660);
        this.tone(660, 0.16, 'triangle', 0.2, 990, 0.09);
        break;
      case 'sell':
        this.tone(520, 0.1, 'sine', 0.18, 300);
        this.tone(300, 0.16, 'sine', 0.16, 180, 0.08);
        break;
      case 'shotSniper':
        this.tone(1400, 0.09, 'sawtooth', 0.14, 300);
        this.noise(0.06, 0.1, 3000, 0, 'highpass');
        break;
      case 'flame':
        this.noise(0.3, 0.12, 700);
        break;
      case 'frost':
        this.tone(1700, 0.25, 'sine', 0.1, 900);
        this.tone(2400, 0.2, 'sine', 0.06, 1400, 0.03);
        break;
      case 'storm':
        this.noise(0.22, 0.16, 4500, 0, 'highpass');
        this.tone(140, 0.2, 'sawtooth', 0.12, 60);
        break;
      case 'heroSlash':
        this.noise(0.14, 0.2, 2400, 0, 'bandpass');
        this.tone(300, 0.1, 'sawtooth', 0.1, 140);
        break;
      case 'heroHit':
        this.tone(200, 0.1, 'square', 0.14, 90);
        this.noise(0.08, 0.14, 1500);
        break;
      case 'abilityBlast':
        this.tone(90, 0.7, 'sawtooth', 0.3, 40);
        this.noise(0.6, 0.3, 500);
        this.tone(600, 0.4, 'sine', 0.14, 150, 0.05);
        break;
      case 'abilityShield':
        this.tone(320, 0.4, 'sine', 0.2, 640);
        this.tone(480, 0.5, 'sine', 0.12, 960, 0.08);
        break;
      case 'dash':
        this.noise(0.2, 0.18, 1800, 0, 'bandpass');
        this.tone(500, 0.16, 'triangle', 0.1, 900);
        break;
      case 'enemyDie':
        this.tone(260, 0.22, 'triangle', 0.16, 70);
        this.noise(0.16, 0.12, 900);
        break;
      case 'enemyHit':
        this.tone(150, 0.07, 'square', 0.1, 110);
        break;
      case 'keepHit':
        this.tone(70, 0.3, 'sawtooth', 0.24, 45);
        this.noise(0.24, 0.18, 400);
        break;
      case 'waveStart':
        this.tone(196, 0.5, 'triangle', 0.24, 196);
        this.tone(294, 0.5, 'triangle', 0.18, 294, 0.12);
        this.tone(392, 0.6, 'triangle', 0.16, 392, 0.24);
        break;
      case 'bossRoar':
        this.tone(60, 1.1, 'sawtooth', 0.34, 32);
        this.tone(92, 0.9, 'square', 0.2, 46, 0.06);
        this.noise(0.9, 0.24, 300);
        break;
      case 'levelUp':
        this.tone(523, 0.14, 'triangle', 0.2, 523);
        this.tone(659, 0.14, 'triangle', 0.2, 659, 0.11);
        this.tone(784, 0.24, 'triangle', 0.22, 784, 0.22);
        break;
      case 'victory':
        [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.4, 'triangle', 0.22, f, i * 0.16));
        break;
      case 'defeat':
        [392, 330, 262, 196].forEach((f, i) => this.tone(f, 0.5, 'sawtooth', 0.18, f * 0.97, i * 0.2));
        break;
      case 'towerDestroyed':
        this.tone(130, 0.4, 'square', 0.2, 50);
        this.noise(0.35, 0.2, 700);
        break;
    }
  }

  /** موسيقى أجواء: تدرّج أكوردات بطيء + نَفَس */
  startMusic(): void {
    if (!this.ctx || !this.masterMusic || this.musicTimer !== null) return;
    const ctx = this.ctx;
    const chords = [
      [110, 164.81, 220, 261.63], // Am
      [87.31, 130.81, 174.61, 220], // F
      [98, 146.83, 196, 246.94],    // G
      [130.81, 164.81, 196, 261.63], // C/E-ish
    ];
    const playChord = () => {
      if (!this.ctx || !this.masterMusic) return;
      const chord = chords[this.musicStep % chords.length];
      this.musicStep++;
      const t0 = ctx.currentTime;
      for (const f of chord) {
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.value = f;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0, t0);
        g.gain.linearRampToValueAtTime(0.05, t0 + 1.4);
        g.gain.linearRampToValueAtTime(0.0001, t0 + 4.6);
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 700;
        osc.connect(filter).connect(g).connect(this.masterMusic);
        osc.start(t0);
        osc.stop(t0 + 4.8);
      }
      // نَفَس رياح خافت
      const noise = ctx.createBufferSource();
      const len = ctx.sampleRate * 4;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * 0.4;
      noise.buffer = buf;
      const nf = ctx.createBiquadFilter();
      nf.type = 'bandpass';
      nf.frequency.value = 400;
      nf.Q.value = 0.6;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0, t0);
      ng.gain.linearRampToValueAtTime(0.03, t0 + 2);
      ng.gain.linearRampToValueAtTime(0.0001, t0 + 4.4);
      noise.connect(nf).connect(ng).connect(this.masterMusic);
      noise.start(t0);
      noise.stop(t0 + 4.6);
    };
    playChord();
    this.musicTimer = window.setInterval(playChord, 4500);
  }

  stopMusic(): void {
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }
}

export const audio = new AudioEngine();
