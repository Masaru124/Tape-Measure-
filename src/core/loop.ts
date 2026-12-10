/**
 * Fixed-step accumulator for the 120 Hz simulation.
 *
 * A frame delta is clamped to 50 ms, so a tab switch or a slow frame cannot
 * explode the physics. The renderer reads `alpha` to interpolate between the
 * previous and current simulation states.
 */

export const FIXED_STEP = 1 / 120;
export const MAX_FRAME_DELTA = 0.05;
const MAX_STEPS = 8;

export class FixedStepLoop {
  private accumulator = 0;

  reset(): void {
    this.accumulator = 0;
  }

  /** Feed one frame delta in seconds and return how many fixed steps to run. */
  advance(deltaSeconds: number): number {
    let dt = deltaSeconds;
    if (!Number.isFinite(dt) || dt <= 0) return 0;
    if (dt > MAX_FRAME_DELTA) dt = MAX_FRAME_DELTA;

    this.accumulator += dt;
    let steps = 0;
    while (this.accumulator >= FIXED_STEP && steps < MAX_STEPS) {
      this.accumulator -= FIXED_STEP;
      steps += 1;
    }
    // Drop the remainder if an unusually slow frame still has work queued.
    if (this.accumulator >= FIXED_STEP) this.accumulator = 0;
    return steps;
  }

  /** 0 to 1 between the last and the next fixed step. */
  get alpha(): number {
    const value = this.accumulator / FIXED_STEP;
    return value < 0 ? 0 : value > 1 ? 1 : value;
  }
}
