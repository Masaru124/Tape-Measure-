/**
 * Deterministic run simulation. Pure TypeScript: no Three.js, DOM, Web Audio
 * or platform imports. The renderer reads the public fields; the tests drive
 * the same press/release/step API.
 */

import {
  COYOTE_TIME,
  LAUNCH_BASE,
  LAUNCH_K,
  METRES_PER_UNIT,
  MOUTH_X,
  MOUTH_Y,
  PLAYER_Y,
  RECOVER_TIME,
  ZONE_METRES,
} from "./constants.ts";
import { Blade } from "./blade.ts";
import { Pressure } from "./pressure.ts";
import { Scoring } from "./scoring.ts";
import {
  distanceTo,
  inBufferWindow,
  inCoyoteRange,
  inLatchRange,
  pointDistance,
  type LatchProbe,
} from "./latch.ts";
import { LevelGenerator } from "../gen/generator.ts";
import type { AnchorKind, PlatformSpec } from "../gen/types.ts";

export type RunPhase =
  | "idle"
  | "extending"
  | "retracting"
  | "latched"
  | "flying"
  | "recovering"
  | "dead"
  | "cleared";

export type RunEventType =
  | "latch"
  | "launch"
  | "snap"
  | "clack"
  | "land"
  | "fold"
  | "pickup"
  | "death"
  | "clear"
  | "sponge";

export type HazardHit = "safe" | "gap" | "coffee" | "saw";

export interface DeathInfo {
  cause: "fold" | "coffee" | "saw" | "gap" | "sponge";
  detail: string;
  stability: number;
  distance: number;
  anchorKind: AnchorKind;
  anchorDistance: number;
}

export interface RunResult {
  cause: DeathInfo["cause"] | "cleared";
  detail: string;
  stability: number;
  distance: number;
  nuts: number;
  hooks: number;
  combo: number;
  score: number;
  anchorKind: AnchorKind;
}

export interface RunSnapshot {
  phase: RunPhase;
  started: boolean;
  distance: number;
  nuts: number;
  hooks: number;
  combo: number;
  score: number;
  stability: number;
  length: number;
  tipX: number;
  tipY: number;
  playerX: number;
  playerY: number;
  pressureX: number;
  time: number;
  bladeMode: string;
  foldT: number;
  anchorDistance: number;
  latchable: boolean;
  revivable: boolean;
  death: DeathInfo | null;
}

const clamp = (value: number, min: number, max: number): number =>
  value < min ? min : value > max ? max : value;
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const smooth = (t: number): number => t * t * (3 - 2 * t);

export class Run {
  readonly seed: number;
  readonly level: LevelGenerator;
  readonly blade = new Blade();
  readonly pressure = new Pressure();
  readonly scoring = new Scoring();
  readonly events: RunEventType[] = [];

  started = false;
  phase: RunPhase = "idle";
  playerX = 0;
  playerY = PLAYER_Y;
  prevPlayerX = 0;
  prevPlayerY = PLAYER_Y;
  currentIndex = 0;
  time = 0;
  nuts = 0;
  distance = 0;
  death: DeathInfo | null = null;

  private flightT = 0;
  private flightDur = 0;
  private flightFromX = 0;
  private flightToX = 0;
  private flightHop = 0;
  private launchSpeed = 0;
  private recoverT = 0;
  private lastLatchableAt = -10;

  constructor(seed = 20261210) {
    this.seed = seed >>> 0;
    this.level = new LevelGenerator(this.seed);
    this.level.ensure(40);
    this.playerX = this.level.platforms[0].standX;
    this.playerY = PLAYER_Y;
    this.prevPlayerX = this.playerX;
    this.prevPlayerY = this.playerY;
    this.pressure.reset(this.playerX);
  }

  get platform(): PlatformSpec {
    return this.level.platforms[this.currentIndex];
  }

  get nextPlatform(): PlatformSpec | null {
    return this.level.platforms[this.currentIndex + 1] ?? null;
  }

  get tipWorldX(): number {
    return this.playerX + MOUTH_X + this.blade.tipX;
  }

  get tipWorldY(): number {
    return this.playerY + MOUTH_Y + this.blade.tipY;
  }

  get revivable(): boolean {
    return this.death !== null && this.distance >= 15;
  }

  /** 0..1 flight interpolation, read by the renderer only. */
  get flightProgress(): number {
    return this.flightDur > 0 ? Math.min(1, this.flightT) : 0;
  }

  start(): void {
    if (this.started) return;
    this.started = true;
    this.phase = "idle";
    this.pressure.start();
  }

  press(): void {
    if (!this.started || this.phase === "dead" || this.phase === "cleared") return;
    if (this.phase === "flying" || this.phase === "latched" || this.phase === "recovering") return;
    if (this.phase === "idle" || this.phase === "retracting") {
      this.phase = "extending";
      this.blade.press();
    }
  }

