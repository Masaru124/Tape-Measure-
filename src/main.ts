import * as THREE from "three";
import { FIXED_STEP, FixedStepLoop } from "./core/loop.ts";
import { hashSeed } from "./core/rng.ts";
import { METRES_PER_UNIT, MOUTH_X, MOUTH_Y, PLAYER_Y, ZONE_METRES } from "./sim/constants.ts";
import { inLatchRange } from "./sim/latch.ts";
import { latchBonus } from "./sim/powerups.ts";
import { Run, type DeathInfo } from "./sim/run.ts";
import { roomAt } from "./gen/rooms.ts";
import { BladeMesh } from "./render/bladeMesh.ts";
import { createRulerTexture } from "./render/rulerTexture.ts";
import { Kitchen, createTapeCase, type TapeCase } from "./render/environment.ts";
import { BrightBloom } from "./render/bloom.ts";
import { loadKit } from "./render/assets.ts";
import { StabilityArc } from "./render/stabilityArc.ts";
import { Sponge } from "./render/sponge.ts";
import { VfxPool } from "./render/vfx.ts";
import { AudioSynth } from "./audio/synth.ts";
import { YouTubePlatform } from "./platform/youtube.ts";
import { Ads } from "./platform/ads.ts";
import { SaveStore } from "./platform/save.ts";
import { Screens } from "./ui/screens.ts";
import { Hud } from "./ui/hud.ts";

type GameState = "title" | "run" | "dead";

const MAX_DELTA = 0.05;

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Phones and small windows pay for pixels they cannot show. */
function pixelRatioCap(): number {
  const coarse = window.matchMedia("(pointer: coarse)").matches;
  return Math.min(window.devicePixelRatio || 1, coarse || window.innerWidth < 900 ? 1.5 : 2);
}

class Game {
  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly bloom: BrightBloom;
  private readonly timer = new THREE.Timer();
  private readonly kitchen: Kitchen;
  private readonly blade: BladeMesh;
  private readonly player: TapeCase;
  private readonly shadow: THREE.Mesh;
  private readonly arc = new StabilityArc();
  private readonly sponge = new Sponge();
  private readonly vfx: VfxPool;
  private readonly audio = new AudioSynth();
  private readonly yt = new YouTubePlatform();
  private readonly ads: Ads;
  private readonly save: SaveStore;
  private readonly screens = new Screens();
  private readonly hud = new Hud();
  private readonly loop = new FixedStepLoop();
  private readonly dateSeed = hashSeed(new Date().toISOString().slice(0, 10));

  private run: Run;
  private state: GameState = "title";
  private pointerId: number | null = null;
  private paused = false;
  private adBusy = false;
  private runs = 0;
  private roomLabel = "";
  private firstFrame = false;
  private deathDelay = -1;
  private resultsShown = false;
  private nutsBankedFromRun = 0;
  private builtCount = 0;

  private readonly frameSamples = new Float32Array(240);
  private frameSampleCount = 0;
  private frameSampleCursor = 0;

  private clock = 0;
  private trauma = 0;
  private hitStop = 0;
  private squash = 0;
  private squashVelocity = 0;
  private fovPunch = 0;
  private prevLatchable = false;
  private lastCloseCalls = 0;
  private bestBeforeRun = 0;
  private passedBest = false;

