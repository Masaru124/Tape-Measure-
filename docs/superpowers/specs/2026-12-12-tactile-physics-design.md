# Tape Measure Snap — tactile physics runner

Date: 2026-12-12
Status: proposed, waiting for approval
Supersedes the "no new gameplay rules" part of the 2026-12-10 escalation design.
Camera, backdrop and HUD decisions from that document stay.

## Intent

Tape Measure Snap is a tactile physics runner. You are a steel tape measure on a
messy workbench. Hold to push the blade out. Release to snap it back or hook a
screw, a magnet or a pencil ledge and sling yourself to the next table. Push too
far and the blade buckles into coffee, a saw or a gap.

The fantasy is in your hands: everyone has felt a tape measure fold at arm's
length. The game must feel like that, not like a platformer with a tape skin.
Every rule below serves one question: does pressing and releasing feel like
steel?

## What the research says

- Real standout is 8 to 17 ft (2.4 to 5.2 m) for 1 to 1.31 in blades of
  0.09 to 0.13 mm steel ([6 tape measures](https://www.thisiscarpentry.com/2011/05/06/six-tape-measures),
  [blade spec](https://www.westernbuildingcenter.com/browse/tools/commodity-tapes-measures-measuring-calculator)).
  The blade holds because its cross-section is curved, and folds when that curve
  flattens ([why tapes fold](https://thingsunpacked.com/stories/why-tape-measures-are-curved)).
  Our sim already models this: a bending moment against a capacity, with the
  channel flattening as it nears the limit. Keep it.
- The retract is a loaded spiral spring, fast at the start and slower at the end
  ([retraction](https://scenewhy.com/en/read/tape-measure-spring-retraction)).
  Our critically damped spring matches this. The sound and the whip are the
  fantasy, so the retract must never be cut short.
- Runners pace difficulty in steps, not a straight ramp: one new idea at a time,
  a rest after each pressure block, a guaranteed easy chunk after a failure
  ([runner progression](https://www.gamedeveloper.com/design/studying-gameplay-progression-on-runners),
  [runner brief](https://dfygames.com/guides/runner-brief)).
- Every obstacle needs one move that beats it and a telegraph that reads at the
  speed it appears ([runner brief](https://dfygames.com/guides/runner-brief)).
- Depth comes from small rules with many outcomes, not from many rules
  ([Action Henk](https://www.gamedeveloper.com/design/game-design-deep-dive-i-action-henk-s-i-jump-physics)).

## Goals

- The flight is real motion: speed, gravity, a chosen arc. No curve to a fixed
  landing point.
- A landing can be missed: too short clips the near edge, too far sails past the
  far edge. Both fall.
- The sponge hit has a body reaction: the case is knocked, tumbles, and either
  catches the next table (once) or falls off the counter.
- Three rooms in one 150 m run: workbench (0–50 m), kitchen counter (50–100 m),
  construction beam (100–150 m). Each has its own palette, props and light.
- One new obstacle per room, with a telegraph and a near-miss bonus.
- Deterministic, tested, 60 fps on the emulator, bundle under 175 KB gzip.

## Non-goals

- No physics library. No `z` motion, no ragdoll joints, no destructible props.
- No new input. One finger, press and release. Keyboard Space stays.
- No garage biome, no shop, no upgrades, no new currencies.
- No external assets, fonts, images or models.
- The clear stays at 150 m.

## Anti-goals

- A flight that always lands, however badly timed (today's behaviour).
- A death that freezes the case in place.
- Hazards that kill without a readable telegraph.
- Visual noise that hides the anchor line.

## Constraints

- The sim stays pure and deterministic at 120 Hz. Tests drive it directly.
- The generator must never build a table that a good player cannot clear.
  Fairness is proven by the replay bot, not by a formula alone.
- Draw calls stay under 40 portrait, 50 landscape.
- Every change goes in `artifacts/kitchen-ledger.md`.

## Approaches

**A. Real motion inside our sim (chosen).** Speed and gravity in `sim/run.ts`,
swept landing test, fall state, knockback. Full control of feel, keeps the tests
and determinism, no dependency. Cost: a retune of launch constants and a small
solver to prove fairness.

**B. Physics library (Rapier, planck.js).** Real collisions and prop physics.
Rejected: determinism becomes hard, bundle grows, the 120 Hz fixed-step tests lose
their footing, and a one-input runner does not need contact solving.

**C. Renderer-only fakery.** Keep the fixed flight, add a tumble animation on
death. Rejected: the player still cannot miss a landing, so the core stays simple.

## The model (my calls, tune with the verifier)

### Player motion

The case has `vx`, `vy` and one gravity constant. Launch sets them; the sim
integrates and tests the floor.

| Constant | Value | Why |
| --- | --- | --- |
| `GRAVITY` | 10.5 units/s² | 0.63 s of air, close to today's 0.3–0.9 s |
| `LAUNCH_LIFT` | 3.3 units/s | apex about 0.52 units, near today's hop |
| `LAUNCH_BASE` | 5.0 units/s | minimum launch speed |
| `LAUNCH_K` | 2.4 | speed per metre of blade held |
| reach at 0.45 m hold | 3.15 units | shortest table plus gap |
| reach at 1.80 m hold | 5.86 units | longest table plus gap |

Hold time chooses `vx`, so the player aims by feel, exactly like pulling a blade.
A held blade past 1.8 m still folds, so the safe window has a soft ceiling.

Landing test each fixed step: if `vy < 0` and `y <= PLAYER_Y`, find the table
that contains `x`.
- On a table: land at its stop point (`standX`), keep the reach budget valid,
  and play a short forward slide.
- Not on a table: enter `falling`, the case tumbles past the counter and drops;
  after 0.9 s the results screen shows.

### Blade

Keep the moment model and the spring retract. Add nothing to the rules. The
renderer gains a tip droop near the fold and a whip on retract.

### Sponge

The chase stays. The hit becomes a body event:
- First catch in a run: the case is knocked forward, tumbles, lands on the next
  table at `standX`, combo resets, stability resets, toast "Saved". One per run.
- Any later catch: knockback plus fall. The case tumbles off the counter, drops
  out of frame, results after 0.9 s.
- The sponge never teleports ahead of the case.

### Difficulty

Three rooms, sawtooth inside each. One new idea per room, then combine, then rest.

| Metres | Room | Palette | Sponge speed | New idea |
| --- | --- | --- | --- | --- |
| 0–10 | Workbench | pine, brass, dust | 0.65 | teach screw gap |
| 10–25 | Workbench | pine, brass | 0.69 | coffee spill |
| 25–40 | Workbench | pine, brass | 0.75 | saw on the lip |
| 40–50 | Workbench | warm | 0.78 | rest, double nuts |
| 50–65 | Kitchen | cream, steel, sky | 0.81 | steam vent |
| 65–85 | Kitchen | cream, steel | 0.87 | swinging ladle |
| 85–100 | Kitchen | busy | 0.91 | ladle plus spill |
| 100–115 | Beam | concrete, sky, rebar | 0.95 | rolling can |
| 115–135 | Beam | concrete | 1.00 | honey patch, slow retract |
| 135–150 | Beam | bright | 1.02 | two hazards, final stretch |

Rules the generator must keep:
- Never two identical templates in a row.
- One safe table after a fall, and after a room change.
- A rest table (no hazard, two nuts) at 40–50 and 95–105.
- A template's hazard must be visible one table before it can kill.

### Obstacles

| Obstacle | Beaten by | Telegraph | First | Near miss |
| --- | --- | --- | --- | --- |
| Gap | right hold length | edge highlight, far lip visible | 0 m | land within 0.2 units of an edge |
| Coffee spill | shorter blade, higher arc | dark ring, steam | 10 m | hook past it with S ≥ 0.85 |
| Band saw | shorter blade, hook early | spin blur, sound | 25 m | tip within 0.1 of the blade |
| Steam vent | ride the lift, hold longer | two puffs, then a burst | 50 m | pass 0.1 s after the burst |
| Swinging ladle | time the pass | arc shadow on the counter | 65 m | pass behind the bowl |
| Rolling can | jump over it, or push it off | rattle, lean | 100 m | graze within 0.12 |
| Honey patch | release sooner | glossy sheen | 115 m | clear it without stopping |

Each new obstacle is data in `sim/` and `gen/`, drawn as one instanced prop, with
one test that proves it can kill and can be beaten.

### Art and background

Three rooms, one painterly atlas per room, same 1024×768 tile sheet idea that is
in the code now. Lighting stays three lights. Differences come from palette,
window shape, wall props and the floor.

- Workbench: warm pine, pegboard, sawdust, a hanging bulb, brass fittings.
- Kitchen: cream tile, steel, blue sky, white cabinets, breakfast clutter.
- Beam: open sky, concrete, rebar, safety orange, hard shadows.

Everything else stays: parallax wall, instanced props, six animated near props,
blob shadows, fixed gradient sky, adaptive pixel ratio.

## Verification

- `npm run typecheck`, `npm run test`, `npm run build`, `npm run smoke`.
- Replay bot clears all five seeds, and every seed's tables are solvable.
- New tests: short landing falls, long landing falls, clean landing stands,
  first sponge catch saves, second catch kills, vent lifts the arc, ladle
  knocks, can knocks, honey slows the retract.
- `scripts/frame-check.mjs` stays green at 320, 360, 390, 411.
- Device run: 60 fps, p95 under 4 ms, calls under 40/50.
- Perf gate stops if any reading is within 5 calls of its ceiling.

## Remaining work

1. This document approved.
2. Plan written and approved.
3. Physics core and constants, with the replay bot re-proved.
4. Landing, slide and fall states, with camera and renderer.
5. Sponge knockback, save and fall.
6. Obstacle data, collision, telegraphs, tests.
7. Room set, palette and atlas work.
8. Audio for the new events.
9. Verification pass, ledger, and the first commit.
