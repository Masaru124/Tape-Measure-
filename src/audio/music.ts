/**
 * Endless kitchen-funk arcade soundtrack inspired by Subway Surfers:
 * 122 BPM swung breakbeat, bouncy slap bass with octave pops & chromatic
 * walk-ups, twangy surf-guitar plucks, punchy cartoon brass stabs, playful
 * marimba earworm hook, and shared stereo kitchen room ambience.
 *
 * 100% procedural Web Audio — zero external files, zero loop seams, and tight
 * Chris Wilson lookahead scheduling aligned to AudioContext.currentTime.
 */

export type MusicMode = "title" | "run" | "dead";

export interface MusicState {
  mode: MusicMode;
  combo: number;
  distance: number;
  power: "none" | "steam" | "magnet" | "protect";
  tension: number;
}

const TEMPO_BPM = 122;
const STEP_SECONDS = 60 / TEMPO_BPM / 4; // 16th note (~0.12295s)
const SWING_SECONDS = STEP_SECONDS * 0.16; // Bouncy funk 16th-note swing
const TOTAL_STEPS = 128; // 8 bars = seamless ~15.74s musical phrase

// Note frequencies in G Major / Mixolydian funk
const N = {
  G2: 98.0, A2: 110.0, B2: 123.47, C3: 130.81, D3: 146.83, E3: 164.81, F3: 174.61, Fs3: 185.0,
  G3: 196.0, A3: 220.0, Bb3: 233.08, B3: 246.94, C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, Fs4: 369.99,
  G4: 392.0, A4: 440.0, Bb4: 466.16, B4: 493.88, C5: 523.25, D5: 587.33, Eb5: 622.25, E5: 659.25, F5: 698.46, Fs5: 739.99,
  G5: 783.99, A5: 880.0, B5: 987.77,
} as const;

// 8-bar slap bass (0 = rest, positive = note Hz; negative = octave slap pop accent)
const BASS_LINE: readonly number[] = [
  // Bar 1 (G7 vamp)
  N.G2, 0, N.G2, -N.G3,  0, N.D3, N.F3, 0,  N.G2, 0, N.B2, 0,  N.D3, 0, N.F3, N.Fs3,
  // Bar 2 (G7 bounce)
  N.G2, 0, N.G2, -N.G3,  0, N.D3, N.F3, 0,  N.G2, 0, N.E3, 0,  N.F3, N.Fs3, N.G3, 0,
  // Bar 3 (C9 lift)
  N.C3, 0, N.C3, -N.G3,  0, N.E3, N.G3, 0,  N.C3, 0, N.Bb3, 0, N.G3, 0, N.E3, 0,
  // Bar 4 (G7 turnaround)
  N.G2, 0, N.G2, -N.G3,  0, N.D3, N.B2, 0,  N.D3, 0, N.E3, N.F3, N.Fs3, 0, N.D3, 0,
  // Bar 5 (D9 energetic push)
  N.D3, 0, N.D3, -N.A3,  0, N.F3, N.Fs3, 0, N.D3, 0, N.A2, 0,  N.B2, 0, N.C3, 0,
  // Bar 6 (C9 syncopated groove)
  N.C3, 0, N.C3, -N.G3,  0, N.E3, N.Bb3, 0, N.C3, 0, N.G3, 0,  N.E3, 0, N.D3, 0,
  // Bar 7 (G7 -> F7)
  N.G2, 0, N.G2, -N.G3,  0, N.D3, 0, N.F3,  0, N.F3, N.E3, 0,  N.D3, 0, N.C3, 0,
  // Bar 8 (D7#9 break + chromatic climb home)
  N.D3, 0, N.D3, -N.A3,  0, 0, N.G2, 0,     N.A2, 0, N.B2, 0,  N.D3, N.E3, N.Fs3, 0,
];

