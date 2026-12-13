# Authored 3D visual rebuild — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the flat box kitchen with authored 3D models, a real HDRI and a corrected lens, so the portrait frame reads as a lit kitchen instead of a distorted brown band.

**Architecture:** Geometry is authored as `Sculta-Pipe` scripts and exported to GLB. Textures and the HDRI are CC0 files from Poly Haven. A new `src/render/assets.ts` loads and merges every GLB by material into a small number of meshes, and `Kitchen` swaps its procedural boxes and flat light rig for those meshes plus `scene.environment`. The lens is fixed, and a near-camera counter adds foreground parallax.

**Tech Stack:** TypeScript, three.js (GLTFLoader, PMREM), Sculpta (`sculta-3d` via npx), Poly Haven HTTP API, Vite.

**Spec:** `docs/superpowers/specs/2026-12-13-glb-visual-rebuild-design.md`

## Global Constraints

- Draw calls: no more than 40 in `perfAt` output. Current: 38 with bloom, 35 without.
- Judged frame time: p95 under 16 ms in `perfAt` at 0 / 50 / 120 / 200 m.
- Playables limits: initial bundle under 30 MiB (target 15 MiB), each file under 30 MiB (target 512 KiB), at most 8000 files, save data under 3 MiB, JS heap under 512 MB, interactive under 5 s.
- Physics unchanged: STANDOUT 1.8, GRAVITY 10.5, LAUNCH_LIFT 4.1. Determinism on seeds 1, 7, 42, 512, 2026.
- Do not edit tests. If a test must change, stop and ask.
- Approval bar each task: `npm run typecheck` and `npm run test` (31 of 31) pass.
- Assets live in `public/assets/` and are loaded before `gameReady`, so they count as the initial bundle.

## Review Focus

- A slow or failed asset request must not leave a blank screen: `loadKit` rejects, the game falls back to the existing procedural kitchen and still reaches `gameReady` inside 5 s.
- The near-camera counter must never hide the casing, blade tip or anchor at any point in a run, including at the frame edges in landscape.
- GLB files with sRGB textures must not double-apply colour space; wood and tile must look the same on device as in the screenshot.
- The density guard must never loop forever when a room has no hazard-free template left.
- Bloom must not smear the new bright window card; the threshold has to be re-checked against the new HDR range.

---

### Task 1: Fetch CC0 assets

**Files:**
- Create: `scripts/fetch-assets.mjs`
- Create: `public/assets/manifest.json` (generated)
- Create: `public/assets/hdr/studio_small_03_1k.hdr` (generated)
- Create: `public/assets/tex/*.{jpg}` (generated)

**Interfaces:**
- Produces: `fetchAssets(): Promise<{ hdr: string; textures: Record<string, string> }>`, run via `node scripts/fetch-assets.mjs`, which writes `public/assets/manifest.json` with `{ hdr, textures: { wood, tile, plaster }, sizes: Record<string, number> }` (paths relative to `public/`).

- [ ] **Step 1: Write the script** — call `https://api.polyhaven.com/files/<id>` for the HDRI and for each texture id in a `SOURCES` table at the top of the file, pick the smallest `hdr` entry at 1k and the `Diffuse`/`diff` 1k JPG, download into `public/assets/`, and write the manifest.
- [ ] **Step 2: Run it:** `node scripts/fetch-assets.mjs`. Expected: prints each file with its byte size, and the HDRI is under 2 MB.
- [ ] **Step 3: Check sizes:** `find public/assets -type f -printf "%s %p\n" | sort -rn`. Expected: no texture over 512 KiB, HDRI under 2 MB, total under 3 MB.

### Task 2: Author the models

**Files:**
- Create: `artifacts/sculta/counter.sculta`, `splashback.sculta`, `window.sculta`, `shelf.sculta`, `foreground.sculta`, `props.sculta`
- Create: `scripts/build-models.mjs`
- Create: `public/assets/models/*.glb` (generated)

