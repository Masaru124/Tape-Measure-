# Visual rebuild with authored 3D assets and an HDRI

Date: 2026-12-13
Status: proposed, awaiting approval

## Intent

The portrait frame looks distorted and flat. The floor fills the bottom third,
the counter is a plain box with a flat colour, and the bloom pass smears the
bright flat wall into a grey haze. The goal is a frame that reads as a real,
lit kitchen: believable shapes, correct lens, soft light, depth from near to
far.

The user picked the full 3D asset route: real models and an HDRI, not more
procedural boxes.

## Why it looks wrong today

1. Lens. Portrait uses a 63 degree vertical field of view from 5.4 units with
   a downward tilt. That stretches the floor tiles hard in the bottom third
   and shows the countertop at a steep, unnatural angle. The FOV also animates,
   so shapes change while the player plays.
2. Forms. Every surface is a box or a plane with a flat colour. There are no
   bevels, no edge highlights, no thickness.
3. Light. Three flat directional lights and no environment map, so nothing
   has a real reflection or a soft gradient. Bloom then adds a haze on top.
4. Cheap glow before authored forms. The graphics skill's first rule is forms,
   then materials, then lighting, then effects. We did the opposite.

## Goals

- Portrait and landscape screenshots that hold up at phone size.
- Real authored models for the surfaces the camera actually sees.
- An HDRI that gives soft, believable light and reflections.
- Keep the game untouched: same physics, same seeds, same tests.
- Stay inside the YouTube Playables limits and under 40 draw calls.

## Non-goals

- No gameplay, scoring, audio or input change.
- No new screens, no shop, no meta.
- No 8k textures, no 4k HDRIs, no normal maps we do not need.
- No generated art service. Blender 4.5 is installed locally and is the
  authoring tool.

## Constraints

Playables limits (official, checked 2026-12-13):

| Limit | Must | Should |
| --- | --- | --- |
| Initial bundle | under 30 MiB | under 15 MiB |
| Total bundle | under 250 MiB | lazy load the rest |
| One file | under 30 MiB | under 512 KiB |
| Files | at most 8000 | |
| Save data | under 3 MiB | under 500 KiB |
| JS heap | under 512 MB | |
| Interactive | | under 5 s |

The 175 KB cap used in earlier rounds was self-imposed and is dropped. The
current build is 685 KB in 6 files, so there is room.

Project constraints that do not change:

- 40 draw calls maximum, 60 fps target on a mid-range phone.
- Physics constants fixed; determinism on seeds 1, 7, 42, 512, 2026.
- Tests are not edited. If a test must change, ask first.
- The play surface stays where the camera aims; nothing new may cover the
  casing, the blade or the anchor.

## Approaches considered

- A. Lens and colour only. Cheap, fixes distortion, leaves it flat.
- B. Authored procedural forms in three.js. Strong, but no real reflections
  and no PBR authoring comfort.
- C. Authored 3D models exported to GLB, plus an HDRI. Chosen by the user.
  Best ceiling, most work, needs care with draw calls.

## Tool choice inside C (researched 2026-12-13)

Four sources were available. Each was tested against this game.

| Tool | What it gives | Test result | Role |
| --- | --- | --- | --- |
| Sculpta (`sculta-3d`) | B-rep modelling in a small DSL, GLB with PBR factors and generated UVs, exact metres, watertight output, zero-GPU preview renders | A 1.9k-face mug exported as a 43 KB GLB in under a second, `WT=ok NM=0`; a 4-view PNG came out with it | Primary authoring tool for counter, splashback, window, shelf, foreground counter and hard-surface props |
| Poly Haven | CC0 HDRIs and PBR textures (138 wood sets, tile, plaster) | API reachable, 1k HDR is 1.6 MB | HDRI and every surface texture |
| Sketchfab | Photoscan and modelled props, token present and the download API answers with GLB links | One CC0 mug GLB is 23.9 MB, mostly textures, and needs decimation plus texture resize before use | Optional, one or two organic props only (plant, cloth), CC0 filter, processed through Blender |
| Blender 4.5 | Import, decimate, bake, texture resize | Installed and working | Processing only, not authoring |

Reasoning: the camera sits 6.6 units away and the props are small on screen, so
photoscan detail is wasted, while Sketchfab files are 500 times heavier than a
Sculpta part. Sculpta gives exact dimensions in metres, which is what the counter
run and the foreground slab need to line up with the play surface, and it is
deterministic, so the assets can be rebuilt from scripts. Poly Haven covers the
things Sculpta does not: light and grain.

