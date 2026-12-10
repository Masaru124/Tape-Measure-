# Kitchen escalation: lived-in, toy-scaled, readable

Date: 2026-12-10
Status: approved with conditions; conditions folded in below

## Intent

The kitchen must feel more alive the further the player gets. It starts as a quiet
morning, becomes a breakfast rush, then chaos, and the room itself changes — not
only the gap and the numbers. The world stays procedural, cheap, and readable:
anchors, hazards and the sponge are always the highest-contrast things on screen.

Chosen by the player: **approach C — layered parallax scenery at the back,
physical props at the front.** Far scenery is painted into a few scrolling canvas
layers. Static props are instanced. Only six near props are separate animated
meshes. Tier data stays in a pure module.

## Goals

- At 0 m, 50 m and 120 m the room is visibly different in mood, prop count and
  events.
- The top half of the portrait view is furnished; the bottom quarter shows floor,
  not flat backdrop; the player is visibly larger.
- The sponge reads as a threat at normal play distance on a phone.
- Every visual event is telegraphed about 1 s before it lands, with a cue that
  works with sound off.
- 60 fps on a mid-range Android, no per-frame allocation, no network.

## Non-goals

- No garage biome, no garage teaser. The run still clears at 150 m.
- No new gameplay rules, hazards or scoring. The sim's rules do not change.
- No new lights. Three lights stay; Tier 3 only modulates the existing key light.
- No external assets, fonts, images or models.
- Title screen, results overlay, ruler blade and the sponge *idea* stay.

## Anti-goals

- Dressing that competes with the play line for contrast.
- A tier change that pops, or that depends on a shader recompile.
- Frame time bought by removing the readable parts (hazards, anchors, sponge).
- Scenery built until the draw-call gate is discovered too late: the gate comes
  before the tiers, not after them.

## Constraints (inherited, unchanged)

- `src/sim/` and `src/gen/` stay pure TypeScript: no Three.js, DOM, audio, render,
  UI or platform imports.
- Procedural assets only; zero network requests; relative paths.
- Total build under 400 KB gzip; every file under 512 KiB.
- Pause/resume freezes everything; audio follows YouTube mute; no orientation lock.
- No per-frame allocation: no `new`, no array literals, no closures in the update
  path. Pools for particles, sprites and events.

## Added conditions (from approval)

1. The draw-call estimate is itemised in section 10 before any tier work.
2. The gate stops if any reading is within 5 calls of its ceiling, that is
   measured ≥ ceiling − 5.
3. Sky and far wall stay opaque. Blending is limited to three materials.
4. Pixel ratio is capped by device class, on init and on resize.
5. Frame time is recorded at 0 / 50 / 120 m, not only draw calls.
6. Painted layers stay lower-contrast than anchors, hazards and the sponge.
7. Tiling textures are varied so repetition is not obvious.

## Current state (measured)

- `ZONE_METRES = 150`; the run clears at 150 m. Tiers fit inside one run.
- Room: one 260 × 9 tile wall at z = −1.5, one floor plane 260 × 9 centred at
  z = −1.2 (so it ends at z ≈ 3.3), 58 instanced cabinets, 2 props per platform.
- Portrait camera: `(x − 1.4, 2.4, 8.8)`, look `(x + 0.9, 0.3, 0)`, fov 52. The
  floor edge at z ≈ 3.3 is the empty bottom quarter; the 9 m wall is the empty top.
- Sponge: one 0.34 × 0.56 × 1.7 box, one dark green texture, no motion beyond x.
- Steam: one pooled sprite per mug or puddle, opacity ≤ 0.16.
- Pixel ratio is capped at 2 today.
- Draw calls are not measured yet. The per-platform group is roughly 20 calls
  (counter boxes, door seams, props, anchor, nuts, hazard) and about 11 platforms
  stay alive (x − 15 to x + 38). Merging and instancing are how the ceiling is
  held, so the gate in step 7 is real.

## Approaches considered

