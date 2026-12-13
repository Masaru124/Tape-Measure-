import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { AssetKit } from "./assets.ts";
import { createSoftTexture } from "./rulerTexture";
import { MOUTH_X, MOUTH_Y, PLAYER_Y } from "../sim/constants.ts";
import { canX } from "../sim/hazards.ts";
import { powerPosition, type PowerKind } from "../sim/powerups.ts";
import type { AnchorKind, PlatformSpec, PropKind } from "../gen/types.ts";
import { roomAt, type RoomId } from "../gen/rooms.ts";
import { ParticleField } from "./particles.ts";

export { MOUTH_X, MOUTH_Y, PLAYER_Y };
export const COUNTER_TOP = 0;
export const FLOOR_Y = -0.76;

/** Palette every 50 m: three rooms repeat, then industrial/courtyard/night
 * kitchen (past 150 m), cycle every 300 m. */
const BLOCK_PALETTES: readonly Record<
  "tile" | "wall" | "floor" | "wood" | "marble" | "sky",
  number
>[] = [
  { tile: 0xeaf0e8, wall: 0xd8d0c2, floor: 0xc8aa8a, wood: 0x9e693e, marble: 0xebe4d8, sky: 0xffffff },
  { tile: 0xd8e5ea, wall: 0xcbd4dc, floor: 0xb6a18a, wood: 0x8a5c3f, marble: 0xe3e8ed, sky: 0xeaf3fc },
  { tile: 0xc9cec4, wall: 0xc5bfb3, floor: 0xb0a594, wood: 0x78604c, marble: 0xded9cc, sky: 0xf7eddc },
  { tile: 0xb8c4ce, wall: 0xb2bcc6, floor: 0x9aa2aa, wood: 0x626c75, marble: 0xd2dae2, sky: 0xdde7f3 },
  { tile: 0xd2dcc2, wall: 0xc6cbb4, floor: 0xb2ad88, wood: 0x88794f, marble: 0xe4e6d2, sky: 0xdfeed4 },
  { tile: 0x959ec6, wall: 0x7c82a6, floor: 0x7c749e, wood: 0x554c74, marble: 0xc2bfe0, sky: 0x7a84b8 },
];

const ROOM_WINDOWS: Record<RoomId, readonly [number, number]> = {
  workbench: [1.0, 1.0],
  kitchen: [0.84, 1.12],
  beam: [1.22, 0.82],
};

interface SteamBit {
  x: number;
  y: number;
  z: number;
  scale: number;
  phase: number;
  timer: number;
}

/** Bake a flat RGB color into a geometry so multi-part meshes share one material. */
function colorize(geo: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
  const out = geo.index ? geo.toNonIndexed() : geo.clone();
  if (!out.getAttribute("normal")) out.computeVertexNormals();
  if (!out.getAttribute("uv")) {
    const count = out.getAttribute("position").count;
    out.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array(count * 2), 2));
  }
  const pos = out.getAttribute("position");
  const cols = new Float32Array(pos.count * 3);
  const c = new THREE.Color(hex);
  for (let i = 0; i < pos.count; i++) {
    cols[i * 3] = c.r;
    cols[i * 3 + 1] = c.g;
    cols[i * 3 + 2] = c.b;
  }
  out.setAttribute("color", new THREE.BufferAttribute(cols, 3));
  return out;
}

function mergeColored(parts: readonly THREE.BufferGeometry[]): THREE.BufferGeometry {
  const normalized = parts.map((p) => {
    const out = p.index ? p.toNonIndexed() : p;
    if (!out.getAttribute("normal")) out.computeVertexNormals();
    if (!out.getAttribute("uv")) {
      const count = out.getAttribute("position").count;
      out.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array(count * 2), 2));
    }
    return out;
  });
  const merged = mergeGeometries(normalized, false);
  for (const p of normalized) p.dispose();
  if (!merged) throw new Error("Failed to merge geometries");
  merged.computeBoundingSphere();
  return merged;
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

interface BoxSpec {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  material: THREE.Material;
}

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
      const [fnx, fny, fnz] = normal;
      const uSpan = fnz !== 0 ? s.sx : fnx !== 0 ? s.sz : s.sx;
      const vSpan = fny !== 0 ? s.sz : s.sy;
      uvs.push(0, 0, uSpan, 0, uSpan, vSpan, 0, vSpan);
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

function canvasTexture(
  size: number,
  draw: (ctx: CanvasRenderingContext2D, size: number) => void,
  repeatX = 1,
  repeatY = 1,
  anisotropy = 4,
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
  texture.anisotropy = anisotropy;
  return texture;
}

function woodTexture(isSoftware = false): THREE.CanvasTexture {
  return canvasTexture(
    isSoftware ? 256 : 512,
    (ctx, size) => {
      ctx.fillStyle = "#946239";
      ctx.fillRect(0, 0, size, size);
      let s = 42;
      const rand = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
      for (let i = 0; i < 120; i++) {
        const y = rand() * size;
        ctx.strokeStyle = `rgba(${34 + rand() * 36}, ${18 + rand() * 18}, ${8 + rand() * 10}, ${(0.06 + rand() * 0.16).toFixed(2)})`;
        ctx.lineWidth = 0.6 + rand() * 2.4;
        ctx.beginPath();
        ctx.moveTo(-10, y);
        for (let x = 0; x <= size + 20; x += 28) {
          ctx.lineTo(x, y + Math.sin(x * 0.025 + i) * 3.0);
        }
        ctx.stroke();
      }
    },
    1,
    1,
    isSoftware ? 1 : 4,
  );
}

