import { readFileSync, writeFileSync } from "node:fs";
const lines = (p) => readFileSync(p, "utf8").split(/\r?\n/);
const save = (p, a) => writeFileSync(p, a.join("\r\n"));
// 1) BLOCK_PALETTES used in lerpPalette, tier tint in setRoom
let e = lines("src/render/environment.ts");
const idx = (a, s) => a.findIndex(l => l.includes(s));
let i = idx(e, "private lerpPalette(");
console.log("lerpPalette line", (i + 1), e[i]);
const paletteLine = idx(e, "const palette = ROOM_PALETTES[this.roomTarget];");
e.splice(paletteLine, 1, `    const pal = this.blockPalette();`);
console.log("palette replaced at", paletteLine + 1);
// add blockPalette + tier metres fields/methods before lerpPalette
i = idx(e, "private lerpPalette(");
const block = [
  `  private blockIndex = 0;`,
  `  private tierIndex = 0;`,
];
console.log("insert fields near roomTarget");
const rt = idx(e, "private roomTarget");
e.splice(rt + 1, 0, ...block);
i = idx(e, "private lerpPalette(");
const methods = [
  ``,
  `  /** 50 m block palette; cycles every 300 m. */`,
  `  private blockPalette(): (typeof BLOCK_PALETTES)[number] {`,
  `    return BLOCK_PALETTES[this.blockIndex % BLOCK_PALETTES.length];`,
  `  }`,
  ``,
  `  /** Tier brightens slightly past tier 1 (white lerp up to +0.18). */`,
  `  setTierBlock(block: number, tier: number): void {`,
  `    this.blockIndex = block;`,
  `    this.tierIndex = tier;`,
  `  }`,
];
e.splice(i, 0, ...methods);
save("src/render/environment.ts", e);
console.log("env block methods in");
// 2) use block palette in lerpPalette body (rename palette -> pal references)
e = lines("src/render/environment.ts");
let changed = 0;
for (let j = 0; j < e.length; j++) {
  if (e[j].includes("tint(this.materials.tile, palette.tile)")) { e[j] = e[j].replace("palette.tile)", "pal.tile)"); changed++; }
  else if (e[j].includes("tint(this.materials.floor, palette.floor)")) { e[j] = e[j].replace("palette.floor)", "pal.floor)"); changed++; }
  else if (e[j].includes("tint(this.materials.wood, palette.wood)")) { e[j] = e[j].replace("palette.wood)", "pal.wood)"); changed++; }
  else if (e[j].includes("tint(this.materials.marble, palette.marble)")) { e[j] = e[j].replace("palette.marble)", "pal.marble)"); changed++; }
  else if (e[j].includes("this.paletteColor.setHex(palette.sky)")) { e[j] = e[j].replace("palette.sky)", "pal.sky)"); changed++; }
}
console.log("palette refs changed", changed);
save("src/render/environment.ts", e);
// 3) main.ts: pass block+tier to kitchen each frame (updateRoom)
let m = lines("src/main.ts");
const ui = m.findIndex(l => l.includes("this.kitchen.setRoom(room.id);"));
console.log("main setRoom at", ui + 1, m[ui]);
m.splice(ui + 1, 0,
  `    const tier = Math.max(1, Math.floor(this.run.distance / 150) + 1);`,
  `    this.kitchen.setTierBlock(Math.floor(this.run.distance / 50), tier);`,
);
writeFileSync("src/main.ts", m.join("\r\n"));
// 4) index.html zone label: find the line
let h = readFileSync("index.html", "utf8").split(/\r?\n/);
let hz = h.findIndex(l => /ZONE|VERTICAL/i.test(l));
console.log("html zone line", hz + 1, h[hz]);
if (hz >= 0) { h[hz] = h[hz].replace(/ZONE[^<]*/, "ENDLESS · NO FINISH — HOW FAR CAN YOU GO?"); writeFileSync("index.html", h.join("\r\n")); }
console.log("done");
