import type { Rng } from "../core/rng.ts";

export type MissionKind = "distance" | "nuts" | "hooks" | "vents" | "honey" | "combo";

export interface Mission {
  id: string;
  kind: MissionKind;
  label: string;
  target: number;
  progress: number;
  done: boolean;
}

interface Def {
  id: string;
  kind: MissionKind;
  label: (n: number) => string;
  target: number;
}

const POOL: Def[] = [
  { id: "d50", kind: "distance", label: (n) => `Reach ${n} m`, target: 50 },
  { id: "d100", kind: "distance", label: (n) => `Reach ${n} m`, target: 100 },
  { id: "d200", kind: "distance", label: (n) => `Reach ${n} m`, target: 200 },
  { id: "nuts20", kind: "nuts", label: (n) => `Collect ${n} nuts`, target: 20 },
  { id: "hooks15", kind: "hooks", label: (n) => `Land ${n} hooks`, target: 15 },
  { id: "vents5", kind: "vents", label: (n) => `Pass ${n} vents`, target: 5 },
  { id: "honey3", kind: "honey", label: (n) => `Slide past ${n} honey`, target: 3 },
  { id: "combo20", kind: "combo", label: (n) => `Hold combo ${n} s`, target: 20 },
];

export function pickMissions(rng: Rng): Mission[] {
  const pool = [...POOL];
  const out: Mission[] = [];
  while (out.length < 3 && pool.length > 0) {
    const i = Math.floor(rng() * pool.length);
    const def = pool.splice(i, 1)[0];
    out.push({ id: def.id, kind: def.kind, label: def.label(def.target), target: def.target, progress: 0, done: false });
  }
  return out;
}

export function updateMissions(
  missions: Mission[],
  stats: { distance: number; nuts: number; hooks: number; ventsPassed: number; honeyPassed: number; comboTime: number },
): void {
  for (const m of missions) {
    if (m.done) continue;
    const value =
      m.kind === "distance" ? stats.distance :
      m.kind === "nuts" ? stats.nuts :
      m.kind === "hooks" ? stats.hooks :
      m.kind === "vents" ? stats.ventsPassed :
      m.kind === "honey" ? stats.honeyPassed :
      stats.comboTime;
    m.progress = Math.min(m.target, Math.floor(value));
    if (m.progress >= m.target) m.done = true;
  }
}