| | What it is | Trade-off |
| --- | --- | --- |
| A. Data-first, layered room | Pure tier module drives three flat parallax layers; dressing is baked canvas scenery | Cheapest; every prop is flat and reacts to nothing |
| B. Physical set dressing | Shelves, window, pans, lamp and clutter are real geometry at depth; tiers add and remove them | Most alive; ~20 calls per platform makes the 45–60 target hard |
| C. Hybrid (chosen) | Painted parallax layers for the far room; instanced static props; six animated near props | Cheap fill for the empty half; depth is painted, so far items cannot sway or react |

**Chosen: C.** It gives the empty half a furnished, layered room for five draw
calls, keeps every repeated prop in one instanced call per kind, and spends the
separate-mesh budget where the player can see it: six near props that can squish,
pop and rattle.

**150 m hand-off:** the run still clears at 150 m. Tier data lives in a pure
module with thresholds as constants, so removing the clear and continuing into a
garage later is a small change.

## Design

### 1. Tier model (pure)

New file `src/gen/tiers.ts`:

```ts
export const TIER_STARTS = [0, 40, 90] as const; // metres
export const TIER_BLEND = 10;                    // metres, symmetric

export type Weights = readonly [number, number, number];

export function tierWeights(metres: number): Weights;   // sums to 1

export type DressLayer = "counter" | "near" | "floor";
export interface DressSpec {
  kind: DressKind;      // static prop kinds plus the six animated kinds
  layer: DressLayer;
  x: number; y: number; z: number;
  scale: number; rotation: number;
  animated: boolean;    // true for the six separate meshes
}
export function dressingFor(index: number, seed: number, weights: Weights): readonly DressSpec[];

export type EventKind = "toast" | "kettle" | "lid" | "drip" | "lampFlicker";
export interface EventSpec { kind: EventKind; x: number; delay: number; }
export function eventsFor(index: number, seed: number, weights: Weights): readonly EventSpec[];
```

Rules for this module:

- Weights are sampled **once, when a platform is created**, and frozen on the
  platform. Live mood uses its own continuous weights. A prop cannot appear or
  vanish mid-screen during a blend.
- `tierWeights` is a smooth ramp per tier: full weight inside a tier, linear
  cross-fade across `TIER_BLEND`. Weights always sum to 1, never go negative, and
  are continuous at 39.9 / 40 / 40.1 (property test).
- Same `(index, seed, weights)` returns the same dressing and events. No `Math.random`.
- Density is capped per 10 m of counter. The live window is ~50 m (x − 12 to
  x + 38), so the 8 / 14 / 20 visible cap means 1.6 / 2.8 / 4 decorative props
  per 10 m. The generator enforces the cap from platform length; a platform
  carries 0–2 items.
- Event rate is capped per metre of travel at 1 / 3 / 5 per minute. At ~4.5 m/s
  that is one event per 270 / 90 / 54 m, so most platforms carry none and none
  carries two.
- Coordinates are in world units; the renderer only instantiates them. No Three,
  no DOM.

### 2. Room composition: painted back, physical front

**Back scenery: four planes, five draw calls.** No alpha on the sky or the far
wall. One plane scrolls its texture; the rest hold still.

| Plane | z | Scroll | Content | Alpha |
| --- | --- | --- | --- | --- |
| Far wall | −2.45 | 0.65 | upper cabinets, clock, wall, dark window reveals | none, opaque |
| Window band | −2.44 | 0.45 | sky gradient, clouds, mullions, sill highlights | none, opaque |
| Mid room | −1.75 | 0.85 | tiled wall, open shelves, jars, plates, pan rail, spice rack | alphaTest 0.5 |
| Backsplash | −1.485 | 1.0 (existing) | the 0.62 m tile strip behind the counter | none, opaque |

- **Built form (2026-12-10):** the far wall and window band are one alpha-tested
  wall with a cut-out band; the sky is the scrolling cloud strip behind it. That
  is three planes plus the lamp, and every sky pixel is opaque.
- **The existing 260 × 9 wall plane and the 58 upper cabinet instances are
  removed.** They sit in front of the layers (z = −1.5 and −1.19) and would hide
  them. The tiled wall and upper cabinets are painted instead. This frees four
  calls (wall, cabinets, handles, light strip).
- The mid room is the only cut-out layer. Its window and shelf openings show the
  window band and far wall. `alphaTest` is a discard, not blending, so the
  blending limit holds.
