/**
 * Deterministic Kitchen chunk generator. Pure: no Three.js, DOM or SDK.
 *
 * Each PlatformSpec owns the surface hazards sitting on its own counter
 * (`puddle`, `saw`, `vent`, `can`, `honey`) and the aerial `ladle` in its
 * landing approach, while `anchor` sits at the outgoing edge `endX + gap + HOOK_OFFSET`.
 */

import { mulberry32, type Rng } from "../core/rng.ts";
import { GRAVITY, HOOK_OFFSET, LAUNCH_K, LAUNCH_LIFT, METRES_PER_UNIT, PLAYER_Y, STAND_BACK } from "../sim/constants.ts";
import { powerForPlatform } from "../sim/powerups.ts";
import { CHUNK_TEMPLATES, type ChunkTemplate } from "./chunks.ts";
import { gapSolvable, maxGapAt } from "./budget.ts";
import { AIR_TIME, horizontalSpeed, landingX, latchLength, solveTable } from "./fairness.ts";
import { inRestWindow, roomAt } from "./rooms.ts";
import type { AnchorKind, NutSpec, PlatformSpec, PropKind, PropSpec } from "./types.ts";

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
    let length = isStart ? FIRST_LENGTH : 4.25 + this.rng() * 0.55;
    // Give slightly more runway when a previous platform held a steam boost.
    if (!isStart && powerForPlatform(index - 1) === "steam") length += 0.3;
    const startX = this.nextStart;
    let endX = startX + length;
    if (isStart) {
      this.firstPlayerX = endX - STAND_BACK;
      this.smallestGap = 0.45;
    }

    const metres = Math.max(0, (endX - this.firstPlayerX) * METRES_PER_UNIT);
    const maxGap = maxGapAt(metres);
    const rest = !isStart && inRestWindow(metres);
    const tier = Math.floor(metres / 150) + 1;
    const template = this.pickTemplate(maxGap, isStart, metres, rest, tier);
    this.lastTemplateId = template.id;
    const extra = template.extra;
    const wanted = template.gapMin + (template.gapMax - template.gapMin) * this.rng();
    const restCap = rest ? Math.min(maxGap, 0.95) : maxGap;
    const bonus = metres <= 150 ? 0 : Math.min(0.27, ((metres - 150) / 150) * 0.09);
    const gap = Math.max(this.smallestGap, Math.min(wanted, restCap) - bonus / LAUNCH_K);

    const anchorX = endX + gap + HOOK_OFFSET;
    const anchorY = 0.3 - template.drop;
    const anchorKind: AnchorKind = template.anchor;

    // Place landing-zone hazards squarely inside the early-latch band [2.8..3.55]
    // so careless early releases hit them, while committed holds vault cleanly past.
    const puddle =
      !isStart && template.hazard === "coffee"
        ? { x: startX + 3.12, width: 0.78 }
        : null;
    const saw =
      !isStart && template.hazard === "saw"
        ? { x: startX + 3.15, y: 0.035, radius: 0.25 }
        : null;

    const vent = !isStart && extra === "vent" ? { x: startX + 3.12, radius: 0.26 } : null;
    const ladle =
      !isStart && extra === "ladle" ? { x: startX + 2.2, y: 1.04, radius: 0.19 } : null;
    const canSpeed = 1.5 + Math.min(0.45, Math.max(0, metres - 100) / 400);
    const can =
      !isStart && extra === "can"
        ? { x: endX - STAND_BACK - 2.05, speed: canSpeed, radius: 0.18, dir: 1 as const }
        : null;
    const honey = !isStart && extra === "honey" ? { x: startX + 3.12, width: 0.78 } : null;

    const previous = this.platforms[this.platforms.length - 1];
    const nuts = this.makeNuts(isStart, previous, startX, endX, length, template, puddle, saw, vent, honey, ladle);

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
      power: powerForPlatform(index),
      powerTaken: false,
      props,
    };

    if (!gapSolvable(endX, platform.anchor.x, metres)) {
      platform.gapWidth = Math.max(this.smallestGap, maxGap);
      platform.anchor.x = endX + platform.gapWidth + HOOK_OFFSET;
    }

    if (previous && !solveTable(previous, platform).ok) {
      platform.hazard = "none";
      platform.puddle = null;
      platform.saw = null;
      if (!solveTable(previous, platform).ok) {
        platform.vent = null;
        platform.ladle = null;
        platform.can = null;
        platform.honey = null;
      }
      if (!solveTable(previous, platform).ok) {
        const base = latchLength(previous);
        const reach = landingX(previous.standX, base, previous.metres);
        const edge = Math.max(endX, reach + 0.45);
        platform.endX = edge;
        platform.length = edge - startX;
        platform.metres = Math.max(0, (edge - this.firstPlayerX) * METRES_PER_UNIT);
        platform.anchor.x = edge + gap + HOOK_OFFSET;
        platform.standX = edge - STAND_BACK;
        endX = edge;
      }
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
    tier: number,
  ): ChunkTemplate {
    if (isStart) return CHUNK_TEMPLATES[0];
    const room = roomAt(metres).id;
    const gapMin = Math.max(0.62, 0.8 - (tier - 1) * 0.02);
    // Tier 1 teaches each room's signature obstacle progressively; past 150 m all hazards stay active.
    let viable = CHUNK_TEMPLATES.filter(
      (entry) =>
        entry.gapMin <= Math.max(maxGap, gapMin) + 0.02 &&
        entry.minMetres <= metres &&
        (metres >= 150 || entry.room === room),
    );
    if (rest) {
      const calmest = viable.filter((entry) => entry.hazard === "none" && entry.extra === "none");
      const humble = viable.filter((entry) => entry.hazard === "none");
      if (calmest.length > 0) viable = calmest;
      else if (humble.length > 0) viable = humble;
      if (
        viable.length === 0 ||
        viable.every((entry) => entry.extra !== "none") ||
        (viable.length === 1 && viable[0].id === this.lastTemplateId)
      ) {
        const anyCalm = CHUNK_TEMPLATES.filter(
          (entry) =>
            entry.hazard === "none" &&
            entry.extra === "none" &&
            entry.gapMin <= maxGap + 0.02 &&
            entry.id !== this.lastTemplateId,
        );
        if (anyCalm.length > 0) viable = anyCalm;
      }
    }
    const fresh = viable.filter((entry) => entry.id !== this.lastTemplateId);
    if (fresh.length > 0) viable = fresh;
    if (viable.length === 0) {
      const fallback = CHUNK_TEMPLATES.filter((entry) => entry.room === room);
      return fallback[0] ?? CHUNK_TEMPLATES[0];
    }
    const pressure = Math.min(1, Math.max(0, metres - 50) / 350);
    let total = 0;
    const weighted: { entry: ChunkTemplate; weight: number }[] = [];
    for (const entry of viable) {
      const weight =
        entry.weight *
        (entry.hazard !== "none" ? 1 + 1.3 * pressure : 1) *
        (entry.role === "rest" ? 1 - 0.5 * pressure : 1);
      total += weight;
      weighted.push({ entry, weight });
    }
    let roll = this.rng() * total;
    for (const item of weighted) {
      roll -= item.weight;
      if (roll <= 0) return item.entry;
    }
    return viable[viable.length - 1];
  }

  private makeNuts(
    isStart: boolean,
    previous: PlatformSpec | undefined,
    startX: number,
    endX: number,
    length: number,
    template: ChunkTemplate,
    puddle: PlatformSpec["puddle"],
    saw: PlatformSpec["saw"],
    vent: PlatformSpec["vent"],
    honey: PlatformSpec["honey"],
    ladle: PlatformSpec["ladle"],
  ): NutSpec[] {
    const nuts: NutSpec[] = [];
    if (isStart || !previous) {
      const standX = endX - STAND_BACK;
      nuts.push(
        { x: standX - 3.0, y: 0.44, taken: false },
        { x: standX - 1.9, y: 0.44, taken: false },
        { x: standX - 0.9, y: 0.44, taken: false },
      );
      return nuts;
    }

    // 3-nut Subway Surfers guiding arc tracing the clean slingshot trajectory over the gap
    const vx = horizontalSpeed(latchLength(previous), previous.metres);
    for (const frac of [0.28, 0.48, 0.68]) {
      const t = AIR_TIME * frac;
      const x = previous.standX + vx * t;
      let y = PLAYER_Y + LAUNCH_LIFT * t - 0.5 * GRAVITY * t * t;
      if (ladle && Math.abs(x - ladle.x) <= ladle.radius + 0.4) {
        y = Math.max(0.46, ladle.y - ladle.radius - 0.22);
      }
      nuts.push({ x, y: Math.max(0.42, Math.min(1.12, y)), taken: false });
    }

    // High-risk bonus nut floating directly over ground obstacle, plus safe post-hazard landing nuts
    const hazX = saw?.x ?? puddle?.x ?? vent?.x ?? honey?.x;
    if (hazX !== undefined) {
      nuts.push({ x: hazX, y: 0.92, taken: false });
    }
    const safeStart = hazX !== undefined ? hazX + 0.58 : startX + length * 0.66;
    const trailX = Math.max(safeStart, endX - 0.95);
    nuts.push({ x: Math.min(endX - 0.45, trailX), y: 0.42, taken: false });
    if (template.nuts === 2) {
      nuts.push({ x: Math.min(endX - 0.35, trailX + 0.38), y: 0.42, taken: false });
    }
    return nuts;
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
