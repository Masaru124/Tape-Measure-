/**
 * Small bright-pass bloom: three draw calls, no postprocessing imports.
 *
 * 1. Threshold + quarter-res downsample of the linear scene target.
 * 2. One 9-tap disc blur at quarter resolution.
 * 3. Composite: scene + bloom, then tone map and encode once.
 *
 * The scene render target is linear and un-tonemapped because three skips tone
 * mapping whenever a custom render target is bound. Tone mapping and sRGB
 * happen only in the final pass, so nothing is mapped twice.
 */

import * as THREE from "three";

const VERT = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const THRESHOLD = `
uniform sampler2D tScene;
uniform float uThreshold;
uniform float uKnee;
varying vec2 vUv;
void main() {
  vec3 c = max(texture2D(tScene, vUv).rgb, 0.0);
  float b = max(c.r, max(c.g, c.b));
  float k = clamp(b - uThreshold + uKnee, 0.0, 2.0 * uKnee);
  k = (k * k) / (4.0 * uKnee + 1e-4);
  c *= max(b - uThreshold, k) / max(b, 1e-4);
  gl_FragColor = vec4(min(c, vec3(64.0)), 1.0);
}
`;

const BLUR = `
uniform sampler2D tSource;
uniform vec2 uTexel;
uniform float uRadius;
varying vec2 vUv;
void main() {
  vec2 t = uTexel * uRadius;
  vec3 c = texture2D(tSource, vUv).rgb * 0.2;
  for (int i = 0; i < 8; i++) {
    float a = float(i) * 0.7853982;
    c += texture2D(tSource, vUv + vec2(cos(a), sin(a)) * t).rgb * 0.1;
  }
  gl_FragColor = vec4(c, 1.0);
}
`;

const COMPOSITE = `
uniform sampler2D tScene;
uniform sampler2D tBloom;
uniform float uStrength;
varying vec2 vUv;
void main() {
  vec3 s = texture2D(tScene, vUv).rgb;
  vec3 g = texture2D(tBloom, vUv).rgb;
  gl_FragColor = vec4(s + g * uStrength, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export class BrightBloom {
  private readonly rtScene: THREE.WebGLRenderTarget;
  private readonly rtA: THREE.WebGLRenderTarget;
  private readonly rtB: THREE.WebGLRenderTarget;
  private readonly quadScene = new THREE.Scene();
  private readonly quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly thresholdMaterial: THREE.ShaderMaterial;
  private readonly blurMaterial: THREE.ShaderMaterial;
  private readonly compositeMaterial: THREE.ShaderMaterial;
  private readonly quad: THREE.Mesh;
  private width = 1;
  private height = 1;
  private _calls = 0;
  private enabled = true;

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    strength = 0.55,
    threshold = 0.95,
  ) {
    const floatType =
      renderer.extensions.has("EXT_color_buffer_half_float") ||
      renderer.extensions.has("EXT_color_buffer_float")
        ? THREE.HalfFloatType
        : THREE.UnsignedByteType;
    const base: THREE.RenderTargetOptions = {
      type: floatType,
      format: THREE.RGBAFormat,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      wrapS: THREE.ClampToEdgeWrapping,
      wrapT: THREE.ClampToEdgeWrapping,
      depthBuffer: false,
      stencilBuffer: false,
      generateMipmaps: false,
    };
    // Preserve anti-aliasing on WebGL2 hardware so counter rims, window frames,
    // and the steel tape stay crisp instead of showing jagged render-target edges.
    const gl = renderer.getContext();
    const debug = gl.getExtension("WEBGL_debug_renderer_info");
    const name = debug ? String(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL)) : "";
    const isSoftware = /swiftshader|llvmpipe|softwarerasterizer|basic render/i.test(name);
    const coarse = typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches;
    const msaaSamples = renderer.capabilities.isWebGL2 && !isSoftware ? (coarse ? 2 : 4) : 0;

    this.rtScene = new THREE.WebGLRenderTarget(1, 1, { ...base, depthBuffer: true, samples: msaaSamples });
    this.rtA = new THREE.WebGLRenderTarget(1, 1, base);
    this.rtB = new THREE.WebGLRenderTarget(1, 1, base);

    this.thresholdMaterial = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: THRESHOLD,
      uniforms: {
        tScene: { value: this.rtScene.texture },
        uThreshold: { value: threshold },
        uKnee: { value: Math.max(0.15, threshold * 0.35) },
      },
      depthTest: false,
      depthWrite: false,
    });
    this.blurMaterial = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: BLUR,
      uniforms: {
        tSource: { value: this.rtA.texture },
        uTexel: { value: new THREE.Vector2(1 / 2, 1 / 2) },
        uRadius: { value: 3.2 },
      },
      depthTest: false,
      depthWrite: false,
    });
    this.compositeMaterial = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: COMPOSITE,
      uniforms: {
        tScene: { value: this.rtScene.texture },
        tBloom: { value: this.rtB.texture },
        uStrength: { value: strength },
      },
      depthTest: false,
      depthWrite: false,
      toneMapped: true,
    });

    // A software rasteriser cannot afford three extra passes, and headless CI
    // runs on SwiftShader. Detect it and draw straight to the screen.
    if (isSoftware) this.enabled = false;

    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.thresholdMaterial);
    this.quad.frustumCulled = false;
    this.quadScene.add(this.quad);
  }

  setSize(width: number, height: number): void {
    this.width = Math.max(1, Math.floor(width));
    this.height = Math.max(1, Math.floor(height));
    this.rtScene.setSize(this.width, this.height);
    const hw = Math.max(1, Math.round(this.width / 4));
    const hh = Math.max(1, Math.round(this.height / 4));
    this.rtA.setSize(hw, hh);
    this.rtB.setSize(hw, hh);
    (this.blurMaterial.uniforms.uTexel.value as THREE.Vector2).set(1 / hw, 1 / hh);
  }

  /** Draw calls the last frame cost, game scene included. */
  get calls(): number {
    return this._calls;
  }

  get isEnabled(): boolean {
    return this.enabled;
  }

  /** Slow device: draw straight to the screen and drop the glow. */
  disable(): void {
    this.enabled = false;
  }

  render(scene: THREE.Scene, camera: THREE.Camera): void {
    const r = this.renderer;
    if (!this.enabled) {
      r.info.autoReset = true;
      r.render(scene, camera);
      this._calls = r.info.render.calls;
      return;
    }
    r.info.autoReset = false;
    r.info.reset();

    r.setRenderTarget(this.rtScene);
    r.render(scene, camera);

    this.quad.material = this.thresholdMaterial;
    r.setRenderTarget(this.rtA);
    r.render(this.quadScene, this.quadCamera);

    this.quad.material = this.blurMaterial;
    r.setRenderTarget(this.rtB);
    r.render(this.quadScene, this.quadCamera);

    this.quad.material = this.compositeMaterial;
    r.setRenderTarget(null);
    r.render(this.quadScene, this.quadCamera);

    this._calls = r.info.render.calls;
  }

  dispose(): void {
    this.rtScene.dispose();
    this.rtA.dispose();
    this.rtB.dispose();
    this.quad.geometry.dispose();
    this.thresholdMaterial.dispose();
    this.blurMaterial.dispose();
    this.compositeMaterial.dispose();
  }
}
