import * as THREE from "three";
import { BLADE_SAMPLES, type Blade } from "../sim/blade.ts";

/** Merge static geometries that share one material; keeps the hook at one call. */
function mergeStatic(geometries: readonly THREE.BufferGeometry[]): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (const geometry of geometries) {
    const position = geometry.getAttribute("position");
    const normal = geometry.getAttribute("normal");
    const uv = geometry.getAttribute("uv");
    const index = geometry.getIndex();
    const base = positions.length / 3;
    for (let i = 0; i < position.count; i++) {
      positions.push(position.getX(i), position.getY(i), position.getZ(i));
      normals.push(normal.getX(i), normal.getY(i), normal.getZ(i));
      uvs.push(uv.getX(i), uv.getY(i));
    }
    if (index) {
      for (let i = 0; i < index.count; i++) indices.push(base + index.getX(i));
    }
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  merged.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  merged.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  merged.setIndex(indices);
  return merged;
}

const COLS = 6;
const ROWS = BLADE_SAMPLES;
/** Chunky game-scale tape: 13 cm of width, standing on edge. */
const BLADE_WIDTH = 0.16;
const CHANNEL_DEPTH = 0.026;
/** One ruler texture tile covers half a metre of blade. */
const TILE_METRES = 0.5;

/**
 * Concave steel ribbon. One indexed BufferGeometry whose position/uv attributes
 * are rewritten in place every frame. The cross-section is a U-channel whose
 * depth follows the solver's flattening factor, so the blade visibly softens
 * before it folds.
 */
export class BladeMesh {
  readonly group = new THREE.Group();
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  private readonly hook = new THREE.Group();
  private readonly hookPlate: THREE.BoxGeometry;
  private readonly hookLip: THREE.BoxGeometry;
  private readonly hookMaterial: THREE.MeshStandardMaterial;
  private readonly positions: Float32Array;
  private readonly uvs: Float32Array;
  private readonly positionAttribute: THREE.BufferAttribute;
  private readonly uvAttribute: THREE.BufferAttribute;

  constructor(solver: Blade, texture: THREE.Texture) {
    const vertexCount = ROWS * (COLS + 1);
    const geometry = new THREE.BufferGeometry();
    this.positions = new Float32Array(vertexCount * 3);
    this.uvs = new Float32Array(vertexCount * 2);
    this.positionAttribute = new THREE.BufferAttribute(this.positions, 3);
    this.positionAttribute.setUsage(THREE.DynamicDrawUsage);
    this.uvAttribute = new THREE.BufferAttribute(this.uvs, 2);
    this.uvAttribute.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute("position", this.positionAttribute);
    geometry.setAttribute("uv", this.uvAttribute);

    // Static cross-section normals: tilted across the U so the key light paints
    // a highlight on the upper lip and a shadow in the channel.
    const normals = new Float32Array(vertexCount * 3);
    for (let i = 0; i < ROWS; i++) {
      for (let j = 0; j <= COLS; j++) {
        const index = i * (COLS + 1) + j;
        const v = (j / COLS) * 2 - 1;
        const nx = 0;
        const ny = v * 0.52;
        const nz = 1;
        const inv = 1 / Math.hypot(nx, ny, nz);
        normals[index * 3] = nx * inv;
        normals[index * 3 + 1] = ny * inv;
        normals[index * 3 + 2] = nz * inv;
      }
    }
    geometry.setAttribute("normal", new THREE.BufferAttribute(normals, 3));

    const indices = new Uint16Array((ROWS - 1) * COLS * 6);
    let ptr = 0;
    for (let i = 0; i < ROWS - 1; i++) {
      for (let j = 0; j < COLS; j++) {
        const a = i * (COLS + 1) + j;
        const b = a + 1;
        const c = a + (COLS + 1);
        const d = c + 1;
        indices[ptr++] = a;
        indices[ptr++] = c;
        indices[ptr++] = b;
        indices[ptr++] = b;
        indices[ptr++] = c;
        indices[ptr++] = d;
      }
    }
    geometry.setIndex(new THREE.BufferAttribute(indices, 1));
    geometry.computeBoundingSphere();

    const material = new THREE.MeshStandardMaterial({
      map: texture,
      color: 0xffffff,
      metalness: 0.48,
      roughness: 0.28,
      emissive: 0x1c1403,
      emissiveIntensity: 0.25,
      envMapIntensity: 1.25,
      side: THREE.DoubleSide,
    });

    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = false;

    // Steel end hook: vertical plate, bent latch claw, and twin rivets, merged to one call.
    this.hookPlate = new THREE.BoxGeometry(0.018, 0.145, 0.145);
    this.hookLip = new THREE.BoxGeometry(0.068, 0.020, 0.145);
    this.hookMaterial = new THREE.MeshStandardMaterial({
      color: 0xd0d6dc,
      metalness: 0.92,
      roughness: 0.22,
      emissive: 0x000000,
      emissiveIntensity: 0,
    });
    const plateGeometry = this.hookPlate.clone().translate(0.018, 0, 0);
    const lipGeometry = this.hookLip.clone().translate(0.056, -0.066, 0);
    const rivetA = new THREE.CylinderGeometry(0.012, 0.012, 0.028, 10).rotateX(Math.PI / 2).translate(0.008, 0.036, 0);
    const rivetB = new THREE.CylinderGeometry(0.012, 0.012, 0.028, 10).rotateX(Math.PI / 2).translate(0.008, -0.022, 0);
    const merged = mergeStatic([plateGeometry, lipGeometry, rivetA, rivetB]);
    plateGeometry.dispose();
    lipGeometry.dispose();
    rivetA.dispose();
    rivetB.dispose();
    const hookMesh = new THREE.Mesh(merged ?? plateGeometry, this.hookMaterial);
    hookMesh.castShadow = true;
    this.hook.add(hookMesh);
    this.hook.frustumCulled = false;

    this.group.add(this.mesh, this.hook);
    this.group.visible = false;
    this.update(solver);
  }

