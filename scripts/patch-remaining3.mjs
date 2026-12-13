import { readFileSync, writeFileSync } from "node:fs";
let e = readFileSync("src/render/environment.ts", "utf8").split(/\r?\n/);
// remove ROOM_PALETTES const block (lines from "const ROOM_PALETTES" to closing "};")
let s = e.findIndex(l => l.includes("const ROOM_PALETTES"));
let en = -1;
for (let i = s; i < e.length; i++) if (e[i].trim() === "};" ) { en = i; break; }
console.log("remove palette", s + 1, "to", en + 1);
e.splice(s, en - s + 1);
let s2 = e.findIndex(l => l.includes("One palette per room"));
console.log("comment at", s2 + 1, e[s2]);
if (s2 >= 0) e.splice(s2, 1);
// roomTarget: remove field, setRoom becomes no-op-ish (keep method)
let rt = e.findIndex(l => l.includes("private roomTarget"));
console.log("roomTarget field at", rt + 1, e[rt]);
e.splice(rt, 1);
let sr = e.findIndex(l => l.includes("this.roomTarget = room;"));
console.log("setRoom body at", sr + 1, e[sr]);
// replace assignment with void room (keep signature; room still used for windows via roomAt elsewhere)
e[sr] = "    void room;";
// tierIndex used in lerpPalette: apply tint after color lerp
let lp = e.findIndex(l => l.includes("private lerpPalette("));
console.log("lerp at", lp + 1);
e.splice(lp + 1, 0, "");
writeFileSync("src/render/environment.ts", e.join("\r\n"));
console.log("env fixed");
// main.ts block+tier insert check
let m = readFileSync("src/main.ts", "utf8").split(/\r?\n/);
let mi = m.findIndex(l => l.includes("setTierBlock"));
console.log("main setTierBlock at", mi + 1, m[mi]);
let h = readFileSync("index.html", "utf8");
console.log("html VERTICAL count:", (h.match(/VERTICAL SLICE/g) ?? []).length);
const fixed = h.replace(/ZONE[^<]{0,40}VERTICAL SLICE/, "ENDLESS · NO FINISH — HOW FAR CAN YOU GO?");
writeFileSync("index.html", fixed);
console.log("html fixed:", fixed !== h);
