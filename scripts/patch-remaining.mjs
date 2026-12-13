import { readFileSync, writeFileSync } from "node:fs";
const fix = (path, edits) => {
  let s = readFileSync(path, "utf8");
  const nl = s.includes("\r\n") ? "\r\n" : "\n";
  for (const [find, make] of edits) {
    const needle = find.replaceAll("\n", nl);
    if (!s.includes(needle)) { console.log("MISS", path, find.slice(0, 60)); continue; }
    s = s.split(needle).join(make.replaceAll("\n", nl));
    console.log("OK", path, find.slice(0, 40));
  }
  writeFileSync(path, s);
};
fix("src/audio/synth.ts", [[
`      const master = this.ctx.createGain();
      master.gain.value = this.muted ? 0 : this.masterLevel;
      master.connect(this.ctx.destination);
      this.master = master;`,
`      const master = this.ctx.createGain();
      master.gain.value = this.muted ? 0 : this.masterLevel;
      const limiter = this.ctx.createDynamicsCompressor();
      limiter.threshold.value = -12;
      limiter.knee.value = 6;
      limiter.ratio.value = 12;
      limiter.attack.value = 0.003;
      limiter.release.value = 0.2;
      master.connect(limiter);
      limiter.connect(this.ctx.destination);
      this.master = master;`,
]]);
fix("src/render/environment.ts", [
[`const ROOM_PALETTES: Record<`,
`/** Palette every 50 m: three rooms repeat, then industrial/courtyard/night
 * kitchen (past 150 m), cycle every 300 m. Colour only, no new textures. */
const BLOCK_PALETTES: readonly Record<
  "tile" | "floor" | "wood" | "marble" | "sky",
  number
>[] = [
  { tile: 0xfff4dd, floor: 0x9a6a42, wood: 0xa06a3a, marble: 0xf6efe0, sky: 0xffffff },
  { tile: 0xe4eef3, floor: 0x6b5142, wood: 0x7d5a3c, marble: 0xeef3f5, sky: 0xe9f2fb },
  { tile: 0xd6d1c8, floor: 0x7a7166, wood: 0x6e6055, marble: 0xdcd8d1, sky: 0xf7ecdc },
  { tile: 0xc9cfd6, floor: 0x5a5e63, wood: 0x5f646b, marble: 0xd4d8dd, sky: 0xdce6f2 },
  { tile: 0xd9e2c9, floor: 0x77704e, wood: 0x77684a, marble: 0xeef0d8, sky: 0xdcebd0 },
  { tile: 0x8a93b8, floor: 0x3a3550, wood: 0x4a4366, marble: 0xbfbcd6, sky: 0x5a6494 },
];

const ROOM_PALETTES: Record<`],
]);
fix("index.html", [[`ZONE 01 · VERTICAL SLICE`, `ENDLESS · NO FINISH — HOW FAR CAN YOU GO?`]]);
console.log("done");
