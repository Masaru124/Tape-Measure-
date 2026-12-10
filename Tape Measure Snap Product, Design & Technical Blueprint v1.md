# Tape Measure Snap: Product, Design & Technical Blueprint v1

A YouTube Playables physics runner. This document covers a critical review of the earlier plan, the PRD, mechanics spec, architecture, infinite level generation, engagement design, UI/UX, monetization, phased roadmap, QA and risks. Platform rules below were checked against Google's published Playables documentation (certification requirements and SDK reference). Everything marked **TUNE** is a starting value to be tested, not a fact.

## 0. Critical review of the pasted blueprint

The pasted plan has a good hook but several claims are wrong or risky. Fix these before you build further.

| Claim in pasted plan | Reality (per Google's docs) | Action |
| --- | --- | --- |
| `ytgame.ads.requestAd({adFormat:'REWARDED'})` | No such function. The SDK exposes `ytgame.ads.requestInterstitialAd()` and `ytgame.ads.requestRewardedAd(rewardId)` which resolves to a boolean. Both are **public preview, subject to change**. | Wrap in one `ads.ts` module so a future API change touches one file. |
| "Hard limit 3 MB gzipped" | Hard limits are: initial bundle < 30 MiB, total < 250 MiB, any file < 30 MiB. *Recommended*: initial < 15 MiB, each file < 512 KiB, load and interactive in < 5 s. 3 MB is your own goal, which is fine and sensible. | Keep your 3 MB self-budget; every single file ideally under 512 KiB, so code-split if the JS bundle exceeds it. |
| Call `firstFrameReady()` and `gameReady()` right after the first render | `firstFrameReady()` is for when you show a loading/splash screen. `gameReady()` must be called **only when the game is interactive** (main menu or playable) and not while non-interactive screens show. YouTube keeps its spinner until `gameReady()`. | `firstFrameReady()` at first paint of a splash; `gameReady()` only when the title screen accepts taps. |
| Saves: use saveData/loadData | Correct, and stricter than stated: it is the *only* allowed save mechanism, you **must await `loadData` before any `saveData`** (else rejected), saves must be < 3 MiB (aim < 500 KiB), and new builds must read old saves without crashing. | Versioned save schema (section 5.4). Do not use localStorage in production (only as a dev-browser fallback). |
| Rewarded "Reinforce & Continue?" countdown | Rewarded ads must be strictly opt-in via a clearly labeled button, never auto-launch, and must not block progress: the player must always have a clear way to continue without watching. | Show a button, plus an equally visible "No thanks" button. No auto-trigger from a timer. |
| Interstitial "on clearing a zone transition" | Interstitials only at natural breaks between different content screens (after level end, after game over), never during active gameplay. A mid-run zone change in an endless runner is active gameplay. | Interstitials only on the game-over to results transition, frequency-capped. Also: the interstitial promise gives no guarantee an ad shows, so never reward the player for it. |
| "Add a mute button" (implied by synth.setMuted) | Games SHOULD NOT show an overall mute button; you must respect YouTube mute via `isAudioEnabled` / `onAudioEnabledChange`, system mute and device volume. Separate music/SFX sliders are allowed. | No global mute button. Optional SFX/Haptics toggles in settings. |
| Euler-Bernoulli *buckling* | A tape standing out fails by **local folding at the root** when bending moment exceeds the blade's capacity, not by column (Euler) buckling. The right model is a cantilever bending-moment check (section 4.2). | Use moment-based fold: it is simpler, and it gives a readable "stability" meter. |
| "Zero network calls" skill rule, Three.js size, 75 degree buckle, 1.8 m standout | I could not confirm Playables forbids all network use, but zero is the simplest rule and costs you nothing here. Three.js tree-shaken size, and all physics numbers, are estimates. | Keep zero network. Measure size with Google's Playables bundle analyzer. Treat physics numbers as TUNE. |
| Skill repos (threejs-game-skills, claude-game-skills, etc.) | I did not verify these exist, are maintained, or are safe. A skill is instruction text an agent follows, so a bad one is a supply-chain risk. | Read each SKILL.md before installing. They are optional; your own CLAUDE.md with this document is better. |

**Three deeper design gaps the pasted plan does not solve:**

1. **No fail pressure besides hazards.** If the only danger is bad extension, a careful player can stall forever. You need a force that keeps the player moving (section 4.6).
2. **Finite zones contradict "infinite".** Zones 1 to 3 end at 600 m. Endless play needs a chunk-based generator with cycling biomes (section 6).
3. **Upgrades can trivialize the game.** A stiffness upgrade that lets you reach further makes gaps easy unless difficulty is designed around it (section 6.5).

**Stack note:** you already built a basic version, so do not rewrite. The game is a side view; a 2D renderer would also work, but Three.js is fine if it holds 60 fps on a mid-range Android WebView. Decide by *measuring*, not by preference (Phase 0).

## 1. Product vision

**One-liner:** Stretch a real-feeling steel tape across a messy room, and snap yourself forward before the blade folds.

**Design pillars** (every feature must serve at least two, and break none):

1. **Tactile truth.** The blade behaves the way people already know a tape measure behaves. No tutorial text.
2. **One thumb, one decision.** Hold to extend, release to commit. All depth comes from *when* you release.
3. **Risk you can read.** The player can always see how close the blade is to folding (the blade visibly sags, a stability cue rises). Deaths feel fair.
4. **Instant one-more-try.** Death to next attempt in under 1.5 seconds.
5. **Sound is half the game.** Ratchet ticks, snap, clack: the ASMR is the retention engine and the shareable moment.

**Target player:** casual mobile players on YouTube (many on mid-range Android), sessions of 1 to 5 minutes, often with sound off at first (YouTube mute). The game must be fun *and readable muted*: use visual feedback (blade whip, camera kick, particles, haptics) for everything the audio does.

## 2. Core loop

- **Second loop (2 to 4 s):** hold, watch blade extend and sag, judge the gap, release when hooked.
- **Run loop (30 to 120 s):** chain hooks, collect nuts, keep ahead of the pressure force, build a combo, die, see result.
- **Session loop (3 to 10 min):** spend nuts on an upgrade, try to beat best distance or a daily seed, unlock a tape skin.
- **Return loop (days):** daily seed, collection goals, mastery targets.

## 3. Product Requirements (PRD)

### 3.1 Goals and non-goals

**Goals**

- Pass YouTube Playables certification on first submission.
- First interactive frame under 5 s on a mid-range Android phone; stable 60 fps.
- A new player understands the mechanic in under 10 seconds without words.
- Endless play with a difficulty curve that stays fair and keeps varying.

**Non-goals (v1)**

- Multiplayer, user accounts, server leaderboards (the platform shows scores from `sendScore`).
- Real-money items (not allowed off-platform; keep all rewards in-game only and non-tradeable).
- Large art assets. Everything is procedural.

### 3.2 Features by priority

| ID | Feature | Priority |
| --- | --- | --- |
| F1 | Blade extend/release/retract with cantilever fold | P0 |
| F2 | Hook anchors (screws, ledges, magnets) with slingshot launch | P0 |
| F3 | Pressure force that ends stalling | P0 |
| F4 | Procedural endless chunk generator with solvability guarantee | P0 |
| F5 | Hazards: spill, band saw, wind, wire | P0 |
| F6 | Hit-stop, shake, whip animation, particles, procedural audio | P0 |
| F7 | Platform integration: ready, pause/resume, audio, save, score | P0 |
| F8 | Nuts currency and 3 upgrades | P1 |
| F9 | Combo and risk scoring | P1 |
| F10 | Opt-in rewarded revive and 2x nuts; capped interstitial | P1 |
| F11 | Daily seed run | P1 |
| F12 | Tape skins and set-collection goals | P2 |
| F13 | Mutator rotations for late-game variety | P2 |
| F14 | Ghost marker of best run | P2 |

### 3.3 Success metrics (targets to calibrate, not benchmarks)

| Metric | Initial target |
| --- | --- |
| Time to first interaction | < 3 s (limit: 5 s) |
| First run reaches first hook | > 90% of new players |
| Median first-session runs | >= 5 |
| Average run length | 45 to 90 s |
| Upgrade-purchase rate in session 1 | > 50% |
| Frame time p95 on mid-range Android | < 16.6 ms |

Use Playables developer-portal data where available, plus your own playtests. Do not add external analytics.

## 4. Gameplay specification

### 4.1 State machine

`BOOT > TITLE > READY > EXTENDING > (LATCHED_HOLD | MIDAIR_HOLD) > (SLINGSHOT | RETRACT) > (EXTENDING | FOLDED | DEAD) > RESULTS > READY`

| State | Entry | Exit |
| --- | --- | --- |
| EXTENDING | pointerdown | pointerup, fold, or tip latches |
| LATCHED\_HOLD | tip latches an anchor while held | pointerup (launch) |
| SLINGSHOT | release while latched | casing arrives at anchor |
| RETRACT | release while unhooked | blade fully in |
| FOLDED | moment exceeds capacity | blade drops, hazard check, death or recover (4.5) |
| DEAD | hazard contact, pressure force hit, fell off | results screen |

### 4.2 Blade model (side view, deterministic)

Treat the blade as a cantilever fixed at the casing mouth, length `L`, weight per length `w`.

- Root bending moment: `M = 0.5 * w * L^2 + F_tip * L` (second term: wind or carried weight).
- Capacity: `M_crit = 0.5 * w * L_stand^2` where `L_stand` is the *standout* (base 1.8 m, TUNE; stiffness upgrade raises it with diminishing returns).
- **Stability ratio** `S = M / M_crit`. Visual sag grows with S (use a smooth curve such as `sag = S^2 * sagMax`). Warning cues at S = 0.7, 0.85, 0.95. Fold at S >= 1.
- Aim angle `theta`: a slight upward tilt costs extra moment (use `w * L * cos(theta)`), so reaching a high ledge is riskier. This gives vertical decisions for free.
- Fold response: flatten the U-profile at the hinge over \~80 ms, then rotate the blade downward about the hinge (angular acceleration, not a fixed 75 degrees).

**Extension speed:** `v = min(vMax, a * tHeld)`. Start `a = 6 m/s^2`, `vMax = 3.5 m/s` (TUNE). Fast extension reaches gaps sooner, but the unavoidable overshoot window is shorter than the sag warning, which is the core skill test.

### 4.3 Latching

- Anchors have a latch radius `r_l = 0.12 m` (TUNE) plus the magnet upgrade. A tip within `r_l` of an anchor, moving slower than a threshold or sweeping past it, latches.
- **Latch assist (forgiveness):** a cone of +/-12 degrees around the aim direction toward the nearest anchor grants a pull toward it. Shrink slightly with difficulty, never to zero.
- **Coyote time:** 90 ms after the tip passes an anchor, a latch still succeeds.
- **Input buffer:** a release pressed up to 100 ms before a latch becomes valid is honored on latch.

### 4.4 Slingshot launch

- Launch speed `v_launch = v_base + k_s * L` (longer reach, faster launch: reward for risk). Start `v_base = 4 m/s`, `k_s = 3 /s` (TUNE).
- Casing travels a taut line to the anchor, then makes a short ballistic hop and must land on a surface. Landing short of surface in a gap is death.
- Chaining: pressing again within 400 ms of landing keeps momentum and increments the combo.

### 4.5 Fold, recovery and death

- If the folded blade lands on a safe surface it simply drops and retracts (time lost, combo reset). If it lands in a hazard it dies. This makes folds punishing but not always fatal, which keeps runs long.
- **Retract without hook:** the blade whips back with a clack; combo resets; no death. Wasted time matters because of the pressure force.

### 4.6 Pressure force (fixes the stalling gap)

A moving threat advances from behind the casing: a sponge wipe line in the kitchen, a sweeping broom in the garage, a rising wind gust band on the roof. It moves at `p(s)` m/s that rises with distance (6.1). Hooking and slingshotting advance the player faster than the threat; stalling or folding lets it catch up. The threat never speeds up beyond what skilled chaining can outrun.

### 4.7 Scoring

`score = distance (m) + 5 * hookCount * comboMultiplier + bonuses`.

- Combo multiplier increases per chained hook, capped (x5), resets on retract or fold.
- **Risk bonus:** hooking when S > 0.85 pays extra ("close call"). This turns the fold meter into the scoring game.
- Send `ytgame.engagement.sendScore` with a single consistent dimension (distance-based best), and keep it identical to your saved best.

## 5. Technical architecture

### 5.1 Module layout

```
src/
  main.ts                 boot, ready sequencing
  core/   loop.ts (fixed step)  rng.ts (seeded)  input.ts  state.ts  pool.ts
  sim/    bladeSolver.ts  latch.ts  casing.ts  pressure.ts  hazards.ts  scoring.ts
  gen/    chunks.ts  budget.ts  solvable.ts  biomes.ts  mutators.ts
  render/ bladeMesh.ts  rulerTexture.ts  props.ts  particles.ts  camera.ts  hud.ts
  audio/  synth.ts  mixer.ts
  meta/   upgrades.ts  economy.ts  skins.ts  daily.ts
  platform/ youtube.ts  ads.ts  save.ts   (the ONLY files that touch ytgame)
  ui/     screens.ts  layout.ts  a11y.ts
  test/   sim.test.ts (headless)  gen.test.ts (headless)
```

**Key rule:** `sim/` and `gen/` have no rendering, audio or platform imports. They run headless in Node. That lets you unit-test physics, replay seeds, and *simulate thousands of generated levels* for solvability.

### 5.2 Game loop

- Fixed physics step at 120 Hz with an accumulator, render at display rate with interpolation. Clamp frame delta (e.g. 50 ms) so a tab switch cannot explode the simulation.
- On `onPause`: stop the loop, rendering, audio (suspend `AudioContext`), timers, everything. Resume only on `onResume`. This is a certification MUST.
- Seeded PRNG (e.g. mulberry32) for all generation so any run is reproducible from `(seed, input log)`. Debug bonus: record the input log to replay bugs.

### 5.3 Platform wrapper (`platform/`)

```ts
const inYT = typeof ytgame !== 'undefined' && ytgame.IN_PLAYABLES_ENV;
// firstFrameReady() when splash shows; gameReady() when TITLE accepts taps.
// onPause/onResume -> loop + audio. onAudioEnabledChange -> master gain.
// saveData(string)/loadData(): await load first, then save at milestones.
// ads: requestInterstitialAd(); requestRewardedAd('rw_revive') -> boolean.
// health.logError()/logWarning() for caught failures.
```

Every call is guarded and try/caught so the game also runs in a plain browser for development, with a localStorage fallback *only* when `inYT` is false. Audio must start only after a user gesture (browser autoplay rules) and obey `isAudioEnabled`.

### 5.4 Save schema (versioned, \~1 KB)

```json
{ "v": 1, "best": 0, "nuts": 0, "up": [0,0,0], "skin": 0,
  "skins": [1], "daily": {"d": "2026-12-10", "best": 0}, "stats": {"runs": 0},
  "seen": {"tut": 0} }
```

Rules: migrate by `v`, ignore unknown fields, never throw on a missing field. Save on: run end, upgrade purchase, skin unlock. Do not save every frame. Keep `best` equal to the last `sendScore` best.

### 5.5 Performance and memory budgets

| Budget | Target |
| --- | --- |
| Initial JS gzipped | < 400 KB goal; any file < 512 KiB |
| Time to interactive | < 3 s on mid-range Android |
| Draw calls | < 60 |
| Per-frame allocations | \~0 (object pools for particles, props, chunks) |
| JS heap | far below the 512 MB crash limit |
| Frame time | < 12 ms p95 |

Tactics: pool chunk objects and recycle behind the camera; use a single dynamic BufferGeometry for the blade (update vertices in place); build the ruler texture once at boot on an offscreen canvas; cap devicePixelRatio (e.g. 2) and add an adaptive quality step that lowers resolution if frame time stays high.

Bundle checklist: relative paths only; filenames use only letters, digits, `_`, `-`, `.`; under 8000 files; run Google's bundle analyzer.

### 5.6 Procedural audio (Web Audio)

- **Ratchet tick:** short noise burst through a bandpass (\~3 to 5 kHz) with a fast exponential decay, one per 2 cm of extension, pitch jittered +/-3% so it never sounds mechanical.
- **Latch:** low sine thud (\~120 Hz) plus a metallic click (two detuned square partials with a fast decay).
- **Snap/whip:** downward filtered noise sweep plus a high ping; map loudness to retraction speed.
- **Fold:** pitch-dropping triangle wave with noise, short.
- All through one master gain controlled by `onAudioEnabledChange`; cap simultaneous voices (about 8) to protect weak devices.

## 6. Infinite levels and difficulty

### 6.1 The honest truth about "infinite difficulty"

Humans have a ceiling, so a difficulty that increases forever eventually becomes impossible, and impossible is not addictive. The correct goal is **infinite *variety* at a difficulty that saturates just beyond skilled-human limit**, with a separate leaderboard-style challenge from precision and combo, not from raw impossibility.

**Difficulty scalar** (distance `s` in meters): `d(s) = 1 - exp(-s / S0)` with `S0 ~ 1200 m` (TUNE). It rises quickly early, flattens later. Layer **mutators** on top: every \~600 m, add one more modifier (section 6.4). This keeps late runs fresh without exceeding the human ceiling.

### 6.2 Chunk-based generation

The world is a sequence of chunks, each 12 to 25 m long, generated ahead of the camera and recycled behind it.

A **chunk template** specifies: platform layout, anchor positions, hazard slots, nut placements, and a *cost* `C`. Templates are hand-authored as tiny data (a few dozen bytes each) with parameterized gaps and heights, so the bundle stays small. Aim for 25 to 40 templates across 3 biomes, which with parameter jitter yields effectively unlimited layouts.

**Selection algorithm per chunk:**

1. Compute budget `B = Bmin + (Bmax - Bmin) * d(s)`.
2. Pick the pacing role for this chunk from the sawtooth below.
3. Draw templates from the current biome (weighted by role), parameterize gaps/heights from `d`, reject any with cost outside `[0.8B, 1.1B]`.
4. Run the solvability check (6.3). If it fails, re-roll (bounded tries, then fall back to an always-safe template).

### 6.3 Solvability guarantee

Never ship a level you cannot prove passable. Use the *same* `bladeSolver` the game uses:

- **Static check at build time:** for each template and each parameter extreme, simulate an ideal bot and confirm a pass.
- **Runtime check:** for each gap, required reach `L_req = gapDistance + hookMargin` must satisfy `L_req <= rho(d) * L_stand_effective`, where `rho(d)` runs from 0.45 (easy) to 0.92 (hard) of the *base* standout. Never above 0.95, so there is always a skill-possible window.
- **Property test:** generate 10,000 seeds headless, run the bot over each, and fail the build if any seed is unwinnable. This is the single most valuable test in the project.

### 6.4 Difficulty axes (vary several, not one)

| Axis | Easy | Hard |
| --- | --- | --- |
| Gap width / `rho` | 0.45 | 0.92 |
| Anchor size (latch radius) | generous | tight |
| Hook height variance | flat | steep up/down |
| Hazard density and timing windows | sparse, slow | dense, rhythmic |
| Pressure speed `p(s)` | slow | near player chain speed |
| Wind / external force | none | gusts with warning |
| Visibility / clutter | clean | cluttered background |

Mutators (late game, one new per \~600 m, rotating): **Gusts** (lateral force on extended blade), **Slick** (casing slides on landing), **Rhythm saws** (hazards follow a beat), **Heavy blade** (lower `L_stand` but bigger launch), **Dim** (limited visible range ahead, shown by a spotlight).

### 6.5 Upgrades without trivializing difficulty

- Cap each upgrade at about +25 to 30% of base, with diminishing returns per level (`cost = base * 1.45^level`).
- Define generator difficulty in **absolute** meters, not as a fraction of the player's stat. Early on, upgrades feel strong; after the cap and `d(s)` ramp, skill dominates.
- Make upgrades **sidegrades** where possible: *Stiffness* (reach), *Spring* (launch speed, slightly harder to control), *Magnet* (latch radius, but also snaps to unwanted anchors). Trade-offs keep choices interesting.
- Prestige/extras after the caps go to **cosmetics** (tape skins, ruler decals, click-sound packs), never power.

### 6.6 Pacing: the sawtooth with rests

```
difficulty within run:   /|  /|   /|    (teach > test > twist > REST)
                        / | / |  / |
```

Every 4 to 5 chunks: a **rest chunk** (low risk, lots of nuts, a satisfying chain), then a **spike** chunk that tests the skill just practised. Introduce each hazard in a safe form first (one saw far from the path), then combine. Never place two *new* elements in the same chunk.

### 6.7 Mild dynamic difficulty adjustment (DDA)

Track the last three deaths. If the player dies twice within 40 m of the same distance, the next generation quietly reduces `d` by about 10% for one chunk and adds a rest chunk. If a player completes five clean chains, nudge up. Keep it small and invisible; never inflate rewards or fake outcomes.

### 6.8 Daily seed

Seed = hash of the device date (no network needed). Same layout all day, so friends compare. Cap at one free attempt-set per day if you want a ritual, but never block play.

## 7. Engagement and retention design

The aim: strong *intrinsic* reasons to play again, not manipulation. Avoid dark patterns (fake scarcity, guilt-based timers); they also risk platform policy and brand trust.

**Moment-to-moment (juice)**

- Hit-stop of \~35 ms on latch and retract, camera kick, blade whip lines, brass spark particles, nut chime pitch rising with combo.
- **Near-miss** feedback: a quick slow-down and a different click when S > 0.95 and you still land. Players brag about these.
- Haptic tick on hooks (with a settings toggle, which is required if haptics are used).

**"One more try" engine**

- Restart in < 1.5 s, no loading, no ad forced.
- Show **what killed you and how close** (e.g. "Folded at 98% stability, 0.3 m from the screw"). Near-misses motivate more than flat game-over.
- **Best-distance marker** drawn in the world at your best; beating it is a visible goal in-run.
- **Ghost line** (P2): faint trail of your best run's hooks.

**Goals at three horizons**

- Short: next nut cluster, next combo tier, next best-distance marker.
- Medium: next upgrade level (show progress bar and price on the results screen).
- Long: skin sets, zone mastery stars (e.g. "Garage with no folds"), daily seed.

**Variable but fair rewards:** nut clusters appear in risky positions (near hazards, at the edge of reach). Risk equals reward, so rewards come from skill, not luck.

**Shareability (platform-safe):** the platform forbids in-game share prompts, so make the *moment* shareable on its own: a distinct satisfying whip-snap that works as a 15-second clip, and a bold readable thumbnail.

## 8. UI and UX specification

### 8.1 Platform-driven constraints

- Must work in **every aspect ratio** (examples from 9:32 to 32:9), fill the viewport or center with pillar/letterbox, **never lock orientation**, and keep state through resize.
- Support **touch and mouse** for everything; keyboard optional (Space to hold is a nice P1). Do not `preventDefault()` on Esc.
- No in-game exit/quit button, no in-game share prompts, no global mute button, and nothing resembling YouTube's own buttons near their positions.
- Never delay or drop user input.

### 8.2 Controls

- One input zone: the whole screen. Hold = extend, release = commit. Multi-touch ignored after the first pointer.
- Handle `pointerdown/up/cancel` and window `blur` (treat blur as release); avoid text selection and context menus.

### 8.3 Screen flow

`Splash > Title (tap to play) > Run > Results > (Upgrades | Run again)`

```
RUN HUD (portrait)                 RESULTS
+------------------------+         +------------------------+
| 123 m   x3 combo   nuts|         |  YOU FOLDED AT 98%     |
|                        |         |  Distance 412 m  BEST! |
|   (play field)         |         |  [ Run again ]  (big)  |
|                        |         |  Upgrade: Stiffness 3/8|
|   stability arc        |         |  [Upgrade] [2x nuts*]  |
|   [casing]--blade--->  |         |  *optional, opt-in ad  |
+------------------------+         +------------------------+
```

- **Stability arc** next to the casing (not a top bar): glanceable without moving the eyes from the tip. Color and shape change (do not rely on color alone).
- HUD kept to four items: distance, combo, nuts, stability. Everything else is in the world.
- Primary button ("Run again") is the largest and bottom-reachable by thumb. Rewarded options are secondary, labeled clearly, with a visible "No thanks".

### 8.4 Onboarding (no text, \~10 seconds)

First run starts on a flat counter with a single screw 0.8 m away and a ghost thumb animation. The first extend naturally hooks; the first release slingshots. The first fold is *taught*: a gap just beyond safe reach in a harmless spot (blade folds onto a safe cutting board). Add words only as optional tiny captions.

### 8.5 Accessibility

- Reduce-motion toggle (disables shake and hit-stop); haptics toggle; SFX volume slider (no global mute button).
- Stability cue uses shape and animation, not only color (colorblind safe).
- Hit targets >= 48 px, UI scales with `min(width,height)`, safe-area insets respected.
- Generous latch assist as an "Assist" setting for players who struggle.

### 8.6 Thumbnail and metadata

The developer portal requires thumbnails in several aspect ratios, title, description, genre and publisher info. Create a clear hero image: the steel blade mid-whip over a coffee mug, high contrast.

## 9. Economy and monetization

- **Nuts:** soft currency, in-game only, not transferable.
- Typical earnings: \~8 to 20 nuts per run early. Upgrade 1 costs \~40 so the first purchase lands in 2 to 4 runs. `cost(level) = 40 * 1.45^level` (TUNE).
- **Rewarded ad 1 (revive):** shown only after a death that ends a run past a threshold, behind a clearly labeled button and a visible decline. Revive restores the last safe position.
- **Rewarded ad 2 (2x nuts):** a button on results. Pass a unique stable reward ID with no user data.
- **Interstitial:** after the results screen on every 2nd or 3rd game over, with a minimum time between ads; only at the results-to-next-run transition. Never during a run.
- **Handle failure:** both ads may not show. If `requestRewardedAd` returns false, grant nothing and continue. Never block the player waiting for an ad.
- All ad code must still obey pause/resume and audio rules (the ad may mute or pause the game).

## 10. Phased plan (you already have a basic game)

| Phase | Goal | Deliverables | Exit criteria |
| --- | --- | --- | --- |
| **0: Feel lock** (1 week) | Make the core irresistible | Moment-based fold, stability cue, latch assist, coyote/buffer, slingshot tuning, audio v1, hit-stop; measure FPS on a real mid-range Android | 5 outside testers say "one more try" within 3 runs; stable 60 fps |
| **1: Vertical slice** (1 to 2 weeks) | One zone, fully playable | Kitchen biome, 10 chunk templates, pressure force, 2 hazards, scoring, results screen | A stranger plays 5 min unprompted; run length 45 to 90 s |
| **2: Infinite generator** (1 to 2 weeks) | Endless and fair | Chunk system, budget, solvability bot, 10k-seed test, 2nd biome (garage), sawtooth pacing, DDA | Zero unwinnable seeds; difficulty curve matches target in bot sims |
| **3: Meta + platform** (1 week) | Retention and compliance | Upgrades, nuts, save schema, sendScore, SDK wrapper, ads (opt-in), daily seed, settings | Passes Playables test suite and bundle analyzer |
| **4: Polish + certification** (1 week) | Ship quality | Roof biome, mutators, skins, accessibility, thumbnails, aspect-ratio and resize tests, device matrix | Submission-ready, no crashes on target devices |
| **5: Launch + live tuning** (ongoing) | Learn | Read portal data, retune difficulty, add mutator/skin drops | D1/D7 and run-length metrics reviewed weekly |

**Why feel first:** if blade extension and snap are not satisfying in Phase 0, no amount of content fixes it. This is the project's biggest risk.

## 11. QA and certification checklist

**Automated:** solver unit tests (energy and determinism), generator property tests over 10k seeds, save-migration tests (old save loads in new build), bundle analyzer.

**Manual device matrix:** one low-end Android, one mid Android, one iPhone (YouTube app WebView), desktop Chrome/Firefox/Edge; test portrait, landscape, split-screen, and live resize.

**Certification checks:** `firstFrameReady` before `gameReady`; `gameReady` only when interactive; load under 5 s; pause/resume freezes loop, audio and timers; audio follows YouTube mute and system volume; save awaits load; best score matches `sendScore`; no network calls, no exit/share/mute buttons; ads opt-in and non-blocking; all files relative paths with safe filenames; no console-error spam; no crash on rapid tap, background and resume.

Re-check Google's current requirements before submission; they have been revised multiple times and the ads API is in preview.

## 12. Risks

| Risk | Likelihood | Mitigation |
| --- | --- | --- |
| Core feel not addictive | Medium | Phase 0 exit gate; cut scope until feel is great |
| Unwinnable generated levels | Medium | Solvability bot and 10k-seed test |
| Fold feels unfair | High | Visible stability cue, forgiving latch, show "98%" on death |
| Mid-range Android frame drops | Medium | Pools, DPR cap, adaptive resolution, measure early |
| Ads API changes (preview) | Medium | Single `ads.ts` wrapper; game works with ads off |
| Late game too hard or boring | Medium | Saturating `d(s)` plus rotating mutators |
| Upgrades trivialize play | Medium | Caps, absolute-difficulty generation, cosmetic prestige |
| Audio unavailable (muted) | High | Every cue has a visual and haptic twin |

## 13. Your next 10 actions

1. Tell me (or write down) what you actually built: renderer, how the blade is simulated, and current FPS on a phone. I can then tailor Phase 0 to your code.
2. Replace any buckling angle with the moment-based fold (4.2) and add the stability arc.
3. Add the pressure force (4.6) so stalling is impossible.
4. Add latch assist, coyote time and input buffering (4.3).
5. Move all `ytgame` calls into `platform/` and fix the ready/ads/save semantics from section 0.
6. Split `sim/` from rendering so it runs headless.
7. Build the chunk generator plus the solvability bot, and run the 10k-seed test.
8. Make the audio synth first-class; it carries the retention.
9. Playtest with 5 people who have never seen it; watch, do not explain.
10. Run the bundle analyzer and the Playables test suite before adding more content.
