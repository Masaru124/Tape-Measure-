# Visual audit and fix plan (13 Dec 2026)

Evidence: `artifacts/audit/*.png` taken in Chrome through agent-browser at
411x813, title screen plus play at 0, 60, 180 and 340 m. No page errors.

## What the screenshots show

| # | Symptom in the frame | Cause found in the code |
|---|---|---|
| 1 | Windows hang in a flat grey-green void; the upper wall is empty colour. | `buildStaticRoom` adds a 0.62 m backsplash and nothing above it. `layoutWindows` puts panes at y 1.45, z -1.96 with no wall behind them. |
| 2 | Big brown pane covers the window at 0 m; a grey board floats at 60 m. | Room dressing (pegboard at y 1.12, hanging rail at y 2.0, beam struts at y 2.02) sits at wall depth in front of the panes, on top of nothing. |
| 3 | Window count and height change between 0, 60 and 180 m. | Panes are laid out on a free 3 m ladder from x -4 and their scale comes from the room, so they do not line up with the counters. |
| 4 | Countertops are flat cream, no marble grain; the top blooms to white. | `mergeBoxes` writes UV 0..1 on every face of every box, so one texture tile is stretched across a 4 m counter and a 3 cm knob alike. The emissive light strip under the lip (2.4) then blows the top out. |
| 5 | Sponge floats above the counter with a shadow gap. | The sponge group has no resting y; its base sits at the play plane instead of the counter surface. |
| 6 | Floor has a white specular smear. | Floor roughness 0.28 with a strong key light. |
| 7 | Title screen has two dark blocks top left and right, and one white bar. | Same wall and UV causes as 1 and 4, seen from the title camera. |

## Fix, in order

1. **Wall above the backsplash.** Add a tile box per platform, 2.6 m tall, behind
   the counters. It merges into the existing `tile` bucket, so no draw call.
2. **Metre UVs.** `mergeBoxes` writes UVs scaled by the face size in metres.
   Set a per-metre repeat on marble, tile and wood so the grain reads at the
   counter scale.
3. **Windows on the wall.** Panes move to z -1.44, y 2.0, and the row starts at
   the run start, so they sit above the dressing and behind it in depth order.
4. **Dressing clears the glass.** Pegboard drops to y 0.95 and gets a shorter
   panel; the hanging rail stays, now in front of a real wall.
5. **Stop the white bloom.** Light strip emissive 2.4 -> 1.2, floor roughness
   0.28 -> 0.45.
6. **Sponge rests on the counter.** Set the group y to the counter surface.

## Checks

- typecheck, 31 tests, build, smoke.
- Screenshots at the same four depths plus the title, compared against
  `artifacts/audit/`.
- Draw calls must stay at 36-37 typical (wall adds none) and peak under 42.

## Result after the fixes

Applied in `src/render/environment.ts`:
- One continuous tiled wall (merged into the tile bucket, no draw call) across
  the whole run at z -1.56, 2.6 m tall.
- `mergeBoxes` writes metre-sized UVs; marble, tile and wood repeat every 2 m.
- Windows at y 1.98, z -1.44, 0.62 scale, so they sit in the wall, above the
  wall cabinets and inside the frame.
- Pegboard lowered and shortened to clear the glass.
- Palette marble values darkened from near-white to mid stone, which is what
  `lerpPalette` actually writes into the material every frame; the earlier
  material edits did nothing.
- Light strip emissive 2.4 -> 0.7, floor roughness 0.28 -> 0.45.

Screenshots: `artifacts/audit/00-*` (before) and `artifacts/audit/60-*`
(after).

Still open, in priority order:
1. Draw calls 45 at depth (was 37). Over the 40 target; the wall and the
   extra visible clutter both add to it. Needs a batching pass.
2. Wall cabinets are still flat maroon slabs with no frame or shadow.
3. Title screen sits low and dim, with a bright band at the top left.
4. Smoke still times out at the landing check (pre-existing; a precise
   Playwright replay hooks 3/3).
