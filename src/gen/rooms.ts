/**
 * The three rooms of the 150 m Kitchen tier, repeated endlessly, and the calm
 * stretches where the run lets the player breathe. Pure data and pure
 * functions: no rendering.
 *
 * Endless rule: the room cycle wraps every 150 m, so metres 150-200 are the
 * workbench again. Rest windows repeat at the same offsets inside each tier.
 */

export type RoomId = "workbench" | "kitchen" | "beam";

export interface Room {
  id: RoomId;
  label: string;
  startMetres: number;
  endMetres: number;
}

export const ROOMS: readonly Room[] = [
  { id: "workbench", label: "Workbench", startMetres: 0, endMetres: 50 },
  { id: "kitchen", label: "Kitchen counter", startMetres: 50, endMetres: 100 },
  { id: "beam", label: "Beam", startMetres: 100, endMetres: 150 },
] as const;

export const TIER_METRES = 150;

/** Rest tables: short calm stretches after each difficulty climb, per tier. */
export const REST_WINDOWS: readonly (readonly [number, number])[] = [
  [40, 50],
  [95, 105],
] as const;

export function roomAt(metres: number): Room {
  const within = ((metres % TIER_METRES) + TIER_METRES) % TIER_METRES;
  for (let i = ROOMS.length - 1; i >= 0; i--) {
    if (within >= ROOMS[i].startMetres) return ROOMS[i];
  }
  return ROOMS[0];
}

export function inRestWindow(metres: number): boolean {
  const within = ((metres % TIER_METRES) + TIER_METRES) % TIER_METRES;
  return REST_WINDOWS.some(([start, end]) => within >= start && within < end);
}

/** Difficulty tier: 1 for 0-150 m, 2 for 150-300 m, and so on. */
export function tierAt(metres: number): number {
  return Math.floor(Math.max(0, metres) / TIER_METRES) + 1;
}

/** The room a run shows at a distance, for the check that all three appear. */
export function roomsCrossed(fromMetres: number, toMetres: number): RoomId[] {
  const seen: RoomId[] = [];
  for (const room of ROOMS) {
    if (room.startMetres < toMetres && room.endMetres > fromMetres) seen.push(room.id);
  }
  return seen;
}
