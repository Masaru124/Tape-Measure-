/** Pure level data. The renderer reads these specs; the sim reads the same ones. */

export type AnchorKind = "screw" | "magnet" | "ledge";
export type PropKind = "mug" | "toaster" | "board" | "jar" | "bowl";
export type HazardKind = "none" | "coffee" | "saw";
export type ExtraKind = "none" | "vent" | "ladle" | "can" | "honey";

/** A grate that bursts when the casing stands on it. */
export interface VentSpec {
  x: number;
  radius: number;
}

/** A ladle bowl hanging over the gap. */
export interface LadleSpec {
  x: number;
  y: number;
  radius: number;
}

/** A can that rolls along the table toward the player. */
export interface CanSpec {
  x: number;
  speed: number;
  radius: number;
  dir?: 1 | -1;
}

/** A sticky patch that ruins the landing slide. */
export interface HoneySpec {
  x: number;
  width: number;
}

export interface AnchorSpec {
  x: number;
  y: number;
  kind: AnchorKind;
  tier: number;
}

export interface NutSpec {
  x: number;
  y: number;
  taken: boolean;
}

export interface PuddleSpec {
  x: number;
  width: number;
}

export interface SawSpec {
  x: number;
  y: number;
  radius: number;
}

export interface PropSpec {
  kind: PropKind;
  x: number;
  z: number;
  scale: number;
  rotation: number;
}

export interface PlatformSpec {
  index: number;
  startX: number;
  endX: number;
  /** Where the casing stands after landing. */
  standX: number;
  length: number;
  gapWidth: number;
  /** Distance in game metres at the platform's far edge. */
  metres: number;
  templateId: string;
  anchor: AnchorSpec;
  /** Hazard on the far side of the gap; it sits on the next platform's lip. */
  hazard: HazardKind;
  puddle: PuddleSpec | null;
  saw: SawSpec | null;
  vent: VentSpec | null;
  ladle: LadleSpec | null;
  can: CanSpec | null;
  honey: HoneySpec | null;
  nuts: NutSpec[];
  /** One power-up per 8 tables (from index 7); "none" when absent. */
  power: "none" | "steam" | "magnet" | "protect";
  powerTaken: boolean;
  props: PropSpec[];
}
