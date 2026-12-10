# Kitchen Escalation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the Kitchen change with distance — quiet morning, breakfast rush, chaos — with painted parallax scenery, instanced props and six reactive near props, without breaking readability or the frame budget.

**Architecture:** Four painted planes behind the counter replace the flat wall and 58 cabinets. Static clutter and anchors become instanced meshes; the counter shell merges into three global meshes. One pooled Points cloud carries all particles. A pure `src/gen/tiers.ts` maps distance to frozen tier weights, dressing and events; a render-side `Ambience` runs telegraphs and reactions.

**Tech Stack:** TypeScript, Three.js 0.186, Vite, node:test, Playwright smoke script.

**Spec:** `docs/superpowers/specs/2026-12-10-kitchen-escalation-design.md`

## Global Constraints

- `src/sim/` and `src/gen/` are pure TypeScript: no Three.js, DOM, audio, render, UI or platform imports.
- Procedural assets only. Zero network requests. Relative paths.
- Total build under 400 KB gzip; every file under 512 KiB.
- No per-frame allocation in update paths: no `new`, no array literals, no closures.
- Pause/resume freezes everything; audio follows YouTube mute; no orientation lock.
- Pixel ratio: `min(devicePixelRatio, coarsePointer || innerWidth < 900 ? 1.5 : 2)`.
- At most three blended materials: lamp glow, particle cloud, player shadow.
- Draw-call stop lines: T1 ≥ 40, T2 ≥ 50, T3 ≥ 55 measured → stop and report.
- Palette: painted planes value 0.35–0.7, saturation ≤ 0.35. The sponge is the only large dark mass.
- Do not commit unless the player asks. Commit steps below are conditional.

## Review Focus

1. **Exact tier boundaries** at 39.9 / 40 / 40.1 and 89.9 / 90 / 90.1 m: weights must sum to 1, stay non-negative, and change no prop mid-screen.
2. **Extreme aspects** (320 × 900, 1600 × 500, 900 × 500): the floor must cover the frame and the player must stay framed.
3. **Pause or mute during an event:** particles, lamp flicker and telegraphs must freeze with the game, not run on.
4. **Device pixel ratio 3 with a coarse pointer:** ratio caps to 1.5, and the HUD stays sharp because it is DOM.
5. **Resize or tab hide mid-blend:** layer cross-fade planes and texture atlases must not be reallocated or left stacked.

---

### Task 1: Sponge redesign

**Files:**
- Modify: `src/render/sponge.ts`
- Modify: `src/main.ts` (sponge update call)
- Verify: screenshot at 120 m

**Interfaces:**
- Produces: `Sponge.update(x: number, visible: boolean, dt: number, metres: number): void`
- Produces: `Sponge.group: THREE.Group` (unchanged)

- [ ] **Step 1: Build the two-tone sponge**

In `src/render/sponge.ts`, replace the single box with a 0.55 × 0.62 × 2.3 base box (yellow-green) and a 0.55 × 0.12 × 2.3 abrasive pad on top (darker green). One 256 px pore texture, drawn twice with different shades, on both. Roughness 0.55. Keep one material per part: two draw calls.

- [ ] **Step 2: Add the squish and rock**

In `update`, drive `scale.y` with `1 + Math.sin(elapsedSquish * Math.PI * 2 / 0.4) * 0.07` and `rotation.z` with a 0.6 rad/s rock of ±0.04 rad. Advance `elapsedSquish` by `dt` only while visible and the game is running.

- [ ] **Step 3: Update the call site**

In `main.ts` `syncVisuals`, call `this.sponge.update(run.pressure.x, this.state === "run", dt, run.distance)`.

- [ ] **Step 4: Verify**

Run: `npm run typecheck`
Expected: no errors.

- [ ] **Step 5: Screenshot**

Run the dev server, open `?test=1`, start a run, force death at ~120 m, save `artifacts/sponge-120.png`. Confirm the pad reads as a separate tone and the base is not a flat slab.

---

### Task 2: Camera framing, floor and pixel ratio

