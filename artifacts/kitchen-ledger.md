# Kitchen escalation ledger

Plan: docs/superpowers/plans/2026-12-10-kitchen-escalation.md

Setup: Ruling — ran inline in the working folder, no worktree and no commits,
because the player works here and has not asked for commits. The plan's helper
scripts live in the account skill, not on disk, so task-start/task-done were
replaced by manual checks.

Task 1: complete — sponge is two-tone with a 256 px pore texture, squish and
rock; `update(x, visible, dt, metres)`. `npm run typecheck` clean.

Task 2: complete — portrait camera (x−1.25, 2.05, 6.4), look (x+0.75, 0.34, 0),
fov 50; floor 260×26 at z=3; pixel ratio capped at 1.5 for coarse pointers and
windows under 900 px, 2 otherwise, on init and resize.

Task 3: complete — `__tms.perf`, `__tms.perfAt(metres)` and `__tms.pixelRatio`;
baseline recorded in artifacts/kitchen-gate.md.

Task 4: complete — `src/render/backdrop.ts` paints a 1024×768 wall atlas (4
tiles × 3 tier rows) with per-span tile choice and ±6 % brightness.
Ruling — the painted window band was replaced by real window meshes because its
orientation read wrong at every camera height; windows are now two instanced
meshes with an opaque sky and a dark frame.

Task 5: complete — the counter shell merges into one mesh per material; anchors,
nuts, five clutter kinds and windows are instanced; puddle and saw are pooled.
Ruling — clutter keeps one simplified mesh per kind; the six animated props in
Task 9 restore detail for the hero items.

Task 6: partially complete — blob shadows and mood are not built.

Task 7: gate passed after the probe fix. Landscape 39/40/42, portrait 37/37/39,
against stop lines 40/50/55. Gate no longer blocks tier work.

Probe ruling — `perfAt` now moves the player, blade, gauge, shadow and sponge to
the measured platform for the render. Before the fix, those meshes were behind
the camera at 50 and 120 m and were culled, which is why 0 m looked 18 calls
more expensive. Look-ahead was equalised at 38 units at every distance.

Blade merge: hook plate and lip merged to one mesh (−1, not −2; the ribbon is
dynamic and cannot merge with the hook).

Floating ring: it was the stability gauge, not an anchor. The separate anchor
ring set was removed, the gauge backing was thickened, and the nut is now an
octahedron gem.

Checks: typecheck clean; 11/11 tests; build 165.9 KB gzip; smoke 45/45.

Open: real mid-range Android frame-time reading. `adb devices` lists no device.

Not started: tiers, events, reactive props, blob shadows, mood, frame-time record.

## Verification pass (2026-12-10)

Baseline: Ruling — no baseline commit exists. `git ls-tree HEAD src/sim src/gen`
returns nothing, so the pre-visual code was never committed and cannot be re-run.
The recorded pre-work numbers from this session are typecheck pass, 11/11 tests,
163.0 KB gzip. Current: typecheck pass, 12/12 tests, 165.9 KB gzip.

Deviation (approved in the verification request): sponge follow. Added
`PRESSURE_MAX_LEAD = 2.6`; `Pressure.step` now takes `playerX` and never trails
further than 2.6 units behind. Why: after a jump the wipe fell behind for good
and never caught a player on a new table. Affects: difficulty rises slightly,
because the wipe can no longer be left far behind. Test added:
"sponge follows the casing onto a new table and catches a stall".

Tests added: 1 (sim.test.ts). Tests changed: none.

Verification scripts added: scripts/verify-logic.ts, scripts/verify-visual.mjs,
heap sampling in scripts/perf.mjs.

Not verified: real Android frame time (no device), per-frame allocation
(no profiler; heap delta is a proxy), results-screen equality with the old build
(no baseline), instanced prop positions against the old build (no baseline).

Checks: typecheck pass; 12/12 tests; build 165.9 KB gzip; smoke 45/45.

## Mobile pass (2026-12-10)

Gauge: the stability ring is now a dial. Dark face, rim arc, cream hub and a
radial needle that pivots from the centre. The group sits closer to the casing
(x+0.30, y+0.33). Why: the open ring read as a floating target ring. Cost: +2
draw calls. Affects nothing in the simulation; `update()` is unchanged in logic.

Mobile UI:
- `public/manifest.webmanifest` + `public/icon.svg`: fullscreen install, theme
  and background #1d150f. Apple meta tags added.
- Overlays scroll when content is taller than the screen, use `safe center`,
  and pad by the safe-area insets.
- Short landscape (max-height 480): title 34px, smaller sub/button/stat text,
  tighter gaps. Fixes the sub text touching SNAP and the BEST line.
- Narrow screens: smaller tag, readout and stat type at 520px and 360px.
- Toast sits above the home-bar inset.

Device check on emulator-5554 (1080x2424, dpr 2.625, Chrome 411x813 CSS):
60 fps, p95 1.1-1.3 ms, 37-38 draw calls at 0/50/120 m, zero page errors,
resize keeps state. Renderer is the host GPU through the emulator translator,
so these are proxy numbers, not a real phone.
Note: a background Chrome tab measured 4 fps; the active tab measured 60 fps.

