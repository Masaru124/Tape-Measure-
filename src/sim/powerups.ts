export type PowerKind = "steam" | "magnet" | "protect";

export interface PowerState {
  kind: PowerKind | "none";
  magnetT: number;
}

export const MAGNET_DURATION = 8;
export const MAGNET_LATCH_BONUS = 0.12;
export const STEAM_BONUS_SCORE = 30;

export function createPowerState(): PowerState {
  return { kind: "none", magnetT: 0 };
}

/** Shared world-space pickup position on a platform; used by both sim and renderer. */
export function powerPosition(platform: { endX: number }): { x: number; y: number } {
  return { x: platform.endX - 0.65, y: 0.44 };
}

export function grantPower(state: PowerState, kind: PowerKind): void {
  state.kind = kind;
  state.magnetT = kind === "magnet" ? MAGNET_DURATION : 0;
}

export function tickMagnet(state: PowerState, dt: number): void {
  if (state.kind === "magnet" && state.magnetT > 0) {
    state.magnetT -= dt;
    if (state.magnetT <= 0) {
      state.magnetT = 0;
      state.kind = "none";
    }
  }
}

export function consumeSteam(state: PowerState): number {
  if (state.kind === "steam") {
    state.kind = "none";
    return 0.85;
  }
  return 0;
}

export function consumeProtect(state: PowerState): boolean {
  if (state.kind === "protect") {
    state.kind = "none";
    return true;
  }
  return false;
}

export function nutRadius(state: PowerState): number {
  return state.kind === "magnet" && state.magnetT > 0 ? 1.15 : 0.45;
}

export function latchBonus(state: PowerState): number {
  return state.kind === "magnet" && state.magnetT > 0 ? MAGNET_LATCH_BONUS : 0;
}

/** Deterministic spawn: every 8th platform past index 6 cycles the kinds. */
export function powerForPlatform(index: number): PowerKind | "none" {
  if (index <= 6 || (index - 7) % 8 !== 0) return "none";
  const kinds: PowerKind[] = ["steam", "magnet", "protect"];
  return kinds[Math.floor((index - 7) / 8) % kinds.length];
}