**Files:**
- Modify: `src/main.ts` (`snapCamera`, `updateCamera`, `onResize`, constructor)
- Modify: `src/render/environment.ts` (floor plane)
- Verify: portrait screenshot

**Interfaces:**
- Produces: `pixelRatioCap(): number` module function in `main.ts`

- [ ] **Step 1: Portrait framing**

In `snapCamera` and `updateCamera`, set portrait to position `(x − 1.25, 2.05, 6.4)`, look `(x + 0.75, 0.34, 0)`, fov 50. Leave landscape at its current values.

- [ ] **Step 2: Extend the floor**

In `environment.ts` `buildStaticRoom`, make the floor `new THREE.PlaneGeometry(260, 24)` at `z = 2.0`, so it reaches z = 14. Keep one mesh, one call.

- [ ] **Step 3: Cap pixel ratio**

Add `function pixelRatioCap(): number { const coarse = window.matchMedia("(pointer: coarse)").matches; return Math.min(window.devicePixelRatio || 1, coarse || window.innerWidth < 900 ? 1.5 : 2); }` and use it in both `setPixelRatio` calls (constructor and `onResize`).

- [ ] **Step 4: Verify**

Run: `npm run typecheck`
Expected: no errors.

- [ ] **Step 5: Screenshot**

At 390 × 844, screenshot the run view. Check the bottom quarter is floor, not backdrop, and the player is larger than in `artifacts/07-mobile.png`.

---

### Task 3: Perf readout and baseline

**Files:**
- Modify: `src/main.ts` (`__tms` hooks, frame timing)
- Create: `artifacts/kitchen-gate.md`

**Interfaces:**
- Produces: `window.__tms.perf(): { calls: number; triangles: number; p95Ms: number }`
- Produces: `window.__tms.perfAt(metres: number): { calls: number; triangles: number; p95Ms: number }`

- [ ] **Step 1: Accumulate frame times**

Keep a fixed 240-sample ring buffer of frame deltas in ms. Compute p95 on demand by copying into a reused array and sorting that copy; no allocation per frame.

- [ ] **Step 2: Expose the readout**

Add `perf` returning `this.renderer.info.render.calls`, `.triangles` and the p95. Add `perfAt(metres)`: find the platform whose `metres` is nearest, ensure the level to its `endX`, set the camera to `standX − 1.25` on x, call `renderer.render`, then read the same values and restore the camera. One world unit is 4 game metres, so never convert by using the raw x value.

- [ ] **Step 3: Verify the hook works**

Run: `npm run typecheck && npm run smoke`
Expected: typecheck clean, smoke still 45/45.

- [ ] **Step 4: Record the baseline**

Start the dev server, read `perfAt(0)`, `perfAt(50)`, `perfAt(120)`, and write the three rows into `artifacts/kitchen-gate.md` under "Baseline (before rebuild)". This is information only.

---

### Task 4: Painted plane stack

**Files:**
- Create: `src/render/backdrop.ts`
- Modify: `src/render/environment.ts` (remove wall, cabinets, handles, light strip)
- Modify: `src/main.ts` (create and update the backdrop)

**Interfaces:**
- Produces: `createBackdrop(scene: THREE.Scene): Backdrop`
- Produces: `Backdrop.update(cameraX: number, weights: Weights, dt: number): void`
- Produces: `Backdrop.setWeights(weights: Weights): void`

- [ ] **Step 1: Draw the atlases**

In `backdrop.ts`, draw three 1024 × 384 atlases: four 256 px tiles across, three tier rows down, for far wall (opaque), window band (opaque) and mid room (alphaTest). Palette per the spec: value 0.35–0.7, saturation ≤ 0.35, no brass, gold or hazard red.

- [ ] **Step 2: Build the planes**

Three `PlaneGeometry(192, 9)` meshes at z −2.45, −2.44, −1.75, centred on x = 96; keep the existing backsplash. `renderOrder` −4 / −3 / −2. `depthWrite: false` on the painted three. Split each into 24 spans of 8 units with per-span UVs into tile `(k * 3 + 1) % 4`, plus ±6 % vertex-colour brightness jitter.

