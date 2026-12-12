# Plan — tactile physics runner

Date: 2026-12-12
Design: `docs/superpowers/specs/2026-12-12-tactile-physics-design.md`
Rule: one step at a time, each step ends with a check. No step starts before the
one above it is green.

## Step 0 — Baseline

- Run `npm run typecheck`, `npm run test`, `npm run build`, `npm run smoke`.
- Record the numbers in `artifacts/kitchen-ledger.md`.
- Check: 12/12 tests, 45/45 smoke, bundle under 170 KB gzip.

## Step 1 — Physics core in the sim

Files: `src/sim/constants.ts`, `src/sim/run.ts`.

- Add `GRAVITY`, `LAUNCH_LIFT`, and retune `LAUNCH_BASE`, `LAUNCH_K`.
- Replace `flightT/flightDur/flightFromX/flightToX/flightHop` with `vx`, `vy`.
- `launch()` sets `vx = LAUNCH_BASE + LAUNCH_K * length`, `vy = LAUNCH_LIFT`.
- `step()` in `flying`: `vy -= GRAVITY * dt`, `x += vx * dt`, `y += vy * dt`.
- Keep `collectNuts()` and `updateDistance()` every step.
- Check: typecheck, tests still pass, replay bot clears 5 seeds.

## Step 2 — Landing, slide, fall

Files: `src/sim/run.ts`, `src/sim/run.ts` snapshot, `src/render/*`.

- On `vy < 0 && y <= PLAYER_Y`: find the table that contains `x`.
- On a table: `land()` at `standX`, phase `sliding` for 0.18 s, then `idle`.
- Off a table: phase `falling`, `vy` keeps growing, `x` keeps moving; after
  0.9 s call `die("gap", ...)`.
- Snapshot gains `vx`, `vy`, `falling`.
- Renderer: rotate the case by `atan2(vy, vx)` while flying, tumble while
  falling, hide the shadow when airborne.
- Check: new tests — short landing falls, long landing falls, clean landing
  stands. Replay bot clears 5 seeds.

## Step 3 — Fairness proof

Files: `scripts/verify-logic.ts`, `src/test/sim.test.ts`.

- Add a solver that, for each seed, tries hold lengths in 0.02 steps and proves
  at least one length clears every table.
- Fail the test if any table has no clearing length.
- Check: all seeds solvable, bot clears, tests green.

## Step 4 — Sponge hit reaction

Files: `src/sim/run.ts`, `src/sim/pressure.ts`, `src/render/sponge.ts`,
`src/main.ts`.

- First catch: `saved` phase, knock forward, land at the next `standX`, combo
  and stability reset, toast "Saved", one per run.
- Later catch: `knocked` then `falling`, tumble, results after 0.9 s.
- Sponge lunges 0.15 units forward on contact, then settles.
- Check: tests for save and kill, replay bot unaffected, device run.

## Step 5 — Obstacle data and collision

Files: `src/gen/types.ts`, `src/gen/chunks.ts`, `src/gen/generator.ts`,
`src/sim/run.ts`, `src/render/environment.ts`.

- Add `vent`, `ladle`, `can`, `honey` to the hazard union with their timing
  fields (period, phase, amplitude).
- Sim: vent adds `vy`, ladle and can knock on overlap, honey slows the retract.
- Renderer: one instanced mesh per kind, animated by the same phase.
- Check: one test per obstacle (kills and can be beaten), calls under 40/50.

## Step 6 — Difficulty table and rooms

Files: `src/gen/chunks.ts`, `src/gen/budget.ts`, `src/gen/rooms.ts` (new),
`src/render/backdrop.ts`, `src/render/environment.ts`.

- Room table from the design: workbench 0–50, kitchen 50–100, beam 100–150.
- Template unlock by metres, no repeat, rest tables at 40–50 and 95–105.
- One atlas per room, palette and window shape per room.
- Check: a 150 m run shows three rooms, frame check green, calls under budget.

## Step 7 — Art pass

Files: `src/render/backdrop.ts`, `src/render/environment.ts`,
`src/render/sponge.ts`, `src/render/bladeMesh.ts`.

- Workbench: pegboard, hanging bulb, sawdust, brass.
- Beam: sky, rebar, concrete, safety orange.
- Blade: tip droop near the fold, whip on retract, brighter ruler print.
- Check: screenshots at 0, 50, 100, 140 m on the emulator.

## Step 8 — Audio

Files: `src/audio/synth.ts`, `src/main.ts`.

- Vent hiss, ladle clang, can rattle, honey squelch, save sting.
- Check: no clipping, mute works, smoke green.

## Step 9 — Verification and ledger

- Full pass: typecheck, tests, build, smoke, frame check, device check.
- Update `artifacts/kitchen-ledger.md` with every deviation and number.
- First commit of the tree, if the player asks for one.

## Stop lines

- Any perf reading within 5 calls of its ceiling: stop and report.
- Any seed the bot cannot clear: stop and fix the generator, never the test.
- Any test that must change: ask first.
