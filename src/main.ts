import * as THREE from "three";
import { LevelGenerator, ZONE_METRES, METRES_PER_UNIT, type Platform } from "./level/generator";
import { BladeSolver, STANDOUT, MAX_EXTENSION, type BladeMode } from "./physics/bladeSolver";
import { BladeMesh } from "./render/bladeMesh";
import { createRulerTexture } from "./render/rulerTexture";
import { Kitchen, createTapeCase, PLAYER_Y, MOUTH_X, MOUTH_Y, type TapeCase } from "./render/environment";
import { AudioSynth } from "./audio/synth";
import { PlayablesSDK } from "./sdk/youtube";

type GameState = "title" | "playing" | "flying" | "dead" | "cleared" | "ad";

const LATCH_RADIUS = 0.34;
const FAIL_TIP_Y = -0.52;
const STAND_BACK = 0.42;

interface Profile {
  best: number;
  nuts: number;
  runs: number;
}

interface TestSnapshot {
  state: GameState;
  holding: boolean;
  distance: number;
  nuts: number;
  jumps: number;
  latchable: boolean;
  anchorDistance: number;
  playerX: number;
  playerY: number;
  fpsBudget: number;
  blade: { length: number; mode: BladeMode; buckle: number; tipX: number; tipY: number };
}

function el<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing DOM element #${id}`);
  return node as T;
}

class Game {
  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly timer = new THREE.Timer();
  private readonly kitchen: Kitchen;
  private readonly audio = new AudioSynth();
  private readonly sdk = new PlayablesSDK();

  private level = new LevelGenerator();
  private readonly solver = new BladeSolver();
  private readonly blade: BladeMesh;
  private readonly player: TapeCase;
  private readonly shadow: THREE.Mesh;

  private state: GameState = "title";
  private holding = false;
  private paused = false;
  private playerX = 0;
  private playerY = PLAYER_Y;
  private startX = 0;
  private currentPlatform: Platform;
  private builtCount = 0;

  private clock = 0;
  private trauma = 0;
  private hitStop = 0;
  private squash = 0;
  private squashVelocity = 0;

  private flightT = 0;
  private flightDur = 0.6;
  private flightFromX = 0;
  private flightToX = 0;
  private nextPlatform: Platform | null = null;

  private distance = 0;
  private nutsRun = 0;
  private jumps = 0;
  private gameOvers = 0;
  private profile: Profile = { best: 0, nuts: 0, runs: 0 };

  private toastTimer = 0;
  private deathTimer = -1;
  private adBusy = false;
  private adDone = false;
  private adOutcome: "completed" | "skipped" | "unavailable" | null = null;
  private adStart = 0;
  private nutsBase = 0;

  private lastUiMetres = -1;
  private lastUiNuts = -1;
  private lastUiMm = -1;

  private firstFrame = false;
  private lastFrameTime = 0;
  private readonly coarsePointer = matchMedia("(pointer: coarse)").matches;

  private readonly ui = {
    hud: el("hud"),
    gauge: el("gauge"),
    gaugeFill: el("gauge-fill"),
    bladeMm: el("blade-mm"),
    distance: el("distance"),
    nutCount: el("nut-count"),
    progress: el("progress-fill"),
    toast: el("toast"),
    title: el("title"),
    dead: el("dead"),
    clear: el("clear"),
    ad: el("ad-overlay"),
    adCount: el("ad-count"),
    ring: document.querySelector<HTMLElement>("#ad-overlay .ring"),
    deadLine: el("death-line"),
    deadDistance: el("dead-distance"),
    deadNuts: el("dead-nuts"),
    clearNuts: el("clear-nuts"),
    clearJumps: el("clear-jumps"),
    best: el("best-distance"),
    totalNuts: el("total-nuts"),
    startBtn: el("start-btn"),
    reviveBtn: el("revive-btn"),
    restartBtn: el("restart-btn"),
    againBtn: el("again-btn"),
  };