// Punchy brass stabs (bar 1-8 funk accents)
const BRASS_STABS: readonly (readonly number[] | null)[] = [
  // Bar 1
  [N.G4, N.B4, N.F5], null, null, null, null, null, [N.G4, N.B4, N.D5], null,
  null, null, null, null, [N.A4, N.C5, N.E5], null, null, null,
  // Bar 2
  [N.G4, N.B4, N.F5], null, null, null, null, null, [N.F4, N.A4, N.D5], null,
  null, null, null, null, null, null, [N.G4, N.D5, N.G5], null,
  // Bar 3
  [N.E4, N.Bb4, N.D5], null, null, null, null, null, [N.E4, N.G4, N.C5], null,
  null, null, null, null, [N.F4, N.A4, N.D5], null, null, null,
  // Bar 4
  [N.G4, N.B4, N.F5], null, null, null, null, null, [N.D4, N.Fs4, N.C5], null,
  null, null, null, null, null, null, null, null,
  // Bar 5
  [N.Fs4, N.C5, N.E5], null, null, null, null, null, [N.Fs4, N.A4, N.D5], null,
  null, null, [N.G4, N.B4, N.E5], null, null, null, null, null,
  // Bar 6
  [N.E4, N.Bb4, N.D5], null, null, null, null, null, [N.G4, N.C5, N.E5], null,
  null, null, null, null, [N.A4, N.D5, N.Fs5], null, null, null,
  // Bar 7
  [N.G4, N.B4, N.F5], null, null, null, null, null, null, null,
  [N.F4, N.A4, N.Eb5], null, null, null, null, null, [N.E4, N.G4, N.D5], null,
  // Bar 8
  [N.Fs4, N.C5, N.F5], null, null, null, null, null, null, null,
  null, null, null, null, [N.Fs4, N.A4, N.D5], null, null, null,
];

// Bright twangy surf-guitar 16th-note skank/riff (G Mixolydian)
const GUITAR_RIFF: readonly number[] = [
  // Bar 1: cheeky surf bounce
  N.G4, 0, N.B4, N.D5,  0, N.E5, N.D5, 0,  N.B4, 0, N.D5, 0,  N.F5, N.E5, N.D5, 0,
  // Bar 2
  N.G4, 0, N.B4, N.D5,  0, N.G5, 0, N.E5,  N.D5, 0, N.B4, 0,  N.A4, N.G4, 0, 0,
  // Bar 3 (C9)
  N.C5, 0, N.E5, N.G5,  0, N.E5, N.D5, 0,  N.C5, 0, N.Bb4, 0, N.G4, 0, N.E4, 0,
  // Bar 4
  N.G4, 0, N.B4, N.D5,  0, N.B4, N.G4, 0,  N.A4, 0, N.B4, 0,  N.D5, 0, 0, 0,
  // Bar 5 (D9)
  N.D5, 0, N.Fs5, N.A5, 0, N.Fs5, N.D5, 0, N.C5, 0, N.A4, 0,  N.D5, 0, N.E5, 0,
  // Bar 6 (C9)
  N.C5, 0, N.E5, N.G5,  0, N.E5, N.C5, 0,  N.Bb4, 0, N.G4, 0, N.C5, 0, N.D5, 0,
  // Bar 7 (G7)
  N.G5, 0, N.F5, N.E5,  0, N.D5, N.B4, 0,  N.G4, 0, N.F4, 0,  N.G4, 0, N.B4, 0,
  // Bar 8 (fill)
  N.D5, 0, N.C5, 0,     N.B4, 0, N.A4, 0,  N.G4, N.A4, N.B4, N.D5, 0, 0, 0, 0,
];

// Sticky playful marimba / brass call-and-response earworm hook
const HOOK_MELODY: readonly number[] = [
  // Phrase A (bars 1-2): ask & bounce
  N.G5, 0, N.E5, N.D5,  0, N.B4, N.D5, 0,  N.E5, 0, N.G5, 0,  N.E5, N.D5, N.B4, 0,
  N.G4, 0, N.B4, N.D5,  0, N.F5, N.E5, 0,  N.D5, 0, N.B4, 0,  N.G4, 0, 0, 0,
  // Phrase B (bars 3-4): lift & answer
  N.E5, 0, N.G5, N.E5,  0, N.C5, N.Bb4, 0, N.G4, 0, N.C5, 0,  N.E5, 0, N.D5, 0,
  N.G5, 0, N.E5, N.D5,  0, N.B4, N.A4, 0,  N.G4, 0, 0, 0,     0, 0, 0, 0,
  // Phrase C (bars 5-6): hype chorus climb
  N.A5, 0, N.Fs5, N.D5, 0, N.E5, N.Fs5, 0, N.A5, 0, N.G5, 0,  N.Fs5, 0, N.D5, 0,
  N.G5, 0, N.E5, N.C5,  0, N.D5, N.E5, 0,  N.G5, 0, N.F5, 0,  N.E5, 0, N.D5, 0,
  // Phrase D (bars 7-8): playful cadence + drum break
  N.G5, 0, N.F5, 0,     N.E5, 0, N.D5, 0,  N.C5, 0, N.B4, 0,  N.A4, 0, N.G4, 0,
  N.D5, 0, 0, N.C5,     N.B4, 0, N.A4, 0,  N.G4, 0, 0, 0,     0, 0, 0, 0,
];