  release(): void {
    if (!this.started || (this.phase !== "extending" && this.phase !== "latched")) return;

    if (this.phase === "latched") {
      this.launch();
      return;
    }

    const target = this.platform.anchor;
    const probe = this.probe();
    const coyote = this.time - this.lastLatchableAt <= COYOTE_TIME;
    const shouldLatch =
      inLatchRange(probe, target) ||
      inBufferWindow(probe, target) ||
      (coyote && inCoyoteRange(probe, target));

    if (shouldLatch) {
      this.latchNow();
      this.launch();
      return;
    }

    this.blade.release();
    this.phase = "retracting";
    this.scoring.resetCombo();
    this.emit("snap");
  }

  step(dt: number): void {
    if (!this.started || this.phase === "dead" || this.phase === "cleared") return;

    this.time += dt;
    this.prevPlayerX = this.playerX;
    this.prevPlayerY = this.playerY;

    this.pressure.step(dt, this.distance, this.playerX);
    if (this.pressure.caught(this.playerX)) {
      this.emit("sponge");
      this.die("sponge", "The sponge caught the casing.");
      return;
    }

    switch (this.phase) {
      case "extending": {
        this.blade.step(dt);
        if (this.blade.justFolded) {
          this.handleFold();
          return;
        }
        const target = this.platform.anchor;
        const probe = this.probe();
        if (inLatchRange(probe, target)) {
          // Remember the sweep so a release during the coyote window still hooks.
          this.lastLatchableAt = this.time;
        }
        this.updateDistance();
        break;
      }
      case "retracting": {
        this.blade.step(dt);
        if (this.blade.justRetracted) {
          this.phase = "idle";
          this.emit("clack");
        }
        break;
      }
      case "latched": {
        this.updateDistance();
        break;
      }
      case "flying": {
        this.blade.step(dt);
        this.updateFlight(dt);
        break;
      }
      case "recovering": {
        this.blade.step(dt);
        this.recoverT -= dt;
        if (this.recoverT <= 0) {
          this.blade.reset();
          this.phase = "idle";
        }
        break;
      }
      case "idle":
        break;
    }
  }

  revive(): boolean {
    if (!this.revivable) return false;
    this.death = null;
    this.phase = "idle";
    this.started = true;
    this.recoverT = 0;
    this.blade.reset();
    this.playerX = this.platform.standX;
    this.playerY = PLAYER_Y;
    this.prevPlayerX = this.playerX;
    this.prevPlayerY = this.playerY;
    this.pressure.pushBack(this.playerX, 1.25);
    this.scoring.resetCombo();
    this.updateDistance();
    return true;
  }

  /** Test hook: end the run now so the results screen can be smoke-tested. */
  forceDeath(cause: DeathInfo["cause"] = "coffee"): void {
    if (this.phase === "dead" || this.phase === "cleared") return;
    const detail =
      cause === "coffee"
        ? "The blade folded into the coffee spill."
        : cause === "saw"
          ? "The blade folded into the band saw."
          : "The blade folded into the gap.";
    this.die(cause, detail);
  }

  snapshot(): RunSnapshot {
    const target = this.platform.anchor;
    const probe = this.probe();
    return {
      phase: this.phase,
      started: this.started,
      distance: this.distance,
      nuts: this.nuts,
      hooks: this.scoring.hooks,
      combo: this.scoring.combo,
      score: this.scoring.score,
      stability: this.blade.stability,
      length: this.blade.length,
      tipX: this.tipWorldX,
      tipY: this.tipWorldY,
      playerX: this.playerX,
      playerY: this.playerY,
      pressureX: this.pressure.x,
      time: this.time,
      bladeMode: this.blade.mode,
      foldT: this.blade.foldT,
      anchorDistance: distanceTo(probe, target),
      latchable: inLatchRange(probe, target),
      revivable: this.revivable,
      death: this.death ? { ...this.death } : null,
    };
  }

  result(): RunResult {
    const death = this.death;
    const stability = death ? death.stability : this.blade.stability;
    return {
      cause: death ? death.cause : "cleared",
      detail: death ? death.detail : "Kitchen cleared.",
      stability,
      distance: Math.round(this.distance),
      nuts: this.nuts,
      hooks: this.scoring.hooks,
      combo: this.scoring.bestCombo,
      score: this.scoring.score,
      anchorKind: this.platform.anchor.kind,
    };
  }

  private probe(): LatchProbe {
    return {
      tipX: this.tipWorldX,
      tipY: this.tipWorldY,
      tipAngle: this.blade.tipAngle,
      speed: this.blade.speed,
    };
  }

  private latchNow(): void {
    this.phase = "latched";
    this.blade.latch();
    this.emit("latch");
  }

