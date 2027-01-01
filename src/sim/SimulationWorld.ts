import RAPIER from '@dimforge/rapier3d-compat';
import { pickWeightedItem } from './itemBalance';
import { LapTracker } from './LapTracker';
import { createPrng, type Prng } from './prng';
import {
  buildRoadMesh,
  buildWallMeshes,
  locateObstacles,
  locateOnTrack,
  offsetFromCentre,
  type Track,
  type TrackSample,
  type TriangleMesh,
} from './track';
import {
  type CarInput,
  type CarryKind,
  type CarSnapshot,
  COUNTDOWN_TICKS,
  countBrokenParts,
  FIXED_DT,
  type HazardKind,
  type HazardSnapshot,
  type ItemKind,
  type MovableSnapshot,
  type PickupKind,
  type PickupSnapshot,
  PLACING_TICKS,
  type StunKind,
  TICK_MS,
  type Vec3,
  type WorldSnapshot,
} from './types';
import { type CarBuild, STANDARD_BUILD } from './upgrades';
import { addScaled, cross, dot, getForward, normalize, UP } from './vec3';

let rapierInitPromise: Promise<void> | null = null;

export function ensureRapierInit(): Promise<void> {
  if (!rapierInitPromise) {
    rapierInitPromise = RAPIER.init();
  }
  return rapierInitPromise;
}

/** How long a hand takes to put a car on the grid, and from what height [m]. */
const PLACING_CARRY_TICKS = 84;
const PLACING_HEIGHT = 13;
/** How far behind the start line the first car waits for GO [m]. */
const GRID_DISTANCE = 8;
/** Every other car waits this much further back [m], on the other side. */
const GRID_STAGGER = 2.6;
const GRID_LATERAL = 2.3;

/** A car this deep below the road is not coming back on its own [m]. */
const FALL_DEPTH = 6.5;
/** A car that stands on something this much lower than the road has fallen [m]. */
const LEDGE_DEPTH = 1.5;
/** In water a car has to disappear first [m]. */
const SINK_DEPTH = 1.8;
const RESCUE_TICKS = 84;
/** The rescuing hand arches this high above the straight way back [m]. */
const RESCUE_LIFT = 8;
/** Repair pit-stop at 0 HP: quick low lift, fix mid-air, restore 80% HP. */
const REPAIR_TICKS = 90;
const REPAIR_LIFT = 3.2;
const REPAIR_HP_RATIO = 0.8;
/** Quick side nudge to straighten a car facing the wrong way or manually reset. */
const NUDGE_TICKS = 30;
const NUDGE_LIFT = 0.35;
const NUDGE_EXIT_SPEED = 4.5;
const POST_RESCUE_INVULN_TICKS = 75;
const POST_NUDGE_INVULN_TICKS = 45;
const WRONG_WAY_AUTO_NUDGE_TICKS = 90;
const WRONG_WAY_COS_THRESHOLD = -0.34;
const RESET_COOLDOWN_TICKS = 180;
/** Samples between the edge of the gap and the spot where the car goes on. */
const RESCUE_RUN_OUT = 4;
/** Free road that the car needs there to steer around the next obstacle [m]. */
const RESCUE_CLEARANCE = 6;

const FLOOR_Y = -0.1;
const GROUND_MARGIN = 30;
/** About as high as the wooden blocks, so a flying car can clear them. */
const WALL_HEIGHT = 1.2;
const WALL_DEPTH = FALL_DEPTH + 2;
const ROAD_MARGIN = 0.25;
const CAR_RADIUS = 0.7;
/** Cars bump into each other with a capsule as long and wide as their body. */
const BUMPER_RADIUS = 0.85;
const BUMPER_HALF_LENGTH = 0.5;
const CAR_LENGTH = 2 * (BUMPER_HALF_LENGTH + BUMPER_RADIUS);

/** Collision groups: what a collider is in the upper half, what it hits below. */
const IS_TRACK = 1;
const IS_CAR = 2;
const IS_BUMPER = 4;
const IS_OBSTACLE = 8;
const TRACK_GROUPS = (IS_TRACK << 16) | IS_CAR;
/** Obstacles also bump into each other, but not into the road. */
const OBSTACLE_GROUPS = ((IS_TRACK | IS_OBSTACLE) << 16) | IS_CAR | IS_OBSTACLE;
const CAR_GROUPS = (IS_CAR << 16) | IS_TRACK;
const BUMPER_GROUPS = (IS_BUMPER << 16) | IS_BUMPER;

const GRAVITY = { x: 0, y: -24, z: 0 };
const MAX_REVERSE_SPEED = 11;
const ACCELERATION = 26;
const BRAKE_DECELERATION = 34;
const COAST_DRAG = 1.9;
const BOOST_BONUS_SPEED = 9.5;
const BOOST_ACCELERATION = 46;
const BOOST_PAD_TICKS = 52;
const MINI_BOOST_TICKS = 16;
const START_BOOST_TICKS = 36;
const START_WINDOW_TICKS = 42;
const SPRING_BOOST_TICKS = 90;
const WRENCH_INVULN_TICKS = 150;
const DAZE_TICKS = 60;
const DAZE_SPEED_SCALE = 0.52;
const DAZE_TURN_SCALE = 0.85;
const LEGO_BOUNCE_Y = 8.0;
const LEGO_PUSH = 5.5;
const LEGO_DAZE_TICKS = 24;
const IMPACT_COOLDOWN_TICKS = 36;
const MAX_IMPACT_WEAR = 0.45;
const MAX_IMPACT_HP = 11;
const IMPACT_HP_MULTIPLIER = 12;
const NORMAL_GRIP = 10.5;
const RAYCAST_MARGIN = 0.35;
/** Pickups & hazards constants. */
const ITEM_BOX_RESPAWN_TICKS = 300;
const PART_RESPAWN_TICKS = 420;
const PICKUP_RADIUS = 2.1;
const PICKUP_HEIGHT = 2.2;
const HAZARD_RADIUS = 1.85;
const MARBLE_SPEED = 46;
const HOMING_MARBLE_LIFETIME = 600;
const BOX_PICKUP_COOLDOWN_TICKS = 54;
const MAX_PERSISTENT_TRAPS = 40;
const PEASHOOTER_CHARGES = 7;
const PEA_FIRE_INTERVAL_TICKS = 12;
const PEA_SPEED = 54;
const PEA_LIFETIME = 34;
const PEA_RADIUS = 1.6;
const PEA_DAMAGE = 6;
const PEA_DAZE_TICKS = 22;
export const HAMMER_RANGE = 11.5;
export const HAMMER_MAX_DY = 4.5;
const HAMMER_CHARGES = 3;
const HAMMER_COOLDOWN_TICKS = 40;
const HAMMER_SQUASH_TICKS = 108;
const HAMMER_DAMAGE = 14;
const HAMMER_VISUAL_TICKS = 22;
const SQUASH_SPEED_SCALE = 0.55;
const SQUASH_TURN_SCALE = 0.9;
const TOP_SPEED = 42;
const TOP_LIFETIME = 360;
const TOP_LATERAL_SPEED = 11;
const TOP_RADIUS = 1.9;
const TOP_DAMAGE = 14;
const TOP_PUSH = 15;
const TOP_STUN_TICKS = 36;
const BUBBLE_LIFETIME = 900;
const BUBBLE_RADIUS = 2.0;
const BUBBLE_STUN_TICKS = 72;
const BUBBLE_DAMAGE = 6;
const BUBBLE_SPEED_SCALE = 0.48;
const BUBBLE_TURN_SCALE = 0.75;
const GLUE_RADIUS = 2.3;
const GLUE_DAZE_TICKS = 75;
const GLUE_DAMAGE = 4;
const HOMING_RANGE = 120;
const HOMING_LATERAL_STEP = 0.28;
const BOMB_RADIUS = 14;
const BOMB_MAX_DY = 4.5;
const BOMB_MIN_PUSH = 16;
const BOMB_MAX_PUSH = 24;
const BOMB_LIFT_SPEED = 6.5;
const BOMB_STUN_TICKS = 45;
const BOMB_DAMAGE = 14;
const BOMB_BLAST_TICKS = 22;
const PART_BITS = 4;
const SPARE_PART_COUNT = 12;
/** Gap between a rolling car and the road, so that they do not collide [m]. */
const ROAD_CLEARANCE = 0.02;
/** The road has to fall away from the car this fast to let it fly [m/s]. */
const TAKE_OFF_SPEED = 3;
/** Damping and floor friction take less than this from a free car [m/s]. */
const MIN_IMPACT = 0.25;
/** Part of the way to the lean of the road, or of the flight, made in a tick. */
const LEAN_FOLLOW = 0.25;
const FLIGHT_LEAN_FOLLOW = 0.07;
/** A flying car points its nose along its path up to this angle [rad]. */
const MAX_FLIGHT_PITCH = 0.7;

/**
 * How fast a shoved obstacle slows down [m/s², rad/s²]. The light ones have more
 * drag for their weight, otherwise they would never stop. A car that only leans on
 * a heavy one does not move it.
 */
const SCRAPE_DECELERATION = 7;
const DRAG = 1800;
const SCRAPE_SPIN_DECELERATION = 5;

/** Way of a hand that holds a car. */
interface Carry {
  kind: Exclude<CarryKind, 'none'>;
  from: Vec3;
  to: Vec3;
  fromYaw: number;
  toYaw: number;
  /** Height of the arch above the straight line [m]. */
  lift: number;
  startTick: number;
  endTick: number;
  repaired?: boolean;
}

interface PickupEntity {
  id: number;
  kind: PickupKind;
  distance: number;
  lateral: number;
  position: Vec3;
  active: boolean;
  respawnTicks: number;
}

interface HazardEntity {
  id: number;
  kind: HazardKind;
  ownerIndex: number;
  distance: number;
  lateral: number;
  position: Vec3;
  yaw: number;
  lifeTicks: number;
  safeTicks: number;
  vx?: number;
  vz?: number;
  lateralVel?: number;
}