- [ ] **Step 3: Scroll the window band**

`update` sets `windowBand.material.map.offset.x = (cameraX * 0.45) / 8`. Do not scroll the far wall or mid room.

- [ ] **Step 4: Change tiers by row, not by opacity**

The atlas holds all three tiers as rows. Each span picks its row by comparing a stable per-span threshold with the live weight, so spans switch a few at a time. No opacity and no second plane, which keeps the blended-material limit at three. Do not add a cross-fade plane.

- [ ] **Step 5: Remove the old shell**

Delete the 260 × 9 wall, the 58 cabinet instances, the 58 handles and the light strip from `environment.ts`. Keep the backsplash.

- [ ] **Step 6: Verify**

Run: `npm run typecheck && npm run build`
Expected: clean typecheck; build prints sizes under 400 KB gzip.

- [ ] **Step 7: Screenshot**

At 390 × 844, screenshot the top half. Check the wall is furnished, no repeat is obvious across 25 m spans, and no layer covers the play line.

---

### Task 5: Instancing and merged counter

**Files:**
- Modify: `src/render/environment.ts`
- Modify: `src/main.ts` (rebuild hook on platform add/remove)

**Interfaces:**
- Produces: `Kitchen.rebuildStatic(platforms: readonly PlatformSpec[]): void`
- Produces: `Kitchen.setClutter(specs: readonly ClutterSpec[]): void`
- Produces: `interface ClutterSpec { kind: string; x: number; y: number; z: number; scale: number; rotation: number }` in `environment.ts`
- Consumes: existing `PropSpec[]` from each platform; Task 9 maps `DressSpec` to `ClutterSpec`

- [ ] **Step 1: Merge the counter shell**

Use `mergeGeometries` from `three/examples/jsm/utils/BufferGeometryUtils.js` to merge all static counter boxes across the live range into one geometry per material (marble, wood, dark). Rebuild only when a platform is added or removed; dispose the previous geometry.

- [ ] **Step 2: Instance the anchors**

Replace per-platform anchor mounts with three `InstancedMesh` sets (screw, magnet, ledge) and one instanced ring set. Write matrices on rebuild.

- [ ] **Step 3: Instance the clutter**

Three `InstancedMesh` sets with capacity 24, two prop kinds per atlas (board/bowl, jar/plate, tin/utensil), per-instance colour jitter from the run seed. Write matrices on rebuild.

- [ ] **Step 4: Pool the hazards**

One puddle mesh and one saw group, moved to the nearest hazard on each platform change.

- [ ] **Step 5: Verify**

Run: `npm run typecheck`
Expected: no errors.

- [ ] **Step 6: Measure**

Read `perfAt(0)`, `perfAt(50)`, `perfAt(120)`. Write the rows into `artifacts/kitchen-gate.md` under "After rebuild". Do not start tiers.

---

### Task 6: Blob shadows and mood

**Files:**
- Modify: `src/render/environment.ts`
- Modify: `src/main.ts` (weights plumbing)

**Interfaces:**
- Consumes: `Weights` from `src/gen/tiers.ts`
- Produces: `Kitchen.setWeights(weights: Weights): void`

- [ ] **Step 1: Shadow instances**

One `InstancedMesh` of quads, 64 capacity, existing soft texture, opacity ≤ 0.4, matrices written on rebuild. Counter shadows at y = 0.004, floor at −0.616.

- [ ] **Step 2: Mood lerp**

Preallocate three `THREE.Color` pairs for fog and key. `setWeights` lerps fog colour, key colour and key intensity. No allocation, no `setHSL`.

- [ ] **Step 3: Verify**

Run: `npm run typecheck`
Expected: no errors.

- [ ] **Step 4: Screenshot**

Screenshots at 0 m and 120 m. Check mood differs and props look grounded.

---

### Task 7: Draw-call gate (STOP POINT)

**Files:**
- Modify: `artifacts/kitchen-gate.md`

- [ ] **Step 1: Measure**

With the dev server on `?test=1`, read `perf` at 0 m, 50 m and 120 m, twice each, and keep the higher value.

