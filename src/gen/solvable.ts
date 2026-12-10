/**
 * Pure solvability checks used by the runtime guard and the 10,000-seed test.
 * The ideal-bot check below uses the same reach inequality the generator uses.
 */

import { LevelGenerator } from "./generator.ts";
import { gapSolvable, requiredReach, rhoAt } from "./budget.ts";
import type { PlatformSpec } from "./types.ts";
import { STANDOUT } from "../sim/constants.ts";

export interface GapCheck {
  index: number;
  gap: number;
  required: number;
  limit: number;
  rho: number;
  ok: boolean;
}

export function checkPlatform(platform: PlatformSpec): GapCheck {
  const limit = rhoAt(platform.metres) * STANDOUT;
  const required = requiredReach(platform.endX, platform.anchor.x);
  return {
    index: platform.index,
    gap: platform.gapWidth,
    required,
    limit,
    rho: rhoAt(platform.metres),
    ok: required <= limit + 1e-6,
  };
}

export interface SeedCheck {
  seed: number;
  ok: boolean;
  platforms: number;
  failures: GapCheck[];
}

/** Generate one run and prove every gap is inside the current reach budget. */
export function verifySeed(seed: number, platformCount = 40): SeedCheck {
  const level = new LevelGenerator(seed);
  level.ensure(level.platforms[0].startX + platformCount * 5);
  const subset = level.platforms.slice(0, platformCount);
  const failures: GapCheck[] = [];
  for (let i = 0; i < subset.length - 1; i++) {
    const check = checkPlatform(subset[i]);
    if (!check.ok || !gapSolvable(subset[i].endX, subset[i].anchor.x, subset[i].metres)) {
      failures.push(check);
    }
  }
  return { seed, ok: failures.length === 0, platforms: subset.length, failures };
}
