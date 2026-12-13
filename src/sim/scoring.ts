/**
 * Run score, combo and risk bonus. Pure arithmetic.
 * score = distance + 5 per hook times the live combo + close-call bonuses.
 */

export const COMBO_CAP = 5;
export const CLOSE_CALL_STABILITY = 0.85;

export class Scoring {
  distance = 0;
  hooks = 0;
  combo = 0;
  bestCombo = 0;
  closeCalls = 0;
  bonus = 0;
  score = 0;

  reset(): void {
    this.distance = 0;
    this.hooks = 0;
    this.combo = 0;
    this.bestCombo = 0;
    this.closeCalls = 0;
    this.bonus = 0;
    this.score = 0;
  }

  setDistance(metres: number): void {
    this.distance = metres;
    this.score = Math.round(metres + this.hookScore());
  }

  addHook(stability: number): void {
    this.hooks += 1;
    this.combo = Math.min(COMBO_CAP, this.combo + 1);
    this.bestCombo = Math.max(this.bestCombo, this.combo);
    if (stability >= CLOSE_CALL_STABILITY) this.closeCalls += 1;
    this.score = Math.round(this.distance + this.hookScore());
  }

  addBonus(points: number): void {
    this.bonus += points;
    this.score = Math.round(this.distance + this.hookScore());
  }

  resetCombo(): void {
    this.combo = 0;
    this.score = Math.round(this.distance + this.hookScore());
  }

  private hookScore(): number {
    return this.hooks * 5 * Math.max(1, this.combo) + this.closeCalls * 20 + this.bonus;
  }
}
