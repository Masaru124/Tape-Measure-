# Kitchen Escalation Spec: Tape Measure Snap

A short build spec for the coding agent. Direction: a lived-in kitchen at toy scale that escalates with distance. All numbers marked **TUNE** are starting values to adjust after on-device testing, not measured limits.

## 1. Goal and hard constraints

**Goal:** the kitchen should feel more alive the further the player gets, without hurting readability or frame rate.

**Hard constraints (non-negotiable):**

- Procedural assets only. No network calls, no external images, fonts or models.
- No per-frame allocation. Pool props, particles and chunk objects.
- Respect the Playables rules already in the project: pause/resume freezes everything, audio follows YouTube mute, every file under 512 KiB where possible.
- 60 fps on a mid-range Android. Check after each step; if it drops, cut particles first.

**Readability rule:** anchors, hazards and the sponge are always the highest-contrast things on screen. Dressing sits in a lower-contrast, lower-saturation band behind the play line.

## 2. Problems found in the current build

| Problem | Evidence |
| --- | --- |
| Distance changes the gap, not the room | Wall, cabinets, floor and props are identical at 0 m and 18 m |
| Background is a flat shell | One wall plane, 58 identical cabinet boxes, one floor plane, depth only from fog |
| Props look flat | Three-light rig, no shadows |
| Portrait view is mostly empty | Floor ends before the camera; bottom quarter is flat backdrop, top half is empty wall; player is small |
| Threat reads as a placeholder | Sponge is a dark green box with a low-contrast texture; steam is faint |

**Keep as is:** title screen, results overlay, ruler blade, the sponge idea itself.

## 3. Tier table

| Tier | Distance (TUNE) | Feel | Dressing and events |
| --- | --- | --- | --- |
| 1 | 0 to 40 m | Quiet morning | Clean counter, one steaming mug, soft cool light, slow idle sway on hanging utensils |
| 2 | 40 to 100 m | Breakfast rush | More props, toast pops on a beat, kettle whistle, warmer light, window with moving sky |
| 3 | 100 m and beyond | Chaos | Pot lid rattling, smoke wisps, flickering lamp, drips, froth trailing the sponge |

After Tier 3, hand off to the garage biome so progression stays endless. Blend between tiers over about 10 m (TUNE) so changes feel gradual, not like a switch.

## 4. Per-tier budgets (TUNE)

| Budget | Tier 1 | Tier 2 | Tier 3 |
| --- | --- | --- | --- |
| Total draw calls | 45 | 55 | 60 |
| Decorative props visible | 8 | 14 | 20 |
| Active particles | 40 | 80 | 120 |
| Scripted events per minute | 1 | 3 | 5 |
| Lights | 3 | 3 | 3 (one flickers) |
| Texture variants (canvas) | 3 | 4 | 5 |

Budget rules:

- Props and cabinets use `InstancedMesh` with per-instance colour jitter.
- Shadows are blob shadows (radial-gradient quads under props), not shadow maps.
- Mood shifts through fog colour and light warmth tied to distance. No new lights.
- If frame time exceeds 12 ms p95 on the test device, reduce in this order: particles, events, props, texture variants.

## 5. Order of work

Each step ends with a frame-time check and a short play test. Do not start the next step if the check fails.

| Step | Task | Done when |
| --- | --- | --- |
| 1 | **Sponge redesign** | Larger, two-tone, with pore texture, squish animation as it advances, froth particles. Readable at play distance as a threat |
| 2 | **Camera framing** | Floor extended or framing adjusted so the player sits lower in portrait; no empty bottom quarter; player visibly larger |
| 3 | Mood shift with distance | Fog colour and light warmth change smoothly from Tier 1 to Tier 3 |
| 4 | Instanced cabinets and tiles | Per-instance colour jitter plus 3 canvas texture variants; no identical-box look |
| 5 | Blob shadows | Props visibly grounded on the counter |
| 6 | Parallax layers | Window, shelves, hanging pans at different scroll speeds fill the empty top half |
| 7 | Tier 1 and Tier 2 dressing and events | All events telegraphed about 1 s ahead by sound and visual |
| 8 | Tier 3 dressing and events | Chaos tier within budget on the test device |
| 9 | Reactive props | Mugs jiggle and toaster pops when the blade hits or latches nearby |
| 10 | Garage hand-off | Smooth transition after Tier 3 |

**Why sponge and camera first:** they hurt readability the most. Fixing them improves every later step and is needed before any dressing is judged.

## 6. Fairness and telegraphing

- Every new hazard or event gets a cue about 1 s before it matters: a sound plus a visual (steam burst, lid wobble, lamp dim).
- Never place two new elements in the same chunk.
- Visual cues must work with sound off (YouTube mute); audio is a bonus, not the only signal.
- Reduce-motion setting disables shake and hit-stop.

## 7. Acceptance checklist

- At 0 m, 50 m and 120 m the room is visibly different in mood, prop count and events.
- The sponge is identifiable as a threat at normal play distance on a phone screen.
- Portrait view has no large empty regions; player and anchors are clearly the focus.
- Frame time stays under budget on a mid-range Android at each tier.
- Zero network requests; no per-frame allocations in the profiler.
- Pause/resume, mute and resize still behave correctly.
