/**
 * Ten hand-authored, parameterized Kitchen templates. Each is tiny data.
 * Gaps never exceed the Phase 1 reach budget: the hardest is 1.45 m, which is
 * inside 0.92 * 1.8 m standout after the stand-back and hook offsets.
 */

import type { AnchorKind, HazardKind, PropKind } from "./types.ts";

export type ChunkRole = "teach" | "test" | "twist" | "rest";

export interface ChunkTemplate {
  id: string;
  role: ChunkRole;
  gapMin: number;
  gapMax: number;
  drop: number;
  anchor: AnchorKind;
  hazard: HazardKind;
  nuts: 1 | 2;
  props: readonly [PropKind, PropKind];
}

export const CHUNK_TEMPLATES: readonly ChunkTemplate[] = [
  { id: "teach-screw", role: "teach", gapMin: 0.62, gapMax: 0.8, drop: 0, anchor: "screw", hazard: "none", nuts: 1, props: ["mug", "board"] },
  { id: "short-magnet", role: "teach", gapMin: 0.78, gapMax: 0.95, drop: 0.02, anchor: "magnet", hazard: "none", nuts: 1, props: ["jar", "board"] },
  { id: "coffee-lip", role: "test", gapMin: 0.9, gapMax: 1.05, drop: 0.05, anchor: "screw", hazard: "coffee", nuts: 1, props: ["mug", "bowl"] },
  { id: "saw-lip", role: "test", gapMin: 0.95, gapMax: 1.1, drop: 0.08, anchor: "ledge", hazard: "saw", nuts: 1, props: ["toaster", "jar"] },
  { id: "low-ledge", role: "twist", gapMin: 1.05, gapMax: 1.2, drop: 0.16, anchor: "ledge", hazard: "none", nuts: 1, props: ["bowl", "mug"] },
  { id: "coffee-corner", role: "test", gapMin: 1.1, gapMax: 1.25, drop: 0.06, anchor: "screw", hazard: "coffee", nuts: 2, props: ["mug", "toaster"] },
  { id: "saw-slot", role: "twist", gapMin: 1.15, gapMax: 1.3, drop: 0.1, anchor: "magnet", hazard: "saw", nuts: 1, props: ["toaster", "board"] },
  { id: "double-nut", role: "rest", gapMin: 1.2, gapMax: 1.35, drop: 0.02, anchor: "screw", hazard: "none", nuts: 2, props: ["jar", "bowl"] },
  { id: "coffee-run", role: "test", gapMin: 1.25, gapMax: 1.4, drop: 0.12, anchor: "magnet", hazard: "coffee", nuts: 2, props: ["mug", "board"] },
  { id: "long-saw", role: "twist", gapMin: 1.3, gapMax: 1.45, drop: 0.18, anchor: "ledge", hazard: "saw", nuts: 2, props: ["toaster", "bowl"] },
] as const;