- [ ] **Step 2: Compare against the stop lines**

T1 ≥ 40, T2 ≥ 50, T3 ≥ 55 → fail. Record calls, triangles and p95 beside each target.

- [ ] **Step 3: Report and stop**

Write the table into `artifacts/kitchen-gate.md` and tell the player the three numbers against their targets. **If any reading is within 5 calls of its ceiling, stop before Tier work and wait for a decision.** Do not trim by guesswork.

- [ ] **Step 4: Continue only if all readings pass**

If all three pass, go to Task 8.

---

### Task 8: Tier data (pure)

**Files:**
- Create: `src/gen/tiers.ts`
- Modify: `src/gen/types.ts` (add `dressing`, `events` to `PlatformSpec`)
- Modify: `src/gen/generator.ts`
- Test: `src/test/gen.test.ts`

**Interfaces:**
- Produces: `tierWeights(metres: number): Weights`
- Produces: `dressingFor(index: number, seed: number, weights: Weights): readonly DressSpec[]`
- Produces: `eventsFor(index: number, seed: number, weights: Weights): readonly EventSpec[]`
- Produces: `DressSpec`, `EventSpec`, `Weights`, `DressKind`, `EventKind`

- [ ] **Step 1: Write the failing tests**

In `src/test/gen.test.ts`:

```ts
test("tier weights sum to one and stay non-negative", () => {
  for (let m = 0; m <= 150; m += 0.1) {
    const w = tierWeights(m);
    assert.ok(Math.abs(w[0] + w[1] + w[2] - 1) < 1e-6, `sum at ${m}`);
    assert.ok(w.every((v) => v >= 0 && v <= 1), `range at ${m}`);
  }
});
test("tier weights are continuous at 40 and 90 m", () => {
  for (const edge of [40, 90]) {
    const a = tierWeights(edge - 0.01);
    const b = tierWeights(edge + 0.01);
    for (let i = 0; i < 3; i++) assert.ok(Math.abs(a[i] - b[i]) < 0.02);
  }
});
test("tier dressing and events are deterministic", () => {
  assert.deepEqual(dressingFor(7, 42, tierWeights(100)), dressingFor(7, 42, tierWeights(100)));
  assert.deepEqual(eventsFor(7, 42, tierWeights(100)), eventsFor(7, 42, tierWeights(100)));
});
test("dressing respects the per-platform cap", () => {
  for (let i = 0; i < 200; i++) assert.ok(dressingFor(i, 9, tierWeights(150)).length <= 2);
});
test("tiers module stays pure", () => {
  const src = readFileSync("src/gen/tiers.ts", "utf8");
  assert.ok(!/three|document|window|Audio|performance/.test(src));
});
```

- [ ] **Step 2: Run to fail**

Run: `npm run test:gen`
Expected: FAIL with `tierWeights is not exported`.

- [ ] **Step 3: Implement `tiers.ts`**

Thresholds `[0, 40, 90]`, blend 10 m, smooth ramps, `mulberry32` from `src/core/rng.ts`. Freeze weights per index by seeding from `(seed, index)`. Density 1.6 / 2.8 / 4 per 10 m; events 1 / 3 / 5 per minute at 4.5 m/s.

- [ ] **Step 4: Attach to the platform**

In `generator.append`, after the platform exists, set `dressing` and `events` from the frozen weights.

- [ ] **Step 5: Run to pass**

Run: `npm run test:gen && npm run typecheck`
Expected: PASS, clean.

---

### Task 9: Ambience, Tier 1 and Tier 2

**Files:**
- Create: `src/render/ambience.ts`
- Create: `src/render/particles.ts`
- Modify: `src/render/environment.ts` (six animated props)
- Modify: `src/main.ts`

**Interfaces:**
- Produces: `class ParticleField { constructor(scene: THREE.Scene, capacity: number); spawn(x: number, y: number, z: number, life: number, size: number, tint: number): void; update(dt: number): void }`
- Produces: `class Ambience { update(dt: number, playerX: number, speed: number): void; telegraphing(): boolean }`
- Consumes: `EventSpec` per platform

