# Tape Measure Snap: Endless and Evolving — Design

Date: 2026-12-12. Status: approved by user (option 1 phased build, all roadmap parts),
with two changes: (a) true endless — the 150 m finish is removed, not kept as a milestone;
(b) earshot must be installed and used; if missing, install it in a local venv.
Earshot is present on this machine (`earshot ok`, Python 3.11.9), so no install is needed.

## Intent and why

Subway Surfers and Temple Run keep players coming back with one loop: run farther,
get faster, see new places, chase small goals, retry fast. Tape Measure Snap today
stops at 150 m. This project makes it endless and evolving while keeping what is
special: one input (hold/release), a real folding-blade model, honest physics, and
deterministic seeds.

## Goals

1. True endless generation past 150 m. No finish line. Death is the only end.
2. Progressive difficulty: tiered gaps and obstacle frequency, speed ramp after 150 m.
3. Three power-ups (steam boost, magnet, blade protect) as pick-ups on tables.
4. A mission system: 3 active missions, tracked in the run, shown on results.
5. Visual evolution every 50 m: new palettes by distance block, past 150 m.
6. Audio: master-bus limiter; every synth voice measured with earshot (peak, LUFS).
7. Quick win: draw calls 41 → 40 by moving brass dressing into the wood bucket.

## Non-goals

- No social features, leaderboard, accounts, or network code (future phase).
- No new physics library, no new input, no mouse/keyboard-only controls.
- No new textures or models; visual change is palette and dressing only.
- No change to the fold rule: STANDOUT 1.8, moment model, GRAVITY 10.5,
  LAUNCH_LIFT 4.1, LAUNCH_BASE/K below 150 m stay as they are.

## Constraints

- Existing tests are not edited, deleted, skipped, or loosened, except the two
  approved changes below. Every deviation goes in `artifacts/kitchen-ledger.md`.
- Bundle stays under 175 KB gzip (now 170.6 KB). Sim/gen purity test must pass:
  no three, DOM, audio, platform, or UI imports in `src/sim` or `src/gen`.
- 60 fps target on the emulator; draw calls ≤ 40 at the checked distances.
- Deterministic: seeds 1, 7, 42, 512, 2026 must replay identically.

## Approved test changes (only these two)

1. `ideal bot clears the Kitchen` (gen.test.ts): the game no longer clears.
   New expectation: the ideal bot runs to at least 450 m without dying and
   scores hooks. Same seeds, stronger distance demand, not loosened.
2. `every table on every seed has a hold length that clears it` (sim.test.ts):
   the stop at ZONE_METRES (150) extends to 450 m, to prove the speed ramp
   tables are still solvable. The solver gains the distance-based launch bonus.

Note: `ZONE_METRES = 150` stays as the tier length and the old HUD yardstick,
but it no longer ends a run. If a constant rename is cleaner, keep the name and
document it, to limit churn.

## Approaches considered

A. **Phased safe build, all parts (chosen).** Endless core first, then speed ramp,
then power-ups, missions, visuals, audio. Each phase ends with typecheck, tests,
build size, bot, fairness, and draw-call checks. Below 150 m physics is unchanged,
so old behaviours hold while the new parts are added.

B. **Full roadmap in one pass.** Rejected: the speed ramp from 0 m breaks the
fairness solver assumptions, and one big change cannot be isolated when a seed dies.

C. **Minimal endless only.** Rejected by user: missions and power-ups are required.

## Design parts

### 1. Quick win: draw calls 41 → 40

In `src/render/environment.ts`, workbench dressing (bulb, hooks) and the beam
safety line move from the `brass` merged bucket to the `wood` bucket. The ledge
anchor brass stays (it is the `anchorGeometry` ledge path, a different bucket).
Expected: merged buckets drop by one visible material group at 0 m. Verify with
the frame check `perfAt(0/50/120)` before and after.

### 2. Endless rooms and tiers (src/gen/, src/sim/run.ts)

- `rooms.ts`: `roomAt(metres)` cycles by `metres % 150`: 0–50 workbench,
  50–100 kitchen, 100–150 beam, repeat. Rest windows repeat per tier:
  `[40,50]` and `[95,105]` metres within each 150 m tier (plus the tier offset).
