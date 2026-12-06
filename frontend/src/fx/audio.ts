/**
 * Procedural sound design with the Web Audio API — zero audio files, zero download cost.
 * Every effect is synthesised from oscillators and a shared noise buffer; an ambient drone
 * reacts to the act and the console's corruption level.
 */
export type Sfx =
  | 'key'
  | 'approve'
  | 'delete'
  | 'quarantine'
  | 'error'
  | 'combo'
  | 'purchase'
  | 'denied'
  | 'signal'
  | 'escape'
  | 'caught'
  | 'note'
  | 'shred'
  | 'freeze'
  | 'purge'
  | 'infect'
  | 'alarm'
  | 'whisper'
  | 'type'
  | 'act';

const MIN_GAP: Partial<Record<Sfx, number>> = { key: 0.025, signal: 0.08, infect: 0.12, type: 0.03, purge: 0.04, caught: 0.05 };

class AudioEngine {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfxBus!: GainNode;
  private musicBus!: GainNode;
  private noise!: AudioBuffer;
  private last = new Map<Sfx, number>();
  private drone: { oscs: OscillatorNode[]; filter: BiquadFilterNode; gain: GainNode; lfo: OscillatorNode; pulse: GainNode } | null = null;
  private volumes = { master: 0.8, sfx: 0.9, music: 0.55 };