function marbleTexture(isSoftware = false): THREE.CanvasTexture {
  return canvasTexture(
    isSoftware ? 256 : 512,
    (ctx, size) => {
      const base = ctx.createLinearGradient(0, 0, size, size);
      base.addColorStop(0, "#f5efe5");
      base.addColorStop(0.5, "#ece4d7");
      base.addColorStop(1, "#e4dac9");
      ctx.fillStyle = base;
      ctx.fillRect(0, 0, size, size);
      let s = 109;
      const rand = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
      for (let i = 0; i < 22; i++) {
        ctx.strokeStyle = `rgba(148, 134, 118, ${(0.08 + rand() * 0.14).toFixed(2)})`;
        ctx.lineWidth = 0.6 + rand() * 2.6;
        ctx.beginPath();
        let x = rand() * size;
        let y = -10;
        ctx.moveTo(x, y);
        while (y < size + 10) {
          x += (rand() - 0.5) * 42;
          y += 16 + rand() * 26;
          ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      for (let i = 0; i < 1400; i++) {
        ctx.fillStyle = `rgba(90,75,60,${(rand() * 0.04).toFixed(3)})`;
        ctx.fillRect(rand() * size, rand() * size, 1.5, 1.5);
      }
    },
    0.5,
    0.5,
    isSoftware ? 1 : 4,
  );
}

/** Crisp offset subway brick tile for the backsplash and lower kitchen wall. */
function subwayTileTexture(isSoftware = false): THREE.CanvasTexture {
  return canvasTexture(
    isSoftware ? 256 : 512,
    (ctx, size) => {
      ctx.fillStyle = "#b8b2a6"; // mortar grout
      ctx.fillRect(0, 0, size, size);
      const rows = 8;
      const cols = 4;
      const rowH = size / rows;
      const colW = size / cols;
      const gap = 3;
      let s = 777;
      const rand = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
      for (let r = 0; r < rows; r++) {
        const offset = (r % 2) * (colW * 0.5);
        for (let c = -1; c <= cols; c++) {
          const x = c * colW + offset + gap;
          const y = r * rowH + gap;
          const w = colW - gap * 2;
          const h = rowH - gap * 2;
          const tone = Math.floor(rand() * 10) - 5;
          const g = ctx.createLinearGradient(x, y, x, y + h);
          g.addColorStop(0, `rgb(${248 + tone}, ${244 + tone}, ${235 + tone})`);
          g.addColorStop(0.85, `rgb(${238 + tone}, ${233 + tone}, ${222 + tone})`);
          g.addColorStop(1, `rgb(${216 + tone}, ${210 + tone}, ${198 + tone})`);
          ctx.fillStyle = g;
          ctx.fillRect(x, y, w, h);
          // Bevel highlight on top edge of each glazed ceramic subway tile
          ctx.fillStyle = "rgba(255,255,255,0.55)";
          ctx.fillRect(x + 2, y + 1.5, w - 4, 2);
        }
      }
    },
    1.15,
    1.15,
    isSoftware ? 1 : 4,
  );
}

/** Warm matte plaster for the upper kitchen wall above the dado trim. */
function plasterTexture(isSoftware = false): THREE.CanvasTexture {
  return canvasTexture(
    isSoftware ? 256 : 512,
    (ctx, size) => {
      ctx.fillStyle = "#e8e1d5";
      ctx.fillRect(0, 0, size, size);
      let s = 303;
      const rand = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
      for (let i = 0; i < 2400; i++) {
        const v = Math.floor(195 + rand() * 45);
        ctx.fillStyle = `rgba(${v},${v - 5},${v - 12},0.06)`;
        ctx.fillRect(rand() * size, rand() * size, 2 + rand() * 6, 2 + rand() * 4);
      }
    },
    0.5,
    0.5,
    isSoftware ? 1 : 4,
  );
}

function floorTexture(isSoftware = false): THREE.CanvasTexture {
  return canvasTexture(
    isSoftware ? 256 : 512,
    (ctx, size) => {
      ctx.fillStyle = "#7a6656";
      ctx.fillRect(0, 0, size, size);
      const tile = size / 4;
      const gap = 3;
      let s = 919;
      const rand = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
      for (let y = 0; y < 4; y++) {
        for (let x = 0; x < 4; x++) {
          const px = x * tile + gap;
          const py = y * tile + gap;
          const w = tile - gap * 2;
          const tint = Math.floor(rand() * 14) - 7;
          const g = ctx.createLinearGradient(px, py, px + w, py + w);
          g.addColorStop(0, `rgb(${210 + tint}, ${188 + tint}, ${160 + tint})`);
          g.addColorStop(1, `rgb(${188 + tint}, ${166 + tint}, ${138 + tint})`);
          ctx.fillStyle = g;
          ctx.fillRect(px, py, w, w);
          ctx.fillStyle = "rgba(255,248,232,0.22)";
          ctx.fillRect(px + 2, py + 2, w - 4, 2);
        }
      }
    },
    90,
    9,
    isSoftware ? 1 : 4,
  );
}

function coffeeTexture(): THREE.CanvasTexture {
  return canvasTexture(256, (ctx, size) => {
    ctx.clearRect(0, 0, size, size);
    const cx = size / 2;
    const cy = size / 2;
    const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, size * 0.45);
    g.addColorStop(0, "rgba(44,20,8,0.98)");
    g.addColorStop(0.55, "rgba(68,32,12,0.95)");
    g.addColorStop(0.78, "rgba(138,84,42,0.82)");
    g.addColorStop(0.92, "rgba(166,112,64,0.45)");
    g.addColorStop(1, "rgba(166,112,64,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    let s = 55;
    const rand = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
    for (let i = 0; i < 9; i++) {
      const a = rand() * Math.PI * 2;
      const r = size * (0.28 + rand() * 0.14);
      ctx.beginPath();
      ctx.ellipse(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 8 + rand() * 20, 6 + rand() * 14, a, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(56,26,10,0.84)";
      ctx.fill();
    }
    // Glossy specular highlight on the liquid surface
    ctx.fillStyle = "rgba(255,242,216,0.34)";
    ctx.beginPath();
    ctx.ellipse(cx - 22, cy - 24, 28, 12, -0.45, 0, Math.PI * 2);
    ctx.fill();
  });
}

function labelTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas2D unavailable for label");
  ctx.fillStyle = "#1b1612";
  ctx.fillRect(0, 0, 512, 256);
  // Warm cream badge inset with chamfered border
  ctx.fillStyle = "#f7ecd4";
  ctx.fillRect(14, 14, 484, 228);
  ctx.fillStyle = "#221a12";
  ctx.fillRect(24, 24, 464, 14);
  ctx.fillRect(24, 218, 464, 14);
  // Red steel badge accent
  ctx.fillStyle = "#c93b21";
  ctx.fillRect(36, 156, 134, 44);
  ctx.fillStyle = "#f7ecd4";
  ctx.font = "800 26px 'Segoe UI', system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("STEEL", 103, 179);

  ctx.textAlign = "left";
  ctx.fillStyle = "#1e1610";
  ctx.font = "900 72px 'Segoe UI', system-ui, sans-serif";
  ctx.fillText("TM-SNAP", 36, 98);
  ctx.font = "800 42px ui-monospace, Consolas, monospace";
  ctx.fillStyle = "#4a3828";
  ctx.fillText("5m / 16ft", 190, 179);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function windowViewTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 384;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas2D unavailable for window view");
  // Sunlit morning sky gradient
  const sky = ctx.createLinearGradient(0, 0, 0, 384);
  sky.addColorStop(0, "#4b8ec6");
  sky.addColorStop(0.48, "#9fd0eb");
  sky.addColorStop(0.74, "#ffe7c2");
  sky.addColorStop(1, "#ffd29e");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 512, 384);

  // Soft sunlit clouds
  ctx.fillStyle = "rgba(255, 252, 244, 0.72)";
  const clouds = [
    [110, 95, 70, 22], [150, 88, 52, 20],
    [350, 118, 84, 24], [395, 110, 58, 22],
  ];
  for (const [cx, cy, rx, ry] of clouds) {
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Distant warm neighborhood rooftops & soft foliage silhouettes at the sill line
  ctx.fillStyle = "#9ab0a2";
  ctx.beginPath();
  ctx.arc(80, 360, 68, Math.PI, 0);
  ctx.arc(160, 370, 54, Math.PI, 0);
  ctx.arc(410, 355, 76, Math.PI, 0);
  ctx.fill();

  ctx.fillStyle = "#6e8777";
  ctx.beginPath();
  ctx.arc(40, 384, 58, Math.PI, 0);
  ctx.arc(125, 384, 48, Math.PI, 0);
  ctx.arc(455, 384, 64, Math.PI, 0);
  ctx.fill();

  // Distant sunlit house roofline
  ctx.fillStyle = "#b8967c";
  ctx.fillRect(220, 315, 92, 69);
  ctx.fillStyle = "#8a5a44";
  ctx.beginPath();
  ctx.moveTo(210, 315);
  ctx.lineTo(266, 276);
  ctx.lineTo(322, 315);
  ctx.closePath();
  ctx.fill();

  // Diagonal glass reflection glint
  ctx.fillStyle = "rgba(255, 255, 255, 0.16)";
  ctx.beginPath();
  ctx.moveTo(40, 0);
  ctx.lineTo(135, 0);
  ctx.lineTo(45, 384);
  ctx.lineTo(0, 384);
  ctx.closePath();
  ctx.fill();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function backdropTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 32;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas2D unavailable for backdrop");
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, "#685546");
  g.addColorStop(0.45, "#a6907c");
  g.addColorStop(0.72, "#d8c8b4");
  g.addColorStop(1, "#ece0cf");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 32, 256);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// ------------------------------------------------------------------ authored 3D geometry builders

function buildWallShelfGeometry(): THREE.BufferGeometry {
  const oak = 0xab7746;
  const iron = 0x26211c;
  const ceramic = 0xf4ecdc;
  const brass = 0xd6a638;
  const sage = 0x5c7c70;
  const parts: THREE.BufferGeometry[] = [
    // Shelf plank & back lip
    colorize(new THREE.BoxGeometry(2.1, 0.046, 0.30).translate(0, 0, 0), oak),
    // Two cast-iron L-brackets mounted to the wall
    colorize(new THREE.BoxGeometry(0.045, 0.22, 0.04).translate(-0.75, -0.13, -0.12), iron),
    colorize(new THREE.BoxGeometry(0.045, 0.04, 0.24).translate(-0.75, -0.04, -0.01), iron),
    colorize(new THREE.BoxGeometry(0.045, 0.22, 0.04).translate(0.75, -0.13, -0.12), iron),
    colorize(new THREE.BoxGeometry(0.045, 0.04, 0.24).translate(0.75, -0.04, -0.01), iron),
    // Ceramic spice canisters with solid brass lids (no invisible glass!)
    colorize(new THREE.CylinderGeometry(0.072, 0.074, 0.20, 14).translate(-0.62, 0.123, 0.02), ceramic),
    colorize(new THREE.CylinderGeometry(0.076, 0.076, 0.026, 14).translate(-0.62, 0.236, 0.02), brass),
    colorize(new THREE.CylinderGeometry(0.066, 0.068, 0.17, 14).translate(-0.40, 0.108, 0.03), sage),
    colorize(new THREE.CylinderGeometry(0.070, 0.070, 0.024, 14).translate(-0.40, 0.205, 0.03), brass),
    // Stacked ceramic bowls on the right
    colorize(new THREE.CylinderGeometry(0.13, 0.08, 0.07, 16).translate(0.45, 0.058, 0.02), ceramic),
    colorize(new THREE.CylinderGeometry(0.115, 0.07, 0.06, 16).translate(0.45, 0.11, 0.02), sage),
  ];
  return mergeColored(parts);
}

function buildWallFrameGeometry(): THREE.BufferGeometry {
  const w = 1.65;
  const h = 1.18;
  const t = 0.085;
  const d = 0.11;
  const frameCol = 0xf4efe6;
  const mullionCol = 0xede6da;
  const sillCol = 0xc2986b;
  const parts: THREE.BufferGeometry[] = [
    colorize(new THREE.BoxGeometry(w, t, d).translate(0, h / 2 - t / 2, 0), frameCol),
    colorize(new THREE.BoxGeometry(w, t, d).translate(0, -h / 2 + t / 2, 0), frameCol),
    colorize(new THREE.BoxGeometry(t, h - t * 2, d).translate(-w / 2 + t / 2, 0, 0), frameCol),
    colorize(new THREE.BoxGeometry(t, h - t * 2, d).translate(w / 2 - t / 2, 0, 0), frameCol),
    // Central cross mullions
    colorize(new THREE.BoxGeometry(0.036, h - t * 2, 0.055), mullionCol),
    colorize(new THREE.BoxGeometry(w - t * 2, 0.036, 0.055).translate(0, 0.08, 0), mullionCol),
    // Projecting wooden sill
    colorize(new THREE.BoxGeometry(w + 0.16, 0.055, 0.18).translate(0, -h / 2 - 0.02, 0.045), sillCol),
  ];
  return mergeColored(parts);
}

function buildScrewAnchorGeometry(): THREE.BufferGeometry {
  const brass = 0xdba938;
  const steel = 0xd2d8de;
  const dark = 0x2a241e;
  const rosette = new THREE.CylinderGeometry(0.11, 0.125, 0.022, 16);
  rosette.rotateX(Math.PI / 2);
  rosette.translate(0, 0, -0.05);
  const shaft = new THREE.CylinderGeometry(0.024, 0.024, 0.16, 12);
  shaft.rotateZ(Math.PI / 2);
  shaft.translate(-0.06, 0, 0);
  const head = new THREE.CylinderGeometry(0.058, 0.058, 0.045, 6);
  head.rotateZ(Math.PI / 2);
  head.translate(0.025, 0, 0);
  const collar = new THREE.CylinderGeometry(0.038, 0.038, 0.018, 12);
  collar.rotateZ(Math.PI / 2);
  collar.translate(0.0, 0, 0);
  return mergeColored([
    colorize(rosette, dark),
    colorize(shaft, steel),
    colorize(head, brass),
    colorize(collar, steel),
  ]);
}

function buildMagnetAnchorGeometry(): THREE.BufferGeometry {
  const red = 0xc93524;
  const steel = 0xd6dce2;
  const dark = 0x2a241e;
  const plate = new THREE.CylinderGeometry(0.11, 0.11, 0.02, 14);
  plate.rotateX(Math.PI / 2);
  plate.translate(0, 0, -0.055);
  const legL = new THREE.BoxGeometry(0.042, 0.11, 0.05).translate(-0.046, -0.015, 0);
  const legR = new THREE.BoxGeometry(0.042, 0.11, 0.05).translate(0.046, -0.015, 0);
  const arch = new THREE.TorusGeometry(0.046, 0.022, 8, 16, Math.PI);
  arch.translate(0, 0.04, 0);
  const tipL = new THREE.BoxGeometry(0.044, 0.042, 0.052).translate(-0.046, -0.08, 0);
  const tipR = new THREE.BoxGeometry(0.044, 0.042, 0.052).translate(0.046, -0.08, 0);
  return mergeColored([
    colorize(plate, dark),
    colorize(legL, red),
    colorize(legR, red),
    colorize(arch, red),
    colorize(tipL, steel),
    colorize(tipR, steel),
  ]);
}

function buildLedgeAnchorGeometry(): THREE.BufferGeometry {
  const brass = 0xdba938;
  const dark = 0x3b2f24;
  const plate = new THREE.BoxGeometry(0.18, 0.18, 0.02).translate(0, 0, -0.05);
  const topArm = new THREE.BoxGeometry(0.17, 0.028, 0.064).translate(0.01, 0.01, 0);
  const vertArm = new THREE.BoxGeometry(0.028, 0.16, 0.064).translate(-0.065, -0.065, 0);
  const gusset = new THREE.BoxGeometry(0.024, 0.11, 0.03).rotateZ(Math.PI / 4).translate(-0.022, -0.035, 0);
  return mergeColored([
    colorize(plate, dark),
    colorize(topArm, brass),
    colorize(vertArm, brass),
    colorize(gusset, brass),
  ]);
}

function buildNutGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const r = 0.088;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  const hole = new THREE.Path();
  hole.absarc(0, 0, 0.036, 0, Math.PI * 2, true);
  shape.holes.push(hole);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.048,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.01,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -0.024);
  return geo;
}

