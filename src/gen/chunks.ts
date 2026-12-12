/**
 * Hand-authored, parameterized Kitchen templates. Each is tiny data.
 * Gaps never exceed the Phase 1 reach budget: the hardest is 1.45 m, which is
 * inside 0.92 * 1.8 m standout after the stand-back and hook offsets.
 *
 * `minMetres` gates a template behind a distance, `room` names the room it
 * belongs to, and `weight` sets how often it is picked. One new obstacle per
 * room: the vent in the workbench, the ladle in the kitchen, the can and the
 * honey on the beam.
 */

import type { AnchorKind, ExtraKind, HazardKind, PropKind } from "./types.ts";

export type ChunkRole = "teach" | "test" | "twist" | "rest";
export type RoomId = "workbench" | "kitchen" | "beam";

export interface ChunkTemplate {
  id: string;
  role: ChunkRole;
  room: RoomId;
  gapMin: number;
  gapMax: number;
  drop: number;
  anchor: AnchorKind;
  hazard: HazardKind;
  extra: ExtraKind;
  /** Distance in game metres before this template may appear. */
  minMetres: number;
  /** Relative pick chance inside its pool. */
  weight: number;
  nuts: 1 | 2;
  props: readonly [PropKind, PropKind];
}

export const CHUNK_TEMPLATES: readonly ChunkTemplate[] = [
  { id: "teach-screw", role: "teach", room: "workbench", gapMin: 0.62, gapMax: 0.8, drop: 0, anchor: "screw", hazard: "none", extra: "none", minMetres: 0, weight: 2, nuts: 1, props: ["mug", "board"] },
  { id: "short-magnet", role: "teach", room: "workbench", gapMin: 0.78, gapMax: 0.95, drop: 0.02, anchor: "magnet", hazard: "none", extra: "none", minMetres: 0, weight: 2, nuts: 1, props: ["jar", "board"] },
  { id: "vent-grate", role: "test", room: "workbench", gapMin: 0.8, gapMax: 1.0, drop: 0.04, anchor: "screw", hazard: "none", extra: "vent", minMetres: 34, weight: 1, nuts: 1, props: ["jar", "board"] },
  { id: "coffee-lip", role: "test", room: "kitchen", gapMin: 0.9, gapMax: 1.05, drop: 0.05, anchor: "screw", hazard: "coffee", extra: "none", minMetres: 50, weight: 1, nuts: 1, props: ["mug", "bowl"] },
  { id: "saw-lip", role: "test", room: "kitchen", gapMin: 0.95, gapMax: 1.1, drop: 0.08, anchor: "ledge", hazard: "saw", extra: "none", minMetres: 50, weight: 1, nuts: 1, props: ["toaster", "jar"] },
  { id: "low-ledge", role: "twist", room: "kitchen", gapMin: 1.05, gapMax: 1.2, drop: 0.16, anchor: "ledge", hazard: "none", extra: "none", minMetres: 50, weight: 1, nuts: 1, props: ["bowl", "mug"] },
  { id: "ladle-swing", role: "test", room: "kitchen", gapMin: 0.95, gapMax: 1.2, drop: 0.1, anchor: "ledge", hazard: "none", extra: "ladle", minMetres: 60, weight: 2, nuts: 1, props: ["bowl", "mug"] },
  { id: "coffee-corner", role: "test", room: "kitchen", gapMin: 1.1, gapMax: 1.25, drop: 0.06, anchor: "screw", hazard: "coffee", extra: "none", minMetres: 62, weight: 1, nuts: 2, props: ["mug", "toaster"] },
  { id: "saw-slot", role: "twist", room: "kitchen", gapMin: 1.15, gapMax: 1.3, drop: 0.1, anchor: "magnet", hazard: "saw", extra: "none", minMetres: 70, weight: 1, nuts: 1, props: ["toaster", "board"] },
  { id: "double-nut", role: "rest", room: "kitchen", gapMin: 1.2, gapMax: 1.35, drop: 0.02, anchor: "screw", hazard: "none", extra: "none", minMetres: 75, weight: 1, nuts: 2, props: ["jar", "bowl"] },
  { id: "coffee-run", role: "test", room: "kitchen", gapMin: 1.25, gapMax: 1.4, drop: 0.12, anchor: "magnet", hazard: "coffee", extra: "none", minMetres: 82, weight: 1, nuts: 2, props: ["mug", "board"] },
  { id: "long-saw", role: "twist", room: "beam", gapMin: 1.3, gapMax: 1.45, drop: 0.18, anchor: "ledge", hazard: "saw", extra: "none", minMetres: 100, weight: 1, nuts: 2, props: ["toaster", "bowl"] },
  { id: "can-roll", role: "test", room: "beam", gapMin: 1.05, gapMax: 1.22, drop: 0.06, anchor: "magnet", hazard: "none", extra: "can", minMetres: 100, weight: 2, nuts: 2, props: ["jar", "toaster"] },
  { id: "honey-slip", role: "twist", room: "beam", gapMin: 0.9, gapMax: 1.25, drop: 0.12, anchor: "screw", hazard: "none", extra: "honey", minMetres: 108, weight: 4, nuts: 1, props: ["mug", "bowl"] },
] as const;
