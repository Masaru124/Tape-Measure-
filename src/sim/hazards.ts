/**
 * Pure obstacle rules. No Three.js, DOM or audio: the run and the tests both
 * call these, so a rule can never drift between them.
 */

import type { CanSpec, HoneySpec, LadleSpec, VentSpec } from "../gen/types.ts";

/** True when the casing stands over the grate. */
export function inVent(vent: VentSpec, x: number): boolean {
  return Math.abs(x - vent.x) <= vent.radius;
}

/** True when the casing is inside the ladle bowl. */
export function inLadle(ladle: LadleSpec, x: number, y: number): boolean {
  const dx = x - ladle.x;
  const dy = y - ladle.y;
  return dx * dx + dy * dy <= ladle.radius * ladle.radius;
}

/** Where the can is at a given run time. It rolls toward the player. */
export function canX(can: CanSpec, time: number): number {
  return can.x - can.speed * time;
}

/** True when the can touches the casing footprint. */
export function inCan(can: CanSpec, x: number, time: number): boolean {
  return Math.abs(canX(can, time) - x) <= can.radius + 0.16;
}

/** True when x is inside the honey patch. */
export function inHoney(honey: HoneySpec, x: number): boolean {
  return x >= honey.x - honey.width * 0.5 && x <= honey.x + honey.width * 0.5;
}

/** True when a slide from `from` to `to` drags across the honey patch. */
export function pathHitsHoney(honey: HoneySpec, from: number, to: number): boolean {
  const lo = Math.min(from, to) - 0.16;
  const hi = Math.max(from, to) + 0.16;
  return hi >= honey.x - honey.width * 0.5 && lo <= honey.x + honey.width * 0.5;
}
