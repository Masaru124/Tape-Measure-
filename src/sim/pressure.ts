/**
 * The advancing Kitchen sponge. It starts behind the casing and gains speed
 * with distance. It never becomes impossible to outrun with clean chaining.
 */

import { PRESSURE_BASE_SPEED, PRESSURE_CATCH_DISTANCE, PRESSURE_LEAD, PRESSURE_MAX_LEAD, PRESSURE_SPEED_GAIN } from "./constants.ts";

export class Pressure {
  x = 0;
  active = false;

  reset(playerX: number): void {
    this.x = playerX - PRESSURE_LEAD;
    this.active = false;
  }

  start(): void {
    this.active = true;
  }

  /**
   * Advance the wipe line. `metres` is the run distance in game metres.
   * It never trails further than PRESSURE_MAX_LEAD behind the casing, so a
   * jump to a new table does not leave it behind for good.
   */
  step(dt: number, metres: number, playerX: number): void {
    if (!this.active) return;
    this.x += (PRESSURE_BASE_SPEED + metres * PRESSURE_SPEED_GAIN) * dt;
    const floor = playerX - PRESSURE_MAX_LEAD;
    if (this.x < floor) this.x = floor;
  }

  caught(playerX: number): boolean {
    return this.active && this.x >= playerX - PRESSURE_CATCH_DISTANCE;
  }

  /** Revive: give the player breathing room, but keep the pressure active. */
  pushBack(playerX: number, distance = 1.2): void {
    this.x = Math.min(this.x, playerX - distance);
  }
}
