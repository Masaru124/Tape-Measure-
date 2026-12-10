/**
 * Four glanceable run values: distance, combo, nuts and the in-world stability
 * arc (the arc itself lives in render/stabilityArc.ts). No per-frame DOM writes
 * unless a displayed value changes.
 */

export class Hud {
  private readonly distance: HTMLElement;
  private readonly nuts: HTMLElement;
  private readonly combo: HTMLElement;
  private readonly progress: HTMLElement;
  private lastDistance = -1;
  private lastNuts = -1;
  private lastCombo = -1;
  private lastProgress = -1;

  constructor() {
    this.distance = document.getElementById("distance") as HTMLElement;
    this.nuts = document.getElementById("nut-count") as HTMLElement;
    this.combo = document.getElementById("combo") as HTMLElement;
    this.progress = document.getElementById("progress-fill") as HTMLElement;
  }

  update(metres: number, nuts: number, combo: number, limit: number): void {
    const rounded = Math.round(metres);
    if (rounded !== this.lastDistance) {
      this.lastDistance = rounded;
      this.distance.textContent = String(rounded);
    }
    if (nuts !== this.lastNuts) {
      this.lastNuts = nuts;
      this.nuts.textContent = String(nuts);
    }
    if (combo !== this.lastCombo) {
      this.lastCombo = combo;
      this.combo.textContent = `x${Math.max(1, combo)}`;
    }
    const progress = Math.min(1, metres / limit);
    const quantized = Math.round(progress * 1000) / 1000;
    if (quantized !== this.lastProgress) {
      this.lastProgress = quantized;
      this.progress.style.transform = `scaleX(${quantized})`;
    }
  }

  reset(): void {
    this.lastDistance = -1;
    this.lastNuts = -1;
    this.lastCombo = -1;
    this.lastProgress = -1;
  }
}
