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
  private readonly tierLabel: HTMLElement | null;
  private readonly powerLabel: HTMLElement | null;
  private lastDistance = -1;
  private lastNuts = -1;
  private lastCombo = -1;
  private lastProgress = -1;
  private lastTier = -1;
  private lastPower = "";

  constructor() {
    this.distance = document.getElementById("distance") as HTMLElement;
    this.nuts = document.getElementById("nut-count") as HTMLElement;
    this.combo = document.getElementById("combo") as HTMLElement;
    this.progress = document.getElementById("progress-fill") as HTMLElement;
    this.tierLabel = document.getElementById("tier-label");
    this.powerLabel = document.getElementById("power-label");
  }

  update(metres: number, nuts: number, combo: number, limit: number, power = "none", magnetT = 0): void {
    const rounded = Math.round(metres);
    if (rounded !== this.lastDistance) {
      this.lastDistance = rounded;
      this.distance.textContent = String(rounded);
    }
    if (nuts !== this.lastNuts) {
      if (this.lastNuts >= 0 && nuts > this.lastNuts) this.pop(this.nuts.parentElement);
      this.lastNuts = nuts;
      this.nuts.textContent = String(nuts);
    }
    if (combo !== this.lastCombo) {
      if (this.lastCombo >= 0 && combo > this.lastCombo) this.pop(this.combo);
      this.lastCombo = combo;
      this.combo.textContent = `x${Math.max(1, combo)}`;
    }
    const tier = Math.floor(metres / limit) + 1;
    const within = metres % limit;
    const progress = Math.min(1, within / limit);
    const quantized = Math.round(progress * 1000) / 1000;
    if (quantized !== this.lastProgress) {
      this.lastProgress = quantized;
      this.progress.style.transform = `scaleX(${quantized})`;
    }
    if (tier !== this.lastTier && this.tierLabel) {
      this.lastTier = tier;
      this.tierLabel.textContent = `tier ${tier}`;
    }
    const powerText = power === "steam" ? "STEAM READY" : power === "magnet" ? `MAGNET ${Math.ceil(magnetT)}s` : power === "protect" ? "PROTECT READY" : "";
    if (powerText !== this.lastPower) {
      this.lastPower = powerText;
      if (this.powerLabel) {
        this.powerLabel.textContent = powerText;
        this.powerLabel.style.display = powerText ? "" : "none";
        this.powerLabel.className = `power ${power === "none" ? "" : power}`;
      }
    }
  }

  reset(): void {
    this.lastDistance = -1;
    this.lastNuts = -1;
    this.lastCombo = -1;
    this.lastProgress = -1;
    if (this.powerLabel) {
      this.powerLabel.style.display = "none";
      this.powerLabel.className = "power";
    }
    this.lastTier = -1;
    this.lastPower = "";
  }

  private pop(node: HTMLElement | null): void {
    if (!node || typeof node.animate !== "function") return;
    node.animate(
      [{ transform: "scale(1.22)" }, { transform: "scale(1)" }],
      { duration: 140, easing: "ease-out" },
    );
  }
}