Licenses: Poly Haven is CC0. Sketchfab downloads are filtered to CC0. Sculpta is
GPL-3.0 as a build tool; its output geometry is not affected.

## Design

### 1. Lens and camera

- Portrait: 44 degree vertical FOV, camera at 6.6 units, tilt so the counter
  top line stays at the same screen height. Landscape: 38 degrees at 5.2.
- Remove the FOV animation. A fixed lens stops the "breathing" distortion.
- Keep the follow curve, remove the vertical bob from the base position.

### 2. Lighting

- One HDRI environment from Poly Haven, CC0, 1k HDR (`studio_small_03`,
  1.6 MB). It lights every PBR material and gives the metal its reflection.
- One directional key light for a warm window beam and a soft shadow under
  the casing.
- Remove the flat three-light rig. Bloom stays, at a much lower strength, and
  only the window and the metal rim are above the threshold.

### 3. Models, authored in Blender by script

Each export is a single GLB under 300 KB with one PBR material and a 512
texture where a texture helps:

| Model | Use | Target size |
| --- | --- | --- |
| counter-pass | counter run, bevelled edges, thickness, front lip | 120 KB |
| splashback | tiled wall behind the counter | 80 KB |
| window | frame, sill, glass, warm view card | 100 KB |
| shelf-kit | shelf, 3 jars, mug, utensil pot, board | 220 KB |
| foreground-counter | near-camera counter for the bottom of frame | 90 KB |
| prop-kit | toaster, bowl, vent grate, ladle, can | 220 KB |

The HDRI is 1.6 MB, loaded with the first frame. Total added: about 2.4 MB,
which keeps the initial bundle near 3 MB, far inside the 15 MiB target.

### 4. Draw call plan

Models are loaded once and merged by material at load time, then instanced
where they repeat. Budget:

| Bucket | Calls |
| --- | --- |
| floor, backdrop, counter shell, splashback, window, glow | 6 |
| hero: casing 5, blade 2, arc 1, shadow 1, sponge 1 | 10 |
| anchors and clutter, instanced | 8 |
| foreground counter, merged static | 1 |
| pickups, hazards | 4 |
| bloom | 3 |
| headroom | 3 |
| total | 35 to 38 |

If a model would push past 38, its geometry is merged into an existing
material bucket instead of getting its own call.

### 5. Foreground

A near-camera counter at z about +2.2, repeating every 14 units at the same
y as the play surface so it never covers the casing. It scrolls past faster
than the play plane, which is what sells depth. The floor then reads as the
space behind furniture, not a band.

### 6. Depth density, done safely

Hazard share currently sits at 33 / 23 / 26 / 33 percent by 150 m band. The
target is a steady rise with depth.

- Each template gets a depth weight: hazard templates gain weight with
  distance, calm templates lose it.
- After a table is picked and its gap is set, run the existing `solveTable`
  check against the next table. If the table has no clearing hold length,
  replace it with a hazard-free template from the same room and rebuild.
- This keeps the "every table has a clearing length" test true by
  construction, which is exactly what the reverted ramp broke.
- The RNG stream: the guard re-rolls only on failure, and the failure set is
  part of the seed, so runs stay deterministic.

Acceptance: the density report shows hazard share rising with depth, and
tests stay 31 of 31, including the long-saw case at seed 2026.

### 7. Checks

- `npm run typecheck`, `npm run test`, `npm run build`.
- `npm run smoke` (45 checks).
- `node scripts/visual-shots.mjs` at 0 and 180 m, portrait and landscape.
- Draw calls and triangles from `perfAt`; bundle size and file count from
  `dist`.
- `node scripts/difficulty-report.mjs` before and after.

Everything is written to `artifacts/` and logged in
`artifacts/kitchen-ledger.md`.

## Decisions made by the builder (not by the user)

- Blender is the authoring tool, since it is installed and needs no key.
- Poly Haven for the HDRI and any model that fits; the rest is authored.
- Assets live in `public/assets/` and are fetched at start, so they count as
  the initial bundle but stay separate files.
- The 175 KB cap is dropped in favour of the Playables limits.

## Open to the builder

- Exact HDRI choice and exposure.
- How much of the counter run is one long merged mesh against instanced
  repeats.
- Whether the window view is a card texture or a shallow box with a bright
  plane behind the glass.
