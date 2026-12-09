/**
 * Safe YouTube Playables wrapper.
 *
 * `window.ytgame` only exists inside the Playables wrapper. Every call is
 * guarded, every promise is caught, and local browsers get a predictable
 * fallback so gameplay and testing are never blocked by a missing SDK.
 *
 * The SDK is injected by the platform; there is no npm package and no network
 * request from this file. Types below are the small surface this game uses.
 */

export type AdFormat = "INTERSTITIAL" | "REWARDED";
export type AdOutcome = "completed" | "skipped" | "unavailable";

interface PlayablesSystem {
  onPause?: (callback: () => void) => unknown;
  onResume?: (callback: () => void) => unknown;
  onAudioEnabledChange?: (callback: (enabled: boolean) => void) => unknown;
}

interface PlayablesGame {
  firstFrameReady?: () => unknown;
  gameReady?: () => unknown;
  saveData?: (data: Uint8Array) => Promise<unknown> | unknown;
  loadData?: () => Promise<Uint8Array | string | null | undefined> | Uint8Array | string | null;
}

interface PlayablesAds {
  requestAd?: (options: { adFormat: AdFormat }) => Promise<unknown> | unknown;
}

interface Ytgame {
  game?: PlayablesGame;
  system?: PlayablesSystem;
  ads?: PlayablesAds;
}

interface SaveShape {
  best: number;
  nuts: number;
  runs: number;
}

const SAVE_KEY = "tape-measure-snap.save.v1";
const encoder = new TextEncoder();
const decoder = new TextDecoder();

function getYtgame(): Ytgame | null {
  const candidate = (window as unknown as { ytgame?: Ytgame }).ytgame;
  return candidate && typeof candidate === "object" ? candidate : null;
}

export class PlayablesSDK {
  private readonly yt = getYtgame();
  private firstFrameSent = false;
  private gameReadySent = false;

  get present(): boolean {
    return this.yt !== null;
  }

  /** Call right after the first rendered frame. */
  firstFrameReady(): void {
    if (this.firstFrameSent) return;
    this.firstFrameSent = true;
    try {
      this.yt?.game?.firstFrameReady?.();
    } catch {
      /* never let SDK lifecycle break the loop */
    }
  }

  /** Call once the title state accepts input. */
  gameReady(): void {
    if (this.gameReadySent) return;
    this.gameReadySent = true;
    try {
      this.yt?.game?.gameReady?.();
    } catch {
      /* ignore */
    }
  }

  onPause(callback: () => void): void {
    this.subscribe((fn) => this.yt?.system?.onPause?.(fn), callback);
  }

  onResume(callback: () => void): void {
    this.subscribe((fn) => this.yt?.system?.onResume?.(fn), callback);
  }

  onAudioEnabledChange(callback: (enabled: boolean) => void): void {
    try {
      this.yt?.system?.onAudioEnabledChange?.((enabled) => {
        try {
          callback(Boolean(enabled));
        } catch {
          /* ignore */
        }
      });
    } catch {
      /* ignore */
    }
  }

  /** Fire-and-forget interstitial/rewarded request with a local fallback. */
  async requestAd(format: AdFormat, timeoutMs = 12000): Promise<AdOutcome> {
    const request = this.yt?.ads?.requestAd;
    if (typeof request !== "function") {
      // Local browser: resolve as a completed placeholder so the dev revive path works.
      await new Promise<void>((resolve) => setTimeout(resolve, 200));
      return "unavailable";
    }

    try {
      const result = await Promise.race([
        Promise.resolve(request.call(this.yt?.ads, { adFormat: format })),
        new Promise<"timeout">((resolve) => setTimeout(() => resolve("timeout"), timeoutMs)),
      ]);

      if (result === "timeout") return "skipped";
      const raw =
        typeof result === "string"
          ? result
          : (result as { adResult?: unknown; result?: unknown } | null)?.adResult ??
            (result as { result?: unknown } | null)?.result ??
            "completed";
      const text = String(raw).toLowerCase();
      if (text.includes("skip") || text.includes("fail") || text.includes("unfill") || text.includes("unavailable")) {
        return "skipped";
      }
      return "completed";
    } catch {
      return "skipped";
    }
  }

  async load(): Promise<SaveShape | null> {
    try {
      const loadData = this.yt?.game?.loadData;
      if (typeof loadData === "function") {
        const result = await loadData.call(this.yt?.game);
        const payload = result as unknown;
        if (payload) {
          const text =
            payload instanceof Uint8Array
              ? decoder.decode(payload)
              : typeof payload === "string"
                ? payload
                : null;
          if (text) return this.parse(text);
        }
      }
    } catch {
      /* fall through to local */
    }

    try {
      const raw = localStorage.getItem(SAVE_KEY);
      return raw ? this.parse(raw) : null;
    } catch {
      return null;
    }
  }

  async save(value: SaveShape): Promise<void> {
    const text = JSON.stringify(value);
    try {
      const saveData = this.yt?.game?.saveData;
      if (typeof saveData === "function") {
        await saveData.call(this.yt?.game, encoder.encode(text));
        return;
      }
    } catch {
      /* fall back to local storage */
    }
    try {
      localStorage.setItem(SAVE_KEY, text);
    } catch {
      /* storage can be unavailable in private WebViews */
    }
  }

  private parse(text: string): SaveShape | null {
    try {
      const parsed = JSON.parse(text) as Partial<SaveShape>;
      return {
        best: Number(parsed.best) || 0,
        nuts: Number(parsed.nuts) || 0,
        runs: Number(parsed.runs) || 0,
      };
    } catch {
      return null;
    }
  }

  private subscribe(attach: (fn: () => void) => unknown, callback: () => void): void {
    try {
      attach(() => {
        try {
          callback();
        } catch {
          /* ignore */
        }
      });
    } catch {
      /* ignore */
    }
  }
}
