# Tape Measure Snap

Hyper-casual physics runner for YouTube Playables. You are the tape measure. Hold to
unspool the steel blade across a kitchen counter gap, release to snap it back — or hook a
screw, magnet or ledge and slingshot the case forward. Hold too long and the blade buckles
75° downward into a coffee spill.

**This repository is a Kitchen Counter vertical slice only.** Stop after zone 1. Do not build
Zone 2 (Garage), the meta-upgrade menu, or extra zones until a human playtest asks for them.

## Architecture (locked)

| Path | Owns |
| --- | --- |
| `src/main.ts` | Game loop, state machine, input, camera, player, HUD wiring, test hooks |
| `src/sdk/youtube.ts` | Safe `ytgame` wrapper: lifecycle, save data, ads. Never called unguarded |
| `src/physics/bladeSolver.ts` | 1D cantilever + spring-damper blade. Standout limit, 75° buckle, retraction |
| `src/render/bladeMesh.ts` | Concave U-channel ribbon `BufferGeometry`, updated in place, zero per-frame allocation |
| `src/render/rulerTexture.ts` | Canvas2D yellow millimetre/inch ruler texture (2048×256, no image files) |
| `src/render/environment.ts` | Procedural kitchen: counters, props, anchors, hazards, lighting, tape case model |
| `src/level/generator.ts` | Deterministic platform/gap/anchor/nut/prop data. Three gap tiers only |
| `src/audio/synth.ts` | Web Audio procedural ratchet, snap, clack, latch, fail, pickup, clear |

Rules that must not drift:

- Three.js **r186**, `THREE.Timer` (never `Clock`), `renderer.setAnimationLoop`.
- World: +X is forward, +Y up. Counter top is `y = 0`; player case centre `y = 0.18`;
  blade mouth `y ≈ 0.30`. Gap tier reach must stay inside `STANDOUT`/`MAX_EXTENSION` tuning.
- Units: 1 world unit = 1 metre. Blade realism: width 0.10, U-channel depth 0.02 at rest.
- Hot path: no `new Vector3`, arrays, closures or geometry rebuilds per frame. Reuse scratch
  objects; update attribute arrays and flag `needsUpdate`.
- One shadowless lighting rig (hemisphere + 2 directionals) and shared unit geometries.
  Target under 100 draw calls per frame.
- Shared geometry is never disposed per level chunk. Only remove level groups.
- Every visual is procedural. No asset downloads, no image, font or audio files.

## YouTube Playables certification (hard)

- **Zero external network requests.** No CDN, Google Fonts, remote API, analytics, `fetch` or
  WebSocket. Fonts are CSS system stacks. All art/audio is generated at runtime.
- **Bundle:** under 3 MB gzip for the initial build (Vite `base: './'`, no source maps in dist).
- **Safe SDK:** every `window.ytgame` access is guarded in `src/sdk/youtube.ts`. The game must
  run in a normal browser with no wrapper and no unhandled errors.
- Mandatory hooks, all already wired in `main.ts`:
  - `ytgame.game.firstFrameReady()` right after the first rendered frame.
  - `ytgame.game.gameReady()` once the title state takes input.
  - `ytgame.system.onPause` / `onResume` → freeze update, suspend/resume `AudioContext`.
  - `ytgame.system.onAudioEnabledChange` → mute/unmute master gain immediately.
  - `ytgame.game.saveData` / `loadData` for best distance + nuts (never `localStorage` when
    the wrapper exists; localStorage is the local fallback only).
- Ads: rewarded revive on buckle death (`REWARDED`), interstitial on every 2nd run restart.
  Ads must never block the loop, and local mode must resolve them safely.
- Debug/test hooks (`window.__tms`) exist only with `?test=1`.

## Skill routing (installed in `.agents/skills`)

- `threejs-game-director` — entrypoint/phase routing for this build.
- `threejs-gameplay-systems` — core loop, input, camera, hit-stop, squash/stretch.
- `threejs-fundamentals` — r186 scene, `Timer`, renderer, cleanup.
- `threejs-geometry` — concave ribbon `BufferGeometry`, in-place attribute updates.
- `threejs-materials` / `threejs-textures` — metal blade, procedural Canvas2D maps.
- `threejs-lighting` — shadowless 3-light kitchen rig.
- `threejs-performance` / `web-game-performance` / `mobile-game-dev` — draw-call and
  allocation budgets, capped pixel ratio, 60 fps touch loop.
- `threejs-audio-generator` — procedural Web Audio matrix (explicitly no external audio).
- `threejs-qa-release` — production build, headless smoke test, evidence.
- `youtube-playables-cert.md` — certification contract above.
- `game-asset-pipeline` — procedural asset rules (no downloads).

## Commands

```bash
npm install
npm run dev        # http://127.0.0.1:5173
npm run build      # tsc --noEmit && vite build
npm run preview    # http://127.0.0.1:4173
npm run smoke      # headless Chromium input/bundle/console verification
```

## Controls

Pointer down / hold: unspool. Pointer up: latch if the tip is in the anchor ring, otherwise
snap back. Keyboard `Space` mirrors pointer for desktop testing. `R` restarts after a death.