  update(solver: Blade): void {
    const visible = solver.extended;
    this.group.visible = visible;
    if (!visible) return;

    // Stress shimmer: warn the player directly on the steel before the fold.
    const stress = Math.max(0, (solver.stability - 0.72) / 0.28);
    this.mesh.material.emissive.setRGB(0.11 + stress * 0.75, 0.08 + stress * 0.18, 0.01);
    this.mesh.material.emissiveIntensity = 0.22 + stress * 1.15;
    this.hookMaterial.emissive.setHex(stress > 0.35 ? 0xff7a1a : 0x000000);
    this.hookMaterial.emissiveIntensity = stress > 0.35 ? stress * 0.9 : 0;

    const xs = solver.getCurveX();
    const ys = solver.getCurveY();
    const depth = CHANNEL_DEPTH * solver.channel;
    const step = solver.length / (ROWS - 1);

    // Tip droop near the fold plus a slight whip while the spring pulls home.
    const droop = solver.stability * 0.07;
    const whip = solver.mode === "retracting" ? Math.min(0.04, Math.abs(solver.speed) * 0.02) : 0;
    for (let i = 0; i < ROWS; i++) {
      const t = i / (ROWS - 1);
      const cx = xs[i] - whip * t * t;
      const cy = ys[i] - droop * t * t * t;
      const u = (i * step) / TILE_METRES;
      for (let j = 0; j <= COLS; j++) {
        const v = (j / COLS) * 2 - 1;
        const index = i * (COLS + 1) + j;
        // Width is vertical; the concave U bows back from the camera.
        const offsetZ = depth * (v * v - 0.35);
        this.positions[index * 3] = cx;
        this.positions[index * 3 + 1] = cy + v * BLADE_WIDTH * 0.5;
        this.positions[index * 3 + 2] = offsetZ;
        this.uvs[index * 2] = u;
        this.uvs[index * 2 + 1] = (j / COLS) * 1.0;
      }
    }

    this.positionAttribute.needsUpdate = true;
    this.uvAttribute.needsUpdate = true;

    const last = ROWS - 1;
    this.hook.position.set(xs[last], ys[last], 0);
    const dx = xs[last] - xs[last - 1];
    const dy = ys[last] - ys[last - 1];
    this.hook.rotation.z = Math.atan2(dy, dx);
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.hookPlate.dispose();
    this.hookLip.dispose();
    this.hookMaterial.dispose();
  }
}