function buildMugGeometry(): THREE.BufferGeometry {
  const cream = 0xf4ecdc;
  const coffee = 0x3a2010;
  const pts = [
    new THREE.Vector2(0.001, 0.0),
    new THREE.Vector2(0.064, 0.0),
    new THREE.Vector2(0.072, 0.02),
    new THREE.Vector2(0.074, 0.115),
    new THREE.Vector2(0.078, 0.125),
    new THREE.Vector2(0.066, 0.125),
    new THREE.Vector2(0.062, 0.022),
    new THREE.Vector2(0.001, 0.022),
  ];
  const body = new THREE.LatheGeometry(pts, 18);
  const curve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(0.07, 0.10, 0),
    new THREE.Vector3(0.12, 0.065, 0),
    new THREE.Vector3(0.068, 0.028, 0),
  );
  const handle = new THREE.TubeGeometry(curve, 12, 0.012, 8, false);
  const liquid = new THREE.CylinderGeometry(0.061, 0.061, 0.01, 14).translate(0, 0.095, 0);
  return mergeColored([colorize(body, cream), colorize(handle, cream), colorize(liquid, coffee)]);
}

function buildToasterGeometry(): THREE.BufferGeometry {
  const chrome = 0xd6dce2;
  const dark = 0x26211c;
  const toast = 0xc98b44;
  const shape = new THREE.Shape();
  const w = 0.28;
  const h = 0.19;
  const r = 0.038;
  shape.moveTo(-w / 2 + r, 0);
  shape.lineTo(w / 2 - r, 0);
  shape.quadraticCurveTo(w / 2, 0, w / 2, r);
  shape.lineTo(w / 2 - 0.015, h - r);
  shape.quadraticCurveTo(w / 2 - 0.015, h, w / 2 - 0.015 - r, h);
  shape.lineTo(-w / 2 + 0.015 + r, h);
  shape.quadraticCurveTo(-w / 2 + 0.015, h, -w / 2 + 0.015, h - r);
  shape.lineTo(-w / 2, r);
  shape.quadraticCurveTo(-w / 2, 0, -w / 2 + r, 0);
  const body = new THREE.ExtrudeGeometry(shape, {
    depth: 0.18,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.012,
    bevelSegments: 2,
  });
  body.translate(0, 0.012, -0.09);
  const slot1 = new THREE.BoxGeometry(0.19, 0.012, 0.032).translate(0, 0.202, -0.036);
  const slot2 = new THREE.BoxGeometry(0.19, 0.012, 0.032).translate(0, 0.202, 0.036);
  const bread1 = new THREE.BoxGeometry(0.14, 0.038, 0.018).translate(0, 0.215, -0.036);
  const bread2 = new THREE.BoxGeometry(0.14, 0.038, 0.018).translate(0, 0.215, 0.036);
  const lever = new THREE.BoxGeometry(0.036, 0.022, 0.044).translate(0.155, 0.11, 0);
  const base = new THREE.BoxGeometry(0.28, 0.016, 0.19).translate(0, 0.008, 0);
  return mergeColored([
    colorize(body, chrome),
    colorize(slot1, dark),
    colorize(slot2, dark),
    colorize(bread1, toast),
    colorize(bread2, toast),
    colorize(lever, dark),
    colorize(base, dark),
  ]);
}

function buildBoardGeometry(): THREE.BufferGeometry {
  const oak = 0xbe8952;
  const trim = 0x9c6b3a;
  const board = new THREE.BoxGeometry(0.54, 0.026, 0.34).translate(0, 0.013, 0);
  const handle = new THREE.BoxGeometry(0.12, 0.024, 0.11).translate(0.30, 0.012, 0);
  const groove = new THREE.BoxGeometry(0.46, 0.006, 0.27).translate(0, 0.026, 0);
  return mergeColored([colorize(board, oak), colorize(handle, oak), colorize(groove, trim)]);
}

function buildJarGeometry(): THREE.BufferGeometry {
  const glass = 0xdbeee8;
  const contents = 0xc97b3e;
  const brass = 0xd6a638;
  const jar = new THREE.CylinderGeometry(0.072, 0.074, 0.20, 16).translate(0, 0.10, 0);
  const spice = new THREE.CylinderGeometry(0.062, 0.064, 0.13, 14).translate(0, 0.075, 0);
  const lid = new THREE.CylinderGeometry(0.068, 0.068, 0.028, 16).translate(0, 0.212, 0);
  return mergeColored([colorize(jar, glass), colorize(spice, contents), colorize(lid, brass)]);
}

function buildBowlGeometry(): THREE.BufferGeometry {
  const ceramic = 0xefe5d4;
  const rim = 0x5c7c70;
  const pts = [
    new THREE.Vector2(0.001, 0.0),
    new THREE.Vector2(0.068, 0.0),
    new THREE.Vector2(0.128, 0.048),
    new THREE.Vector2(0.155, 0.112),
    new THREE.Vector2(0.138, 0.112),
    new THREE.Vector2(0.112, 0.052),
    new THREE.Vector2(0.06, 0.016),
    new THREE.Vector2(0.001, 0.016),
  ];
  const bowl = new THREE.LatheGeometry(pts, 18);
  const stripe = new THREE.TorusGeometry(0.146, 0.008, 6, 20);
  stripe.rotateX(Math.PI / 2);
  stripe.translate(0, 0.108, 0);
  return mergeColored([colorize(bowl, ceramic), colorize(stripe, rim)]);
}