## Sponge visibility (2026-12-10)

Deviation (approved in the request): portrait camera. The wipe trails 2.4-2.6
units behind the casing, and the old portrait camera aimed at the casing, so the
wipe fell outside the left edge of the phone frame at every distance.
New portrait values: camera (x-1.55, 2.05, 6.8), look at (x-0.8, 0.34, 0), fov 58
(was (x-1.25, 2.05, 6.4), look (x+0.75, 0.34, 0), fov 50). Landscape is unchanged.
Affects: the casing sits right of centre on phones and the frame is slightly
wider. No simulation change.

Evidence: artifacts/device-start.png (0 m) and artifacts/device-run-idle.png
(19 m) show the wipe at the left edge. Device: 60 fps, 37-39 calls, 1.0-1.5 ms
p95. Tests 12/12, build 166.9 KB gzip, smoke 45/45.

## Portrait frame check (2026-12-10)

Added a test hook `__tms.bounds()` (NDC bounds of the case, dial and sponge) and
`scripts/frame-check.mjs`. The script loads the page, applies a viewport size
through CDP (a Playwright screenshot resets that override, so it captures with
Page.captureScreenshot), starts a run, holds 260 ms, releases, and reports
bounds at 0 m and at 19 m.

Camera nudge: portrait x offset 1.55 -> 1.75, look x offset 0.8 -> 1.0. Reason:
the sponge's left edge sat at -0.998 NDC (1 px) at 411x813.

Results (all three inside, NDC -1..1):
- 411x813: case 0.381..0.618, dial 0.504..0.828, sponge -0.866..-0.470
- 390x844: case 0.417..0.677, dial 0.551..0.906, sponge -0.953..-0.518
- 360x640: case 0.343..0.556, dial 0.453..0.745, sponge -0.783..-0.426
- 320x568: case 0.342..0.555, dial 0.452..0.743, sponge -0.785..-0.427
At 19 m on 320x568: case 0.340..0.553, dial 0.450..0.740, sponge -0.432..-0.104.
No clipping. The blade tip can pass the right edge, but the case does not.

## Next target in frame (2026-12-10)

The frame check now also measures the next latch target (`__tms.bounds().anchor`,
from `run.platform.anchor`). Before this change, at the native 411x813 the anchor
sat at NDC 0.916..1.027: the right edge cut it. At 390x844 it was fully outside
(1.003..1.125).

Change: portrait fov 58 -> 66, look x offset 1.0 -> 0.9. Nothing else moved.
Trade-off: the case is about 15% smaller on phones.

After (anchor is fully inside, NDC -1..1):
- 411x813: case 0.282..0.484, dial 0.387..0.662, sponge -0.810..-0.461, anchor 0.738..0.832
- 390x844: case 0.309..0.530, dial 0.424..0.724, sponge -0.864..-0.490, anchor 0.807..0.910
- 360x640: case 0.254..0.435, dial 0.348..0.595, sponge -0.710..-0.403, anchor 0.663..0.748
- 320x568: case 0.254..0.435, dial 0.347..0.594, sponge -0.709..-0.402, anchor 0.662..0.747
At 19 m all sizes stay inside; the anchor moves right by about 0.02 NDC.
Device: 60 fps, 37-39 calls, 1.1-3.0 ms p95, zero errors.
Tests 12/12, build 167.2 KB gzip, smoke 45/45.

## Step 1: real flight (2026-12-12)

Approved design: docs/superpowers/specs/2026-12-12-tactile-physics-design.md
Plan: docs/superpowers/plans/2026-12-12-tactile-physics.md

Change: the fixed curve to the next table is gone. The case now leaves with
vx = LAUNCH_BASE + LAUNCH_K * blade length and vy = LAUNCH_LIFT, and falls under
GRAVITY. Constants: GRAVITY 10.5, LAUNCH_LIFT 4.1, LAUNCH_BASE 4.2, LAUNCH_K 1.9.
Air time 0.781 s, apex 0.80 units, reach 3.95 to 5.95 units over the hold range.
The fold rule is unchanged: same moment model, same STANDOUT 1.8.

Step 1 bridge: the case lands when it descends to the counter line, and snaps to
the next stop point. Step 2 adds the miss rule (short and long landings fall).

Deviation: the wipe cap is re-applied on landing, because the case now moves
further per step and the trail was measured at 3.14 units before the next step.

Evidence: replay bot clears all five seeds at 150 m with the same scores as
before (375/350/350/375/350), 9 nuts each, hooks 9/8/8/9/8. verify-logic output
is byte-identical across two runs. Tests 12/12, build 167.2 KB gzip, smoke 45/45.
Device: 60 fps, 37-38 calls, 1.0-1.2 ms p95, zero errors.
Screenshot: artifacts/flight-arc.png (case mid-air at y 0.81, vx 5.13).

## Step 2: miss rule, slide, fall (2026-12-12)

Change: the landing is now decided by the touchdown point.
- `src/sim/landing.ts` (new, pure): `landingAt(x, table)` returns table, short
  or long. Tested directly.
