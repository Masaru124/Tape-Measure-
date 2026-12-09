/**
 * BladeSolver — 1D Euler-Bernoulli cantilever + spring-damper tape blade.
 *
 * The blade is a curve, not a rigid body. Up to the standout limit it is a stiff,
 * slightly drooping U-channel. Past it the channel flattens and a 75-degree hinge
 * develops, so the tip dives toward whatever is under the counter. Releasing the
 * input engages the return spring; the tip whips home with a snap.
 *
 * No allocation in update(). Curves are written into reused Float32Arrays.
 */

export const STANDOUT = 1.8;
export const MAX_EXTENSION = 2.62;
export const BUCKLE_RADIANS = (75 * Math.PI) / 180;
export const SAMPLE_COUNT = 33;

const EXTEND_ACCEL = 7.2;
const EXTEND_SPEED = 2.45;
const DANGER_SPEED = 1.5;
const SPRING_K = 190;
const SPRING_DAMP = 18;

export type BladeMode = "idle" | "extending" | "retracting" | "buckled";

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (t: number): number => t * t * (3 - 2 * t);

export interface BladeStep {
  /** Metres unspooled this step (positive while extending). */
  delta: number;
  /** True on the frame the blade finished snapping back into the case. */
  retracted: boolean;
}

export class BladeSolver {
  length = 0;
  speed = 0;
  mode: BladeMode = "idle";
  /** 0 = straight U-channel, 1 = fully folded at 75 degrees. */
  buckle = 0;
  /** Cross-section depth multiplier: 1 = U-channel, 0 = flat strip. */
  channel = 1;
  /** Tip in blade-local space: x forward, y down from the mouth. */
  tipX = 0;
  tipY = 0;

  private readonly curveX = new Float32Array(SAMPLE_COUNT);
  private readonly curveY = new Float32Array(SAMPLE_COUNT);

  get held(): boolean {
    return this.mode === "extending" || this.mode === "buckled";
  }

  get extended(): boolean {
    return this.length > 0.02;
  }

  reset(): void {
    this.length = 0;
    this.speed = 0;
    this.mode = "idle";
    this.buckle = 0;
    this.channel = 1;
    this.tipX = 0;
    this.tipY = 0;
    this.rebuildCurve();
  }

  /** Pointer down: start or resume unspooling. */
  press(): void {
    if (this.mode === "idle" || this.mode === "retracting") {
      this.mode = "extending";
      this.speed = Math.max(this.speed, 0.35);
    }
  }

  /** Pointer up without a latch: spring the blade home. */
  release(): void {
    if (this.mode === "idle") return;
    this.mode = "retracting";
    this.speed = -Math.max(6, Math.abs(this.speed) * 1.15);
  }

  /** Successful hook: the case leaves, the blade reels itself back in. */
  latch(): void {
    this.mode = "retracting";
    this.speed = -7.5;
  }

  update(dt: number, held: boolean): BladeStep {
    let delta = 0;
    let retracted = false;

    if (held) {
      if (this.mode === "retracting" || this.mode === "idle") this.mode = "extending";
      if (this.mode === "extending" || this.mode === "buckled") {
        const target = this.length > STANDOUT ? DANGER_SPEED : EXTEND_SPEED;
        if (this.speed < target) this.speed = Math.min(target, this.speed + EXTEND_ACCEL * dt);
        else this.speed = Math.max(target, this.speed - EXTEND_ACCEL * dt);
        this.length += this.speed * dt;
        delta = this.speed * dt;
        if (this.length >= MAX_EXTENSION) {
          this.length = MAX_EXTENSION;
          this.speed = 0;
          this.mode = "buckled";
        }
      }
    } else if (this.mode === "retracting" || (this.mode !== "idle" && this.length > 0)) {
      this.mode = "retracting";
      const accel = -SPRING_K * this.length - SPRING_DAMP * this.speed;
      this.speed += accel * dt;
      this.length += this.speed * dt;
      if (this.length <= 0) {
        this.length = 0;
        this.speed = 0;
        this.mode = "idle";
        retracted = true;
      }
    }

    this.buckle = clamp01((this.length - STANDOUT) / (MAX_EXTENSION - STANDOUT));
    // Approaching the limit already softens the channel; the buckle flattens it.
    const nearLimit = clamp01((this.length - STANDOUT * 0.8) / (STANDOUT * 0.2));
    this.channel = (1 - 0.18 * smooth(nearLimit)) * (1 - 0.82 * this.buckle);

    this.rebuildCurve();
    return { delta, retracted };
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
    const hinge = len * 0.42;
    const baseAngle = 0.05 * Math.pow(Math.min(len / STANDOUT, 1.5), 2);
    const bendAngle = BUCKLE_RADIANS * this.buckle;
    const ds = len / (SAMPLE_COUNT - 1);

    xs[0] = 0;
    ys[0] = 0;
    let x = 0;
    let y = 0;

    for (let i = 1; i < SAMPLE_COUNT; i++) {
      const s = i * ds;
      let angle = baseAngle * (s / len) * (s / len);
      if (s > hinge) {
        const k = (s - hinge) / (len - hinge + 1e-5);
        angle += bendAngle * smooth(k);
      }
      x += Math.cos(angle) * ds;
      y -= Math.sin(angle) * ds;
      xs[i] = x;
      ys[i] = y;
    }

    this.tipX = x;
    this.tipY = y;
  }
}
