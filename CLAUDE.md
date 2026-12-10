# Tape Measure Snap

Hyper-casual physics runner for YouTube Playables. You are the tape measure. Hold to
unspool the steel blade across a kitchen counter gap, release to snap it back — or hook a
screw, magnet or ledge and slingshot the case forward. Hold too long and the moment fold
buckles the blade into a coffee spill or the band saw.

**Phase 0 + Phase 1 = Kitchen Counter vertical slice only.** Stop after Phase 1. Do not build
Zone 2 (Garage), the meta-upgrade menu, or extra zones until a human playtest asks for them.

## Architecture (locked)

| Path | Owns |
| --- | --- |
| `src/sim/` | Pure 120 Hz run state machine: moment blade, latch, sponge pressure, scoring, deaths, revive |
| `src/gen/` | Pure seeded Kitchen generator: 10 templates, gap budget, reachability |
| `src/core/` | Pure mulberry32 RNG and fixed-step loop |
| `src/platform/` | Guarded `ytgame` wrapper, v1 save store, frequency-capped ads |
| `src/ui/` | Title, results, clear screens, HUD, touch targets |
| `src/render/` | Three.js scene, in-place blade mesh, ruler texture, kitchen, stability arc, sponge |
| `src/audio/` | Procedural Web Audio ratchet, snap, clack, latch, fail, fold, clear |
| `src/main.ts` | Boot, fixed loop, camera, input, platform lifecycle, test hooks |

Rules that must not drift:

- **Pure layers.** `src/sim/`, `src/gen/` and `src/core/` must never import Three.js, DOM,
  Web Audio, `src/render/`, `src/audio/`, `src/platform/` or `src/ui/`. `src/test/sim.test.ts`
  enforces this. Keep generation and simulation headless.
- **Fixed step.** 120 Hz, 50 ms delta clamp, seeded mulberry32. Same seed + inputs must replay
  identically.
- **Moment fold.** `M = 0.5*w*L^2 + F_tip*L`, `S = M/M_crit`. There is no fixed 75° buckle.
  Safe surfaces recover; coffee and band saw kill.
- **Latch assist.** ±12° cone, 90 ms coyote, 100 ms input buffer, release-based latch.
  Slingshot `v_launch = v_base + k_s*L`; sponge pressure advances.
- **Lifecycle.** `firstFrameReady()` after the first paint; `gameReady()` once the title
  accepts taps; `loadData()` awaited before `saveData()`; `v: 1` schema; localStorage only
  when `IN_PLAYABLES_ENV` is false.
- **Pause/resume** freezes the loop, timers and audio. Audio follows `isAudioEnabled` /
  `onAudioEnabledChange`; no global mute button.
- **Ads.** Interstitial only at results → next-run, frequency-capped. Rewarded revive is
  strictly opt-in with an equally visible "No thanks".
- **UI.** No orientation lock, exit, share or mute buttons. Pointerdown/up/cancel + blur.
- **Kitchen.** 10 templates, runtime `L_req <= rho(d) * L_stand_effective`. Phase 1 uses
  `rho = 0.45 + 0.47 * min(1, metres / 150)`; Phase 2 may switch to saturating `d(s)`.
- **Cert.** Zero external network; relative paths; every file < 512 KiB; total < 400 KB gzip;
  procedural art/audio only.
- **Three split.** Use `three/build/three.core.js` + `three/build/three.module.js` with the
  alias in `vite.config.ts`. Do not split `three/src` by path: those modules are cyclic and
  produce a TDZ crash (`Cannot access '…' before initialization`).

## Commands

```bash
npm install
npm run dev        # http://127.0.0.1:5173
npm run typecheck
npm run test       # sim + gen
npm run test:sim
npm run test:gen
npm run build      # tsc --noEmit && vite build
npm run preview    # http://127.0.0.1:4173
npm run smoke      # Playwright: input, fold, death, ads, pause, responsive, bundle
```

## Controls

Pointer/touch down: unspool. Pointer up: latch if the tip is in the anchor cone, otherwise
snap back. Keyboard `Space` mirrors pointer; `R` restarts after a death. Test hooks
(`window.__tms`) exist only with `?test=1`.

## Phase 2 (not built)

Garage zone, saturating gap function, meta upgrades, skins and daily best. Add only when the
Phase 1 exit criteria pass in a real human playtest.
