/**
 * Continuous procedural arcade-runner soundtrack built with Chris Wilson's
 * sample-accurate Web Audio lookahead scheduler + vertical stem mixing
 * (drums, bass, chords, melody lead, power-up arp). Zero audio files, zero
 * external network, zero loop seams.
 */

export type MusicMode = "title" | "run" | "dead";

export interface MusicState {
  mode: MusicMode;
  combo: number;
  distance: number;
  power: "none" | "steam" | "magnet" | "protect";
  tension: number;
}

const TEMPO_BPM = 130;
const STEP_SECONDS = 60 / TEMPO_BPM / 4; // 16th note (~0.1154s)
const TOTAL_STEPS = 64; // 4 bars of 16th notes

// D Dorian / Kitchen Funk progression (4 bars: Dm9 -> G13 -> BbMaj7 -> A7sus4)
const BASS_NOTES = [
  // Bar 1: Dm (D2=73.42, C3=130.81, F2=87.31, A2=110)
  73.42, 0, 73.42, 0, 146.83, 0, 73.42, 130.81,
  73.42, 0, 87.31, 0, 110.0, 130.81, 146.83, 0,
  // Bar 2: G (G2=98.00, D3=146.83, F3=174.61)
  98.0, 0, 98.0, 0, 196.0, 0, 98.0, 174.61,
  98.0, 0, 123.47, 0, 146.83, 0, 174.61, 196.0,
  // Bar 3: Bb (Bb2=116.54, F3=174.61, A3=220.0)
  116.54, 0, 116.54, 0, 233.08, 0, 116.54, 174.61,
  116.54, 0, 146.83, 0, 174.61, 0, 220.0, 0,
  // Bar 4: A7sus4 -> C -> Dm turnaround
  110.0, 0, 110.0, 0, 220.0, 0, 110.0, 164.81,
  130.81, 0, 146.83, 0, 164.81, 0, 130.81, 0,
] as const;

const CHORD_STABS: readonly (readonly number[] | null)[] = [
  // Bar 1: Dm9 (F3, A3, C4, E4)
  [174.61, 220.0, 261.63, 329.63], null, null, [174.61, 220.0, 261.63],
  null, null, [174.61, 220.0, 329.63], null,
  null, null, [174.61, 220.0, 261.63], null,
  null, null, [196.0, 261.63, 329.63], null,
  // Bar 2: G13 (F3, B3, E4)
  [174.61, 246.94, 329.63], null, null, [174.61, 246.94, 293.66],
  null, null, [174.61, 246.94, 329.63], null,
  null, null, [174.61, 246.94, 293.66], null,
  null, null, [196.0, 246.94, 329.63], null,
  // Bar 3: BbMaj7 (D3, A3, D4, F4)
  [146.83, 220.0, 293.66, 349.23], null, null, [146.83, 220.0, 293.66],
  null, null, [146.83, 220.0, 349.23], null,
  null, null, [146.83, 220.0, 293.66], null,
  null, null, [174.61, 220.0, 349.23], null,
  // Bar 4: A7sus4 -> C9
  [164.81, 220.0, 293.66, 329.63], null, null, [164.81, 220.0, 293.66],
  null, null, [196.0, 261.63, 293.66], null,
  null, null, [196.0, 261.63, 329.63], null,
  null, null, [220.0, 261.63, 392.0], null,
];

// Catchy pentatonic / Dorian hook lead (Hz, 0 = rest)
const LEAD_NOTES = [
  587.33, 0, 523.25, 0, 440.0, 0, 523.25, 587.33,
  0, 659.25, 587.33, 0, 523.25, 440.0, 392.0, 0,
  440.0, 0, 493.88, 0, 587.33, 0, 659.25, 587.33,
  0, 523.25, 440.0, 0, 392.0, 0, 440.0, 0,
  587.33, 0, 698.46, 0, 659.25, 0, 587.33, 523.25,
  0, 587.33, 440.0, 0, 349.23, 0, 440.0, 0,
  523.25, 0, 587.33, 0, 659.25, 0, 783.99, 659.25,
  587.33, 0, 523.25, 440.0, 523.25, 0, 587.33, 0,
] as const;

const ARP_NOTES = [
  293.66, 349.23, 440.0, 587.33, 440.0, 349.23, 523.25, 587.33,
  392.0, 493.88, 587.33, 783.99, 587.33, 493.88, 659.25, 783.99,
] as const;

export class MusicEngine {
  private ctx: AudioContext | null = null;
  private noise: AudioBuffer | null = null;
  private musicBus: GainNode | null = null;
  private filter: BiquadFilterNode | null = null;
  private stems: Record<"drums" | "bass" | "chords" | "lead" | "arp", GainNode> | null = null;