function buildSawAssemblyGeometry(): THREE.BufferGeometry {
  const steel = 0xd4dbe2;
  const dark = 0x2c241e;
  const red = 0xc83a24;
  const shape = new THREE.Shape();
  const teeth = 16;
  for (let i = 0; i <= teeth * 2; i++) {
    const angle = (i / (teeth * 2)) * Math.PI * 2;
    const radius = i % 2 === 0 ? 0.24 : 0.195;
    const px = Math.cos(angle) * radius;
    const py = Math.sin(angle) * radius;
    if (i === 0) shape.moveTo(px, py);
    else shape.lineTo(px, py);
  }
  const disc = new THREE.ExtrudeGeometry(shape, {
    depth: 0.016,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.003,
    bevelSegments: 1,
  });
  disc.translate(0, 0, -0.008);
  const hub = new THREE.CylinderGeometry(0.06, 0.06, 0.036, 16);
  hub.rotateX(Math.PI / 2);
  const nut = new THREE.CylinderGeometry(0.025, 0.025, 0.046, 6);
  nut.rotateX(Math.PI / 2);
  const ring = new THREE.TorusGeometry(0.115, 0.007, 6, 24);
  return mergeColored([colorize(disc, steel), colorize(hub, dark), colorize(nut, red), colorize(ring, dark)]);
}

function buildCanGeometry(): THREE.BufferGeometry {
  const label = 0xc93b28;
  const cream = 0xf4ead8;
  const steel = 0xcfd6dc;
  const body = new THREE.CylinderGeometry(0.115, 0.115, 0.24, 18);
  body.rotateX(Math.PI / 2);
  const band = new THREE.CylinderGeometry(0.118, 0.118, 0.085, 18);
  band.rotateX(Math.PI / 2);
  const rimF = new THREE.CylinderGeometry(0.122, 0.122, 0.018, 18);
  rimF.rotateX(Math.PI / 2);
  rimF.translate(0, 0, 0.115);
  const rimB = new THREE.CylinderGeometry(0.122, 0.122, 0.018, 18);
  rimB.rotateX(Math.PI / 2);
  rimB.translate(0, 0, -0.115);
  return mergeColored([
    colorize(body, label),
    colorize(band, cream),
    colorize(rimF, steel),
    colorize(rimB, steel),
  ]);
}

function buildVentGeometry(): THREE.BufferGeometry {
  const dark = 0x1e2226;
  const steel = 0xc6cfd6;
  const frame = new THREE.BoxGeometry(0.56, 0.042, 0.72).translate(0, 0.021, 0);
  const parts: THREE.BufferGeometry[] = [colorize(frame, dark)];
  for (let i = -2; i <= 2; i++) {
    const slat = new THREE.BoxGeometry(0.048, 0.018, 0.64).translate(i * 0.095, 0.045, 0);
    parts.push(colorize(slat, steel));
  }
  return mergeColored(parts);
}

function buildLadleGeometry(): THREE.BufferGeometry {
  const steel = 0xd6dce2;
  const handleCol = 0x2c241e;
  const cupPts = [
    new THREE.Vector2(0.001, -0.11),
    new THREE.Vector2(0.085, -0.095),
    new THREE.Vector2(0.135, -0.03),
    new THREE.Vector2(0.145, 0.03),
    new THREE.Vector2(0.128, 0.03),
    new THREE.Vector2(0.115, -0.025),
    new THREE.Vector2(0.072, -0.078),
    new THREE.Vector2(0.001, -0.088),
  ];
  const cup = new THREE.LatheGeometry(cupPts, 16);
  const stem = new THREE.CylinderGeometry(0.018, 0.014, 1.35, 10).translate(0, 0.68, 0);
  const grip = new THREE.CylinderGeometry(0.026, 0.026, 0.24, 10).translate(0, 1.25, 0);
  return mergeColored([colorize(cup, steel), colorize(stem, steel), colorize(grip, handleCol)]);
}

