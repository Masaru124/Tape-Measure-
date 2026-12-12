import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Blade } from "../sim/blade.ts";
import { Run } from "../sim/run.ts";
import { inBufferWindow, inCoyoteRange, inLatchRange } from "../sim/latch.ts";
import { RECOVER_TIME, STANDOUT, ZONE_METRES } from "../sim/constants.ts";
import { landingAt } from "../sim/landing.ts";
import { solveTable } from "../gen/fairness.ts";

const STEP = 1 / 120;

function holdToFold(seed: number): Run {
  const run = new Run(seed);
  run.start();
  run.press();
  for (let i = 0; i < 500 && run.phase === "extending"; i++) run.step(STEP);
  return run;
}

test("moment model folds at capacity, not a fixed angle", () => {
  const blade = new Blade();
  blade.press();
  for (let i = 0; i < 500 && blade.mode !== "folding" && blade.mode !== "folded"; i++) blade.step(STEP);

  assert.ok(blade.length >= STANDOUT - 0.001, `folded at ${blade.length}`);
  assert.equal(blade.stability, 1);
  assert.ok(blade.mode === "folding" || blade.mode === "folded");
  assert.ok(blade.tipY < 0, "the blade visibly sags before it folds");

  const atCapacity = new Blade();
  atCapacity.length = STANDOUT;
  assert.ok(Math.abs(atCapacity.moment - atCapacity.criticalMoment) < 1e-9);
  atCapacity.length = STANDOUT * 0.9;
  assert.ok(atCapacity.moment < atCapacity.criticalMoment);
});

test("latch assist cone and 100 ms input buffer", () => {
  const probe = { tipX: 9.9, tipY: 0.3, tipAngle: 0, speed: 3.5 };
  const assisted = { x: 10.22, y: 0.33 };
  const outsideCone = { x: 10.22, y: 0.55 };
  const early = { x: 10.42, y: 0.3 };

  assert.equal(inLatchRange(probe, assisted), true);
  assert.equal(inLatchRange(probe, outsideCone), false);
  assert.equal(inBufferWindow(probe, early), true);
  assert.equal(inCoyoteRange(probe, { x: 10.9, y: 0.3 }), false);
});

test("release in range hooks and lands past the gap", () => {
  const run = new Run(7);
  run.start();
  run.press();
  let released = false;
  for (let i = 0; i < 500; i++) {
    run.step(STEP);
    if (run.snapshot().latchable) {
      run.release();
      released = true;
      break;
    }
  }
  assert.equal(released, true);
  for (let i = 0; i < 240 && run.phase !== "idle"; i++) run.step(STEP);
  assert.equal(run.phase, "idle");
  assert.ok(run.distance > 10);
  assert.equal(run.death, null);
});

test("holding past the anchor folds onto a safe counter and recovers", () => {
  const run = holdToFold(1);
  assert.equal(run.phase, "recovering");
  assert.equal(run.death, null);
  for (let i = 0; i < Math.ceil(RECOVER_TIME * 120) + 20; i++) run.step(STEP);
  assert.equal(run.phase, "idle");
  assert.equal(run.distance, 0);
});

test("hazard death produces exact stability diagnostics", () => {
  const run = new Run(1);
  run.start();
  run.press();
  run.forceDeath("coffee");
  assert.equal(run.phase, "dead");
  assert.equal(run.death?.cause, "coffee");
  const result = run.result();
  assert.equal(result.cause, "coffee");
  assert.match(result.detail, /coffee/i);
  assert.ok(result.stability >= 0 && result.stability <= 1);
});

test("the sponge catches a player who stalls", () => {
  const run = new Run(1);
  run.start();
  run.press();
  for (let i = 0; i < 2000 && run.phase !== "dead"; i++) run.step(STEP);
  assert.equal(run.phase, "dead");
  assert.equal(run.death?.cause, "sponge");
});

