import * as THREE from "three";
import { createSoftTexture } from "./rulerTexture";
import { MOUTH_X, MOUTH_Y, PLAYER_Y } from "../sim/constants.ts";
import type { AnchorKind, PlatformSpec, PropKind } from "../gen/types.ts";
import { roomAt, type RoomId } from "../gen/rooms.ts";
import { ParticleField } from "./particles.ts";

export { MOUTH_X, MOUTH_Y, PLAYER_Y };
export const COUNTER_TOP = 0;
export const FLOOR_Y = -0.62;

/** One palette per room. The materials are tinted toward it as the player moves. */
const ROOM_PALETTES: Record<
  RoomId,
  { tile: number; floor: number; wood: number; marble: number; sky: number }
> = {
  workbench: { tile: 0xfff4dd, floor: 0x9a6a42, wood: 0xa06a3a, marble: 0xf6efe0, sky: 0xffffff },
  kitchen: { tile: 0xe4eef3, floor: 0x6b5142, wood: 0x7d5a3c, marble: 0xeef3f5, sky: 0xe9f2fb },
  beam: { tile: 0xd6d1c8, floor: 0x7a7166, wood: 0x6e6055, marble: 0xdcd8d1, sky: 0xf7ecdc },
};

/** Window proportion per room: wide sash, tall kitchen, low industrial. */
const ROOM_WINDOWS: Record<RoomId, readonly [number, number]> = {
  workbench: [1, 1],
  kitchen: [0.76, 1.16],
  beam: [1.34, 0.74],
};

interface SteamBit {
  x: number;
  y: number;
  z: number;
  scale: number;
  phase: number;
  timer: number;
}

function mergeParts(parts: readonly THREE.BufferGeometry[]): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (const part of parts) {
    const position = part.getAttribute("position");
    const normal = part.getAttribute("normal");
    const uv = part.getAttribute("uv");
    const index = part.getIndex();
    const base = positions.length / 3;
    for (let i = 0; i < position.count; i++) {
      positions.push(position.getX(i), position.getY(i), position.getZ(i));
      normals.push(normal.getX(i), normal.getY(i), normal.getZ(i));
      uvs.push(uv ? uv.getX(i) : 0, uv ? uv.getY(i) : 0);
    }
    if (index) for (let i = 0; i < index.count; i++) indices.push(base + index.getX(i));
    part.dispose();
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  merged.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  merged.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  merged.setIndex(indices);
  return merged;
}

/**
 * One geometry per anchor kind: the mount, its backing plate and the target
 * ring, so the ring can never be drawn without the mount it marks.
 */
function anchorGeometry(parts: readonly THREE.BufferGeometry[]): THREE.BufferGeometry {
  return mergeParts(parts);
}

export interface BuiltSegment {
  platform: PlatformSpec;
  group: THREE.Group;
  nutMeshes: THREE.Mesh[];
  ring: THREE.Mesh | null;
  saw: THREE.Object3D | null;
  steam: SteamBit[];
  staticBoxes: StaticBox[];
  haloTimer: number;
}

interface StaticBox {
  key: string;
  spec: BoxSpec;
}

