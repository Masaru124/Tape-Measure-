/**
 * Ad policy lives here, not in the game class.
 * - Rewarded is strictly opt-in and returns the platform's boolean.
 * - Interstitial is offered only at the results-to-next-run transition.
 * - Both may fail or time out; the game continues without a reward.
 */

import type { YouTubePlatform } from "./youtube.ts";

export const INTERSTITIAL_MIN_INTERVAL_MS = 90_000;
export const INTERSTITIAL_EVERY_N_GAME_OVERS = 2;

export class Ads {
  private gameOvers = 0;
  private lastInterstitialAt = -Infinity;
  private busy = false;

  constructor(private readonly platform: YouTubePlatform) {}

  noteGameOver(): void {
    this.gameOvers += 1;
  }

  /** Every 2nd game over, at least 90 s apart, and only on a restart. */
  canShowInterstitial(now = Date.now()): boolean {
    if (this.busy || !this.platform.inPlayables) return false;
    if (this.gameOvers === 0 || this.gameOvers % INTERSTITIAL_EVERY_N_GAME_OVERS !== 0) return false;
    return now - this.lastInterstitialAt >= INTERSTITIAL_MIN_INTERVAL_MS;
  }

  async showInterstitial(): Promise<boolean> {
    if (!this.canShowInterstitial() || this.busy) return false;
    this.busy = true;
    this.lastInterstitialAt = Date.now();
    const result = await this.platform.requestInterstitialAd();
    this.busy = false;
    return result;
  }

  /** Only called by an explicit, visible opt-in button. */
  async rewarded(rewardId = "rw_revive"): Promise<boolean> {
    if (this.busy || !this.platform.inPlayables) return false;
    this.busy = true;
    const result = await this.platform.requestRewardedAd(rewardId);
    this.busy = false;
    return result;
  }

  get isBusy(): boolean {
    return this.busy;
  }
}
