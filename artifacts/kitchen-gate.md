# Kitchen draw-call gate — 2026-12-10

Method: `scripts/perf.mjs` loads `?test=1`, starts a run, and calls
`__tms.perfAt(metres)` twice at 0, 50 and 120 m. `perfAt` picks the platform
nearest that distance, builds 38 units of look-ahead, places the run camera and
renders one frame with the player, blade, gauge, shadow and sponge moved into
frame. The higher of the two readings is kept. Chrome, SwiftShader,
deviceScaleFactor 1.

Targets: 45 / 55 / 60 calls. Stop line with the 5-call margin: 40 / 50 / 55.

## Why 0 m first read 18 calls higher

The first probe teleported the camera to the measured distance but left the
player at the start. At 50 and 120 m the tape case (9 meshes), blade, gauge,
shadow and sponge were behind the camera, so the frustum culled them. That is
the 15–18 calls. It was not start-only look-ahead and not an unculled merged
mesh: the look-ahead is 38 units at every distance, and the merged counter is
one mesh per material at every distance.

The probe now carries those hero meshes into frame, so all three readings pay
the same fixed cost.

## Result, after the rebuild

| View | 0 m | 50 m | 120 m | Stop line |
| --- | --- | --- | --- | --- |
| 390 × 844 | 37 | 37 | 39 | 40 / 50 / 55 |
| 1280 × 800 | 39 | 40 | 42 | 40 / 50 / 55 |

All readings pass. The tightest is landscape at 0 m: 39 against the 40 stop line.

Triangles: 4,200 at 0 m, 4,600 at 50 m, 5,600 at 120 m (landscape).

Frame time: SwiftShader reports about 2 ms of frame work in steady state and
220–350 ms spikes on the first rendered frames (shader compile). These are not
device numbers and are not used for the 12 ms budget.

## Trims applied

- Blade hook: two boxes merged to one mesh (−1).
- Anchor ring: removed as a separate instanced set; the mount carries a backing
  plate instead.
- Nut: torus replaced with an octahedron gem, no separate halo sprite.
- Window: real frame and sky meshes replace the painted band, and the painted
  band's cloud strip is gone (net +1 for two readable windows).

## Still open

- A real mid-range Android frame-time reading. No device is attached to this
  machine, so it could not be recorded.