/** Boxes share one unit geometry, so they can be merged by hand with no import. */
function mergeBoxes(specs: readonly BoxSpec[]): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (const s of specs) {
    const hx = s.sx / 2;
    const hy = s.sy / 2;
    const hz = s.sz / 2;
    const faces: readonly (readonly [number[], number[][]])[] = [
      [[0, 0, 1], [[-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz]]],
      [[0, 0, -1], [[hx, -hy, -hz], [-hx, -hy, -hz], [-hx, hy, -hz], [hx, hy, -hz]]],
      [[1, 0, 0], [[hx, -hy, hz], [hx, -hy, -hz], [hx, hy, -hz], [hx, hy, hz]]],
      [[-1, 0, 0], [[-hx, -hy, -hz], [-hx, -hy, hz], [-hx, hy, hz], [-hx, hy, -hz]]],
      [[0, 1, 0], [[-hx, hy, hz], [hx, hy, hz], [hx, hy, -hz], [-hx, hy, -hz]]],
      [[0, -1, 0], [[-hx, -hy, -hz], [hx, -hy, -hz], [hx, -hy, hz], [-hx, -hy, hz]]],
    ];
    for (const [normal, corners] of faces) {
      const base = positions.length / 3;
      for (const corner of corners) {
        positions.push(s.x + corner[0], s.y + corner[1], s.z + corner[2]);
        normals.push(normal[0], normal[1], normal[2]);
      }
      uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
      indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  return geometry;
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
  private readonly merged = new Map<string, THREE.Mesh>();
  private readonly anchors = new Map<AnchorKind, THREE.InstancedMesh>();
  private readonly clutter = new Map<PropKind, THREE.InstancedMesh>();
  private readonly clutterLift = new Map<PropKind, number>();
  private readonly nutInstances: THREE.InstancedMesh;
  private hazardMesh!: THREE.InstancedMesh;
  private windowFrames!: THREE.InstancedMesh;
  private windowSkies!: THREE.InstancedMesh;
  private skyMaterial!: THREE.MeshBasicMaterial;
  private roomTarget: RoomId = "workbench";
  private rangeStartX = 0;
  private readonly paletteColor = new THREE.Color();
  private readonly ventTimers = new Map<number, number>();
  private readonly anchorDummy = new THREE.Object3D();
  private readonly puddleMesh: THREE.Mesh;
  private readonly sawGroup: THREE.Group;
  private focusX = 0;
  private readonly unitCylinder = new THREE.CylinderGeometry(1, 1, 1, 14);
  private readonly nutGeometry = new THREE.OctahedronGeometry(0.085, 0);
  private readonly soft = createSoftTexture("rgba(255,255,255,0.55)", "rgba(255,255,255,0)");

  private readonly materials: Record<string, THREE.Material>;
  private readonly particles: ParticleField;
  private readonly steamColor = new THREE.Color(0xffe8cc);
  private readonly haloColor = new THREE.Color(0xffc23a);
  private readonly puddleMaterial: THREE.MeshStandardMaterial;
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

    this.particles = new ParticleField(scene);

    const anchorShapes: [AnchorKind, THREE.BufferGeometry, THREE.Material][] = [
      [
        "screw",
        anchorGeometry([
          new THREE.BoxGeometry(0.2, 0.2, 0.02).translate(0, 0, -0.05),
          new THREE.BoxGeometry(0.2, 0.026, 0.026).translate(-0.1, 0, 0),
          new THREE.BoxGeometry(0.05, 0.08, 0.08).translate(0.02, 0, 0),
        ]),
        this.materials.chrome as THREE.Material,
      ],
      [
        "magnet",
        anchorGeometry([
          new THREE.BoxGeometry(0.2, 0.2, 0.02).translate(0, 0, -0.05),
          new THREE.BoxGeometry(0.13, 0.13, 0.05),
          new THREE.BoxGeometry(0.04, 0.14, 0.052).translate(-0.035, 0, 0),
          new THREE.BoxGeometry(0.04, 0.14, 0.052).translate(0.035, 0, 0),
        ]),
        this.materials.red as THREE.Material,
      ],
      [
        "ledge",
        anchorGeometry([
          new THREE.BoxGeometry(0.2, 0.2, 0.02).translate(0, 0, -0.05),
          new THREE.BoxGeometry(0.15, 0.028, 0.05),
          new THREE.BoxGeometry(0.028, 0.16, 0.05).translate(-0.06, -0.075, 0),
          new THREE.BoxGeometry(0.1, 0.05, 0.02).translate(0, 0.02, -0.03),
        ]),
        this.materials.brass as THREE.Material,
      ],
    ];
    for (const [kind, geometry, material] of anchorShapes) {
      const mesh = new THREE.InstancedMesh(geometry, material, 24);
      mesh.frustumCulled = false;
      mesh.count = 0;
      scene.add(mesh);
      this.anchors.set(kind, mesh);
    }

    const clutterShapes: [PropKind, THREE.BufferGeometry, THREE.Material, number][] = [
      ["mug", new THREE.CylinderGeometry(0.075, 0.065, 0.12, 10), this.materials.ceramic as THREE.Material, 0.06],
      ["toaster", new THREE.BoxGeometry(0.3, 0.2, 0.2), this.materials.chrome as THREE.Material, 0.1],
      ["board", new THREE.BoxGeometry(0.58, 0.026, 0.34), this.materials.board as THREE.Material, 0.013],
      ["jar", new THREE.CylinderGeometry(0.075, 0.075, 0.24, 10), this.materials.glass as THREE.Material, 0.12],
      ["bowl", new THREE.SphereGeometry(0.15, 10, 6), this.materials.ceramic as THREE.Material, 0.066],
    ];
    for (const [kind, geometry, material, lift] of clutterShapes) {
      const mesh = new THREE.InstancedMesh(geometry, material, 32);
      mesh.frustumCulled = false;
      mesh.count = 0;
      scene.add(mesh);
      this.clutter.set(kind, mesh);
      this.clutterLift.set(kind, lift);
    }


    this.hazardMesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.42, metalness: 0.28 }),
      48,
    );
    this.hazardMesh.frustumCulled = false;
    this.hazardMesh.count = 0;
    scene.add(this.hazardMesh);

    this.puddleMaterial = new THREE.MeshStandardMaterial({
      map: coffeeTexture(),
      transparent: true,
      opacity: 0.95,
      roughness: 0.16,
      metalness: 0.06,
      depthWrite: false,
    });
    this.nutMaterial = new THREE.MeshStandardMaterial({
      color: 0xffcf4a,
      roughness: 0.22,
      metalness: 0.85,
      emissive: 0x8a5400,
      emissiveIntensity: 1.3,
    });
    this.shadowMaterial = new THREE.MeshBasicMaterial({
      map: this.soft,
      color: 0x241a10,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    });

    this.nutInstances = new THREE.InstancedMesh(this.nutGeometry, this.nutMaterial, 24);
    this.nutInstances.frustumCulled = false;
    this.nutInstances.count = 0;
    scene.add(this.nutInstances);
    this.puddleMesh = new THREE.Mesh(new THREE.CircleGeometry(0.5, 26), this.puddleMaterial);
    this.puddleMesh.rotation.x = -Math.PI / 2;
    this.puddleMesh.visible = false;
    scene.add(this.puddleMesh);

    this.sawGroup = new THREE.Group();
    {
      const shape = new THREE.Shape();
      const teeth = 12;
      for (let i = 0; i <= teeth * 2; i++) {
        const angle = (i / (teeth * 2)) * Math.PI * 2;
        const radius = i % 2 === 0 ? 0.24 : 0.24 * 0.82;
        const px = Math.cos(angle) * radius;
        const py = Math.sin(angle) * radius;
        if (i === 0) shape.moveTo(px, py);
        else shape.lineTo(px, py);
      }
      const disc = new THREE.Mesh(new THREE.ShapeGeometry(shape), this.materials.chrome as THREE.Material);
      const hub = new THREE.Mesh(this.unitCylinder, this.materials.red as THREE.Material);
      hub.scale.set(0.055, 0.032, 0.055);
      hub.rotation.x = Math.PI / 2;
      this.sawGroup.add(disc, hub);
    }
    this.sawGroup.visible = false;
    scene.add(this.sawGroup);

    this.buildWindowWall(scene);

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


  /** Real windows on the painted wall: frames and sky, spaced along x. */
  private buildWindowWall(scene: THREE.Scene): void {
    const sky = (() => {
      const canvas = document.createElement("canvas");
      canvas.width = 256;
      canvas.height = 128;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Canvas2D unavailable for window sky");
      const g = ctx.createLinearGradient(0, 0, 0, 128);
      g.addColorStop(0, "#6fa6cf");
      g.addColorStop(0.6, "#a9cde3");
      g.addColorStop(1, "#e8f0ee");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 256, 128);
      for (let i = 0; i < 7; i++) {
        ctx.fillStyle = "rgba(255,255,255,0.7)";
        ctx.beginPath();
        ctx.ellipse(20 + i * 34, 40 + ((i * 23) % 40), 24, 8, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      return texture;
    })();

    const frameGeometry = mergeParts([
      new THREE.BoxGeometry(2.5, 0.12, 0.1).translate(0, 0.78, 0),
      new THREE.BoxGeometry(2.5, 0.12, 0.1).translate(0, -0.78, 0),
      new THREE.BoxGeometry(0.12, 1.68, 0.1).translate(-1.19, 0, 0),
      new THREE.BoxGeometry(0.12, 1.68, 0.1).translate(1.19, 0, 0),
      new THREE.BoxGeometry(0.08, 1.56, 0.08),
    ]);
    const skyMaterial = new THREE.MeshBasicMaterial({ map: sky, fog: true });
    const frames = new THREE.InstancedMesh(frameGeometry, this.materials.dark as THREE.Material, 20);
    const skies = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(2.3, 1.44),
      skyMaterial,
      20,
    );
    frames.frustumCulled = false;
    skies.frustumCulled = false;
    frames.count = 0;
    skies.count = 0;
    scene.add(frames, skies);
    this.windowFrames = frames;
    this.windowSkies = skies;
    this.skyMaterial = skyMaterial;
  }

  private buildStaticRoom(): void {
    const { scene } = this;
    const tile = this.materials.tile as THREE.MeshStandardMaterial;
    const floorMat = this.materials.floor as THREE.MeshStandardMaterial;

    const backsplash = new THREE.Mesh(new THREE.PlaneGeometry(260, 0.62), tile);
    backsplash.position.set(0, 0.31, -1.485);
    scene.add(backsplash);

    const floor = new THREE.Mesh(new THREE.PlaneGeometry(260, 26), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, FLOOR_Y, 3.0);
    scene.add(floor);

  }

  addPlatform(platform: PlatformSpec): BuiltSegment {
    if (platform.index === 0) this.rangeStartX = platform.standX;
    const group = new THREE.Group();
    const width = platform.endX - platform.startX;
    const mid = (platform.startX + platform.endX) / 2;
    const steam: SteamBit[] = [];

    const staticBoxes: StaticBox[] = [];
    this.recordStatic(staticBoxes, "marble", { x: mid, y: -0.075, z: -0.36, sx: width, sy: 0.15, sz: 1.48, material: this.materials.marble });
    this.recordStatic(staticBoxes, "wood", { x: mid, y: -0.36, z: -0.4, sx: width - 0.01, sy: 0.44, sz: 1.34, material: this.materials.wood });
    this.recordStatic(staticBoxes, "dark", { x: mid, y: -0.014, z: 0.39, sx: width, sy: 0.035, sz: 0.06, material: this.materials.dark });
    this.recordStatic(staticBoxes, "marble", { x: mid, y: 0.045, z: -1.02, sx: width, sy: 0.09, sz: 0.05, material: this.materials.marble });

    // Cabinet door seams: two thin recesses per metre-ish.
    const doors = Math.max(2, Math.round(width / 1.1));
    for (let i = 1; i < doors; i++) {
      this.recordStatic(staticBoxes, "dark", {
        x: platform.startX + (width / doors) * i,
        y: -0.36,
        z: 0.276,
        sx: 0.012,
        sy: 0.4,
        sz: 0.012,
        material: this.materials.dark,
      });
    }

    // Room dressing rides the same material buckets, so it adds no draw calls.
    const room = roomAt(platform.metres).id;
    if (room === "workbench") {
      this.recordStatic(staticBoxes, "wood", {
        x: mid,
        y: 1.12,
        z: -1.44,
        sx: width - 0.1,
        sy: 1.0,
        sz: 0.035,
        material: this.materials.wood,
      });
      for (let i = 0; i < 4; i++) {
        this.recordStatic(staticBoxes, "brass", {
          x: platform.startX + 0.45 + (width / 4) * i,
          y: 1.52,
          z: -1.41,
          sx: 0.028,
          sy: 0.1,
          sz: 0.05,
          material: this.materials.brass,
        });
      }
      this.recordStatic(staticBoxes, "dark", {
        x: mid,
        y: 2.0,
        z: -1.18,
        sx: 0.018,
        sy: 0.62,
        sz: 0.018,
        material: this.materials.dark,
      });
      this.recordStatic(staticBoxes, "brass", {
        x: mid,
        y: 1.66,
        z: -1.18,
        sx: 0.13,
        sy: 0.17,
        sz: 0.13,
        material: this.materials.brass,
      });
    }
    if (room === "beam") {
      this.recordStatic(staticBoxes, "brass", {
        x: mid,
        y: 0.4,
        z: -1.46,
        sx: width,
        sy: 0.05,
        sz: 0.03,
        material: this.materials.brass,
      });
      for (let i = 0; i < 3; i++) {
        this.recordStatic(staticBoxes, "dark", {
          x: platform.startX + 0.5 + (width / 3) * i,
          y: 2.02,
          z: -1.3,
          sx: 0.032,
          sy: 0.52,
          sz: 0.032,
          material: this.materials.dark,
        });
      }
    }

    const built: BuiltSegment = {
      platform,
      group,
      nutMeshes: [],
      ring: null,
      saw: null,
      steam,
      staticBoxes,
      haloTimer: 0,
    };

    if (platform.anchor.y < 0.18) {
      staticBoxes.push({
        key: "brass",
        spec: {
          x: platform.anchor.x - 0.055,
          y: (platform.anchor.y + 0.02) / 2,
          z: 0.35,
          sx: 0.026,
          sy: 0.02 - platform.anchor.y + 0.16,
          sz: 0.026,
          material: this.materials.brass,
        },
      });
    }

    this.scene.add(group);
    this.built.push(built);
    return built;
  }



  private recordStatic(list: StaticBox[], key: StaticBox["key"], spec: BoxSpec): void {
    list.push({ key, spec });
  }

  /** Rebuild the merged counter shell; called only when platforms are added or removed. */
  rebuildStatic(): void {
    const byKey = new Map<string, BoxSpec[]>();
    for (const segment of this.built) {
      for (const entry of segment.staticBoxes) {
        let list = byKey.get(entry.key);
        if (!list) {
          list = [];
          byKey.set(entry.key, list);
        }
        list.push(entry.spec);
      }
    }
    for (const mesh of this.merged.values()) {
      this.scene.remove(mesh);
      mesh.geometry.dispose();
    }
    this.merged.clear();
    for (const [key, list] of byKey) {
      const mesh = new THREE.Mesh(mergeBoxes(list), this.materials[key] as THREE.Material);
      this.scene.add(mesh);
      this.merged.set(key, mesh);
    }

    const kindCounts = new Map<AnchorKind, number>();
    for (const segment of this.built) {
      const anchor = segment.platform.anchor;
      this.anchorDummy.position.set(anchor.x, anchor.y, 0.36);
      this.anchorDummy.rotation.set(0, 0, 0);
      this.anchorDummy.scale.setScalar(1);
      this.anchorDummy.updateMatrix();
      const mesh = this.anchors.get(anchor.kind);
      if (mesh) {
        const slot = kindCounts.get(anchor.kind) ?? 0;
        mesh.setMatrixAt(slot, this.anchorDummy.matrix);
        kindCounts.set(anchor.kind, slot + 1);
      }
    }
    for (const [kind, mesh] of this.anchors) {
      mesh.count = kindCounts.get(kind) ?? 0;
      mesh.instanceMatrix.needsUpdate = true;
    }

    const propCounts = new Map<PropKind, number>();
    for (const segment of this.built) {
      for (const prop of segment.platform.props) {
        const mesh = this.clutter.get(prop.kind);
        if (!mesh) continue;
        const slot = propCounts.get(prop.kind) ?? 0;
        if (slot >= 32) continue;
        this.anchorDummy.position.set(prop.x, this.clutterLift.get(prop.kind) ?? 0, prop.z);
        this.anchorDummy.rotation.set(0, prop.rotation, 0);
        this.anchorDummy.scale.setScalar(prop.scale);
        this.anchorDummy.updateMatrix();
        mesh.setMatrixAt(slot, this.anchorDummy.matrix);
        propCounts.set(prop.kind, slot + 1);
      }
    }
    for (const [kind, mesh] of this.clutter) {
      mesh.count = propCounts.get(kind) ?? 0;
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  /** The player entered a room: windows and palette follow. */
  setRoom(room: RoomId): void {
    this.roomTarget = room;
  }

  /** Window proportions by room, rebuilt each frame (20 instances, cheap). */
  private layoutWindows(): void {
    const dummy = this.anchorDummy;
    for (let i = 0; i < 20; i++) {
      const x = -4 + i * 3;
      const metres = (x - this.rangeStartX) * 4;
      const [sx, sy] = ROOM_WINDOWS[roomAt(metres).id];
      dummy.position.set(x, 1.45 - (1 - sy) * 0.22, -1.96);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(sx, sy, 1);
      dummy.updateMatrix();
      this.windowFrames.setMatrixAt(i, dummy.matrix);
      dummy.position.z = -1.98;
      dummy.updateMatrix();
      this.windowSkies.setMatrixAt(i, dummy.matrix);
    }
    this.windowFrames.count = 20;
    this.windowSkies.count = 20;
    this.windowFrames.instanceMatrix.needsUpdate = true;
    this.windowSkies.instanceMatrix.needsUpdate = true;
  }

  /** Eases wall, floor, cabinet and sky colour toward the current room palette. */
  private lerpPalette(dt: number): void {
    const palette = ROOM_PALETTES[this.roomTarget];
    const k = 1 - Math.exp(-3.2 * Math.min(dt, 0.1));
    const tint = (material: THREE.Material | undefined, hex: number): void => {
      const color = (material as THREE.MeshStandardMaterial | undefined)?.color;
      if (!color) return;
      this.paletteColor.setHex(hex);
      color.lerp(this.paletteColor, k);
    };
    tint(this.materials.tile, palette.tile);
    tint(this.materials.floor, palette.floor);
    tint(this.materials.wood, palette.wood);
    tint(this.materials.marble, palette.marble);
    this.paletteColor.setHex(palette.sky);
    this.skyMaterial.color.lerp(this.paletteColor, k);
  }

  /** The renderer tells the room where the player is, for pooled hazards. */
  setFocus(x: number): void {
    this.focusX = x;
  }

  private placeHazards(): void {
    let puddle: PlatformSpec | null = null;
    let saw: PlatformSpec | null = null;
    for (const segment of this.built) {
      const p = segment.platform;
      if (p.puddle && p.puddle.x > this.focusX - 3 && (!puddle || p.puddle.x < puddle.puddle!.x)) puddle = p;
      if (p.saw && p.saw.x > this.focusX - 3 && (!saw || p.saw.x < saw.saw!.x)) saw = p;
    }
    if (puddle?.puddle) {
      this.puddleMesh.visible = true;
      this.puddleMesh.position.set(puddle.puddle.x, FLOOR_Y + 0.008, 0.18);
      this.puddleMesh.scale.set(puddle.puddle.width, puddle.puddle.width * 1.85, 1);
    } else {
      this.puddleMesh.visible = false;
    }
    if (saw?.saw) {
      this.sawGroup.visible = true;
      this.sawGroup.position.set(saw.saw.x, saw.saw.y + 0.17, 0.16);
    } else {
      this.sawGroup.visible = false;
    }
  }

  update(dt: number, elapsed: number, runTime = elapsed): void {
    this.placeHazards();
    this.placeExtras(elapsed, runTime);
    this.layoutWindows();
    this.lerpPalette(dt);
    for (const segment of this.built) {
      if (segment.saw) segment.saw.rotation.z += dt * 7;
      const vent = segment.platform.vent;
      if (vent) {
        const left = (this.ventTimers.get(segment.platform.index) ?? 0) - dt;
        if (left <= 0) {
          this.ventTimers.set(segment.platform.index, 0.22);
          this.particles.spawn(
            vent.x + (Math.random() - 0.5) * 0.12,
            0.12,
            0.05,
            0.9,
            1.1,
            this.steamColor,
            0.5,
          );
        } else {
          this.ventTimers.set(segment.platform.index, left);
        }
      }
      const { ring } = segment;
      if (ring) {
        const pulse = 1 + Math.sin(elapsed * 3.4 + segment.platform.index) * 0.12;
        ring.scale.setScalar(pulse);
        ring.rotation.z = elapsed * 0.6;
      }
      for (let i = 0; i < segment.steam.length; i++) {
        const bit = segment.steam[i];
        bit.timer -= dt;
        if (bit.timer <= 0) {
          bit.timer = 0.34 + bit.phase * 0.03;
          this.particles.spawn(
            bit.x + Math.sin(elapsed + bit.phase) * 0.05,
            bit.y,
            bit.z,
            bit.scale,
            0.9,
            this.steamColor,
            0.34,
          );
        }
      }
      segment.haloTimer -= dt;
      const haloDue = segment.haloTimer <= 0;
      if (haloDue) segment.haloTimer = 0.7;
      for (let i = 0; i < segment.platform.nuts.length; i++) {
        const spec = segment.platform.nuts[i];
        if (haloDue && !spec.taken) {
          this.particles.spawn(spec.x, spec.y, 0.12, 1.1, 1.4, this.haloColor, 0);
        }
      }
    }
    let nutSlot = 0;
    for (const segment of this.built) {
      const nuts = segment.platform.nuts;
      for (let i = 0; i < nuts.length && nutSlot < 24; i++) {
        const spec = nuts[i];
        this.anchorDummy.position.set(spec.x, spec.y, 0.12);
        this.anchorDummy.rotation.set(0.2, 0.5 + i, 0.1);
        this.anchorDummy.scale.setScalar(spec.taken ? 0.001 : 1);
        this.anchorDummy.updateMatrix();
        this.nutInstances.setMatrixAt(nutSlot++, this.anchorDummy.matrix);
      }
    }
    this.nutInstances.count = nutSlot;
    this.nutInstances.instanceMatrix.needsUpdate = true;
    this.particles.update(dt);
  }

  /**
   * The four room obstacles share one box mesh with a colour per instance, so
   * they cost one draw call in total.
   */
  private placeExtras(elapsed: number, runTime: number): void {
    let slot = 0;
    const color = new THREE.Color();
    const dummy = this.anchorDummy;
    const put = (
      x: number,
      y: number,
      z: number,
      sx: number,
      sy: number,
      sz: number,
      hex: number,
    ): void => {
      if (slot >= 48) return;
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();
      this.hazardMesh.setMatrixAt(slot, dummy.matrix);
      this.hazardMesh.setColorAt(slot, color.setHex(hex));
      slot += 1;
    };
    for (const segment of this.built) {
      const p = segment.platform;
      if (p.vent) {
        put(p.vent.x, PLAYER_Y + 0.08, 0.02, p.vent.radius * 4, 0.16, 0.74, 0x1f2429);
        put(p.vent.x, PLAYER_Y + 0.165, 0.02, p.vent.radius * 3.6, 0.035, 0.66, 0xc9d2d8);
        put(p.vent.x, PLAYER_Y + 0.185, 0.02, p.vent.radius * 1.4, 0.03, 0.26, 0x0d1013);
      }
      if (p.ladle) {
        const swing = Math.sin(elapsed * 2.6 + p.index) * 0.09;
        put(p.ladle.x + swing, p.ladle.y + 0.85, 0.05, 0.055, 1.5, 0.055, 0x6f787e);
        put(
          p.ladle.x + swing,
          p.ladle.y,
          0.05,
          p.ladle.radius * 4.6,
          0.34,
          p.ladle.radius * 4.6,
          0xf2f5f7,
        );
        put(
          p.ladle.x + swing,
          p.ladle.y - 0.2,
          0.05,
          p.ladle.radius * 3.4,
          0.12,
          p.ladle.radius * 3.4,
          0x3f474c,
        );
      }
      if (p.can) {
        const x = Math.max(p.startX, p.can.x - p.can.speed * runTime);
        put(x, PLAYER_Y + 0.2, 0.05, 0.24, 0.4, 0.24, 0xd64a3a);
        put(x, PLAYER_Y + 0.2, 0.05, 0.25, 0.06, 0.25, 0xe8e2d6);
      }
      if (p.honey) {
        const honey = p.honey;
        put(honey.x, PLAYER_Y + 0.04, 0.02, honey.width * 1.2, 0.08, 0.76, 0x8a4a00);
        put(honey.x, PLAYER_Y + 0.09, 0.02, honey.width * 1.1, 0.025, 0.7, 0xffc21a);
        put(honey.x, PLAYER_Y + 0.108, 0.02, honey.width * 0.68, 0.014, 0.44, 0xffe9a3);
      }
    }
    this.hazardMesh.count = Math.min(slot, 48);
    this.hazardMesh.instanceMatrix.needsUpdate = true;
    if (this.hazardMesh.instanceColor) this.hazardMesh.instanceColor.needsUpdate = true;
  }

  removeBefore(x: number): boolean {
    let removed = false;
    for (let i = this.built.length - 1; i >= 0; i--) {
      const segment = this.built[i];
      if (segment.platform.endX < x - 15) {
        this.scene.remove(segment.group);
        this.built.splice(i, 1);
        removed = true;
      }
    }
    return removed;
  }

  clear(): void {
    for (const segment of this.built) {
      this.scene.remove(segment.group);
    }
    this.built.length = 0;
    for (const mesh of this.merged.values()) {
      this.scene.remove(mesh);
      mesh.geometry.dispose();
    }
    this.merged.clear();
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