/** Something on the road that cars can shove. */
interface MovableEntity {
  body: RAPIER.RigidBody;
  mass: number;
  halfWidth: number;
  halfDepth: number;
  /** [m/s²] */
  deceleration: number;
  /** Where it stands before anybody hits it. */
  home: MovableSnapshot;
  /** Replaced with every move, so that older snapshots keep the old one. */
  place: MovableSnapshot;
}

interface CarEntity {
  id: string;
  body: RAPIER.RigidBody;
  bumper: RAPIER.Collider;
  build: CarBuild;
  /** Set while a hand holds the car; physics leaves it alone then. */
  carry: Carry | null;
  /** Normal of the road under the car, UP in the air. */
  normal: Vec3;
  /** Follows the normal without the edges between the flat bits of road. */
  up: Vec3;
  yaw: number;
  steer: number;
  isGrounded: boolean;
  impact: number;
  damageMask: number;
  hp: number;
  wear: number;
  heldItem: ItemKind | null;
  heldItemCharges: number;
  recentItems: ItemKind[];
  itemFireCooldownTicks: number;
  boxPickupCooldownTicks: number;
  boostTicks: number;
  shieldTicks: number;
  stunTicks: number;
  stunKind: StunKind;
  stunSpinRate: number;
  invulnTicks: number;
  resetCooldownTicks: number;
  prevReset: boolean;
  wrongWayTicks: number;
  impactCooldownTicks: number;
  prevUseItem: boolean;
  heldThrottleEarly: boolean;
  timedStartBoost: boolean;
  laps: LapTracker;
}

/** Returns index of the nearest valid rival within hammer reach, or -1. */
export function findHammerTargetIndex(
  cars: readonly Pick<CarSnapshot, 'position' | 'isHeld' | 'isInvulnerable'>[],
  ownerIndex: number,
): number {
  const owner = cars[ownerIndex];
  if (!owner) return -1;
  let bestIdx = -1;
  let bestDist = HAMMER_RANGE;
  for (let i = 0; i < cars.length; i += 1) {
    if (i === ownerIndex) continue;
    const other = cars[i];
    if (other.isHeld || other.isInvulnerable) continue;
    const dy = Math.abs(other.position.y - owner.position.y);
    if (dy > HAMMER_MAX_DY) continue;
    const dist = Math.hypot(
      other.position.x - owner.position.x,
      other.position.z - owner.position.z,
    );
    if (dist <= bestDist) {
      bestDist = dist;
      bestIdx = i;
    }
  }
  return bestIdx;
}

function getInitialItemCharges(item: ItemKind): number {
  if (item === 'peashooter') return PEASHOOTER_CHARGES;
  if (item === 'hammer') return HAMMER_CHARGES;
  return 1;
}

/** Yaw of a car that drives along the track. */
function getYaw({ dirX, dirZ }: TrackSample): number {
  return Math.atan2(-dirX, -dirZ);
}

/** Centre of a car standing on the road next to a sample. */
function getStandingPoint(
  sample: TrackSample,
  lateral: number,
  forward = 0,
): Vec3 {
  const { x, y, z } = offsetFromCentre(sample, lateral);
  return {
    x: x + sample.dirX * forward,
    y: y + CAR_RADIUS + 0.05,
    z: z + sample.dirZ * forward,
  };
}

/** Roof direction of a flying car, whose nose follows its path. */
function getFlightLean({ body, yaw }: CarEntity): Vec3 {
  const vel = body.linvel();
  const forward = getForward(yaw, UP);
  const pitch = Math.max(
    -MAX_FLIGHT_PITCH,
    Math.min(MAX_FLIGHT_PITCH, Math.atan2(vel.y, Math.abs(dot(vel, forward)))),
  );
  return {
    x: -forward.x * Math.sin(pitch),
    y: Math.cos(pitch),
    z: -forward.z * Math.sin(pitch),
  };
}

export class SimulationWorld {
  readonly prng: Prng;
  private readonly track: Track;
  private readonly seed: number;
  private readonly builds?: readonly CarBuild[];
  private readonly world: RAPIER.World;
  private readonly cars: readonly CarEntity[];
  private readonly pickups: PickupEntity[];
  private readonly hazards: HazardEntity[] = [];
  private readonly movables: MovableEntity[] = [];
  private nextHazardId = 1;
  private readonly groundRay: RAPIER.Ray;
  private readonly bumperTurn = { x: 0, y: 0, z: 0, w: 1 };
  private tick = 0;

  private constructor(
    track: Track,
    carIds: readonly string[],
    seed: number,
    builds?: readonly CarBuild[],
  ) {
    this.track = track;
    this.seed = seed;
    this.builds = builds;
    this.prng = createPrng(seed);
    this.world = new RAPIER.World(GRAVITY);
    this.groundRay = new RAPIER.Ray(
      { x: 0, y: 0, z: 0 },
      { x: 0, y: -1, z: 0 },
    );
    this.buildTrackColliders();
    this.pickups = this.buildPickups();
    this.cars = carIds.map((id, slot) =>
      this.spawnCar(id, slot, carIds.length, builds?.[slot] ?? STANDARD_BUILD),
    );
  }

  /** Cars line up on the grid in the given order, the first one in front. */
  static async create(
    track: Track,
    carIds: readonly string[],
    seed = 1,
    builds?: readonly CarBuild[],
  ): Promise<SimulationWorld> {
    await ensureRapierInit();
    return new SimulationWorld(track, carIds, seed, builds);
  }

  /**
   * Disposes this world and returns a new one with the same track and cars. The
   * pickups lie elsewhere only with another seed. Rebuilding instead of resetting
   * fields means no state can leak into the next race.
   */
  restart(seed = this.seed, builds = this.builds): SimulationWorld {
    const carIds = this.cars.map(({ id }) => id);
    this.dispose();
    return new SimulationWorld(this.track, carIds, seed, builds);
  }

