/**
 * Kitchen Counter level data. Pure numbers, no Three.js: the render layer turns
 * these into meshes, and main.ts uses the same anchor/nut coordinates for play.
 *
 * Three gap tiers, repeated in order:
 *   1. 1.05 m — a comfortable hook, blade still inside standout.
 *   2. 1.45 m — the blade reaches the standout limit exactly.
 *   3. 1.90 m — must pass the limit; the tip droops, the anchor sits low.
 */

export type AnchorKind = "screw" | "magnet" | "ledge";
export type PropKind = "mug" | "toaster" | "board" | "jar" | "bowl";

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

export interface PropSpec {
  kind: PropKind;
  x: number;
  z: number;
  scale: number;
  rotation: number;
}

export interface Platform {
  index: number;
  startX: number;
  endX: number;
  gapWidth: number;
  anchor: AnchorSpec;
  puddle: PuddleSpec;
  nuts: NutSpec[];
  props: PropSpec[];
}

interface Tier {
  gap: number;
  drop: number;
  kind: AnchorKind;
}

export const TIERS: readonly Tier[] = [
  { gap: 1.05, drop: 0.0, kind: "screw" },
  { gap: 1.45, drop: 0.1, kind: "magnet" },
  { gap: 1.9, drop: 0.3, kind: "ledge" },
];

export const ZONE_METRES = 150;
export const METRES_PER_UNIT = 4;

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class LevelGenerator {
  readonly platforms: Platform[] = [];
  private random: () => number;
  private nextStart = -7;
  private nextIndex = 0;

  constructor(seed = 20261209) {
    this.random = mulberry32(seed);
    this.append();
  }

  get last(): Platform {
    return this.platforms[this.platforms.length - 1];
  }

  /** Build platforms until the chain reaches minX. */
  ensure(minX: number): Platform[] {
    const created: Platform[] = [];
    while (this.last.endX < minX) {
      created.push(this.append());
    }
    return created;
  }

  private append(): Platform {
    const index = this.nextIndex++;
    const isStart = index === 0;
    const length = isStart ? 9.2 : 3.4 + this.random() * 0.9;
    const startX = this.nextStart;
    const endX = startX + length;
    const tierIndex = index % TIERS.length;
    const tier = TIERS[tierIndex];

    const anchor: AnchorSpec = {
      x: endX + tier.gap + 0.1,
      y: 0.3 - tier.drop,
      kind: tier.kind,
      tier: tierIndex,
    };

    const puddle: PuddleSpec = {
      x: endX + tier.gap * 0.5,
      width: 0.85 + tier.gap * 0.32,
    };

    const nuts: NutSpec[] = [
      {
        x: endX + tier.gap * 0.55,
        y: 0.94 + (tierIndex === 2 ? 0.06 : 0),
        taken: false,
      },
    ];
    if (tierIndex === 2 && this.random() > 0.35) {
      nuts.push({ x: endX + tier.gap * 0.82, y: 0.62, taken: false });
    }

    const propKinds: PropKind[] = ["mug", "toaster", "board", "jar", "bowl"];
    const firstKind = propKinds[Math.floor(this.random() * propKinds.length)];
    let secondKind = propKinds[Math.floor(this.random() * propKinds.length)];
    if (secondKind === firstKind) secondKind = firstKind === "mug" ? "board" : "mug";

    const standX = endX - 0.42;
    const slotA = startX + Math.min(1.9, length * 0.3);
    const slotB = Math.max(standX - 1.7, slotA + 1.15);

    const props: PropSpec[] = [
      {
        kind: firstKind,
        x: isStart ? startX + 3.1 : slotA,
        z: -0.46,
        scale: 0.9 + this.random() * 0.18,
        rotation: (this.random() - 0.5) * 0.4,
      },
      {
        kind: secondKind,
        x: slotB,
        z: -0.5,
        scale: 0.88 + this.random() * 0.2,
        rotation: (this.random() - 0.5) * 0.4,
      },
    ];

    const platform: Platform = {
      index,
      startX,
      endX,
      gapWidth: tier.gap,
      anchor,
      puddle,
      nuts,
      props,
    };

    this.platforms.push(platform);
    this.nextStart = endX + tier.gap;
    return platform;
  }
}

/** Distance in game metres from a world X. */
export function metresAt(x: number, startX: number): number {
  return Math.max(0, Math.min(ZONE_METRES, (x - startX) * METRES_PER_UNIT));
}