- Render order: far wall, window band, mid room, backsplash at `renderOrder`
  −4 / −3 / −2 / −1, `depthWrite: false` on the three painted planes.
- **Units:** one world unit is 4 game metres (`METRES_PER_UNIT = 4`). The 150 m
  run is about 45 world units; a 120 m reading is about 30 units along the
  counter. All layer numbers below are world units.
- The planes are 192 units long, centred on x = 96, so they cover the run plus
  its 38-unit look-ahead. Only the window band's `offset.x` moves
  (0.45 × camera x / 8).
- **Tiling variation:** each layer texture is a 1024 × 384 atlas: four 256 px
  tiles across, three tier rows down. The plane is split into 24 spans of 8
  units; span k uses atlas tile `(k * 3 + 1) % 4`, so no two neighbouring spans
  share a tile. Per-span vertex-colour jitter of ±6 % breaks the grid further.
  One texture and one call per plane.
- **Tier change without blending:** the atlas holds all three tiers as rows.
  Each span's row is chosen by comparing a stable per-span threshold with the
  live weight; spans switch a few at a time as the blend rises. No opacity, no
  cross-fade planes, so the blended-material limit holds. A span that has
  switched keeps its row until the next tier change.
- The wall lamp is a single glow sprite at z = −2.0, at fixed world x every 30 m;
  the nearest one ahead flickers in Tier 3. It is not painted, so it cannot slide
  against a scrolling layer. One call, one of the three blended materials.
- Palette guard: layers use value 0.35–0.7 and saturation ≤ 0.35. No brass, gold
  or hazard red. The sponge stays the only large dark mass; anchors and hazards
  stay the only saturated marks.

**Front: instanced static props, six animated meshes.**

- Instanced static props: three `InstancedMesh` sets only, two prop kinds per
  atlas (board/bowl, jar/plate, tin/utensil), capacity 24 each, matrices written
  only on platform build or removal, per-instance colour jitter from the seed.
  Three calls for all static clutter.
- The six animated near props: mug, toaster, kettle, pot with lid, jar, pan. One
  merged mesh within one atlas each, so one call each, six calls. They sit on
  platforms at least 8 m apart inside the live window, at most one per platform,
  and never within 2.5 m of an anchor or hazard. They are the only props that
  move, squish, pop, rattle or react.
- Anchor hardware is instanced: one set per kind (screw, magnet, ledge), three
  calls. Rings are instanced into one set (already counted in the three).
- Counter shell: all static counter boxes across the live range merge into one
  geometry per material (marble, wood, dark), rebuilt only when a platform is
  added or removed. Three calls total, not three per platform.
- Hazards are pooled and relocated to the nearest hazard: one puddle mesh, one
  saw group. Two calls.
- Steam, froth and drips are one pooled `THREE.Points` cloud (max 120 points, one
  soft texture, one `ShaderMaterial` compiled once). One call, and the existing
  per-mug sprites move into it. Nut halos use the same cloud, so nuts need one
  instanced torus set.
- Foreground run: floor extended to z = 12, plus one low foreground strip at
  z ≈ 1.8 with its top at y = −0.30, so it frames the bottom of portrait without
  covering the play line or the sponge.

### 3. Sponge (readability first)

- Size 0.55 × 0.62 × 2.3, two-tone: yellow-green cellulose base, darker green
  abrasive pad, one 256 px pore texture with a second darker pass. Two calls; the
  wet line is painted into the texture.
- Wet sheen: roughness 0.55.
- Motion: a 0.4 s squish cycle tied to its advance (scale y 0.92–1.06, z ±2 %),
  and a small rock on the roll axis. No spring simulation.
- Froth: up to 24 points in the particle cloud, only in T3, dead after 1.2 s.
- Contrast: foreground ends below y = −0.3 and no painted plane is nearer than
  z = −1.485, so the sponge is never covered.

### 4. Camera and portrait (step 2)

- Portrait run camera: `(x − 1.25, 2.05, 6.4)`, look `(x + 0.75, 0.34, 0)`,
  fov 50. This raises the player's screen size by roughly a third and moves the
  floor edge out of frame.
- Extend the floor plane to z = 12 on all aspects (one plane, no extra call), so
  no backdrop shows at any aspect ratio or window height.