  private buildTrackColliders(): void {
    const { samples } = this.track;
    const groundHalfSize =
      GROUND_MARGIN +
      Math.max(
        ...samples.map(({ x, z }) => Math.max(Math.abs(x), Math.abs(z))),
      );

    const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    const floor = RAPIER.ColliderDesc.cuboid(
      groundHalfSize,
      0.5,
      groundHalfSize,
    ).setTranslation(0, FLOOR_Y - 0.5, 0);
    const toCollider = ({ vertices, indices }: TriangleMesh) =>
      RAPIER.ColliderDesc.trimesh(
        vertices,
        indices,
        // Without it cars would trip over the edges between the triangles
        RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES,
      );

    for (const desc of [
      floor,
      toCollider(buildRoadMesh(this.track, ROAD_MARGIN)),
    ]) {
      desc.setCollisionGroups(TRACK_GROUPS).setFriction(0.1).setRestitution(0);
      this.world.createCollider(desc, body);
    }
    for (const wall of buildWallMeshes(this.track, WALL_HEIGHT, WALL_DEPTH)) {
      const desc = toCollider(wall)
        .setCollisionGroups(TRACK_GROUPS)
        .setFriction(0.05)
        .setRestitution(0.25);
      this.world.createCollider(desc, body);
    }

    this.track.obstacles.forEach((obs, index) => {
      const { halfWidth, halfDepth, height, mass } = obs;
      const sample = this.sampleAtDistance(obs.distance);
      const position = offsetFromCentre(sample, obs.lateral);
      const yaw = getYaw(sample);
      const turn = { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) };
      // It only slides over the road and turns on it
      const movable = this.world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(position.x, position.y, position.z)
          .setRotation(turn)
          .enabledTranslations(true, false, true)
          .enabledRotations(false, true, false),
      );
      const desc = RAPIER.ColliderDesc.cuboid(halfWidth, height / 2, halfDepth)
        .setTranslation(0, height / 2, 0)
        .setMass(mass)
        .setCollisionGroups(OBSTACLE_GROUPS)
        .setFriction(0.05)
        .setRestitution(0.3);
      this.world.createCollider(desc, movable);
      const place = { ...obs, index, position, yaw };
      const entity: MovableEntity = {
        body: movable,
        mass,
        halfWidth,
        halfDepth,
        deceleration: Math.max(SCRAPE_DECELERATION, DRAG / mass),
        home: place,
        place,
      };
      this.placeMovable(entity);
      entity.home = entity.place;
      this.movables.push(entity);
    });
  }

  /** Works out where an obstacle has got to and keeps it on the road. */
  private placeMovable(movable: MovableEntity): void {
    const { body, place } = movable;
    const { x, z } = body.translation();
    const turn = body.rotation();
    const yaw = 2 * Math.atan2(turn.y, turn.w);
    const { segment, distance, lateral, roadY } = locateOnTrack(
      this.track,
      x,
      z,
    );
    const sample = this.track.samples[segment];
    if (!sample.hasRoad) {
      // It fell off the edge of a jump, so the children put it back
      const { home } = movable;
      const half = home.yaw / 2;
      body.setTranslation(home.position, false);
      body.setRotation(
        { x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) },
        false,
      );
      body.setLinvel({ x: 0, y: 0, z: 0 }, false);
      body.setAngvel({ x: 0, y: 0, z: 0 }, false);
      movable.place = home;
      return;
    }
    const askew = yaw - getYaw(sample);
    const [cos, sin] = [Math.abs(Math.cos(askew)), Math.abs(Math.sin(askew))];
    const halfWidth = movable.halfWidth * cos + movable.halfDepth * sin;
    const halfDepth = movable.halfDepth * cos + movable.halfWidth * sin;

    const limit = this.track.roadHalfWidth - halfWidth;
    const inside = Math.max(-limit, Math.min(limit, lateral));
    const position = {
      x: x - sample.dirZ * (inside - lateral),
      y: roadY,
      z: z + sample.dirX * (inside - lateral),
    };
    body.setTranslation(position, false);
    movable.place = {
      index: place.index,
      kind: place.kind,
      position,
      yaw,
      distance,
      lateral: inside,
      halfWidth,
      halfDepth,
    };
  }

  /** Obstacles that a car has hit scrape to a stop. */
  private slowMovables(): void {
    for (const movable of this.movables) {
      const { body } = movable;
      if (
        body.linvel().x === 0 &&
        body.linvel().z === 0 &&
        body.angvel().y === 0
      )
        continue;
      this.placeMovable(movable);
      const velocity = body.linvel();
      const spin = body.angvel().y;
      const speed = Math.hypot(velocity.x, velocity.z);
      const keep =
        speed === 0
          ? 0
          : Math.max(0, 1 - (movable.deceleration * FIXED_DT) / speed);
      body.setLinvel(
        { x: velocity.x * keep, y: 0, z: velocity.z * keep },
        false,
      );
      const slower = Math.abs(spin) - SCRAPE_SPIN_DECELERATION * FIXED_DT;
      body.setAngvel(
        { x: 0, y: Math.sign(spin) * Math.max(0, slower), z: 0 },
        false,
      );
    }
  }

  private sampleAtDistance(distance: number): TrackSample {
    const { samples, spacing, length } = this.track;
    const wrapped = ((distance % length) + length) % length;
    return samples[Math.floor(wrapped / spacing) % samples.length];
  }

  private isSafeRoadDistance(
    distance: number,
    beforeJumpMargin = 16,
    afterJumpMargin = beforeJumpMargin,
  ): boolean {
    const { samples, spacing, length } = this.track;
    const wrapped = ((distance % length) + length) % length;
    if (wrapped < 28 || wrapped > length - 25) return false;
    const centerIndex = Math.floor(wrapped / spacing) % samples.length;
    const backSteps = Math.ceil(afterJumpMargin / spacing);
    const forwardSteps = Math.ceil(beforeJumpMargin / spacing);
    for (let offset = -backSteps; offset <= forwardSteps; offset += 1) {
      const idx = (centerIndex + offset + samples.length) % samples.length;
      if (!samples[idx].hasRoad) return false;
    }
    return true;
  }

  private overlapsObstacle(
    distance: number,
    lateral: number,
    margin = 2.4,
  ): boolean {
    const { length } = this.track;
    const places = this.movables.map(({ place }) => place);
    return locateObstacles(this.track, places).some((obs) => {
      const diff = Math.abs(distance - obs.distance) % length;
      const along = Math.min(diff, length - diff);
      return (
        along < obs.halfDepth + margin &&
        Math.abs(lateral - obs.lateral) < obs.halfWidth + 1.4
      );
    });
  }

  private buildPickups(): PickupEntity[] {
    const { length, roadHalfWidth, extraItemBoxDistances } = this.track;
    const pickups: PickupEntity[] = [];
    let nextId = 1;

    // Place mystery item box rows evenly along safe road stretches
    const boxStations = Math.max(3, Math.round(length / 150));
    const boxLaterals = [-2.6, 0, 2.6];
    const stationDistances: number[] = [];
    for (let s = 0; s < boxStations; s += 1) {
      let dist = ((s + 0.5) / boxStations) * length;
      for (let nudge = 0; nudge < 80; nudge += 1) {
        if (this.isSafeRoadDistance(dist, 16, 48)) break;
        dist = (dist + 6) % length;
      }
      stationDistances.push(dist);
    }
    for (const extraDist of extraItemBoxDistances) {
      stationDistances.push(extraDist);
    }

    for (const dist of stationDistances) {
      const sample = this.sampleAtDistance(dist);
      for (const lateral of boxLaterals) {
        if (this.overlapsObstacle(dist, lateral)) continue;
        const pt = offsetFromCentre(sample, lateral);
        pickups.push({
          id: nextId++,
          kind: 'item-box',
          distance: dist,
          lateral,
          position: { x: pt.x, y: pt.y + 0.9, z: pt.z },
          active: true,
          respawnTicks: 0,
        });
      }
    }

    // Scatter random screws and nuts along drivable sections
    const sparePartCount = Math.max(SPARE_PART_COUNT, Math.round(length / 48));
    const maxLateral = Math.max(1, roadHalfWidth - 1.4);
    const chosenDistances: number[] = [];
    let attempts = 0;
    while (chosenDistances.length < sparePartCount && attempts < 260) {
      attempts += 1;
      const dist = this.prng.range(30, length - 28);
      if (!this.isSafeRoadDistance(dist, 10, 40)) continue;
      const tooClose = chosenDistances.some((other) => {
        const diff = Math.abs(dist - other) % length;
        return Math.min(diff, length - diff) < 20;
      });
      if (tooClose) continue;
      const lateral = this.prng.range(-maxLateral, maxLateral);
      if (this.overlapsObstacle(dist, lateral)) continue;
      chosenDistances.push(dist);
      const sample = this.sampleAtDistance(dist);
      const pt = offsetFromCentre(sample, lateral);
      pickups.push({
        id: nextId++,
        kind: this.prng.next() < 0.5 ? 'screw' : 'nut',
        distance: dist,
        lateral,
        position: { x: pt.x, y: pt.y + 0.65, z: pt.z },
        active: true,
        respawnTicks: 0,
      });
    }

    return pickups;
  }

  /** The car hangs in a hand above its place on the grid. */
  private spawnCar(
    id: string,
    slot: number,
    count: number,
    build: CarBuild,
  ): CarEntity {
    const line = this.track.samples[0];
    const distance = GRID_DISTANCE + slot * GRID_STAGGER;
    const spot = getStandingPoint(
      line,
      slot % 2 === 0 ? -GRID_LATERAL : GRID_LATERAL,
      -distance,
    );
    const above = addScaled(spot, UP, PLACING_HEIGHT);
    const yaw = getYaw(line);

    const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(above.x, above.y, above.z)
      .lockRotations()
      .setLinearDamping(0.25)
      .setCanSleep(false)
      .setEnabled(false);
    const body = this.world.createRigidBody(bodyDesc);

    const colliderDesc = RAPIER.ColliderDesc.ball(CAR_RADIUS)
      .setCollisionGroups(CAR_GROUPS)
      .setFriction(0)
      .setRestitution(0.15)
      .setMass(120);
    this.world.createCollider(colliderDesc, body);

    const bumperDesc = RAPIER.ColliderDesc.capsule(
      BUMPER_HALF_LENGTH,
      BUMPER_RADIUS,
    )
      .setCollisionGroups(BUMPER_GROUPS)
      .setFriction(0)
      .setRestitution(0.4)
      .setMass(0);
    const bumper = this.world.createCollider(bumperDesc, body);

    const startTick = Math.round(
      ((PLACING_TICKS - PLACING_CARRY_TICKS) * slot) / count,
    );
    return {
      id,
      body,
      bumper,
      build,
      carry: {
        kind: 'place',
        from: above,
        to: spot,
        fromYaw: yaw,
        toYaw: yaw,
        lift: 0,
        startTick,
        endTick: startTick + PLACING_CARRY_TICKS,
      },
      normal: UP,
      up: UP,
      yaw,
      steer: 0,
      isGrounded: false,
      impact: 0,
      damageMask: 0,
      hp: build.maxHp,
      wear: 0,
      heldItem: null,
      heldItemCharges: 0,
      recentItems: [],
      itemFireCooldownTicks: 0,
      boxPickupCooldownTicks: 0,
      boostTicks: 0,
      shieldTicks: 0,
      stunTicks: 0,
      stunKind: 'none',
      stunSpinRate: 0,
      invulnTicks: 0,
      resetCooldownTicks: 0,
      prevReset: false,
      wrongWayTicks: 0,
      impactCooldownTicks: 0,
      prevUseItem: false,
      heldThrottleEarly: false,
      timedStartBoost: false,
      laps: new LapTracker(this.track, spot.x, spot.z),
    };
  }

  /** Moves the world by one tick; inputs go in the order of snapshot.cars. */
  step(inputs: readonly CarInput[]): WorldSnapshot {
    this.cars.forEach((car, i) => {
      if (!car.carry) this.driveCar(car, inputs[i]);
    });

    const preVels = this.cars.map(({ body }) => body.linvel());
    const intended = preVels.map((vel) => addScaled(vel, GRAVITY, FIXED_DT));
    this.world.timestep = FIXED_DT;
    this.world.step();
    this.slowMovables();
    this.tick += 1;

    this.cars.forEach((car, i) => {
      if (car.carry) {
        this.carryCar(car, car.carry);
      } else {
        this.leanWithRoad(car);
        // The road pushes along its normal, anything else is a hit
        const change = addScaled(car.body.linvel(), intended[i], -1);
        const hit = addScaled(change, car.normal, -dot(change, car.normal));
        const impact = Math.sqrt(dot(hit, hit));
        car.impact = impact < MIN_IMPACT ? 0 : impact;
        this.glanceOffWall(car, preVels[i]);
        this.updateWear(car);
      }

      const { x, z } = car.body.translation();
      car.laps.update(x, z, this.getRaceTimeMs());
      if (!car.carry && this.hasFallen(car)) this.rescueCar(car);
    });

    if (this.getCountdownTicks() === 0) {
      this.updateShieldCollisions();
      this.updatePickups();
      this.updateHazards();
    }

    return this.getSnapshot();
  }

  /** The road or the floor right under the centre of a car, null in the air. */
  private findGround(centre: Vec3): RAPIER.RayColliderIntersection | null {
    this.groundRay.origin = centre;
    const hit = this.world.castRayAndGetNormal(
      this.groundRay,
      CAR_RADIUS + RAYCAST_MARGIN,
      true,
      undefined,
      CAR_GROUPS,
    );
    // Inside an obstacle the ray has no normal, and the car nothing to drive on
    return hit && hit.normal.y > 0 ? hit : null;
  }

  /** Leans the car with the road under it. */
  private leanWithRoad(car: CarEntity): void {
    const hit = this.findGround(car.body.translation());
    car.isGrounded = hit !== null;
    car.normal = hit?.normal ?? UP;

    const lean = car.isGrounded ? car.normal : getFlightLean(car);
    const follow = car.isGrounded ? LEAN_FOLLOW : FLIGHT_LEAN_FOLLOW;
    car.up = normalize(
      addScaled(addScaled(car.up, car.up, -follow), lean, follow),
    );
  }

  private hasFallen(car: CarEntity): boolean {
    const { roadY, lateral } = car.laps.position;
    const { waterY = roadY } = this.track;
    const depth = roadY - (car.body.translation().y - CAR_RADIUS);
    return (
      depth > Math.max(FALL_DEPTH, roadY - waterY + SINK_DEPTH) ||
      (car.isGrounded &&
        (depth > LEDGE_DEPTH || Math.abs(lateral) > this.track.roadHalfWidth))
    );
  }

  /**
   * The first place ahead where a car can go on: with road all the way to it from
   * the edge of the gap, no obstacle in front of it and no other car on it.
   */
  private findRescueSpot(segment: number): { sample: TrackSample; spot: Vec3 } {
    const { samples, spacing } = this.track;
    let roadBehind = 0;
    for (let i = 0; i < samples.length + RESCUE_RUN_OUT; i += 1) {
      const index = (segment + i) % samples.length;
      const sample = samples[index];
      roadBehind = sample.hasRoad ? roadBehind + 1 : 0;
      if (roadBehind <= RESCUE_RUN_OUT) continue;

      // On the side where there is more room between the others
      const [best] = [GRID_LATERAL, -GRID_LATERAL]
        .filter(
          (lateral) =>
            !this.overlapsObstacle(index * spacing, lateral, RESCUE_CLEARANCE),
        )
        .map((lateral) => {
          const spot = getStandingPoint(sample, lateral);
          const room = Math.min(
            ...this.cars.map(({ body, carry }) => {
              const other = carry?.to ?? body.translation();
              return Math.hypot(other.x - spot.x, other.z - spot.z);
            }),
          );
          return { sample, spot, room };
        })
        .filter(({ room }) => room > CAR_LENGTH)
        .sort((a, b) => b.room - a.room);
      if (best) return best;
    }
    // Nowhere on the whole lap, but the game has to go on
    return { sample: samples[0], spot: getStandingPoint(samples[0], 0) };
  }

  /** A hand takes the car and puts it back on the road behind the gap. */
  private rescueCar(car: CarEntity, kind: 'fall' | 'repair' = 'fall'): void {
    const { sample, spot } = this.findRescueSpot(car.laps.position.segment);
    const isRepair = kind === 'repair';
    car.carry = {
      kind,
      from: { ...car.body.translation() },
      to: spot,
      fromYaw: car.yaw,
      toYaw: getYaw(sample),
      lift: isRepair ? REPAIR_LIFT : RESCUE_LIFT,
      startTick: this.tick,
      endTick: this.tick + (isRepair ? REPAIR_TICKS : RESCUE_TICKS),
      repaired: false,
    };
    car.body.setEnabled(false);
    car.isGrounded = false;
    car.boostTicks = 0;
    car.stunTicks = 0;
    car.stunKind = 'none';
    car.stunSpinRate = 0;
    car.wrongWayTicks = 0;
    car.impact = 0;
  }

  /** A quick hand nudge straightens the car back onto the road facing forward. */
  private nudgeCar(car: CarEntity): void {
    const { samples, roadHalfWidth, spacing } = this.track;
    const { segment, lateral } = car.laps.position;
    const sample = samples[segment];
    const edge = Math.max(0, roadHalfWidth - 1.5);
    const clampedLateral = Math.max(-edge, Math.min(edge, lateral));
    const useCurrent =
      sample.hasRoad &&
      !this.overlapsObstacle(segment * spacing, clampedLateral, 3.0);
    const target = useCurrent
      ? { sample, spot: getStandingPoint(sample, clampedLateral) }
      : this.findRescueSpot(segment);

    car.carry = {
      kind: 'nudge',
      from: { ...car.body.translation() },
      to: target.spot,
      fromYaw: car.yaw,
      toYaw: getYaw(target.sample),
      lift: NUDGE_LIFT,
      startTick: this.tick,
      endTick: this.tick + NUDGE_TICKS,
    };
    car.body.setEnabled(false);
    car.isGrounded = false;
    car.boostTicks = 0;
    car.stunTicks = 0;
    car.stunKind = 'none';
    car.stunSpinRate = 0;
    car.wrongWayTicks = 0;
    car.impact = 0;
  }

  private repairAfterWreck(car: CarEntity): void {
    car.hp = Math.max(1, Math.round(car.build.maxHp * REPAIR_HP_RATIO));
    car.damageMask = 0;
    car.wear = 0;
    car.impactCooldownTicks = 0;
  }

  private carryCar(car: CarEntity, carry: Carry): void {
    const { from, to, fromYaw, toYaw, startTick, endTick } = carry;
    const t = (this.tick - startTick) / (endTick - startTick);
    const part = t <= 0 ? 0 : t * t * (3 - 2 * t);
    const position = addScaled(from, addScaled(to, from, -1), part);
    position.y += carry.lift * 4 * part * (1 - part);
    car.body.setTranslation(position, true);
    car.up = normalize(addScaled(car.up, UP, LEAN_FOLLOW));
    const turn = toYaw - fromYaw;
    car.yaw = fromYaw + Math.atan2(Math.sin(turn), Math.cos(turn)) * part;

    if (carry.kind === 'repair' && !carry.repaired && t >= 0.55) {
      carry.repaired = true;
      this.repairAfterWreck(car);
    }

    if (this.tick < endTick) return;
    car.carry = null;
    if (car.hp <= 0) {
      this.repairAfterWreck(car);
    }
    car.stunTicks = 0;
    car.stunKind = 'none';
    car.stunSpinRate = 0;
    car.wrongWayTicks = 0;
    car.isGrounded = true;
    car.normal = UP;
    car.body.setEnabled(true);
    if (carry.kind === 'nudge') {
      car.invulnTicks = POST_NUDGE_INVULN_TICKS;
      const forward = getForward(car.yaw, UP);
      car.body.setLinvel(
        addScaled({ x: 0, y: 0, z: 0 }, forward, NUDGE_EXIT_SPEED),
        true,
      );
    } else if (carry.kind === 'fall' || carry.kind === 'repair') {
      car.invulnTicks = POST_RESCUE_INVULN_TICKS;
      car.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    } else {
      car.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    }
  }

  private detachRandomPart(car: CarEntity): void {
    const intact: number[] = [];
    for (let bit = 0; bit < PART_BITS; bit += 1) {
      if ((car.damageMask & (1 << bit)) === 0) intact.push(bit);
    }
    if (intact.length === 0) {
      car.wear = 1;
      return;
    }
    const chosen = intact[Math.floor(this.prng.next() * intact.length)];
    car.damageMask |= 1 << chosen;
    car.wear = 0;
  }

  private repairRandomPart(car: CarEntity): void {
    const broken: number[] = [];
    for (let bit = 0; bit < PART_BITS; bit += 1) {
      if ((car.damageMask & (1 << bit)) !== 0) broken.push(bit);
    }
    if (broken.length > 0) {
      const chosen = broken[Math.floor(this.prng.next() * broken.length)];
      car.damageMask &= ~(1 << chosen);
    }
    car.wear = 0;
  }

  /**
   * Slides cars along the barrier on angled hits instead of dead-stopping them.
   * Head-on perpendicular crashes (>= 75 deg) stay stopped so reverse recovery works.
   */
  private glanceOffWall(car: CarEntity, preVel: Vec3): void {
    if (!car.isGrounded || car.impact < 2.5) return;
    const { lateral, segment } = car.laps.position;
    if (Math.abs(lateral) < this.track.roadHalfWidth - CAR_RADIUS - 0.65) {
      return;
    }

    const preSpeed = Math.hypot(preVel.x, preVel.z);
    if (preSpeed < 4) return;

    const sample = this.track.samples[segment];
    const preForward = getForward(car.yaw, UP);
    const sign =
      preForward.x * sample.dirX + preForward.z * sample.dirZ >= 0 ? 1 : -1;
    const wallYaw = Math.atan2(-sample.dirX * sign, -sample.dirZ * sign);
    const delta = Math.atan2(
      Math.sin(wallYaw - car.yaw),
      Math.cos(wallYaw - car.yaw),
    );
    const absDelta = Math.abs(delta);
    if (absDelta <= 0.18 || absDelta >= 1.3) return;

    car.yaw += delta * 0.5;
    const keep = Math.max(0.42, Math.cos(delta) * 0.9);
    const slideSpeed = preSpeed * keep;
    const inward = Math.min(3.5, preSpeed * 0.16 * Math.abs(Math.sin(delta)));
    const side = Math.sign(lateral) || 1;
    // Right normal of the track is (-dirZ, dirX); push opposite to lateral sign
    const sepX = side * sample.dirZ * inward;
    const sepZ = -side * sample.dirX * inward;

    car.body.setLinvel(
      {
        x: sample.dirX * sign * slideSpeed + sepX,
        y: car.body.linvel().y,
        z: sample.dirZ * sign * slideSpeed + sepZ,
      },
      true,
    );
  }

  private damageCar(car: CarEntity, amount: number, popParts = 0): void {
    if (
      amount <= 0 ||
      car.carry ||
      car.shieldTicks > 0 ||
      car.invulnTicks > 0
    ) {
      return;
    }
    car.hp = Math.max(0, car.hp - amount);
    for (let i = 0; i < popParts; i += 1) {
      this.detachRandomPart(car);
    }
    const minBroken = Math.min(
      PART_BITS,
      Math.floor(((car.build.maxHp - car.hp) / car.build.maxHp) * PART_BITS),
    );
    while (countBrokenParts(car.damageMask) < minBroken) {
      this.detachRandomPart(car);
    }
    if (car.hp <= 0) {
      car.damageMask = (1 << PART_BITS) - 1;
      this.rescueCar(car, 'repair');
    }
  }

  private updateWear(car: CarEntity): void {
    if (
      this.getCountdownTicks() > 0 ||
      car.carry ||
      car.laps.lapTimesMs.length >= this.track.laps
    ) {
      return;
    }
    const vel = car.body.linvel();
    const speed = Math.hypot(vel.x, vel.z);
    if (car.build.wearPerSecond > 0 && speed > 5) {
      car.wear += car.build.wearPerSecond * FIXED_DT;
      car.hp = Math.max(0, car.hp - car.build.wearPerSecond * 8 * FIXED_DT);
    }
    if (
      car.impact > car.build.impactWearThreshold &&
      car.shieldTicks === 0 &&
      car.invulnTicks === 0 &&
      car.impactCooldownTicks === 0
    ) {
      const over = car.impact - car.build.impactWearThreshold;
      const impactHp = Math.min(
        MAX_IMPACT_HP,
        over * car.build.impactWearScale * IMPACT_HP_MULTIPLIER,
      );
      if (impactHp >= 1) {
        car.wear += Math.min(MAX_IMPACT_WEAR, over * car.build.impactWearScale);
        car.impactCooldownTicks = IMPACT_COOLDOWN_TICKS;
        this.damageCar(car, impactHp);
        if (car.carry) return;
      }
    }
    if (car.wear >= 1) {
      this.detachRandomPart(car);
    }
    if (car.hp <= 0) {
      car.damageMask = (1 << PART_BITS) - 1;
      this.rescueCar(car, 'repair');
    }
  }

  private rollItem(
    car: CarEntity,
    excludeItem: ItemKind | null = null,
  ): ItemKind {
    let rank = 1;
    let nearestRivalDist = Number.POSITIVE_INFINITY;
    const carPos = car.body.translation();
    for (const other of this.cars) {
      if (other === car) continue;
      if (other.laps.progress > car.laps.progress) {
        rank += 1;
      }
      if (!other.carry) {
        const otherPos = other.body.translation();
        const dist = Math.hypot(otherPos.x - carPos.x, otherPos.z - carPos.z);
        if (dist < nearestRivalDist) nearestRivalDist = dist;
      }
    }
    const chosen = pickWeightedItem(
      {
        rank,
        totalCars: this.cars.length,
        hpRatio: car.hp / Math.max(1, car.build.maxHp),
        brokenParts: countBrokenParts(car.damageMask),
        nearestRivalDist,
        excludeItem,
        recentItems: car.recentItems,
      },
      this.prng,
    );
    car.recentItems = [chosen, ...car.recentItems].slice(0, 2);
    return chosen;
  }

  private updateShieldCollisions(): void {
    for (let i = 0; i < this.cars.length; i += 1) {
      const a = this.cars[i];
      if (a.shieldTicks <= 0 || a.impact <= 2) continue;
      const posA = a.body.translation();
      for (let j = 0; j < this.cars.length; j += 1) {
        if (i === j) continue;
        const b = this.cars[j];
        if (
          b.carry ||
          b.shieldTicks > 0 ||
          b.invulnTicks > 0 ||
          b.stunTicks > 0
        )
          continue;
        const posB = b.body.translation();
        if (Math.hypot(posA.x - posB.x, posA.z - posB.z) < 2.6) {
          if (b.heldItem === 'shield') {
            b.heldItem = null;
            b.heldItemCharges = 0;
            // Brief grace so the same multi-tick contact doesn't immediately re-hit
            b.shieldTicks = Math.max(b.shieldTicks, 30);
          } else {
            const forwardA = getForward(a.yaw, UP);
            const dx = posB.x - posA.x;
            const dz = posB.z - posA.z;
            const side = forwardA.x * dz - forwardA.z * dx;
            const spinSign =
              Math.abs(side) >= 0.1
                ? Math.sign(side)
                : this.prng.next() < 0.5
                  ? 1
                  : -1;
            b.stunKind = 'spin';
            b.stunTicks = 36;
            b.stunSpinRate = spinSign * (0.2 + this.prng.next() * 0.08);
            this.damageCar(b, 12, 1);
          }
        }
      }
    }
  }

  private updatePickups(): void {
    const { roadHalfWidth } = this.track;
    const maxLateral = Math.max(1, roadHalfWidth - 1.4);

    for (const pickup of this.pickups) {
      if (!pickup.active) {
        pickup.respawnTicks -= 1;
        if (pickup.respawnTicks <= 0) {
          pickup.active = true;
          if (pickup.kind !== 'item-box') {
            pickup.lateral = this.prng.range(-maxLateral, maxLateral);
            const pt = offsetFromCentre(
              this.sampleAtDistance(pickup.distance),
              pickup.lateral,
            );
            pickup.position = { x: pt.x, y: pt.y + 0.65, z: pt.z };
          }
        }
        continue;
      }

      if (pickup.kind === 'item-box') continue;

      for (const car of this.cars) {
        if (car.carry) continue;
        const pos = car.body.translation();
        const dx = pos.x - pickup.position.x;
        const dz = pos.z - pickup.position.z;
        const dy = Math.abs(pos.y - CAR_RADIUS - (pickup.position.y - 0.65));
        if (
          dx * dx + dz * dz <= PICKUP_RADIUS * PICKUP_RADIUS &&
          dy <= PICKUP_HEIGHT
        ) {
          pickup.active = false;
          pickup.respawnTicks = PART_RESPAWN_TICKS;
          car.hp = Math.min(car.build.maxHp, car.hp + 25);
          this.repairRandomPart(car);
          car.boostTicks = Math.max(car.boostTicks, MINI_BOOST_TICKS);
          break;
        }
      }
    }

    for (const car of this.cars) {
      if (
        car.carry ||
        car.heldItem === 'shield' ||
        car.boxPickupCooldownTicks > 0
      ) {
        continue;
      }
      const pos = car.body.translation();
      let bestBox: PickupEntity | null = null;
      let bestDistSq = PICKUP_RADIUS * PICKUP_RADIUS;

      for (const pickup of this.pickups) {
        if (!pickup.active || pickup.kind !== 'item-box') continue;
        const dx = pos.x - pickup.position.x;
        const dz = pos.z - pickup.position.z;
        const dy = Math.abs(pos.y - CAR_RADIUS - (pickup.position.y - 0.9));
        const distSq = dx * dx + dz * dz;
        if (distSq <= bestDistSq && dy <= PICKUP_HEIGHT) {
          bestDistSq = distSq;
          bestBox = pickup;
        }
      }

      if (bestBox) {
        bestBox.active = false;
        bestBox.respawnTicks = ITEM_BOX_RESPAWN_TICKS;
        const nextItem = this.rollItem(car, car.heldItem);
        car.heldItem = nextItem;
        car.heldItemCharges = getInitialItemCharges(nextItem);
        car.itemFireCooldownTicks = 0;
        car.boxPickupCooldownTicks = BOX_PICKUP_COOLDOWN_TICKS;
      }
    }
  }

  private detonateBomb(owner: CarEntity, ownerIndex: number): void {
    const posA = owner.body.translation();
    this.hazards.push({
      id: this.nextHazardId++,
      kind: 'bomb-blast',
      ownerIndex,
      distance: owner.laps.position.distance,
      lateral: owner.laps.position.lateral,
      position: { x: posA.x, y: posA.y + 0.3, z: posA.z },
      yaw: 0,
      lifeTicks: BOMB_BLAST_TICKS,
      safeTicks: 0,
    });

    const ownerFwd = getForward(owner.yaw, UP);
    for (let i = 0; i < this.cars.length; i += 1) {
      if (i === ownerIndex) continue;
      const other = this.cars[i];
      if (other.carry) continue;
      const posB = other.body.translation();
      const dx = posB.x - posA.x;
      const dz = posB.z - posA.z;
      const dy = Math.abs(posB.y - posA.y);
      const dist = Math.hypot(dx, dz);
      if (dist > BOMB_RADIUS || dy > BOMB_MAX_DY) continue;
      if (other.shieldTicks > 0 || other.invulnTicks > 0) continue;
      if (other.heldItem === 'shield') {
        other.heldItem = null;
        other.heldItemCharges = 0;
        continue;
      }
      const dirX = dist > 1e-3 ? dx / dist : Math.cos(owner.yaw);
      const dirZ = dist > 1e-3 ? dz / dist : -Math.sin(owner.yaw);
      const prox = 1 - dist / BOMB_RADIUS;
      const push = BOMB_MIN_PUSH + (BOMB_MAX_PUSH - BOMB_MIN_PUSH) * prox;
      const vel = other.body.linvel();
      other.body.setLinvel(
        {
          x: vel.x * 0.35 + dirX * push,
          y: Math.max(vel.y, 0) + BOMB_LIFT_SPEED,
          z: vel.z * 0.35 + dirZ * push,
        },
        true,
      );
      const crossY = ownerFwd.x * dirZ - ownerFwd.z * dirX;
      const spinSign =
        Math.abs(crossY) >= 0.15
          ? Math.sign(crossY)
          : (i + Math.floor(this.prng.next() * 2)) % 2 === 0
            ? 1
            : -1;
      const spinSpeed = 0.18 + this.prng.next() * 0.12;
      other.stunKind = 'spin';
      other.stunTicks = Math.max(other.stunTicks, BOMB_STUN_TICKS);
      other.stunSpinRate = spinSign * spinSpeed;
      other.boostTicks = 0;
      this.damageCar(other, BOMB_DAMAGE, 1);
    }

    for (const movable of this.movables) {
      const posM = movable.body.translation();
      const dx = posM.x - posA.x;
      const dz = posM.z - posA.z;
      const dy = Math.abs(posM.y - posA.y);
      const dist = Math.hypot(dx, dz);
      if (dist > BOMB_RADIUS || dy > BOMB_MAX_DY) continue;
      const dirX = dist > 1e-3 ? dx / dist : Math.cos(owner.yaw);
      const dirZ = dist > 1e-3 ? dz / dist : -Math.sin(owner.yaw);
      const prox = 1 - dist / BOMB_RADIUS;
      const weightScale = Math.min(1.5, 140 / Math.max(20, movable.mass));
      const push = (10 + 14 * prox) * weightScale;
      const vel = movable.body.linvel();
      movable.body.setLinvel(
        { x: vel.x + dirX * push, y: 0, z: vel.z + dirZ * push },
        true,
      );
      const spinSign = this.prng.next() < 0.5 ? 1 : -1;
      movable.body.setAngvel(
        { x: 0, y: spinSign * (3 + 4 * prox) * weightScale, z: 0 },
        true,
      );
    }
  }

  private capPersistentTraps(kind: 'lego' | 'glue'): void {
    let count = 0;
    let oldestIdx = -1;
    for (let i = 0; i < this.hazards.length; i += 1) {
      if (this.hazards[i].kind !== kind) continue;
      if (oldestIdx === -1) oldestIdx = i;
      count += 1;
    }
    if (count >= MAX_PERSISTENT_TRAPS && oldestIdx !== -1) {
      this.hazards.splice(oldestIdx, 1);
    }
  }

  private firePea(car: CarEntity, ownerIndex: number): void {
    if (car.heldItemCharges <= 0) {
      car.heldItem = null;
      car.heldItemCharges = 0;
      return;
    }
    car.heldItemCharges -= 1;
    if (car.heldItemCharges <= 0) {
      car.heldItem = null;
      car.heldItemCharges = 0;
    }
    car.itemFireCooldownTicks = PEA_FIRE_INTERVAL_TICKS;

    const fwd = getForward(car.yaw, UP);
    const pos = car.body.translation();
    this.hazards.push({
      id: this.nextHazardId++,
      kind: 'pea',
      ownerIndex,
      distance: car.laps.position.distance,
      lateral: car.laps.position.lateral,
      position: {
        x: pos.x + fwd.x * 2.1,
        y: pos.y + 0.1,
        z: pos.z + fwd.z * 2.1,
      },
      yaw: car.yaw,
      lifeTicks: PEA_LIFETIME,
      safeTicks: 10,
      vx: fwd.x * PEA_SPEED,
      vz: fwd.z * PEA_SPEED,
    });
  }

  private swingHammer(car: CarEntity, ownerIndex: number): void {
    const targetList = this.cars.map((c) => ({
      position: c.body.translation(),
      isHeld: c.carry !== null,
      isInvulnerable: c.invulnTicks > 0,
    }));
    const targetIdx = findHammerTargetIndex(targetList, ownerIndex);
    if (targetIdx === -1) return;

    car.heldItemCharges -= 1;
    if (car.heldItemCharges <= 0) {
      car.heldItem = null;
      car.heldItemCharges = 0;
    }
    car.itemFireCooldownTicks = HAMMER_COOLDOWN_TICKS;

    const target = this.cars[targetIdx];
    const tPos = target.body.translation();
    this.hazards.push({
      id: this.nextHazardId++,
      kind: 'hammer-hit',
      ownerIndex,
      distance: target.laps.position.distance,
      lateral: target.laps.position.lateral,
      position: { x: tPos.x, y: tPos.y + 1.4, z: tPos.z },
      yaw: 0,
      lifeTicks: HAMMER_VISUAL_TICKS,
      safeTicks: 0,
    });

    if (target.shieldTicks > 0 || target.invulnTicks > 0) return;
    if (target.heldItem === 'shield') {
      target.heldItem = null;
      target.heldItemCharges = 0;
      return;
    }
    target.stunKind = 'squash';
    target.stunTicks = HAMMER_SQUASH_TICKS;
    target.stunSpinRate = 0;
    target.boostTicks = 0;
    this.damageCar(target, HAMMER_DAMAGE, 1);
  }

  private triggerItem(car: CarEntity, ownerIndex: number): void {
    const item = car.heldItem;
    if (!item) return;

    if (item === 'peashooter') {
      this.firePea(car, ownerIndex);
      return;
    }
    if (item === 'hammer') {
      this.swingHammer(car, ownerIndex);
      return;
    }

    car.heldItem = null;
    car.heldItemCharges = 0;

    if (item === 'shield') return;
    if (item === 'bomb') {
      this.detonateBomb(car, ownerIndex);
      return;
    }

    if (item === 'spring-boost') {
      car.boostTicks = Math.max(
        car.boostTicks,
        Math.round(SPRING_BOOST_TICKS * car.build.boostScale),
      );
      return;
    }
    if (item === 'magnet-wrench') {
      car.hp = car.build.maxHp;
      car.damageMask = 0;
      car.wear = 0;
      car.invulnTicks = Math.max(car.invulnTicks, WRENCH_INVULN_TICKS);
      return;
    }

    const { length, roadHalfWidth } = this.track;

    if (item === 'spinning-top') {
      const distance =
        (((car.laps.position.distance + 2.4) % length) + length) % length;
      const sample = this.sampleAtDistance(distance);
      const pt = offsetFromCentre(sample, car.laps.position.lateral);
      const dirSign =
        car.steer > 0.1
          ? 1
          : car.steer < -0.1
            ? -1
            : this.prng.next() < 0.5
              ? 1
              : -1;
      this.hazards.push({
        id: this.nextHazardId++,
        kind: 'spinning-top',
        ownerIndex,
        distance,
        lateral: car.laps.position.lateral,
        position: { x: pt.x, y: pt.y + 0.45, z: pt.z },
        yaw: getYaw(sample),
        lifeTicks: TOP_LIFETIME,
        safeTicks: 24,
        lateralVel: dirSign * TOP_LATERAL_SPEED,
      });
      return;
    }

    if (item === 'bubble-blower') {
      const distance =
        (((car.laps.position.distance - 3.0) % length) + length) % length;
      const sample = this.sampleAtDistance(distance);
      const maxLat = Math.max(0.5, roadHalfWidth - 1.1);
      for (const offset of [-2.2, 0, 2.2]) {
        const lateral = Math.max(
          -maxLat,
          Math.min(maxLat, car.laps.position.lateral + offset),
        );
        const pt = offsetFromCentre(sample, lateral);
        this.hazards.push({
          id: this.nextHazardId++,
          kind: 'bubble',
          ownerIndex,
          distance,
          lateral,
          position: { x: pt.x, y: pt.y + 1.05, z: pt.z },
          yaw: 0,
          lifeTicks: BUBBLE_LIFETIME,
          safeTicks: 30,
        });
      }
      return;
    }

    if (item === 'glue') {
      this.capPersistentTraps('glue');
      const distance =
        (((car.laps.position.distance - 2.8) % length) + length) % length;
      const sample = this.sampleAtDistance(distance);
      const pt = offsetFromCentre(sample, car.laps.position.lateral);
      this.hazards.push({
        id: this.nextHazardId++,
        kind: 'glue',
        ownerIndex,
        distance,
        lateral: car.laps.position.lateral,
        position: { x: pt.x, y: pt.y + 0.06, z: pt.z },
        yaw: getYaw(sample),
        lifeTicks: -1,
        safeTicks: 35,
      });
      return;
    }

    const isBehind = item === 'lego';
    if (isBehind) {
      this.capPersistentTraps('lego');
    }
    const offsetDist = isBehind ? -2.6 : 2.4;
    const distance =
      (((car.laps.position.distance + offsetDist) % length) + length) % length;
    const sample = this.sampleAtDistance(distance);
    const pt = offsetFromCentre(sample, car.laps.position.lateral);
    this.hazards.push({
      id: this.nextHazardId++,
      kind: item,
      ownerIndex,
      distance,
      lateral: car.laps.position.lateral,
      position: { x: pt.x, y: pt.y + (isBehind ? 0.35 : 0.55), z: pt.z },
      yaw: getYaw(sample),
      lifeTicks: isBehind ? -1 : HOMING_MARBLE_LIFETIME,
      safeTicks: 30,
    });
  }

  private updateHazards(): void {
    const { length, roadHalfWidth } = this.track;
    for (let h = this.hazards.length - 1; h >= 0; h -= 1) {
      const hazard = this.hazards[h];
      if (hazard.lifeTicks > 0) {
        hazard.lifeTicks -= 1;
        if (hazard.lifeTicks === 0) {
          this.hazards.splice(h, 1);
          continue;
        }
      }
      if (hazard.safeTicks > 0) hazard.safeTicks -= 1;

      if (hazard.kind === 'bomb-blast') {
        hazard.yaw = 1 - hazard.lifeTicks / BOMB_BLAST_TICKS;
        continue;
      }
      if (hazard.kind === 'hammer-hit') {
        hazard.yaw = 1 - hazard.lifeTicks / HAMMER_VISUAL_TICKS;
        continue;
      }

      if (hazard.kind === 'pea') {
        const nextX = hazard.position.x + (hazard.vx ?? 0) * FIXED_DT;
        const nextZ = hazard.position.z + (hazard.vz ?? 0) * FIXED_DT;
        const loc = locateOnTrack(this.track, nextX, nextZ);
        if (Math.abs(loc.lateral) > roadHalfWidth + 0.4) {
          this.hazards.splice(h, 1);
          continue;
        }
        hazard.position = { x: nextX, y: loc.roadY + 0.65, z: nextZ };
        hazard.distance = loc.distance;
        hazard.lateral = loc.lateral;
      } else if (hazard.kind === 'spinning-top') {
        hazard.distance = (hazard.distance + TOP_SPEED * FIXED_DT) % length;
        let lateralVel = hazard.lateralVel ?? TOP_LATERAL_SPEED;
        hazard.lateral += lateralVel * FIXED_DT;
        const limit = Math.max(0.5, roadHalfWidth - 0.8);
        if (hazard.lateral > limit) {
          hazard.lateral = limit;
          lateralVel = -Math.abs(lateralVel);
        } else if (hazard.lateral < -limit) {
          hazard.lateral = -limit;
          lateralVel = Math.abs(lateralVel);
        }
        hazard.lateralVel = lateralVel;
        const sample = this.sampleAtDistance(hazard.distance);
        const pt = offsetFromCentre(sample, hazard.lateral);
        hazard.position = { x: pt.x, y: pt.y + 0.45, z: pt.z };
        hazard.yaw += 0.45;
      } else if (hazard.kind === 'homing-marble') {
        hazard.distance = (hazard.distance + MARBLE_SPEED * FIXED_DT) % length;
        let bestAhead = HOMING_RANGE;
        let targetLateral = hazard.lateral;
        for (let i = 0; i < this.cars.length; i += 1) {
          const other = this.cars[i];
          if (
            other.carry ||
            other.laps.isFinished ||
            (i === hazard.ownerIndex && hazard.safeTicks > 0)
          ) {
            continue;
          }
          const ahead =
            (((other.laps.position.distance - hazard.distance) % length) +
              length) %
            length;
          if (ahead > 0 && ahead < bestAhead) {
            bestAhead = ahead;
            targetLateral = other.laps.position.lateral;
          }
        }
        const delta = targetLateral - hazard.lateral;
        hazard.lateral += Math.max(
          -HOMING_LATERAL_STEP,
          Math.min(HOMING_LATERAL_STEP, delta),
        );
        hazard.lateral = Math.max(
          -roadHalfWidth + 0.6,
          Math.min(roadHalfWidth - 0.6, hazard.lateral),
        );
        const sample = this.sampleAtDistance(hazard.distance);
        const pt = offsetFromCentre(sample, hazard.lateral);
        hazard.position = { x: pt.x, y: pt.y + 0.55, z: pt.z };
        hazard.yaw = getYaw(sample);
      }

      const radius =
        hazard.kind === 'pea'
          ? PEA_RADIUS
          : hazard.kind === 'glue'
            ? GLUE_RADIUS
            : hazard.kind === 'bubble'
              ? BUBBLE_RADIUS
              : hazard.kind === 'spinning-top'
                ? TOP_RADIUS
                : HAZARD_RADIUS;

      let hit = false;
      for (let i = 0; i < this.cars.length; i += 1) {
        if (i === hazard.ownerIndex && hazard.safeTicks > 0) continue;
        const car = this.cars[i];
        if (car.carry) continue;
        const pos = car.body.translation();
        const dx = pos.x - hazard.position.x;
        const dz = pos.z - hazard.position.z;
        const dy = Math.abs(pos.y - CAR_RADIUS - (hazard.position.y - 0.4));
        if (dx * dx + dz * dz <= radius * radius && dy <= 2.4) {
          hit = true;
          if (car.shieldTicks > 0 || car.invulnTicks > 0) {
            // Active wrench invulnerability or post-rescue grace protects the car
          } else if (car.heldItem === 'shield') {
            car.heldItem = null;
            car.heldItemCharges = 0;
            if (hazard.kind === 'pea') {
              car.shieldTicks = Math.max(car.shieldTicks, 30);
            }
          } else if (hazard.kind === 'pea') {
            car.stunKind = 'daze';
            car.stunTicks = Math.max(car.stunTicks, PEA_DAZE_TICKS);
            car.stunSpinRate = 0;
            car.boostTicks = 0;
            const vel = car.body.linvel();
            car.body.setLinvel(
              { x: vel.x * 0.72, y: vel.y, z: vel.z * 0.72 },
              true,
            );
            this.damageCar(car, PEA_DAMAGE, 0);
          } else if (hazard.kind === 'glue') {
            car.stunKind = 'daze';
            car.stunTicks = Math.max(car.stunTicks, GLUE_DAZE_TICKS);
            car.stunSpinRate = 0;
            car.boostTicks = 0;
            const vel = car.body.linvel();
            car.body.setLinvel(
              { x: vel.x * 0.32, y: vel.y, z: vel.z * 0.32 },
              true,
            );
            this.damageCar(car, GLUE_DAMAGE, 0);
          } else if (hazard.kind === 'bubble') {
            car.stunKind = 'bubble';
            car.stunTicks = BUBBLE_STUN_TICKS;
            car.stunSpinRate = 0;
            car.boostTicks = 0;
            this.damageCar(car, BUBBLE_DAMAGE, 0);
          } else if (hazard.kind === 'spinning-top') {
            const dist = Math.hypot(dx, dz);
            const awayX = dist > 1e-3 ? dx / dist : 1;
            const awayZ = dist > 1e-3 ? dz / dist : 0;
            const vel = car.body.linvel();
            car.body.setLinvel(
              {
                x: vel.x * 0.4 + awayX * TOP_PUSH,
                y: Math.max(vel.y, 0) + 3.0,
                z: vel.z * 0.4 + awayZ * TOP_PUSH,
              },
              true,
            );
            const spinSign = this.prng.next() < 0.5 ? 1 : -1;
            car.stunKind = 'spin';
            car.stunTicks = TOP_STUN_TICKS;
            car.stunSpinRate = spinSign * (0.2 + this.prng.next() * 0.1);
            car.boostTicks = 0;
            this.damageCar(car, TOP_DAMAGE, 1);
          } else if (hazard.kind === 'homing-marble') {
            car.stunKind = 'daze';
            car.stunTicks = DAZE_TICKS;
            car.stunSpinRate = 0;
            car.boostTicks = 0;
            const vel = car.body.linvel();
            car.body.setLinvel(
              { x: vel.x * 0.6, y: vel.y, z: vel.z * 0.6 },
              true,
            );
            this.damageCar(car, 14, 1);
          } else {
            // Lego mine: springy upward bounce without spinning
            const vel = car.body.linvel();
            const dist = Math.hypot(dx, dz);
            const awayX = dist > 1e-3 ? dx / dist : 0;
            const awayZ = dist > 1e-3 ? dz / dist : 0;
            car.body.setLinvel(
              {
                x: vel.x * 0.55 + awayX * LEGO_PUSH,
                y: Math.max(vel.y, 0) + LEGO_BOUNCE_Y,
                z: vel.z * 0.55 + awayZ * LEGO_PUSH,
              },
              true,
            );
            car.stunKind = 'daze';
            car.stunTicks = LEGO_DAZE_TICKS;
            car.stunSpinRate = 0;
            car.boostTicks = 0;
            this.damageCar(car, 14, 1);
          }
          break;
        }
      }
      if (hit) this.hazards.splice(h, 1);
    }
  }

  private isOnBoostPad(car: CarEntity): boolean {
    const { length } = this.track;
    const { distance, lateral } = car.laps.position;
    for (const pad of this.track.boostPads) {
      const along = (((distance - pad.distance) % length) + length) % length;
      if (
        along >= 0 &&
        along <= pad.length &&
        Math.abs(lateral - pad.lateral) <= pad.halfWidth + 0.5
      ) {
        return true;
      }
    }
    return false;
  }

  private isOnSlick(car: CarEntity): boolean {
    const { length } = this.track;
    const { distance, lateral } = car.laps.position;
    for (const slick of this.track.slicks) {
      const along = (((distance - slick.distance) % length) + length) % length;
      if (
        along >= 0 &&
        along <= slick.length &&
        Math.abs(lateral) <= slick.halfWidth
      ) {
        return true;
      }
    }
    return false;
  }

  private driveCar(car: CarEntity, input: CarInput): void {
    const ticksLeft = this.getCountdownTicks();
    const isRaceRunning = ticksLeft === 0;
    const usePressed = Boolean(input.useItem);
    const useTriggered = usePressed && !car.prevUseItem;
    car.prevUseItem = usePressed;

    if (!isRaceRunning) {
      if (ticksLeft > START_WINDOW_TICKS + 4 && input.throttle > 0.5) {
        car.heldThrottleEarly = true;
      } else if (
        ticksLeft >= 1 &&
        ticksLeft <= START_WINDOW_TICKS &&
        !car.heldThrottleEarly &&
        input.throttle > 0.5
      ) {
        car.timedStartBoost = true;
      }
    } else if (car.timedStartBoost) {
      car.boostTicks = Math.max(car.boostTicks, START_BOOST_TICKS);
      car.timedStartBoost = false;
      car.heldThrottleEarly = false;
    } else if (car.heldThrottleEarly) {
      car.heldThrottleEarly = false;
    }

    if (car.shieldTicks > 0) car.shieldTicks -= 1;
    if (car.invulnTicks > 0) car.invulnTicks -= 1;
    if (car.resetCooldownTicks > 0) car.resetCooldownTicks -= 1;
    if (car.itemFireCooldownTicks > 0) car.itemFireCooldownTicks -= 1;
    if (car.boxPickupCooldownTicks > 0) car.boxPickupCooldownTicks -= 1;
    if (car.impactCooldownTicks > 0) car.impactCooldownTicks -= 1;

    const resetPressed = Boolean(input.reset);
    const resetTriggered = resetPressed && !car.prevReset;
    car.prevReset = resetPressed;
    if (
      resetTriggered &&
      isRaceRunning &&
      !car.carry &&
      car.resetCooldownTicks === 0 &&
      !car.laps.isFinished
    ) {
      car.resetCooldownTicks = RESET_COOLDOWN_TICKS;
      this.nudgeCar(car);
      return;
    }

    const canFireHeld =
      car.heldItem === 'peashooter'
        ? usePressed && car.itemFireCooldownTicks === 0
        : useTriggered &&
          (car.heldItem !== 'hammer' || car.itemFireCooldownTicks === 0);
    if (canFireHeld && isRaceRunning && car.heldItem && car.stunTicks === 0) {
      const ownerIndex = this.cars.indexOf(car);
      this.triggerItem(car, ownerIndex);
    }

    // The engine is cut on the grid; steering stays live
    const clampedThrottle = isRaceRunning
      ? Math.max(-1, Math.min(1, input.throttle))
      : 0;
    const clampedSteer = Math.max(-1, Math.min(1, input.steer));
    car.steer = clampedSteer;

    // Everything happens in the plane of the road: yaw = 0 faces -Z
    const vel = car.body.linvel();
    let forward = getForward(car.yaw, car.normal);
    let forwardSpeed = dot(vel, forward);
    let lateralSpeed = dot(vel, cross(forward, car.normal));

    const broken = countBrokenParts(car.damageMask);
    const baseNormalMax = Math.max(
      19,
      car.build.maxSpeed - broken * car.build.partSpeedPenalty,
    );

    if (car.stunTicks > 0 && car.stunKind === 'spin') {
      car.stunTicks -= 1;
      if (car.stunTicks > 10) {
        car.yaw += car.stunSpinRate;
      } else {
        const trackYaw = getYaw(this.track.samples[car.laps.position.segment]);
        const delta = Math.atan2(
          Math.sin(trackYaw - car.yaw),
          Math.cos(trackYaw - car.yaw),
        );
        car.yaw += delta * 0.24;
      }
      forward = getForward(car.yaw, car.normal);
      if (car.isGrounded) {
        forwardSpeed *= 0.92;
        lateralSpeed *= 0.85;
        const along = addScaled({ x: 0, y: 0, z: 0 }, forward, forwardSpeed);
        const across = cross(forward, car.normal);
        const next = addScaled(
          addScaled(along, across, lateralSpeed),
          car.normal,
          dot(vel, car.normal),
        );
        car.body.setLinvel({ ...next, y: this.stickToRoad(car, next) }, true);
      }
      if (car.stunTicks === 0) {
        car.stunKind = 'none';
        car.stunSpinRate = 0;
      }
      this.orientBumper(car, forward);
      return;
    }

    let activeSlowKind: 'none' | 'daze' | 'squash' | 'bubble' = 'none';
    if (
      car.stunTicks > 0 &&
      (car.stunKind === 'daze' ||
        car.stunKind === 'squash' ||
        car.stunKind === 'bubble')
    ) {
      activeSlowKind = car.stunKind;
      car.stunTicks -= 1;
      car.boostTicks = 0;
      if (car.stunTicks === 0) {
        car.stunKind = 'none';
      }
    }
    const isSlowed = activeSlowKind !== 'none';

    if (
      isRaceRunning &&
      car.isGrounded &&
      !car.carry &&
      car.stunTicks === 0 &&
      !car.laps.isFinished
    ) {
      const sample = this.track.samples[car.laps.position.segment];
      const headingDot = forward.x * sample.dirX + forward.z * sample.dirZ;
      if (headingDot < WRONG_WAY_COS_THRESHOLD || car.laps.isWrongWay) {
        car.wrongWayTicks += 1;
        if (car.wrongWayTicks >= WRONG_WAY_AUTO_NUDGE_TICKS) {
          this.nudgeCar(car);
          return;
        }
      } else if (headingDot >= -0.15 && !car.laps.isWrongWay) {
        car.wrongWayTicks = 0;
      }
    } else {
      car.wrongWayTicks = 0;
    }

    const normalMax =
      activeSlowKind === 'squash'
        ? baseNormalMax * SQUASH_SPEED_SCALE
        : activeSlowKind === 'bubble'
          ? baseNormalMax * BUBBLE_SPEED_SCALE
          : activeSlowKind === 'daze'
            ? baseNormalMax * DAZE_SPEED_SCALE
            : baseNormalMax;

    if (
      isRaceRunning &&
      !isSlowed &&
      car.isGrounded &&
      forwardSpeed >= 12 &&
      this.isOnBoostPad(car)
    ) {
      car.boostTicks = Math.max(
        car.boostTicks,
        Math.round(BOOST_PAD_TICKS * car.build.boostScale),
      );
    }

    if (car.isGrounded) {
      const speedFactor = Math.min(1, Math.abs(forwardSpeed) / 7);
      const directionSign = forwardSpeed >= -0.5 ? 1 : -1;
      const turnScale =
        activeSlowKind === 'squash'
          ? SQUASH_TURN_SCALE
          : activeSlowKind === 'bubble'
            ? BUBBLE_TURN_SCALE
            : activeSlowKind === 'daze'
              ? DAZE_TURN_SCALE
              : 1;
      const turnRate = car.build.turnRate * turnScale;
      const onSlick = this.isOnSlick(car);
      const wobble =
        (broken >= 3 ? Math.sin(this.tick * 0.25) * 0.08 * (broken - 2) : 0) +
        (onSlick && Math.abs(forwardSpeed) > 4
          ? Math.sin(this.tick * 0.24 + this.cars.indexOf(car)) * 0.14
          : 0);
      car.yaw -=
        (clampedSteer + wobble) *
        turnRate *
        speedFactor *
        directionSign *
        FIXED_DT;
      forward = getForward(car.yaw, car.normal);

      // Whoever brakes does not want to go any faster
      if (clampedThrottle < 0) {
        car.boostTicks = 0;
      }
      if (car.boostTicks > 0) {
        car.boostTicks -= 1;
        const boostMax = normalMax + BOOST_BONUS_SPEED;
        forwardSpeed = Math.min(
          boostMax,
          forwardSpeed + BOOST_ACCELERATION * FIXED_DT,
        );
      } else {
        if (clampedThrottle > 0) {
          if (forwardSpeed < normalMax) {
            forwardSpeed = Math.min(
              normalMax,
              forwardSpeed +
                clampedThrottle * car.build.acceleration * FIXED_DT,
            );
          } else {
            // Let post-boost speed bleed off smoothly over jumps
            forwardSpeed *= Math.max(0, 1 - COAST_DRAG * FIXED_DT);
          }
        } else if (clampedThrottle < 0) {
          const accel =
            forwardSpeed > 0.5 ? BRAKE_DECELERATION : ACCELERATION * 0.7;
          forwardSpeed += clampedThrottle * accel * FIXED_DT;
        } else {
          forwardSpeed *= Math.max(0, 1 - COAST_DRAG * FIXED_DT);
        }
        forwardSpeed = Math.max(-MAX_REVERSE_SPEED, forwardSpeed);
      }

      const grip = this.isOnSlick(car) ? 1.1 : NORMAL_GRIP;
      lateralSpeed *= Math.max(0, 1 - grip * FIXED_DT);

      const along = addScaled({ x: 0, y: 0, z: 0 }, forward, forwardSpeed);
      const across = cross(forward, car.normal);
      const next = addScaled(
        addScaled(along, across, lateralSpeed),
        car.normal,
        dot(vel, car.normal),
      );
      car.body.setLinvel({ ...next, y: this.stickToRoad(car, next) }, true);
    } else if (car.boostTicks > 0) {
      car.boostTicks -= 1;
    }

    this.orientBumper(car, forward);
  }

  private orientBumper(car: CarEntity, forward: Vec3): void {
    // The body itself never rotates, so the capsule is laid along the car here
    const w = 1 + forward.y;
    const size = Math.hypot(forward.x, forward.z, w);
    this.bumperTurn.x = forward.z / size;
    this.bumperTurn.z = -forward.x / size;
    this.bumperTurn.w = w / size;
    car.bumper.setRotationWrtParent(this.bumperTurn);
  }

  /**
   * Vertical speed with which the car stays on the road, whose bends on a slope
   * are made of flat bits: it would hop from one to another. A car takes off where
   * the road ends or falls away too quickly.
   */
  private stickToRoad({ body }: CarEntity, velocity: Vec3): number {
    const centre = body.translation();
    const next = addScaled(centre, velocity, FIXED_DT);
    const hit = this.findGround({ ...next, y: centre.y });
    if (!hit) return velocity.y;
    const roadY = centre.y - hit.timeOfImpact;
    const targetY = roadY + CAR_RADIUS / hit.normal.y + ROAD_CLEARANCE;
    const climb = (targetY - centre.y) / FIXED_DT;
    return velocity.y - climb > TAKE_OFF_SPEED
      ? velocity.y
      : climb - GRAVITY.y * FIXED_DT;
  }

  getTick(): number {
    return this.tick;
  }

  private getCountdownTicks(): number {
    return Math.max(0, COUNTDOWN_TICKS - this.tick);
  }

  private getRaceTimeMs(): number {
    return Math.max(0, this.tick - COUNTDOWN_TICKS) * TICK_MS;
  }

  getSnapshot(): WorldSnapshot {
    const order = [...this.cars].sort((a, b) => {
      if (a.laps.isFinished && b.laps.isFinished) {
        return a.laps.lapStartMs - b.laps.lapStartMs;
      }
      if (a.laps.isFinished !== b.laps.isFinished) {
        return a.laps.isFinished ? -1 : 1;
      }
      return b.laps.progress - a.laps.progress;
    });

    const cars = this.cars.map((car): CarSnapshot => {
      const vel = car.body.linvel();
      return {
        id: car.id,
        position: addScaled(car.body.translation(), car.up, -CAR_RADIUS),
        yaw: car.yaw,
        up: car.up,
        speed: Math.hypot(vel.x, vel.z),
        steer: car.steer,
        isGrounded: car.isGrounded,
        isHeld: car.carry !== null,
        carryKind: car.carry ? car.carry.kind : 'none',
        isInvulnerable: car.invulnTicks > 0,
        impact: car.impact,
        damageMask: car.damageMask,
        hp: Math.ceil(car.hp),
        maxHp: car.build.maxHp,
        heldItem: car.heldItem,
        heldItemCharges: car.heldItem ? car.heldItemCharges : 0,
        isBoosting: car.boostTicks > 0,
        isStunned: car.stunTicks > 0,
        stunKind: car.stunTicks > 0 ? car.stunKind : 'none',
        wear: car.wear,
        progress: car.laps.progress,
        lateral: car.laps.position.lateral,
        place: order.indexOf(car) + 1,
        lapTimesMs: car.laps.lapTimesMs,
        isWrongWay: car.laps.isWrongWay,
      };
    });

    const pickups: PickupSnapshot[] = this.pickups.map(
      ({ id, kind, position, active }) => ({ id, kind, position, active }),
    );
    const hazards: HazardSnapshot[] = this.hazards.map(
      ({ id, kind, position, yaw }) => ({ id, kind, position, yaw }),
    );
    const movables = this.movables.map(({ place }) => place);

    return {
      tick: this.tick,
      race: {
        totalLaps: this.track.laps,
        countdownTicks: this.getCountdownTicks(),
        timeMs: this.getRaceTimeMs(),
      },
      cars,
      pickups,
      hazards,
      movables,
    };
  }

  dispose(): void {
    this.world.free();
  }
}
