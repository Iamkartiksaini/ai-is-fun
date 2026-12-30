import { MouseEmote, WorldMode } from './types';

const PENTATONIC = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export class SpaceAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private droneGain: GainNode | null = null;
  private droneOscs: OscillatorNode[] = [];
  private ambientSources: AudioBufferSourceNode[] = [];
  private droneFilter: BiquadFilterNode | null = null;
  private boostGain: GainNode | null = null;
  private jungleBedGain: GainNode | null = null;
  private chirpTimer: number | null = null;
  private disposed = false;
  private worldMode: WorldMode = 'jungle';
  private muted = false;
  private rootMidi = 50;
  private unlocked = false;

  public unlock(): void {
    if (this.disposed) return;
    if (this.unlocked) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      this.ctx = new AudioCtx();
    } catch {
      return;
    }
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : 0.48;
    this.masterGain.connect(this.ctx.destination);

    // Subtle cosmic ambient pad
    this.droneFilter = this.ctx.createBiquadFilter();
    this.droneFilter.type = 'lowpass';
    this.droneFilter.frequency.value = 340;
    this.droneFilter.Q.value = 1.4;

    this.droneGain = this.ctx.createGain();
    this.droneGain.gain.value = 0.08;
    this.droneFilter.connect(this.droneGain);
    this.droneGain.connect(this.masterGain);

    const ratios = [0, 7, 12]; // Warm open fifth + octave
    ratios.forEach((semi, idx) => {
      if (!this.ctx || !this.droneFilter) return;
      const osc = this.ctx.createOscillator();
      osc.type = idx === 0 ? 'sawtooth' : 'triangle';
      osc.frequency.value = midiToFreq(this.rootMidi + semi - 12);
      osc.detune.value = (idx - 1) * 5;
      const og = this.ctx.createGain();
      og.gain.value = idx === 0 ? 0.38 : idx === 1 ? 0.25 : 0.2;
      osc.connect(og);
      og.connect(this.droneFilter);
      osc.start();
      this.droneOscs.push(osc);
    });

    // Looping soft filtered noise for Starlight Boost whoosh
    const bufferSize = this.ctx.sampleRate * 2;
    const noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = noiseBuffer;
    noise.loop = true;
    const bFilter = this.ctx.createBiquadFilter();
    bFilter.type = 'bandpass';
    bFilter.frequency.value = 540;
    bFilter.Q.value = 0.9;
    this.boostGain = this.ctx.createGain();
    this.boostGain.gain.value = 0;
    noise.connect(bFilter);
    bFilter.connect(this.boostGain);
    this.boostGain.connect(this.masterGain);
    noise.start();
    this.ambientSources.push(noise);

    // Soft rainforest canopy breeze ambience for Jungle mode
    const jNoise = this.ctx.createBufferSource();
    jNoise.buffer = noiseBuffer;
    jNoise.loop = true;
    const jFilter = this.ctx.createBiquadFilter();
    jFilter.type = 'lowpass';
    jFilter.frequency.value = 460;
    jFilter.Q.value = 0.7;
    this.jungleBedGain = this.ctx.createGain();
    this.jungleBedGain.gain.value = this.worldMode === 'jungle' ? 0.055 : 0;
    jNoise.connect(jFilter);
    jFilter.connect(this.jungleBedGain);
    this.jungleBedGain.connect(this.masterGain);
    jNoise.start();
    this.ambientSources.push(jNoise);

    this.applyWorldModeMix();
    this.scheduleBirdChirp();

    this.unlocked = true;
  }

  public setWorldMode(mode: WorldMode): void {
    this.worldMode = mode;
    this.applyWorldModeMix();
  }

  private applyWorldModeMix(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.droneGain) {
      this.droneGain.gain.setTargetAtTime(this.worldMode === 'jungle' ? 0.025 : 0.08, now, 0.25);
    }
    if (this.jungleBedGain) {
      this.jungleBedGain.gain.setTargetAtTime(this.worldMode === 'jungle' ? 0.055 : 0, now, 0.25);
    }
  }

  private scheduleBirdChirp(): void {
    if (this.disposed || this.chirpTimer !== null) return;
    this.chirpTimer = window.setTimeout(() => {
      this.chirpTimer = null;
      if (this.disposed || !this.ctx) return;
      if (this.masterGain && !this.muted && this.worldMode === 'jungle' && this.ctx.state === 'running') {
        this.playDistantBirdChirp();
      }
      this.scheduleBirdChirp();
    }, 3600 + Math.random() * 5200);
  }

  private playDistantBirdChirp(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const notes = Math.random() < 0.5 ? [0, 5] : [0, 4, 7];
    const baseFreq = 1650 + Math.random() * 750;
    notes.forEach((semi, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const t = now + idx * (0.09 + Math.random() * 0.04);
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      const f = baseFreq * Math.pow(2, semi / 12);
      osc.frequency.setValueAtTime(f * 0.92, t);
      osc.frequency.exponentialRampToValueAtTime(f * 1.14, t + 0.08);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0005, t);
      g.gain.linearRampToValueAtTime(0.022, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0005, t + 0.14);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.16);
    });
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.48, this.ctx.currentTime, 0.04);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setGalaxyRoot(midi: number): void {
    this.rootMidi = midi;
    if (!this.ctx || !this.droneOscs.length) return;
    const semis = [0, 7, 12];
    const now = this.ctx.currentTime;
    this.droneOscs.forEach((osc, i) => {
      osc.frequency.setTargetAtTime(midiToFreq(midi + semis[i] - 12), now, 0.8);
    });
  }

  public setBoostIntensity(amount: number): void {
    if (!this.ctx || !this.boostGain || !this.droneFilter) return;
    const now = this.ctx.currentTime;
    const clamped = Math.max(0, amount);
    const freqShift = Math.max(-110, amount * 580);
    this.boostGain.gain.setTargetAtTime(clamped * 0.14, now, 0.06);
    this.droneFilter.frequency.setTargetAtTime(Math.max(160, 320 + freqShift), now, 0.08);
  }

  public playCorePickup(combo: number): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const step = Math.min(combo, PENTATONIC.length - 1);
    const freq = midiToFreq(this.rootMidi + 12 + PENTATONIC[step]);

    // Crystalline bell tone (Space) or warm wooden marimba/kalimba tone (Jungle)
    const isJungle = this.worldMode === 'jungle';
    const osc = this.ctx.createOscillator();
    osc.type = isJungle ? 'triangle' : 'sine';
    const baseFreq = isJungle ? freq * 0.5 : freq;
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(isJungle ? baseFreq * 0.96 : baseFreq * 1.015, now + 0.16);

    const osc2 = this.ctx.createOscillator();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(isJungle ? freq * 1.5 : freq * 2, now);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.32, now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0008, now + 0.55);

    const g2 = this.ctx.createGain();
    g2.gain.setValueAtTime(0.001, now);
    g2.gain.linearRampToValueAtTime(0.11, now + 0.01);
    g2.gain.exponentialRampToValueAtTime(0.0008, now + 0.3);

    osc.connect(g);
    osc2.connect(g2);
    g.connect(this.masterGain);
    g2.connect(this.masterGain);
    osc.start(now);
    osc2.start(now);
    osc.stop(now + 0.58);
    osc2.stop(now + 0.32);
  }

  public playPowerup(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    [0, 4, 7, 12].forEach((semi, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const t = now + idx * 0.055;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = midiToFreq(this.rootMidi + 12 + semi);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.22, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 0.55);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.58);
    });
  }

  public playPortalReady(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    [0, 7, 12, 16].forEach((semi, i) => {
      if (!this.ctx || !this.masterGain) return;
      const t = now + i * 0.08;
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = midiToFreq(this.rootMidi + 12 + semi);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.2, t + 0.04);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 1.15);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 1.2);
    });
  }

  public playWarpJump(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;

    // Rising hyperspace sweep
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(midiToFreq(this.rootMidi - 12), now);
    osc.frequency.exponentialRampToValueAtTime(midiToFreq(this.rootMidi + 24), now + 1.25);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(180, now);
    filter.frequency.exponentialRampToValueAtTime(2800, now + 1.0);
    filter.frequency.exponentialRampToValueAtTime(420, now + 1.75);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.32, now + 0.5);
    g.gain.exponentialRampToValueAtTime(0.0008, now + 1.85);

    osc.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 1.9);

    // Sub boom at peak
    const sub = this.ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(120, now + 0.9);
    sub.frequency.exponentialRampToValueAtTime(34, now + 1.65);
    const sg = this.ctx.createGain();
    sg.gain.setValueAtTime(0.001, now + 0.9);
    sg.gain.linearRampToValueAtTime(0.45, now + 0.98);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 1.7);
    sub.connect(sg);
    sg.connect(this.masterGain);
    sub.start(now + 0.9);
    sub.stop(now + 1.72);
  }

  public playShieldBreak(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    [0, 5, 11].forEach((semi, i) => {
      if (!this.ctx || !this.masterGain) return;
      const t = now + i * 0.02;
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(midiToFreq(this.rootMidi + 19 + semi), t);
      osc.frequency.exponentialRampToValueAtTime(180 + i * 90, t + 0.35);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.18, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.38);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.4);
    });
  }

  public playGameOver(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const sub = this.ctx.createOscillator();
    sub.type = 'sawtooth';
    sub.frequency.setValueAtTime(140, now);
    sub.frequency.exponentialRampToValueAtTime(36, now + 0.85);
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(900, now);
    filter.frequency.exponentialRampToValueAtTime(95, now + 0.85);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.38, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.92);
    sub.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    sub.start(now);
    sub.stop(now + 0.95);
  }

  public playMouseEmote(kind: Exclude<MouseEmote, 'cool'>): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const notes =
      kind === 'joy'
        ? [12, 16, 19]
        : kind === 'hype'
        ? [7, 12, 19, 24]
        : kind === 'shock'
        ? [19, 13, 9]
        : kind === 'party'
        ? [12, 16, 19, 24, 28]
        : kind === 'peace'
        ? [12, 19, 24]
        : [12, 16, 21];

    notes.forEach((semi, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const t = now + idx * 0.05;
      const osc = this.ctx.createOscillator();
      osc.type = kind === 'shock' ? 'triangle' : 'sine';
      const base = midiToFreq(this.rootMidi + 12 + semi);
      osc.frequency.setValueAtTime(base, t);
      if (kind === 'joy' || kind === 'love') {
        osc.frequency.exponentialRampToValueAtTime(base * 1.12, t + 0.11);
      } else if (kind === 'shock') {
        osc.frequency.exponentialRampToValueAtTime(base * 0.78, t + 0.14);
      }
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.16, t + 0.014);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 0.24);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.26);
    });
  }

  public dispose(): void {
    this.disposed = true;
    if (this.chirpTimer !== null) {
      clearTimeout(this.chirpTimer);
      this.chirpTimer = null;
    }
    this.droneOscs.forEach((o) => {
      try {
        o.stop();
        o.disconnect();
      } catch {
        // already stopped
      }
    });
    this.droneOscs = [];
    this.ambientSources.forEach((s) => {
      try {
        s.stop();
        s.disconnect();
      } catch {
        // already stopped
      }
    });
    this.ambientSources = [];
    this.ctx?.close().catch(() => {});
    this.ctx = null;
  }
}