  constructor() {
    this.canvas = el<HTMLCanvasElement>("scene");
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: "high-performance",
      alpha: false,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;

    this.camera = new THREE.PerspectiveCamera(44, window.innerWidth / window.innerHeight, 0.1, 90);
    this.camera.position.set(-1.4, 2.0, 6.3);

    this.kitchen = new Kitchen(this.scene, this.renderer);
    this.blade = new BladeMesh(this.solver, createRulerTexture());
    this.scene.add(this.blade.group);
    this.player = createTapeCase();
    this.scene.add(this.player.group);
    this.shadow = this.kitchen.createShadow();
    this.scene.add(this.shadow);

    this.timer.connect(document);
    this.currentPlatform = this.level.platforms[0];
    this.resetWorld();

    this.bindInput();
    this.bindSdk();
    this.bindButtons();
    this.loadProfile();
    this.updateHud(true);

    window.addEventListener("resize", this.onResize);
    this.renderer.setAnimationLoop(this.frame);
    this.exposeTestHooks();
  }

  // ---------------------------------------------------------------- lifecycle

  private bindSdk(): void {
    this.sdk.onPause(() => {
      this.paused = true;
      this.holding = false;
      this.audio.suspend();
    });
    this.sdk.onResume(() => {
      this.paused = false;
      this.audio.resume();
      this.timer.reset();
    });
    this.sdk.onAudioEnabledChange((enabled) => {
      this.audio.setMuted(!enabled);
    });
  }

  private bindButtons(): void {
    this.ui.startBtn.addEventListener("click", () => {
      this.audio.unlock();
      if (this.state === "title") this.beginRun();
    });
    this.ui.restartBtn.addEventListener("click", () => this.beginRun());
    this.ui.againBtn.addEventListener("click", () => this.beginRun());
    this.ui.reviveBtn.addEventListener("click", () => void this.runRewardedAd());
  }

  private bindInput(): void {
    window.addEventListener("pointerdown", this.onPointerDown, { passive: false });
    window.addEventListener("pointerup", this.onPointerUp);
    window.addEventListener("pointercancel", this.onPointerUp);
    window.addEventListener("blur", this.onPointerUp);
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    this.canvas.addEventListener("contextmenu", (event) => event.preventDefault());
  }

