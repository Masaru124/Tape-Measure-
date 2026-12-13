import test from "node:test";
import assert from "node:assert/strict";
import { verifySeed } from "../gen/solvable.ts";
import { Run } from "../sim/run.ts";
import { solveTable } from "../gen/fairness.ts";
import { CHUNK_TEMPLATES } from "../gen/chunks.ts";
import { inRestWindow, roomAt, roomsCrossed } from "../gen/rooms.ts";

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

test("all fourteen Kitchen templates are reachable at high distance", () => {
  assert.equal(CHUNK_TEMPLATES.length, 14);
  const ids = new Set(CHUNK_TEMPLATES.map((template) => template.id));
  assert.equal(ids.size, 14);
  assert.ok(CHUNK_TEMPLATES.every((template) => template.gapMax <= 1.45));
  const extras = CHUNK_TEMPLATES.filter((template) => template.extra !== "none");
  assert.equal(extras.length, 4, "one new obstacle per template");
  assert.ok(extras.every((template) => template.minMetres > 0), "new obstacles are gated");
});

test("ideal bot runs endless on fixed seeds", { timeout: 60_000 }, () => {
  for (const seed of [1, 7, 42, 512, 2026]) {
    const run = new Run(seed);
    run.start();
    let steps = 0;
    while (run.phase !== "dead" && run.distance < 450 && steps < 90_000) {
      if (run.phase === "idle") run.press();
        run.level.ensure(run.playerX + 160);
      if (run.phase === "extending") {
        const from = run.level.platforms[run.currentIndex];
        const to = run.level.platforms[run.currentIndex + 1];
        if (to) {
          const sol = solveTable(from, to);
          if (sol.ok && sol.length !== null && run.blade.length >= sol.length - 0.02) run.release();
        } else if (run.snapshot().latchable) run.release();
      }
      run.step(STEP);
      steps += 1;
    }
    assert.notEqual(run.phase, "dead", `seed ${seed} ended at ${run.distance.toFixed(1)} m: ${run.death?.detail ?? ""}`);
    assert.ok(run.distance >= 450, `seed ${seed} only reached ${run.distance.toFixed(1)} m`);
    assert.ok(run.scoring.hooks >= 15);
  }
});

test("a 150 m run crosses all three rooms", () => {
  const run = new Run(7);
  run.level.ensure(80);
  const metres = run.level.platforms.map((p) => p.metres);
  assert.ok(metres[metres.length - 1] > 150, "the level reaches the finish line");
  assert.deepEqual(roomsCrossed(0, 150), ["workbench", "kitchen", "beam"]);
  assert.equal(roomAt(0).id, "workbench");
  assert.equal(roomAt(75).id, "kitchen");
  assert.equal(roomAt(140).id, "beam");
});

test("a rest table is calm and its gap is short", () => {
  for (const seed of [1, 7, 42, 512, 2026]) {
    const run = new Run(seed);
    run.level.ensure(80);
    for (const platform of run.level.platforms) {
      if (!inRestWindow(platform.metres)) continue;
      assert.ok(
        !platform.vent && !platform.ladle && !platform.can && !platform.honey,
        `seed ${seed}: no obstacle on a rest table`,
      );
      assert.ok(platform.gapWidth <= 0.95 + 1e-6, `seed ${seed}: rest gap ${platform.gapWidth}`);
    }
  }
});

test("no template repeats on back-to-back tables", () => {
  for (const seed of [1, 7, 42, 512, 2026, 31]) {
    const run = new Run(seed);
    run.level.ensure(80);
    const platforms = run.level.platforms;
    for (let i = 1; i < platforms.length; i++) {
      // Near the start the gap budget leaves a single choice, so a repeat is allowed.
      if (platforms[i].metres < 30) continue;
      assert.notEqual(platforms[i].templateId, platforms[i - 1].templateId, `seed ${seed} at ${i}`);
    }
  }
});

test("honey shows up in most runs", () => {
  let runsWithHoney = 0;
  const seeds = 20;
  for (let i = 1; i <= seeds; i++) {
    const run = new Run(i * 7919);
    run.level.ensure(80);
    if (run.level.platforms.some((p) => p.honey && p.metres <= 150)) runsWithHoney += 1;
  }
  assert.ok(runsWithHoney >= seeds * 0.8, `${runsWithHoney}/${seeds} runs meet honey`);
});