function buildHoneyGeometry(): THREE.BufferGeometry {
  const amber = 0xe89614;
  const bright = 0xffc832;
  const rim = 0x9e5806;
  const shape = new THREE.Shape();
  const lobes = 12;
  for (let i = 0; i <= lobes * 3; i++) {
    const a = (i / (lobes * 3)) * Math.PI * 2;
    const r = 0.45 + Math.sin(a * 3) * 0.05 + Math.cos(a * 5) * 0.035;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r * 0.72;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  const puddle = new THREE.ExtrudeGeometry(shape, {
    depth: 0.022,
    bevelEnabled: true,
    bevelThickness: 0.01,
    bevelSize: 0.015,
    bevelSegments: 2,
  });
  puddle.rotateX(-Math.PI / 2);
  const sheen = new THREE.CylinderGeometry(0.28, 0.34, 0.012, 16).translate(0, 0.024, 0);
  const drip = new THREE.CylinderGeometry(0.42, 0.46, 0.008, 16).translate(0, 0.005, 0);
  return mergeColored([colorize(drip, rim), colorize(puddle, amber), colorize(sheen, bright)]);
}

function steamShape(): THREE.BufferGeometry {
  const cone = new THREE.ConeGeometry(0.14, 0.26, 10).translate(0, 0.02, 0);
  const puff = new THREE.SphereGeometry(0.085, 10, 8).translate(0, 0.2, 0);
  const base = new THREE.CylinderGeometry(0.09, 0.13, 0.05, 10).translate(0, -0.13, 0);
  return mergeColored([cone, puff, base]);
}

function magnetShape(): THREE.BufferGeometry {
  const legL = new THREE.BoxGeometry(0.075, 0.24, 0.075).translate(-0.1, -0.04, 0);
  const legR = new THREE.BoxGeometry(0.075, 0.24, 0.075).translate(0.1, -0.04, 0);
  const top = new THREE.BoxGeometry(0.275, 0.08, 0.075).translate(0, 0.09, 0);
  const poleL = new THREE.BoxGeometry(0.075, 0.05, 0.075).translate(-0.1, -0.16, 0);
  const poleR = new THREE.BoxGeometry(0.075, 0.05, 0.075).translate(0.1, -0.16, 0);
  return mergeColored([legL, legR, top, poleL, poleR]);
}

function protectShape(): THREE.BufferGeometry {
  const disc = new THREE.CylinderGeometry(0.17, 0.17, 0.055, 6);
  disc.rotateX(Math.PI / 2);
  const bar = new THREE.BoxGeometry(0.055, 0.17, 0.03).translate(0, 0, 0.04);
  const bar2 = new THREE.BoxGeometry(0.17, 0.055, 0.03).translate(0, 0, 0.04);
  return mergeColored([disc, bar, bar2]);
}

function buildBestMarkerGeometry(): THREE.BufferGeometry {
  const pole = colorize(new THREE.CylinderGeometry(0.018, 0.022, 0.72, 8).translate(0, 0.36, 0), 0xffd23f);
  const finial = colorize(new THREE.SphereGeometry(0.038, 10, 8).translate(0, 0.73, 0), 0xfff0a0);
  const pennant = colorize(new THREE.BoxGeometry(0.32, 0.15, 0.018).translate(0.16, 0.62, 0), 0xff4b2b);
  const ribbon = colorize(new THREE.BoxGeometry(0.075, 0.014, 0.94).translate(0, 0.008, 0.32), 0xffd23f);
  return mergeColored([pole, finial, pennant, ribbon]);
}

export class Kitchen {
  readonly built: BuiltSegment[] = [];
  private readonly merged = new Map<string, THREE.Mesh>();
  private readonly anchors = new Map<AnchorKind, THREE.InstancedMesh>();
  private readonly clutter = new Map<PropKind, THREE.InstancedMesh>();
  private readonly nutInstances: THREE.InstancedMesh;
  private powerBodies!: Record<"steam" | "magnet" | "protect", THREE.InstancedMesh>;
  private glowInstances!: THREE.InstancedMesh;
  private ventMesh!: THREE.InstancedMesh;
  private ladleMesh!: THREE.InstancedMesh;
  private canMesh!: THREE.InstancedMesh;
  private honeyMesh!: THREE.InstancedMesh;
  private windowSkies!: THREE.InstancedMesh;
  private windowFrames!: THREE.InstancedMesh;
  private skyMaterial!: THREE.MeshBasicMaterial;
  private readonly shelfMesh: THREE.InstancedMesh;
  private readonly keyLight: THREE.DirectionalLight;
  private readonly isSoftware: boolean;
  private blockIndex = 0;
  private tierIndex = 0;
  private rangeStartX = 0;
  private readonly paletteColor = new THREE.Color();
  private readonly ventTimers = new Map<number, number>();
  private readonly anchorDummy = new THREE.Object3D();
  private readonly puddleInstances: THREE.InstancedMesh;
  private readonly sawInstances: THREE.InstancedMesh;
  private focusX = 0;
  private bestWorldX = -999;
  private readonly bestMarker: THREE.Mesh;
  private targetAnchorX = 0;
  private targetAnchorY = 0;
  private targetLatchable = false;

  private readonly nutGeometry = buildNutGeometry();
  private readonly soft = createSoftTexture("rgba(255,255,255,0.65)", "rgba(255,255,255,0)");

  private readonly materials: Record<string, THREE.Material>;
  private readonly particles: ParticleField;
  private readonly steamColor = new THREE.Color(0xfff1dc);
  private readonly haloColor = new THREE.Color(0xffc942);
  private readonly puddleMaterial: THREE.MeshStandardMaterial;
  private readonly nutMaterial: THREE.MeshStandardMaterial;
  private readonly shadowMaterial: THREE.MeshBasicMaterial;

  constructor(private readonly scene: THREE.Scene, renderer: THREE.WebGLRenderer) {
    const gl = renderer.getContext();
    const debug = gl.getExtension("WEBGL_debug_renderer_info");
    const glName = debug ? String(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL)) : "";
    const isSoftware = /swiftshader|llvmpipe|softwarerasterizer|basic render/i.test(glName);
    this.isSoftware = isSoftware;

    scene.background = isSoftware ? new THREE.Color(0xd8cec0) : backdropTexture();
    scene.fog = new THREE.Fog(0xd8cec0, 17, 46);

    if (!isSoftware) {
      // Neutral studio IBL immediately from frame 1, upgraded to HDRI when loadKit() resolves.
      const pmrem = new THREE.PMREMGenerator(renderer);
      scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      scene.environmentIntensity = 0.55;
      pmrem.dispose();
    }

    const hemisphere = new THREE.HemisphereLight(0xe4effc, 0x6b4b32, isSoftware ? 0.92 : 0.52);
    scene.add(hemisphere);

    const key = new THREE.DirectionalLight(0xfff1d4, 1.48);
    key.position.set(-4.5, 7.5, 6.0);
    key.castShadow = !isSoftware;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.near = 1;
    key.shadow.camera.far = 26;
    key.shadow.camera.left = -7.5;
    key.shadow.camera.right = 8.5;
    key.shadow.camera.top = 5.5;
    key.shadow.camera.bottom = -3.5;
    key.shadow.bias = -0.0007;
    key.shadow.normalBias = 0.02;
    scene.add(key);
    scene.add(key.target);
    this.keyLight = key;

    const fill = new THREE.DirectionalLight(0x98bee8, 0.42);
    fill.position.set(6, 3.2, -4.5);
    scene.add(fill);

    if (!isSoftware) {
      const rim = new THREE.DirectionalLight(0xffdfb4, 0.34);
      rim.position.set(-2, 3.0, -5.5);
      scene.add(rim);
    }

    const makeRoomMat = (
      map: THREE.Texture,
      color: number,
      roughness: number,
      metalness: number,
    ): THREE.MeshStandardMaterial | THREE.MeshLambertMaterial =>
      isSoftware
        ? new THREE.MeshLambertMaterial({ map, color })
        : new THREE.MeshStandardMaterial({ map, color, roughness, metalness });

    const wood = makeRoomMat(woodTexture(isSoftware), 0xffffff, 0.62, 0.04);
    const marble = makeRoomMat(marbleTexture(isSoftware), 0xe6dfd2, 0.36, 0.03);
    const tile = makeRoomMat(subwayTileTexture(isSoftware), 0xffffff, 0.34, 0.02);
    const wall = makeRoomMat(plasterTexture(isSoftware), 0xffffff, 0.85, 0.0);
    const floor = makeRoomMat(floorTexture(isSoftware), 0xffffff, 0.52, 0.05);
    for (const m of [wood, marble]) m.map?.repeat.set(0.45, 0.45);
    tile.map?.repeat.set(180, 1.4);
    wall.map?.repeat.set(90, 1.0);
    const brass = new THREE.MeshStandardMaterial({ color: 0xdba938, roughness: 0.28, metalness: 0.85 });
    const chrome = new THREE.MeshStandardMaterial({ color: 0xaab2ba, roughness: 0.42, metalness: 0.65 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x2c241e, roughness: 0.72, metalness: 0.08 });

    this.materials = { wood, marble, tile, wall, floor, brass, chrome, dark };
    this.particles = new ParticleField(scene);

    const anchorMaterial = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.32,
      metalness: 0.55,
    });
    const anchorShapes: [AnchorKind, THREE.BufferGeometry][] = [
      ["screw", buildScrewAnchorGeometry()],
      ["magnet", buildMagnetAnchorGeometry()],
      ["ledge", buildLedgeAnchorGeometry()],
    ];
    for (const [kind, geometry] of anchorShapes) {
      const mesh = new THREE.InstancedMesh(geometry, anchorMaterial, 24);
      mesh.frustumCulled = false;
      mesh.count = 0;
      scene.add(mesh);
      this.anchors.set(kind, mesh);
    }

    const clutterMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.38,
      metalness: 0.22,
    });
    const clutterShapes: [PropKind, THREE.BufferGeometry][] = [
      ["mug", buildMugGeometry()],
      ["toaster", buildToasterGeometry()],
      ["board", buildBoardGeometry()],
      ["jar", buildJarGeometry()],
      ["bowl", buildBowlGeometry()],
    ];
    for (const [kind, geometry] of clutterShapes) {
      const mesh = new THREE.InstancedMesh(geometry, clutterMat, 32);
      mesh.frustumCulled = false;
      mesh.count = 0;
      scene.add(mesh);
      this.clutter.set(kind, mesh);
    }

    const hazardMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.38,
      metalness: 0.35,
    });
    const makeHazardInstanced = (geo: THREE.BufferGeometry, cap: number): THREE.InstancedMesh => {
      const m = new THREE.InstancedMesh(geo, hazardMat, cap);
      m.frustumCulled = false;
      m.count = 0;
      scene.add(m);
      return m;
    };
    this.ventMesh = makeHazardInstanced(buildVentGeometry(), 16);
    this.ladleMesh = makeHazardInstanced(buildLadleGeometry(), 16);
    this.canMesh = makeHazardInstanced(buildCanGeometry(), 16);
    this.honeyMesh = makeHazardInstanced(buildHoneyGeometry(), 16);

    this.puddleMaterial = new THREE.MeshStandardMaterial({
      map: coffeeTexture(),
      transparent: true,
      opacity: 0.96,
      roughness: 0.14,
      metalness: 0.08,
      depthWrite: false,
    });
    this.nutMaterial = new THREE.MeshStandardMaterial({
      color: 0xffd14f,
      roughness: 0.22,
      metalness: 0.88,
      emissive: 0x995d00,
      emissiveIntensity: 1.15,
    });
    this.shadowMaterial = new THREE.MeshBasicMaterial({
      map: this.soft,
      color: 0x20150c,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });

    this.nutInstances = new THREE.InstancedMesh(this.nutGeometry, this.nutMaterial, 128);
    this.nutInstances.frustumCulled = false;
    this.nutInstances.count = 0;
    scene.add(this.nutInstances);

    const powerKinds = ["steam", "magnet", "protect"] as const;
    const powerMats: Record<(typeof powerKinds)[number], THREE.MeshStandardMaterial> = {
      steam: new THREE.MeshStandardMaterial({ color: 0xff9a2e, emissive: 0xff6a00, emissiveIntensity: 1.25, roughness: 0.28, metalness: 0.18 }),
      magnet: new THREE.MeshStandardMaterial({ color: 0x63cbff, emissive: 0x1f8dff, emissiveIntensity: 1.25, roughness: 0.25, metalness: 0.22 }),
      protect: new THREE.MeshStandardMaterial({ color: 0x8dffc6, emissive: 0x14c46a, emissiveIntensity: 1.2, roughness: 0.28, metalness: 0.18 }),
    };
    const powerGeos = { steam: steamShape(), magnet: magnetShape(), protect: protectShape() };
    this.powerBodies = {} as typeof this.powerBodies;
    for (const kind of powerKinds) {
      const mesh = new THREE.InstancedMesh(powerGeos[kind], powerMats[kind], 8);
      mesh.frustumCulled = false;
      mesh.count = 0;
      scene.add(mesh);
      this.powerBodies[kind] = mesh;
    }

    this.glowInstances = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({
        map: this.soft,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      }),
      64,
    );
    this.glowInstances.frustumCulled = false;
    this.glowInstances.count = 0;
    scene.add(this.glowInstances);

    const puddleGeo = new THREE.CircleGeometry(0.5, 28);
    puddleGeo.rotateX(-Math.PI / 2);
    this.puddleInstances = new THREE.InstancedMesh(puddleGeo, this.puddleMaterial, 8);
    this.puddleInstances.frustumCulled = false;
    this.puddleInstances.count = 0;
    scene.add(this.puddleInstances);

    this.sawInstances = new THREE.InstancedMesh(
      buildSawAssemblyGeometry(),
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.24, metalness: 0.85 }),
      8,
    );
    this.sawInstances.frustumCulled = false;
    this.sawInstances.count = 0;
    scene.add(this.sawInstances);

    this.buildWindowWall(scene);

    const shelfMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.44,
      metalness: 0.18,
    });
    this.shelfMesh = new THREE.InstancedMesh(buildWallShelfGeometry(), shelfMat, 12);
    this.shelfMesh.frustumCulled = false;
    this.shelfMesh.count = 0;
    scene.add(this.shelfMesh);

    this.bestMarker = new THREE.Mesh(
      buildBestMarkerGeometry(),
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.28,
        metalness: 0.45,
        emissive: 0x553000,
        emissiveIntensity: 0.4,
      }),
    );
    this.bestMarker.visible = false;
    scene.add(this.bestMarker);

    this.buildStaticRoom();
  }

  private buildWindowWall(scene: THREE.Scene): void {
    const skyMaterial = new THREE.MeshBasicMaterial({ map: windowViewTexture(), fog: true });
    const skies = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.5, 1.04), skyMaterial, 12);
    skies.frustumCulled = false;
    skies.count = 0;
    scene.add(skies);
    this.windowSkies = skies;
    this.skyMaterial = skyMaterial;

    const frameMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.5,
      metalness: 0.05,
    });
    const frames = new THREE.InstancedMesh(buildWallFrameGeometry(), frameMat, 12);
    frames.frustumCulled = false;
    frames.count = 0;
    scene.add(frames);
    this.windowFrames = frames;
  }

  private buildStaticRoom(): void {
    const { scene } = this;
    const tile = this.materials.tile as THREE.MeshStandardMaterial;
    const wall = this.materials.wall as THREE.MeshStandardMaterial;
    const floorMat = this.materials.floor as THREE.MeshStandardMaterial;

    // Lower glazed subway-tile backsplash behind counters (y: -0.76..1.18)
    const backsplash = new THREE.Mesh(new THREE.PlaneGeometry(360, 1.94), tile);
    backsplash.position.set(0, 0.21, -1.54);
    backsplash.receiveShadow = true;
    scene.add(backsplash);

    // Upper matte plaster kitchen wall (y: 1.18..4.5)
    const upperWall = new THREE.Mesh(new THREE.PlaneGeometry(360, 3.4), wall);
    upperWall.position.set(0, 2.88, -1.55);
    upperWall.receiveShadow = true;
    scene.add(upperWall);

    // Tiled kitchen floor
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(360, 28), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, FLOOR_Y, 3.0);
    floor.receiveShadow = true;
    scene.add(floor);
  }

  addPlatform(platform: PlatformSpec): BuiltSegment {
    if (platform.index === 0) this.rangeStartX = platform.standX;
    const group = new THREE.Group();
    const width = platform.endX - platform.startX;
    const mid = (platform.startX + platform.endX) / 2;
    const steam: SteamBit[] = [];

    const staticBoxes: StaticBox[] = [];
    // Bevelled countertop slab (overhangs cabinet carcass) + rear marble backsplash upstand
    this.recordStatic(staticBoxes, "marble", { x: mid, y: -0.055, z: -0.35, sx: width + 0.06, sy: 0.11, sz: 1.54, material: this.materials.marble });
    this.recordStatic(staticBoxes, "marble", { x: mid, y: 0.045, z: -1.06, sx: width + 0.04, sy: 0.09, sz: 0.07, material: this.materials.marble });
    // Counter cabinet carcass seated on floor (y: -0.11 down to FLOOR_Y = -0.76)
    this.recordStatic(staticBoxes, "wood", { x: mid, y: -0.40, z: -0.40, sx: width - 0.02, sy: 0.58, sz: 1.34, material: this.materials.wood });
    // Recessed dark toe-kick & shadow cove under counter overhang
    this.recordStatic(staticBoxes, "dark", { x: mid, y: -0.725, z: 0.19, sx: width - 0.04, sy: 0.07, sz: 0.14, material: this.materials.dark });
    this.recordStatic(staticBoxes, "dark", { x: mid, y: -0.125, z: 0.295, sx: width - 0.02, sy: 0.022, sz: 0.04, material: this.materials.dark });

    // Shaker cabinet doors + drawer fronts + brass pulls
    const doors = Math.max(2, Math.round(width / 1.05));
    for (let i = 0; i < doors; i++) {
      const cx = platform.startX + (width / doors) * (i + 0.5);
      const panelW = Math.min(0.76, (width / doors) * 0.78);
      // Top drawer front
      this.recordStatic(staticBoxes, "wood", { x: cx, y: -0.22, z: 0.278, sx: panelW, sy: 0.13, sz: 0.018, material: this.materials.wood });
      this.recordStatic(staticBoxes, "brass", { x: cx, y: -0.22, z: 0.298, sx: 0.18, sy: 0.022, sz: 0.022, material: this.materials.brass });
      // Lower shaker door stiles & rails
      this.recordStatic(staticBoxes, "wood", { x: cx, y: -0.48, z: 0.274, sx: panelW, sy: 0.34, sz: 0.012, material: this.materials.wood });
      this.recordStatic(staticBoxes, "wood", { x: cx - panelW * 0.42, y: -0.48, z: 0.285, sx: 0.055, sy: 0.34, sz: 0.016, material: this.materials.wood });
      this.recordStatic(staticBoxes, "wood", { x: cx + panelW * 0.42, y: -0.48, z: 0.285, sx: 0.055, sy: 0.34, sz: 0.016, material: this.materials.wood });
      this.recordStatic(staticBoxes, "wood", { x: cx, y: -0.33, z: 0.285, sx: panelW, sy: 0.045, sz: 0.016, material: this.materials.wood });
      this.recordStatic(staticBoxes, "wood", { x: cx, y: -0.63, z: 0.285, sx: panelW, sy: 0.045, sz: 0.016, material: this.materials.wood });
      this.recordStatic(staticBoxes, "brass", { x: cx + panelW * 0.28, y: -0.38, z: 0.298, sx: 0.026, sy: 0.06, sz: 0.02, material: this.materials.brass });
    }
    for (let i = 1; i < doors; i++) {
      this.recordStatic(staticBoxes, "dark", {
        x: platform.startX + (width / doors) * i, y: -0.41, z: 0.275, sx: 0.012, sy: 0.56, sz: 0.014, material: this.materials.dark,
      });
    }

    // Foreground kitchen island edge framing the lower edge cleanly
    if (platform.index % 4 === 0) {
      this.recordStatic(staticBoxes, "marble", {
        x: platform.startX + 7, y: -0.96, z: 3.35, sx: 14, sy: 0.26, sz: 0.65, material: this.materials.marble,
      });
    }

    // Room-specific architectural accents (bounded cleanly to avoid crossing windows)
    const room = roomAt(platform.metres).id;
    if (room === "workbench") {
      // Framed wood pegboard with chrome magnetic tool bar & hanging tools
      const boardW = Math.min(2.3, width - 0.35);
      this.recordStatic(staticBoxes, "wood", {
        x: mid, y: 0.62, z: -1.49, sx: boardW, sy: 0.68, sz: 0.035, material: this.materials.wood,
      });
      this.recordStatic(staticBoxes, "dark", {
        x: mid, y: 0.62, z: -1.465, sx: boardW - 0.14, sy: 0.54, sz: 0.02, material: this.materials.dark,
      });
      this.recordStatic(staticBoxes, "chrome", {
        x: mid, y: 0.78, z: -1.445, sx: boardW - 0.24, sy: 0.036, sz: 0.024, material: this.materials.chrome,
      });
      for (let t = -1; t <= 1; t++) {
        const tx = mid + t * (boardW * 0.24);
        this.recordStatic(staticBoxes, "chrome", {
          x: tx, y: 0.62, z: -1.442, sx: 0.038, sy: 0.26, sz: 0.014, material: this.materials.chrome,
        });
        this.recordStatic(staticBoxes, "brass", {
          x: tx, y: 0.72, z: -1.438, sx: 0.068, sy: 0.08, sz: 0.018, material: this.materials.brass,
        });
      }
    } else if (room === "beam") {
      // Overhead industrial pendant cable & shade
      this.recordStatic(staticBoxes, "dark", {
        x: mid, y: 2.38, z: -0.75, sx: 0.022, sy: 0.85, sz: 0.022, material: this.materials.dark,
      });
      this.recordStatic(staticBoxes, "brass", {
        x: mid, y: 1.94, z: -0.75, sx: 0.28, sy: 0.14, sz: 0.28, material: this.materials.brass,
      });
    }

    // Sleek steel mounting post for low anchors so they never float unsupported
    if (platform.anchor.y < 0.18) {
      staticBoxes.push({
        key: "chrome",
        spec: {
          x: platform.anchor.x - 0.055,
          y: (platform.anchor.y + 0.02) / 2,
          z: 0.35,
          sx: 0.028,
          sy: 0.02 - platform.anchor.y + 0.16,
          sz: 0.028,
          material: this.materials.chrome,
        },
      });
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
    this.scene.add(group);
    this.built.push(built);
    return built;
  }

  private recordStatic(list: StaticBox[], key: StaticBox["key"], spec: BoxSpec): void {
    list.push({ key, spec });
  }

  /**
   * Swap in Poly Haven textures, HDRI, and the authored Sculpta wall shelf
   * positioned cleanly on the wall between windows.
   */
  applyKit(kit: AssetKit): void {
    if (this.isSoftware) return;
    if (kit.hdr) {
      this.scene.environment = kit.hdr;
      this.scene.environmentIntensity = 0.42;
    }
    if (kit.textures.wood) {
      const mat = this.materials.wood as THREE.MeshStandardMaterial;
      kit.textures.wood.repeat.set(0.45, 0.45);
      mat.map = kit.textures.wood;
      mat.needsUpdate = true;
    }
    if (kit.textures.tile) {
      const mat = this.materials.floor as THREE.MeshStandardMaterial;
      kit.textures.tile.repeat.set(160, 14);
      mat.map = kit.textures.tile;
      mat.needsUpdate = true;
    }
    if (kit.textures.wall) {
      const mat = this.materials.wall as THREE.MeshStandardMaterial;
      kit.textures.wall.repeat.set(40, 2);
      mat.map = kit.textures.wall;
      mat.needsUpdate = true;
    }
  }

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
    if (!byKey.has("wood")) byKey.set("wood", []);
    byKey.get("wood")!.push({
      x: this.focusX + 40, y: 1.18, z: -1.51, sx: 160, sy: 0.065, sz: 0.06, material: this.materials.wood,
    });
    for (const mesh of this.merged.values()) {
      this.scene.remove(mesh);
      mesh.geometry.dispose();
    }
    this.merged.clear();

    for (const [key, list] of byKey) {
      const mesh = new THREE.Mesh(mergeBoxes(list), this.materials[key] as THREE.Material);
      mesh.receiveShadow = key === "marble" || key === "wood";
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
        this.anchorDummy.position.set(prop.x, 0, prop.z);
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

  setRoom(room: RoomId): void {
    void room;
  }

  setBestWorldX(worldX: number): void {
    this.bestWorldX = worldX;
  }

  /** Recycle windows & mounted wall shelves infinitely around focusX. */
  private layoutWallProps(): void {
    const step = 6.0;
    const base = Math.floor((this.focusX - 18) / step) * step;
    const dummy = this.anchorDummy;
    const count = 12;

    for (let i = 0; i < count; i++) {
      const x = base + i * step;
      const metres = (x - this.rangeStartX) * 4;
      const [sx, sy] = ROOM_WINDOWS[roomAt(metres).id];
      const wy = 2.02 - (1 - sy) * 0.12;
      dummy.position.set(x, wy, -1.50);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(sx, sy, 1);
      dummy.updateMatrix();
      this.windowFrames.setMatrixAt(i, dummy.matrix);

      dummy.position.set(x, wy, -1.525);
      dummy.updateMatrix();
      this.windowSkies.setMatrixAt(i, dummy.matrix);
    }
    this.windowFrames.count = count;
    this.windowFrames.instanceMatrix.needsUpdate = true;
    this.windowSkies.count = count;
    this.windowSkies.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < count; i++) {
      const x = base + i * step + step * 0.5;
      dummy.position.set(x, 1.44, -1.36);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      this.shelfMesh.setMatrixAt(i, dummy.matrix);
    }
    this.shelfMesh.count = count;
    this.shelfMesh.instanceMatrix.needsUpdate = true;
  }

  private blockPalette(): (typeof BLOCK_PALETTES)[number] {
    return BLOCK_PALETTES[this.blockIndex % BLOCK_PALETTES.length];
  }

  setTierBlock(block: number, tier: number): void {
    this.blockIndex = block;
    this.tierIndex = tier;
  }

  private lerpPalette(dt: number): void {
    const tierTint = Math.min(0.16, Math.max(0, this.tierIndex - 1) * 0.05);
    const lift = (hex: number): number => {
      const c = new THREE.Color(hex);
      c.lerp(new THREE.Color(0xffffff), tierTint);
      return c.getHex();
    };
    const pal = this.blockPalette();
    const k = 1 - Math.exp(-3.2 * Math.min(dt, 0.1));
    const tint = (material: THREE.Material | undefined, hex: number): void => {
      const color = (material as THREE.MeshStandardMaterial | undefined)?.color;
      if (!color) return;
      this.paletteColor.setHex(hex);
      color.lerp(this.paletteColor, k);
    };
    tint(this.materials.tile, lift(pal.tile));
    tint(this.materials.wall, lift(pal.wall));
    tint(this.materials.floor, lift(pal.floor));
    tint(this.materials.wood, lift(pal.wood));
    tint(this.materials.marble, lift(pal.marble));
    this.paletteColor.setHex(pal.sky);
    this.skyMaterial.color.lerp(this.paletteColor, k);
  }

  setFocus(x: number): void {
    this.focusX = x;
    this.keyLight.position.set(x - 4.5, 7.5, 6.0);
    this.keyLight.target.position.set(x + 1.5, 0, 0);
    this.keyLight.target.updateMatrixWorld();
  }

  setAnchorTarget(x: number, y: number, latchable: boolean): void {
    this.targetAnchorX = x;
    this.targetAnchorY = y;
    this.targetLatchable = latchable;
  }

  private placeHazards(elapsed: number): void {
    let puddleSlot = 0;
    let sawSlot = 0;
    const dummy = this.anchorDummy;
    for (const segment of this.built) {
      const p = segment.platform;
      if (p.puddle && puddleSlot < 8 && p.puddle.x > this.focusX - 4) {
        dummy.position.set(p.puddle.x, 0.008, 0.08);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(p.puddle.width, 1, 0.72);
        dummy.updateMatrix();
        this.puddleInstances.setMatrixAt(puddleSlot++, dummy.matrix);
      }
      if (p.saw && sawSlot < 8 && p.saw.x > this.focusX - 4) {
        dummy.position.set(p.saw.x, p.saw.y + 0.16, 0.16);
        dummy.rotation.set(0, 0, -elapsed * 8.5);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        this.sawInstances.setMatrixAt(sawSlot++, dummy.matrix);
      }
    }
    this.puddleInstances.count = puddleSlot;
    this.puddleInstances.instanceMatrix.needsUpdate = true;
    this.sawInstances.count = sawSlot;
    this.sawInstances.instanceMatrix.needsUpdate = true;
  }

  update(
    dt: number,
    elapsed: number,
    canTime = 0,
    activeIndex = 0,
    activePower: PowerKind | "none" = "none",
  ): void {
    this.placeHazards(elapsed);
    this.placeExtras(elapsed, canTime, activeIndex);
    this.layoutWallProps();
    this.lerpPalette(dt);

    for (const segment of this.built) {
      const vent = segment.platform.vent;
      if (vent) {
        const left = (this.ventTimers.get(segment.platform.index) ?? 0) - dt;
        if (left <= 0) {
          this.ventTimers.set(segment.platform.index, 0.22);
          this.particles.spawn(
            vent.x + (Math.random() - 0.5) * 0.14,
            0.1,
            0.05,
            0.9,
            1.05,
            this.steamColor,
            0.55,
          );
        } else {
          this.ventTimers.set(segment.platform.index, left);
        }
      }
      segment.haloTimer -= dt;
      const haloDue = segment.haloTimer <= 0;
      if (haloDue) segment.haloTimer = 0.7;
      for (let i = 0; i < segment.platform.nuts.length; i++) {
        const spec = segment.platform.nuts[i];
        if (haloDue && !spec.taken && (i & 1) === 0) {
          this.particles.spawn(spec.x, spec.y, 0.12, 0.85, 1.1, this.haloColor, 0);
        }
      }
    }

    let nutSlot = 0;
    for (const segment of this.built) {
      const nuts = segment.platform.nuts;
      for (let i = 0; i < nuts.length && nutSlot < 128; i++) {
        const spec = nuts[i];
        this.anchorDummy.position.set(spec.x, spec.y + Math.sin(elapsed * 3.0 + i) * 0.025, 0.12);
        this.anchorDummy.rotation.set(0.25, elapsed * 2.2 + i, 0.12);
        this.anchorDummy.scale.setScalar(spec.taken ? 0.0001 : 1);
        this.anchorDummy.updateMatrix();
        this.nutInstances.setMatrixAt(nutSlot++, this.anchorDummy.matrix);
      }
    }
    this.nutInstances.count = nutSlot;
    this.nutInstances.instanceMatrix.needsUpdate = true;

    const bodySlots: Record<"steam" | "magnet" | "protect", number> = { steam: 0, magnet: 0, protect: 0 };
    let glowSlot = 0;
    const glowColor = new THREE.Color();
    const glow = (x: number, y: number, z: number, size: number, hex: number, flat: boolean, wide = 0): void => {
      if (glowSlot >= 64) return;
      this.anchorDummy.position.set(x, y, z);
      this.anchorDummy.rotation.set(flat ? -Math.PI / 2 : 0, 0, 0);
      this.anchorDummy.scale.set(wide > 0 ? wide : size, size, size);
      this.anchorDummy.updateMatrix();
      this.glowInstances.setMatrixAt(glowSlot, this.anchorDummy.matrix);
      this.glowInstances.setColorAt(glowSlot, glowColor.setHex(hex));
      glowSlot += 1;
    };

    for (const segment of this.built) {
      const p = segment.platform;
      if (p.power === "none" || p.powerTaken) continue;
      if (p.endX > this.focusX + 12 || p.endX < this.focusX - 8) continue;
      const kind = p.power;
      if (bodySlots[kind] >= 8) continue;
      const hex = kind === "steam" ? 0xff8c1a : kind === "magnet" ? 0x2fb6ff : 0x7dff9a;
      const bob = Math.sin(elapsed * 2.4 + p.index) * 0.05;
      const pulse = 1 + Math.sin(elapsed * 4 + p.index) * 0.08;
      const { x: px, y: py } = powerPosition(p);
      this.anchorDummy.position.set(px, py + bob, 0.16);
      this.anchorDummy.rotation.set(0.12, elapsed * 1.5 + p.index, 0);
      this.anchorDummy.scale.setScalar(pulse);
      this.anchorDummy.updateMatrix();
      const body = this.powerBodies[kind];
      body.setMatrixAt(bodySlots[kind], this.anchorDummy.matrix);
      bodySlots[kind] += 1;
      glow(px, py + bob, 0.1, 1.05 * pulse, hex, false);
      glow(px, 0.012, 0.16, 0.65 * pulse, hex, true);
    }
    for (const kind of ["steam", "magnet", "protect"] as const) {
      const body = this.powerBodies[kind];
      body.count = bodySlots[kind];
      body.instanceMatrix.needsUpdate = true;
    }

    if (activePower !== "none") {
      const auraHex = activePower === "steam" ? 0xff8c1a : activePower === "magnet" ? 0x2fb6ff : 0x4dff9e;
      const pulse = 0.92 + Math.sin(elapsed * 6.5) * 0.12;
      glow(this.focusX, 0.24, 0.16, 0.88 * pulse, auraHex, false);
    }

    const showBest = this.bestWorldX > 2 && Math.abs(this.bestWorldX - this.focusX) <= 10;
    this.bestMarker.visible = showBest;
    if (showBest) {
      this.bestMarker.position.set(this.bestWorldX, 0.01, -0.32);
      this.bestMarker.rotation.y = Math.sin(elapsed * 3.2) * 0.14;
      glow(this.bestWorldX, 0.015, 0.05, 0.9, 0xffd23f, true);
    }

    // Active latch target reticle glow (soft amber halo that pops crisp gold inside lock cone)
    if (this.targetAnchorX !== 0 || this.targetAnchorY !== 0) {
      const beat = this.targetLatchable ? 1.55 + Math.sin(elapsed * 20) * 0.18 : 0.72;
      glow(this.targetAnchorX, this.targetAnchorY, 0.28, 0.34 * beat, this.targetLatchable ? 0xfff07a : 0x997020, false);
    }

    for (const segment of this.built) {
      const p = segment.platform;
      if (p.saw && p.saw.x > this.focusX - 4) {
        const beat = 0.6 + Math.sin(elapsed * 7 + p.index) * 0.2;
        glow(p.saw.x, 0.012, 0.16, 0.78 * beat + 0.2, 0xff3b1f, true);
      }
      if (p.puddle && p.puddle.x > this.focusX - 4) {
        glow(p.puddle.x, 0.012, 0.08, p.puddle.width * 1.15, 0xff5233, true);
      }
      if (p.honey && p.honey.x > this.focusX - 4) {
        glow(p.honey.x, 0.012, 0.04, p.honey.width * 1.18, 0xffb31a, true);
      }
      if (p.vent && p.vent.x > this.focusX - 4) {
        glow(p.vent.x, 0.012, 0.02, p.vent.radius * 2.2, 0xcbe8ff, true);
      }
    }

    this.glowInstances.count = glowSlot;
    this.glowInstances.instanceMatrix.needsUpdate = true;
    if (this.glowInstances.instanceColor) this.glowInstances.instanceColor.needsUpdate = true;
    this.particles.update(dt);
  }

  private placeExtras(elapsed: number, canTime: number, activeIndex: number): void {
    let vSlot = 0;
    let lSlot = 0;
    let cSlot = 0;
    let hSlot = 0;
    const dummy = this.anchorDummy;

    for (const segment of this.built) {
      const p = segment.platform;
      if (p.vent && vSlot < 16) {
        dummy.position.set(p.vent.x, 0, 0.02);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(p.vent.radius * 3.8, 1, 1);
        dummy.updateMatrix();
        this.ventMesh.setMatrixAt(vSlot++, dummy.matrix);
      }
      if (p.ladle && lSlot < 16) {
        const bob = Math.sin(elapsed * 2.6 + p.index) * 0.015;
        dummy.position.set(p.ladle.x, p.ladle.y + bob, 0.05);
        dummy.rotation.set(0, 0, bob * 1.5);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        this.ladleMesh.setMatrixAt(lSlot++, dummy.matrix);
      }
      if (p.can && p.index >= activeIndex && cSlot < 16) {
        const t = p.index === activeIndex ? canTime : 0;
        const cx = canX(p.can, t);
        if (cx >= p.startX - 0.6 && cx <= p.endX + 0.6) {
          dummy.position.set(cx, p.can.radius, 0.05);
          dummy.rotation.set(0, 0, -(cx - p.can.x) / p.can.radius);
          dummy.scale.setScalar(1);
          dummy.updateMatrix();
          this.canMesh.setMatrixAt(cSlot++, dummy.matrix);
        }
      }
      if (p.honey && hSlot < 16) {
        dummy.position.set(p.honey.x, 0.008, 0.02);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(p.honey.width * 1.25, 1, 1.05);
        dummy.updateMatrix();
        this.honeyMesh.setMatrixAt(hSlot++, dummy.matrix);
      }
    }

    for (const [mesh, count] of [
      [this.ventMesh, vSlot],
      [this.ladleMesh, lSlot],
      [this.canMesh, cSlot],
      [this.honeyMesh, hSlot],
    ] as const) {
      mesh.count = count;
      mesh.instanceMatrix.needsUpdate = true;
    }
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
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.34), this.shadowMaterial);
    shadow.rotation.x = -Math.PI / 2;
    return shadow;
  }
}

