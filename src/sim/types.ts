import type { TrackObstacleKind } from './track';

export const FIXED_DT = 1 / 60;
export const TICK_MS = 1000 * FIXED_DT;
export const MAX_FRAME_DT = 0.1;
export const PLAYER_CAR_ID = 'player';
export const SECOND_PLAYER_CAR_ID = 'player-2';
/** The countdown begins with hands that put the cars on the grid one by one. */
export const PLACING_TICKS = 132;
/** Then they wind the cars up: 3, 2, 1. */
export const WINDING_TICKS = 180;
export const COUNTDOWN_TICKS = PLACING_TICKS + WINDING_TICKS;

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Quat {
  x: number;
  y: number;
  z: number;
  w: number;
}

export type StunKind = 'none' | 'spin' | 'daze' | 'squash' | 'bubble';
export type CarryKind = 'none' | 'place' | 'fall' | 'repair' | 'nudge';

export interface InputCommand {
  tick: number;
  /** -1 = reverse/brake, 0 = neutral, 1 = throttle */
  throttle: number;
  /** -1 = left, 0 = straight, 1 = right */
  steer: number;
  useItem: boolean;
  reset?: boolean;
}

/** What steers a car: the same for a player, a bot and later a remote player. */
export type CarInput = Pick<InputCommand, 'throttle' | 'steer'> & {
  useItem?: boolean;
  reset?: boolean;
};

export type ItemKind =
  | 'bomb'
  | 'homing-marble'
  | 'lego'
  | 'spring-boost'
  | 'magnet-wrench'
  | 'shield'
  | 'peashooter'
  | 'hammer'
  | 'spinning-top'
  | 'bubble-blower'
  | 'glue';

export type PickupKind = 'item-box' | 'screw' | 'nut';
export type HazardKind =
  | 'homing-marble'
  | 'lego'
  | 'bomb-blast'
  | 'pea'
  | 'hammer-hit'
  | 'spinning-top'
  | 'bubble'
  | 'glue';

export interface PickupSnapshot {
  id: number;
  kind: PickupKind;
  position: Vec3;
  active: boolean;
}

export interface HazardSnapshot {
  id: number;
  kind: HazardKind;
  position: Vec3;
  yaw: number;
}

/** Number of detached visual parts tracked in bits 0..3 of damageMask. */
export function countBrokenParts(damageMask: number): number {
  let count = 0;
  let mask = damageMask & 0xf;
  while (mask !== 0) {
    count += mask & 1;
    mask >>= 1;
  }
  return count;
}

export interface CarSnapshot {
  id: string;
  position: Vec3;
  yaw: number;
  /** Unit vector pointing out of the roof: the car leans with the road. */
  up: Vec3;
  speed: number;
  steer: number;
  isGrounded: boolean;
  /** A hand carries the car to the grid or back to the road it fell off. */
  isHeld: boolean;
  /** Reason the car is currently carried by a hand. */
  carryKind: CarryKind;
  /** Brief grace period after rescue/nudge where weapons and damage are ignored. */
  isInvulnerable: boolean;
  /** Speed change from hitting a wall or a car in this tick [m/s], 0 without a hit. */
  impact: number;
  /** Bitmask of detached visual parts (bits 0..3). */
  damageMask: number;
  /** Current health points (životy), 0 triggers rescue pit-stop. */
  hp: number;
  /** Maximum health points for this car's build. */
  maxHp: number;
  /** Currently held Mario Kart-style item, or null. */
  heldItem: ItemKind | null;
  /** Remaining uses/charges for the held item (0 when empty). */
  heldItemCharges: number;
  /** Active speed boost from a boost pad or item. */
  isBoosting: boolean;
  /** Brief spin-out or daze after getting hit by a weapon. */
  isStunned: boolean;
  /** Type of active stun effect ('none' when not stunned). */
  stunKind: StunKind;
  /** 0..1 progress toward the next part shaking loose. */
  wear: number;
  /** Centreline distance past the start line [m], negative on the grid. */
  progress: number;
  /** Distance from the centreline [m], positive to the right of it. */
  lateral: number;
  /** 1 for the leader; finished cars stay in the order they finished in. */
  place: number;
  /** Completed laps [ms]; the car has finished once it has race.totalLaps of them. */
  lapTimesMs: readonly number[];
  isWrongWay: boolean;
}

export interface RaceSnapshot {
  totalLaps: number;
  /** Ticks left until GO, 0 once the race is running. */
  countdownTicks: number;
  /** Time since GO [ms]. */
  timeMs: number;
}

/** Where something that stands on the road, and gives way to cars, is now. */
export interface MovableSnapshot {
  /** Which of track.obstacles it is. */
  index: number;
  kind: TrackObstacleKind;
  /** Middle of its bottom. */
  position: Vec3;
  yaw: number;
  /** Place on the track. */
  distance: number;
  lateral: number;
  /** Half of the room that it takes across and along the road when turned [m]. */
  halfWidth: number;
  halfDepth: number;
}

export interface WorldSnapshot {
  tick: number;
  race: RaceSnapshot;
  cars: readonly CarSnapshot[];
  pickups: readonly PickupSnapshot[];
  hazards: readonly HazardSnapshot[];
  movables: readonly MovableSnapshot[];
}