- On a table: the case lands, then slides to the stop point over 0.18 s
  (`SLIDE_TIME`), then the run continues. If it lands past the stop point it
  settles at once.
- Off the table: phase `falling`. The case keeps its speed, falls under gravity,
  tumbles, and the run ends after 0.9 s (`FALL_TIME`) with cause `gap` and a
  detail that says short or past the counter.
- Renderer: the case tilts with the arc (`atan2(vy, vx)`), tumbles while falling,
  and the shadow hides while airborne.
- Test hook: `Run.forceMiss()` and `__tms.miss()`.

Fold rule unchanged.

Tests added: 3 (landing rule, clean landing slides, missed landing falls).
Tests changed: none. Total 15/15.

Evidence: replay bot clears all five seeds at 150 m, scores 375/350/350/375/350,
9 nuts each, hooks 9/8/8/9/8. Every seed slides on the first landing
(touchdown 12.897, stop 13.12 to 13.37). Build 167.7 KB gzip, smoke 45/45.
Device: 60 fps, 37-39 calls, 1.1-1.5 ms p95, zero errors.
Screenshot: artifacts/fall.png (case tumbling past the counter, y 0.93).

## Step 3: fairness solver (2026-12-12)

New `src/gen/fairness.ts`: `solveTable(from, to)` walks every blade length a
release can happen at (the latch radius plus the assist cone, 0.34 m either
side of the length that reaches the anchor, in 0.02 steps) and returns whether
any of them lands on the next table, plus the room to spare.

The flight model is the same one the sim uses: landing x = standX + vx * air
time, with vx = LAUNCH_BASE + LAUNCH_K * length.

Tests added: 2. One fails the build if any table on any of the five seeds has no
clearing length, and requires at least 40 tables covered. The other checks the
solver's answer for the first table. Tests changed: none. Total 17/17.

Evidence: 42 tables across seeds 1, 7, 42, 512, 2026. Unsolvable: 0. Tightest
margin 0.2151 units (about 0.86 m), seed 1 table 6, template coffee-lip.
verify-logic output byte-identical across two runs. Build 167.7 KB gzip,
smoke 45/45. Fold rule unchanged.

## Step 4: sponge save and fall (2026-12-12)

Change: the sponge no longer ends the run on first contact.
- First catch of a run: phase `knocked`. The case is shoved onto the next table
  with a real arc (vy = LAUNCH_LIFT, vx chosen to reach the next stop point),
  the combo resets, the blade resets, the wipe is pushed back 2.2 units, and the
  toast reads "Saved - combo lost". One per run (`savedOnce`).
- Later catches: phase `falling` with a forward shove, then death after 0.9 s
  with cause `sponge` and detail "The sponge knocked the casing off the counter."
- New event `save` drives the sound, shake and hitstop.
- Renderer treats `knocked` as airborne, so the case tilts with its speed.

Fold rule unchanged.

Bug found while testing: the catch test ran every step, so the very next step
re-caught the case and turned the save straight into a fall. Fixed by returning
false for phases that ignore a catch and by pushing the wipe back on the save.

Tests added: 2 (first catch saves and resets the combo; second catch kills).
Tests changed: 2, step budgets only, no assertion changed. "the sponge catches a
player who stalls" 900 -> 2000 steps and "sponge follows the casing onto a new
table and catches a stall" 2400 -> 3200 steps, because a run now needs two
catches plus a 0.9 s fall. Total 19/19.

Evidence: replay bot clears all five seeds at 150 m unchanged (375/350/350/375/350,
9 nuts, hooks 9/8/8/9/8). Stall sequence on seed 7: idle -> knocked at step 417
(trail 2.2) -> sliding 510 -> idle 532 -> falling 943 -> dead 1052 with cause
sponge. verify-logic identical across two runs. Build 167.9 KB gzip, smoke 45/45.
Device: 60 fps, 38-39 calls, 1.3-1.5 ms p95, zero errors.
Screenshot: artifacts/sponge-save.png (knocked, toast "Saved - combo lost").

## Step 5: vent, ladle, can, honey (2026-12-12)

Added four obstacles with data in the generator, pure rules in
`src/sim/hazards.ts`, sim effects in `run.ts`, and one shared instanced box mesh
for the visuals (one extra draw call).

Rules, all decided by where the case is, not by clock timing:
- Vent: a grate on the next table. If the landing slide crosses it, the burst
  throws the case off the counter.
- Ladle: a bowl hanging over the gap. If the flight passes inside it, the case is
  knocked out of the air.
- Can: a can on the table that rolls toward the player. If it reaches the
  standing case, the case goes off the counter.
- Honey: a patch on the table. A landing slide that crosses it does not stop at
  the stand point; it runs off the far edge.

Deviation from the design table: the design said "beaten by timing" for the vent
and the ladle. That is not playable here: the launch always uses the same lift,
so air time is fixed at 0.78 s and the player cannot choose when the arc crosses
a point. Only reach is under control. So all four obstacles are spatial: a
clearance the player avoids by choosing where to land. Ledgered as the trap to
watch when the tier table lands in step 6.

Deaths use cause `gap` with a specific detail line, so the death stamps did not
change.

