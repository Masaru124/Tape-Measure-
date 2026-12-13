export type PowerKind = "steam" | "magnet" | "protect";

export interface PowerState {
  kind: PowerKind | "none";
  magnetT: number;
}

export function createPowerState(): PowerState {
  return { kind: "none", magnetT: 0 };
}

export function grantPower(state: PowerState, kind: PowerKind): void {
  state.kind = kind;
  if (kind === "magnet") state.magnetT = 6;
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
    return 0.3;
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
  return state.kind === "magnet" && state.magnetT > 0 ? 1.1 : 0.45;
}

/** Deterministic spawn: every 8th platform past index 6 cycles the kinds. */
export function powerForPlatform(index: number): PowerKind | "none" {
  if (index <= 6 || (index - 7) % 8 !== 0) return "none";
  const kinds: PowerKind[] = ["steam", "magnet", "protect"];
  return kinds[Math.floor((index - 7) / 8) % kinds.length];
}
