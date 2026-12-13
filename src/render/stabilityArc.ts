/**
 * Diegetic stability dial next to the casing. Rendered as a single SDF shader
 * quad so it costs 1 draw call (down from 8) with crisp anti-aliased ticks,
 * danger bands, and a sweeping needle. Zero per-frame allocations.
 */

import * as THREE from "three";

const DIAL_VERT = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const DIAL_FRAG = `
uniform float uStability;
uniform float uFolding;
uniform float uTime;
varying vec2 vUv;

float sdSegment(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / max(1e-5, dot(ba, ba)), 0.0, 1.0);
  return length(pa - ba * h);
}

void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  float r = length(p);
  float aa = 0.032;

  // Outer bezel + dark brushed gauge face
  float face = 1.0 - smoothstep(0.84 - aa, 0.84 + aa, r);
  float bezel = smoothstep(0.79, 0.82, r) * (1.0 - smoothstep(0.87, 0.90, r));
  if (face + bezel < 0.01) discard;

  // Angle runs from -130 deg (bottom-left) clockwise to +130 deg (bottom-right)
  float rawAng = atan(p.x, p.y); // 0 at top (+Y), positive clockwise
  float maxHalf = 2.268928; // 130 deg
  float t = (rawAng + maxHalf) / (2.0 * maxHalf);
  float inArc = step(0.0, t) * step(t, 1.0);

  // Arc track & active fill
  float ringDist = abs(r - 0.64);
  float track = (1.0 - smoothstep(0.085 - aa, 0.085 + aa, ringDist)) * inArc;
  float fillMask = track * (1.0 - smoothstep(uStability - 0.012, uStability + 0.012, t));

  vec3 trackCol = vec3(0.16, 0.12, 0.09);
  // Subtle zone tint on the empty track (amber 0.70..0.88, red > 0.88)
  if (t > 0.88) trackCol = vec3(0.32, 0.11, 0.09);
  else if (t > 0.70) trackCol = vec3(0.30, 0.22, 0.08);

  vec3 safeCol = vec3(0.24, 0.82, 0.46);
  vec3 warnCol = vec3(1.0, 0.76, 0.14);
  vec3 critCol = vec3(1.0, 0.24, 0.14);
  vec3 fillCol = uStability < 0.70
    ? mix(safeCol, warnCol, uStability / 0.70 * 0.35)
    : uStability < 0.88
      ? mix(warnCol, critCol, (uStability - 0.70) / 0.18 * 0.55)
      : critCol;

  float pulse = uFolding > 0.5 ? (1.25 + 0.35 * sin(uTime * 28.0)) : (uStability > 0.84 ? 1.08 + 0.14 * sin(uTime * 16.0) : 1.0);

  // Scale tick marks at 0.25, 0.50, 0.70, 0.85, 0.95
  float tickAlpha = 0.0;
  for (int i = 0; i < 5; i++) {
    float ft = i == 0 ? 0.25 : i == 1 ? 0.50 : i == 2 ? 0.70 : i == 3 ? 0.85 : 0.95;
    float a = ft * (2.0 * maxHalf) - maxHalf;
    vec2 dir = vec2(sin(a), cos(a));
    float dTick = sdSegment(p, dir * 0.49, dir * 0.77);
    tickAlpha = max(tickAlpha, 1.0 - smoothstep(0.014, 0.032, dTick));
  }

  // Rotating needle + center brass hub
  float nAng = clamp(uStability, 0.02, 1.0) * (2.0 * maxHalf) - maxHalf;
  vec2 nDir = vec2(sin(nAng), cos(nAng));
  float dNeedle = sdSegment(p, -nDir * 0.10, nDir * 0.60);
  float needle = 1.0 - smoothstep(0.022, 0.044, dNeedle);
  float hub = 1.0 - smoothstep(0.11, 0.145, r);

  vec3 col = vec3(0.09, 0.07, 0.05) * face;
  col = mix(col, trackCol, track * 0.9);
  col = mix(col, fillCol * pulse, fillMask);
  col = mix(col, vec3(0.95, 0.90, 0.78), tickAlpha * 0.65);
  col = mix(col, vec3(0.98, 0.96, 0.90), needle);
  col = mix(col, vec3(0.92, 0.74, 0.24), hub);
  col = mix(col, vec3(0.32, 0.26, 0.20), bezel * 0.95);

  float alpha = clamp(max(face * 0.96, bezel * 0.98), 0.0, 1.0);
  gl_FragColor = vec4(col, alpha);
}
`;

export class StabilityArc {
  readonly group = new THREE.Group();
  private readonly material: THREE.ShaderMaterial;
  private lastStability = -1;
  private lastFolding = false;
  private elapsed = 0;

  constructor() {
    this.material = new THREE.ShaderMaterial({
      vertexShader: DIAL_VERT,
      fragmentShader: DIAL_FRAG,
      uniforms: {
        uStability: { value: 0 },
        uFolding: { value: 0 },
        uTime: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
      fog: false,
    });

    const dial = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.56), this.material);
    this.group.add(dial);
    this.group.visible = false;
  }

  update(stability: number, folding: boolean, dt = 1 / 60): void {
    this.elapsed += dt;
    this.material.uniforms.uTime.value = this.elapsed;

    const s = stability < 0 ? 0 : stability > 1 ? 1 : stability;
    const quantized = Math.round(s * 1000) / 1000;
    if (quantized === this.lastStability && folding === this.lastFolding) return;
    this.lastStability = quantized;
    this.lastFolding = folding;

    this.material.uniforms.uStability.value = s;
    this.material.uniforms.uFolding.value = folding ? 1 : 0;
  }
}