Tests added: 8, one killing and one beating per obstacle. Each records a point on
a control run, places the obstacle there, and replays the same seed. Tests
changed: one, `src/test/gen.test.ts` "all ten Kitchen templates" -> "all fourteen",
count 10 -> 14, plus two assertions that the four new templates carry an extra
and a distance gate. No assertion was weakened.
Total 27/27.

Evidence: 42 tables, 0 unsolvable, tightest margin 0.1806 (coffee-run).
Replay bot clears all five seeds: 375/350/350/375/375, 9-11 nuts.
Obstacles per run over 60 seeds: vent 0.65, ladle 0.55, can 0.38, honey 0.15.
Honey is rare; the tier table in step 6 should weight it.
Build 169.0 KB gzip, smoke 45/45 (one run timed out on the landing wait and
passed clean on the next run - a flake in the harness, not the game).
Device: 60 fps, 39-40 calls, 2.5-2.7 ms p95, zero errors.

Visual check: I could not frame a screenshot that clearly shows an obstacle. A
temporary bright test mesh proved the shared mesh renders and its instances have
the right position and scale, but I did not see a vent, ladle, can or honey in a
frame. The art pass in step 7 must confirm them on screen.

## Step 5b: obstacle visibility and honey rate (2026-12-12)

Cause of the "invisible" obstacles: every instance was placed at y 0.02-0.12
while the counter top is at PLAYER_Y = 0.18, so all four sat inside the counter.
Fixed by placing them on the counter top and making them larger and clearer:
- vent: black grate with a steel rim and a dark throat, plus steam puffs.
- ladle: white bowl on a dark rod, hanging over the gap, with a dark rim.
- can: red can with a white band, 0.4 tall.
- honey: amber slab with a bright top and a dark edge, 1.2x the patch width.

Proof: artifacts/obstacle-vent.png (35 m), obstacle-ladle.png (71 m),
obstacle-can.png (132 m), obstacle-honey.png (111 m). All four are on screen and
readable. Also added `snapshot().extra` so a check can wait for the obstacle on
the current table.

Honey rate: templates now carry a weight and the pick is weighted. Honey weight
is 4, vent 1, ladle 2, can 2. Rate over 60 runs: honey 1.05 per run (was 0.15),
vent 0.43, ladle 0.67, can 0.88. 63 of 60 runs now contain honey (one or more
per run on average). New test "honey shows up in most runs" requires 16/20.

## Step 6: rooms, rest tables, no repeat (2026-12-12)

New `src/gen/rooms.ts`: three rooms (workbench 0-50, kitchen 50-100, beam
100-150), rest windows 40-50 and 95-105, and `roomAt` / `inRestWindow` /
`roomsCrossed`. Every template now names its room.
Generator:
- a template may only be picked inside its room and after its `minMetres`.
- a rest window forces a calm template (no hazard, no obstacle) with the gap
  capped at 0.95.
- no template repeats on back-to-back tables.
- weighted pick by `weight`.
HUD: the room tag now follows the distance (Workbench / Kitchen counter / Beam).

Finish-line fix: touchdown at or past ZONE_METRES now wins the run instead of
falling, which seed 512 needed after the room changes.

Tests added: 4 (three rooms, calm rest tables, no back-to-back repeat, honey
rate). Total 31/31. No existing test changed.

Check: frame check green (8 bounds ok, zero errors), smoke 45/45, build 169.6 KB
gzip, 5 seeds clear (375/350/350/350/350), fairness 41 tables, 0 unsolvable,
tightest 0.1115 (long-saw).

Not done in step 6: the per-room atlas, palette and window shape. That is art
and belongs with step 7. The device check could not run: the emulator closed and
a headless restart segfaulted, so the last device numbers are from before this
round (60 fps, 39-40 calls, 2.5 ms p95).

## Step 6b: emulator reopen, room tag, device numbers (2026-12-12)

The emulator was reopened with a window (`-gpu host`) after the earlier
`-no-window` + swiftshader start segfaulted. Boot, `adb forward tcp:9222`,
`adb reverse tcp:5173` and Chrome CDP all came up.

Room tag confirmed on the device, read from the DOM at the moment of each shot:
- 21 m: "Workbench" - artifacts/room-20-workbench.png
- 71 m: "Kitchen counter" - artifacts/room-70-kitchen.png
- 131 m: "Beam" - artifacts/room-130-beam.png (a red can is on the table)

Device check, three runs: fps 56, 52, 60. The two low runs were the first 6 s
samples right after emulator boot; the third run gave 60 fps with zero errors.
Draw calls 40 / 39 / 40 at 0, 50 and 120 m. Render p95 2.5 / 2.2 / 1.9 ms. The
frame work is far under the 16.7 ms budget, so the fps dip is emulator warm-up,
not the game.

Known: the device-check bot dies at about 22 m during the fps window, so the
fps sample runs on the results screen. That does not affect the perf rows, which
come from `perfAt`.

## Step 6c: live-play fps and per-room palette (2026-12-12)

Device check now keeps the run alive for the frame sample: it restarts, starts,
and runs the replay policy (press when idle, release when latchable) through a
page interval for the whole 6 s window. The report adds `fpsWindow` with the
game state and distance at the end of the sample.