  private launch(): void {
    const next = this.nextPlatform;
    if (!next) return;
    this.launchSpeed = LAUNCH_BASE + LAUNCH_K * this.blade.length;
    this.flightFromX = this.playerX;
    this.flightToX = next.standX;
    const travel = Math.abs(this.flightToX - this.flightFromX);
    this.flightDur = clamp(travel / this.launchSpeed, 0.3, 0.9);
    this.flightHop = 0.55 + 0.3 * Math.min(1, this.launchSpeed / 10);
    this.flightT = 0;
    this.phase = "flying";
    this.scoring.addHook(this.blade.stability);
    this.updateDistance();
    this.blade.retract();
    this.emit("launch");
  }

  private updateFlight(dt: number): void {
    this.flightT += dt / this.flightDur;
    const t = Math.min(1, this.flightT);
    const eased = smooth(t);
    this.playerX = lerp(this.flightFromX, this.flightToX, eased);
    this.playerY = PLAYER_Y + Math.sin(Math.PI * t) * this.flightHop;
    this.collectNuts();
    this.updateDistance();
    if (t >= 1) this.land();
  }

  private land(): void {
    this.playerX = this.flightToX;
    this.playerY = PLAYER_Y;
    this.prevPlayerX = this.playerX;
    this.prevPlayerY = this.playerY;
    this.currentIndex = Math.min(this.currentIndex + 1, this.level.platforms.length - 1);
    this.level.ensure(this.playerX + 40);
    this.blade.reset();
    this.phase = "idle";
    this.updateDistance();
    this.emit("land");
    if (this.distance >= ZONE_METRES) this.clear();
  }

  private collectNuts(): void {
    const candidates = [this.platform, this.nextPlatform];
    for (const platform of candidates) {
      if (!platform) continue;
      for (const nut of platform.nuts) {
        if (nut.taken) continue;
        const dx = nut.x - this.playerX;
        const dy = nut.y - this.playerY;
        if (dx * dx + dy * dy <= 0.45 * 0.45) {
          nut.taken = true;
          this.nuts += 1;
          this.emit("pickup");
        }
      }
    }
  }

  private handleFold(): void {
    const tipX = this.tipWorldX;
    const tipY = this.tipWorldY;
    const target = this.platform.anchor;
    const hit = this.hazardAt(tipX);
    const stability = this.blade.stability;
    const anchorDistance = pointDistance(tipX, tipY, target);

    if (hit !== "safe") {
      const cause = hit === "coffee" ? "coffee" : hit === "saw" ? "saw" : "gap";
      const detail =
        hit === "coffee"
          ? `Folded at ${Math.round(stability * 100)}% stability into the coffee spill, ${anchorDistance.toFixed(1)} m from the ${target.kind}.`
          : hit === "saw"
            ? `Folded at ${Math.round(stability * 100)}% stability into the band saw, ${anchorDistance.toFixed(1)} m from the ${target.kind}.`
            : `Folded at ${Math.round(stability * 100)}% stability into the gap, ${anchorDistance.toFixed(1)} m from the ${target.kind}.`;
      this.emit("fold");
      this.die(cause, detail);
      return;
    }

    this.phase = "recovering";
    this.recoverT = RECOVER_TIME;
    this.scoring.resetCombo();
    this.emit("fold");
  }

  private hazardAt(x: number): HazardHit {
    for (const platform of this.level.platforms) {
      if (platform.puddle) {
        const half = platform.puddle.width * 0.5 + 0.04;
        if (x >= platform.puddle.x - half && x <= platform.puddle.x + half) return "coffee";
      }
      if (platform.saw) {
        if (Math.abs(x - platform.saw.x) <= platform.saw.radius + 0.05) return "saw";
      }
    }
    for (const platform of this.level.platforms) {
      if (x >= platform.startX && x <= platform.endX) return "safe";
    }
    return "gap";
  }

  private updateDistance(): void {
    const startX = this.level.platforms[0].standX;
    this.distance = clamp((this.playerX - startX) * METRES_PER_UNIT, 0, ZONE_METRES);
    this.scoring.setDistance(this.distance);
  }

  private clear(): void {
    this.phase = "cleared";
    this.updateDistance();
    this.emit("clear");
  }

  private die(cause: DeathInfo["cause"], detail: string): void {
    if (this.phase === "dead" || this.phase === "cleared") return;
    this.phase = "dead";
    this.scoring.resetCombo();
    const target = this.platform.anchor;
    this.death = {
      cause,
      detail,
      stability: this.blade.stability,
      distance: this.distance,
      anchorKind: target.kind,
      anchorDistance: pointDistance(this.tipWorldX, this.tipWorldY, target),
    };
    this.updateDistance();
    this.emit("death");
  }

  private emit(type: RunEventType): void {
    this.events.push(type);
  }
}

