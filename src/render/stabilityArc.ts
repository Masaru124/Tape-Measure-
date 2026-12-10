/**
 * Diegetic stability arc next to the casing. The visible arc length AND the
 * colour change with S, so it reads without colour and while muted.
 * Geometry is created once; update() writes no arrays and allocates nothing.
 */

import * as THREE from "three";

const ARC = Math.PI * 1.45;

export class StabilityArc {
  readonly group = new THREE.Group();
  private readonly fill: THREE.Mesh<THREE.TorusGeometry, THREE.MeshBasicMaterial>;
  private readonly needle: THREE.Mesh<THREE.BoxGeometry, THREE.MeshBasicMaterial>;
  private readonly fillStart: number;
  private lastStability = -1;
  private lastFolding = false;

  constructor() {
    const backingGeo = new THREE.TorusGeometry(0.19, 0.026, 5, 36, ARC);
    const backing = new THREE.Mesh(
      backingGeo,
      new THREE.MeshBasicMaterial({ color: 0x241a10, transparent: true, opacity: 0.9, depthWrite: false }),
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

    // Three notches mark the 70/85/95% warning bands.
    for (const fraction of [0.7, 0.85, 0.95]) {
      const notch = new THREE.Mesh(
        new THREE.BoxGeometry(0.018, 0.03, 0.012),
        new THREE.MeshBasicMaterial({ color: fraction > 0.9 ? 0xff6b4a : 0xf5c518 }),
      );
      const angle = fraction * ARC;
      notch.position.set(Math.cos(angle) * 0.19, Math.sin(angle) * 0.19, -0.006);
      notch.rotation.z = angle + Math.PI / 2;
      this.group.add(notch);
    }

    this.needle = new THREE.Mesh(
      new THREE.BoxGeometry(0.012, 0.065, 0.014),
      new THREE.MeshBasicMaterial({ color: 0xfdf4e3 }),
    );
    this.needle.position.set(0.19, 0, 0.008);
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

    this.needle.position.set(Math.cos(s * ARC) * 0.19, Math.sin(s * ARC) * 0.19, 0.008);
    this.needle.rotation.z = s * ARC;
  }
}