- Title camera keeps its slow drift; adjust only if the new room exposes its edge.

### 5. Mood by distance

- Three palettes: cool morning (fog `#cfd9e0`, key `#ffe9c9` at 2.0), warm rush
  (`#e2c49b`, key `#ffd79a` at 2.3), chaos (`#b98a63`, key `#ffc98a` at 2.1 with a
  0.4 Hz flicker).
- Fog colour and key colour/intensity lerp by the live tier weights every frame
  from preallocated `THREE.Color` objects. No allocation.
- Background stays the existing fixed gradient; with the floor extended it is
  barely visible. Mood comes from fog, key light and the painted planes; no
  runtime canvas uploads after load.

### 6. Events and telegraphing

| Event | Tier | Telegraph (1 s, works with sound off) | Payoff |
| --- | --- | --- | --- |
| Toast pop | 2, 3 | lever sinks, slot glow warms | toast rises on a spring, crumbs puff |
| Kettle whistle | 2, 3 | spout steam thickens, lid lifts a hair | steam burst, whistle sound if unmuted |
| Pot lid rattle | 3 | lid lifts and settles 3 times, steam leaks | lid hops, clang |
| Shelf drip | 3 | bead grows on the shelf lip | drop falls, floor splash |
| Lamp flicker | 3 | glow warms twice before the dim | 0.4 Hz flicker, light pool dims |

- Events are visual only. They never add a hazard, block a jump or change scoring.
- Events attach to one of the six animated props, or to the lamp glow. A platform
  with no animated prop carries no event, so the two budgets stay tied.
- Cue starts when the event is 4.5 m ahead (≈ 1 s at play speed), clamped to a
  0.6 s minimum. Distance-based, so slow players still see it.
- One event per platform at most. Meshes are preallocated on platform build and
  pooled on removal.

### 7. Blob shadows

- One `InstancedMesh` of quads with the existing soft radial texture, max 64
  instances, one material, normal blend, opacity ≤ 0.4. This is the third
  blended material.
- Matrices are written only when a platform is built or removed. The player keeps
  its current shadow mesh.
- Shadows sit 0.004 above their surface: counter top y = 0.004, floor y = −0.616.
  Scale follows the prop footprint; opacity follows tier (0.3 / 0.35 / 0.4).

### 8. Reactive props

- Only the six animated near props react. Instanced props do not.
- A blade tip within 0.35 m, or a latch landing within 0.6 m, gives a 0.25 s
  damped wobble (decay 8/s, angle ≤ 6°) to the nearest one or two of the six.
- The signal is a fixed 8-slot ring buffer fed by the existing latch/hit events in
  `main.ts`; reused each frame, no allocation.
- The toaster pops early if the blade passes it in T2/T3, with a shortened
  telegraph.

### 9. Rendering limits

- **Pixel ratio:** `min(devicePixelRatio, coarsePointer || innerWidth < 900 ? 1.5 : 2)`.
  Applied on init and on resize, including the existing resize handler.
- **Blending:** exactly three blended materials — lamp glow, particle cloud,
  player shadow. Everything else is opaque or alphaTest.
- The painted planes use `MeshBasicMaterial` with vertex colours; no lights, no
  shadow maps, no post-processing.

### 10. Draw-call estimate (itemised) and gate

| Item | Calls | Fixed? |
| --- | --- | --- |
| Far wall plane | 1 | fixed |
| Window band plane | 1 | fixed |
| Mid room plane (alphaTest) | 1 | fixed |
| Backsplash | 1 | fixed |
| Lamp glow sprite | 1 | fixed |
| Instanced clutter, 3 atlases | 3 | grows 1 / 2 / 3 |
| Animated near props, 1 mesh each | 6 | 2 / 4 / 6 |
| Counter shell, merged, 3 materials | 3 | fixed |
| Anchor sets, 3 instanced | 3 | fixed |
| Nut torus, 1 instanced | 1 | fixed |
| Hazards, pooled puddle + saw | 2 | fixed |
| Particle Points cloud | 1 | fixed |
| Sponge base + pad | 2 | fixed |
| Player, blade, arc, shadow (not in scope) | 18 | fixed |
| **Total at Tier 3** | **44** | |

