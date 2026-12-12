/**
 * Simulation tuning. This file is pure data/constants: no DOM, no Three.js,
 * no Web Audio and no platform imports. Both `sim/` and `gen/` may read it.
 */

/** Physics is fixed at 120 Hz. */
export const FIXED_STEP = 1 / 120;
export const MAX_FRAME_DELTA = 0.05;

/** The game's world: +X forward, +Y up, one unit = one metre. */
export const PLAYER_Y = 0.18;
export const MOUTH_X = 0.17;
export const MOUTH_Y = 0.08;
export const STAND_BACK = 0.28;
export const ZONE_METRES = 150;
export const METRES_PER_UNIT = 4;

/**
 * Cantilever model. With unit weight per length the root moment is
 * M = 0.5*w*L^2 + F_tip*L and the critical moment is 0.5*w*L_stand^2.
 * F_tip is zero for the base Kitchen slice; the wind mutator can raise it.
 */
export const STANDOUT = 1.8;
export const BLADE_WEIGHT = 1;
export const MAX_EXTENSION = 2.6;

/** Sag is a smooth curve of the stability ratio. */
export const SAG_MAX = 0.26;
export const FOLD_TIME = 0.16;
export const RECOVER_TIME = 0.55;

/** Extension: v = min(vMax, a * tHeld). */
export const EXTEND_ACCEL = 6.0;
export const EXTEND_SPEED = 3.5;
export const RETRACT_MIN_SPEED = 7.0;

/** Latch forgiveness. Radii are TUNE values, never zero. */
export const LATCH_RADIUS = 0.26;
export const LATCH_ASSIST = 0.08;
export const LATCH_ASSIST_DEGREES = 12;
export const COYOTE_TIME = 0.09;
export const INPUT_BUFFER = 0.1;

/** Slingshot: v_launch = v_base + k_s * L. */
export const LAUNCH_BASE = 4.2;
export const LAUNCH_K = 1.9;

/**
 * Real flight. The case leaves the counter with vx = launch speed and
 * vy = LAUNCH_LIFT, then falls under GRAVITY. Air time is 2 * lift / gravity
 * (0.78 s), so the reach is vx * air time: 4.2 to 5.7 units over the safe
 * hold range. Hold time aims the jump.
 */
export const GRAVITY = 10.5;
export const LAUNCH_LIFT = 4.1;

/** A clean landing slides to the stop point, then the case is at rest. */
/** Units per second a casing creeps forward while it stands in honey. */
export const HONEY_SLIDE = 0.9;

export const SLIDE_TIME = 0.18;
/** A missed landing falls for this long before the run ends. */
export const FALL_TIME = 0.9;

/** Sponge pressure force. */
export const PRESSURE_BASE_SPEED = 0.65;
export const PRESSURE_SPEED_GAIN = 0.0025;
export const PRESSURE_LEAD = 2.4;
export const PRESSURE_CATCH_DISTANCE = 0.14;
/** The wipe never trails further than this behind the casing, so it follows across tables. */
export const PRESSURE_MAX_LEAD = 2.6;

/** Generation limits. Phase 1 uses the zone ramp; Phase 2 uses d(s). */
export const RHO_MIN = 0.45;
export const RHO_MAX = 0.92;
export const HOOK_OFFSET = 0.08;
