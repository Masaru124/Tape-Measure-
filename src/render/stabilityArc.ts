/**
 * Diegetic stability dial next to the casing. A dark face, a rim arc that grows
 * with S, a hub and a radial needle, so it reads as an instrument and not as an
 * empty floating ring. Geometry is created once; update() allocates nothing.
 */

import * as THREE from "three";

const ARC = Math.PI * 1.45;
const FACE_RADIUS = 0.205;
const NEEDLE_LENGTH = 0.145;

export class StabilityArc {
  readonly group = new THREE.Group();
  private readonly fill: THREE.Mesh<THREE.TorusGeometry, THREE.MeshBasicMaterial>;
  private readonly needle: THREE.Mesh<THREE.BoxGeometry, THREE.MeshBasicMaterial>;
  private readonly fillStart: number;
  private lastStability = -1;
  private lastFolding = false;

  constructor() {
    // Opaque-ish face: gives the dial a body, so it is never an empty ring.
    const face = new THREE.Mesh(
      new THREE.CircleGeometry(FACE_RADIUS + 0.012, 40),
      new THREE.MeshBasicMaterial({ color: 0x1a120a, transparent: true, opacity: 0.72, depthWrite: false }),
    );
    face.position.z = -0.016;
    this.group.add(face);

    const backingGeo = new THREE.TorusGeometry(0.19, 0.026, 5, 36, ARC);
    const backing = new THREE.Mesh(
      backingGeo,
      new THREE.MeshBasicMaterial({ color: 0x2c2015, transparent: true, opacity: 0.95, depthWrite: false }),
    );
    this.group.add(backing);

    const fillGeo = new THREE.TorusGeometry(0.19, 0.013, 5, 36, ARC);
    this.fillStart = fillGeo.index ? fillGeo.index.count : 0;
    this.fill = new THREE.Mesh(
      fillGeo,
      new THREE.MeshBasicMaterial({ color: 0x58c47c, transparent: true, opacity: 0.95, depthWrite: false }),
    );
    this.fill.geometry.setDrawRange(0, 0);
    this.group.add(this.fill);

    // Three notches mark the 70/85/95% warning bands on the rim.
    for (const fraction of [0.7, 0.85, 0.95]) {
      const notch = new THREE.Mesh(
        new THREE.BoxGeometry(0.02, 0.05, 0.012),
        new THREE.MeshBasicMaterial({ color: fraction > 0.9 ? 0xff6b4a : 0xf5c518 }),
      );
      const angle = fraction * ARC;
      notch.position.set(Math.cos(angle) * 0.235, Math.sin(angle) * 0.235, -0.006);
      notch.rotation.z = angle - Math.PI / 2;
      this.group.add(notch);
    }

    // Hub: the needle pivots from the centre, like a gauge.
    const hub = new THREE.Mesh(
      new THREE.CircleGeometry(0.03, 20),
      new THREE.MeshBasicMaterial({ color: 0xfdf4e3 }),
    );
    hub.position.z = 0.014;
    this.group.add(hub);

    this.needle = new THREE.Mesh(
      new THREE.BoxGeometry(0.014, NEEDLE_LENGTH, 0.014),
      new THREE.MeshBasicMaterial({ color: 0xfdf4e3 }),
    );
    this.needle.position.set(0.112, 0, 0.016);
    this.group.add(this.needle);
    this.group.visible = false;
    this.group.rotation.z = -Math.PI * 0.22;
  }

  update(stability: number, folding: boolean): void {
    const s = stability < 0 ? 0 : stability > 1 ? 1 : stability;
    const quantized = Math.round(s * 100) / 100;
    if (quantized === this.lastStability && folding === this.lastFolding) return;
    this.lastStability = quantized;
    this.lastFolding = folding;

    const visible = Math.max(0.04, Math.min(1, s));
    this.fill.geometry.setDrawRange(0, Math.floor(this.fillStart * visible));
    const r = s < 0.7 ? 0.35 + s * 0.4 : s < 0.9 ? 0.9 : 1;
    const g = s < 0.7 ? 0.76 : s < 0.9 ? 0.72 - (s - 0.7) * 1.6 : 0.25;
    const b = s < 0.7 ? 0.48 - s * 0.3 : 0.2;
    this.fill.material.color.setRGB(r, Math.max(0.15, g), Math.max(0.12, b));

    if (folding) {
      this.fill.material.color.setRGB(1, 0.3, 0.2);
    }

    const angle = s * ARC;
    this.needle.position.set(Math.cos(angle) * 0.112, Math.sin(angle) * 0.112, 0.016);
    this.needle.rotation.z = angle - Math.PI / 2;
  }
}
