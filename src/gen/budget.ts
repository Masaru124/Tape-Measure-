/**
 * Difficulty budget and solvability inequality.
 *
 * Phase 1 uses a local ramp across the 150 m Kitchen slice so the whole
 * 0.45..0.92 band is exercised. Phase 2 replaces `rhoAt` with the saturating
 * d(s) curve from the blueprint.
 */

import { HOOK_OFFSET, MOUTH_X, RHO_MAX, RHO_MIN, STANDOUT, STAND_BACK, ZONE_METRES } from "../sim/constants.ts";

export function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

/** Fraction of base standout allowed for the required reach. */
export function rhoAt(metres: number): number {
  return RHO_MIN + (RHO_MAX - RHO_MIN) * clamp01(metres / ZONE_METRES);
}

/** Maximum horizontal reach from the mouth for a stand at this distance. */
export function maxReachAt(metres: number): number {
  return rhoAt(metres) * STANDOUT;
}

/** The offset from the platform edge to the blade mouth when standing back. */
export const STAND_TO_MOUTH = STAND_BACK - MOUTH_X;

/** Required reach from the mouth to an anchor at anchorX, from a stand at endX. */
export function requiredReach(endX: number, anchorX: number): number {
  return anchorX - (endX - STAND_BACK + MOUTH_X);
}

/** The largest gap usable at this distance, including the stand and hook offsets. */
export function maxGapAt(metres: number): number {
  return maxReachAt(metres) - STAND_TO_MOUTH - HOOK_OFFSET;
}

export function gapSolvable(endX: number, anchorX: number, metres: number): boolean {
  return requiredReach(endX, anchorX) <= maxReachAt(metres) + 1e-6;
}