  private readonly onResize = (): void => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h, false);
  };

  private readonly onPointerDown = (event: PointerEvent): void => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if (event.target instanceof Element && event.target.closest("button")) return;
    event.preventDefault();
    this.pressInput();
  };

  private readonly onPointerUp = (): void => {
    this.releaseInput();
  };

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (event.code === "Space") {
      event.preventDefault();
      if (!event.repeat) this.pressInput();
    } else if (event.code === "KeyR" && (this.state === "dead" || this.state === "cleared")) {
      this.beginRun();
    }
  };

  private readonly onKeyUp = (event: KeyboardEvent): void => {
    if (event.code === "Space") this.releaseInput();
  };

  private pressInput(): void {
    this.audio.unlock();
    if (this.adBusy) return;
    if (this.state === "title") {
      this.beginRun();
      return;
    }
    if (this.state !== "playing" || this.holding) return;
    this.holding = true;
    this.solver.press();
    this.hideToast();
  }

  private releaseInput(): void {
    if (!this.holding) return;
    this.holding = false;
    if (this.state !== "playing") return;
    this.tryHook();
  }

  // ------------------------------------------------------------------- state

  private resetWorld(): void {
    this.kitchen.clear();
    this.level = new LevelGenerator();
    this.currentPlatform = this.level.platforms[0];
    this.startX = this.currentPlatform.endX - STAND_BACK;
    this.playerX = this.startX;
    this.playerY = PLAYER_Y;
    this.builtCount = 0;
    this.solver.reset();
    this.holding = false;
    this.flightT = 0;
    this.nextPlatform = null;
    this.distance = 0;
    this.nutsRun = 0;
    this.jumps = 0;
    this.hitStop = 0;
    this.trauma = 0;
    this.squash = 0;
    this.squashVelocity = 0;
    this.ensureWorld();
    this.syncPlayer(1 / 60);
    this.updateHud(true);
    // The title camera also needs a populated world on the very first frame.
    this.kitchen.update(0, 0);
  }

  private beginRun(): void {
    this.nutsBase = this.profile.nuts;
    this.resetWorld();
    this.state = "playing";
    this.adBusy = false;
    this.adDone = false;
    this.adOutcome = null;
    this.deathTimer = -1;
    this.profile.runs += 1;
    this.ui.title.classList.add("hidden");
    this.ui.dead.classList.add("hidden");
    this.ui.clear.classList.add("hidden");
    this.ui.ad.classList.add("hidden");
    this.ui.hud.classList.add("on");
    this.ui.gauge.classList.add("on");
    this.audio.unlock();
    this.sdk.gameReady();
    this.showToast("Hold to unspool · release to hook", "good", 1900);
    this.timer.reset();
  }

  private ensureWorld(): void {
    this.level.ensure(this.playerX + 38);
    const platforms = this.level.platforms;
    while (this.builtCount < platforms.length) {
      this.kitchen.addPlatform(platforms[this.builtCount]);
      this.builtCount++;
    }
    this.kitchen.removeBefore(this.playerX);
  }

  private tryHook(): void {
    const anchor = this.currentPlatform.anchor;
    const tip = this.tipX;
    const tipY = this.tipY;
    const dx = anchor.x - tip;
    const dy = anchor.y - tipY;
    if (Math.hypot(dx, dy) <= LATCH_RADIUS) {
      this.hook();
    } else {
      this.solver.release();
      this.audio.snap();
      this.trauma = Math.max(this.trauma, 0.18);
      this.showToast("Missed the hook — snapped back", "", 900);
    }
  }

  private hook(): void {
    this.holding = false;
    this.solver.latch();
    this.audio.latch();
    this.hitStop = 0.035;
    this.trauma = 0.62;
    this.squash = -0.3;
    this.squashVelocity = 0;

    const next = this.level.platforms[this.currentPlatform.index + 1];
    this.nextPlatform = next;
    this.state = "flying";
    this.flightT = 0;
    this.flightFromX = this.playerX;
    this.flightToX = next.endX - STAND_BACK;
    this.flightDur = THREE.MathUtils.clamp(0.4 + (this.flightToX - this.flightFromX) * 0.045, 0.46, 0.72);
    this.jumps += 1;
  }

  private land(): void {
    this.playerX = this.flightToX;
    this.playerY = PLAYER_Y;
    this.player.group.rotation.z = 0;
    if (this.nextPlatform) this.currentPlatform = this.nextPlatform;
    this.nextPlatform = null;
    this.state = "playing";
    this.flightT = 0;
    this.squash = 0.26;
    this.squashVelocity = 0;
    this.trauma = Math.max(this.trauma, 0.3);
    this.audio.landing();
    this.ensureWorld();
    this.distance = this.distanceFromX();
    if (this.distance >= ZONE_METRES) this.clearZone();
  }

  private die(reason: string): void {
    if (this.state !== "playing") return;
    this.state = "dead";
    this.holding = false;
    this.deathTimer = 0.7;
    this.audio.fail();
    this.trauma = 1;
    this.hitStop = 0.05;
    this.squash = 0.4;
    this.squashVelocity = 0;
    this.ui.deadLine.textContent = reason;
    this.ui.deadDistance.textContent = String(Math.round(this.distance));
    this.ui.deadNuts.textContent = String(this.nutsRun);
    this.gameOvers += 1;
    this.distance = this.distanceFromX();
    this.ui.deadDistance.textContent = String(Math.round(this.distance));
    this.ui.progress.style.transform = `scaleX(${(this.distance / ZONE_METRES).toFixed(4)})`;
    this.bestThisRun();
    void this.sdk.save(this.profile);
    if (this.gameOvers % 2 === 0 && !this.adBusy) void this.sdk.requestAd("INTERSTITIAL");
  }

  private clearZone(): void {
    this.state = "cleared";
    this.holding = false;
    this.audio.clear();
    this.trauma = 0.25;
    this.bestThisRun();
    void this.sdk.save(this.profile);
    this.ui.clearNuts.textContent = String(this.nutsRun);
    this.ui.clearJumps.textContent = String(this.jumps);
    this.ui.clear.classList.remove("hidden");
    this.ui.hud.classList.remove("on");
    this.ui.gauge.classList.remove("on");
  }

  private revive(): void {
    this.hideAllOverlays();
    this.state = "playing";
    this.playerX = this.currentPlatform.endX - STAND_BACK;
    this.playerY = PLAYER_Y;
    this.solver.reset();
    this.holding = false;
    this.hitStop = 0;
    this.trauma = 0.2;
    this.squash = 0;
    this.ensureWorld();
    this.ui.hud.classList.add("on");
    this.ui.gauge.classList.add("on");
    this.showToast("Blade reinforced — go again", "good", 1400);
  }

  private async runRewardedAd(): Promise<void> {
    if (this.adBusy) return;
    this.adBusy = true;
    this.adDone = false;
    this.adOutcome = null;
    this.state = "ad";
    this.deathTimer = -1;
    this.adStart = this.clock;
    this.ui.dead.classList.add("hidden");
    this.ui.ad.classList.remove("hidden");
    this.ui.adCount.textContent = "3";
    if (this.ui.ring) {
      this.ui.ring.style.background = "conic-gradient(#f5c518 0deg, rgba(255,255,255,0.08) 0deg)";
    }
    this.adOutcome = await this.sdk.requestAd("REWARDED");
    this.adDone = true;
  }

  private finishAd(): void {
    this.ui.ad.classList.add("hidden");
    this.adBusy = false;
    this.adDone = false;
    if (this.adOutcome === "skipped") {
      this.state = "dead";
      this.deathTimer = -1;
      this.ui.dead.classList.remove("hidden");
      this.ui.hud.classList.remove("on");
      this.ui.gauge.classList.remove("on");
      return;
    }
    this.revive();
  }

  private hideAllOverlays(): void {
    this.ui.title.classList.add("hidden");
    this.ui.dead.classList.add("hidden");
    this.ui.clear.classList.add("hidden");
    this.ui.ad.classList.add("hidden");
  }

  private bestThisRun(): void {
    if (this.distance > this.profile.best) this.profile.best = this.distance;
    this.profile.nuts = this.nutsBase + this.nutsRun;
    this.profile.runs = Math.max(this.profile.runs, 1);
    this.ui.best.textContent = String(Math.round(this.profile.best));
    this.ui.totalNuts.textContent = String(this.profile.nuts);
  }

  private async loadProfile(): Promise<void> {
    const loaded = await this.sdk.load();
    if (loaded) this.profile = loaded;
    this.ui.best.textContent = String(Math.round(this.profile.best));
    this.ui.totalNuts.textContent = String(this.profile.nuts);
  }

  // ------------------------------------------------------------------ update

  private readonly frame = (time: number): void => {
    if (this.coarsePointer) {
      if (time - this.lastFrameTime < 12) return;
      this.lastFrameTime = time;
    }

    this.timer.update();
    let dt = this.timer.getDelta();
    if (!Number.isFinite(dt) || dt <= 0) dt = 1 / 60;
    dt = Math.min(dt, 1 / 30);

    if (!this.paused) {
      if (this.hitStop > 0) {
        this.hitStop -= dt;
        this.trauma = Math.max(0, this.trauma - dt * 0.4);
        this.updateCamera(dt);
      } else {
        this.update(dt);
      }
    }

    this.renderer.render(this.scene, this.camera);

    if (!this.firstFrame) {
      this.firstFrame = true;
      this.sdk.firstFrameReady();
      this.sdk.gameReady();
      (window as unknown as { __TMS_READY?: boolean }).__TMS_READY = true;
    }
  };

  private update(dt: number): void {
    this.clock += dt;
    this.kitchen.update(dt, this.clock);
    this.trauma = Math.max(0, this.trauma - dt * 1.45);

    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) this.hideToast();
    }

    switch (this.state) {
      case "playing":
        this.updatePlaying(dt);
        break;
      case "flying":
        this.updateFlight(dt);
        break;
      case "dead":
        if (this.deathTimer > 0) {
          this.deathTimer -= dt;
          if (this.deathTimer <= 0) {
            this.ui.dead.classList.remove("hidden");
            this.ui.hud.classList.remove("on");
            this.ui.gauge.classList.remove("on");
          }
        }
        break;
      case "ad": {
        const remaining = Math.max(0, 3 - (this.clock - this.adStart));
        this.ui.adCount.textContent = String(Math.ceil(remaining));
        if (this.ui.ring) {
          this.ui.ring.style.background = `conic-gradient(#f5c518 ${(1 - remaining / 3) * 360}deg, rgba(255,255,255,0.08) 0deg)`;
        }
        if (remaining <= 0 && this.adDone) this.finishAd();
        break;
      }
      case "title":
      case "cleared":
        break;
    }

    this.solverStepsPlayer(dt);
    this.updateCamera(dt);
    this.updateHud();
  }

  private updatePlaying(dt: number): void {
    const step = this.solver.update(dt, this.holding);
    if (step.delta > 0) this.audio.ratchet(step.delta);
    if (step.retracted) {
      this.audio.clack();
      this.trauma = Math.max(this.trauma, 0.16);
    }

    this.updateBlade();

    if (this.holding && this.tipY < FAIL_TIP_Y) {
      this.die("The blade passed its standout limit and folded into a coffee spill.");
    }
  }

  private updateFlight(dt: number): void {
    const step = this.solver.update(dt, false);
    if (step.retracted) this.audio.clack();
    this.updateBlade();

    this.flightT += dt / this.flightDur;
    const t = Math.min(1, this.flightT);
    const ease = t * t * (3 - 2 * t);
    this.playerX = THREE.MathUtils.lerp(this.flightFromX, this.flightToX, ease);
    this.playerY = PLAYER_Y + Math.sin(Math.PI * t) * 1.12;
    this.player.group.rotation.z = -t * Math.PI * 1.35;
    this.player.group.scale.set(1 - 0.1 * Math.sin(t * Math.PI), 1 + 0.16 * Math.sin(t * Math.PI), 1);
    this.collectNuts();
    this.syncPlayer(dt);

    if (t >= 1) this.land();
  }

  private solverStepsPlayer(dt: number): void {
    if (this.state === "title" || this.state === "cleared") {
      this.solver.update(dt, false);
      this.updateBlade();
    }
    this.syncPlayer(dt);
  }

  private updateBlade(): void {
    this.blade.group.position.set(this.playerX + MOUTH_X, this.playerY + MOUTH_Y, 0.03);
    this.blade.update(this.solver);
  }

  private syncPlayer(dt: number): void {
    const flying = this.state === "flying";
    if (!flying) {
      this.playerY = PLAYER_Y;
      this.player.group.position.set(this.playerX, this.playerY, 0);
      this.squashVelocity += (-this.squash * 240 - this.squashVelocity * 20) * dt;
      this.squash += this.squashVelocity * dt;
      if (Math.abs(this.squash) < 0.0005) this.squash = 0;
      this.player.group.scale.set(1 - this.squash * 0.42, 1 + this.squash * 0.8, 1 - this.squash * 0.25);
      this.shadow.visible = true;
      this.shadow.position.set(this.playerX, 0.012, 0.06);
      const stretch = 0.9 + this.squash * 0.4;
      this.shadow.scale.set(stretch, stretch, 1);
    } else {
      this.shadow.visible = false;
    }
  }

  private collectNuts(): void {
    for (const segment of this.kitchen.built) {
      for (let i = 0; i < segment.nutMeshes.length; i++) {
        const mesh = segment.nutMeshes[i];
        if (!mesh.visible) continue;
        const spec = segment.platform.nuts[i];
        if (!spec || spec.taken) continue;
        const dx = mesh.position.x - this.playerX;
        const dy = mesh.position.y - this.playerY;
        if (dx * dx + dy * dy < 0.42 * 0.42) {
          spec.taken = true;
          mesh.visible = false;
          this.nutsRun += 1;
          this.audio.pickup();
        }
      }
    }
  }

  get tipX(): number {
    return this.playerX + MOUTH_X + this.solver.tipX;
  }

  get tipY(): number {
    return this.playerY + MOUTH_Y + this.solver.tipY;
  }

  private distanceFromX(): number {
    return Math.max(0, Math.min(ZONE_METRES, (this.playerX - this.startX) * METRES_PER_UNIT));
  }

  private updateCamera(dt: number): void {
    const portrait = this.camera.aspect < 1.05;
    const baseDist = portrait ? 8.8 : 5.0;
    const inFlight = this.state === "flying";

    let cx: number;
    let cy: number;
    let cz: number;
    let lx: number;
    let ly: number;

    if (this.state === "title") {
      cx = this.startX - 2.2 + Math.sin(this.clock * 0.22) * 0.5;
      cy = portrait ? 2.45 : 1.95;
      cz = portrait ? 8.5 : 6.0;
      lx = this.startX + 1.15;
      ly = 0.34;
    } else {
      cx = this.playerX - (portrait ? 1.4 : 0.95);
      cy = portrait ? 2.4 : 1.78;
      cz = baseDist;
      lx = this.playerX + (portrait ? 0.9 : 0.95);
      ly = 0.3;
    }

    const k = 1 - Math.exp(-5.2 * dt);
    this.camera.position.x += (cx - this.camera.position.x) * k;
    this.camera.position.y += (cy - this.camera.position.y) * k;
    this.camera.position.z += (cz - this.camera.position.z) * k;

    const targetFov = (portrait ? 52 : 43) + (inFlight ? 2.4 : 0);
    if (Math.abs(this.camera.fov - targetFov) > 0.02) {
      this.camera.fov += (targetFov - this.camera.fov) * (1 - Math.exp(-4 * dt));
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

  private updateHud(force = false): void {
    const shown = this.state === "playing" || this.state === "flying" || this.state === "dead";
    if (!shown && !force) return;

    this.distance = this.distanceFromX();
    const metres = Math.round(this.distance);
    if (metres !== this.lastUiMetres) {
      this.lastUiMetres = metres;
      this.ui.distance.textContent = String(metres);
      this.ui.progress.style.transform = `scaleX(${(this.distance / ZONE_METRES).toFixed(4)})`;
    }
    if (this.nutsRun !== this.lastUiNuts) {
      this.lastUiNuts = this.nutsRun;
      this.ui.nutCount.textContent = String(this.nutsRun);
    }

    const ratio = Math.min(1, this.solver.length / MAX_EXTENSION);
    this.ui.gaugeFill.style.transform = `scaleX(${ratio.toFixed(4)})`;
    const mm = Math.round(this.solver.length * 100);
    if (mm !== this.lastUiMm) {
      this.lastUiMm = mm;
      this.ui.bladeMm.textContent = String(mm);
      this.ui.gauge.classList.toggle("danger", this.solver.length > STANDOUT);
    }
  }

  private showToast(message: string, kind: "good" | "danger" | "", seconds: number): void {
    this.ui.toast.textContent = message;
    this.ui.toast.className = `on ${kind}`;
    this.toastTimer = seconds;
  }

  private hideToast(): void {
    this.ui.toast.className = "";
    this.toastTimer = 0;
  }

  // -------------------------------------------------------------- test hooks

  private exposeTestHooks(): void {
    const params = new URLSearchParams(window.location.search);
    const dev = (import.meta as unknown as { env?: { DEV?: boolean } }).env?.DEV === true;
    if (!dev && !params.has("test")) return;

    const api = {
      snapshot: (): TestSnapshot => {
        const anchor = this.currentPlatform.anchor;
        const dx = anchor.x - this.tipX;
        const dy = anchor.y - this.tipY;
        return {
          state: this.state,
          holding: this.holding,
          distance: this.distanceFromX(),
          nuts: this.nutsRun,
          jumps: this.jumps,
          latchable: Math.hypot(dx, dy) <= LATCH_RADIUS,
          anchorDistance: Math.hypot(dx, dy),
          playerX: this.playerX,
          playerY: this.playerY,
          fpsBudget: this.coarsePointer ? 60 : 0,
          blade: {
            length: this.solver.length,
            mode: this.solver.mode,
            buckle: this.solver.buckle,
            tipX: this.tipX,
            tipY: this.tipY,
          },
        };
      },
      press: (): void => this.pressInput(),
      release: (): void => this.releaseInput(),
      start: (): void => this.beginRun(),
      pixels: (): { variance: number; distinct: number; nonBlank: boolean } => this.pixelStats(),
    };
    (window as unknown as { __tms?: typeof api }).__tms = api;
  }

  private pixelStats(): { variance: number; distinct: number; nonBlank: boolean } {
    this.renderer.render(this.scene, this.camera);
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
