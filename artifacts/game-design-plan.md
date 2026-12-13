# Tape Measure Snap — Game Direction & Systems Plan

## 1. Design Brief
- **Player promise:** You are a spring-loaded steel tape measure racing across an endless sunlit kitchen counter; unspool just far enough to hook anchors and slingshot over hazards before the pursuing wet sponge catches you.
- **Target feeling:** Snappy mechanical tension on hold, crisp metallic relief on latch, weightless arc flight, immediate consequence on mistakes.
- **Primary verb:** Hold (unspool blade, build bending moment `S = M / M_crit`) -> Release (latch anchor inside assist cone/coyote/buffer and launch; otherwise snap-retract).
- **Secondary verbs:** Time releases to avoid swinging ladles and rolling cans; deliberately aim early/late inside the latch window to clear vents/honey and snag aerial nuts or power-ups.
- **5–30s loop:** Read next counter gap + anchor + obstacle -> hold to extend blade -> release on latch telegraph -> fly through nuts/power-up -> land/slide -> chain combo (`x1..x5`).
- **1–5 min escalation:** Workbench (0–50m: learn hook + steam vents) -> Kitchen Counter (50–100m: coffee spills, band saws, swinging ladles) -> Beam (100–150m: rolling cans, honey slicks, wider gaps) -> Endless Tiers 2+ (faster sponge, denser hazards, 50m palette shifts).
- **Fail & retry:** Instant readable cause (`Coffee`, `Saw`, `Folded`, `Caught` + exact diagnostic), 1-tap `Run it back` / `R`.
- **Skill ceiling:** High-stability close calls (`>= 85%`) award `+20` bonus; chaining clean hooks keeps `x5` combo; managing `Steam` / `Magnet` / `Protect` power-ups turns risky hazards into score streaks.

## 2. Core Loop Contract
> Player **holds and releases** the steel blade to **hook anchors and cross counter gaps** while **the pursuing sponge, moment-fold limit, and surface/aerial hazards** create risk; success grants **distance, combo multiplier, nuts, and power-ups**, while failure triggers **instant physics aftermath and immediate retry**.

## 3. Root-Cause Bug Inventory & Fixes
1. **One-platform hazard offset (`generator.ts` vs `run.ts`)**:
   - *Bug:* `generator.ts` stored hazards meant for `platform[i+1]` (`puddle`, `saw`, `vent`, `can`, `honey`) onto `platform[i]`, while `run.ts` checked `next.ladle`, `next.vent`, `here.can`, `here.honey`, `next.honey`. Generated ladles, vents, cans, and honey NEVER triggered on the platforms where they rendered!
   - *Fix:* Each `PlatformSpec` owns its own counter surface hazards (`puddle`, `saw`, `vent`, `can`, `honey`) using its own `[startX, endX]`, plus its entry-gap `ladle`. `run.ts` checks `here` for standing hazards (`can`, `honey`, `vent`, `saw`, `puddle`) and `next` for landing/entry hazards (`ladle`, `vent`, `honey`, `saw`, `puddle`).
2. **Rolling Can (`can`) time & direction (`hazards.ts`, `generator.ts`, `run.ts`)**:
   - *Bug:* Used global `this.time` (0..60s+), so past 100m cans had rolled 15m off-screen before arrival; also rolled left from `startX + 1.35` away from `standX`.
   - *Fix:* Track `canTime` from entering the platform (`settle()`), support `dir: 1 | -1` (default `-1` for existing tests, `+1` in generator so cans spawn at `startX + 0.3` and roll right toward `standX` along the counter!). Sync renderer `placeExtras` to `run.canElapsed`.
3. **Ladle height & fairness solver (`generator.ts`, `fairness.ts`)**:
   - *Bug:* `ladle` sat at `endX + gap*0.5, y = 0.66`, where all jump trajectories pass at `0.60..0.63m`, and `solveTable` never checked hazards.
   - *Fix:* Place generated `ladle` at `startX + 2.4, y = 0.95, r = 0.19` (where early/mid releases duck under at `0.52..0.69m` and late releases clip `0.82m`), and include `ladle`, `vent`, `honey`, `saw`, `puddle` inside `solveTable` so every generated table has a guaranteed clearable trajectory.
4. **Coffee spill & Band Saw (`environment.ts`, `run.ts`)**:
   - *Bug:* Coffee puddle rendered at `FLOOR_Y` (`-0.76`) buried inside the cabinet; only 1 pooled puddle/saw existed; landing directly onto a saw/coffee on the counter did not trigger!
   - *Fix:* Instance up to 8 puddles at `y = 0.012` on the counter top and up to 8 saws at `y = 0.19` on the counter lip; check `saw` & `puddle` in `groundHazard` on landing/slide too.
5. **Power-ups (`powerups.ts`, `run.ts`, `environment.ts`)**:
   - *Bug:* `run.ts` checked `(standX + 0.4, 0.75)` while renderer drew at `(endX - 0.62, 0.44)` (74cm mismatch!); `protect` only shaved 0.5s off a non-lethal safe fold; `steam` added +0.3 speed risking overshoots; `magnet` didn't visibly pull nuts or assist latch.
   - *Fix:* Shared `powerPosition(p)` at `(p.endX - 0.65, 0.44)`. `protect` acts as a true 1-hit shield against ANY hazard, fold-into-hazard, missed landing, or sponge catch (with emerald aura + shield shatter!). `steam` triggers a fast jet hop that pushes the sponge back `1.8m`, grants `+30` score, and lands safely inside the target table. `magnet` visibly pulls nearby nuts into the casing for `8s` and adds `+0.12m` latch assist.
6. **Feedback & Feel (`main.ts`, `hud.ts`, `synth.ts`)**:
   - Add `"CLOSE CALL +20"` / `"SHIELD SAVED!"` / `"STEAM BOOST!"` / `"MAGNET!"` crisp cue feedback, HUD combo/nut pop animations, diegetic `"RELEASE!"` early-table anchor cue, blade tension audio tick near fold, and UI click SFX.
