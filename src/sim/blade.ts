/**
 * Moment-based steel tape. Pure TypeScript.
 *
 * The old fixed 75-degree buckle is gone. The blade folds when its root
 * bending moment reaches capacity; the fold angle develops over time and the
 * visible sag follows S^2. No allocation in step().
 */

import {
  BLADE_WEIGHT,
  EXTEND_ACCEL,
  EXTEND_SPEED,
  FOLD_TIME,
  MAX_EXTENSION,
  RETRACT_MIN_SPEED,
  SAG_MAX,
  STANDOUT,
} from "./constants.ts";

export type BladeMode = "idle" | "extending" | "latched" | "retracting" | "folding" | "folded";

export const BLADE_SAMPLES = 33;

const clamp01 = (value: number): number => (value < 0 ? 0 : value > 1 ? 1 : value);
const smooth = (t: number): number => t * t * (3 - 2 * t);

export class Blade {
  length = 0;
  speed = 0;
  mode: BladeMode = "idle";
  /** S = M / M_crit. 1.0 is the fold threshold. */
  stability = 0;
  /** 0 = straight U-channel, 1 = flat strip during a fold. */
  channel = 1;
  /** Fold progress 0..1, used by the renderer. */
  foldT = 0;
  /** External tip force, set by the wind mutator in later phases. */
  tipForce = 0;

  tipX = 0;
  tipY = 0;
  /** Direction of the last curve segment, radians. */
  tipAngle = 0;

  /** One-shot flags consumed by the run. */
  justFolded = false;
  justRetracted = false;
  lastDelta = 0;

  private holdTime = 0;
  private readonly curveX = new Float32Array(BLADE_SAMPLES);
  private readonly curveY = new Float32Array(BLADE_SAMPLES);

  get held(): boolean {
    return this.mode === "extending" || this.mode === "latched" || this.mode === "folding";
  }

  get extended(): boolean {
    return this.length > 0.02;
  }

  /** Root bending moment, N m (unit weight). */
  get moment(): number {
    return 0.5 * BLADE_WEIGHT * this.length * this.length + this.tipForce * this.length;
  }

  /** Capacity at the standout limit. */
  get criticalMoment(): number {
    const stand = STANDOUT;
    return 0.5 * BLADE_WEIGHT * stand * stand;
  }

  reset(): void {
    this.length = 0;
    this.speed = 0;
    this.mode = "idle";
    this.stability = 0;
    this.channel = 1;
    this.foldT = 0;
    this.tipForce = 0;
    this.holdTime = 0;
    this.justFolded = false;
    this.justRetracted = false;
    this.lastDelta = 0;
    this.rebuildCurve();
  }

  press(): void {
    if (this.mode === "idle" || this.mode === "retracting") {
      this.mode = "extending";
      this.speed = Math.max(this.speed, 0.3);
      this.holdTime = 0;
    }
  }

  /** Release in mid-air. The spring pulls the blade home. */
  release(): void {
    if (this.mode === "idle" || this.mode === "folding" || this.mode === "folded") return;
    this.mode = "retracting";
    this.speed = -Math.max(RETRACT_MIN_SPEED, Math.abs(this.speed) * 1.15);
  }

  /**
   * Hold the tip on an anchor while the player keeps the pointer down.
   * The blade stays extended; the run launches on release.
   */
  latch(): void {
    this.mode = "latched";
    this.speed = 0;
    this.holdTime = 0;
    this.rebuildCurve();
  }

  /** Start the visual fold. The run decides recovery versus death. */
  beginFold(): void {
    if (this.mode === "folding" || this.mode === "folded") return;
    this.mode = "folding";
    this.speed = 0;
    this.foldT = 0;
    this.justFolded = true;
  }

  retract(): void {
    this.mode = "retracting";
    this.speed = -RETRACT_MIN_SPEED;
    this.foldT = 0;
  }

  step(dt: number): void {
    this.justFolded = false;
    this.justRetracted = false;
    this.lastDelta = 0;

    if (this.mode === "extending") {
      this.holdTime += dt;
      const target = Math.min(EXTEND_SPEED, EXTEND_ACCEL * this.holdTime);
      this.speed = target;
      const delta = this.speed * dt;
      this.length = Math.min(MAX_EXTENSION, this.length + delta);
      this.lastDelta = delta;
      this.stability = this.length / STANDOUT;
      this.stability = this.stability * this.stability;
      if (this.stability >= 1) {
        this.stability = 1;
        this.beginFold();
      }
    } else if (this.mode === "retracting") {
      // Critically damped spring; stable at 120 Hz.
      const accel = -190 * this.length - 18 * this.speed;
      this.speed += accel * dt;
      this.length = Math.max(0, this.length + this.speed * dt);
      if (this.length <= 0.0005) {
        this.length = 0;
        this.speed = 0;
        this.mode = "idle";
        this.justRetracted = true;
      }
      this.stability = Math.pow(this.length / STANDOUT, 2);
    } else if (this.mode === "folding") {
      this.foldT = clamp01(this.foldT + dt / FOLD_TIME);
      if (this.foldT >= 1) this.mode = "folded";
      this.stability = 1;
    } else if (this.mode === "folded") {
      this.foldT = 1;
      this.stability = 1;
    }

    if (this.mode !== "extending") {
      this.holdTime = 0;
    }

    const near = clamp01((this.length - STANDOUT * 0.8) / (STANDOUT * 0.2));
    this.channel = (1 - 0.2 * smooth(near)) * (1 - 0.82 * this.foldT);
    this.rebuildCurve();
  }

  getCurveX(): Float32Array {
    return this.curveX;
  }

  getCurveY(): Float32Array {
    return this.curveY;
  }

  private rebuildCurve(): void {
    const xs = this.curveX;
    const ys = this.curveY;
    const len = Math.max(this.length, 0.0001);
    const stability = clamp01(this.stability);
    const sag = SAG_MAX * stability * stability;
    const hinge = len * 0.42;
    const foldAngle = (Math.PI / 2) * smooth(this.foldT);
    const ds = len / (BLADE_SAMPLES - 1);

    xs[0] = 0;
    ys[0] = 0;
    let x = 0;
    let y = 0;
    let angle = 0;

    for (let i = 1; i < BLADE_SAMPLES; i++) {
      const s = i * ds;
      const t = s / len;
      angle = sag * t * t;
      if (s > hinge) {
        angle += foldAngle * smooth((s - hinge) / (len - hinge + 1e-5));
      }
      x += Math.cos(angle) * ds;
      y -= Math.sin(angle) * ds;
      xs[i] = x;
      ys[i] = y;
    }

    this.tipX = x;
    this.tipY = y;
    const dx = xs[BLADE_SAMPLES - 1] - xs[BLADE_SAMPLES - 2];
    const dy = ys[BLADE_SAMPLES - 1] - ys[BLADE_SAMPLES - 2];
    this.tipAngle = Math.atan2(dy, dx);
  }
}