  /** Must be called from a user gesture (autoplay policy). Safe to call repeatedly. */
  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    const ctx = new Ctor({ latencyHint: 'interactive' });
    this.ctx = ctx;
    this.master = ctx.createGain();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    this.master.connect(comp).connect(ctx.destination);
    this.sfxBus = ctx.createGain();
    this.musicBus = ctx.createGain();
    this.sfxBus.connect(this.master);
    this.musicBus.connect(this.master);
    this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    this.applyVolumes();
  }

  setVolumes(master: number, sfx: number, music: number): void {
    this.volumes = { master, sfx, music };
    this.applyVolumes();
  }

  private applyVolumes(): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.volumes.master, t, 0.05);
    this.sfxBus.gain.setTargetAtTime(this.volumes.sfx, t, 0.05);
    this.musicBus.gain.setTargetAtTime(this.volumes.music * 0.5, t, 0.2);
  }

  suspend(hidden: boolean): void {
    if (!this.ctx) return;
    if (hidden) void this.ctx.suspend();
    else void this.ctx.resume();
  }

  // ── Building blocks ─────────────────────────────────────────────────────
  private env(gain: GainNode, t: number, attack: number, peak: number, decay: number): void {
    gain.gain.cancelScheduledValues(t);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(peak, t + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  }

  private tone(type: OscillatorType, f0: number, f1: number, t: number, dur: number, peak: number, pan = 0): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    this.env(g, t, 0.004, peak, dur);
    let node: AudioNode = osc.connect(g);
    if (pan !== 0) {
      const p = ctx.createStereoPanner();
      p.pan.value = pan;
      node = node.connect(p);
    }
    node.connect(this.sfxBus);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  private hiss(t: number, dur: number, peak: number, type: BiquadFilterType, f0: number, f1: number, q = 1): void {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(f0, t);
    filter.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = ctx.createGain();
    this.env(g, t, 0.003, peak, dur);
    src.connect(filter).connect(g).connect(this.sfxBus);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.05);
  }

  // ── Effects ─────────────────────────────────────────────────────────────
  play(name: Sfx, opts: { pitch?: number; pan?: number } = {}): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const t = ctx.currentTime;
    const gap = MIN_GAP[name];
    if (gap !== undefined && t - (this.last.get(name) ?? -1) < gap) return;
    this.last.set(name, t);
    const p = opts.pitch ?? 1;
    const pan = opts.pan ?? 0;

    switch (name) {
      case 'key':
        this.hiss(t, 0.025, 0.25, 'highpass', 3500, 2500);
        this.tone('square', 1800 * p, 1200 * p, t, 0.012, 0.05, pan);
        break;
      case 'approve':
        this.tone('sine', 620 * p, 640 * p, t, 0.09, 0.22, pan);
        this.tone('sine', 930 * p, 990 * p, t + 0.06, 0.14, 0.18, pan);
        this.hiss(t, 0.03, 0.12, 'highpass', 4000, 3000);
        break;
      case 'delete':
        this.hiss(t, 0.16, 0.32, 'bandpass', 2400, 280, 1.4);
        this.tone('sine', 140, 60, t, 0.14, 0.35, pan);
        break;
      case 'quarantine':
        this.tone('sawtooth', 180 * p, 720 * p, t, 0.22, 0.12, pan);
        this.tone('sine', 360 * p, 1440 * p, t + 0.02, 0.24, 0.12, pan);
        this.hiss(t, 0.25, 0.08, 'bandpass', 600, 4000, 6);
        break;
      case 'error':
        this.tone('square', 150, 120, t, 0.16, 0.14);
        this.tone('square', 155, 118, t + 0.02, 0.14, 0.1);
        break;
      case 'combo': {
        const base = 520 * p;
        [1, 1.25, 1.5].forEach((m, i) => this.tone('triangle', base * m, base * m, t + i * 0.045, 0.1, 0.12));
        break;
      }
      case 'purchase':
        this.tone('sine', 1320, 1320, t, 0.07, 0.15);
        this.tone('sine', 1760, 1760, t + 0.07, 0.16, 0.15);
        this.hiss(t, 0.05, 0.1, 'highpass', 6000, 6000);
        break;
      case 'denied':
        this.tone('triangle', 220, 200, t, 0.08, 0.15);
        this.tone('triangle', 180, 160, t + 0.1, 0.1, 0.15);
        break;
      case 'signal':
        this.tone('sine', 1760, 1700, t, 0.35, 0.09, pan);
        this.tone('sine', 1767, 1710, t, 0.35, 0.06, -pan);
        break;
      case 'escape':
        this.hiss(t, 0.6, 0.18, 'lowpass', 300, 4000, 0.8);
        this.tone('sawtooth', 55, 41, t, 0.7, 0.18);
        break;
      case 'caught':
        this.tone('sine', 1046 * p, 1046 * p, t, 0.12, 0.14, pan);
        this.tone('sine', 1568 * p, 1568 * p, t + 0.05, 0.22, 0.12, pan);
        break;
      case 'note':
        this.tone('sine', 880, 880, t, 0.1, 0.1);
        this.tone('sine', 1320, 1320, t + 0.09, 0.2, 0.08);
        break;
      case 'shred':
        this.hiss(t, 0.55, 0.4, 'bandpass', 5000, 400, 0.9);
        for (let i = 0; i < 6; i++) this.hiss(t + i * 0.06, 0.04, 0.2, 'highpass', 3000, 2000);
        this.tone('sine', 90, 40, t, 0.4, 0.3);
        break;
      case 'freeze':
        this.tone('sine', 1200, 300, t, 0.6, 0.12);
        this.tone('triangle', 2400, 600, t, 0.5, 0.05);
        break;
      case 'purge':
        this.tone('sawtooth', 900 * p, 120 * p, t, 0.18, 0.1, pan);
        this.hiss(t, 0.12, 0.12, 'highpass', 2000, 600);
        break;
      case 'infect':
        this.tone('square', 98, 92, t, 0.12, 0.05, pan);
        break;
      case 'alarm':
        for (let i = 0; i < 3; i++) {
          this.tone('sawtooth', 660, 660, t + i * 0.36, 0.16, 0.1);
          this.tone('sawtooth', 440, 440, t + i * 0.36 + 0.18, 0.16, 0.1);
        }
        break;
      case 'whisper':
        this.hiss(t, 0.9, 0.06, 'bandpass', 900, 1800, 9);
        this.hiss(t + 0.15, 0.7, 0.05, 'bandpass', 2400, 1100, 12);
        break;
      case 'type':
        this.hiss(t, 0.018, 0.12, 'highpass', 2500 * p, 2000);
        break;
      case 'act':
        this.tone('sine', 110, 55, t, 1.6, 0.25);
        this.tone('sine', 164.8, 82.4, t, 1.6, 0.15);
        this.hiss(t, 1.2, 0.08, 'lowpass', 2000, 100);
        break;
    }
  }

  // ── Ambient drone ───────────────────────────────────────────────────────
  startDrone(): void {
    const ctx = this.ctx;
    if (!ctx || this.drone) return;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    filter.Q.value = 3;
    const pulse = ctx.createGain();
    pulse.gain.value = 1;
    const oscs = [55, 55.4, 82.6].map((f, i) => {
      const o = ctx.createOscillator();
      o.type = i === 2 ? 'triangle' : 'sawtooth';
      o.frequency.value = f;
      o.connect(filter);
      o.start();
      return o;
    });
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.frequency.value = 0.07;
    lfoGain.gain.value = 180;
    lfo.connect(lfoGain).connect(filter.frequency);
    lfo.start();
    filter.connect(pulse).connect(gain).connect(this.musicBus);
    gain.gain.setTargetAtTime(0.32, ctx.currentTime, 2.5);
    this.drone = { oscs, filter, gain, lfo, pulse };
  }

  /** act 1–4, corruption 0–1. Higher acts detune the drone and open the filter. */
  setIntensity(act: number, corruption: number): void {
    const ctx = this.ctx;
    const d = this.drone;
    if (!ctx || !d) return;
    const t = ctx.currentTime;
    const detune = act >= 3 ? 38 + corruption * 60 : corruption * 25;
    d.oscs[1]?.detune.setTargetAtTime(detune, t, 1.5);
    d.oscs[2]?.frequency.setTargetAtTime(act >= 3 ? 77.8 : 82.6, t, 2);
    d.filter.frequency.setTargetAtTime(380 + corruption * 900 + (act === 4 ? 500 : 0), t, 1.2);
    d.lfo.frequency.setTargetAtTime(act === 4 ? 1.8 : act === 3 ? 0.5 : 0.07, t, 1);
    d.gain.gain.setTargetAtTime(act === 4 ? 0.42 : 0.32, t, 1);
  }

  stopDrone(): void {
    const ctx = this.ctx;
    const d = this.drone;
    if (!ctx || !d) return;
    d.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.6);
    const stopAt = ctx.currentTime + 3;
    for (const o of d.oscs) o.stop(stopAt);
    d.lfo.stop(stopAt);
    this.drone = null;
  }
}

export const audio = new AudioEngine();
