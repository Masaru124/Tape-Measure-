/**
 * Deterministic run simulation. Pure TypeScript: no Three.js, DOM, Web Audio
 * or platform imports. The renderer reads the public fields; the tests drive
 * the same press/release/step API.
 */

import {
  COYOTE_TIME,
  FALL_TIME,
  GRAVITY,
  HONEY_SLIDE,
  LAUNCH_BASE,
  LAUNCH_K,
  LAUNCH_LIFT,
  METRES_PER_UNIT,
  MOUTH_X,
  MOUTH_Y,
  PLAYER_Y,
  RECOVER_TIME,
  SLIDE_TIME,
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
import { landingAt } from "./landing.ts";
import { canX, inCan, inHoney, inLadle, inVent, pathHitsHoney } from "./hazards.ts";
import { LevelGenerator } from "../gen/generator.ts";
import type { AnchorKind, ExtraKind, PlatformSpec } from "../gen/types.ts";
import { pickMissions, updateMissions, type Mission } from "./missions.ts";
import { createPowerState, grantPower, tickMagnet, consumeSteam, consumeProtect, nutRadius, type PowerState } from "./powerups.ts";
import { mulberry32 } from "../core/rng.ts";

export type RunPhase =
  | "idle"
  | "extending"
  | "retracting"
  | "latched"
  | "flying"
  | "knocked"
  | "sliding"
  | "falling"
  | "recovering"
  | "dead";

export type RunEventType =
  | "latch"
  | "launch"
  | "snap"
  | "clack"
  | "land"
  | "fold"
  | "pickup"
  | "death"
  | "save"
  | "sponge"
  | "steam"
  | "clang"
  | "rattle"
  | "squelch"
  | "boost"
  | "magnet"
  | "protect";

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
  cause: DeathInfo["cause"];
  detail: string;
  stability: number;
  distance: number;
  nuts: number;
  hooks: number;
  combo: number;
  score: number;
  anchorKind: AnchorKind;
  missions: Mission[];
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
  vx: number;
  vy: number;
  falling: boolean;
  saved: boolean;
  /** The current platform's room obstacle, if any. */
  extra: ExtraKind;
  /** The next platform's room obstacle, if any. */
  nextExtra: ExtraKind;
  pressureX: number;
  time: number;
  bladeMode: string;
  foldT: number;
  anchorDistance: number;
  latchable: boolean;
  revivable: boolean;
  power: PowerState["kind"];
  magnetT: number;
  death: DeathInfo | null;
}

export function speedBonusAt(metres: number): number {
  if (metres <= ZONE_METRES) return 0;
  return Math.min(0.27, ((metres - ZONE_METRES) / ZONE_METRES) * 0.09);
}

export class Run {
  readonly seed: number;
  readonly level: LevelGenerator;
  readonly blade = new Blade();
  readonly pressure = new Pressure();
  readonly scoring = new Scoring();
  readonly events: RunEventType[] = [];
  readonly missions: Mission[];
  readonly power: PowerState = createPowerState();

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

  private vx = 0;
  private vy = 0;
  private slideT = 0;
  private slideFromX = 0;
  private fallT = 0;
  private fallDetail: "short" | "long" = "short";
  private fallCause: "gap" | "sponge" = "gap";
  private savedOnce = false;
  private slideHoney = false;
  private fallText: string | null = null;
  private flightFromX = 0;
  private flightToX = 0;
  private launchSpeed = 0;
  private recoverT = 0;
  private lastLatchableAt = -10;
  private ventsPassed = 0;
  private honeyPassed = 0;
  private comboTime = 0;
  private passedVentIndex = -1;
  private passedHoneyIndex = -1;

