export type PowerKind = "steam" | "magnet" | "protect";

export interface PowerState {
  kind: PowerKind | "none";
  magnetT: number;
  charges: number;
}

export const MAGNET_DURATION = 10;
export const MAGNET_LATCH_BONUS = 0.16;
export const MAGNET_NUT_MULTIPLIER = 2;
export const STEAM_CHARGES = 2;
export const STEAM_BONUS_SCORE = 40;
export const SHIELD_SAVE_BONUS = 25;

export function createPowerState(): PowerState {
  return { kind: "none", magnetT: 0, charges: 0 };
}

/** Shared world-space pickup position on a platform; used by both sim and renderer. */
export function powerPosition(platform: { endX: number }): { x: number; y: number } {
  return { x: platform.endX - 0.65, y: 0.44 };
}

export function grantPower(state: PowerState, kind: PowerKind): void {
  state.kind = kind;
  state.magnetT = kind === "magnet" ? MAGNET_DURATION : 0;
  state.charges = kind === "steam" ? STEAM_CHARGES : kind === "protect" ? 1 : 0;
}

export function tickMagnet(state: PowerState, dt: number): void {
  if (state.kind === "magnet" && state.magnetT > 0) {
    state.magnetT -= dt;
    if (state.magnetT <= 0) {
      state.magnetT = 0;
      state.kind = "none";
      state.charges = 0;
    }
  }
}

export function consumeSteam(state: PowerState): number {
  if (state.kind === "steam") {
    state.charges = Math.max(0, state.charges - 1);
    if (state.charges <= 0) state.kind = "none";
    return 0.95;
  }
  return 0;
}

export function consumeProtect(state: PowerState): boolean {
  if (state.kind === "protect") {
    state.charges = Math.max(0, state.charges - 1);
    if (state.charges <= 0) state.kind = "none";
    return true;
  }
  return false;
}

export function nutRadius(state: PowerState): number {
  return state.kind === "magnet" && state.magnetT > 0 ? 1.25 : 0.48;
}

export function latchBonus(state: PowerState): number {
  return state.kind === "magnet" && state.magnetT > 0 ? MAGNET_LATCH_BONUS : 0;
}

/** Deterministic spawn: every 4th platform past index 2 cycles through the 3 kinds. */
export function powerForPlatform(index: number): PowerKind | "none" {
  if (index < 3 || (index - 3) % 4 !== 0) return "none";
  const kinds: PowerKind[] = ["steam", "magnet", "protect"];
  return kinds[Math.floor((index - 3) / 4) % kinds.length];
}
