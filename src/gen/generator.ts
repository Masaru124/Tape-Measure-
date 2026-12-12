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
import { inRestWindow, roomAt } from "./rooms.ts";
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
  private lastTemplateId = "";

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
    const rest = !isStart && inRestWindow(metres);
    const template = this.pickTemplate(maxGap, isStart, metres, rest);
    this.lastTemplateId = template.id;
    const wanted = template.gapMin + (template.gapMax - template.gapMin) * this.rng();
    const restCap = rest ? Math.min(maxGap, 0.95) : maxGap;
    const gap = Math.max(this.smallestGap, Math.min(wanted, restCap));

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

    // One new obstacle per room, sitting before the stop point so a clean
    // landing never touches it. Only a short landing slides across it.
    const vent =
      template.extra === "vent" ? { x: nextStartX + 0.45, radius: 0.26 } : null;
    const ladle =
      template.extra === "ladle"
        ? { x: endX + gap * 0.5, y: 0.66, radius: 0.2 }
        : null;
    const can =
      template.extra === "can" ? { x: nextStartX + 1.35, speed: 0.45, radius: 0.18 } : null;
    const honey =
      template.extra === "honey" ? { x: nextStartX + 0.85, width: 0.9 } : null;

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
      vent,
      ladle,
      can,
      honey,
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

  private pickTemplate(
    maxGap: number,
    isStart: boolean,
    metres: number,
    rest: boolean,
  ): ChunkTemplate {
    if (isStart) return CHUNK_TEMPLATES[0];
    const room = roomAt(metres).id;
    let viable = CHUNK_TEMPLATES.filter(
      (entry) =>
        entry.gapMin <= maxGap + 0.02 && entry.minMetres <= metres && entry.room === room,
    );
    // A rest table is calm: no fresh hazard, no room obstacle.
    if (rest) {
      const calm = viable.filter((entry) => entry.hazard === "none" && entry.extra === "none");
      if (calm.length > 0) viable = calm;
    }
    // Never the same template twice in a row.
    const fresh = viable.filter((entry) => entry.id !== this.lastTemplateId);
    if (fresh.length > 0) viable = fresh;
    if (viable.length === 0) {
      const fallback = CHUNK_TEMPLATES.filter((entry) => entry.room === room);
      return fallback[0] ?? CHUNK_TEMPLATES[0];
    }
    const total = viable.reduce((sum, entry) => sum + entry.weight, 0);
    let roll = this.rng() * total;
    for (const entry of viable) {
      roll -= entry.weight;
      if (roll <= 0) return entry;
    }
    return viable[viable.length - 1];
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