**Interfaces:**
- Produces: `node scripts/build-models.mjs` runs `npx -y sculta-3d eval --strict --out public/assets/models/<name>.glb <name>.sculta` for each script and fails if Sculpta reports `WT=ok` missing or `NM` other than 0.
- Units: every script declares `units("m")`. Counter height 0.3, depth 0.55, splashback height 0.62, foreground counter y-range 0.9 to 1.5 in front of the play plane.

- [ ] **Step 1: Write `counter.sculta`** — a box 0.55 deep, 0.3 tall, 3.4 long, `bevel("top_rim", 0.02)` and `bevel("vertical", 0.01)`, `mat("stone", color=(0.86,0.84,0.79), roughness=0.35)`.
- [ ] **Step 2: Write the other five scripts** with the same bevelled approach: splashback with 8 tile grooves as `cut` boxes; window with frame, sill and a glass plane; shelf with 3 jars, a mug and a board; foreground as one long bevelled slab; props as toaster, bowl, vent grate, ladle, can.
- [ ] **Step 3: Run `node scripts/build-models.mjs`.** Expected: six GLB files, each under 300 KB, every one reporting `WT=ok NM=0`.
- [ ] **Step 4: Render one preview** with `npx -y sculta-3d render --out artifacts/sculta/counter.png counter.sculta` and look at it before moving on.

### Task 3: Asset loader

**Files:**
- Create: `src/render/assets.ts`
- Modify: `src/render/environment.ts` (import and constructor signature only)

**Interfaces:**
- Produces: `export interface AssetKit { group: THREE.Group; bucket(key: string): THREE.Mesh[]; hdr: THREE.Texture | null }`; `export async function loadKit(renderer: THREE.WebGLRenderer): Promise<AssetKit>`.
- `loadKit` loads `manifest.json`, then each GLB through one shared `GLTFLoader`, sets every `map`'s `colorSpace` to `THREE.SRGBColorSpace`, merges meshes that share a material into one `BufferGeometry` each, names buckets `counter`, `splashback`, `window`, `shelf`, `foreground`, `props`, and loads the HDRI with `HDRLoader` into a `THREE.Texture` with `EquirectangularReflectionMapping`.
- `Kitchen` gains `applyKit(kit: AssetKit): void`, called once after `loadKit` resolves.

- [ ] **Step 1: Write `loadKit`** with a 12 s `AbortSignal.timeout` on each fetch, and `throw new Error("assets: <file> <status>")` on a bad status.
- [ ] **Step 2: Add `applyKit`** to `Kitchen`: it replaces the counter shell, splashback and window meshes, sets `scene.environment = kit.hdr`, and leaves the existing materials for hazards and pickups.
- [ ] **Step 3: Wire boot** in `src/main.ts`: after the constructor's synchronous setup, `void loadKit(this.renderer).then((kit) => { this.kitchen.applyKit(kit); this.kitchen.rebuildStatic(); }).catch((error) => console.warn("assets unavailable, using procedural kitchen", error))`. The game must start and render whether or not this resolves.
- [ ] **Step 4: Verify:** `npm run typecheck` and `npm run test`. Expected: pass, 31 of 31.

### Task 4: Light and lens

**Files:**
- Modify: `src/render/environment.ts` (light rig), `src/main.ts:96` (camera), `src/main.ts:588-612` (follow and FOV)

**Interfaces:**
- Consumes: `AssetKit.hdr` from Task 3.
- Produces: no new exports.

- [ ] **Step 1: Remove the hemisphere, key and fill lights** and set `scene.environmentIntensity = 1`. Keep one `DirectionalLight(0xfff1d6, 1.6)` at `(-4, 7, 6)` for the window beam.
- [ ] **Step 2: Fix the lens:** portrait `PerspectiveCamera(44, ...)` at `distance 6.6`, `y 1.75`, `lookAt y 0.28`; landscape `38` at `5.2`, `y 1.6`, `lookAt y 0.26`.
- [ ] **Step 3: Delete the FOV animation** in `updateCamera`, and delete the in-flight `+2.4` term.
- [ ] **Step 4: Retune bloom** to `new BrightBloom(renderer, 0.5, 0.8)` so only the window card and metal rims pass the threshold.
- [ ] **Step 5: Verify:** `npm run typecheck`, `npm run test`, `node scripts/visual-shots.mjs`, then look at `artifacts/visual-shots/depth-000.png`.