  constructor() {
    this.canvas = this.el<HTMLCanvasElement>("scene");
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: "high-performance",
      alpha: false,
    });
    const gl = this.renderer.getContext();
    const dbg = gl.getExtension("WEBGL_debug_renderer_info");
    const glName = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : "";
    const isSoftware = /swiftshader|llvmpipe|softwarerasterizer|basic render/i.test(glName);
    this.renderer.setPixelRatio(isSoftware ? 1 : pixelRatioCap());
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.shadowMap.enabled = !isSoftware;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.camera = new THREE.PerspectiveCamera(44, window.innerWidth / window.innerHeight, 0.1, 90);
    // Threshold > 1.0 preserves crisp edges on daylight surfaces while blooming HDR accents.
    this.bloom = new BrightBloom(this.renderer, 0.34, 1.06);
    this.bloom.setSize(window.innerWidth * this.renderer.getPixelRatio(), window.innerHeight * this.renderer.getPixelRatio());
    this.ads = new Ads(this.yt);
    this.save = new SaveStore(this.yt);
    this.run = new Run(this.seedFor(0));
    this.kitchen = new Kitchen(this.scene, this.renderer);
    this.vfx = new VfxPool(this.scene);
    this.blade = new BladeMesh(this.run.blade, createRulerTexture());
    this.player = createTapeCase();
    this.shadow = this.kitchen.createShadow();
    this.scene.add(this.blade.group, this.player.group, this.shadow, this.arc.group, this.sponge.group);

    this.camera.position.set(-1.4, 2.0, 6.3);
    this.timer.connect(document);
    this.addLevelPlatforms();
    this.syncVisuals(1 / 60, 0);
    this.updateCamera(1 / 60);

    this.bindInput();
    this.bindPlatform();
    this.bindScreens();
    this.exposeTestHooks();

    this.screens.showTitle();
    this.audio.setMuted(!this.yt.isAudioEnabled());
    this.yt.onAudioEnabledChange((enabled) => this.audio.setMuted(!enabled));

    void this.save.ready().then(() => {
      this.runs = Math.max(this.runs, this.save.data.runs);
      this.bestBeforeRun = this.save.data.best;
      this.syncBestMarker();
      this.screens.setBest(this.save.data.best, this.save.data.nuts);
    });

    window.addEventListener("resize", this.onResize);
    document.addEventListener("visibilitychange", this.onVisibility);
    this.renderer.setAnimationLoop(this.frame);

    // Authored assets stream in after the first frame; the procedural room
    // stays playable until they land, so a slow network cannot block the game.
    if (!isSoftware) {
      void loadKit()
        .then((kit) => this.kitchen.applyKit(kit))
        .catch((error) => console.warn("assets unavailable, using procedural kitchen", error));
    }
  }

  private el<T extends HTMLElement>(id: string): T {
    const node = document.getElementById(id);
    if (!node) throw new Error(`Missing DOM element #${id}`);
    return node as T;
  }

  // ------------------------------------------------------------- lifecycle

  private bindPlatform(): void {
    this.yt.onPause(() => this.pause());
    this.yt.onResume(() => this.resume());
  }

  private bindScreens(): void {
    this.screens.onStart(() => this.startFromTitle());
    this.screens.onRestart(() => void this.restartRun());
    this.screens.onRevive(() => void this.reviveRun());
  }

  private bindInput(): void {
    window.addEventListener("pointerdown", this.onPointerDown, { passive: false });
    window.addEventListener("pointerup", this.onPointerUp);
    window.addEventListener("pointercancel", this.onPointerUp);
    window.addEventListener("blur", this.onBlur);
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    this.canvas.addEventListener("contextmenu", (event) => event.preventDefault());
  }

  private readonly onPointerDown = (event: PointerEvent): void => {
    if (this.paused || this.adBusy) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if (event.target instanceof Element && event.target.closest("button")) return;
    if (this.pointerId !== null) return;
    event.preventDefault();
    this.pointerId = event.pointerId;
    this.pressInput();
  };

  private readonly onPointerUp = (event: PointerEvent): void => {
    if (this.pointerId !== null && event.pointerId !== this.pointerId) return;
    this.pointerId = null;
    this.releaseInput();
  };

  private readonly onBlur = (): void => {
    this.pointerId = null;
    this.releaseInput();
  };

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (event.code === "Space") {
      event.preventDefault();
      if (this.state === "dead" && this.resultsShown && !event.repeat) {
        void this.restartRun();
        return;
      }
      if (!event.repeat) this.pressInput();
    } else if (event.code === "KeyR" && this.state === "dead") {
      void this.restartRun();
    }
  };

  private readonly onKeyUp = (event: KeyboardEvent): void => {
    if (event.code === "Space") this.releaseInput();
  };

  private readonly onVisibility = (): void => {
    if (document.hidden) this.pause();
    else this.resume();
  };

  private readonly onResize = (): void => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(pixelRatioCap());
    this.renderer.setSize(w, h, false);
    this.bloom.setSize(w * this.renderer.getPixelRatio(), h * this.renderer.getPixelRatio());
  };

  private pause(): void {
    if (this.paused) return;
    this.paused = true;
    this.pointerId = null;
    this.audio.suspend();
    this.renderer.setAnimationLoop(null);
  }

  private resume(): void {
    if (!this.paused) return;
    this.paused = false;
    this.loop.reset();
    this.timer.reset();
    this.audio.resume();
    this.renderer.setAnimationLoop(this.frame);
  }

  private ensureRunning(): void {
    if (this.paused) this.resume();
  }

  // ------------------------------------------------------------------ input

  private pressInput(): void {
    if (this.paused || this.adBusy) return;
    this.audio.unlock();
    if (this.state === "title") {
      this.startFromTitle();
      return;
    }
    if (this.state === "run") this.run.press();
  }

  private releaseInput(): void {
    if (this.state !== "run") return;
    const wasExtending = this.run.phase === "extending";
    const heldLen = this.run.blade.length;
    this.run.release();
    if (wasExtending && this.run.phase === "retracting" && this.run.time > 0.4) {
      if (heldLen < 0.35) this.screens.flash("Hold longer to extend", "");
      else if (heldLen > 0.6) this.screens.flash("Missed hook — release on target", "");
    }
  }

  private startFromTitle(): void {
    if (this.state !== "title") return;
    this.audio.unlock();
    this.audio.uiClick();
    this.beginRun();
    this.run.press();
  }

  private beginRun(): void {
    this.runs += 1;
    this.run = new Run(this.seedFor(this.runs));
    this.run.level.ensure(this.run.playerX + 40);
    this.kitchen.clear();
    this.vfx.clear();
    this.builtCount = 0;
    this.addLevelPlatforms();
    this.state = "run";
    this.pointerId = null;
    this.adBusy = false;
    this.deathDelay = -1;
    this.resultsShown = false;
    this.nutsBankedFromRun = 0;
    this.squash = 0;
    this.squashVelocity = 0;
    this.trauma = 0;
    this.hitStop = 0;
    this.fovPunch = 0;
    this.prevLatchable = false;
    this.lastCloseCalls = 0;
    this.bestBeforeRun = this.save.data.best;
    this.passedBest = false;
    this.syncBestMarker();
    this.screens.clearToast();
    this.screens.showRun();
    this.screens.setBest(
      Math.max(this.save.data.best, this.run.distance),
      this.save.data.nuts,
    );
    this.hud.reset();
    this.run.start();
    this.loop.reset();
    this.timer.reset();
    this.snapCamera();
  }

  private async restartRun(): Promise<void> {
    if (this.adBusy) return;
    this.audio.unlock();
    this.audio.uiClick();
    if (this.ads.canShowInterstitial()) {
      this.adBusy = true;
      this.screens.setAdBusy(true);
      await this.ads.showInterstitial();
      this.adBusy = false;
      this.screens.setAdBusy(false);
      this.ensureRunning();
      this.timer.reset();
    }
    this.beginRun();
  }

  private async reviveRun(): Promise<void> {
    if (this.adBusy || this.state !== "dead" || !this.run.revivable) return;
    this.adBusy = true;
    this.screens.setAdBusy(true);
    const granted = await this.ads.rewarded("rw_revive");
    this.adBusy = false;
    this.screens.setAdBusy(false);
    this.ensureRunning();
    if (!granted) {
      this.screens.flash("Ad unavailable — no reward", "danger");
      return;
    }
    if (!this.run.revive()) {
      this.screens.flash("No revive available", "");
      return;
    }
    this.state = "run";
    this.resultsShown = false;
    this.deathDelay = -1;
    this.loop.reset();
    this.timer.reset();
    this.screens.showRun();
    this.hud.reset();
    this.audio.unlock();
  }

  // ------------------------------------------------------------------ frame

  private readonly frame = (): void => {
    const workStart = performance.now();
    this.timer.update();
    let dt = this.timer.getDelta();
    if (!Number.isFinite(dt) || dt <= 0) dt = 1 / 60;
    dt = Math.min(dt, MAX_DELTA);
    this.clock += dt;
    this.screens.tick(dt);
    this.trauma = Math.max(0, this.trauma - dt * 1.5);
    this.fovPunch *= Math.exp(-8 * dt);
    if (Math.abs(this.fovPunch) < 0.01) this.fovPunch = 0;

    if (this.state === "run") {
      const steps = this.loop.advance(dt);
      for (let i = 0; i < steps; i++) {
        if (this.hitStop > 0) {
          this.hitStop -= FIXED_STEP;
          continue;
        }
        this.run.step(FIXED_STEP);
        if (this.run.blade.lastDelta > 0) this.audio.ratchet(this.run.blade.lastDelta);
        if (this.run.phase === "extending") this.audio.tension(this.run.blade.stability);
        this.consumeEvents();
        if (this.run.phase === "dead") break;
      }
      if (this.state === "run" && this.run.phase === "dead") this.onDeath();
      if (
        this.state === "run" &&
        !this.passedBest &&
        this.bestBeforeRun > 5 &&
        this.run.distance >= this.bestBeforeRun
      ) {
        this.passedBest = true;
        this.audio.milestone();
        this.vfx.trigger("perfect", this.run.playerX, this.run.playerY + 0.45, 0.45);
        this.fovPunch = Math.max(this.fovPunch, 4.2);
        this.screens.flash("NEW PERSONAL BEST!!", "good", 2.0);
      }
    }
    if (this.state !== "run" && this.deathDelay > 0) {
      this.deathDelay -= dt;
      if (this.deathDelay <= 0) this.showOutcome();
    }

    this.ensureWorld();
    this.syncVisuals(dt, this.loop.alpha);
    this.updateRoom();
    this.kitchen.setFocus(this.run.playerX);
    const targetAnchor = this.run.platform.anchor;
    const isLatchable =
      this.state === "run" &&
      this.run.phase === "extending" &&
      inLatchRange(
        {
          tipX: this.run.tipWorldX,
          tipY: this.run.tipWorldY,
          tipAngle: this.run.blade.tipAngle,
          speed: this.run.blade.speed,
        },
        targetAnchor,
        latchBonus(this.run.power),
      );
    if (isLatchable && !this.prevLatchable) {
      this.vfx.trigger("pickup", targetAnchor.x, targetAnchor.y);
      if (this.run.scoring.hooks < 2) this.screens.flash("RELEASE NOW!", "good");
    }
    this.prevLatchable = isLatchable;
    this.kitchen.setAnchorTarget(targetAnchor.x, targetAnchor.y, isLatchable);
    this.kitchen.update(dt, this.clock, this.run.canTime, this.run.currentIndex, this.run.power.kind);
    this.audio.setMusic({
      mode: this.state,
      combo: this.run.scoring.combo,
      distance: this.run.distance,
      power: this.run.power.kind,
      tension: this.state === "run" && this.run.phase === "extending" ? this.run.blade.stability : 0,
    });
    this.vfx.update(dt);
    this.updateCamera(dt);
    this.bloom.render(this.scene, this.camera);
    // Keep the glow only while frames are cheap; a software renderer or a
    // slow phone falls back to a direct draw instead of dropping frames.
    if (this.bloom.isEnabled && this.frameSampleCount >= 120 && this.p95Frame() > 24) this.bloom.disable();
    this.sampleFrame(performance.now() - workStart);

    if (!this.firstFrame) {
      this.firstFrame = true;
      this.yt.firstFrameReady();
      this.yt.gameReady();
      (window as unknown as { __TMS_READY?: boolean }).__TMS_READY = true;
    }
  };

  private onDeath(): void {
    if (this.state !== "run") return;
    this.state = "dead";
    this.deathDelay = 0.62;
    this.resultsShown = false;
    this.pointerId = null;
    this.ads.noteGameOver();
    void this.bankRun();
  }

  private showOutcome(): void {
    if (this.resultsShown) return;
    this.resultsShown = true;
    const best = Math.max(this.save.data.best, this.run.distance);
    if (this.state === "dead") {
      this.screens.showResults(this.run.result(), best, this.run.revivable && this.yt.inPlayables);
    }
  }

  private consumeEvents(): void {
    const events = this.run.events;
    for (let i = 0; i < events.length; i++) {
      switch (events[i]) {
        case "perfect":
          this.audio.perfect(this.run.scoring.perfectStreak);
          this.vfx.trigger("perfect", this.run.platform.anchor.x, this.run.platform.anchor.y, 0.36);
          this.hitStop = Math.max(this.hitStop, 0.045);
          this.fovPunch = Math.max(this.fovPunch, 3.8);
          this.screens.flash(
            this.run.scoring.combo >= 5
              ? `FEVER x${this.run.scoring.combo} • PERFECT!`
              : `PERFECT x${this.run.scoring.perfectStreak}! +${15 * this.run.scoring.perfectStreak}`,
            "good",
          );
          break;
        case "dodge":
          this.scoringDodge();
          break;
        case "nearmiss":
          this.audio.uiClick();
          this.vfx.trigger("pickup", this.run.playerX, this.run.playerY + 0.15);
          this.hitStop = Math.max(this.hitStop, 0.02);
          if (this.run.power.kind === "none" && this.run.scoring.perfectStreak === 0) {
            this.screens.flash("NEAR MISS! +10", "good", 1.1);
          }
          break;
        case "jackpot":
          this.audio.jackpot();
          this.vfx.trigger("perfect", this.run.playerX, this.run.playerY + 0.35, 0.45);
          this.fovPunch = Math.max(this.fovPunch, 3.6);
          this.screens.flash(this.run.lastJackpot || "MYSTERY JACKPOT!", "good", 1.8);
          break;
        case "latch":
          this.audio.latch();
          this.vfx.trigger("latch", this.run.platform.anchor.x, this.run.platform.anchor.y, 0.34);
          this.hitStop = Math.max(this.hitStop, 0.035);
          this.trauma = Math.max(this.trauma, 0.62);
          this.squash = -0.28;
          this.squashVelocity = 0;
          if (this.run.scoring.closeCalls > this.lastCloseCalls) {
            this.lastCloseCalls = this.run.scoring.closeCalls;
            this.fovPunch = Math.max(this.fovPunch, 2.5);
            this.screens.flash("CLOSE CALL! +20", "good");
          }
          break;
        case "launch":
          this.audio.snap();
          this.vfx.trigger("launch", this.run.playerX, this.run.playerY);
          this.fovPunch = Math.max(this.fovPunch, 2.2);
          this.trauma = Math.max(this.trauma, 0.32);
          break;
        case "snap":
          this.audio.snap();
          this.trauma = Math.max(this.trauma, 0.2);
          break;
        case "clack":
          this.audio.clack();
          break;
        case "land":
          this.audio.landing();
          this.vfx.trigger("land", this.run.playerX, 0.04);
          this.trauma = Math.max(this.trauma, 0.28);
          this.squash = 0.28;
          this.squashVelocity = 0;
          break;
        case "fold":
          this.audio.fold();
          this.vfx.trigger("fold", this.run.tipWorldX, this.run.tipWorldY);
          this.trauma = 1;
          this.hitStop = Math.max(this.hitStop, 0.05);
          break;
        case "pickup":
          this.audio.pickup(this.run.nuts % 8);
          this.vfx.trigger("pickup", this.run.playerX, this.run.playerY + 0.2);
          break;
        case "save":
          this.audio.save();
          this.vfx.trigger("save", this.run.playerX, this.run.playerY);
          this.trauma = Math.max(this.trauma, 0.7);
          this.hitStop = Math.max(this.hitStop, 0.04);
          this.screens.flash("Saved — combo lost", "good");
          break;
        case "death":
          this.audio.fail();
          this.vfx.trigger("death", this.run.playerX, Math.max(0.1, this.run.playerY));
          this.trauma = 0.95;
          this.hitStop = Math.max(this.hitStop, 0.055);
          this.fovPunch = -2.2;
          break;
        case "boost":
          this.audio.boost();
          this.vfx.trigger("pickup", this.run.playerX, this.run.playerY + 0.2);
          if (this.run.power.kind === "steam" && this.run.power.charges === 2) {
            this.screens.flash("STEAM x2 READY", "good");
          } else {
            this.fovPunch = Math.max(this.fovPunch, 4.5);
            this.screens.flash("STEAM SURGE! +40", "good");
          }
          break;
        case "magnet":
          this.audio.magnet();
          this.vfx.trigger("pickup", this.run.playerX, this.run.playerY + 0.2);
          this.screens.flash("MAGNET 10s • 2X NUTS!", "good");
          break;
        case "protect":
          this.audio.protect();
          this.vfx.trigger("save", this.run.playerX, this.run.playerY);
          if (this.run.power.kind === "protect") {
            this.screens.flash("SHIELD READY", "good");
          } else {
            this.fovPunch = Math.max(this.fovPunch, 3.5);
            this.screens.flash("SHIELD BLAST! +25", "good");
          }
          break;
        case "sponge":
          break;
        case "steam":
          this.audio.steam();
          this.vfx.trigger("steam", this.run.playerX, this.run.playerY);
          this.trauma = Math.max(this.trauma, 0.55);
          break;
        case "clang":
          this.audio.clang();
          this.trauma = Math.max(this.trauma, 0.6);
          this.hitStop = Math.max(this.hitStop, 0.03);
          break;
        case "rattle":
          this.audio.rattle();
          this.trauma = Math.max(this.trauma, 0.5);
          break;
        case "squelch":
          this.audio.squelch();
          break;
      }
    }
    events.length = 0;
  }

  private syncBestMarker(): void {
    const best = this.bestBeforeRun > 5 ? this.bestBeforeRun : this.save.data.best;
    if (best > 5 && this.run.level.platforms.length > 0) {
      this.kitchen.setBestWorldX(this.run.level.platforms[0].standX + best / METRES_PER_UNIT);
    } else {
      this.kitchen.setBestWorldX(-999);
    }
  }

  private scoringDodge(): void {
    const p = this.run.platform;
    if (this.run.power.kind !== "none" || this.run.scoring.perfectStreak > 0) return;
    const name = p.saw
      ? "SAW"
      : p.puddle
        ? "COFFEE"
        : p.vent
          ? "VENT"
          : p.honey
            ? "HONEY"
            : p.ladle
              ? "LADLE"
              : "";
    if (name) this.screens.flash(`CLEARED ${name}! +15`, "good", 1.1);
  }

  private async bankRun(): Promise<void> {
    await this.save.ready();
    const total = Math.max(0, this.save.data.nuts + (this.run.nuts - this.nutsBankedFromRun));
    this.nutsBankedFromRun = this.run.nuts;
    const best = Math.max(this.save.data.best, this.run.distance);
    await this.save.recordRun(best, total, Math.max(1, this.runs));
    this.screens.setBest(best, total);
    this.yt.sendScore(best);
  }

  // ----------------------------------------------------------------- layout

  /** Names the room the casing is in, so a run shows all three. */
  private updateRoom(): void {
    const room = roomAt(this.run.distance);
    this.kitchen.setRoom(room.id);
    const tier = Math.max(1, Math.floor(this.run.distance / 150) + 1);
    this.kitchen.setTierBlock(Math.floor(this.run.distance / 50), tier);
    const label = room.label;
    if (label === this.roomLabel) return;
    this.roomLabel = label;
    const el = document.getElementById("room-name");
    if (el) el.textContent = label;
  }

  private seedFor(runIndex: number): number {
    return (this.dateSeed + Math.imul(runIndex + 1, 7919)) >>> 0;
  }

  private addLevelPlatforms(): void {
    const platforms = this.run.level.platforms;
    let added = false;
    while (this.builtCount < platforms.length) {
      this.kitchen.addPlatform(platforms[this.builtCount]);
      this.builtCount += 1;
      added = true;
    }
    if (added) this.kitchen.rebuildStatic();
  }

  private ensureWorld(): void {
    this.run.level.ensure(this.run.playerX + 38);
    this.addLevelPlatforms();
    if (this.kitchen.removeBefore(this.run.playerX)) this.kitchen.rebuildStatic();
  }

  private snapCamera(): void {
    const portrait = this.camera.aspect < 1.05;
    const x = this.run.playerX;
    this.camera.position.set(
      x - (portrait ? 0.65 : 0.7),
      portrait ? 1.86 : 1.6,
      portrait ? 7.4 : 5.2,
    );
    this.camera.lookAt(x + (portrait ? 0.55 : 0.45), portrait ? 0.28 : 0.26, 0);
  }

  private syncVisuals(dt: number, alpha: number): void {
    const run = this.run;
    const x = this.state === "run" ? lerp(run.prevPlayerX, run.playerX, alpha) : run.playerX;
    const y = this.state === "run" ? lerp(run.prevPlayerY, run.playerY, alpha) : run.playerY;
    const flying = this.state === "run" && run.phase === "flying";
    const knocked = this.state === "run" && run.phase === "knocked";
    const falling = this.state === "run" && run.phase === "falling";
    const airborne = flying || knocked || falling;

    const extending = this.state === "run" && run.phase === "extending";
    const s = extending ? run.blade.stability : 0;

    this.player.group.position.set(x, y, 0);
    if (falling) {
      this.player.group.rotation.z = -run.fallProgress * Math.PI * 2.2;
    } else if (flying || knocked) {
      this.player.group.rotation.z = Math.atan2(run.speedY, run.speedX) * 0.85;
    } else if (extending) {
      const tremor = s > 0.78 ? Math.sin(this.clock * 65) * 0.025 * (s - 0.78) * 4.5 : 0;
      this.player.group.rotation.z = -s * 0.14 + tremor;
    } else {
      this.player.group.rotation.z = 0;
    }
    if (airborne) {
      const hop = flying ? Math.sin(Math.PI * run.flightProgress) : 0;
      this.player.group.scale.set(1 - 0.1 * hop, 1 + 0.16 * hop, 1);
    } else {
      this.squashVelocity += (-this.squash * 240 - this.squashVelocity * 20) * dt;
      this.squash += this.squashVelocity * dt;
      if (Math.abs(this.squash) < 0.0005) this.squash = 0;
      this.player.group.scale.set(
        (1 - this.squash * 0.42) * (1 + s * 0.09),
        (1 + this.squash * 0.8) * (1 - s * 0.11),
        1 - this.squash * 0.25,
      );
    }

    this.shadow.visible = !airborne;
    this.shadow.position.set(x, 0.012, 0.06);
    const stretch = 0.9 + this.squash * 0.4;
    this.shadow.scale.set(stretch, stretch, 1);

    this.blade.group.position.set(x + MOUTH_X, y + MOUTH_Y, 0.03);
    this.blade.update(run.blade);
    this.player.reel.rotation.z = -run.blade.length * 7.5;

    const arcVisible = this.state === "run" || this.state === "dead";
    this.arc.group.visible = arcVisible;
    this.arc.group.position.set(x + 0.36, y + 0.74, 0.12);
    this.arc.group.scale.setScalar(0.84);
    this.arc.update(run.blade.stability, run.blade.foldT > 0 && run.blade.foldT < 1, dt);

    this.sponge.update(run.pressure.x, this.state === "run", dt, run.distance);
    const spongeDanger = this.state === "run" && run.playerX - run.pressure.x <= 1.0;
    this.hud.update(
      run.distance,
      run.nuts,
      run.scoring.combo,
      ZONE_METRES,
      run.power.kind,
      run.power.magnetT,
      run.power.charges,
      spongeDanger,
    );
  }

  private updateCamera(dt: number): void {
    const portrait = this.camera.aspect < 1.05;
    const run = this.run;
    let cx: number;
    let cy: number;
    let cz: number;
    let lx: number;
    let ly: number;

    if (this.state === "title") {
      cx = run.playerX - 0.85 + Math.sin(this.clock * 0.25) * 0.35;
      cy = portrait ? 1.85 : 1.55;
      cz = portrait ? 5.9 : 4.8;
      lx = run.playerX + 0.55;
      ly = portrait ? 0.66 : 0.48;
    } else {
      const fallOffset = run.phase === "falling" ? Math.max(-0.55, run.playerY * 0.45) : 0;
      const aimShift = this.state === "run" && run.phase === "extending" ? 1.35 * Math.min(1, run.blade.stability * 1.4) : 0;
      cx = run.playerX - (portrait ? 0.65 : 0.7) + aimShift;
      cy = (portrait ? 1.84 : 1.56) + fallOffset * 0.4;
      cz = portrait ? 7.4 : 5.2;
      lx = run.playerX + (portrait ? 0.55 : 0.45) + aimShift;
      ly = (portrait ? 0.28 : 0.26) + fallOffset;
    }

    const k = 1 - Math.exp(-5.2 * dt);
    this.camera.position.x += (cx - this.camera.position.x) * k;
    this.camera.position.y += (cy - this.camera.position.y) * k;
    this.camera.position.z += (cz - this.camera.position.z) * k;

    const holdFocus = this.state === "run" && run.phase === "extending" ? -2.8 * run.blade.stability : 0;
    const targetFov = (portrait ? 44 : 38) + holdFocus + this.fovPunch;
    if (Math.abs(this.camera.fov - targetFov) > 0.02) {
      this.camera.fov += (targetFov - this.camera.fov) * (1 - Math.exp(-8 * dt));
      this.camera.updateProjectionMatrix();
    }

    this.camera.lookAt(lx, ly, 0);
    const shake = this.trauma * this.trauma;
    if (shake > 0.001) {
      this.camera.position.x += Math.sin(this.clock * 57.3) * 0.055 * shake;
      this.camera.position.y += Math.cos(this.clock * 43.7) * 0.045 * shake;
      this.camera.rotation.z += Math.sin(this.clock * 38.1) * 0.014 * shake;
    }
  }

  // -------------------------------------------------------------- test hooks

  private exposeTestHooks(): void {
    const params = new URLSearchParams(window.location.search);
    if (!params.has("test")) return;
    const api = {
      snapshot: () => ({
        ...this.run.snapshot(),
        gameState: this.state,
        resultsShown: this.resultsShown,
        deathDelay: this.deathDelay,
        seed: this.run.seed,
        best: this.save.data.best,
        bankedNuts: this.save.data.nuts,
        trail: this.run.level.platforms.length,
      }),
      start: (): void => this.startFromTitle(),
      press: (): void => this.pressInput(),
      release: (): void => this.releaseInput(),
      restart: (): void => void this.restartRun(),
      revive: (): void => void this.reviveRun(),
      miss: (kind: "short" | "long" = "short"): void => this.run.forceMiss(kind),
      forceDeath: (cause: DeathInfo["cause"] = "coffee"): void => {
        this.run.forceDeath(cause);
        if (this.state === "run") this.onDeath();
        this.showOutcome();
      },
      pixels: (): { variance: number; distinct: number; nonBlank: boolean } => this.pixelStats(),
      perf: (): { calls: number; triangles: number; p95Ms: number } => this.readPerf(),
      perfAt: (metres: number): { calls: number; triangles: number; p95Ms: number } => this.perfAt(metres),
      pixelRatio: (): number => this.renderer.getPixelRatio(),
      // Test-only: stop and restart the frame loop so a shot cannot drift.
      freeze: (): void => this.renderer.setAnimationLoop(null),
      thaw: (): void => this.renderer.setAnimationLoop(this.frame),
      // Test-only: stand the casing at a platform near `metres` and render it.
      warp: (metres: number): { metres: number; index: number } => {
        this.ensureRunning();
        this.run.level.ensure(metres / 4 + 45);
        let best = this.run.level.platforms[0];
        for (const p of this.run.level.platforms) {
          if (Math.abs(p.metres - metres) < Math.abs(best.metres - metres)) best = p;
        }
        this.run.level.ensure(best.endX + 45);
        if (!this.kitchen.built.some((segment) => segment.platform.index === best.index)) {
          this.kitchen.clear();
          this.builtCount = 0;
        }
        this.addLevelPlatforms();
        this.state = "run";
        this.deathDelay = -1;
        this.resultsShown = false;
        this.screens.showRun();
        this.run.start();
        this.run.currentIndex = best.index;
        this.run.playerX = best.standX;
        this.run.playerY = PLAYER_Y;
        this.run.prevPlayerX = best.standX;
        this.run.prevPlayerY = PLAYER_Y;
        this.run.distance = best.metres;
        this.run.power.kind = "none";
        this.run.power.magnetT = 0;
        this.kitchen.setFocus(best.standX);
        this.updateRoom();
        this.kitchen.update(10, 0, 0);
        this.syncVisuals(1 / 60, 1);
        this.snapCamera();
        this.bloom.render(this.scene, this.camera);
        return { metres: best.metres, index: best.index };
      },
      bounds: (): Record<string, { left: number; right: number; top: number; bottom: number }> => ({
        player: this.screenBounds(this.player.group),
        gauge: this.screenBounds(this.arc.group),
        sponge: this.screenBounds(this.sponge.group),
        anchor: this.pointBounds(this.run.platform.anchor.x, this.run.platform.anchor.y),
      }),
    };
    (window as unknown as { __tms?: typeof api }).__tms = api;
  }

  /** Screen bounds in NDC (-1..1) for the frame check. Test hook only. */
  private screenBounds(object: THREE.Object3D): { left: number; right: number; top: number; bottom: number } {
    const box = new THREE.Box3().setFromObject(object);
    const point = new THREE.Vector3();
    let left = Infinity;
    let right = -Infinity;
    let top = -Infinity;
    let bottom = Infinity;
    for (let i = 0; i < 8; i++) {
      point.set(
        i & 1 ? box.max.x : box.min.x,
        i & 2 ? box.max.y : box.min.y,
        i & 4 ? box.max.z : box.min.z,
      );
      point.project(this.camera);
      left = Math.min(left, point.x);
      right = Math.max(right, point.x);
      bottom = Math.min(bottom, point.y);
      top = Math.max(top, point.y);
    }
    const round = (value: number): number => Math.round(value * 1000) / 1000;
    return { left: round(left), right: round(right), top: round(top), bottom: round(bottom) };
  }

  /** Screen bounds of a small box at a world point. Test hook only. */
  private pointBounds(x: number, y: number, half = 0.11): { left: number; right: number; top: number; bottom: number } {
    const point = new THREE.Vector3();
    let left = Infinity;
    let right = -Infinity;
    let top = -Infinity;
    let bottom = Infinity;
    for (let i = 0; i < 4; i++) {
      point.set(x + (i & 1 ? half : -half), y + (i & 2 ? half : -half), 0);
      point.project(this.camera);
      left = Math.min(left, point.x);
      right = Math.max(right, point.x);
      bottom = Math.min(bottom, point.y);
      top = Math.max(top, point.y);
    }
    const round = (value: number): number => Math.round(value * 1000) / 1000;
    return { left: round(left), right: round(right), top: round(top), bottom: round(bottom) };
  }

  private sampleFrame(ms: number): void {
    this.frameSamples[this.frameSampleCursor] = ms;
    this.frameSampleCursor = (this.frameSampleCursor + 1) % this.frameSamples.length;
    this.frameSampleCount = Math.min(this.frameSampleCount + 1, this.frameSamples.length);
  }

  private p95Frame(): number {
    const n = this.frameSampleCount;
    if (n === 0) return 0;
    const copy = Array.from(this.frameSamples.subarray(0, n)).sort((a, b) => a - b);
    return copy[Math.min(n - 1, Math.floor(n * 0.95))];
  }

  private readPerf(): { calls: number; triangles: number; p95Ms: number } {
    return {
      calls: this.bloom.calls,
      triangles: this.renderer.info.render.triangles,
      p95Ms: Math.round(this.p95Frame() * 100) / 100,
    };
  }

  /** Renders one frame with the camera at a platform near `metres`, for the gate. */
  private perfAt(metres: number): { calls: number; triangles: number; p95Ms: number } {
    const platforms = this.run.level.platforms;
    let best = platforms[0];
    for (let i = 1; i < platforms.length; i++) {
      if (Math.abs(platforms[i].metres - metres) < Math.abs(best.metres - metres)) best = platforms[i];
    }
    this.run.level.ensure(best.endX + 38);
    this.addLevelPlatforms();
    const portrait = this.camera.aspect < 1.05;
    this.camera.position.set(
      best.standX - (portrait ? 1.7 : 0.95),
      portrait ? 1.75 : 1.6,
      portrait ? 6.6 : 5.2,
    );
    this.camera.lookAt(best.standX + (portrait ? 0.2 : 0.35), portrait ? 0.28 : 0.26, 0);

    // Keep the hero meshes in frame: a real run always pays for them.
    const savedX = this.player.group.position.x;
    const savedBlade = this.blade.group.position.clone();
    const savedArc = this.arc.group.position.clone();
    const savedShadow = this.shadow.position.clone();
    const savedSponge = this.sponge.group.position.clone();
    const savedSpongeVisible = this.sponge.group.visible;
    this.player.group.position.x = best.standX;
    this.blade.group.position.set(best.standX + MOUTH_X, PLAYER_Y + MOUTH_Y, 0.03);
    this.arc.group.position.set(best.standX + 0.36, PLAYER_Y + 0.74, 0.12);
    this.shadow.position.set(best.standX, 0.012, 0.06);
    this.sponge.group.visible = true;
    this.sponge.group.position.x = best.standX - 2.2;

    this.bloom.render(this.scene, this.camera);
    const perf = this.readPerf();

    this.player.group.position.x = savedX;
    this.blade.group.position.copy(savedBlade);
    this.arc.group.position.copy(savedArc);
    this.shadow.position.copy(savedShadow);
    this.sponge.group.position.copy(savedSponge);
    this.sponge.group.visible = savedSpongeVisible;
    this.snapCamera();
    return perf;
  }

  private pixelStats(): { variance: number; distinct: number; nonBlank: boolean } {
    this.bloom.render(this.scene, this.camera);
    const gl = this.renderer.getContext();
    const w = gl.drawingBufferWidth;
    const h = gl.drawingBufferHeight;
    const pixels = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    let count = 0;
    let sum = 0;
    let sumSq = 0;
    const buckets = new Set<number>();
    const step = Math.max(4, Math.floor((w * h) / 16000)) * 4;
    for (let i = 0; i < pixels.length; i += step) {
      const lum = 0.2126 * pixels[i] + 0.7152 * pixels[i + 1] + 0.0722 * pixels[i + 2];
      count += 1;
      sum += lum;
      sumSq += lum * lum;
      buckets.add(((pixels[i] >> 4) << 8) | ((pixels[i + 1] >> 4) << 4) | (pixels[i + 2] >> 4));
    }
    const mean = sum / Math.max(1, count);
    const variance = sumSq / Math.max(1, count) - mean * mean;
    return { variance, distinct: buckets.size, nonBlank: variance > 40 && buckets.size > 12 };
  }
}

try {
  new Game();
} catch (error) {
  console.error("[tape-measure-snap] boot failed", error);
  const overlay = document.createElement("div");
  overlay.className = "overlay";
  overlay.innerHTML =
    '<div class="zone-label">Hardware</div><h1 class="title" style="font-size:34px">WebGL unavailable</h1><p class="sub">This browser could not start the 3D canvas. Enable hardware acceleration and reload.</p>';
  document.getElementById("app")?.appendChild(overlay);
}