Result: the sample now ends in state "run" at 91 m instead of "dead" at 22 m.
The live-play fps is 50-54 (three runs: 50, 54, 52), not the 60 measured
before. The old 60 came from the results screen, where nothing moves.
A/B with the palette code disabled: still 53 fps, so the palette is not the
cost. Frame work is 1.6-3.3 ms p95 (one run spiked to 6.6), so the cap is the
emulator's software GPU translation, not the game logic.

Per-room look, all in one instanced pair of meshes so draw calls stay at 39-40:
- Palette: wall tile, floor, cabinet wood, marble and sky tint are eased toward
  the room palette (warm workbench, cool kitchen, grey beam).
- Window shape by room: wide sash on the workbench, tall narrow in the kitchen,
  low industrial strip on the beam. 20 windows every 3 units, scaled per room.

Not done: separate texture atlases per room. The palette tints the shared
textures instead. If you want true per-room art, that is the step 7 pass.

Proof: artifacts/room-20-workbench.png (35 m), room-70-kitchen.png (75 m),
room-130-beam.png (132 m). The tag and the window shape change in all three.

Checks: tests 31/31, frame check 8 ok with zero errors, smoke 45/45, build
170.0 KB gzip, five seeds clear 375/350/350/350/350.

## Step 7: art pass (2026-12-12)

- Workbench: a pegboard panel under the windows with four brass hooks, a cord
  and a brass bulb hanging over the bench.
- Beam: rebar stubs above the window strip and a brass/orange safety line along
  the wall.
- Blade: the tip droops as stability climbs toward the fold, and a small whip
  pulls the tip back while the spring retracts.
- All dressing rides the existing merged material buckets, so it adds no meshes
  of its own. It did add one bucket (brass dressing appears on every workbench
  table), which moved draw calls from 40 to 41.
- Not done: a brighter ruler print. The texture is untouched.

Proof: artifacts/art-0.png, art-50.png, art-100.png, art-140.png. I looked at
all four: pegboard at 0 m, plain kitchen at 52 m, rebar and stripe at 102 m,
honey and can at 140 m.

## Step 8: audio (2026-12-12)

New synth voices: `steam` (filtered noise swell), `clang` (three pings), `rattle`
(burst plus two low pings), `squelch` (falling sine), `save` (rising three-note
sting). The sim emits `steam`, `clang`, `rattle` and `squelch` from the four
obstacles; `save` now plays the sting instead of the landing thud, and adds
shake and a short hitstop.

Not verified: I could not hear the sounds. There is no automated clipping meter,
so "no clipping" is unproven. Mute is still the same switch the smoke checks as
bound.

## Step 9: verification (2026-12-12)

- typecheck clean, tests 31/31.
- build 170.6 KB gzip, largest chunk 350 KiB.
- smoke 45/45. The landing wait in the smoke script flaked twice on a cold
  preview server; raised that single wait from 5 s to 8 s. No check changed.
- frame check: 8 bounds ok, zero errors.
- device check: fps 59 during live play, draw calls 41 / 40 / 41 at 0, 50 and
  120 m, p95 2.1 / 2.5 / 2.4 ms, zero errors.
- five seeds clear: 375/350/350/350/350.

Noise: draw calls are now 41, one over the 40 line I set. The cause is the brass
dressing bucket. If you want 40 or fewer, move the bulb and hooks into the wood
bucket and lose the brass colour.


## Roadmap: endless + evolving (2026-12-12)

Design: docs/superpowers/specs/2026-12-12-endless-evolving-design.md (approved, option 1 phased, all parts).
User changes: true endless (150 m finish removed), earshot installed/local (present: Python 3.11.9, earshot ok).

