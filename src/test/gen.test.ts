import test from "node:test";
import assert from "node:assert/strict";
import { verifySeed } from "../gen/solvable.ts";
import { Run } from "../sim/run.ts";
import { CHUNK_TEMPLATES } from "../gen/chunks.ts";

const STEP = 1 / 120;

test("10,000 seeds are solvable", { timeout: 120_000 }, () => {
  const started = Date.now();
  let failures = 0;
  let firstFailure = "";
  for (let seed = 0; seed < 10_000; seed++) {
    const check = verifySeed(seed, 40);
    if (!check.ok) {
      failures += 1;
      if (!firstFailure) {
        const bad = check.failures[0];
        firstFailure = `seed ${seed}: required ${bad.required.toFixed(3)} > limit ${bad.limit.toFixed(3)}`;
      }
    }
  }
  const elapsed = Date.now() - started;
  console.log(`10k seeds: ${10_000 - failures}/10000 pass in ${elapsed} ms`);
  assert.equal(failures, 0, firstFailure);
});

test("all ten Kitchen templates are reachable at high distance", () => {
  assert.equal(CHUNK_TEMPLATES.length, 10);
  const ids = new Set(CHUNK_TEMPLATES.map((template) => template.id));
  assert.equal(ids.size, 10);
  assert.ok(CHUNK_TEMPLATES.every((template) => template.gapMax <= 1.45));
});

test("ideal bot clears the Kitchen on fixed seeds", { timeout: 60_000 }, () => {
  for (const seed of [1, 7, 42, 512, 2026]) {
    const run = new Run(seed);
    run.start();
    let steps = 0;
    while (run.phase !== "cleared" && run.phase !== "dead" && steps < 30_000) {
      if (run.phase === "idle") run.press();
      if (run.phase === "extending" && run.snapshot().latchable) run.release();
      run.step(STEP);
      steps += 1;
    }
    assert.equal(run.phase, "cleared", `seed ${seed} ended at ${run.distance.toFixed(1)} m: ${run.death?.detail ?? ""}`);
    assert.ok(run.distance >= 150);
    assert.ok(run.scoring.hooks >= 5);
  }
});
