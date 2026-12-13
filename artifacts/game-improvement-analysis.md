# Tape Measure Snap: Game Improvement Analysis

## Current State (from kitchen-ledger.md)

### What's Built
- Deterministic physics runner with folding blade mechanics
- 150 m fixed "Kitchen slice" (workbench 0-50, kitchen 50-100, beam 100-150)
- 4 obstacle types: vent, ladle, can, honey (spatial rules, not timed)
- Per-room palettes and window shapes (step 6c)
- Art dressing: pegboard/hooks/bulb (workbench), rebar/safety line (beam), blade tip droop/whip
- 5 synth voices: steam, clang, rattle, squelch, save
- 31/31 tests pass
- Build: 170.6 KB gzip
- 5 seeds clear: 375/350/350/350/350 m
- Draw calls: 41 (one over 40 budget - brass dressing bucket)
- FPS: 50-59 on emulator (GPU translation cap, not game code)
- Audio: not verified/clipping unproven

### What's Missing (Compared to Endless Runner Leaders)

#### 1. **Infinite Progression**
- **Current**: Fixed 150 m slice, ends at zone
- **Subway Surfers**: Monthly World Tour (new city each run), infinite distance with progressing difficulty
- **Temple Run**: Endless ruins, chase mechanic with increasing speed
- **Gap**: Game stops at 150 m; no endless mode

#### 2. **Progression Systems**
- **Current**: No unlockables, no upgrades, no collections
- **Subway Surfers**: Characters, boards, power-up upgrades, collections, daily/seasonal events
- **Temple Run**: Characters, power-ups, objectives (distance/score/coins)
- **Gap**: No long-term goals beyond individual run distance

#### 3. **Engagement Loops**
- **Current**: Single "try again" loop based on distance
- **Subway Surfers**: 
  - Short-term: coins, 3-mission sets, personal best
  - Long-term: unlock characters/boards, upgrade boosts, fill collections, achievements
  - Recurring: daily events, login rewards, Season Hunts
  - Social: leaderboard medals, friend comparison, weekly Top Run
- **Temple Run**: Brief repeatable runs, score competition, one-handed controls
- **Gap**: No mission system, no collections, no recurring events, no social features

#### 4. **Visual Variety & Evolution**
- **Current**: Per-room palette tinting, shared textures, same obstacle sprites
- **Subway Surfers**: World Tour (new city monthly), themed characters/boards, bright cartoon style
- **Temple Run**: 3D ruins, cliffs, pursuing creatures, distinct visual theme
- **Gap**: No visual evolution over distance, same assets reused

#### 5. **Difficulty Scaling**
- **Current**: Fixed generation, tightest margin 0.1115 (long-saw), 0 unsolvable seeds
- **Subway Surfers**: Speed increases gradually, hazard density increases, power-ups appear later
- **Temple Run**: Turns become tighter, obstacles denser, speed ramps after certain distance
- **Gap**: No progressive difficulty; same generation pattern indefinitely

#### 6. **Audio Feedback**
- **Current**: Synth voices implemented but not verified for clipping
- **Subway Surfers**: Distinct sound effects for jumps, crashes, power-ups, coin collection
- **Temple Run**: Audio cues for turns, obstacles, coin collection
- **Gap**: Audio not tested; no confirmation of no clipping

## Recommendations: Making the Game Infinite but Evolving

### Phase 1: Endless Room Generation (Modify `src/gen/`)

**Extend room cycle infinitely:**
- Keep workbench/kitchen/beam rotation but add tiers
- After 150 m, continue with "Tier 2" rooms (smaller gaps, more obstacles)
- Each tier increases difficulty: faster speed, tighter gaps, more frequent obstacles

**Tiered difficulty formula:**
```
Tier = floor(distance / 150) + 1
Speed multiplier = 1 + Tier * 0.1  // 10% faster per tier
Gap minimum = max(0.62, 0.8 - Tier * 0.02)  // gradually tighter
Obstacle weight increase = Tier * 0.1  // more obstacles per room
```

### Phase 2: Progression Systems