- `run.ts`: remove the distance cap at ZONE_METRES in `updateDistance`; remove
  the `cleared` finish in `touchdown`/`settle` (keep the phase type for compat,
  or remove cleanly — builder's call, document in ledger). Death ends the run.
- `generator.ts`: tier = floor(metres/150)+1. Template filter uses a tier gap
  floor `gapMin = max(0.62, 0.8 - tier*0.02)` in place of the per-template
  `gapMin <= maxGap` test, but generation still clamps every gap to `maxGapAt`,
  so solvability cannot regress. Obstacle templates (extra != none) get weight
  `+ tier*0.1` in the weighted pick. No back-to-back repeat stays.
- HUD progress: show metres into the current tier and the tier number, e.g.
  `12 m · Tier 2`. The DOM change is small (index.html + hud.ts).

### 3. Speed ramp after 150 m (src/sim/, src/gen/fairness.ts)

- Launch base becomes distance-based: bonus = min(0.9, max(0, (metres-150)/150) * 0.3)
  units/s, added in `launch()` only. Below 150 m the bonus is 0, so all current
  trajectories and tests are untouched.
- `fairness.ts`: `horizontalSpeed(length, metres)` and `landingX` take the same
  bonus; `solveTable` passes `from.metres`. Re-prove all tables to 450 m.
- Steam boost (below) is a separate one-jump bonus, applied after the ramp bonus;
  the solver does not need it because a boosted jump is optional, not required.
  Label this in the ledger: required path stays provable without power-ups.

### 4. Power-ups (src/sim/powerups.ts, new; pure)

Pick-ups spawn on platforms past set distances (builder: every ~8th table past
40 m, cycling steam → magnet → protect, deterministic from the generator seeded
rng — spawn data lives in PlatformSpec so renderer and tests share it).

- `steam`: next launch gets +1.2 units/s horizontal speed for that one flight.
  Emits `steam` already; add `boost` event for sound/text. One jump only.
- `magnet`: for 6 s, nuts within 1.1 units are collected (radius check in
  `collectNuts` widens; nut meshes do not move in sim, radius only — labelled).
- `protect`: next fold that would recover or die is avoided: the blade recovers
  instantly (`recoverT = 0` path) and protect is consumed. One use.

Each power-up has a snapshot field (`power: "steam"|"magnet"|"protect"|"none"`,
plus magnet timer), a renderer tint/flash, and a synth voice (steam boost reuses
`steam()` plus a riser ping; magnet a soft ping; protect a clack). HUD shows the
active power-up name. Effects are pure functions on Run state; timers tick in step().

### 5. Missions (src/sim/missions.ts, new; pure)

Mission kinds: distance (50/100/200/300), avoid vents (5), slide past honey (3),
collect nuts (20), combo time (20 s), hooks (15). A run picks 3 by seed from the
pool (seeded rng, no back-to-back duplicate kinds). Progress updates from Run
counters each step: distance read, `steam` deaths avoided counted on vent
platforms passed alive, honey slides survived, nuts, combo seconds (accumulate
while combo > 0), hooks. `RunResult` gains `missions: {id,label,progress,target,done}[]`.
Results screen lists them (index.html list + clamp). Best/nuts persistence unchanged.
Missions do not affect physics or fairness.

### 6. Visual milestones (src/render/environment.ts)

Palette blocks by distance, cycling every 300 m with stronger tint per tier:
0–50 workbench, 50–100 kitchen, 100–150 beam (current), 150–200 industrial
(dark slate), 200–250 courtyard (fresh green), 250–300 night kitchen (deep warm),
then repeat at higher tier tint. Implemented as extra entries in the palette map
keyed by block index mod 6, selected by distance in `setRoom`/`lerpPalette`.
Window proportions get two new entries. No new textures. Draw calls checked ≤ 40.

### 7. Audio limiter and earshot proof (src/audio/synth.ts)

- Insert a `DynamicsCompressorNode` (threshold −12 dB, ratio 12, knee 6) between
  the master gain and destination. Master level stays 0.52.
- Write `scripts/audio-check.mjs`: render each voice (steam, clang, rattle,
  squelch, save, plus latch/snap/fold/pickup/clear) to WAV offline by driving the
  same node maths with an OfflineAudioContext in Node? Web Audio offline is not in
  Node; instead the script builds WAVs from the synth's parameter tables using a
  small linear model and reports peak sums — labelled PROXY. Preferred path:
  render in the browser via the dev server and capture with CDP? Too heavy.
  Practical path: generate WAV files by replicating each voice's envelope sum in
  a Node script (sine/noise approximations), then run `earshot measure` on each
  file for true-peak and LUFS of the rendered files, and report both the file
  measures (numbers) and the label that the live graph was not captured.
  If earshot is missing on a machine, install into a local venv:
  `python -m venv .venv-earshot && .venv-earshot/.../pip install earshot[listen]`
  and use that interpreter. On this machine earshot already runs.
- Gate: no voice file peaks above −1 dBTP; limiter present in code path.

## Verification (after each phase)

`npm run typecheck`; `npm run test` (full); `npm run build` (gzip < 175 KB);
bot on seeds 1, 7, 42, 512, 2026 to 450 m (from 150 m after phase 2);
fairness tables to 450 m; frame check draw calls at 0/50/120/200 m ≤ 40;
smoke test. Ledger entry per phase with numbers. Evidence, not claims.

## Builder calls left open (minor)

- Whether to delete the `cleared` phase type or keep it unused.
- Exact power-up spawn cadence and mission pool weights.
- Palette hex values for the three new blocks.
- Whether the results screen gets a missions list element or reuses the toast.

## Risks

- Speed ramp could make trusted bot inputs overshoot past 150 m; the solver-led
  bot (press until latchable, release) is length-driven, so it should adapt;
  verify by bot distance numbers.
- Bundle headroom is ~4.4 KB gzip; keep new code lean, no new dependencies.
- `roomAt` cycling changes `roomsCrossed` expectations; check the existing
  150 m test still passes (roomsCrossed(0,150) unchanged by construction).
