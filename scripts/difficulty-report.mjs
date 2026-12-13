/** Prints hazard density and gap size per depth band, averaged over seeds. */
import { LevelGenerator } from "../src/gen/generator.ts";

const SEEDS = [1, 7, 42, 512, 2026];
const BANDS = [[0, 150], [150, 300], [300, 450], [450, 600]];
const totals = new Map();

for (const seed of SEEDS) {
  const gen = new LevelGenerator(seed);
  gen.ensure(4000);
  for (const [a, b] of BANDS) {
    const rows = gen.platforms.filter((p) => p.index > 0 && p.metres >= a && p.metres < b);
    const t = totals.get(a) ?? { tables: 0, haz: 0, extra: 0, combo: 0, gap: 0, len: 0 };
    for (const p of rows) {
      const hasExtra = Boolean(p.vent || p.ladle || p.can || p.honey);
      t.tables += 1;
      t.gap += p.gapWidth;
      t.len += p.length;
      if (p.hazard !== "none") t.haz += 1;
      if (hasExtra) t.extra += 1;
      if (p.hazard !== "none" && hasExtra) t.combo += 1;
    }
    totals.set(a, t);
  }
}

const out = BANDS.map(([a, b]) => {
  const t = totals.get(a);
  return {
    band: `${a}-${b} m`,
    tables: t.tables,
    hazardPct: Math.round((100 * t.haz) / t.tables),
    roomObstaclePct: Math.round((100 * t.extra) / t.tables),
    bothPct: Math.round((100 * t.combo) / t.tables),
    avgGap: +(t.gap / t.tables).toFixed(3),
    avgTable: +(t.len / t.tables).toFixed(2),
  };
});
console.table(out);