- [ ] **Step 1: Particle cloud**

One `THREE.Points` with a 120-point pool, one soft texture, one `ShaderMaterial`, buffers written in place. `spawn` reuses the oldest dead point.

- [ ] **Step 2: Six animated props**

In `environment.ts`, build mug, toaster, kettle, pot with lid, jar and pan as one merged mesh with one atlas each. Place at most one per platform, ≥ 8 m apart, ≥ 2.5 m from any anchor or hazard.

- [ ] **Step 3: Run events**

`Ambience` walks platforms within 6 m ahead, starts a cue at 4.5 m (min 0.6 s), and plays the payoff at 0. Toast from the toaster, kettle from the kettle. Freeze on pause.

- [ ] **Step 4: Verify**

Run: `npm run typecheck && npm run smoke`
Expected: both pass.

---

### Task 10: Tier 3

**Files:**
- Modify: `src/render/ambience.ts`
- Modify: `src/render/backdrop.ts` (amber tier)
- Modify: `src/render/sponge.ts` (froth)

- [ ] **Step 1: Chaos events**

Add lid rattle, shelf drip and lamp flicker on the same telegraph contract. Lamp glow is the only blended sprite; the key light flickers at 0.4 Hz.

- [ ] **Step 2: Froth**

In T3 only, spawn up to 24 points behind the sponge, 1.2 s life, reuse the cloud.

- [ ] **Step 3: Verify**

Run: `npm run typecheck`
Expected: no errors.

---

### Task 11: Reactive props, smoke checks, final gate

**Files:**
- Modify: `src/render/ambience.ts`
- Modify: `scripts/smoke.mjs`
- Modify: `CLAUDE.md`

- [ ] **Step 1: Reactive impulses**

Add an 8-slot ring buffer fed by latch and hit events. A tip within 0.35 m or a latch within 0.6 m wobbles the nearest one or two animated props: 0.25 s, decay 8/s, ≤ 6°.

- [ ] **Step 2: Smoke checks**

Add to `scripts/smoke.mjs`:

```js
const perf = await page.evaluate(() => window.__tms.perfAt(120));
check("draw calls under the third-tier stop line", perf.calls < 55, `calls ${perf.calls}`);
const blend = await page.evaluate(() => window.__tms.blendedMaterials());
check("at most three blended materials", blend <= 3, `blended ${blend}`);
const band = await page.evaluate(() => window.__tms.paintedBandSaturation());
check("painted band stays below the anchors", band <= 0.45, `sat ${band}`);
const pr = await page.evaluate(() => window.__tms.pixelRatio());
check("pixel ratio is capped", pr <= 2, `ratio ${pr}`);
```

- [ ] **Step 3: Hooks**

Expose `blendedMaterials`, `paintedBandSaturation` and `pixelRatio` from `main.ts`. Saturation reads the top 40 % of the canvas and returns the max HSV saturation.

- [ ] **Step 4: Final gate**

Measure calls, triangles and p95 at 0 / 50 / 120 m. Write the rows and the trims taken into `artifacts/kitchen-gate.md`. If a reading is still within 5 calls of its ceiling, cut particles, then events, then props, and measure again.

- [ ] **Step 5: Frame time**

Record p95 on desktop and on a 4× CPU-throttled Chrome profile at 0 / 50 / 120 m. Label both as proxies. Note in `CLAUDE.md` that the mid-range Android reading is still open.

- [ ] **Step 6: Update the project log**

Add the layer stack, the three blended materials, the gate numbers and the open Android check to `CLAUDE.md`.

- [ ] **Step 7: Full check**

Run: `npm run typecheck && npm run test && npm run build && npm run smoke`
Expected: typecheck clean; 11+ tests pass; build under 400 KB gzip; smoke passes all checks.

---

## Notes for the executor

- Task 7 is a hard stop. Do not start Task 8 if a reading fails.
- Task 5 depends on `DressSpec`; until Task 8 lands, use the existing `PropSpec` internally and rename at the boundary.
- Do not add lights, post-processing, shadow maps or external assets.
- If a painted layer hides the play line, lower its content, not its contrast.