  private timer: number | null = null;
  private running = false;
  private paused = false;
  private muted = false;
  private step = 0;
  private nextTime = 0;
  private state: MusicState = { mode: "title", combo: 0, distance: 0, power: "none", tension: 0 };

  attach(ctx: AudioContext, master: GainNode, noiseBuffer: AudioBuffer): void {
    if (this.ctx === ctx && this.musicBus) return;
    this.ctx = ctx;
    this.noise = noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 3800;
    filter.Q.value = 0.7;

    const bus = ctx.createGain();
    bus.gain.value = 0.24;
    filter.connect(bus).connect(master);

    const makeStem = (initial: number): GainNode => {
      const g = ctx.createGain();
      g.gain.value = initial;
      g.connect(filter);
      return g;
    };

    this.filter = filter;
    this.musicBus = bus;
    this.stems = {
      drums: makeStem(0.35),
      bass: makeStem(0.72),
      chords: makeStem(0.85),
      lead: makeStem(0.0),
      arp: makeStem(0.0),
    };
    this.applyMix();
  }

  start(): void {
    if (!this.ctx || !this.stems || this.running) return;
    this.running = true;
    this.step = 0;
    this.nextTime = this.ctx.currentTime + 0.05;
    if (!this.paused) this.startLoop();
  }

