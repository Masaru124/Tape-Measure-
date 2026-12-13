/**
 * Pure obstacle rules. No Three.js, DOM or audio: the run, generator fairness
 * solver, renderer and tests all call these so rules never drift.
 */

import type { CanSpec, HoneySpec, LadleSpec, PuddleSpec, SawSpec, VentSpec } from "../gen/types.ts";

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

/** Where the rolling can is at a given elapsed time on its table. */
export function canX(can: CanSpec, time: number): number {
  return can.x + (can.dir ?? -1) * can.speed * time;
}

/** True when the can touches the casing footprint. */
export function inCan(can: CanSpec, x: number, time: number): boolean {
  return Math.abs(canX(can, time) - x) <= can.radius + 0.16;
}

/** True when x is inside the coffee spill on the counter. */
export function inPuddle(puddle: PuddleSpec, x: number): boolean {
  return Math.abs(x - puddle.x) <= puddle.width * 0.45 + 0.04;
}

/** True when the casing touches the band saw blade on the counter lip. */
export function inSaw(saw: SawSpec, x: number, y: number): boolean {
  const dx = x - saw.x;
  const dy = y - (saw.y + 0.16);
  return dx * dx + dy * dy <= (saw.radius + 0.12) * (saw.radius + 0.12);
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

/** True when a slide from `from` to `to` crosses a vent grate. */
export function pathHitsVent(vent: VentSpec, from: number, to: number): boolean {
  const lo = Math.min(from, to);
  const hi = Math.max(from, to);
  return hi >= vent.x - vent.radius && lo <= vent.x + vent.radius;
}

/** True when a slide from `from` to `to` crosses a coffee spill. */
export function pathHitsPuddle(puddle: PuddleSpec, from: number, to: number): boolean {
  const half = puddle.width * 0.45 + 0.04;
  const lo = Math.min(from, to);
  const hi = Math.max(from, to);
  return hi >= puddle.x - half && lo <= puddle.x + half;
}

/** True when a grounded slide from `from` to `to` intersects a band saw. */
export function pathHitsSaw(saw: SawSpec, from: number, to: number, y: number): boolean {
  const dy = y - (saw.y + 0.16);
  const r = saw.radius + 0.12;
  if (Math.abs(dy) > r) return false;
  const dxMax = Math.sqrt(r * r - dy * dy);
  const lo = Math.min(from, to);
  const hi = Math.max(from, to);
  return hi >= saw.x - dxMax && lo <= saw.x + dxMax;
}
