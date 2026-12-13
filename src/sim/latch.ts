/**
 * Latch geometry: radius, +/-12 degree assist cone, coyote and input buffer
 * timers. Pure functions and a tiny state holder; no rendering dependencies.
 */

import { LATCH_ASSIST, LATCH_ASSIST_DEGREES, LATCH_RADIUS } from "./constants.ts";

export interface LatchTarget {
  x: number;
  y: number;
}

export interface LatchProbe {
  /** World-space tip and the direction of the last blade segment. */
  tipX: number;
  tipY: number;
  tipAngle: number;
  /** Current extension speed, used for the 100 ms input buffer. */
  speed: number;
}

export function pointDistance(x: number, y: number, target: LatchTarget): number {
  return Math.hypot(target.x - x, target.y - y);
}

export function distanceTo(probe: LatchProbe, target: LatchTarget): number {
  return pointDistance(probe.tipX, probe.tipY, target);
}

/** Angle between the blade direction and the vector from the tip to the anchor. */
export function aimError(probe: LatchProbe, target: LatchTarget): number {
  const ax = target.x - probe.tipX;
  const ay = target.y - probe.tipY;
  if (ax === 0 && ay === 0) return 0;
  let difference = Math.atan2(ay, ax) - probe.tipAngle;
  while (difference > Math.PI) difference -= Math.PI * 2;
  while (difference < -Math.PI) difference += Math.PI * 2;
  return Math.abs(difference);
}

export function withinAssistCone(probe: LatchProbe, target: LatchTarget): boolean {
  return aimError(probe, target) <= (LATCH_ASSIST_DEGREES * Math.PI) / 180;
}

/** The effective latch radius before timers. */
export function effectiveRadius(probe: LatchProbe, target: LatchTarget, bonus = 0): number {
  return LATCH_RADIUS + bonus + (withinAssistCone(probe, target) ? LATCH_ASSIST : 0);
}

/** True when the tip is physically inside the latch radius right now. */
export function inLatchRange(probe: LatchProbe, target: LatchTarget, bonus = 0): boolean {
  return distanceTo(probe, target) <= effectiveRadius(probe, target, bonus);
}

/**
 * Early release: if the tip will enter the radius during the next 100 ms of
 * extension, the press counts as a latch. This is the input buffer.
 */
export function inBufferWindow(probe: LatchProbe, target: LatchTarget, bonus = 0): boolean {
  const radius = effectiveRadius(probe, target, bonus);
  const predicted = distanceTo(probe, target) - Math.max(0, probe.speed) * 0.1;
  return predicted <= radius;
}

/** Coyote: a release just after the tip swept past the anchor still latches. */
export function inCoyoteRange(probe: LatchProbe, target: LatchTarget, bonus = 0): boolean {
  return distanceTo(probe, target) <= effectiveRadius(probe, target, bonus) * 1.5;
}