  setPaused(paused: boolean): void {
    if (this.paused === paused) return;
    this.paused = paused;
    if (paused) {
      this.stopLoop();
    } else if (this.running && this.ctx) {
      this.nextTime = this.ctx.currentTime + 0.05;
      this.startLoop();
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (!this.ctx || !this.musicBus) return;
    this.applyMix();
  }

  setState(next: MusicState): void {
    this.state = next;
    this.applyMix();
  }

  dispose(): void {
    this.stopLoop();
    this.running = false;
  }

  private startLoop(): void {
    if (this.timer !== null) return;
    this.timer = window.setInterval(() => this.tick(), 25);
  }

  private stopLoop(): void {
    if (this.timer === null) return;
    window.clearInterval(this.timer);
    this.timer = null;
  }

  private applyMix(): void {
    const ctx = this.ctx;
    const bus = this.musicBus;
    const filter = this.filter;
    const stems = this.stems;
    if (!ctx || !bus || !filter || !stems) return;

    const now = ctx.currentTime;
    const { mode, combo, distance, power, tension } = this.state;
    const activePower = power !== "none";

    let busTarget = 0.25;
    let cutoff = 12000;
    let drums = 0.95;
    let bass = 0.9;
    let chords = 0.82;
    let lead = 0.0;
    let arp = 0.0;

    if (mode === "title") {
      busTarget = 0.22;
      cutoff = 3600;
      drums = 0.35;
      bass = 0.7;
      chords = 0.85;
    } else if (mode === "dead") {
      busTarget = 0.19;
      cutoff = 850;
      drums = 0.45;
      bass = 0.65;
      chords = 0.72;
    } else {
      const duck = tension > 0.68 ? 0.76 : 1.0;
      busTarget = 0.28 * duck;
      cutoff = activePower ? 14500 : 10500;
      drums = 1.0;
      bass = 0.92;
      chords = 0.8;
      lead = combo >= 2 || distance >= 60 ? 0.66 : 0.22;
      arp = activePower ? 0.76 : 0.0;
    }

    if (this.muted) busTarget = 0;

    bus.gain.setTargetAtTime(busTarget, now, 0.08);
    filter.frequency.setTargetAtTime(cutoff, now, 0.12);
    stems.drums.gain.setTargetAtTime(drums, now, 0.12);
    stems.bass.gain.setTargetAtTime(bass, now, 0.12);
    stems.chords.gain.setTargetAtTime(chords, now, 0.12);
    stems.lead.gain.setTargetAtTime(lead, now, 0.14);
    stems.arp.gain.setTargetAtTime(arp, now, 0.1);
  }

  private tick(): void {
    const ctx = this.ctx;
    if (!ctx || !this.running || this.paused || this.muted || ctx.state !== "running") return;

    const horizon = ctx.currentTime + 0.12;
    // Prevent spiral-of-death bursts after tab switches
    if (this.nextTime < ctx.currentTime - 0.1) {
      this.nextTime = ctx.currentTime + 0.02;
    }
    while (this.nextTime < horizon) {
      this.scheduleStep(this.step, this.nextTime);
      this.nextTime += STEP_SECONDS;
      this.step = (this.step + 1) % TOTAL_STEPS;
    }
  }

  private scheduleStep(step: number, time: number): void {
    const ctx = this.ctx;
    const stems = this.stems;
    if (!ctx || !stems) return;

    const barStep = step % 16;

    // 1. Drums: four-on-the-floor kick, kitchen utensil rimshot on 2 & 4, brisk 16th hats
    if (barStep % 4 === 0) this.playKick(time, barStep === 0 ? 0.52 : 0.42);
    if (barStep === 4 || barStep === 12) this.playSnareRim(time);
    if (barStep % 2 === 0 || (this.state.mode === "run" && barStep === 15)) {
      this.playHat(time, barStep % 4 === 2 ? 0.16 : 0.09);
    }

    // 2. Bassline
    const bassFreq = BASS_NOTES[step];
    if (bassFreq > 0) this.playBass(time, bassFreq, STEP_SECONDS * 1.45);

    // 3. Staccato electric marimba chord stabs
    const chord = CHORD_STABS[step];
    if (chord) this.playChord(time, chord);

    // 4. Funk lead melody (only active when audible)
    const leadFreq = LEAD_NOTES[step];
    if (leadFreq > 0 && (this.state.mode === "run" && (this.state.combo >= 1 || this.state.distance >= 40))) {
      this.playLead(time, leadFreq, STEP_SECONDS * 1.6);
    }

    // 5. Power-up sparkle arpeggiator (active during Steam / Magnet / Protect)
    if (this.state.mode === "run" && this.state.power !== "none") {
      const arpFreq = ARP_NOTES[barStep];
      this.playArp(time, arpFreq);
    }
  }

  private playKick(time: number, level: number): void {
    const ctx = this.ctx!;
    const out = this.stems!.drums;
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(118, time);
    osc.frequency.exponentialRampToValueAtTime(46, time + 0.09);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(level, time + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.14);
    osc.connect(gain).connect(out);
    osc.start(time);
    osc.stop(time + 0.16);
  }

  private playSnareRim(time: number): void {
    const ctx = this.ctx!;
    const out = this.stems!.drums;
    // Crisp woodblock/rim tone
    const osc = ctx.createOscillator();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(260, time);
    osc.frequency.exponentialRampToValueAtTime(140, time + 0.05);
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.24, time);
    og.gain.exponentialRampToValueAtTime(0.001, time + 0.07);
    osc.connect(og).connect(out);
    osc.start(time);
    osc.stop(time + 0.08);

    if (this.noise) {
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = 1850;
      bp.Q.value = 1.6;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.22, time);
      ng.gain.exponentialRampToValueAtTime(0.001, time + 0.09);
      src.connect(bp).connect(ng).connect(out);
      src.start(time);
      src.stop(time + 0.11);
    }
  }

  private playHat(time: number, level: number): void {
    const ctx = this.ctx!;
    const out = this.stems!.drums;
    if (!this.noise) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 6500;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(level, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.038);
    src.connect(hp).connect(gain).connect(out);
    src.start(time);
    src.stop(time + 0.05);
  }

  private playBass(time: number, freq: number, dur: number): void {
    const ctx = this.ctx!;
    const out = this.stems!.bass;
    const osc = ctx.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(freq, time);
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(640, time);
    lp.frequency.exponentialRampToValueAtTime(220, time + dur);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(0.32, time + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, time + dur);
    osc.connect(lp).connect(gain).connect(out);
    osc.start(time);
    osc.stop(time + dur + 0.02);
  }

  private playChord(time: number, freqs: readonly number[]): void {
    const ctx = this.ctx!;
    const out = this.stems!.chords;
    for (let i = 0; i < freqs.length; i++) {
      const osc = ctx.createOscillator();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freqs[i], time);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, time);
      gain.gain.linearRampToValueAtTime(0.085, time + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.001, time + 0.14);
      osc.connect(gain).connect(out);
      osc.start(time);
      osc.stop(time + 0.16);
    }
  }

  private playLead(time: number, freq: number, dur: number): void {
    const ctx = this.ctx!;
    const out = this.stems!.lead;
    const osc = ctx.createOscillator();
    osc.type = "square";
    osc.frequency.setValueAtTime(freq, time);
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 1750;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(0.11, time + 0.014);
    gain.gain.exponentialRampToValueAtTime(0.001, time + dur);
    osc.connect(lp).connect(gain).connect(out);
    osc.start(time);
    osc.stop(time + dur + 0.02);
  }

  private playArp(time: number, freq: number): void {
    const ctx = this.ctx!;
    const out = this.stems!.arp;
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(freq * 2, time);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(0.11, time + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.085);
    osc.connect(gain).connect(out);
    osc.start(time);
    osc.stop(time + 0.1);
  }
}