const POWER_ARP: readonly number[] = [
  N.G4, N.B4, N.D5, N.G5, N.D5, N.B4, N.F5, N.D5,
  N.C5, N.E5, N.G5, N.B5, N.G5, N.E5, N.A5, N.G5,
];

function createKitchenImpulse(ctx: AudioContext): AudioBuffer {
  const dur = 0.36;
  const len = Math.floor(ctx.sampleRate * dur);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) {
      const t = i / len;
      const env = (1 - t) ** 2.6;
      // Warm early reflections + soft airy room tail
      const early = i < 1600 && i % 211 === (ch * 73) ? 0.55 : 0;
      data[i] = ((Math.random() * 2 - 1) * 0.65 + early) * env * 0.45;
    }
  }
  return buf;
}

export class MusicEngine {
  private ctx: AudioContext | null = null;
  private noise: AudioBuffer | null = null;
  private musicBus: GainNode | null = null;
  private filter: BiquadFilterNode | null = null;
  private stems: Record<"drums" | "bass" | "guitar" | "brass" | "hook" | "arp", GainNode> | null = null;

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
    filter.frequency.value = 14000;
    filter.Q.value = 0.65;

    const bus = ctx.createGain();
    bus.gain.value = 0.58;
    filter.connect(bus).connect(master);

    // Subtle tiled-kitchen stereo reverb + ping-pong delay return for wide acoustic space
    const roomConvolver = ctx.createConvolver();
    roomConvolver.buffer = createKitchenImpulse(ctx);
    const roomGain = ctx.createGain();
    roomGain.gain.value = 0.34;
    roomConvolver.connect(roomGain).connect(filter);

    const delayL = ctx.createDelay(0.5);
    const delayR = ctx.createDelay(0.5);
    delayL.delayTime.value = STEP_SECONDS * 1.5;
    delayR.delayTime.value = STEP_SECONDS * 3.0;
    const delayGain = ctx.createGain();
    delayGain.gain.value = 0.18;
    if (typeof ctx.createStereoPanner === "function") {
      const pL = ctx.createStereoPanner();
      pL.pan.value = -0.65;
      const pR = ctx.createStereoPanner();
      pR.pan.value = 0.65;
      delayL.connect(pL).connect(delayGain);
      delayR.connect(pR).connect(delayGain);
    } else {
      delayL.connect(delayGain);
      delayR.connect(delayGain);
    }
    delayGain.connect(roomConvolver);

    const makeStem = (initial: number, pan = 0, wet = 0.25, echo = false): GainNode => {
      const g = ctx.createGain();
      g.gain.value = initial;
      if (pan !== 0 && typeof ctx.createStereoPanner === "function") {
        const panner = ctx.createStereoPanner();
        panner.pan.value = pan;
        g.connect(panner);
        panner.connect(filter);
        if (wet > 0) {
          const send = ctx.createGain();
          send.gain.value = wet;
          panner.connect(send).connect(roomConvolver);
        }
        if (echo) {
          panner.connect(delayL);
          panner.connect(delayR);
        }
      } else {
        g.connect(filter);
        if (wet > 0) {
          const send = ctx.createGain();
          send.gain.value = wet;
          g.connect(send).connect(roomConvolver);
        }
      }
      return g;
    };