### Task 5: Foreground counter

**Files:**
- Modify: `src/render/environment.ts` (`sync`/`rebuildStatic` path)

**Interfaces:**
- Consumes: the `foreground` bucket from Task 3.

- [ ] **Step 1: Place the foreground slabs** at `x = platform.endX + 2.2`, `z = 2.2`, spaced 14 units, y from 0.9 to 1.5, merged into the `foreground` bucket, and remove slabs more than 30 units behind the player.
- [ ] **Step 2: Add the guard:** hide a slab when its screen box would overlap the casing's box, using the existing `screenBounds` helper.
- [ ] **Step 3: Verify:** `npm run typecheck`, `npm run test`, `node scripts/visual-shots.mjs`, then check that the casing is fully visible in `depth-000.png` and `depth-180.png`.

### Task 6: Depth density with a solvability guard

**Files:**
- Modify: `src/gen/generator.ts` (`pickTemplate`, `append`)
- Modify: `scripts/difficulty-report.mjs` (no change expected; confirm output shape)

**Interfaces:**
- Consumes: `solveTable(from, to)` and `TableSolution.ok` from `src/gen/fairness.ts`.
- Produces: `private hazardWeight(entry: ChunkTemplate, metres: number): number` and `private safeTemplate(room: string, metres: number, lastId: string): ChunkTemplate`.

- [ ] **Step 1: Write the failing test in a scratch file** (not in `src/test/`): generate 5 seeds to 600 m and count tables where `solveTable(prev, current).ok === false`. Expected today: 0 failures and a flat hazard share (33 / 23 / 26 / 33).
- [ ] **Step 2: Add `hazardWeight`:** `entry.weight * (1 + 1.4 * clamp01((metres - 50) / 400))` for hazard templates, `entry.weight * (1 - 0.5 * clamp01((metres - 50) / 400))` for rest tables, unchanged otherwise.
- [ ] **Step 3: Add the guard in `append`:** after the platform is built, if `solveTable(previous, platform).ok` is false, replace the template with `safeTemplate(room, metres, lastTemplateId)`, rebuild the gap, and assert the replacement is solvable. `safeTemplate` returns the first template in the room with `hazard === "none"` and `id !== lastId`, and throws if none exists, so it can never loop.
- [ ] **Step 4: Verify:** `npm run test` (31 of 31, including the long-saw seed 2026 case), then `node scripts/difficulty-report.mjs` — expect hazard share to rise with depth and `bothPct` to stay 0.

### Task 7: Evidence and report

**Files:**
- Modify: `artifacts/kitchen-ledger.md`
- Modify: `docs/superpowers/specs/2026-12-13-glb-visual-rebuild-design.md` (status line only)

- [ ] **Step 1: Run the full gate:** `npm run typecheck && npm run test && npm run build && npm run smoke`.
- [ ] **Step 2: Collect numbers:** `perfAt` at 0/50/120/200 m, `find dist -type f | wc -l`, `du -sh dist`, largest file.
- [ ] **Step 3: Screenshots:** portrait and landscape at 0 and 180 m into `artifacts/visual-shots/`.
- [ ] **Step 4: Write the ledger entry** with the density before/after table, the call count, the bundle size, and anything still unverified (emulator).

## Self-review notes

- Spec coverage: lens (Task 4), HDRI and light (Tasks 1, 4), models (Task 2), draw calls (Tasks 3, 5), foreground (Task 5), density (Task 6), evidence (Task 7).
- No step edits an existing test.
- Names used consistently: `loadKit`, `AssetKit`, `applyKit`, `hazardWeight`, `safeTemplate`, `solveTable`.
