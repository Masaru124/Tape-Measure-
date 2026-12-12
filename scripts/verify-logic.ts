/**
 * Headless logic report. Prints measured values as JSON lines so two runs can
 * be diffed. No rendering, no DOM.
 */
import { Run } from "../src/sim/run.ts";
import { Blade } from "../src/sim/blade.ts";
import { solveTable } from "../src/gen/fairness.ts";
import { inBufferWindow, inCoyoteRange, inLatchRange } from "../src/sim/latch.ts";
import { GRAVITY, LAUNCH_BASE, LAUNCH_K, LAUNCH_LIFT, PRESSURE_BASE_SPEED, PRESSURE_MAX_LEAD, PRESSURE_SPEED_GAIN, STANDOUT, ZONE_METRES } from "../src/sim/constants.ts";

const STEP = 1 / 120;
const out = (tag: string, value: unknown): void => console.log(JSON.stringify({ tag, value }));

function play(seed: number) {
  const run = new Run(seed);
  run.start();
  let steps = 0;
  while (run.phase !== "cleared" && run.phase !== "dead" && steps < 40_000) {
    if (run.phase === "idle") run.press();
    if (run.phase === "extending" && run.snapshot().latchable) run.release();
    run.step(STEP);
    steps += 1;
  }
  return { seed, phase: run.phase, result: run.result(), steps };
}

for (const seed of [1, 7, 42, 512, 2026]) out("replay", play(seed));

// Fairness: every table on five seeds has a clearing hold length.
{
  let tables = 0;
  let unsolvable = 0;
  let tightest = { margin: Infinity, seed: 0, index: 0, id: "" };
  for (const seed of [1, 7, 42, 512, 2026]) {
    const run = new Run(seed);
    run.level.ensure(80);
    const platforms = run.level.platforms;
    for (let i = 0; i + 1 < platforms.length; i++) {
      if (platforms[i].metres >= ZONE_METRES) break;
      const solution = solveTable(platforms[i], platforms[i + 1]);
      tables += 1;
      if (!solution.ok) unsolvable += 1;
      if (solution.margin < tightest.margin) {
        tightest = { margin: solution.margin, seed, index: i, id: platforms[i].templateId };
      }
    }
  }
  out("fairness", {
    tables,
    unsolvable,
    tightestMargin: +tightest.margin.toFixed(4),
    tightestSeed: tightest.seed,
    tightestIndex: tightest.index,
    tightestId: tightest.id,
  });
}

out("flight", {
  gravity: GRAVITY,
  lift: LAUNCH_LIFT,
  airtime: +(2 * LAUNCH_LIFT / GRAVITY).toFixed(4),
  apex: +(LAUNCH_LIFT * LAUNCH_LIFT / (2 * GRAVITY)).toFixed(4),
  reachAt045: +((LAUNCH_BASE + LAUNCH_K * 0.45) * (2 * LAUNCH_LIFT / GRAVITY)).toFixed(3),
  reachAt180: +((LAUNCH_BASE + LAUNCH_K * 1.8) * (2 * LAUNCH_LIFT / GRAVITY)).toFixed(3),
});

out("pressure", {
  speedAt0: +(PRESSURE_BASE_SPEED).toFixed(4),
  speedAt50: +(PRESSURE_BASE_SPEED + 50 * PRESSURE_SPEED_GAIN).toFixed(4),
  speedAt120: +(PRESSURE_BASE_SPEED + 120 * PRESSURE_SPEED_GAIN).toFixed(4),
  maxLead: PRESSURE_MAX_LEAD,
});

// Blade: extension speed, sag, fold point.
{
  const blade = new Blade();
  blade.press();
  let peak = 0;
  for (let i = 0; i < 600 && blade.mode !== "folding" && blade.mode !== "folded"; i++) {
    blade.step(STEP);
    peak = Math.max(peak, blade.speed);
  }
  out("blade", {
    peakSpeed: +peak.toFixed(4),
    foldLength: +blade.length.toFixed(4),
    standout: STANDOUT,
    stabilityAtFold: +blade.stability.toFixed(4),
    tipYAtFold: +blade.tipY.toFixed(4),
  });
}

// Latch: radius edge, assist cone, coyote, buffer.
{
  const probe = { tipX: 9.9, tipY: 0.3, tipAngle: 0, speed: 3.5 };
  out("latch", {
    atRadius: inLatchRange(probe, { x: 10.22, y: 0.33 }),
    outsideCone: inLatchRange(probe, { x: 10.22, y: 0.55 }),
    coyoteNear: inCoyoteRange(probe, { x: 10.3, y: 0.3 }),
    coyoteFar: inCoyoteRange(probe, { x: 10.9, y: 0.3 }),
    bufferEarly: inBufferWindow(probe, { x: 10.42, y: 0.3 }),
  });
}

// Slingshot: launch speed and landing.
{
  const run = new Run(7);
  run.start();
  run.press();
  for (let i = 0; i < 600 && !run.snapshot().latchable; i++) run.step(STEP);
  const lengthAtRelease = run.blade.length;
  run.release();
  for (let i = 0; i < 900 && run.phase !== "idle"; i++) run.step(STEP);
  out("slingshot", {
    launchSpeed: +(LAUNCH_BASE + LAUNCH_K * lengthAtRelease).toFixed(4),
    lengthAtRelease: +lengthAtRelease.toFixed(4),
    landedX: +run.playerX.toFixed(4),
    platformStandX: +run.platform.standX.toFixed(4),
    phase: run.phase,
  });
}

// Retract without a hook resets the combo.
{
  const run = new Run(7);
  run.start();
  run.press();
  for (let i = 0; i < 600 && !run.snapshot().latchable; i++) run.step(STEP);
  run.release();
  for (let i = 0; i < 900 && run.phase !== "idle"; i++) run.step(STEP);
  const afterHook = run.scoring.combo;
  run.press();
  for (let i = 0; i < 6; i++) run.step(STEP);
  run.release();
  for (let i = 0; i < 300 && run.phase !== "idle"; i++) run.step(STEP);
  out("retract", { afterHook, afterRetract: run.scoring.combo, phase: run.phase });
}

// Clear distance.
{
  const run = new Run(42);
  run.start();
  let steps = 0;
  while (run.phase !== "cleared" && run.phase !== "dead" && steps < 40_000) {
    if (run.phase === "idle") run.press();
    if (run.phase === "extending" && run.snapshot().latchable) run.release();
    run.step(STEP);
    steps += 1;
  }
  out("clear", { phase: run.phase, distance: +run.distance.toFixed(4), zone: ZONE_METRES });
}
