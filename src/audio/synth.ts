/**
 * Procedural Web Audio synthesis — no files, no network.
 *
 * Ratchet ticks are distance-driven (one click per 2 cm of unspool) with a
 * rate cap so a fast extension reads as a metallic zip rather than a buzz.
 * Snap, clack, latch, failure, pickup and clear cues are small node graphs
 * built on demand. The master gain is the single mute point used by the
 * Playables audio-enabled callback.
 */
import { MusicEngine, type MusicState } from "./music.ts";

export class AudioSynth {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private readonly music = new MusicEngine();
  private muted = false;
  private tickAccum = 0;
  private lastTickAt = 0;
  private lastTensionAt = 0;
  private readonly masterLevel = 0.52;

  get ready(): boolean {
    return this.ctx !== null && this.ctx.state === "running";
  }

  unlock(): void {
    if (!this.ctx) {
      const Ctor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      try {
        this.ctx = new Ctor();
      } catch {
        return;
      }
      const master = this.ctx.createGain();
      master.gain.value = this.muted ? 0 : this.masterLevel;
      const limiter = this.ctx.createDynamicsCompressor();
      limiter.threshold.value = -12;
      limiter.knee.value = 6;
      limiter.ratio.value = 12;
      limiter.attack.value = 0.003;
      limiter.release.value = 0.2;
      master.connect(limiter);
      limiter.connect(this.ctx.destination);
      this.master = master;

      const length = Math.floor(this.ctx.sampleRate * 0.4);
      const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buffer;
      this.music.attach(this.ctx, master, buffer);
      this.music.setMuted(this.muted);
    }
    if (this.ctx.state === "suspended") {
      void this.ctx.resume().then(() => this.music.start()).catch(() => undefined);
    } else if (this.ctx.state === "running") {
      this.music.start();
    }
  }

  setMuted(value: boolean): void {
    this.muted = value;
    this.music.setMuted(value);
    if (this.ctx && this.master) {
      this.master.gain.setTargetAtTime(value ? 0 : this.masterLevel, this.ctx.currentTime, 0.02);
    }
  }

  setMusic(state: MusicState): void {
    this.music.setState(state);
  }

  suspend(): void {
    this.music.setPaused(true);
    if (this.ctx && this.ctx.state === "running") {
      void this.ctx.suspend().catch(() => undefined);
    }
  }

  resume(): void {
    this.music.setPaused(false);
    if (this.ctx && this.ctx.state === "suspended") {
      void this.ctx.resume().then(() => this.music.start()).catch(() => undefined);
    } else if (this.ctx && this.ctx.state === "running") {
      this.music.start();
    }
  }

  /** Feed unspool distance; emits ratchet clicks every 2 cm. */
  ratchet(distance: number): void {
    if (!this.ctx || this.muted || distance <= 0) return;
    this.tickAccum += distance;
    const now = this.ctx.currentTime;
    if (this.tickAccum < 0.02 || now - this.lastTickAt < 0.035) return;
    this.tickAccum = 0;
    this.lastTickAt = now;
    this.click(0.16 + Math.random() * 0.07);
  }

