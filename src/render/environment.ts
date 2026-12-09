import * as THREE from "three";
import { createSoftTexture } from "./rulerTexture";
import type { Platform, PropKind } from "../level/generator";

export const PLAYER_Y = 0.18;
export const MOUTH_X = 0.17;
export const MOUTH_Y = 0.08;
export const COUNTER_TOP = 0;
export const FLOOR_Y = -0.62;

interface SteamBit {
  sprite: THREE.Sprite;
  baseY: number;
  phase: number;
}

export interface BuiltSegment {
  platform: Platform;
  group: THREE.Group;
  nutMeshes: THREE.Mesh[];
  ring: THREE.Mesh | null;
  steam: SteamBit[];
}

interface BoxSpec {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  material: THREE.Material;
}

function canvasTexture(
  size: number,
  draw: (ctx: CanvasRenderingContext2D, size: number) => void,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas2D unavailable for environment texture");
  draw(ctx, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeatX, repeatY);
  texture.anisotropy = 4;
  return texture;
}

function woodTexture(): THREE.CanvasTexture {
  return canvasTexture(
    256,
    (ctx, size) => {
      ctx.fillStyle = "#8a5a35";
      ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 46; i++) {
        const y = Math.random() * size;
        ctx.strokeStyle = `rgba(${40 + Math.random() * 40}, ${22 + Math.random() * 20}, ${10 + Math.random() * 12}, ${0.08 + Math.random() * 0.22})`;
        ctx.lineWidth = 0.6 + Math.random() * 2.6;
        ctx.beginPath();
        ctx.moveTo(-10, y);
        for (let x = 0; x <= size + 20; x += 32) {
          ctx.lineTo(x, y + Math.sin(x * 0.03 + i) * 2.4);
        }
        ctx.stroke();
      }
      ctx.fillStyle = "rgba(255,220,170,0.06)";
      ctx.fillRect(0, 0, size, size);
    },
    3,
    3,
  );
}

