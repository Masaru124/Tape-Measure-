/**
 * The ONLY file that touches `ytgame` directly. Every call is guarded and
 * caught so the game also runs in a plain browser. No network access.
 */

export interface YtgameGame {
  firstFrameReady?: () => unknown;
  gameReady?: () => unknown;
  saveData?: (data: Uint8Array) => Promise<unknown> | unknown;
  loadData?: () => Promise<Uint8Array | string | null | undefined> | Uint8Array | string | null | undefined;
  sendScore?: (score: number) => unknown;
}

export interface YtgameSystem {
  onPause?: (callback: () => void) => unknown;
  onResume?: (callback: () => void) => unknown;
  onAudioEnabledChange?: (callback: (enabled: boolean) => void) => unknown;
  isAudioEnabled?: boolean | (() => boolean);
}

export interface YtgameAds {
  requestInterstitialAd?: () => Promise<boolean> | boolean;
  requestRewardedAd?: (rewardId: string) => Promise<boolean> | boolean;
}

export interface Ytgame {
  IN_PLAYABLES_ENV?: boolean;
  game?: YtgameGame;
  system?: YtgameSystem;
  ads?: YtgameAds;
  health?: {
    logError?: (error: unknown) => unknown;
    logWarning?: (message: string) => unknown;
  };
}

export interface YtgameGlobal {
  ytgame?: Ytgame;
}

function findYtgame(): Ytgame | null {
  const scope = globalThis as unknown as YtgameGlobal;
  const candidate = scope.ytgame;
  return candidate && typeof candidate === "object" ? candidate : null;
}

const AD_TIMEOUT_MS = 8000;

export class YouTubePlatform {
  readonly inPlayables: boolean;
  private readonly yt: Ytgame | null;
  private firstFrameSent = false;
  private gameReadySent = false;

  constructor() {
    this.yt = findYtgame();
    this.inPlayables = Boolean(this.yt?.IN_PLAYABLES_ENV);
  }

  /** Call after the first rendered frame (splash or playable first paint). */
  firstFrameReady(): void {
    if (this.firstFrameSent) return;
    this.firstFrameSent = true;
    try {
      this.yt?.game?.firstFrameReady?.();
    } catch (error) {
      this.logError(error);
    }
  }

  /**
   * Call only when the Title screen is visible and accepts taps. The guard
   * also prevents a caller from announcing readiness before first paint.
   */
  gameReady(): void {
    if (this.gameReadySent || !this.firstFrameSent) return;
    this.gameReadySent = true;
    try {
      this.yt?.game?.gameReady?.();
    } catch (error) {
      this.logError(error);
    }
  }

  onPause(callback: () => void): void {
    this.subscribe(this.yt?.system?.onPause, callback);
  }

  onResume(callback: () => void): void {
    this.subscribe(this.yt?.system?.onResume, callback);
  }

  onAudioEnabledChange(callback: (enabled: boolean) => void): void {
    try {
      this.yt?.system?.onAudioEnabledChange?.((enabled) => {
        try {
          callback(Boolean(enabled));
        } catch (error) {
          this.logError(error);
        }
      });
    } catch (error) {
      this.logError(error);
    }
  }

  /** Current platform mute state; defaults to audible in a plain browser. */
  isAudioEnabled(): boolean {
    const value = this.yt?.system?.isAudioEnabled;
    if (typeof value === "function") {
      try {
        return Boolean(value());
      } catch {
        return true;
      }
    }
    return value !== false;
  }

  sendScore(score: number): void {
    try {
      this.yt?.game?.sendScore?.(Math.round(score));
    } catch (error) {
      this.logError(error);
    }
  }

  /** Raw save data from the wrapper. Only used when IN_PLAYABLES_ENV is true. */
  async loadData(): Promise<unknown> {
    if (!this.inPlayables) return null;
    try {
      return await this.yt?.game?.loadData?.();
    } catch (error) {
      this.logError(error);
      return null;
    }
  }

  /** Raw save data to the wrapper. Only used when IN_PLAYABLES_ENV is true. */
  async saveData(text: string): Promise<void> {
    if (!this.inPlayables) return;
    try {
      const encoder = new TextEncoder();
      await this.yt?.game?.saveData?.(encoder.encode(text));
    } catch (error) {
      this.logError(error);
    }
  }

  async requestInterstitialAd(): Promise<boolean> {
    if (!this.inPlayables) return false;
    return this.requestAd(() => this.yt?.ads?.requestInterstitialAd?.());
  }

  async requestRewardedAd(rewardId: string): Promise<boolean> {
    if (!this.inPlayables) return false;
    return this.requestAd(() => this.yt?.ads?.requestRewardedAd?.(rewardId));
  }

  private async requestAd(request: () => Promise<boolean> | boolean | undefined): Promise<boolean> {
    try {
      const result = await Promise.race([
        Promise.resolve(request()),
        new Promise<false>((resolve) => setTimeout(() => resolve(false), AD_TIMEOUT_MS)),
      ]);
      return result === true;
    } catch (error) {
      this.logError(error);
      return false;
    }
  }

  private subscribe(attach: ((callback: () => void) => unknown) | undefined, callback: () => void): void {
    if (typeof attach !== "function") return;
    try {
      attach(() => {
        try {
          callback();
        } catch (error) {
          this.logError(error);
        }
      });
    } catch (error) {
      this.logError(error);
    }
  }

  private logError(error: unknown): void {
    try {
      this.yt?.health?.logError?.(error);
    } catch {
      /* never let health logging break the game */
    }
  }
}
