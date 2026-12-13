/**
 * Fairness solver. For a table, tries every blade length a player could
 * release at (the latch window) and proves at least one lands on the next
 * table. Pure: same constants as the sim, no rendering.
 */

import {
  GRAVITY,
  LATCH_ASSIST,
  LATCH_RADIUS,
  LAUNCH_BASE,
  LAUNCH_K,
  LAUNCH_LIFT,
  MOUTH_X,
} from "../sim/constants.ts";
import { landingAt } from "../sim/landing.ts";
import type { PlatformSpec } from "./types.ts";

/** Air time of a full arc, in seconds. */
export const AIR_TIME = (2 * LAUNCH_LIFT) / GRAVITY;

/** Blade length the player is holding when the tip reaches the anchor. */
export function latchLength(from: PlatformSpec): number {
  return from.anchor.x - (from.standX + MOUTH_X);
}

/** Lengths a release can land on: the latch radius plus the assist cone. */
export const LATCH_WINDOW = LATCH_RADIUS + LATCH_ASSIST;

export function horizontalSpeed(length: number, metres = 0): number {
  const bonus = metres <= 150 ? 0 : Math.min(0.27, ((metres - 150) / 150) * 0.09);
  return LAUNCH_BASE + LAUNCH_K * length + bonus;
}

/** Where the case touches down for a release at this blade length. */
export function landingX(fromX: number, length: number, metres = 0): number {
  return fromX + horizontalSpeed(length, metres) * AIR_TIME;
}

export interface TableSolution {
  ok: boolean;
  /** The length with the most room to spare, or null when nothing clears. */
  length: number | null;
  /** Distance from the touchdown to the nearest table edge, in units. */
  margin: number;
  /** The length the player holds when the tip first reaches the anchor. */
  base: number;
  window: number;
}

export function solveTable(from: PlatformSpec, to: PlatformSpec, step = 0.02): TableSolution {
  const base = latchLength(from);
  let length: number | null = null;
  let margin = -Infinity;
  for (let held = base - LATCH_WINDOW; held <= base + LATCH_WINDOW + 1e-9; held += step) {
    if (held < 0.05) continue;
    const x = landingX(from.standX, held, from.metres);
    if (landingAt(x, to) !== "table") continue;
    const room = Math.min(x - to.startX, to.endX - x);
    if (room > margin) {
      margin = room;
      length = held;
    }
  }
  return { ok: length !== null, length, margin, base, window: LATCH_WINDOW };
}