export interface TapeCase {
  group: THREE.Group;
  reel: THREE.Object3D;
}

/**
 * Authored hero tape measure: bevelled yellow-enamel housing, contoured dark
 * rubber overmold grip, brushed chrome reel hub & belt clip, brass blade mouth,
 * and crisp centered side nameplate.
 */
export function createTapeCase(): TapeCase {
  const group = new THREE.Group();

  const yellow = new THREE.MeshPhysicalMaterial({
    color: 0xf4bd1a,
    roughness: 0.3,
    metalness: 0.06,
    clearcoat: 0.85,
    clearcoatRoughness: 0.14,
  });
  const dark = new THREE.MeshStandardMaterial({
    color: 0x241f1a,
    roughness: 0.86,
    metalness: 0.06,
  });
  const metal = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.22,
    metalness: 0.92,
  });

  // Bevelled ergonomic D-profile housing
  const shellShape = new THREE.Shape();
  shellShape.moveTo(-0.14, -0.155);
  shellShape.lineTo(0.14, -0.155);
  shellShape.quadraticCurveTo(0.195, -0.155, 0.195, -0.09);
  shellShape.lineTo(0.195, 0.08);
  shellShape.quadraticCurveTo(0.185, 0.165, 0.09, 0.168);
  shellShape.lineTo(-0.08, 0.168);
  shellShape.quadraticCurveTo(-0.185, 0.165, -0.19, 0.06);
  shellShape.lineTo(-0.19, -0.09);
  shellShape.quadraticCurveTo(-0.19, -0.155, -0.14, -0.155);

  const bodyGeo = new THREE.ExtrudeGeometry(shellShape, {
    depth: 0.17,
    bevelEnabled: true,
    bevelThickness: 0.022,
    bevelSize: 0.018,
    bevelSegments: 3,
  });
  bodyGeo.translate(0, 0.005, -0.085);
  const yellowMesh = new THREE.Mesh(bodyGeo, yellow);
  yellowMesh.castShadow = true;

  // Contoured rubber grip sleeve on the back heel, thumb-lock slider, and bottom bumper
  const gripBase = new THREE.BoxGeometry(0.088, 0.28, 0.226).translate(-0.15, 0.006, 0);
  const topBumper = new THREE.BoxGeometry(0.11, 0.036, 0.222).translate(-0.08, 0.168, 0);
  const bottomFoot = new THREE.BoxGeometry(0.28, 0.032, 0.222).translate(0.02, -0.152, 0);
  const lockSlider = new THREE.BoxGeometry(0.068, 0.034, 0.065).translate(0.14, 0.15, 0);
  const darkMesh = new THREE.Mesh(mergeColored([gripBase, topBumper, bottomFoot, lockSlider]), dark);

  // Chrome belt clip + brass mouth plate merged with vertex colors (1 draw call)
  const clip = colorize(new THREE.BoxGeometry(0.024, 0.16, 0.048).translate(-0.205, 0.03, 0), 0xd2d8de);
  const mouth = colorize(new THREE.BoxGeometry(0.03, 0.055, 0.065).translate(0.205, 0.085, 0), 0xdba938);
  const lockButton = colorize(new THREE.BoxGeometry(0.035, 0.024, 0.056).translate(0.165, 0.155, 0), 0xc93b21);
  const hardwareMesh = new THREE.Mesh(mergeColored([clip, mouth, lockButton]), metal);

  // Spinning center reel hub + screw + trim ring (sits cleanly left of nameplate)
  const reel = new THREE.Group();
  reel.position.set(-0.055, 0.005, 0);
  const hubRing = colorize(
    new THREE.CylinderGeometry(0.048, 0.052, 0.220, 20).rotateX(Math.PI / 2),
    0xd0d6dc,
  );
  const hubBar = colorize(new THREE.BoxGeometry(0.072, 0.015, 0.226), 0x26201a);
  reel.add(new THREE.Mesh(mergeColored([hubRing, hubBar]), metal));

  // Crisp centered nameplate cleanly framed on the front yellow cheek
  const label = new THREE.Mesh(
    new THREE.PlaneGeometry(0.17, 0.09),
    new THREE.MeshStandardMaterial({ map: labelTexture(), roughness: 0.45, metalness: 0.05 }),
  );
  label.position.set(0.075, -0.004, 0.111);

  group.add(yellowMesh, darkMesh, hardwareMesh, reel, label);
  group.position.set(0, PLAYER_Y, 0);

  return { group, reel };
}
