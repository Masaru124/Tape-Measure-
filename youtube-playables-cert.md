---
name: youtube-playables-cert
description: Enforces YouTube Playables technical certification, SDK hooks, and bundle limits. Use whenever modifying build config, networking, audio, save data, or ad triggers.
---

# YouTube Playables Certification Rules

## Hard Constraints

- **Zero External Network Calls:** Never use `fetch`, `XMLHttpRequest`, `WebSocket`, external CDNs, Google Fonts, or external analytics. All fonts, textures, and audio must be generated procedurally or bundled locally.
- **Bundle Budget:** Keep initial load under 3 MB gzipped (hard platform limit is 30 MiB initial / 250 MiB total).
- **No Unhandled Errors:** Wrap SDK calls safely so the game still runs locally in standard browser previews when `window.ytgame` is undefined.

## Mandatory SDK Lifecycle Hooks

- Call `ytgame.game.firstFrameReady()` immediately after the first Three.js frame renders.
- Call `ytgame.game.gameReady()` once the title/tap-to-play state is interactive.
- Bind `ytgame.system.onPause()` and `ytgame.system.onResume()` to freeze/unfreeze the fixed-timestep loop and suspend `AudioContext`.
- Bind `ytgame.system.onAudioEnabledChange((enabled) => ...)` to mute/unmute all Web Audio gain nodes immediately.
- Use `ytgame.game.saveData()` / `ytgame.game.loadData()` instead of `localStorage` for persisting upgrades and high scores.
