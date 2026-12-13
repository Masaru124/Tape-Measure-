/**
 * Painted room: one opaque wall with a window band cut out, and one scrolling
 * cloud strip behind it. Tier variants live as rows in one atlas, so changing
 * tier never needs a transparent cross-fade.
 */

import * as THREE from "three";

export type TierWeights = readonly [number, number, number];

const SPANS = 24;
const SPAN_WIDTH = 8;
const PLANE_WIDTH = SPANS * SPAN_WIDTH;
const PLANE_HEIGHT = 9;
const ATLAS_COLS = 4;
const ATLAS_ROWS = 3;

interface Palette {
  wall: string;
  grout: string;
  cabinet: string;
  cabinetDark: string;
  skyTop: string;
  skyBottom: string;
  cloud: string;
  tint: number;
  haze: string;
}

const PALETTES: readonly Palette[] = [
  {
    wall: "#9dab9f",
    grout: "#8c9a8e",
    cabinet: "#6f7d74",
    cabinetDark: "#48544d",
    skyTop: "#3f7fb8",
    skyBottom: "#ffdcae",
    cloud: "#fff8ea",
    tint: 0x9db2c2,
    haze: "rgba(255,255,255,0)",
  },
  {
    wall: "#a8a48f",
    grout: "#96927d",
    cabinet: "#77705a",
    cabinetDark: "#4d4838",
    skyTop: "#5b8fc0",
    skyBottom: "#ffc98a",
    cloud: "#fff1d6",
    tint: 0xd0a878,
    haze: "rgba(255,190,110,0.07)",
  },
  {
    wall: "#7f8a92",
    grout: "#6d7880",
    cabinet: "#5a646c",
    cabinetDark: "#39424a",
    skyTop: "#4a7896",
    skyBottom: "#e8a86c",
    cloud: "#e0bf95",
    tint: 0x9d7350,
    haze: "rgba(90,50,20,0.10)",
  },
];

/** Window band in world Y, matching the wall plane's 9 units centred on y=1.2. */

function spanThreshold(index: number): number {
  let h = (index * 2654435761) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 1597334677) >>> 0;
  return (h >>> 8) / 16777216;
}