test("same seed and inputs replay identically", () => {
  const a = new Run(5);
  const b = new Run(5);
  a.start();
  b.start();
  a.press();
  b.press();
  for (let i = 0; i < 360; i++) {
    a.step(STEP);
    b.step(STEP);
  }
  assert.deepEqual(a.snapshot(), b.snapshot());
});

test("sim and gen never import rendering, audio, UI or platform code", () => {
  const roots = [
    fileURLToPath(new URL("../sim/", import.meta.url)),
    fileURLToPath(new URL("../gen/", import.meta.url)),
  ];
  const forbidden = /(from\s+["']three["'])|(\/render\/)|(\/audio\/)|(\/platform\/)|(\/ui\/)|(document\.)|(window\.)/;
  for (const root of roots) {
    for (const file of readdirSync(root)) {
      if (!file.endsWith(".ts")) continue;
      const text = readFileSync(join(root, file), "utf8");
      assert.equal(forbidden.test(text), false, `${file} has a forbidden dependency`);
      assert.equal(text.includes("Math.random"), false, `${file} uses Math.random`);
      assert.equal(text.includes("Date.now"), false, `${file} uses Date.now`);
    }
  }
});

test("sponge follows the casing onto a new table and catches a stall", () => {
  const run = new Run(7);
  run.start();
  run.press();
  for (let i = 0; i < 600 && !run.snapshot().latchable; i++) run.step(STEP);
  run.release();
  for (let i = 0; i < 900 && run.phase !== "idle"; i++) run.step(STEP);
  assert.equal(run.phase, "idle");
  const trail = run.playerX - run.pressure.x;
  assert.ok(trail <= 2.6 + 1e-6, `sponge trails ${trail.toFixed(2)} units`);
  for (let i = 0; i < 3200 && (run.phase as string) !== "dead"; i++) run.step(STEP);
  assert.equal(run.phase, "dead");
  assert.equal(run.death?.cause, "sponge");
});

test("landing rule: on the table, short, or past it", () => {
  const table = { startX: 10, endX: 14 };
  assert.equal(landingAt(12, table), "table");
  assert.equal(landingAt(10, table), "table");
  assert.equal(landingAt(14, table), "table");
  assert.equal(landingAt(9.9, table), "short");
  assert.equal(landingAt(14.1, table), "long");
});

test("a clean landing slides to the stop point", () => {
  const run = new Run(7);
  run.start();
  run.press();
  for (let i = 0; i < 600 && !run.snapshot().latchable; i++) run.step(STEP);
  run.release();
  assert.equal(run.phase, "flying");
  let slid = false;
  for (let i = 0; i < 400 && (run.phase as string) !== "idle" && (run.phase as string) !== "dead"; i++) {
    run.step(STEP);
    if ((run.phase as string) === "sliding") slid = true;
  }
  assert.equal(run.phase, "idle");
  assert.equal(slid, true, "the case slides to the stop point");
  assert.equal(run.playerX, run.platform.standX);
  assert.equal(run.death, null);
});

test("a missed landing falls and ends the run", () => {
  const run = new Run(7);
  run.start();
  run.press();
  for (let i = 0; i < 600 && !run.snapshot().latchable; i++) run.step(STEP);
  run.release();
  assert.equal(run.phase, "flying");
  run.forceMiss("long");
  assert.equal(run.phase, "falling");
  const yAtStart = run.playerY;
  for (let i = 0; i < 130; i++) run.step(STEP);
  assert.equal(run.phase, "dead");
  assert.equal(run.death?.cause, "gap");
  assert.match(run.death?.detail ?? "", /past the counter/);
  assert.ok(run.playerY < yAtStart, "the case drops while it falls");
});

test("every table on every seed has a hold length that clears it", () => {
  const worst: string[] = [];
  let tables = 0;
  for (const seed of [1, 7, 42, 512, 2026]) {
    const run = new Run(seed);
    run.level.ensure(80);
    const platforms = run.level.platforms;
    for (let i = 0; i + 1 < platforms.length; i++) {
      if (platforms[i].metres >= ZONE_METRES) break;
      tables += 1;
      const solution = solveTable(platforms[i], platforms[i + 1]);
      if (!solution.ok) {
        worst.push(`seed ${seed} table ${i} (${platforms[i].templateId})`);
      }
    }
  }
  assert.equal(worst.length, 0, `tables with no clearing length: ${worst.join(", ")}`);
  assert.ok(tables >= 40, `covered ${tables} tables`);
});

test("the solver reports the room to spare for the first table", () => {
  const run = new Run(7);
  run.level.ensure(20);
  const solution = solveTable(run.level.platforms[0], run.level.platforms[1]);
  assert.equal(solution.ok, true);
  assert.ok(solution.length !== null && solution.length > 0.05);
  assert.ok(solution.margin > 0, `margin ${solution.margin}`);
});

test("the first sponge catch saves the casing and resets the combo", () => {
  const run = new Run(7);
  run.start();
  run.press();
  for (let i = 0; i < 600 && !run.snapshot().latchable; i++) run.step(STEP);
  run.release();
  for (let i = 0; i < 900 && (run.phase as string) !== "idle"; i++) run.step(STEP);
  assert.equal(run.phase, "idle");
  assert.ok(run.scoring.combo >= 1, "a clean jump builds combo");
  const tableBefore = run.currentIndex;

  for (let i = 0; i < 1400 && (run.phase as string) !== "knocked"; i++) run.step(STEP);
  assert.equal(run.phase, "knocked", "the first catch knocks instead of killing");
  assert.equal(run.snapshot().saved, true);
  assert.equal(run.scoring.combo, 0, "the combo is lost");

  for (let i = 0; i < 400 && (run.phase as string) !== "idle"; i++) run.step(STEP);
  assert.equal(run.phase, "idle");
  assert.equal(run.currentIndex, tableBefore + 1, "the casing lands on the next table");
  assert.equal(run.playerX, run.platform.standX);
  assert.equal(run.death, null);
});

test("a second sponge catch knocks the casing off the counter", () => {
  const run = new Run(7);
  run.start();
  for (let i = 0; i < 1400 && (run.phase as string) !== "knocked"; i++) run.step(STEP);
  assert.equal(run.phase, "knocked");
  for (let i = 0; i < 400 && (run.phase as string) !== "idle"; i++) run.step(STEP);
  assert.equal(run.phase, "idle");

  for (let i = 0; i < 2200 && (run.phase as string) !== "dead"; i++) run.step(STEP);
  assert.equal(run.phase, "dead");
  assert.equal(run.death?.cause, "sponge");
  assert.match(run.death?.detail ?? "", /knocked the casing off/);
});

// --- Step 5: the four room obstacles -------------------------------------
// Each test records a point on a control run, places an obstacle there, then
// replays the same seed and inputs. The trajectory is deterministic, so the
// obstacle is met exactly where the control run crossed it.

const HSTEP = 1 / 120;

/** Press, hold until the blade can latch, release, and fly on. */
function hop(run: Run): void {
  run.press();
  for (let i = 0; i < 900 && !run.snapshot().latchable; i++) run.step(HSTEP);
  run.release();
}

function slideStartX(seed: number): number {
  const run = new Run(seed);
  run.start();
  hop(run);
  for (let i = 0; i < 900 && (run.phase as string) !== "sliding" && run.phase !== "dead"; i++) {
    run.step(HSTEP);
  }
  assert.equal(run.phase, "sliding", "the control landing slides on the table");
  return run.playerX;
}

function highPoint(seed: number): { x: number; y: number } {
  const run = new Run(seed);
  run.start();
  hop(run);
  for (let i = 0; i < 300 && run.phase === "flying" && run.flightProgress < 0.5; i++) {
    run.step(HSTEP);
  }
  assert.equal(run.phase, "flying", "the control run is airborne");
  return { x: run.playerX, y: run.playerY };
}

test("the steam vent throws a casing that slides over it", () => {
  const x = slideStartX(7);
  const run = new Run(7);
  run.start();
  run.level.platforms[1].vent = { x, radius: 0.3 };
  hop(run);
  for (let i = 0; i < 900 && run.phase !== "dead"; i++) run.step(HSTEP);
  assert.equal(run.phase, "dead");
  assert.match(run.death?.detail ?? "", /steam vent/);
});

test("a casing that lands clear of the vent is safe", () => {
  const x = slideStartX(7);
  const run = new Run(7);
  run.start();
  run.level.platforms[1].vent = { x: x - 3, radius: 0.3 };
  hop(run);
  for (let i = 0; i < 900 && (run.phase as string) !== "idle" && run.phase !== "dead"; i++) {
    run.step(HSTEP);
  }
  assert.equal(run.phase, "idle");
  assert.equal(run.death, null);
});

test("the ladle knocks a casing out of the air", () => {
  const point = highPoint(7);
  const run = new Run(7);
  run.start();
  run.level.platforms[1].ladle = { x: point.x, y: point.y, radius: 0.22 };
  hop(run);
  for (let i = 0; i < 900 && run.phase !== "dead"; i++) run.step(HSTEP);
  assert.equal(run.phase, "dead");
  assert.match(run.death?.detail ?? "", /ladle/);
});

test("a casing that flies under the ladle is safe", () => {
  const point = highPoint(7);
  const run = new Run(7);
  run.start();
  run.level.platforms[1].ladle = { x: point.x, y: point.y + 0.75, radius: 0.22 };
  hop(run);
  for (let i = 0; i < 900 && (run.phase as string) !== "idle" && run.phase !== "dead"; i++) {
    run.step(HSTEP);
  }
  assert.equal(run.phase, "idle");
  assert.equal(run.death, null);
});

test("the rolling can knocks a standing casing off", () => {
  const run = new Run(7);
  run.start();
  const next = run.level.platforms[1];
  next.can = { x: next.standX + 1.3, speed: 0.45, radius: 0.18 };
  hop(run);
  for (let i = 0; i < 1200 && run.phase !== "dead"; i++) run.step(HSTEP);
  assert.equal(run.phase, "dead");
  assert.match(run.death?.detail ?? "", /rolling can/);
});

test("jumping before the can arrives keeps the casing safe", () => {
  const run = new Run(7);
  run.start();
  const next = run.level.platforms[1];
  next.can = { x: next.standX + 1.3, speed: 0.45, radius: 0.18 };
  hop(run);
  for (let i = 0; i < 120 && (run.phase as string) !== "idle"; i++) run.step(HSTEP);
  hop(run);
  for (let i = 0; i < 900 && (run.phase as string) !== "idle" && run.phase !== "dead"; i++) {
    run.step(HSTEP);
  }
  assert.notEqual(run.phase, "dead");
  assert.equal(run.death, null);
});

test("the honey patch drags the slide off the counter", () => {
  const x = slideStartX(7);
  const run = new Run(7);
  run.start();
  run.level.platforms[1].honey = { x, width: 0.5 };
  hop(run);
  for (let i = 0; i < 1200 && run.phase !== "dead"; i++) run.step(HSTEP);
  assert.equal(run.phase, "dead");
  assert.match(run.death?.detail ?? "", /honey/);
});

test("a casing that stops clear of the honey is safe", () => {
  const x = slideStartX(7);
  const run = new Run(7);
  run.start();
  run.level.platforms[1].honey = { x: x - 4, width: 0.5 };
  hop(run);
  for (let i = 0; i < 900 && (run.phase as string) !== "idle" && run.phase !== "dead"; i++) {
    run.step(HSTEP);
  }
  assert.equal(run.phase, "idle");
  assert.equal(run.death, null);
});