  constructor(seed = 20261210) {
    this.seed = seed >>> 0;
    this.level = new LevelGenerator(this.seed);
    this.missions = pickMissions(mulberry32((this.seed ^ 0x9e3779b9) >>> 0));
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

  /** Horizontal and vertical speed, read by the renderer only. */
  get speedX(): number {
    return this.vx;
  }

  get speedY(): number {
    return this.vy;
  }

  /** 0..1 fall progress, read by the renderer only. */
  get fallProgress(): number {
    return Math.min(1, this.fallT / FALL_TIME);
  }

  /** 0..1 flight progress, read by the renderer only. */
  get flightProgress(): number {
    const span = this.flightToX - this.flightFromX;
    if (Math.abs(span) < 1e-6) return 0;
    const t = (this.playerX - this.flightFromX) / span;
    return t < 0 ? 0 : t > 1 ? 1 : t;
  }

  start(): void {
    if (this.started) return;
    this.started = true;
    this.phase = "idle";
    this.pressure.start();
  }

  press(): void {
    if (!this.started || this.phase === "dead") return;
    if (
      this.phase === "flying" ||
      this.phase === "sliding" ||
      this.phase === "falling" ||
      this.phase === "latched" ||
      this.phase === "recovering"
    )
      return;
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
    if (!this.started || this.phase === "dead") return;

    this.time += dt;
    tickMagnet(this.power, dt);
    if (this.scoring.combo > 0) this.comboTime += dt;
    this.prevPlayerX = this.playerX;
    this.prevPlayerY = this.playerY;

    this.pressure.step(dt, this.distance, this.playerX);
    if (this.pressure.caught(this.playerX) && this.onSpongeCaught()) return;
    if (this.groundHazard(dt)) return;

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
      case "flying":
      case "knocked": {
        this.blade.step(dt);
        this.updateFlight(dt);
        break;
      }
      case "sliding": {
        this.blade.step(dt);
        this.updateSlide(dt);
        break;
      }
      case "falling": {
        this.blade.step(dt);
        this.updateFall(dt);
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
    this.vx = 0;
    this.vy = 0;
    this.prevPlayerX = this.playerX;
    this.prevPlayerY = this.playerY;
    this.pressure.pushBack(this.playerX, 1.25);
    this.scoring.resetCombo();
    this.updateDistance();
    return true;
  }

  /** Test hook: start a fall from the current flight. */
  forceMiss(kind: "short" | "long" = "short"): void {
    if (this.phase !== "flying") return;
    this.beginFall(kind);
  }

  /** Test hook: end the run now so the results screen can be smoke-tested. */
  forceDeath(cause: DeathInfo["cause"] = "coffee"): void {
    if (this.phase === "dead") return;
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
      vx: this.vx,
      vy: this.vy,
      falling: this.phase === "falling",
      saved: this.savedOnce,
      extra: this.platform?.vent
        ? "vent"
        : this.platform?.ladle
          ? "ladle"
          : this.platform?.can
            ? "can"
            : this.platform?.honey
              ? "honey"
              : "none",
      nextExtra:
        this.nextPlatform?.vent
          ? "vent"
          : this.nextPlatform?.ladle
            ? "ladle"
            : this.nextPlatform?.can
              ? "can"
              : this.nextPlatform?.honey
                ? "honey"
                : "none",
      pressureX: this.pressure.x,
      time: this.time,
      bladeMode: this.blade.mode,
      foldT: this.blade.foldT,
      anchorDistance: distanceTo(probe, target),
      latchable: inLatchRange(probe, target),
      revivable: this.revivable,
      power: this.power.kind,
      magnetT: this.power.magnetT,
      death: this.death ? { ...this.death } : null,
    };
  }

  result(): RunResult {
    updateMissions(this.missions, { distance: this.distance, nuts: this.nuts, hooks: this.scoring.hooks, ventsPassed: this.ventsPassed, honeyPassed: this.honeyPassed, comboTime: this.comboTime });
    const death = this.death;
    const stability = death ? death.stability : this.blade.stability;
    return {
      cause: death ? death.cause : "gap",
      detail: death ? death.detail : "Run ended.",
      stability,
      distance: Math.round(this.distance),
      nuts: this.nuts,
      hooks: this.scoring.hooks,
      combo: this.scoring.bestCombo,
      score: this.scoring.score,
      anchorKind: this.platform.anchor.kind,
      missions: this.missions.map((m) => ({ ...m })),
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
    const boost = consumeSteam(this.power);
    if (boost > 0) this.emit("boost");
    this.launchSpeed = LAUNCH_BASE + LAUNCH_K * this.blade.length + speedBonusAt(this.distance) + boost;
    this.vx = this.launchSpeed;
    this.vy = LAUNCH_LIFT;
    this.flightFromX = this.playerX;
    this.flightToX = next.standX;
    this.phase = "flying";
    this.scoring.addHook(this.blade.stability);
    this.updateDistance();
    this.blade.retract();
    this.emit("launch");
  }

  private updateFlight(dt: number): void {
    this.vy -= GRAVITY * dt;
    this.playerX += this.vx * dt;
    this.playerY += this.vy * dt;
    this.collectNuts();
    this.updateDistance();
    const next = this.nextPlatform;
    if (next?.ladle && inLadle(next.ladle, this.playerX, this.playerY)) {
      this.emit("clang");
      this.beginFall("short", "The ladle knocked the casing out of the air.");
      return;
    }
    if (this.vy < 0 && this.playerY <= PLAYER_Y) this.touchdown();
  }

  /**
   * The sponge reached the casing. The first catch of a run knocks the case
   * forward onto the next table and keeps the run alive. Later catches knock
   * it off the counter.
   */
  private onSpongeCaught(): boolean {
    if (
      this.phase === "dead" ||
      this.phase === "falling" ||
      this.phase === "knocked"
    )
      return false;
    const next = this.nextPlatform;
    if (!this.savedOnce && next) {
      this.savedOnce = true;
      this.scoring.resetCombo();
      this.blade.reset();
      const airTime = (2 * LAUNCH_LIFT) / GRAVITY;
      this.vx = Math.max(4.6, (next.standX - this.playerX) / airTime);
      this.vy = LAUNCH_LIFT;
      this.flightFromX = this.playerX;
      this.flightToX = next.standX;
      this.phase = "knocked";
      // The wipe is spent: shove it back so it cannot catch again at once.
      this.pressure.pushBack(this.playerX, 2.2);
      this.emit("save");
      return true;
    }
    this.fallCause = "sponge";
    this.phase = "falling";
    this.fallT = 0;
    this.vx = 1.1;
    this.vy = 1.5;
    this.scoring.resetCombo();
    this.emit("sponge");
    return true;
  }

  /**
   * Obstacles that act on the casing while it is on a counter: the vent grate,
   * the rolling can and the honey patch. Returns true when the run ended.
   */
  private groundHazard(dt: number): boolean {
    const here = this.platform;
    const next = this.nextPlatform;
    const sliding = this.phase === "sliding";
    const grounded =
      sliding ||
      this.phase === "idle" ||
      this.phase === "extending" ||
      this.phase === "retracting" ||
      this.phase === "latched" ||
      this.phase === "recovering";
    if (!grounded) return false;

    // A vent on the platform being landed on fires during the slide across it.
    const seat = sliding ? next : here;
    if (seat?.vent && inVent(seat.vent, this.playerX)) {
      this.emit("steam");
      this.beginFall("long", "The steam vent threw the casing off the counter.");
      return true;
    }

    if (here.can && canX(here.can, this.time) >= here.startX && inCan(here.can, this.playerX, this.time)) {
      this.emit("rattle");
      this.beginFall("long", "The rolling can knocked the casing off the counter.");
      return true;
    }

    if (here.honey && inHoney(here.honey, this.playerX)) {
      this.playerX += HONEY_SLIDE * dt;
      this.updateDistance();
      if (this.playerX > here.endX) {
        this.beginFall("long", "The casing slid off the honey patch.");
        return true;
      }
    }
    return false;
  }

  /** Decide the landing: on the table, short of it, or past it. */
  private touchdown(): void {

    const next = this.nextPlatform;
    if (!next) {
      this.land();
      return;
    }
    const kind = landingAt(this.playerX, next);
    if (kind !== "table") {
      this.beginFall(kind);
      return;
    }
    this.playerY = PLAYER_Y;
    if (this.playerX < next.standX) {
      this.slideFromX = this.playerX;
      this.slideT = 0;
      this.slideHoney = next.honey ? pathHitsHoney(next.honey, this.playerX, next.standX) : false;
      if (this.slideHoney) this.emit("squelch");
      this.phase = "sliding";
      return;
    }
    this.playerX = next.standX;
    this.settle();
  }

  private updateSlide(dt: number): void {
    const next = this.nextPlatform;
    if (!next) {
      this.settle();
      return;
    }
    this.slideT += dt / SLIDE_TIME;
    const t = this.slideT < 1 ? this.slideT : 1;
    const eased = t * t * (3 - 2 * t);
    const target = this.slideHoney ? next.endX + 0.55 : next.standX;
    this.playerX = this.slideFromX + (target - this.slideFromX) * eased;
    this.playerY = PLAYER_Y;
    this.collectNuts();
    this.updateDistance();
    if (t >= 1) {
      if (this.slideHoney) {
        this.beginFall("long", "The casing slid through the honey and off the counter.");
        return;
      }
      this.settle();
    }
  }

  private beginFall(kind: "short" | "long", text: string | null = null): void {
    this.phase = "falling";
    this.fallT = 0;
    this.fallCause = "gap";
    this.fallText = text;
    this.emit("fold");
    this.fallDetail = kind;
  }

  private updateFall(dt: number): void {
    this.fallT += dt;
    this.vy -= GRAVITY * dt;
    this.playerX += this.vx * dt;
    this.playerY += this.vy * dt;
    this.updateDistance();
    if (this.fallT >= FALL_TIME) {
      if (this.fallCause === "sponge") {
        this.die("sponge", "The sponge knocked the casing off the counter.");
        return;
      }
      const detail =
        this.fallText ??
        (this.fallDetail === "long"
          ? "The casing sailed past the counter and fell."
          : "The casing fell short of the counter.");
      this.die("gap", detail);
    }
  }

  private land(): void {
    this.playerX = this.flightToX;
    this.playerY = PLAYER_Y;
    this.vx = 0;
    this.vy = 0;
    this.settle();
  }

  private settle(): void {
    const next = this.nextPlatform;
    if (next) {
      if (next.vent && this.passedVentIndex !== next.index) { this.ventsPassed += 1; this.passedVentIndex = next.index; }
      if (next.honey && this.slideHoney && this.passedHoneyIndex !== next.index) { this.honeyPassed += 1; this.passedHoneyIndex = next.index; }
      this.playerX = next.standX;
    }
    this.playerY = PLAYER_Y;
    this.vx = 0;
    this.vy = 0;
    // Re-apply the wipe cap at the new position, so it never trails too far.
    this.pressure.step(0, this.distance, this.playerX);
    this.prevPlayerX = this.playerX;
    this.prevPlayerY = this.playerY;
    this.currentIndex = Math.min(this.currentIndex + 1, this.level.platforms.length - 1);
    this.level.ensure(this.playerX + 40);
    this.blade.reset();
    this.slideHoney = false;
    this.fallText = null;
    this.phase = "idle";
    this.updateDistance();
    this.emit("land");

  }

  private collectNuts(): void {
    const radius = nutRadius(this.power);
    const candidates = [this.platform, this.nextPlatform];
    for (const platform of candidates) {
      if (!platform) continue;
      const kind = platform.power;
      if (kind !== "none" && !platform.powerTaken) {
        const pdx = platform.standX + 0.4 - this.playerX;
        const pdy = 0.75 - this.playerY;
        if (pdx * pdx + pdy * pdy <= radius * radius) {
          platform.powerTaken = true;
          grantPower(this.power, kind);
          this.emit(kind === "steam" ? "boost" : kind);
        }
      }
      for (const nut of platform.nuts) {
        if (nut.taken) continue;
        const dx = nut.x - this.playerX;
        const dy = nut.y - this.playerY;
        if (dx * dx + dy * dy <= radius * radius) {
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

    const savedByProtect = consumeProtect(this.power);
    this.phase = "recovering";
    this.recoverT = savedByProtect ? 0.05 : RECOVER_TIME;
    if (savedByProtect) this.emit("protect");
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
    this.distance = Math.max(0, (this.playerX - startX) * METRES_PER_UNIT);
    this.scoring.setDistance(this.distance);
  }


  private die(cause: DeathInfo["cause"], detail: string): void {
    if (this.phase === "dead") return;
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

