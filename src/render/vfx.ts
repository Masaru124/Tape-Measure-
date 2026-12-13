/**
 * Pooled, zero-allocation event VFX system (2 draw calls total):
 *  - Instanced 3D spark/shard bursts (metallic sparks, dust chips, pickup shards)
 *  - Instanced additive shockwave / snap rings (latch ring, landing ring, shield flash)
 * Driven deterministically from a small LCG so replays stay identical.
 */

import * as THREE from "three";

const MAX_SHARDS = 96;
const MAX_RINGS = 16;

export type VfxEvent = "latch" | "perfect" | "launch" | "land" | "fold" | "pickup" | "save" | "death" | "steam";

export class VfxPool {
  readonly group = new THREE.Group();
  private readonly shards: THREE.InstancedMesh;
  private readonly rings: THREE.InstancedMesh;

  private readonly sPos = new Float32Array(MAX_SHARDS * 3);
  private readonly sVel = new Float32Array(MAX_SHARDS * 3);
  private readonly sRot = new Float32Array(MAX_SHARDS * 3);
  private readonly sLife = new Float32Array(MAX_SHARDS);
  private readonly sMax = new Float32Array(MAX_SHARDS);
  private readonly sScale = new Float32Array(MAX_SHARDS);
  private readonly sGravity = new Float32Array(MAX_SHARDS);
  private readonly sCol = new Float32Array(MAX_SHARDS * 3);
  private sCursor = 0;

  private readonly rPos = new Float32Array(MAX_RINGS * 3);
  private readonly rLife = new Float32Array(MAX_RINGS);
  private readonly rMax = new Float32Array(MAX_RINGS);
  private readonly rStartScale = new Float32Array(MAX_RINGS);
  private readonly rEndScale = new Float32Array(MAX_RINGS);
  private readonly rFlat = new Uint8Array(MAX_RINGS);
  private readonly rCol = new Float32Array(MAX_RINGS * 3);
  private rCursor = 0;

  private readonly dummy = new THREE.Object3D();
  private readonly color = new THREE.Color();
  private rngState = 0x9e3779b9;

  constructor(scene: THREE.Scene) {
    const shardGeo = new THREE.OctahedronGeometry(0.036, 0);
    shardGeo.scale(1.8, 0.55, 0.55);
    const shardMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    this.shards = new THREE.InstancedMesh(shardGeo, shardMat, MAX_SHARDS);
    this.shards.frustumCulled = false;
    this.shards.count = 0;

    const ringGeo = new THREE.RingGeometry(0.86, 1.0, 32);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.75,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    this.rings = new THREE.InstancedMesh(ringGeo, ringMat, MAX_RINGS);
    this.rings.frustumCulled = false;
    this.rings.count = 0;

    this.group.add(this.shards, this.rings);
    scene.add(this.group);
  }

  private rand(): number {
    this.rngState = (Math.imul(this.rngState, 1664525) + 1013904223) >>> 0;
    return this.rngState / 4294967296;
  }

  trigger(event: VfxEvent, x: number, y: number, z = 0.14): void {
    switch (event) {
      case "latch":
        this.spawnRing(x, y, 0.34, 0.06, 0.36, 0.26, 0xffd24a, false);
        this.burst(x, y, z, 12, 3.2, 0.32, 0xffd866, 7.5, 0.95);
        break;
      case "perfect":
        this.spawnRing(x, y, 0.36, 0.08, 0.62, 0.34, 0xfff39e, false);
        this.spawnRing(x, y, 0.36, 0.04, 0.42, 0.24, 0xffc633, false);
        this.burst(x, y, z, 18, 4.4, 0.42, 0xfff08a, 4.5, 1.15);
        break;
      case "launch":
        this.spawnRing(x, 0.02, 0.05, 0.08, 0.34, 0.24, 0xffdf9e, true);
        this.burst(x - 0.12, y - 0.1, 0.08, 7, 2.2, 0.30, 0xffe8b0, 4.5, 0.8);
        break;
      case "land":
        this.spawnRing(x, 0.02, 0.06, 0.10, 0.42, 0.24, 0xf2d49a, true);
        this.burst(x, 0.05, 0.08, 9, 2.4, 0.34, 0xf0d6a0, 6.0, 0.85);
        break;
      case "fold":
        this.spawnRing(x, y, 0.16, 0.06, 0.44, 0.30, 0xff5a2a, false);
        this.burst(x, y, 0.15, 14, 3.8, 0.38, 0xff7733, 8.5, 1.1);
        break;
      case "pickup":
        this.spawnRing(x, y, 0.16, 0.28, 0.04, 0.22, 0xffd24a, false);
        this.burst(x, y, 0.15, 9, 2.5, 0.30, 0xffe26a, 2.5, 0.85);
        break;
      case "save":
        this.spawnRing(x, y + 0.08, 0.2, 0.12, 0.65, 0.38, 0x5effa8, false);
        this.burst(x, y + 0.08, 0.18, 16, 4.0, 0.40, 0x7affbe, 3.0, 1.05);
        break;
      case "death":
        this.spawnRing(x, y, 0.15, 0.08, 0.60, 0.36, 0xff3b22, false);
        this.burst(x, y, 0.15, 16, 4.0, 0.48, 0xff6b38, 9.5, 1.0);
        break;
      case "steam":
        this.burst(x, 0.15, 0.08, 7, 2.0, 0.36, 0xffe8c8, -2.5, 0.9);
        break;
    }
  }