function marbleTexture(): THREE.CanvasTexture {
  return canvasTexture(
    256,
    (ctx, size) => {
      const base = ctx.createLinearGradient(0, 0, size, size);
      base.addColorStop(0, "#f6efe0");
      base.addColorStop(0.5, "#efe4d1");
      base.addColorStop(1, "#e4d5bd");
      ctx.fillStyle = base;
      ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 15; i++) {
        ctx.strokeStyle = `rgba(${150 + Math.random() * 40}, ${126 + Math.random() * 30}, ${102 + Math.random() * 24}, ${0.07 + Math.random() * 0.14})`;
        ctx.lineWidth = 0.5 + Math.random() * 2.2;
        ctx.beginPath();
        let x = Math.random() * size;
        let y = -10;
        ctx.moveTo(x, y);
        while (y < size + 10) {
          x += (Math.random() - 0.5) * 34;
          y += 18 + Math.random() * 22;
          ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      for (let i = 0; i < 900; i++) {
        ctx.fillStyle = `rgba(90,70,50,${Math.random() * 0.05})`;
        ctx.fillRect(Math.random() * size, Math.random() * size, 1, 1);
      }
    },
    2,
    2,
  );
}

function tileTexture(): THREE.CanvasTexture {
  return canvasTexture(
    256,
    (ctx, size) => {
      ctx.fillStyle = "#d9c6ac";
      ctx.fillRect(0, 0, size, size);
      const tile = size / 2;
      for (let y = 0; y < 2; y++) {
        for (let x = 0; x < 2; x++) {
          const g = ctx.createLinearGradient(x * tile, y * tile, (x + 1) * tile, (y + 1) * tile);
          g.addColorStop(0, "#f7efdf");
          g.addColorStop(1, "#eadfc9");
          ctx.fillStyle = g;
          ctx.fillRect(x * tile + 3, y * tile + 3, tile - 6, tile - 6);
          ctx.fillStyle = "rgba(255,255,255,0.35)";
          ctx.fillRect(x * tile + 8, y * tile + 8, tile - 30, 5);
        }
      }
      ctx.fillStyle = "rgba(120,90,60,0.08)";
      for (let i = 0; i < 40; i++) {
        ctx.fillRect(Math.random() * size, Math.random() * size, 2, 2);
      }
    },
    30,
    4,
  );
}

function floorTexture(): THREE.CanvasTexture {
  return canvasTexture(
    256,
    (ctx, size) => {
      ctx.fillStyle = "#6c4329";
      ctx.fillRect(0, 0, size, size);
      const plank = size / 4;
      for (let i = 0; i < 4; i++) {
        ctx.fillStyle = i % 2 ? "#7a4d30" : "#633c24";
        ctx.fillRect(0, i * plank + 2, size, plank - 4);
        ctx.strokeStyle = "rgba(30,16,8,0.35)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, i * plank);
        ctx.lineTo(size, i * plank);
        ctx.stroke();
      }
      for (let i = 0; i < 34; i++) {
        ctx.strokeStyle = `rgba(255,220,180,${0.02 + Math.random() * 0.05})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        const y = Math.random() * size;
        ctx.moveTo(0, y);
        ctx.lineTo(size, y + (Math.random() - 0.5) * 6);
        ctx.stroke();
      }
    },
    26,
    5,
  );
}

function coffeeTexture(): THREE.CanvasTexture {
  return canvasTexture(256, (ctx, size) => {
    ctx.clearRect(0, 0, size, size);
    const cx = size / 2;
    const cy = size / 2;
    const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, size * 0.46);
    g.addColorStop(0, "rgba(98,52,22,0.97)");
    g.addColorStop(0.6, "rgba(118,66,30,0.93)");
    g.addColorStop(0.85, "rgba(146,96,52,0.66)");
    g.addColorStop(1, "rgba(146,96,52,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 7; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = size * (0.34 + Math.random() * 0.1);
      ctx.beginPath();
      ctx.ellipse(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 10 + Math.random() * 26, 8 + Math.random() * 18, a, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(104,56,24,0.78)";
      ctx.fill();
    }
    ctx.fillStyle = "rgba(255,232,192,0.26)";
    ctx.beginPath();
    ctx.ellipse(cx - 18, cy - 22, 26, 14, -0.5, 0, Math.PI * 2);
    ctx.fill();
  });
}

function labelTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas2D unavailable for label");
  ctx.fillStyle = "#f7ecd2";
  ctx.fillRect(0, 0, 256, 128);
  ctx.fillStyle = "#1f1710";
  ctx.fillRect(0, 0, 256, 14);
  ctx.fillRect(0, 114, 256, 14);
  ctx.fillStyle = "#b7331c";
  ctx.fillRect(14, 84, 60, 22);
  ctx.fillStyle = "#1f1710";
  ctx.font = "800 40px 'Segoe UI', system-ui, sans-serif";
  ctx.fillText("TM-SNAP", 14, 62);
  ctx.font = "700 22px ui-monospace, Consolas, monospace";
  ctx.fillText("5 m", 88, 104);
  ctx.font = "600 15px ui-monospace, Consolas, monospace";
  ctx.fillStyle = "#f7ecd2";
  ctx.fillText("STEEL", 20, 101);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function backdropTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 32;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas2D unavailable for backdrop");
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, "#4a3020");
  g.addColorStop(0.45, "#7a5133");
  g.addColorStop(0.72, "#c89c6c");
  g.addColorStop(1, "#e8c99b");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 32, 256);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Warm, shadowless three-light rig: cheap enough for low-end WebViews. */
export class Kitchen {
  readonly built: BuiltSegment[] = [];
  private readonly unitBox = new THREE.BoxGeometry(1, 1, 1);
  private readonly unitCylinder = new THREE.CylinderGeometry(1, 1, 1, 14);
  private readonly unitSphere = new THREE.SphereGeometry(1, 12, 8);
  private readonly nutGeometry = new THREE.TorusGeometry(0.05, 0.017, 6, 14);
  private readonly ringGeometry = new THREE.TorusGeometry(0.115, 0.01, 6, 22);
  private readonly soft = createSoftTexture("rgba(255,255,255,0.55)", "rgba(255,255,255,0)");

  private readonly materials: Record<string, THREE.Material>;
  private readonly steamMaterial: THREE.SpriteMaterial;
  private readonly puddleMaterial: THREE.MeshStandardMaterial;
  private readonly ringMaterial: THREE.MeshBasicMaterial;
  private readonly nutMaterial: THREE.MeshStandardMaterial;
  private readonly shadowMaterial: THREE.MeshBasicMaterial;

  constructor(private readonly scene: THREE.Scene, renderer: THREE.WebGLRenderer) {
    scene.background = backdropTexture();
    scene.fog = new THREE.Fog(0xd8b78f, 17, 48);
    scene.environment = this.createReflectionMap(renderer);
    scene.environmentIntensity = 0.6;

    const hemisphere = new THREE.HemisphereLight(0xfff2dc, 0x6b4529, 1.55);
    scene.add(hemisphere);
    const key = new THREE.DirectionalLight(0xffe2b8, 2.3);
    key.position.set(-4, 7, 6);
    scene.add(key);
    const fill = new THREE.DirectionalLight(0xc4dcff, 0.7);
    fill.position.set(5, 3, -5);
    scene.add(fill);

    const wood = new THREE.MeshStandardMaterial({ map: woodTexture(), color: 0xffffff, roughness: 0.78, metalness: 0.02 });
    const marble = new THREE.MeshStandardMaterial({ map: marbleTexture(), color: 0xffffff, roughness: 0.45, metalness: 0.03 });
    const tile = new THREE.MeshStandardMaterial({ map: tileTexture(), color: 0xffffff, roughness: 0.62, metalness: 0.02 });
    const floor = new THREE.MeshStandardMaterial({ map: floorTexture(), color: 0xffffff, roughness: 0.72, metalness: 0.02 });
    const brass = new THREE.MeshStandardMaterial({ color: 0xd7a52f, roughness: 0.3, metalness: 0.85 });
    const chrome = new THREE.MeshStandardMaterial({ color: 0xcbd1d8, roughness: 0.22, metalness: 0.95 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x2b2520, roughness: 0.8, metalness: 0.1 });
    const ceramic = new THREE.MeshStandardMaterial({ color: 0xf1e6d2, roughness: 0.35, metalness: 0.02 });
    const red = new THREE.MeshStandardMaterial({ color: 0xb33a28, roughness: 0.42, metalness: 0.08 });
    const glass = new THREE.MeshStandardMaterial({
      color: 0xd9e9e6,
      roughness: 0.08,
      metalness: 0.0,
      transparent: true,
      opacity: 0.32,
    });
    const board = new THREE.MeshStandardMaterial({ color: 0xb07a44, roughness: 0.65, metalness: 0.03 });
    const coffee = new THREE.MeshStandardMaterial({ color: 0x3a2112, roughness: 0.25, metalness: 0.05 });

    this.materials = { wood, marble, tile, floor, brass, chrome, dark, ceramic, red, glass, board, coffee };

    this.steamMaterial = new THREE.SpriteMaterial({
      map: this.soft,
      color: 0xffe4c0,
      transparent: true,
      opacity: 0.15,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.puddleMaterial = new THREE.MeshStandardMaterial({
      map: coffeeTexture(),
      transparent: true,
      opacity: 0.95,
      roughness: 0.16,
      metalness: 0.06,
      depthWrite: false,
    });
    this.ringMaterial = new THREE.MeshBasicMaterial({
      color: 0xffb51f,
      transparent: true,
      opacity: 0.58,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.nutMaterial = new THREE.MeshStandardMaterial({
      color: 0xe0ae3c,
      roughness: 0.26,
      metalness: 0.9,
      emissive: 0x2a1a00,
    });
    this.shadowMaterial = new THREE.MeshBasicMaterial({
      map: this.soft,
      color: 0x241a10,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    });

    this.buildStaticRoom();
  }

  /** Procedural warm kitchen reflection for the steel. No file, no request. */
  private createReflectionMap(renderer: THREE.WebGLRenderer): THREE.Texture {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 256;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas2D unavailable for reflection map");
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0.0, "#fff7e2");
    g.addColorStop(0.28, "#ffe7bd");
    g.addColorStop(0.46, "#f4c98d");
    g.addColorStop(0.52, "#8f6138");
    g.addColorStop(0.72, "#5a3820");
    g.addColorStop(1.0, "#2a1a0e");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 256);
    // Bright window band and two soft ceiling panels.
    const glow = ctx.createLinearGradient(0, 70, 0, 118);
    glow.addColorStop(0, "rgba(255,252,235,0)");
    glow.addColorStop(0.45, "rgba(255,252,235,0.85)");
    glow.addColorStop(1, "rgba(255,252,235,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 70, 512, 48);
    ctx.fillStyle = "rgba(255,244,214,0.5)";
    ctx.fillRect(40, 20, 120, 30);
    ctx.fillRect(330, 26, 140, 26);

    const texture = new THREE.CanvasTexture(canvas);
    texture.mapping = THREE.EquirectangularReflectionMapping;
    texture.colorSpace = THREE.SRGBColorSpace;
    const pmrem = new THREE.PMREMGenerator(renderer);
    const env = pmrem.fromEquirectangular(texture).texture;
    texture.dispose();
    pmrem.dispose();
    return env;
  }

  private buildStaticRoom(): void {
    const { scene } = this;
    const tile = this.materials.tile as THREE.MeshStandardMaterial;
    const floorMat = this.materials.floor as THREE.MeshStandardMaterial;

    const wall = new THREE.Mesh(new THREE.PlaneGeometry(260, 9), tile);
    wall.position.set(0, 1.2, -1.5);
    scene.add(wall);

    const backsplash = new THREE.Mesh(new THREE.PlaneGeometry(260, 0.62), tile);
    backsplash.position.set(0, 0.31, -1.485);
    scene.add(backsplash);

    const floor = new THREE.Mesh(new THREE.PlaneGeometry(260, 9), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, FLOOR_Y, -1.2);
    scene.add(floor);

    const wood = this.materials.wood as THREE.Material;
    const cabinetGeometry = new THREE.BoxGeometry(2.15, 1.1, 0.62);
    const cabinets = new THREE.InstancedMesh(cabinetGeometry, wood, 58);
    const handles = new THREE.InstancedMesh(new THREE.BoxGeometry(0.42, 0.028, 0.04), this.materials.brass as THREE.Material, 58);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < 58; i++) {
      dummy.position.set(-10 + i * 4.5, 1.95, -1.19);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      cabinets.setMatrixAt(i, dummy.matrix);
      dummy.position.set(-10 + i * 4.5, 1.52, -0.86);
      dummy.updateMatrix();
      handles.setMatrixAt(i, dummy.matrix);
    }
    cabinets.instanceMatrix.needsUpdate = true;
    handles.instanceMatrix.needsUpdate = true;
    scene.add(cabinets, handles);

    const lightStrip = new THREE.Mesh(
      new THREE.PlaneGeometry(260, 0.05),
      new THREE.MeshBasicMaterial({ color: 0xffd9a0, transparent: true, opacity: 0.65, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    lightStrip.position.set(0, 1.39, -0.87);
    scene.add(lightStrip);
  }

  addPlatform(platform: Platform): BuiltSegment {
    const group = new THREE.Group();
    const width = platform.endX - platform.startX;
    const mid = (platform.startX + platform.endX) / 2;
    const steam: SteamBit[] = [];

    this.box(group, { x: mid, y: -0.075, z: -0.36, sx: width, sy: 0.15, sz: 1.48, material: this.materials.marble });
    this.box(group, { x: mid, y: -0.36, z: -0.4, sx: width - 0.01, sy: 0.44, sz: 1.34, material: this.materials.wood });
    this.box(group, { x: mid, y: -0.014, z: 0.39, sx: width, sy: 0.035, sz: 0.06, material: this.materials.dark });
    this.box(group, { x: mid, y: 0.045, z: -1.02, sx: width, sy: 0.09, sz: 0.05, material: this.materials.marble });

    // Cabinet door seams: two thin recesses per metre-ish.
    const doors = Math.max(2, Math.round(width / 1.1));
    for (let i = 1; i < doors; i++) {
      this.box(group, {
        x: platform.startX + (width / doors) * i,
        y: -0.36,
        z: 0.276,
        sx: 0.012,
        sy: 0.4,
        sz: 0.012,
        material: this.materials.dark,
      });
    }

    for (const prop of platform.props) {
      this.buildProp(group, prop, steam);
    }

    const built: BuiltSegment = {
      platform,
      group,
      nutMeshes: [],
      ring: null,
      steam,
    };

    this.buildAnchor(built);

    const puddle = new THREE.Mesh(new THREE.CircleGeometry(0.5, 26), this.puddleMaterial);
    puddle.rotation.x = -Math.PI / 2;
    puddle.position.set(platform.puddle.x, FLOOR_Y + 0.008, 0.18);
    puddle.scale.set(platform.puddle.width, platform.puddle.width * 1.85, 1);
    group.add(puddle);

    const puddleSteam = this.makeSteam(platform.puddle.x - 0.1, FLOOR_Y + 0.12, 0.14, 0.5);
    (puddleSteam.sprite.material as THREE.SpriteMaterial).opacity *= 0.3;
    group.add(puddleSteam.sprite);
    steam.push(puddleSteam);

    for (let i = 0; i < platform.nuts.length; i++) {
      const spec = platform.nuts[i];
      const nut = new THREE.Mesh(this.nutGeometry, this.nutMaterial);
      nut.position.set(spec.x, spec.y, 0.12);
      nut.rotation.set(0.2, 0.5 + i, 0.1);
      // Soft gold halo so the pickup reads as a pickup, not a floating screw.
      const halo = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.soft,
          color: 0xffc23a,
          transparent: true,
          opacity: 0.3,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      );
      halo.scale.set(0.4, 0.4, 1);
      nut.add(halo);
      group.add(nut);
      built.nutMeshes.push(nut);
    }

    this.scene.add(group);
    this.built.push(built);
    return built;
  }

  private buildAnchor(built: BuiltSegment): void {
    const { anchor } = built.platform;
    const group = built.group;
    const brass = this.materials.brass as THREE.Material;
    const chrome = this.materials.chrome as THREE.Material;
    const dark = this.materials.dark as THREE.Material;
    const red = this.materials.red as THREE.Material;

    if (anchor.y < 0.18) {
      this.box(group, {
        x: anchor.x - 0.055,
        y: (anchor.y + 0.02) / 2,
        z: 0.35,
        sx: 0.026,
        sy: 0.02 - anchor.y + 0.16,
        sz: 0.026,
        material: brass,
      });
    }

    const mount = new THREE.Group();
    mount.position.set(anchor.x, anchor.y, 0.36);

    if (anchor.kind === "screw") {
      const shaft = new THREE.Mesh(this.unitCylinder, chrome);
      shaft.scale.set(0.014, 0.2, 0.014);
      shaft.rotation.z = Math.PI / 2;
      shaft.position.x = -0.1;
      const head = new THREE.Mesh(this.unitCylinder, brass);
      head.scale.set(0.042, 0.028, 0.042);
      head.rotation.z = Math.PI / 2;
      mount.add(shaft, head);
    } else if (anchor.kind === "magnet") {
      const body = new THREE.Mesh(this.unitBox, red);
      body.scale.set(0.13, 0.13, 0.05);
      const poleA = new THREE.Mesh(this.unitBox, chrome);
      poleA.scale.set(0.045, 0.14, 0.052);
      poleA.position.x = -0.035;
      const poleB = poleA.clone();
      poleB.position.x = 0.035;
      mount.add(body, poleA, poleB);
    } else {
      const lip = new THREE.Mesh(this.unitBox, brass);
      lip.scale.set(0.15, 0.028, 0.05);
      const drop = new THREE.Mesh(this.unitBox, brass);
      drop.scale.set(0.028, 0.16, 0.05);
      drop.position.set(-0.06, -0.075, 0);
      const plate = new THREE.Mesh(this.unitBox, dark);
      plate.scale.set(0.1, 0.05, 0.02);
      plate.position.set(0, 0.02, -0.03);
      mount.add(lip, drop, plate);
    }

    const ring = new THREE.Mesh(this.ringGeometry, this.ringMaterial);
    ring.position.copy(mount.position);
    group.add(mount, ring);
    built.ring = ring;
  }

  private buildProp(group: THREE.Group, spec: { kind: PropKind; x: number; z: number; scale: number; rotation: number }, steam: SteamBit[]): void {
    const y = 0;
    const s = spec.scale;
    const ceramic = this.materials.ceramic as THREE.Material;
    const dark = this.materials.dark as THREE.Material;
    const chrome = this.materials.chrome as THREE.Material;
    const brass = this.materials.brass as THREE.Material;
    const glass = this.materials.glass as THREE.Material;
    const board = this.materials.board as THREE.Material;

    if (spec.kind === "mug") {
      const cup = new THREE.Mesh(this.unitCylinder, ceramic);
      cup.scale.set(0.075 * s, 0.12 * s, 0.075 * s);
      cup.position.set(spec.x, y + 0.06 * s, spec.z);
      const coffee = new THREE.Mesh(this.unitCylinder, this.materials.coffee as THREE.Material);
      coffee.scale.set(0.064 * s, 0.004, 0.064 * s);
      coffee.position.set(spec.x, y + 0.117 * s, spec.z);
      const handle = new THREE.Mesh(new THREE.TorusGeometry(0.045 * s, 0.011 * s, 5, 10), ceramic);
      handle.position.set(spec.x + 0.077 * s, y + 0.065 * s, spec.z);
      group.add(cup, coffee, handle);
      const bit = this.makeSteam(spec.x, y + 0.28 * s, 0.17 * s, Math.random() * 6);
      group.add(bit.sprite);
      steam.push(bit);
    } else if (spec.kind === "toaster") {
      const body = new THREE.Mesh(this.unitBox, chrome);
      body.scale.set(0.3 * s, 0.2 * s, 0.2 * s);
      body.position.set(spec.x, y + 0.1 * s, spec.z);
      const slots = new THREE.Mesh(this.unitBox, dark);
      slots.scale.set(0.24 * s, 0.016, 0.135 * s);
      slots.position.set(spec.x, y + 0.203 * s, spec.z);
      const lever = new THREE.Mesh(this.unitBox, dark);
      lever.scale.set(0.018, 0.06, 0.018);
      lever.position.set(spec.x + 0.17 * s, y + 0.11 * s, spec.z);
      group.add(body, slots, lever);
    } else if (spec.kind === "board") {
      const cutting = new THREE.Mesh(this.unitBox, board);
      cutting.scale.set(0.58 * s, 0.026, 0.34 * s);
      cutting.position.set(spec.x, y + 0.013, spec.z);
      cutting.rotation.y = spec.rotation * 0.5;
      const bread = new THREE.Mesh(this.unitBox, this.materials.ceramic as THREE.Material);
      bread.scale.set(0.2 * s, 0.06 * s, 0.12 * s);
      bread.position.set(spec.x + 0.03, y + 0.052, spec.z);
      bread.rotation.y = 0.3;
      group.add(cutting, bread);
    } else if (spec.kind === "jar") {
      const jar = new THREE.Mesh(this.unitCylinder, glass);
      jar.scale.set(0.075 * s, 0.18 * s, 0.075 * s);
      jar.position.set(spec.x, y + 0.09 * s, spec.z);
      const lid = new THREE.Mesh(this.unitCylinder, brass);
      lid.scale.set(0.08 * s, 0.026, 0.08 * s);
      lid.position.set(spec.x, y + 0.19 * s, spec.z);
      const fill = new THREE.Mesh(this.unitCylinder, this.nutMaterial);
      fill.scale.set(0.062 * s, 0.11 * s, 0.062 * s);
      fill.position.set(spec.x, y + 0.07 * s, spec.z);
      group.add(jar, lid, fill);
    } else {
      const bowl = new THREE.Mesh(this.unitSphere, ceramic);
      bowl.scale.set(0.15 * s, 0.075 * s, 0.15 * s);
      bowl.position.set(spec.x, y + 0.066 * s, spec.z);
      const fruitA = new THREE.Mesh(this.unitSphere, this.materials.red as THREE.Material);
      fruitA.scale.setScalar(0.048 * s);
      fruitA.position.set(spec.x - 0.036 * s, y + 0.115 * s, spec.z + 0.01);
      const fruitB = new THREE.Mesh(this.unitSphere, this.materials.brass as THREE.Material);
      fruitB.scale.setScalar(0.042 * s);
      fruitB.position.set(spec.x + 0.045 * s, y + 0.108 * s, spec.z - 0.02);
      group.add(bowl, fruitA, fruitB);
    }
  }

  private makeSteam(x: number, y: number, scale: number, phase: number): SteamBit {
    const material = this.steamMaterial.clone();
    material.opacity = 0.1 + Math.random() * 0.06;
    const sprite = new THREE.Sprite(material);
    sprite.position.set(x, y, 0.05);
    sprite.scale.set(scale * 2.4, scale * 3.2, 1);
    return { sprite, baseY: y, phase };
  }

  private box(group: THREE.Group, spec: BoxSpec): void {
    const mesh = new THREE.Mesh(this.unitBox, spec.material);
    mesh.position.set(spec.x, spec.y, spec.z);
    mesh.scale.set(spec.sx, spec.sy, spec.sz);
    group.add(mesh);
  }

  update(dt: number, elapsed: number): void {
    for (const segment of this.built) {
      const { ring } = segment;
      if (ring) {
        const pulse = 1 + Math.sin(elapsed * 3.4 + segment.platform.index) * 0.12;
        ring.scale.setScalar(pulse);
        ring.rotation.z = elapsed * 0.6;
      }
      for (let i = 0; i < segment.steam.length; i++) {
        const bit = segment.steam[i];
        const rise = (elapsed * 0.16 + bit.phase) % 1;
        bit.sprite.position.y = bit.baseY + rise * 0.34;
        bit.sprite.position.x += Math.sin(elapsed * 1.2 + bit.phase * 4) * dt * 0.02;
        const mat = bit.sprite.material as THREE.SpriteMaterial;
        mat.opacity = 0.16 * Math.sin(rise * Math.PI);
      }
      for (let i = 0; i < segment.nutMeshes.length; i++) {
        const nut = segment.nutMeshes[i];
        nut.rotation.y = elapsed * 1.6 + i;
        nut.rotation.x = 0.2 + Math.sin(elapsed * 2.2 + i) * 0.15;
      }
    }
  }

  removeBefore(x: number): void {
    for (let i = this.built.length - 1; i >= 0; i--) {
      const segment = this.built[i];
      if (segment.platform.endX < x - 15) {
        this.scene.remove(segment.group);
        this.built.splice(i, 1);
      }
    }
  }

  clear(): void {
    for (const segment of this.built) {
      this.scene.remove(segment.group);
    }
    this.built.length = 0;
  }

  createShadow(): THREE.Mesh {
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.32), this.shadowMaterial);
    shadow.rotation.x = -Math.PI / 2;
    return shadow;
  }
}

export interface TapeCase {
  group: THREE.Group;
}

/** The hero: a chunky yellow steel-tape case with a cream sticker and chrome reel. */
export function createTapeCase(): TapeCase {
  const group = new THREE.Group();

  const yellow = new THREE.MeshStandardMaterial({ color: 0xf0b81c, roughness: 0.42, metalness: 0.08 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x2c2620, roughness: 0.82, metalness: 0.08 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xc9d0d8, roughness: 0.2, metalness: 0.95 });
  const brass = new THREE.MeshStandardMaterial({ color: 0xd8a62c, roughness: 0.3, metalness: 0.85 });

  const reel = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.155, 0.19, 26), yellow);
  reel.rotation.x = Math.PI / 2;
  reel.position.set(-0.02, 0.01, 0);

  const nose = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.2, 0.18), yellow);
  nose.position.set(0.135, -0.005, 0);

  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.31, 0.235), dark);
  grip.position.set(-0.07, 0, 0);

  const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.108, 0.108, 0.19, 22), dark);
  disc.rotation.x = Math.PI / 2;
  disc.position.set(-0.02, 0.01, 0);

  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.2, 12), chrome);
  hub.rotation.x = Math.PI / 2;
  hub.position.set(-0.02, 0.01, 0);

  const slider = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.036, 0.055), dark);
  slider.position.set(0.04, 0.175, 0);

  const lip = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.06, 0.05), brass);
  lip.position.set(0.196, 0.11, 0);

  const label = new THREE.Mesh(
    new THREE.PlaneGeometry(0.215, 0.105),
    new THREE.MeshStandardMaterial({ map: labelTexture(), roughness: 0.55, metalness: 0.02 }),
  );
  label.position.set(-0.012, 0.004, 0.116);

  const clip = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.14, 0.04), chrome);
  clip.position.set(-0.19, 0.06, 0.0);

  group.add(reel, nose, grip, disc, hub, slider, lip, label, clip);
  group.position.set(0, PLAYER_Y, 0);

  return { group };
}
