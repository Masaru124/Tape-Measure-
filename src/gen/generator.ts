/**
 * Deterministic Kitchen chunk generator. Pure: no Three.js, DOM or SDK.
 *
 * Every gap is checked at build time. If a template's requested gap is
 * outside the current reach budget, the gap is clamped and a safe fallback is
 * used, so a generated run can never require more than 92% of standout.
 */

import { mulberry32, type Rng } from "../core/rng.ts";
import { HOOK_OFFSET, METRES_PER_UNIT, STAND_BACK } from "../sim/constants.ts";
import { CHUNK_TEMPLATES, type ChunkTemplate } from "./chunks.ts";
import { gapSolvable, maxGapAt } from "./budget.ts";
import type { AnchorKind, PlatformSpec, PropKind, PropSpec } from "./types.ts";

const FIRST_LENGTH = 9.2;

export class LevelGenerator {
  readonly seed: number;
  readonly platforms: PlatformSpec[] = [];
  private readonly rng: Rng;
  private nextStart = 0;
  private nextIndex = 0;
  private firstPlayerX = 0;
  private smallestGap = 0;

  constructor(seed = 20261210) {
    this.seed = seed >>> 0;
    this.rng = mulberry32(this.seed);
    this.append();
  }

  get last(): PlatformSpec {
    return this.platforms[this.platforms.length - 1];
  }

  /** Build until the world reaches minX. Returns the newly created platforms. */
  ensure(minX: number): PlatformSpec[] {
    const created: PlatformSpec[] = [];
    while (this.last.endX < minX) created.push(this.append());
    return created;
  }

  platformAt(index: number): PlatformSpec | null {
    return this.platforms[index] ?? null;
  }

  private append(): PlatformSpec {
    const index = this.nextIndex++;
    const isStart = index === 0;
    const length = isStart ? FIRST_LENGTH : 3.4 + this.rng() * 0.8;
    const startX = this.nextStart;
    const endX = startX + length;
    if (isStart) {
      this.firstPlayerX = endX - STAND_BACK;
      this.smallestGap = 0.45;
    }

    const metres = Math.max(0, (endX - this.firstPlayerX) * METRES_PER_UNIT);
    const maxGap = maxGapAt(metres);
    const template = this.pickTemplate(maxGap, isStart);
    const wanted = template.gapMin + (template.gapMax - template.gapMin) * this.rng();
    const gap = Math.max(this.smallestGap, Math.min(wanted, maxGap));

    const anchorX = endX + gap + HOOK_OFFSET;
    const anchorY = 0.3 - template.drop;
    const nextStartX = endX + gap;
    const anchorKind: AnchorKind = template.anchor;

    const nutA = { x: endX + gap * 0.52, y: 0.95, taken: false };
    const nuts = [nutA];
    if (template.nuts === 2) {
      nuts.push({ x: nextStartX + 0.75, y: 0.58, taken: false });
    }

    const puddle =
      template.hazard === "coffee"
        ? { x: nextStartX + 0.4, width: 0.78 }
        : null;
    const saw =
      template.hazard === "saw"
        ? { x: nextStartX + 0.45, y: 0.035, radius: 0.24 }
        : null;

    const props = this.makeProps(startX, endX, isStart, template);
    const platform: PlatformSpec = {
      index,
      startX,
      endX,
      standX: endX - STAND_BACK,
      length,
      gapWidth: gap,
      metres,
      templateId: template.id,
      anchor: { x: anchorX, y: anchorY, kind: anchorKind, tier: Math.min(2, index % 3) },
      hazard: template.hazard,
      puddle,
      saw,
      nuts,
      props,
    };

    // Runtime solvability guard. The clamp above should make this true; a
    // final check protects future tuning changes.
    if (!gapSolvable(endX, platform.anchor.x, metres)) {
      platform.gapWidth = Math.max(this.smallestGap, maxGap);
      platform.anchor.x = endX + platform.gapWidth + HOOK_OFFSET;
    }

    this.platforms.push(platform);
    this.nextStart = endX + platform.gapWidth;
    return platform;
  }

  private pickTemplate(maxGap: number, isStart: boolean): ChunkTemplate {
    if (isStart) return CHUNK_TEMPLATES[0];
    const viable = CHUNK_TEMPLATES.filter((entry) => entry.gapMin <= maxGap + 0.02);
    if (viable.length === 0) return CHUNK_TEMPLATES[0];
    return viable[Math.floor(this.rng() * viable.length)];
  }

  private makeProps(startX: number, endX: number, isStart: boolean, template: ChunkTemplate): PropSpec[] {
    const kinds: readonly PropKind[] = template.props;
    const innerStart = isStart ? startX + 3.2 : startX + 0.75;
    const innerEnd = endX - 0.85;
    const span = Math.max(0.4, innerEnd - innerStart);
    const make = (kind: PropKind, x: number, z: number): PropSpec => ({
      kind,
      x,
      z,
      scale: 0.88 + this.rng() * 0.18,
      rotation: (this.rng() - 0.5) * 0.4,
    });
    return [
      make(kinds[0], innerStart + span * 0.2, -0.46),
      make(kinds[1], innerStart + span * 0.78, -0.5),
    ];
  }
}
