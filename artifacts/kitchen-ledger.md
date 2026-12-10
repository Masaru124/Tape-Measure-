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