    this.filter = filter;
    this.musicBus = bus;
    this.stems = {
      drums: makeStem(0.55, 0, 0.22),
      bass: makeStem(0.9, 0, 0.05),
      guitar: makeStem(0.75, -0.45, 0.42, true),
      brass: makeStem(0.0, 0.42, 0.4, true),
      hook: makeStem(0.0, 0.16, 0.36, true),
      arp: makeStem(0.0, -0.32, 0.45, true),
    };
    this.applyMix();
  }

  start(): void {
    if (!this.ctx || !this.stems || this.running) return;
    this.running = true;
    this.step = 0;
    this.nextTime = this.ctx.currentTime + 0.04;
    if (!this.paused) this.startLoop();
  }

  setPaused(paused: boolean): void {
    if (this.paused === paused) return;
    this.paused = paused;
    if (paused) {
      this.stopLoop();
    } else if (this.running && this.ctx) {
      this.nextTime = this.ctx.currentTime + 0.04;
      this.startLoop();
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.applyMix();
  }

  setState(next: MusicState): void {
    this.state = next;
    this.applyMix();
  }

  /** Helper for offline WAV quality verification via earshot. */
  renderOffline(durationSeconds: number): void {
    let t = 0.02;
    let step = 0;
    while (t < durationSeconds - 0.12) {
      const swing = step % 2 === 1 ? SWING_SECONDS : 0;
      this.scheduleStep(step % TOTAL_STEPS, t + swing);
      t += STEP_SECONDS;
      step += 1;
    }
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

    let busTarget = 0.56;
    let cutoff = 15500;
    let drums = 1.0;
    let bass = 0.92;
    let guitar = 0.85;
    let brass = 0.78;
    let hook = 0.72;
    let arp = 0.0;

    if (mode === "title") {
      busTarget = 0.44;
      cutoff = 5200;
      drums = 0.48;
      bass = 0.78;
      guitar = 0.78;
      brass = 0.25;
      hook = 0.42;
    } else if (mode === "dead") {
      busTarget = 0.36;
      cutoff = 980;
      drums = 0.5;
      bass = 0.72;
      guitar = 0.65;
      brass = 0.2;
      hook = 0.0;
    } else {
      const duck = tension > 0.7 ? 0.78 : 1.0;
      busTarget = 0.58 * duck;
      cutoff = activePower ? 17500 : 15000;
      drums = 1.0;
      bass = 0.95;
      guitar = 0.88;
      brass = combo >= 1 || distance >= 20 ? 0.86 : 0.6;
      hook = combo >= 2 || distance >= 40 ? 0.82 : 0.52;
      arp = activePower ? 0.76 : 0.0;
    }

    if (this.muted) busTarget = 0;

    bus.gain.setTargetAtTime(busTarget, now, 0.07);
    filter.frequency.setTargetAtTime(cutoff, now, 0.11);
    stems.drums.gain.setTargetAtTime(drums, now, 0.1);
    stems.bass.gain.setTargetAtTime(bass, now, 0.1);
    stems.guitar.gain.setTargetAtTime(guitar, now, 0.1);
    stems.brass.gain.setTargetAtTime(brass, now, 0.12);
    stems.hook.gain.setTargetAtTime(hook, now, 0.12);
    stems.arp.gain.setTargetAtTime(arp, now, 0.09);
  }

  private tick(): void {
    const ctx = this.ctx;
    if (!ctx || !this.running || this.paused || this.muted || ctx.state !== "running") return;

    const horizon = ctx.currentTime + 0.12;
    if (this.nextTime < ctx.currentTime - 0.1) {
      this.nextTime = ctx.currentTime + 0.02;
    }
    while (this.nextTime < horizon) {
      const swing = this.step % 2 === 1 ? SWING_SECONDS : 0;
      this.scheduleStep(this.step, this.nextTime + swing);
      this.nextTime += STEP_SECONDS;
      this.step = (this.step + 1) % TOTAL_STEPS;
    }
  }

  private scheduleStep(step: number, time: number): void {
    const ctx = this.ctx;
    const stems = this.stems;
    if (!ctx || !stems) return;

    const bar = Math.floor(step / 16);
    const s = step % 16;
    // Dramatic hip-hop bar-8 turnaround break before beat 4 drum fill
    const inBreak = bar === 7 && s >= 6 && s <= 11;
    // Musical accent velocity curve (downbeat strong -> bounce offbeats lighter -> less metronomic)
    const accent = s === 0 ? 1.0 : s === 8 ? 0.92 : s % 4 === 0 ? 0.85 : 0.72;

    // 1. Driving Subway-Surfers funk breakbeat
    const kickHit = !inBreak && (s === 0 || s === 3 || s === 8 || s === 10 || (bar % 2 === 1 && s === 14));
    if (kickHit) this.playKick(time, (s === 0 ? 0.68 : 0.48) * accent);

    const snareHit = !inBreak && (s === 4 || s === 12);
    const ghostSnare = !inBreak && (s === 7 || s === 9 || s === 15);
    const fillSnare = bar === 7 && s >= 12;
    if (snareHit || fillSnare) {
      this.playSnare(time, bar === 7 && s >= 12 ? 0.38 + (s - 12) * 0.09 : 0.56);
    } else if (ghostSnare && this.state.mode === "run") {
      this.playSnare(time, 0.14);
    }

    // Crisp brushed tambourine/hats + playful kitchen cowbell
    if (!inBreak && (s % 2 === 0 || (this.state.mode === "run" && (s === 5 || s === 11 || s === 15)))) {
      const openHat = s === 14 && bar % 2 === 0;
      this.playHat(time, (openHat ? 0.23 : s % 4 === 2 ? 0.2 : 0.085) * accent, openHat);
    }
    if (!inBreak && (s === 2 || s === 6 || s === 11) && (bar % 2 === 1 || this.state.mode === "run")) {
      this.playCowbell(time, s === 6 ? 0.14 : 0.085);
    }

    // 2. Bouncy slap bassline
    const bassRaw = BASS_LINE[step];
    if (bassRaw !== 0 && !inBreak) {
      this.playSlapBass(time, Math.abs(bassRaw), STEP_SECONDS * 1.45, bassRaw < 0);
    }

    // 3. Sunny twangy surf-guitar pluck
    const gtr = GUITAR_RIFF[step];
    if (gtr > 0 && !inBreak) this.playSurfGuitar(time, gtr, STEP_SECONDS * 1.15);

    // 4. Punchy brass horn stabs
    const stab = BRASS_STABS[step];
    if (stab && !inBreak) this.playBrassStab(time, stab, STEP_SECONDS * 1.9);

    // 5. Sticky marimba/xylophone earworm hook
    const hookFreq = HOOK_MELODY[step];
    if (hookFreq > 0) this.playMarimbaHook(time, hookFreq, STEP_SECONDS * 1.5);

    // 6. Power-up sparkling arpeggiator
    if (!inBreak && this.state.mode === "run" && this.state.power !== "none") {
      this.playArp(time, POWER_ARP[s]);
    }
  }

  private playKick(time: number, level: number): void {
    const ctx = this.ctx!;
    const out = this.stems!.drums;
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(148, time);
    osc.frequency.exponentialRampToValueAtTime(48, time + 0.055);
    osc.frequency.exponentialRampToValueAtTime(38, time + 0.14);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(level, time + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.16);
    osc.connect(gain).connect(out);
    osc.start(time);
    osc.stop(time + 0.18);

    // Crisp beater click transient so kick cuts through small phone speakers
    if (this.noise) {
      const n = ctx.createBufferSource();
      n.buffer = this.noise;
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = 3200;
      bp.Q.value = 1.4;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(level * 0.25, time);
      ng.gain.exponentialRampToValueAtTime(0.001, time + 0.018);
      n.connect(bp).connect(ng).connect(out);
      n.start(time);
      n.stop(time + 0.025);
    }
  }

  private playSnare(time: number, level: number): void {
    const ctx = this.ctx!;
    const out = this.stems!.drums;
    const osc = ctx.createOscillator();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(220, time);
    osc.frequency.exponentialRampToValueAtTime(135, time + 0.055);
    const og = ctx.createGain();
    og.gain.setValueAtTime(level * 0.5, time);
    og.gain.exponentialRampToValueAtTime(0.001, time + 0.09);
    osc.connect(og).connect(out);
    osc.start(time);
    osc.stop(time + 0.1);

    if (this.noise) {
      const n = ctx.createBufferSource();
      n.buffer = this.noise;
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = 2250;
      bp.Q.value = 1.1;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(level * 0.55, time);
      ng.gain.exponentialRampToValueAtTime(0.001, time + 0.13);
      n.connect(bp).connect(ng).connect(out);
      n.start(time);
      n.stop(time + 0.15);
    }
  }

  private playHat(time: number, level: number, open: boolean): void {
    const ctx = this.ctx!;
    const out = this.stems!.drums;
    if (!this.noise) return;
    const n = ctx.createBufferSource();
    n.buffer = this.noise;
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = open ? 6200 : 7800;
    const g = ctx.createGain();
    g.gain.setValueAtTime(level, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + (open ? 0.13 : 0.042));
    n.connect(hp).connect(g).connect(out);
    n.start(time);
    n.stop(time + (open ? 0.15 : 0.055));
  }

  private playCowbell(time: number, level: number): void {
    const ctx = this.ctx!;
    const out = this.stems!.drums;
    for (const f of [562, 845]) {
      const osc = ctx.createOscillator();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(f, time);
      const g = ctx.createGain();
      g.gain.setValueAtTime(level * 0.55, time);
      g.gain.exponentialRampToValueAtTime(0.001, time + 0.085);
      osc.connect(g).connect(out);
      osc.start(time);
      osc.stop(time + 0.1);
    }
  }

  private playSlapBass(time: number, freq: number, dur: number, pop: boolean): void {
    const ctx = this.ctx!;
    const out = this.stems!.bass;
    const osc = ctx.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(pop ? freq * 0.92 : freq, time);
    if (pop) osc.frequency.exponentialRampToValueAtTime(freq, time + 0.025);

    const sub = ctx.createOscillator();
    sub.type = "triangle";
    sub.frequency.setValueAtTime(freq, time);

    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.Q.value = pop ? 4.2 : 2.2;
    lp.frequency.setValueAtTime(pop ? 2400 : 1250, time);
    lp.frequency.exponentialRampToValueAtTime(240, time + 0.085);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, time);
    g.gain.linearRampToValueAtTime(pop ? 0.34 : 0.3, time + 0.007);
    g.gain.exponentialRampToValueAtTime(0.001, time + dur);

    osc.connect(lp);
    sub.connect(lp);
    lp.connect(g).connect(out);
    osc.start(time);
    sub.start(time);
    osc.stop(time + dur + 0.02);
    sub.stop(time + dur + 0.02);
  }

  private playSurfGuitar(time: number, freq: number, dur: number): void {
    const ctx = this.ctx!;
    const out = this.stems!.guitar;
    const osc = ctx.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(freq, time);

    // Classic surf twang resonant peak + crisp pick decay
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(Math.min(4800, freq * 3.4), time);
    bp.frequency.exponentialRampToValueAtTime(freq * 1.4, time + dur);
    bp.Q.value = 1.6;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, time);
    g.gain.linearRampToValueAtTime(0.22, time + 0.005);
    g.gain.exponentialRampToValueAtTime(0.001, time + dur);

    osc.connect(bp).connect(g).connect(out);
    osc.start(time);
    osc.stop(time + dur + 0.02);
  }

  private playBrassStab(time: number, freqs: readonly number[], dur: number): void {
    const ctx = this.ctx!;
    const out = this.stems!.brass;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.Q.value = 1.8;
    lp.frequency.setValueAtTime(520, time);
    lp.frequency.exponentialRampToValueAtTime(3600, time + 0.024);
    lp.frequency.exponentialRampToValueAtTime(1600, time + dur);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, time);
    g.gain.linearRampToValueAtTime(0.22, time + 0.015);
    g.gain.exponentialRampToValueAtTime(0.001, time + dur);
    lp.connect(g).connect(out);

    for (let i = 0; i < freqs.length; i++) {
      for (const detune of [-7, 7]) {
        const osc = ctx.createOscillator();
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(freqs[i], time);
        osc.detune.value = detune;
        osc.connect(lp);
        osc.start(time);
        osc.stop(time + dur + 0.02);
      }
    }
  }

  private playMarimbaHook(time: number, freq: number, dur: number): void {
    const ctx = this.ctx!;
    const out = this.stems!.hook;
    const fund = ctx.createOscillator();
    fund.type = "sine";
    fund.frequency.setValueAtTime(freq, time);

    // Classic marimba 4x partial overtone burst on attack (wood bar resonance)
    const overtone = ctx.createOscillator();
    overtone.type = "triangle";
    overtone.frequency.setValueAtTime(freq * 3.98, time);
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.075, time);
    og.gain.exponentialRampToValueAtTime(0.001, time + 0.032);
    overtone.connect(og).connect(out);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, time);
    g.gain.linearRampToValueAtTime(0.21, time + 0.005);
    g.gain.exponentialRampToValueAtTime(0.001, time + dur);
    fund.connect(g).connect(out);

    fund.start(time);
    overtone.start(time);
    fund.stop(time + dur + 0.02);
    overtone.stop(time + 0.04);
  }

  private playArp(time: number, freq: number): void {
    const ctx = this.ctx!;
    const out = this.stems!.arp;
    const osc = ctx.createOscillator();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(freq * 2, time);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, time);
    g.gain.linearRampToValueAtTime(0.14, time + 0.005);
    g.gain.exponentialRampToValueAtTime(0.001, time + 0.09);
    osc.connect(g).connect(out);
    osc.start(time);
    osc.stop(time + 0.11);
  }
}
