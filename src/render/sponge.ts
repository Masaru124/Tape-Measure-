/**
 * The pressure threat: an ergonomic wave-cut kitchen scrub sponge advancing
 * along the counter behind the player. Cellulose body, dark-green scouring pad,
 * and suds bubbles along the base.
 */

import * as THREE from "three";

function poreTexture(baseHex: string, poreR: number, poreG: number, poreB: number): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas2D unavailable for sponge");
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);
  // Deterministic pseudo-random pores so sponges look crisp and consistent.
  let seed = 1337;
  const rand = (): number => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 650; i++) {
    const a = 0.14 + rand() * 0.28;
    ctx.fillStyle = `rgba(${poreR}, ${poreG}, ${poreB}, ${a.toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(rand() * 256, rand() * 256, 1.4 + rand() * 6.5, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 160; i++) {
    ctx.fillStyle = `rgba(255, 252, 224, ${(0.06 + rand() * 0.14).toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(rand() * 256, rand() * 256, 1 + rand() * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(2, 2);
  return texture;
}

function spongeShape(width: number, height: number, waistPinch = 0.025): THREE.Shape {
  const hw = width / 2;
  const hh = height / 2;
  const r = 0.05;
  const s = new THREE.Shape();
  s.moveTo(-hw + r, -hh);
  s.lineTo(hw - r, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + r);
  s.quadraticCurveTo(hw - waistPinch, 0, hw, hh - r);
  s.quadraticCurveTo(hw, hh, hw - r, hh);
  s.lineTo(-hw + r, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - r);
  s.quadraticCurveTo(-hw + waistPinch, 0, -hw, -hh + r);
  s.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
  return s;
}

export class Sponge {
  readonly group = new THREE.Group();
  private readonly pad: THREE.Mesh;
  private readonly suds: THREE.Mesh;
  private squishTime = 0;

  constructor() {
    const bodyTex = poreTexture("#f0cf4e", 160, 120, 20);
    const padTex = poreTexture("#2f5c28", 18, 38, 16);

    const baseMaterial = new THREE.MeshStandardMaterial({
      map: bodyTex,
      color: 0xf7d858,
      roughness: 0.72,
      metalness: 0.0,
    });
    const padMaterial = new THREE.MeshStandardMaterial({
      map: padTex,
      color: 0x3a6f30,
      roughness: 0.94,
      metalness: 0.0,
    });
    const sudsMaterial = new THREE.MeshStandardMaterial({
      color: 0xf6fbff,
      roughness: 0.18,
      metalness: 0.04,
      transparent: true,
      opacity: 0.85,
    });

    // Ergonomic kitchen sponge profile, extruded along Z and centered at x=0
    const bodyGeo = new THREE.ExtrudeGeometry(spongeShape(0.46, 0.22, 0.022), {
      depth: 0.62,
      bevelEnabled: true,
      bevelThickness: 0.022,
      bevelSize: 0.018,
      bevelSegments: 2,
    });
    bodyGeo.translate(0, 0.125, -0.31);
    const base = new THREE.Mesh(bodyGeo, baseMaterial);
    base.castShadow = true;
    base.receiveShadow = true;

    const padGeo = new THREE.ExtrudeGeometry(spongeShape(0.47, 0.075, 0.012), {
      depth: 0.63,
      bevelEnabled: true,
      bevelThickness: 0.014,
      bevelSize: 0.012,
      bevelSegments: 2,
    });
    padGeo.translate(0, 0.27, -0.315);
    this.pad = new THREE.Mesh(padGeo, padMaterial);
    this.pad.castShadow = true;

    // Soap foam beads hugging the front/bottom edge (merged into one mesh = 1 draw call)
    const bubbles: THREE.BufferGeometry[] = [];
    const offsets: readonly [number, number, number, number][] = [
      [0.21, 0.045, 0.24, 0.048],
      [0.23, 0.035, 0.10, 0.036],
      [0.20, 0.055, -0.05, 0.052],
      [0.22, 0.038, -0.20, 0.040],
      [-0.18, 0.036, 0.22, 0.038],
      [-0.21, 0.042, 0.04, 0.044],
      [0.04, 0.032, 0.31, 0.042],
    ];
    for (const [bx, by, bz, br] of offsets) {
      const g = new THREE.SphereGeometry(br, 10, 8);
      g.translate(bx, by, bz);
      bubbles.push(g);
    }
    const mergedSuds = mergeSpheres(bubbles);
    this.suds = new THREE.Mesh(mergedSuds, sudsMaterial);

    this.group.add(base, this.pad, this.suds);
    this.group.visible = false;
  }

  update(x: number, visible: boolean, dt: number, metres: number): void {
    this.group.visible = visible;
    this.group.position.x = x;
    this.group.position.y = 0;
    // Seated along the rear-mid counter plane so it visibly slides on the marble.
    this.group.position.z = -0.18;
    if (!visible) return;

    this.squishTime += dt;
    const squish = Math.sin((this.squishTime / 0.42) * Math.PI * 2);
    this.group.scale.set(1 + squish * 0.04, 1 - squish * 0.06, 1 + squish * 0.02);
    this.group.rotation.z = Math.sin(this.squishTime * 1.8) * 0.025;

    const chaos = Math.min(1, Math.max(0, (metres - 90) / 30));
    this.pad.scale.y = 1 + chaos * 0.16;
  }
}

function mergeSpheres(parts: readonly THREE.BufferGeometry[]): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  for (const part of parts) {
    const pos = part.getAttribute("position");
    const norm = part.getAttribute("normal");
    const idx = part.getIndex();
    const base = positions.length / 3;
    for (let i = 0; i < pos.count; i++) {
      positions.push(pos.getX(i), pos.getY(i), pos.getZ(i));
      normals.push(norm.getX(i), norm.getY(i), norm.getZ(i));
    }
    if (idx) for (let i = 0; i < idx.count; i++) indices.push(base + idx.getX(i));
    part.dispose();
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  merged.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  merged.setIndex(indices);
  return merged;
}