  private burst(
    x: number,
    y: number,
    z: number,
    count: number,
    speed: number,
    life: number,
    hex: number,
    gravity: number,
    scale: number,
  ): void {
    this.color.setHex(hex).multiplyScalar(1.6); // HDR push for selective bloom
    for (let i = 0; i < count; i++) {
      const idx = this.sCursor;
      this.sCursor = (this.sCursor + 1) % MAX_SHARDS;
      const a = this.rand() * Math.PI * 2;
      const spd = speed * (0.45 + this.rand() * 0.75);
      this.sPos[idx * 3] = x;
      this.sPos[idx * 3 + 1] = y;
      this.sPos[idx * 3 + 2] = z + (this.rand() - 0.5) * 0.12;
      this.sVel[idx * 3] = Math.cos(a) * spd;
      this.sVel[idx * 3 + 1] = Math.sin(a) * spd + 1.1;
      this.sVel[idx * 3 + 2] = (this.rand() - 0.5) * spd * 0.5;
      this.sRot[idx * 3] = this.rand() * Math.PI;
      this.sRot[idx * 3 + 1] = this.rand() * Math.PI;
      this.sRot[idx * 3 + 2] = a;
      this.sLife[idx] = life * (0.7 + this.rand() * 0.5);
      this.sMax[idx] = this.sLife[idx];
      this.sScale[idx] = scale * (0.65 + this.rand() * 0.7);
      this.sGravity[idx] = gravity;
      this.sCol[idx * 3] = this.color.r;
      this.sCol[idx * 3 + 1] = this.color.g;
      this.sCol[idx * 3 + 2] = this.color.b;
    }
  }

  private spawnRing(
    x: number,
    y: number,
    z: number,
    startScale: number,
    endScale: number,
    life: number,
    hex: number,
    flat: boolean,
  ): void {
    const idx = this.rCursor;
    this.rCursor = (this.rCursor + 1) % MAX_RINGS;
    this.rPos[idx * 3] = x;
    this.rPos[idx * 3 + 1] = y;
    this.rPos[idx * 3 + 2] = z;
    this.rStartScale[idx] = startScale;
    this.rEndScale[idx] = endScale;
    this.rLife[idx] = life;
    this.rMax[idx] = life;
    this.rFlat[idx] = flat ? 1 : 0;
    this.color.setHex(hex).multiplyScalar(1.5);
    this.rCol[idx * 3] = this.color.r;
    this.rCol[idx * 3 + 1] = this.color.g;
    this.rCol[idx * 3 + 2] = this.color.b;
  }

  update(dt: number): void {
    let activeShards = 0;
    for (let i = 0; i < MAX_SHARDS; i++) {
      if (this.sLife[i] <= 0) continue;
      this.sLife[i] -= dt;
      if (this.sLife[i] <= 0) continue;
      this.sVel[i * 3 + 1] -= this.sGravity[i] * dt;
      this.sPos[i * 3] += this.sVel[i * 3] * dt;
      this.sPos[i * 3 + 1] += this.sVel[i * 3 + 1] * dt;
      this.sPos[i * 3 + 2] += this.sVel[i * 3 + 2] * dt;
      const t = this.sLife[i] / this.sMax[i];
      this.dummy.position.set(this.sPos[i * 3], this.sPos[i * 3 + 1], this.sPos[i * 3 + 2]);
      this.dummy.rotation.set(this.sRot[i * 3], this.sRot[i * 3 + 1], this.sRot[i * 3 + 2]);
      this.dummy.scale.setScalar(this.sScale[i] * t);
      this.dummy.updateMatrix();
      this.shards.setMatrixAt(activeShards, this.dummy.matrix);
      this.color.setRGB(this.sCol[i * 3] * t, this.sCol[i * 3 + 1] * t, this.sCol[i * 3 + 2] * t);
      this.shards.setColorAt(activeShards, this.color);
      activeShards += 1;
    }
    this.shards.count = activeShards;
    this.shards.instanceMatrix.needsUpdate = true;
    if (this.shards.instanceColor) this.shards.instanceColor.needsUpdate = true;

    let activeRings = 0;
    for (let i = 0; i < MAX_RINGS; i++) {
      if (this.rLife[i] <= 0) continue;
      this.rLife[i] -= dt;
      if (this.rLife[i] <= 0) continue;
      const progress = 1 - this.rLife[i] / this.rMax[i];
      const ease = 1 - (1 - progress) * (1 - progress);
      const fade = (1 - progress) * (1 - progress);
      const scale = this.rStartScale[i] + (this.rEndScale[i] - this.rStartScale[i]) * ease;
      this.dummy.position.set(this.rPos[i * 3], this.rPos[i * 3 + 1], this.rPos[i * 3 + 2]);
      this.dummy.rotation.set(this.rFlat[i] ? -Math.PI / 2 : 0, 0, 0);
      this.dummy.scale.setScalar(scale);
      this.dummy.updateMatrix();
      this.rings.setMatrixAt(activeRings, this.dummy.matrix);
      this.color.setRGB(this.rCol[i * 3] * fade, this.rCol[i * 3 + 1] * fade, this.rCol[i * 3 + 2] * fade);
      this.rings.setColorAt(activeRings, this.color);
      activeRings += 1;
    }
    this.rings.count = activeRings;
    this.rings.instanceMatrix.needsUpdate = true;
    if (this.rings.instanceColor) this.rings.instanceColor.needsUpdate = true;
  }

  clear(): void {
    this.sLife.fill(0);
    this.rLife.fill(0);
    this.shards.count = 0;
    this.rings.count = 0;
  }

  dispose(): void {
    this.shards.geometry.dispose();
    (this.shards.material as THREE.Material).dispose();
    this.rings.geometry.dispose();
    (this.rings.material as THREE.Material).dispose();
  }
}