  private click(gainValue: number): void {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master || !this.noiseBuffer) return;
    const now = ctx.currentTime;

    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const band = ctx.createBiquadFilter();
    band.type = "bandpass";
    band.frequency.value = 2600 + Math.random() * 900;
    band.Q.value = 9;
    const env = ctx.createGain();
    env.gain.setValueAtTime(gainValue, now);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.035);
    noise.connect(band).connect(env).connect(master);
    noise.start(now);
    noise.stop(now + 0.045);

    const blip = ctx.createOscillator();
    blip.type = "square";
    blip.frequency.setValueAtTime(1750 + Math.random() * 300, now);
    const blipGain = ctx.createGain();
    blipGain.gain.setValueAtTime(0.028, now);
    blipGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.02);
    blip.connect(blipGain).connect(master);
    blip.start(now);
    blip.stop(now + 0.025);
  }

  /** Crisp tactile button click on UI start/restart. */
  uiClick(): void {
    this.ping(980 + Math.random() * 80, 0.09, 0.055);
    this.burst(0.05, 2200, 0.03, 0.1);
  }

  /** Rising steel stress ping when blade approaches moment fold (>= 80%). */
  tension(stability: number): void {
    if (!this.ctx || this.muted || stability < 0.8) return;
    const now = this.ctx.currentTime;
    const interval = Math.max(0.08, 0.22 - (stability - 0.8) * 0.65);
    if (now - this.lastTensionAt < interval) return;
    this.lastTensionAt = now;
    const freq = 660 + (stability - 0.8) * 2400;
    this.ping(freq, 0.045, 0.045);
  }

  /** Release in mid-air: high-tension whip back into the case. */
  snap(): void {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master || this.muted) return;
    const now = ctx.currentTime;
    const pitch = 0.94 + Math.random() * 0.12;

    const osc = ctx.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(1150 * pitch, now);
    osc.frequency.exponentialRampToValueAtTime(190 * pitch, now + 0.26);
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(5200, now);
    filter.frequency.exponentialRampToValueAtTime(700, now + 0.26);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.3);
    osc.connect(filter).connect(gain).connect(master);
    osc.start(now);
    osc.stop(now + 0.32);

    this.burst(0.09, 1800 * pitch, 0.09, 0.12);
  }

  /** Blade seated back in the housing. */
  clack(): void {
    const pitch = 0.95 + Math.random() * 0.1;
    this.burst(0.1, 900 * pitch, 0.055, 0.08);
    this.ping(720 * pitch, 0.05, 0.09);
  }

  /** The tip found a hook: brass clack plus a rising zip. */
  latch(): void {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master || this.muted) return;
    const now = ctx.currentTime;
    const pitch = 0.96 + Math.random() * 0.08;
    this.burst(0.12, 2400 * pitch, 0.06, 0.11);
    this.ping(1280 * pitch, 0.12, 0.13);
    this.ping(1920 * pitch, 0.09, 0.08);

    const osc = ctx.createOscillator();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(240 * pitch, now);
    osc.frequency.exponentialRampToValueAtTime(980 * pitch, now + 0.22);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.1, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
    osc.connect(gain).connect(master);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  /** Buckled into the hazard. */
  fail(): void {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master || this.muted) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(210, now);
    osc.frequency.exponentialRampToValueAtTime(46, now + 0.55);
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(1400, now);
    filter.frequency.exponentialRampToValueAtTime(180, now + 0.5);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.6);
    osc.connect(filter).connect(gain).connect(master);
    osc.start(now);
    osc.stop(now + 0.62);
    this.burst(0.16, 420, 0.12, 0.2);
  }

  landing(): void {
    const pitch = 0.92 + Math.random() * 0.16;
    this.burst(0.14, 240 * pitch, 0.09, 0.09);
  }

  pickup(step = 0): void {
    const scale = [1.0, 1.122, 1.26, 1.498, 1.682, 2.0, 2.245, 2.52];
    const ratio = scale[Math.max(0, Math.floor(step)) % scale.length];
    const base = 784 * ratio;
    this.ping(base, 0.095, 0.1);
    this.ping(base * 1.5, 0.065, 0.08);
  }

  /** Bullseye latch shimmer ascending with consecutive perfect streaks. */
  perfect(streak = 1): void {
    const scale = [1.0, 1.122, 1.26, 1.498, 1.682, 2.0];
    const ratio = scale[Math.min(scale.length - 1, Math.max(0, streak - 1))];
    const root = 659.25 * ratio;
    this.ping(root, 0.13, 0.16);
    this.ping(root * 1.5, 0.11, 0.22, 0.035);
    this.ping(root * 2, 0.09, 0.28, 0.07);
  }

  /** Steam boost pickup / launch: short upward hiss-whistle. */
  boost(): void {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master || this.muted) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(280, now);
    osc.frequency.exponentialRampToValueAtTime(920, now + 0.16);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.12, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);
    osc.connect(gain).connect(master);
    osc.start(now);
    osc.stop(now + 0.26);
    this.burst(0.06, 1800, 0.08, 0.12);
  }

  /** Magnet pickup: soft electric hum. */
  magnet(): void {
    this.ping(330, 0.12, 0.16);
    this.ping(494, 0.1, 0.2, 0.04);
    this.ping(660, 0.08, 0.24, 0.08);
  }

  /** Protect pickup: shield chime. */
  protect(): void {
    this.ping(784, 0.12, 0.18);
    this.ping(988, 0.1, 0.22, 0.06);
  }

  /** Steam vent burst: a hissing noise swell. */
  steam(): void {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master || this.muted) return;
    const now = ctx.currentTime;
    const length = Math.floor(ctx.sampleRate * 0.45);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      const t = i / length;
      data[i] = (Math.random() * 2 - 1) * (1 - t) ** 1.6;
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = "highpass";
    filter.frequency.setValueAtTime(900, now);
    filter.frequency.linearRampToValueAtTime(2600, now + 0.4);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.45);
    source.connect(filter).connect(gain).connect(master);
    source.start(now);
    source.stop(now + 0.46);
  }

  /** Ladle bowl on steel: a bright clang with a short tail. */
  clang(): void {
    this.ping(1480, 0.2, 0.5);
    this.ping(2320, 0.13, 0.34);
    this.ping(760, 0.1, 0.22);
    this.burst(0.08, 3200, 0.09, 0.2);
  }

  /** Rolling can: a rattling bounce. */
  rattle(): void {
    this.burst(0.1, 700, 0.12, 0.16);
    this.ping(340, 0.12, 0.14);
    this.ping(290, 0.1, 0.18, 0.09);
    this.burst(0.09, 1100, 0.08, 0.12);
  }

  /** Honey: a wet squelch. */
  squelch(): void {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master || this.muted) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.exponentialRampToValueAtTime(70, now + 0.26);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.18, now + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.3);
    osc.connect(gain).connect(master);
    osc.start(now);
    osc.stop(now + 0.32);
  }

  /** The sponge saved the run: a short rising sting. */
  save(): void {
    this.ping(523.25, 0.18, 0.2);
    this.ping(783.99, 0.16, 0.22, 0.09);
    this.ping(1046.5, 0.14, 0.3, 0.18);
  }

  /** Personal best or major distance milestone fanfare. */
  milestone(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    for (let i = 0; i < notes.length; i++) {
      this.ping(notes[i], 0.18, 0.28, i * 0.065);
    }
  }

  /** Variable-ratio mystery jackpot arpeggio. */
  jackpot(): void {
    const notes = [659.25, 783.99, 880, 1046.5, 1318.51];
    for (let i = 0; i < notes.length; i++) {
      this.ping(notes[i], 0.16, 0.24, i * 0.05);
    }
  }

  /** The blade folds: a short falling triangle plus a damp thud. */
  fold(): void {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master || this.muted) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(72, now + 0.24);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.3);
    osc.connect(gain).connect(master);
    osc.start(now);
    osc.stop(now + 0.32);
    this.burst(0.1, 500, 0.14, 0.25);
  }

  private ping(frequency: number, gainValue: number, duration: number, delay = 0): void {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master || this.muted) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(frequency, now);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(gainValue, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain).connect(master);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  private burst(gainValue: number, frequency: number, duration: number, q: number): void {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master || !this.noiseBuffer || this.muted) return;
    const now = ctx.currentTime;
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = frequency;
    filter.Q.value = 1 / Math.max(q, 0.001);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(gainValue, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    noise.connect(filter).connect(gain).connect(master);
    noise.start(now);
    noise.stop(now + duration + 0.02);
  }
}
