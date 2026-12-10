import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Blade } from "../sim/blade.ts";
import { Run } from "../sim/run.ts";
import { inBufferWindow, inCoyoteRange, inLatchRange } from "../sim/latch.ts";
import { RECOVER_TIME, STANDOUT } from "../sim/constants.ts";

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
  for (let i = 0; i < 900 && run.phase !== "dead"; i++) run.step(STEP);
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
  for (let i = 0; i < 2400 && (run.phase as string) !== "dead"; i++) run.step(STEP);
  assert.equal(run.phase, "dead");
  assert.equal(run.death?.cause, "sponge");
});