function wallAtlas(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256 * ATLAS_COLS;
  canvas.height = 256 * ATLAS_ROWS;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas2D unavailable for backdrop");


  for (let row = 0; row < ATLAS_ROWS; row++) {
    const palette = PALETTES[row];
    for (let tile = 0; tile < ATLAS_COLS; tile++) {
      const ox = tile * 256;
      const oy = row * 256;
      ctx.save();
      ctx.beginPath();
      ctx.rect(ox, oy, 256, 256);
      ctx.clip();

      // Tiled wall: darker at the top so the window band reads brighter.
      ctx.fillStyle = palette.wall;
      ctx.fillRect(ox, oy, 256, 256);
      const shade = ctx.createLinearGradient(0, oy, 0, oy + 256);
      shade.addColorStop(0, "rgba(28,18,10,0.30)");
      shade.addColorStop(0.55, "rgba(28,18,10,0.10)");
      shade.addColorStop(1, "rgba(28,18,10,0.02)");
      ctx.fillStyle = shade;
      ctx.fillRect(ox, oy, 256, 256);
      ctx.strokeStyle = palette.grout;
      ctx.lineWidth = 1;
      const tileStep = 16;
      for (let x = 0; x <= 256; x += tileStep) {
        ctx.beginPath();
        ctx.moveTo(ox + x, oy);
        ctx.lineTo(ox + x, oy + 256);
        ctx.stroke();
      }
      for (let y = 0; y <= 256; y += tileStep) {
        ctx.beginPath();
        ctx.moveTo(ox, oy + y);
        ctx.lineTo(ox + 256, oy + y);
        ctx.stroke();
      }

      // Upper cabinets with a little per-tile wear.
      ctx.fillStyle = palette.cabinet;
      ctx.fillRect(ox + 6, oy + 34, 244, 78);
      const cabShade = ctx.createLinearGradient(0, oy + 34, 0, oy + 112);
      cabShade.addColorStop(0, "rgba(255,236,200,0.16)");
      cabShade.addColorStop(0.45, "rgba(255,236,200,0)");
      cabShade.addColorStop(1, "rgba(20,12,6,0.28)");
      ctx.fillStyle = cabShade;
      ctx.fillRect(ox + 6, oy + 34, 244, 78);
      ctx.fillStyle = palette.cabinetDark;
      ctx.fillRect(ox + 6, oy + 108, 244, 6);
      for (let c = 0; c < 2; c++) {
        ctx.fillStyle = palette.cabinetDark;
        ctx.fillRect(ox + 18 + c * 118, oy + 54, 26, 4);
      }
      ctx.fillStyle = "rgba(60,40,25,0.16)";
      ctx.fillRect(ox + 6, oy + 40, 244, 3);

      // Plain tiled wall: windows are real meshes in the room.
      // Wall clock and shelf, only on the first tile so repeats read differently.
      if (tile === 0) {
        ctx.beginPath();
        ctx.arc(ox + 200, oy + 150, 15, 0, Math.PI * 2);
        ctx.fillStyle = "#f4ead6";
        ctx.fill();
        ctx.strokeStyle = palette.cabinetDark;
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(ox + 200, oy + 150);
        ctx.lineTo(ox + 200, oy + 141);
        ctx.moveTo(ox + 200, oy + 150);
        ctx.lineTo(ox + 207, oy + 153);
        ctx.stroke();
      }
      if (tile === 2) {
        ctx.fillStyle = palette.cabinetDark;
        ctx.fillRect(ox + 20, oy + 152, 84, 5);
        for (let j = 0; j < 3; j++) {
          ctx.fillStyle = j % 2 ? "#9fae6c" : "#c96b4a";
          ctx.fillRect(ox + 28 + j * 24, oy + 128, 14, 24);
        }
      }

      // Tier haze: smoke in the chaos row, nothing in the calm rows.
      if (palette.haze !== "rgba(255,255,255,0)") {
        ctx.fillStyle = palette.haze;
        ctx.fillRect(ox, oy, 256, 256);
      }
      ctx.restore();
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.anisotropy = 4;
  return texture;
}

export interface Backdrop {
  update(cameraX: number, weights: TierWeights, dt: number): void;
}

export function createBackdrop(scene: THREE.Scene): Backdrop {
  const atlas = wallAtlas();

  // One quad per span, so each span owns its atlas tile and row.
  const positions = new Float32Array(SPANS * 4 * 3);
  const colors = new Float32Array(SPANS * 4 * 3);
  const uvs = new Float32Array(SPANS * 4 * 2);
  const indices = new Uint16Array(SPANS * 6);
  const rows = new Int8Array(SPANS).fill(-1);

  for (let i = 0; i < SPANS; i++) {
    const x0 = -PLANE_WIDTH / 2 + i * SPAN_WIDTH;
    const x1 = x0 + SPAN_WIDTH;
    const y0 = -PLANE_HEIGHT / 2;
    const y1 = PLANE_HEIGHT / 2;
    const v = i * 4;
    positions.set([x0, y0, 0, x1, y0, 0, x1, y1, 0, x0, y1, 0], v * 3);
    const jitter = 1 + (((i * 37) % 13) - 6) * 0.01;
    for (let k = 0; k < 4; k++) {
      colors.set([jitter, jitter, jitter], (v + k) * 3);
    }
    indices.set([v, v + 1, v + 2, v, v + 2, v + 3], i * 6);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));

  const wall = new THREE.Mesh(
    geometry,
    new THREE.MeshBasicMaterial({
      map: atlas,
      vertexColors: true,
      depthWrite: false,
      fog: true,
    }),
  );
  wall.position.set(0, 1.2, -2.0);
  wall.renderOrder = -2;

  scene.add(wall);

  const applyRows = (weights: TierWeights): void => {
    const cumulative1 = weights[0];
    const cumulative2 = weights[0] + weights[1];
    const uv = geometry.getAttribute("uv") as THREE.BufferAttribute;
    let changed = false;
    for (let i = 0; i < SPANS; i++) {
      const t = spanThreshold(i);
      const row = t < cumulative1 ? 0 : t < cumulative2 ? 1 : 2;
      if (row === rows[i]) continue;
      rows[i] = row;
      changed = true;
      const tile = (i * 3 + 1) % ATLAS_COLS;
      const u0 = tile / ATLAS_COLS;
      const u1 = (tile + 1) / ATLAS_COLS;
      // Canvas rows run top-down and textures are flipped, so invert v.
      const v0 = 1 - (row + 1) / ATLAS_ROWS;
      const v1 = 1 - row / ATLAS_ROWS;
      const base = i * 4;
      uv.setXY(base, u0, v0);
      uv.setXY(base + 1, u1, v0);
      uv.setXY(base + 2, u1, v1);
      uv.setXY(base + 3, u0, v1);
    }
    if (changed) uv.needsUpdate = true;
  };

  applyRows([1, 0, 0]);

  return {
    update(_cameraX: number, weights: TierWeights, _dt: number): void {
      applyRows(weights);
    },
  };
}
