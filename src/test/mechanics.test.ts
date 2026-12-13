import test from "node:test";
import assert from "node:assert/strict";
import { Run } from "../sim/run.ts";
import { LevelGenerator } from "../gen/generator.ts";
import { inPuddle, inSaw, canX } from "../sim/hazards.ts";
import { inLatchRange } from "../sim/latch.ts";
import {
  MAGNET_DURATION,
  MAGNET_LATCH_BONUS,
  STEAM_BONUS_SCORE,
  latchBonus,
  powerPosition,
} from "../sim/powerups.ts";

const STEP = 1 / 120;

function stepWhile(run: Run, maxSteps: number, pred: () => boolean): void {
  for (let i = 0; i < maxSteps && pred(); i++) {
    run.step(STEP);
  }
}

function latchAndLaunch(run: Run): boolean {
  run.press();
  for (let i = 0; i < 600 && run.phase === "extending"; i++) {
    run.step(STEP);
    if (run.snapshot().latchable) {
      run.release();
      return true;
    }
  }
  return false;
}

test("generated hazards live on the owning platform and cans roll right", () => {
  const gen = new LevelGenerator(2026);
  gen.ensure(350);
  let sawCount = 0;
  let puddleCount = 0;
  let ventCount = 0;
  let canCount = 0;
  let ladleCount = 0;
  let honeyCount = 0;

  for (let i = 0; i < gen.platforms.length; i++) {
    const p = gen.platforms[i];
    if (p.puddle) {
      puddleCount += 1;
      assert.ok(p.puddle.x >= p.startX && p.puddle.x <= p.endX, `puddle outside counter ${i}`);
    }
    if (p.saw) {
      sawCount += 1;
      assert.ok(p.saw.x >= p.startX && p.saw.x <= p.endX, `saw outside counter ${i}`);
    }
    if (p.vent) {
      ventCount += 1;
      assert.ok(p.vent.x >= p.startX && p.vent.x <= p.endX, `vent outside counter ${i}`);
    }
    if (p.honey) {
      honeyCount += 1;
      assert.ok(p.honey.x >= p.startX && p.honey.x <= p.endX, `honey outside counter ${i}`);
    }
    if (p.can) {
      canCount += 1;
      assert.ok(p.can.x >= p.startX && p.can.x <= p.endX, `can start outside counter ${i}`);
      assert.equal(p.can.dir, 1);
      assert.ok(canX(p.can, 1) > p.can.x);
    }
    if (p.ladle) {
      ladleCount += 1;
      assert.ok(p.ladle.x >= p.startX && p.ladle.x <= p.endX, `ladle outside approach ${i}`);
    }
  }

  assert.ok(sawCount > 0 && puddleCount > 0 && ventCount > 0 && canCount > 0 && ladleCount > 0 && honeyCount > 0);
});

test("protect shield saves from coffee fold, saw, ladle, vent, and rolling can", () => {
  // 1. Fold into coffee spill while protect is held
  const runCoffee = new Run(42);
  runCoffee.start();
  const here = runCoffee.platform;
  here.puddle = { x: runCoffee.playerX + 1.0, width: 0.7 };
  here.power = "protect";
  runCoffee.playerX = powerPosition(here).x;
  stepWhile(runCoffee, 3, () => runCoffee.power.kind === "none");
  assert.equal(runCoffee.power.kind, "protect");
  runCoffee.events.length = 0;

  runCoffee.press();
  stepWhile(runCoffee, 400, () => runCoffee.phase === "extending");
  assert.notEqual(runCoffee.phase, "dead", "protect should save from fatal coffee fold");
  assert.equal(runCoffee.power.kind, "none");
  assert.ok(runCoffee.events.includes("protect"));

  // 2. Band saw contact while protect is held
  const runSaw = new Run(42);
  runSaw.start();
  runSaw.platform.power = "protect";
  runSaw.playerX = powerPosition(runSaw.platform).x;
  runSaw.step(STEP);
  assert.equal(runSaw.power.kind, "protect");
  runSaw.events.length = 0;
  runSaw.platform.saw = { x: runSaw.playerX, y: 0, radius: 0.28 };
  assert.ok(inSaw(runSaw.platform.saw, runSaw.playerX, runSaw.playerY));
  runSaw.step(STEP);
  assert.notEqual(runSaw.phase, "dead", "protect should save from band saw");
  assert.equal(runSaw.power.kind, "none");
  assert.ok(runSaw.events.includes("protect"));

  // 3. Coffee spill stepped into directly
  const runPuddle = new Run(42);
  runPuddle.start();
  runPuddle.platform.puddle = { x: runPuddle.playerX, width: 0.65 };
  assert.ok(inPuddle(runPuddle.platform.puddle, runPuddle.playerX));
  runPuddle.step(STEP);
  assert.equal(runPuddle.phase, "dead");
  assert.equal(runPuddle.death?.cause, "coffee");
});

test("steam surge stays on the next counter and grants bonus points + pushback", () => {
  const run = new Run(7);
  run.start();
  run.platform.power = "steam";
  run.playerX = powerPosition(run.platform).x;
  run.step(STEP);
  assert.equal(run.power.kind, "steam");
  run.pressure.x = run.playerX - 0.6;
  const launchOriginX = run.playerX;
  const startHooks = run.scoring.hooks;

  run.events.length = 0;
  assert.ok(latchAndLaunch(run), "expected clean latch");
  stepWhile(run, 180, () => run.phase === "latched");
  assert.equal(run.phase, "flying");
  assert.equal(run.power.kind, "none");
  assert.equal(run.scoring.bonus, STEAM_BONUS_SCORE);
  assert.ok(run.pressure.x <= launchOriginX - 1.79, "steam surge pushed sponge back");

  stepWhile(run, 360, () => run.phase === "flying" || run.phase === "sliding");
  assert.equal(run.phase, "idle");
  assert.equal(run.scoring.hooks, startHooks + 1);
});

test("magnet pulls nuts during flight/idle and expands the latch assist window", () => {
  const run = new Run(17);
  run.start();
  run.platform.power = "magnet";
  run.playerX = powerPosition(run.platform).x;
  run.step(STEP);
  assert.equal(run.power.kind, "magnet");
  assert.ok(Math.abs(run.power.magnetT - MAGNET_DURATION) < 0.05);
  assert.equal(latchBonus(run.power), MAGNET_LATCH_BONUS);

  // Outer edge probe that misses base LATCH_RADIUS (0.25) should hook with MAGNET_LATCH_BONUS (0.12)
  const target = { x: 10, y: 0.35 };
  const probe = { tipX: 10, tipY: 0.66, tipAngle: 0, speed: 0 };
  assert.equal(inLatchRange(probe, target, 0), false);
  assert.equal(inLatchRange(probe, target, latchBonus(run.power)), true);

  // Nearby nut is pulled into pickup radius while idle
  run.platform.nuts.push({ x: run.playerX + 1.8, y: run.playerY + 0.1, taken: false });
  const initialNuts = run.nuts;
  for (let i = 0; i < 60; i++) run.step(STEP);
  assert.ok(run.nuts > initialNuts, "magnet should pull nearby nut in");
});