Tier 1 totals about 37, Tier 2 about 40. The player and blade are the largest
block and are not in this pass.

**Gate (before tier work).** A dev readout exposes `renderer.info.render.calls`,
`triangles` and a 95th-percentile frame time under `?test=1`.

- Readings at 0 m, 50 m and 120 m, each compared with its ceiling.
- **Stop if any reading is within 5 calls of its ceiling:** T1 ≥ 40, T2 ≥ 50,
  T3 ≥ 55. Report the numbers and stop before tiers.
- Tier 1 is the tightest case: its estimate of ~37 leaves 3 calls of headroom
  against the 40 stop line.
- If a reading fails, the trims in order are: particles, events, then props (cut
  from six animated toward four), then texture variants. Hazards, anchors and the
  sponge are never cut.
- Step 3 reads the old baseline for comparison only; step 7 is the gate.

### 11. Frame-time recording

- The readout reports p95 frame time over a 10 s window at the current point.
- Record on a mid-range Android at 0 m, 50 m and 120 m, at portrait and
  landscape, and write the numbers into `CLAUDE.md` with the device name.
- There is no Android device attached to this workspace. If none is supplied, the
  recorded numbers are the desktop reading and a 4× CPU-throttled Chrome reading,
  both labelled as proxies. A real device run stays open until the player does it.
- Budget: 12 ms p95. Do not claim 60 fps from a desktop proxy.

## Files

| File | Change |
| --- | --- |
| `src/gen/tiers.ts` | new: weights, dressing, events (pure) |
| `src/gen/generator.ts` | attach `dressing` and `events` per platform from `tiers.ts` |
| `src/render/environment.ts` | plane stack, instanced clutter and anchors, merged counter, blob shadows, mood |
| `src/render/backdrop.ts` | new: tiling atlas textures per tier, span UVs, scroll |
| `src/render/sponge.ts` | two-tone geometry, squish, froth |
| `src/render/ambience.ts` | new: event runner, telegraphs, reactive impulses |
| `src/render/particles.ts` | new: one Points cloud for steam, froth, drips, nut halos |
| `src/main.ts` | portrait camera, floor extension, layer scroll, pixel ratio, test readout |
| `src/test/gen.test.ts` | tier weights, determinism, caps, purity |
| `scripts/smoke.mjs` | portrait floor, draw-call ceiling, blended-material count, telegraph |

## Order of work

1. **Sponge redesign.**
2. **Camera framing, floor extension, pixel-ratio cap.**
3. Baseline draw-call and frame-time readout at 0 / 50 / 120 m (information only).
4. Plane stack with tiling atlases, span UVs and scroll.
5. Instanced clutter, instanced anchors, globally merged counter shell.
6. Blob shadows and mood shift.
7. **Gate: calls and frame time at 0 / 50 / 120 m, stop within 5 calls of the ceiling.**
8. Tier 1 and Tier 2 dressing and events, with telegraphs.
9. Tier 3 dressing and events.
10. Reactive props (the six).
11. Final frame-time gate; trim in the stated order; record the numbers.

## Verification

- Unit: weights sum to 1 and are continuous; dressing and events deterministic per
  seed; prop and event caps respected; `src/gen/tiers.ts` imports no render/UI.
- Typecheck, sim/gen tests, build (size limits), smoke 45 checks plus new ones:
  - calls under the per-tier stop line at 120 m;
  - at most 3 blended materials;
  - at 390 × 844, the bottom 12 % band has no pixel equal to the background
    colour within 6/255, proving the floor covers the frame;
  - a scripted run records that each event cue starts at least 0.6 s before its
    payoff; fail if any payoff has no cue;
  - the painted band (top 40 % of the screen) has max saturation ≤ 0.45, below
    the anchors and hazards.
- Screenshots at 0 / 50 / 120 m, landscape and portrait, with a live frame-time
  reading.
- Pause, mute and resize re-checked; zero external requests.

## Left to the builder

- The painted content of each layer, as long as the palette band, tier counts,
  tile size and span rule hold.
- Which six prop kinds get the animated meshes if one kind does not fit the art.
- Merged geometry and atlas layout for each animated prop.
- Placement jitter inside the 3–8 m spacing rule.
- Whether the foreground strip is one merged mesh or part of the floor.
