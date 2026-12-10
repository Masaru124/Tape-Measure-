/**
 * Versioned save schema. The store awaits loadData before it will save.
 * localStorage is used ONLY in a normal browser (IN_PLAYABLES_ENV false).
 */

import type { YouTubePlatform } from "./youtube.ts";

export const SAVE_KEY = "tape-measure-snap.save.v1";
export const SAVE_VERSION = 1;

export interface SaveDataV1 {
  v: 1;
  best: number;
  nuts: number;
  up: [number, number, number];
  skin: number;
  skins: number[];
  daily: { d: string; best: number };
  stats: { runs: number };
  seen: { tut: number };
  runs: number;
}

export function defaultSave(): SaveDataV1 {
  return {
    v: SAVE_VERSION,
    best: 0,
    nuts: 0,
    up: [0, 0, 0],
    skin: 0,
    skins: [1],
    daily: { d: "", best: 0 },
    stats: { runs: 0 },
    seen: { tut: 0 },
    runs: 0,
  };
}

function number(value: unknown, fallback = 0): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function decode(raw: unknown): string | null {
  if (typeof raw === "string") return raw;
  if (raw instanceof Uint8Array) {
    try {
      return new TextDecoder().decode(raw);
    } catch {
      return null;
    }
  }
  if (raw && typeof raw === "object") {
    try {
      return JSON.stringify(raw);
    } catch {
      return null;
    }
  }
  return null;
}

/** Read v1, or migrate the old { best, nuts, runs } save. Never throws. */
export function parseSave(raw: unknown): SaveDataV1 {
  const base = defaultSave();
  const text = decode(raw);
  if (!text) return base;

  let parsed: Record<string, unknown>;
  try {
    const value = JSON.parse(text);
    if (!value || typeof value !== "object") return base;
    parsed = value as Record<string, unknown>;
  } catch {
    return base;
  }

  const upValue = Array.isArray(parsed.up) ? parsed.up : [];
  const skinsValue = Array.isArray(parsed.skins) ? parsed.skins : [];
  const daily = parsed.daily && typeof parsed.daily === "object" ? (parsed.daily as Record<string, unknown>) : {};
  const stats = parsed.stats && typeof parsed.stats === "object" ? (parsed.stats as Record<string, unknown>) : {};
  const seen = parsed.seen && typeof parsed.seen === "object" ? (parsed.seen as Record<string, unknown>) : {};

  return {
    v: SAVE_VERSION,
    best: Math.max(0, number(parsed.best)),
    nuts: Math.max(0, Math.floor(number(parsed.nuts))),
    up: [
      Math.max(0, Math.floor(number(upValue[0]))),
      Math.max(0, Math.floor(number(upValue[1]))),
      Math.max(0, Math.floor(number(upValue[2]))),
    ],
    skin: Math.max(0, Math.floor(number(parsed.skin))),
    skins: skinsValue.length > 0 ? skinsValue.map((value) => Math.max(0, Math.floor(number(value)))) : [1],
    daily: {
      d: typeof daily.d === "string" ? daily.d : "",
      best: Math.max(0, number(daily.best)),
    },
    stats: { runs: Math.max(0, Math.floor(number(stats.runs, number(parsed.runs)))) },
    seen: { tut: Math.max(0, Math.floor(number(seen.tut))) },
    runs: Math.max(0, Math.floor(number(parsed.runs))),
  };
}

export class SaveStore {
  data: SaveDataV1 = defaultSave();
  private readyPromise: Promise<void> | null = null;
  private loaded = false;

  constructor(private readonly platform: YouTubePlatform) {}

  /** Awaiting this is mandatory before any save. */
  ready(): Promise<void> {
    if (!this.readyPromise) this.readyPromise = this.load();
    return this.readyPromise;
  }

  async save(): Promise<void> {
    await this.ready();
    if (!this.loaded) return;
    const text = JSON.stringify(this.data);
    if (this.platform.inPlayables) {
      await this.platform.saveData(text);
      return;
    }
    try {
      localStorage.setItem(SAVE_KEY, text);
    } catch {
      /* private WebViews can refuse storage */
    }
  }

  /** Run finished: update best, banked nuts, run count, then save. */
  async recordRun(best: number, totalNuts: number, runs: number): Promise<void> {
    await this.ready();
    this.data.best = Math.max(this.data.best, Math.round(best));
    this.data.nuts = Math.max(0, Math.round(totalNuts));
    this.data.runs = Math.max(this.data.runs, Math.floor(runs));
    this.data.stats.runs = this.data.runs;
    await this.save();
  }

  private async load(): Promise<void> {
    try {
      let raw: unknown = null;
      if (this.platform.inPlayables) {
        raw = await this.platform.loadData();
      } else {
        try {
          raw = localStorage.getItem(SAVE_KEY);
        } catch {
          raw = null;
        }
      }
      this.data = parseSave(raw);
    } catch {
      this.data = defaultSave();
    }
    this.loaded = true;
  }
}
