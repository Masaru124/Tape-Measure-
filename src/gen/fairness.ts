/**
 * Fairness solver. For a table, tries every blade length a player could
 * release at (the latch window) and proves at least one lands safely on the
 * next table while clearing its ladle, vent, honey, saw, and coffee hazards.
 */

import {
  GRAVITY,
  LATCH_ASSIST,
  LATCH_RADIUS,
  LAUNCH_BASE,
  LAUNCH_K,
  LAUNCH_LIFT,
  MOUTH_X,
  PLAYER_Y,
} from "../sim/constants.ts";
import { inLadle, pathHitsHoney, pathHitsPuddle, pathHitsSaw, pathHitsVent } from "../sim/hazards.ts";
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

function hitsLadleOnArc(fromX: number, vx: number, to: PlatformSpec): boolean {
  const ladle = to.ladle;
  if (!ladle) return false;
  for (let offset = -ladle.radius; offset <= ladle.radius; offset += 0.06) {
    const sampleX = ladle.x + offset;
    const t = (sampleX - fromX) / vx;
    if (t <= 0 || t >= AIR_TIME) continue;
    const y = PLAYER_Y + LAUNCH_LIFT * t - 0.5 * GRAVITY * t * t;
    if (inLadle(ladle, sampleX, y)) return true;
  }
  return false;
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
    const vx = horizontalSpeed(held, from.metres);
    const x = from.standX + vx * AIR_TIME;
    if (landingAt(x, to) !== "table") continue;
    if (hitsLadleOnArc(from.standX, vx, to)) continue;
    if (to.puddle && pathHitsPuddle(to.puddle, x, to.standX)) continue;
    if (to.saw && pathHitsSaw(to.saw, x, to.standX, PLAYER_Y)) continue;
    if (to.vent && pathHitsVent(to.vent, x, to.standX)) continue;
    if (to.honey && pathHitsHoney(to.honey, x, to.standX)) continue;
    let room = Math.min(x - to.startX, to.endX - x);
    if (to.puddle) room = Math.min(room, x - (to.puddle.x + to.puddle.width * 0.45 + 0.04));
    if (to.saw) room = Math.min(room, x - (to.saw.x + to.saw.radius + 0.12));
    if (to.vent) room = Math.min(room, x - (to.vent.x + to.vent.radius));
    if (to.honey) room = Math.min(room, x - (to.honey.x + to.honey.width * 0.5));
    if (room > margin) {
      margin = room;
      length = held;
    }
  }
  return { ok: length !== null, length, margin, base, window: LATCH_WINDOW };
}
