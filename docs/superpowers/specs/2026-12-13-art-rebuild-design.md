# Art rebuild: warm sunlit kitchen diorama

Date: 2026-12-13. Status: approved by the user in chat (full rebuild, style chosen by the builder).

## Intent and why

The game reads as flat and milky: a bright brown wall fills the top of the
frame, the counter, props and pickups sit in one narrow value band, and the
pickups do not announce themselves. The user asked for a full art rebuild with
new kit, bloom, outlines and shaders, and for obstacles to actually get harder.

## Goals

- Clear value bands: bright window light, mid counter, dark floor.
- One reserved hue per meaning: amber/brass for furniture, orange for danger,
  and three saturated colours kept only for pickups.
- Pickups readable at 32 px: distinct silhouette, halo, counter marker.
- Hazards readable: red warning disc, dark edge, motion.
- Difficulty rises with distance: more hazards, more combinations, tighter
  tables, no new physics constants.
- Keep physics and all 31 tests unchanged.
- Keep draw calls at or under 40 and the bundle near 175 KB gzip.

## Non-goals

- New game mechanics, input changes, or new physics.
- Real bloom, depth of field, SSAO or OutlinePass post-processing.

## Constraint that shaped the approach

A three.js EffectComposer + UnrealBloomPass adds roughly 9 KB gzip and at
least 4 draw calls. The bundle was already at 172 KB and the emulator read
43-44 calls before merging. Real bloom would break both limits, so glow is
done with emissive materials and one additive quad batch instead. This is
recorded as a deliberate trade, not as bloom.

## Approaches considered

1. Palette and light only. Cheap, does not fix the empty frame or pickups.
2. Staged readability pass. Relight, reframe, new pickup and hazard
   signposting, difficulty curve. Chosen.
3. Full rebuild with post-processing. Best ceiling, breaks the 40-call and
   bundle budgets on this hardware.

The user picked 3; it was then cut down to 2 plus new kit, because 3 cannot
meet the user's own limits. Reported in chat and in the ledger.

## What was built (builder's calls)

- Lighting: hemisphere cool sky / warm ground at 0.95, warm key 2.9, cool fill
  0.5, fog 13-40, exposure 1.02, environment intensity 0.55.
- Backdrop repainted: cool sage wall with a top-down shade gradient, slash of
  warm light on the cabinets, warmer sky gradient, stronger cloud band.
- Counter: cool shell against warm wood and brass, brass drawer pulls, warm
  under-lip light strip, marble roughness 0.3 for a specular hit.
- Windows: frame baked into the pane texture, one instanced mesh instead of
  two (one draw call saved).
- Pickups: three silhouettes (steam puff, horseshoe magnet, hex shield), own
  emissive material each, plus one additive batch holding the halo, the
  counter marker, hazard warning discs and the floor light pool.
- Camera: lower and closer in portrait, aimed slightly below the counter lip.
- CSS: vignette plus floor fade, so the frame edges fall away.
- HUD: power chip takes a colour class per kind.
- Difficulty: hazard weight ramps with depth, tables shorten with depth,
  a second room obstacle joins the hazard past 150 m, cans speed up, and a
  landing check keeps every table solvable.

## Left to the builder

- Floor and foreground composition is still weak (large empty lower band).
- No real bloom, outlines, DOF or ambient occlusion.
- The player casing has no character detail beyond the current five meshes.

## Round 3 - foreground/floor and bloom (implemented)

Floor and foreground
- Ceramic tile texture: 2x2 tiles per 256 px texture with grout, wear and a
  sheen streak; repeat 216 x 22 so the perspective converges to the counter.
  Roughness 0.28 gives a soft reflected highlight from the window.
- Cabinet fronts read as built furniture: proud panels, shadow gaps, brass
  knobs and a toe kick, all merged into existing material buckets so the draw
  call count does not move.
- Camera sits closer and lower than the first pass so the counter, not the
  floor, is the largest surface in frame.

Bright-pass bloom
- One threshold + quarter-res downsample, one 9-tap disc blur at quarter
  resolution, one composite. Three draw calls total.
- The scene renders into a HalfFloat render target when the device supports
  it, so values above 1.0 survive to the threshold pass. The composite adds
  the blur back and runs `tonemapping_fragment` and `colorspace_fragment`,
  because three skips its own tone mapping when a render target is bound.
- Fallbacks: a software-rasteriser renderer string disables bloom at boot, and
  a p95 frame time above 24 ms after 120 frames disables it at run time. The
  game renders straight to the canvas in both cases.

Reference notes (why this shape)
- Pocket-platformer framing keeps the play surface in the middle third and
  uses the bottom for a lit, detailed floor rather than flat colour; the
  foreground reads as space because of texture scale and light falloff, not
  extra geometry.
- Cheap bloom on mobile is a bright-pass at 1/4 resolution, one separable or
  disc blur, one composite; six-tap-plus cheats and BFECC add cost per pixel
  that this budget does not allow.
