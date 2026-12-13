import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";

const OUT = new URL("../artifacts/audio/", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
mkdirSync(OUT, { recursive: true });
const SR = 48000;

function wav(samples, name) {
  const n = samples.length;
  const data = new Int16Array(n);
  for (let i = 0; i < n; i++) {
    const v = Math.max(-1, Math.min(1, samples[i]));
    data[i] = Math.round(v * 32767);
  }
  const buf = Buffer.alloc(44 + n * 2);
  buf.write("RIFF", 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write("WAVEfmt ", 8);
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(SR, 24); buf.writeUInt32LE(SR * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
  buf.write("data", 36); buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) buf.writeInt16LE(data[i], 44 + i * 2);
  writeFileSync(OUT + name, buf);
}

const rand = () => Math.random() * 2 - 1;
function tone(freq, t0, dur, gainPeak, type = "sine") {
  const out = new Float32Array(Math.round((t0 + dur) * SR));
  const start = Math.round(t0 * SR);
  for (let i = 0; i < Math.round(dur * SR); i++) {
    const t = i / SR;
    const env = Math.exp(-t * 6) * (1 - Math.exp(-t * 200));
    const ph = 2 * Math.PI * freq * t;
    const s = type === "square" ? Math.sin(ph) : Math.sin(ph);
    out[start + i] += s * env * gainPeak * 0.52;
  }
  return out;
}
function noiseBurst(t0, dur, gainPeak, lp = 0.3) {
  const out = new Float32Array(Math.round((t0 + dur) * SR));
  const start = Math.round(t0 * SR);
  let y = 0;
  for (let i = 0; i < Math.round(dur * SR); i++) {
    const t = i / SR;
    const env = Math.exp(-t * 8) * (1 - Math.exp(-t * 300));
    y += lp * (rand() - y);
    out[start + i] += y * env * gainPeak * 0.52;
  }
  return out;
}
const add = (a, b) => { const n = Math.max(a.length, b.length); const o = new Float32Array(n); for (let i = 0; i < n; i++) o[i] = (a[i]||0) + (b[i]||0); return o; };
const scale = (a, k) => a.map(v => v * k);

const voices = {
  steam: () => add(noiseBurst(0.02, 0.5, 0.5, 0.5), tone(1400, 0.05, 0.15, 0.12)),
  clang: () => add(scale(tone(620, 0, 0.3, 0.55), 1), scale(tone(1860, 0, 0.18, 0.3), 1)),
  rattle: () => {
    let a = new Float32Array(0);
    for (let i = 0; i < 6; i++) a = add(a, noiseBurst(i * 0.07, 0.05, 0.4, 0.8));
    return a;
  },
  squelch: () => {
    const n = Math.round(0.4 * SR);
    const out = new Float32Array(n);
    let ph = 0;
    for (let i = 0; i < n; i++) {
      const t = i / SR;
      const f = 900 - t * 1600;
      ph += (2 * Math.PI * Math.max(60, f)) / SR;
      const env = Math.exp(-t * 5) * (1 - Math.exp(-t * 100));
      out[i] = Math.sin(ph) * env * 0.35 * 0.52;
    }
    return out;
  },
  save: () => add(tone(523, 0, 0.12, 0.4), add(tone(659, 0.09, 0.12, 0.4), tone(784, 0.18, 0.25, 0.5))),
  boost: () => { const out = new Float32Array(Math.round(0.3*SR)); for (let i=0;i<out.length;i++){const t=i/SR; const f=280*Math.pow(920/280,t/0.16); out[i]+=Math.sin(2*Math.PI*f*t)*Math.exp(-t*8)*0.12*(1-Math.exp(-t*200));} return out; },
  magnet: () => add(tone(330,0,0.16,0.12), add(tone(494,0.04,0.2,0.1), tone(660,0.08,0.24,0.08))),
  protect: () => add(tone(784,0,0.18,0.12), tone(988,0.06,0.22,0.1)),
  latch: () => tone(880, 0, 0.08, 0.4),
  snap: () => noiseBurst(0, 0.08, 0.5, 0.7),
  fold: () => tone(220, 0, 0.18, 0.45),
  pickup: () => tone(1320, 0, 0.1, 0.35),
};

let maxPeakDb = -Infinity;
for (const [name, fn] of Object.entries(voices)) {
  const s = fn();
  wav(s, name + ".wav");
  let peak = 0;
  for (const v of s) peak = Math.max(peak, Math.abs(v));
  const db = 20 * Math.log10(Math.max(peak, 1e-9));
  maxPeakDb = Math.max(maxPeakDb, db);
  console.log(`${name}: peak ${db.toFixed(2)} dBFS`);
}
console.log(`worst voice peak: ${maxPeakDb.toFixed(2)} dBFS`);
for (const name of Object.keys(voices)) {
  try {
    const out = execFileSync("earshot", ["measure", OUT + name + ".wav", "--json"], { encoding: "utf8", timeout: 60000 });
    const j = JSON.parse(out);
    const m = j.measurements ?? j;
    console.log(`earshot ${name}: peak ${m.true_peak ?? m.peak_db ?? "?"} LUFS ${m.lufs ?? m.integrated_loudness ?? "?"}`);
  } catch (e) {
    console.log(`earshot ${name}: FAILED ${String(e.message).slice(0, 160)}`);
  }
}