**Power-ups (like Subway Surfers hoverboards):**
- `steam_boost`: Temporary speed increase, leaves steam trail
- `magnet`: attracts nuts for 5 seconds  
- `blade_protect`: Prevents fold for 3 seconds
- `score_multiplier`: ×2 score for 10 seconds

**Unlockable items:**
- 5 blade skins (toggle brass/dark/steel appearance)
- 3 ruler designs (different print styles)
- 4 background themes (kitchen, workshop, industrial, futuristic)

**Mission system (3 active at a time):**
- Distance milestones: "Clear 50 m", "Clear 100 m"
- Obstacle avoidance: "Avoid 10 vents", "Slide past 5 honey patches"
- Nut collection: "Collect 20 nuts in one run"
- Combo goals: "Maintain combo for 30 s"

### Phase 3: Visual Evolution Over Distance

**Milestone-based theme changes (every 50 m):**
- 0-50 m: Workbench (current)
- 50-100 m: Kitchen counter (current)
- 100-150 m: Beam (current)
- 150-200 m: Industrial zone (dark palette, metal textures)
- 200-250 m: Outdoor courtyard (daylight, green plants)
- 250-300 m: Night kitchen (warm lights, shadowed corners)
- 300+ m: World Tour cities (rotate: Paris, Tokyo, NYC, London)

**Per-distance window styles** (already have the framework in `ROOM_WINDOWS`):
- Workbench: wide sash (already)
- Kitchen: tall narrow (already)
- Beam: low industrial strip (already)
- Add new window styles for future tiers

### Phase 4: Difficulty Scaling

**Progressive parameters (starting at 150 m):**
| Distance | Speed Mult | Gap Min | Obstacle Weight |
|----------|-----------|---------|-----------------|
| 0 m      | 1.0       | 0.62    | Base            |
| 150 m    | 1.1       | 0.60    | +0.1            |
| 300 m    | 1.2       | 0.58    | +0.2            |
| 450 m    | 1.3       | 0.55    | +0.3            |
| 600+ m   | 1.4+      | 0.50    | +0.4 per 150 m  |

**Speed ramp formula:**
```
vx_base = 4.2 + (distance / 150) * 0.5
```
This gives 4.2 → 5.2 units/second over 150 m, matching Subway Surfers' gradual speed increase.

### Phase 5: Audio Polish

**Verify and fix clipping:**
- Test all 5 synth voices with maximum parameters
- Add amplitude limiting to Web Audio output
- Ensure distinct sounds for each obstacle type:
  - Vent: steam whoosh
  - Ladle: metallic clang
  - Can: rattle shake
  - Honey: squelch sliding sound
  - Save: rising three-note sting

### Phase 6: Social & Collection Features (Future)

**Leaderboard (after infinite mode is stable):**
- Weekly top runs per distance tier
- Friends comparison (via integration)
- Personal best tracking per seed

**Collection tracking:**
- Nuts collected total across runs
- Obstacles avoided streak
- Mission completion progress

## Implementation Priority

1. **Infinite generation** (modify `generator.ts` to continue past 150 m with tiers)
2. **Speed ramp** (add distance-based speed increase in `run.ts`)
3. **Power-ups** (add 3 simple abilities in `sim/` with synth triggers)
4. **Mission system** (add `src/test/missions.ts` with 3 active challenges)
5. **Unlockables** (add localStorage tracking in `main.ts`)
6. **Visual milestones** (add theme changes at 150 m intervals in `environment.ts`)
7. **Audio verification** (test clipping, fix if needed)

## Maintaining the Fold Rule

All changes must keep the fold rule unchanged: same moment model, same STANDOUT 1.8, same launch physics. The deterministic simulation (GRAVITY 10.5, LAUNCH_LIFT 4.1, etc.) must produce byte-identical results across the five seeds.

## Evidence Requirements

After each change:
- Run `npm run typecheck` - must pass
- Run `npm run test` - all 31+ tests must pass
- Run `npm run build` - check gzip size (keep under 175 KB)
- Re-prove replay bot on seeds 1, 7, 42, 512, 2026 at 150 m
- Check draw calls stay ≤40 (move brass dressing to wood bucket if needed)