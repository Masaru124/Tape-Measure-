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