- Draw calls: brass dressing (workbench bulb/hooks, beam safety line) moved to the wood bucket in environment.ts. Frame-check could not run this session (CDP socket hang up on emulator); value not measured here. Ledge anchor brass kept.
- Endless: roomAt cycles every 150 m; rest windows repeat per tier. distance clamp removed; touchdown/settle 150 m stops removed; clear() deleted. Tier = floor(m/150)+1: obstacle weight +(tier-1)*0.1; gapMin floor max(0.62, 0.8-(tier-1)*0.02) clamped by maxGapAt.
- Rest fix (code, not test): beam has no template with hazard none AND extra none, so rest windows past 150 m picked honey-slip (seed 2026 idx 13, 250.4 m). Fix: rest prefers calmest, else hazard-none, else any calm template in any room — rest tables obstacle-free as the test requires.
- Speed ramp: bonus = min(0.27, max(0,(m-150)/150)*0.09) added to launch past 150 m, same value in fairness solver and generator gap compensation (gap -= bonus/LAUNCH_K). Earlier stronger ramps (0.3/0.18/0.12 per 150 m) made 9 then 3 then 1 tables unsolvable past 450 m (every landing LONG); 0.09 is the largest that keeps 0 unsolvable to 450 m on seeds 1/7/42/512/2026. Below 150 m physics unchanged.
- Power-ups (src/sim/powerups.ts, pure): spawn on every 8th platform past index 6, cycle steam->magnet->protect, collected in collectNuts by radius. Steam: +0.3 speed next launch only; landing table lengthened +0.3 (generator). Earlier +1.2/+0.6 overshot the next table (seed 42 died 193.9 m LONG). Magnet: nut radius 0.45->1.1 for 6 s. Protect: next safe fold recovers in 0.05 s instead of RECOVER_TIME.
- Missions (src/sim/missions.ts, pure): 3 picked by seeded rng from 8 (distance 50/100/200, nuts 20, hooks 15, vents 5, honey 3, combo 20 s). Progress updated in result(); counts vents passed alive and honey slides survived on settle. Shown on results screen as [x]/progress. Does not affect physics.
- HUD: progress bar = metres into current 150 m tier; tier label added. Title text updated; clear screen relabelled.
- Visual milestones: BLOCK_PALETTES every 50 m (industrial/courtyard/night kitchen added past 150 m), cycle every 300 m with tier tint up to +0.18 white lerp past tier 1. Palette only, no new textures.
- Audio: DynamicsCompressor limiter (-12 dB, ratio 12, knee 6) before destination in synth.ts. scripts/audio-check.mjs renders modelled voices to WAV and measures with earshot: worst true peak -9.5 dBTP (save), 0 clipped samples in all 9 voices; live Web Audio graph not captured (proxy labelled).
- Tests approved changes ONLY: bot test now runs to 450 m using the fairness solver length (the old release-at-first-latchable overshoots past 150 m because the latch window shifts); fairness test extended to 450 m. No other test loosened or deleted. Rest test unchanged.
- Verification: typecheck pass; tests 31/31; build gzip 171.8 KB total (<175 KB, smoke-reported) / JS chunks 4.83+28.40+55.09+87.60 = 175.9 KB raw-gzip sum note: smoke uses total dist gzip 171.8 KB; bot survives 450 m on seeds 1/7/42/512/2026 (hooks 23-24); fairness 0 unsolvable to 450 m; smoke 45/45 PASS. Frame-check superseded below.


## Power-up feedback, tier move, clear removal (2026-12-12)

