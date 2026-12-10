/**
 * The pressure threat: a damp kitchen sponge wipe that advances from behind.
 * Two tones (cellulose base, abrasive pad), one pore texture, squish on the move.
 */

import * as THREE from "three";

function poreTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas2D unavailable for sponge");
  ctx.fillStyle = "#cdd98a";
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 620; i++) {
    const shade = 60 + Math.floor(Math.random() * 50);
    ctx.fillStyle = `rgba(${shade + 40}, ${shade + 60}, ${shade}, ${0.18 + Math.random() * 0.3})`;
    ctx.beginPath();
    ctx.arc(Math.random() * 256, Math.random() * 256, 1.5 + Math.random() * 8, 0, Math.PI * 2);
    ctx.fill();
  }
  // A few deeper worn pores so the surface is not a flat slab.
  for (let i = 0; i < 90; i++) {
    ctx.fillStyle = `rgba(52,64,30,${0.25 + Math.random() * 0.3})`;
    ctx.beginPath();
    ctx.arc(Math.random() * 256, Math.random() * 256, 1 + Math.random() * 3.5, 0, Math.PI * 2);
    ctx.fill();
  }
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, "rgba(255,255,255,0.18)");
  g.addColorStop(0.5, "rgba(255,255,255,0)");
  g.addColorStop(1, "rgba(20,30,10,0.42)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export class Sponge {
  readonly group = new THREE.Group();
  private readonly pad: THREE.Mesh;
  private squishTime = 0;

  constructor() {
    const pores = poreTexture();
    const baseMaterial = new THREE.MeshStandardMaterial({
      map: pores,
      color: 0xb9c96a,
      roughness: 0.62,
      metalness: 0.02,
    });
    const padMaterial = new THREE.MeshStandardMaterial({
      map: pores,
      color: 0x5d7a34,
      roughness: 0.88,
      metalness: 0,
    });

    const base = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.5, 2.3), baseMaterial);
    base.position.set(0, 0.25, 0.2);
    this.pad = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.13, 2.3), padMaterial);
    this.pad.position.set(0, 0.545, 0.2);
    this.group.add(base, this.pad);
    this.group.visible = false;
  }

  update(x: number, visible: boolean, dt: number, metres: number): void {
    this.group.visible = visible;
    this.group.position.x = x;
    if (!visible) return;

    this.squishTime += dt;
    const squish = Math.sin((this.squishTime / 0.4) * Math.PI * 2);
    this.group.scale.set(1, 1 + squish * 0.07, 1 + squish * 0.02);
    this.group.rotation.z = Math.sin(this.squishTime * 0.6) * 0.04;

    // Chaos tier: the pad swells a little, so the threat grows with distance.
    const chaos = Math.min(1, Math.max(0, (metres - 90) / 30));
    this.pad.scale.y = 1 + chaos * 0.2;
  }
}
