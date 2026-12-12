/**
 * The three rooms of the 150 m Kitchen slice, and the calm stretches where the
 * run lets the player breathe. Pure data and pure functions: no rendering.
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

/** Rest tables: short calm stretches after each difficulty climb. */
export const REST_WINDOWS: readonly (readonly [number, number])[] = [
  [40, 50],
  [95, 105],
] as const;

export function roomAt(metres: number): Room {
  for (let i = ROOMS.length - 1; i >= 0; i--) {
    if (metres >= ROOMS[i].startMetres) return ROOMS[i];
  }
  return ROOMS[0];
}

export function inRestWindow(metres: number): boolean {
  return REST_WINDOWS.some(([start, end]) => metres >= start && metres < end);
}

/** The room a run shows at a distance, for the check that all three appear. */
export function roomsCrossed(fromMetres: number, toMetres: number): RoomId[] {
  const seen: RoomId[] = [];
  for (const room of ROOMS) {
    if (room.startMetres < toMetres && room.endMetres > fromMetres) seen.push(room.id);
  }
  return seen;
}