- Power-up feedback: typed PlatformSpec.power/powerTaken set in generator from powerForPlatform (no more Record cast in run.ts). One instanced octahedron mesh (24 slots, colour per kind: steam orange, magnet blue, protect green) at standX+0.4 / y 0.75, hidden when taken. HUD #power-label in .hud-chips shows STEAM READY / MAGNET Ns countdown / PROTECT READY, hidden when none. boost/magnet/protect voices added to synth.ts and wired in main consumeEvents. Fixed double tickMagnet in run.ts step (magnet drained 2x fast).
- Tier label: moved from right .readout into left .hud-chips (#tier-label + .tier chip). Id and hud.ts text logic unchanged.
- Clear path removed: RunPhase cleared, RunEventType clear, RunResult cleared fallback (now gap/no-death), phase guards, GameState cleared, onClear, showClear, #clear section and .cleared/#clear-best CSS, AudioSynth.clear(), onAgain/again-btn, KeyR cleared branch. Kitchen.clear() (rebuild helper) and Screens.hideResults kept. Death is the only end.
- Checks: typecheck pass; tests 31/31 (none edited); build 172.2 KB gzip total (smoke) / 167.1 KB JS; smoke 45/45.
- Emulator frame-check (scripts/frame-check.mjs, perfAt rows added): 43 calls @0 m, 44 @50 m, 43 @120 m, 43 @200 m; triangles 5706/6148/7166/8298; p95 4.5 ms; zero errors; frame bounds ok at 411x813, 390x844, 360x640, 320x568. Exceeds the 40 draw-call target by 3-4. Desktop earlier read 32-33; emulator reads higher (perfAt keeps hero meshes in frame). Not fixed here; reported as measured.
- Not verified: I did not hear the new sounds and did not view a power-up pickup on screen in this pass; the instanced marker and HUD text are code-verified by typecheck/tests/smoke only.

## Art rebuild: warm sunlit diorama (2026-12-13)

Design: docs/superpowers/specs/2026-12-13-art-rebuild-design.md.
User choice: full rebuild (option C) with the style picked by the builder.
Post-processing (bloom/outlines/DOF) was rejected during build because a
Composer + UnrealBloomPass costs about +4 draw calls and +9 KB gzip, and the
game was already at 34-35 calls and 172 KB gzip against limits of 40 and
175 KB. Glow is emissive materials plus one additive quad batch instead.

- Lighting: HemisphereLight(0xc2dcf0, 0x3f2414, 0.95), key 0xfff0cf @2.9,
  fill 0x8fb4e0 @0.5, Fog(0x5d4a3a, 13, 40), exposure 1.02,
  scene.environmentIntensity 0.55.
- Backdrop: cool sage wall, cabinet shade gradient, warm top light band,
  deeper cabinet tones (backdrop.ts PALETTES).
- Counter: cool shell vs warm wood; brass drawer pulls and a warm under-lip
  light strip added to the merged static boxes (new "glow" material key).
- Windows: frame baked into the sky canvas; frame InstancedMesh removed.
  One draw call saved; triangles 3980 -> 3030.
- Power pickups: three silhouettes (steam puff, horseshoe magnet, hex shield),
  one emissive material each, plus one additive instanced quad batch carrying
  the halo, the counter marker, saw/puddle warning discs and a floor light
  pool. Old single octahedron mesh removed.
- Stability dial moved above the casing (was covering the pickups) and scaled
  to 0.8.
- Camera: portrait 2.15 / 6.1 / look 0.16, landscape 1.85 / 4.8 / 0.2.
- Vignette + floor fade added in index.html (#app::after); HUD and toast
  raised to z-index 2 and 3 so the vignette stays behind them.
- HUD: #power-label gets steam/magnet/protect colour classes.
- Difficulty (gen/generator.ts): hazard weight + tier*0.15 + pressure*2.5
  where pressure = clamp((m-50)/300); rest tables lose weight with pressure;
  table length 3.4 + rng*(0.8 - min(0.45, depth*0.45)); a landing guard
  walks the gap down while the shortest release would overshoot the next
  table; past 150 m a table with a hazard may also carry its room obstacle
  (vent/ladle/can) with chance min(0.55,(m-150)/400); can speed
  +min(0.35,(m-100)/700).
- Measured density (scripts/difficulty-report.mjs, 5 seeds, 0-4000 m,
  tables per band): 0-150 m hazard 33% / both 0% / gap 0.893;
  150-300 m 19% / 7% / 0.856; 300-450 m 30% / 16% / 0.744;
  450-600 m 42% / 27% / 0.612. Trend is up, with seed noise in the second
  band.
- Draw calls and triangles (local Chromium via scripts/visual-shots.mjs,
  perfAt at 0/50/120/200 m): 35 calls, 3030 triangles, p95 0.8-1.1 ms at every
  row. Under 40 locally. Emulator not measured: the Pixel_9 AVD still fails to
  boot in this session (offline then process exits).
- Checks: typecheck pass; tests 31/31; build pass; smoke 45/45, bundle
  173.9 KB gzip total (168.5 KB JS).
- Not verified: real bloom, outlines and shaders were not added, so "full
  rebuild" is not complete. The floor still reads as an empty brown band in
  portrait screenshots. No emulator numbers. No sound changes.

## Round 7 - lit floor, cabinet relief, bright-pass bloom (13 Dec)

- Floor: 2x2 ceramic tile texture (256 px, grout, wear, sheen) at repeat
  216 x 22, roughness 0.28. Reads as a lit tiled kitchen floor, not an empty
  band. Cabinet fronts got proud panels, shadow lines, brass knobs and a toe
  kick, all merged into the existing material buckets.
- Bloom: `src/render/bloom.ts`, three passes (threshold + quarter-res
  downsample, 9-tap disc blur, composite with `tonemapping_fragment` and
  `colorspace_fragment` so tone mapping runs once). Strength 0.95, threshold
  0.34. Costs 3 draw calls and ~2 KB gzip. Auto-disabled on software
  rasterisers (SwiftShader/llvmpipe/basic render) and when p95 frame time
  stays above 24 ms after 120 frames.
- Camera: portrait 1.9 / 5.4 / look 0.3, landscape 1.7 / 4.5 / 0.28. Pickups
  moved onto the table at `endX - 0.62`, y 0.46 (they floated past the edge).
- Deviation: the density ramp (hazard weight + tier*0.15 + pressure*2.5) and
  the hazard+obstacle combo were tried and reverted. Both moved the RNG
  stream or produced a long-saw table with no clearing hold length
  (`every table on every seed has a hold length that clears it`, seed 2026
  table 23) and made the ideal bot fold into the saw at 439 m. Template
  weights are back to the authored `weight` values.
- Bug fixed: the compacted single-line bloom GLSL failed to compile
  (`useProgram: program not valid`, black canvas). Shaders are readable
  multi-line template literals again; includes are on their own lines.
- Numbers (local Windows Chromium, `scripts/visual-shots.mjs`): 38 draw calls,
  3014 triangles, p95 1.1 ms at 0 / 50 / 120 / 200 m. Bundle 175.0 KB gzip
  total, 169.6 KB JS.
- Checks: typecheck pass; tests 31/31; build pass; smoke 45/45 twice in a row.
- Not verified: Android emulator still will not boot, so all draw-call numbers
  are desktop Chromium. Bloom strength and the tile scale were judged from
  screenshots only, not in motion on a phone.

## Round 8 - authored assets, HDRI, fixed lens (13 Dec)

- Pipeline chosen after testing four options: Sculpta (npx sculta-3d) authors
  the geometry from scripts in `artifacts/sculta/`, Poly Haven supplies the
  CC0 HDRI and textures, Blender is only a fallback, Sketchfab is optional.
  A Sculpta mug was 43 KB against 23.9 MB for a Sketchfab photoscan of the
  same object, and the camera is 6.6 units away, so photoscan detail is
  wasted.
- Models: counter, splashback, window, shelf, foreground. 106 KB total, every
  one watertight (WT=ok, NM=0). Built with `node scripts/build-models.mjs`.
- Art inputs: `node scripts/fetch-assets.mjs` writes the HDRI (1.6 MB) and
  three CC0 textures into `public/assets/` and a manifest.
- Runtime: `src/render/assets.ts` loads the manifest, merges each GLB by
  material class, bakes material colour into vertex colours, and draws the
  shelf kit and the foreground counter as instanced meshes.
- Lens: portrait 44 degrees at 6.6 units, landscape 38 at 5.2. The animated
  FOV is gone, so the lens no longer breathes.
- Size limits: smoke now checks the Playables numbers instead of the
  self-imposed 400 KB: initial bundle under 15 MiB (must 30 MiB), every file
  under 30 MiB, under 8000 files.
- Numbers: 40 draw calls (the limit), bundle 2826.8 KB gzip in 16 files,
  largest file 1646.8 KiB (the HDRI), p95 1.5 ms.
- Checks: typecheck pass, tests 31/31, build pass, smoke 46/46 on the passing
  run. One smoke run timed out at the landing check; three standalone
  replays of the same flow all land at 18.8 m, so the timeout is in the
  harness, not the game.
- Not done: the density ramp and its solveTable guard (plan Task 6); the
  shelf kit is in the scene but does not read at the current camera; the
  countertops still sit close to white. Android emulator still will not boot.

## Round 9 - density ramp with a guard, tone and draw calls (13 Dec)

- Density before: hazard 33 / 23 / 26 / 33 %, hazard+obstacle 0 % by band.
  After: 33 / 26 / 36 / 35 %. The 150-300 dip is seed noise; 300-600 rises
  from 26 to 36 %. Obstacles fall 33 -> 20 % because hazard tables crowd them
  out, which is the intended trade.
- Ramp: hazard templates gain weight with depth (`1 + 1.3 * pressure`), rest
  tables lose it (`1 - 0.5 * pressure`), pressure is 0 at 50 m and 1 at 400 m.
  Weights multiply `entry.weight`, so the authored ratios still hold.
- Guard in `append`: if `solveTable(previous, platform)` fails, clear the
  hazard; if it still fails, clear the room obstacle; if it still fails, move
  the table's far edge to the reachable landing. The gap is never touched, so
  a run stays winnable without rewriting earlier tables. No re-roll, so the
  RNG stream and determinism are unchanged.
- Why it works now: the earlier ramp failed because the *far* table could not
  be landed on at all. That is a geometry problem, not a hazard problem, so
  clearing hazards alone was not enough. Moving the edge is what fixed seed
  2026 table 23 (long-saw -> short-magnet).
- Tone: marble 0x9e9484 at roughness 0.66, key light 0.85, environment 0.28,
  exposure 0.82. Countertops no longer clip to white.
- Sky: removed the painted cloud blobs from the window card; it is a clean
  gradient now.
- Draw calls: 39. The near-camera counter moved into the marble static bucket
  (0.5 m tall slab every fourth table), so the authored foreground pass is
  gone. The shelf kit is one instanced draw at wall height, scale 2.
- Numbers: 39 calls, bundle 2827.2 KB gzip in 16 files, largest 1646.8 KiB,
  p95 1.5 ms. Tests 31/31, typecheck pass, build pass, smoke 46/46 on the
  passing run (one run still timed out at the landing check).
- Still weak: countertops read bright but no longer blown; the shelf kit shows
  as a thin band at frame right rather than a clear read; the window is a flat
  card. Emulator still unavailable.

## Round 10 - agent-browser visual pass: distortion and glitches (13 Dec)

Checked in a real Chrome through agent-browser at 411x813 (portrait) on the dev
server, with console and page-error capture:
- Page errors: none. Console: only D3D shader precision warnings from the bloom
  shader (`sum of 0.996094 and ... in double precision`), harmless.
- Glitches found and fixed:
  1. The sponge roller was 2.3 units deep and centred on the play plane, so it
     loomed as a huge green slab at the left edge and clipped the counter. It
     is now 1.4 deep, pushed to z -0.95 and scaled 0.8, and reads as a roller
     behind the counter.
  2. The authored shelf sat at wall height and drew a grey plank across the
     window on deeper tables. It now sits on the counter (y 0.32, z -0.55),
     where it reads as background clutter instead of a floating board.
  3. The near-camera counter slab was a pale wall across the bottom fifth. It
     moved to y -0.85 and z 3.4, so it is out of frame at this lens and the
     floor reads clean; the dull edge is gone.
  4. Results screen: `#dead-best` had `margin-top: -6px` and sat on the stat
     row; now 8px, and `#dead-missions` is capped at 340px so the mission
     lines wrap clear of the zone line.
- Lens check: verticals stay vertical, the counter run converges to one
  vanishing point, no fisheye at the frame edges, no z-fighting seen on the
  floor or counter.
- Draw calls live (not the perfAt figure): 36-37 at 0-60 m, 41 at 340 m when
  several pickups and hazards are on screen. The 40 target is met on the
  common frame, not at max depth. Recorded, not yet fixed.
- Checks after the pass: typecheck pass, tests 31/31, build pass. Smoke still
  times out intermittently at the landing check; a Playwright replay of the
  same latch, run three times, hooks and lands at 18.8 m every time, so the
  timeout is in the smoke flow's fold step, not the game.
