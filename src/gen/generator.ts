/**
 * Deterministic Kitchen chunk generator. Pure: no Three.js, DOM or SDK.
 *
 * Every gap is checked at build time. If a template's requested gap is
 * outside the current reach budget, the gap is clamped and a safe fallback is
 * used, so a generated run can never require more than 92% of standout.
 */

import { mulberry32, type Rng } from "../core/rng.ts";
import { HOOK_OFFSET, LAUNCH_K, METRES_PER_UNIT, STAND_BACK } from "../sim/constants.ts";
import { powerForPlatform } from "../sim/powerups.ts";
import { CHUNK_TEMPLATES, type ChunkTemplate } from "./chunks.ts";
import { gapSolvable, maxGapAt } from "./budget.ts";import { landingX, latchLength, solveTable } from "./fairness.ts";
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
    let length = isStart ? FIRST_LENGTH : 3.4 + this.rng() * 0.8;
    // A steam pick-up on the previous table boosts this landing: lengthen this table to absorb it.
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
    // Speed ramp past 150 m: shrink the gap by bonus/LAUNCH_K so the faster
    // launch (same bonus in the fairness solver) lands in the same place.
    const bonus = metres <= 150 ? 0 : Math.min(0.27, ((metres - 150) / 150) * 0.09);
    const gap = Math.max(this.smallestGap, Math.min(wanted, restCap) - bonus / LAUNCH_K);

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
    const vent = extra === "vent" ? { x: nextStartX + 0.45, radius: 0.26 } : null;
    const ladle =
      extra === "ladle" ? { x: endX + gap * 0.5, y: 0.66, radius: 0.2 } : null;
    // A rolling can speeds up with depth, so a long run stays a real threat.
    const canSpeed = 0.45 + Math.min(0.35, Math.max(0, metres - 100) / 700);
    const can = extra === "can" ? { x: nextStartX + 1.35, speed: canSpeed, radius: 0.18 } : null;
    const honey = extra === "honey" ? { x: nextStartX + 0.85, width: 0.9 } : null;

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

    // Runtime solvability guard. The clamp above should make this true; a
    // final check protects future tuning changes.
    if (!gapSolvable(endX, platform.anchor.x, metres)) {
      platform.gapWidth = Math.max(this.smallestGap, maxGap);
      platform.anchor.x = endX + platform.gapWidth + HOOK_OFFSET;
    }

    // Solvability guard. A hazard that covers the whole clearing band makes a
    // table unwinnable, whatever the gap. Drop it here rather than let the
    // template pick decide, and never touch the gap: the landing stays put.
    const previous = this.platforms[this.platforms.length - 1];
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
      // Still unfair: the table is too short (or too long) for the only
      // reachable landing. Move the table edge, never the hazard, so the run
      // stays winnable and the previous table's gap is not touched.
      if (!solveTable(previous, platform).ok) {
        const base = latchLength(previous);
        const reach = landingX(previous.standX, base, previous.metres);
        const edge = Math.max(endX, reach + 0.45);
        platform.endX = edge;
        platform.length = edge - startX;
        platform.metres = Math.max(0, (edge - this.firstPlayerX) * METRES_PER_UNIT);
        platform.anchor.x = edge + gap + HOOK_OFFSET;
        platform.standX = edge - STAND_BACK;
        this.nextStart = edge + gap;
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
    let viable = CHUNK_TEMPLATES.filter(
      (entry) =>
        entry.gapMin <= Math.max(maxGap, gapMin) + 0.02 && entry.minMetres <= metres && entry.room === room,
    );
    // A rest table is calm: prefer no fresh hazard and no room obstacle.
    // Beam has no template with both none, so fall back to no fresh hazard.
    if (rest) {
      const calmest = viable.filter((entry) => entry.hazard === "none" && entry.extra === "none");
      const humble = viable.filter((entry) => entry.hazard === "none");
      if (calmest.length > 0) viable = calmest;
      else if (humble.length > 0) viable = humble;
      if (viable.length === 0 || viable.every((entry) => entry.extra !== "none")) {
        const anyCalm = CHUNK_TEMPLATES.filter(
          (entry) => entry.hazard === "none" && entry.extra === "none" && entry.gapMin <= maxGap + 0.02,
        );
        if (anyCalm.length > 0) viable = anyCalm;
      }
    }
    // Never the same template twice in a row.
    const fresh = viable.filter((entry) => entry.id !== this.lastTemplateId);
    if (fresh.length > 0) viable = fresh;
    if (viable.length === 0) {
      const fallback = CHUNK_TEMPLATES.filter((entry) => entry.room === room);
      return fallback[0] ?? CHUNK_TEMPLATES[0];
    }
    // Density ramp: hazards get likelier with depth while calm tables get
    // rarer, so 50 m and 500 m do not read the same. The solvability guard in
    // `append` removes any hazard a table cannot be cleared past, so this only
    // changes how often a *fair* hazard appears.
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
