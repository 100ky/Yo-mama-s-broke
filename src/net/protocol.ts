import type { CupRaceScoreEntry } from '../sim/cup';
import type { ToyKind } from '../sim/racers';
import type { Standing } from '../sim/standings';
import type { TrackObstacleKind } from '../sim/track';
import type {
  CarryKind,
  CarSnapshot,
  HazardKind,
  HazardSnapshot,
  InputCommand,
  ItemKind,
  MovableSnapshot,
  PickupKind,
  PickupSnapshot,
  StunKind,
  Vec3,
  WorldSnapshot,
} from '../sim/types';
import type { UpgradeLevels } from '../sim/upgrades';

export interface OnlineRacerSlot {
  readonly id: string;
  readonly name: string;
  readonly toy: ToyKind;
  readonly isHuman: boolean;
  readonly upgrades: UpgradeLevels;
}

export interface PickupLayoutItem {
  readonly id: number;
  readonly kind: PickupKind;
  readonly position: Vec3;
}

export interface MovableLayoutItem {
  readonly index: number;
  readonly kind: TrackObstacleKind;
  readonly halfWidth: number;
  readonly halfDepth: number;
}

export interface OnlineCupMeta {
  readonly raceIndex: number;
  readonly totalRaces: number;
  readonly trackIds: readonly string[];
  readonly scores: Readonly<Record<string, number>>;
}

export type ReliableMessage =
  | {
      readonly type: 'race-start';
      readonly trackId: string;
      readonly seed: number;
      readonly allowUpgrades: boolean;
      readonly racers: readonly OnlineRacerSlot[];
      readonly pickups: readonly PickupLayoutItem[];
      readonly movables: readonly MovableLayoutItem[];
      readonly cup?: OnlineCupMeta;
    }
  | {
      readonly type: 'cup-scored';
      readonly raceIndex: number;
      readonly standings: readonly Standing[];
      readonly scores: Readonly<Record<string, number>>;
      readonly lastRace: readonly CupRaceScoreEntry[];
      readonly cupOrder: readonly string[];
      readonly winnerId: string | null;
    }
  | {
      readonly type: 'player-upgrades';
      readonly upgrades: UpgradeLevels;
    }
  | { readonly type: 'return-lobby' }
  | { readonly type: 'post-ready'; readonly ready: boolean }
  | {
      readonly type: 'post-ready-state';
      readonly readyIds: readonly string[];
      readonly requiredIds: readonly string[];
    }
  | { readonly type: 'ping'; readonly ts: number }
  | { readonly type: 'pong'; readonly ts: number };

export interface NetTransport {
  sendReliable(peerId: string | 'all', message: ReliableMessage): void;
  sendUnreliable(peerId: string | 'all', payload: string): void;
  onReliable(
    handler: (peerId: string, message: ReliableMessage) => void,
  ): () => void;
  onUnreliable(handler: (peerId: string, payload: string) => void): () => void;
  onPeerDisconnect(handler: (peerId: string) => void): () => void;
}

const ITEM_LIST: readonly ItemKind[] = [
  'bomb',
  'homing-marble',
  'lego',
  'spring-boost',
  'magnet-wrench',
  'shield',
  'peashooter',
  'hammer',
  'spinning-top',
  'bubble-blower',
  'glue',
];
const HAZARD_LIST: readonly HazardKind[] = [
  'homing-marble',
  'lego',
  'bomb-blast',
  'pea',
  'hammer-hit',
  'spinning-top',
  'bubble',
  'glue',
];
const STUN_LIST: readonly StunKind[] = [
  'none',
  'spin',
  'daze',
  'squash',
  'bubble',
];
const CARRY_LIST: readonly CarryKind[] = [
  'none',
  'place',
  'fall',
  'repair',
  'nudge',
];

function r2(value: number): number {
  return Math.round(value * 100) / 100;
}

function r3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

export function sanitizeNickname(raw: string): string {
  let cleaned = '';
  for (const ch of raw) {
    const code = ch.charCodeAt(0);
    if (code >= 0x20 && code !== 0x7f) {
      cleaned += ch;
    }
  }
  const trimmed = cleaned.replace(/\s+/g, ' ').trim().slice(0, 16);
  return trimmed.length > 0 ? trimmed : 'Závodník';
}

interface EncodedInputPacket {
  t: 'i';
  k: number;
  th: number;
  st: number;
  u: 0 | 1;
  r?: 0 | 1;
}

export function encodeInput(input: InputCommand): string {
  const packet: EncodedInputPacket = {
    t: 'i',
    k: input.tick,
    th: r2(input.throttle),
    st: r2(input.steer),
    u: input.useItem ? 1 : 0,
    ...(input.reset ? { r: 1 as const } : {}),
  };
  return JSON.stringify(packet);
}

export function decodeInput(raw: string): InputCommand | null {
  try {
    const data = JSON.parse(raw) as Partial<EncodedInputPacket>;
    if (data.t !== 'i' || typeof data.k !== 'number') return null;
    const throttle =
      typeof data.th === 'number' && Number.isFinite(data.th)
        ? Math.max(-1, Math.min(1, data.th))
        : 0;
    const steer =
      typeof data.st === 'number' && Number.isFinite(data.st)
        ? Math.max(-1, Math.min(1, data.st))
        : 0;
    return {
      tick: data.k,
      throttle,
      steer,
      useItem: data.u === 1,
      reset: data.r === 1,
    };
  } catch {
    return null;
  }
}

type EncodedCar = [
  number, // x
  number, // y
  number, // z
  number, // yaw
  number, // up.x
  number, // up.y
  number, // up.z
  number, // speed
  number, // steer
  number, // flags: ground(2)|held(4)|boost(8)|stun(16)|wrong(32)|carry(9..11)|invuln(4096)|stunKind(13..15)|charges(16..19)
  number, // impact
  number, // damageMask
  number, // hp
  number, // maxHp
  number, // heldItem index + 1 (0 = null)
  number, // wear
  number, // progress
  number, // lateral
  number, // place
  number[], // lapTimesMs
];

type EncodedHazard = [number, number, number, number, number, number];
type EncodedMovable = [number, number, number, number, number, number, number];

interface EncodedSnapshotPacket {
  t: 's';
  k: number; // tick
  r: [number, number, number]; // totalLaps, countdownTicks, timeMs
  c: EncodedCar[];
  p: string; // pickup active bitstring
  h: EncodedHazard[];
  m: EncodedMovable[];
}

export function extractPickupLayout(
  pickups: readonly PickupSnapshot[],
): PickupLayoutItem[] {
  return pickups.map(({ id, kind, position }) => ({
    id,
    kind,
    position: { x: r2(position.x), y: r2(position.y), z: r2(position.z) },
  }));
}

export function extractMovableLayout(
  movables: readonly MovableSnapshot[],
): MovableLayoutItem[] {
  return movables.map(({ index, kind, halfWidth, halfDepth }) => ({
    index,
    kind,
    halfWidth: r2(halfWidth),
    halfDepth: r2(halfDepth),
  }));
}

export function encodeSnapshot(snapshot: WorldSnapshot): string {
  const { tick, race, cars, pickups, hazards, movables } = snapshot;
  const encodedCars: EncodedCar[] = cars.map((car) => {
    const carryCode = Math.max(0, CARRY_LIST.indexOf(car.carryKind));
    const stunCode = Math.max(0, STUN_LIST.indexOf(car.stunKind));
    const chargesCode = Math.min(15, Math.max(0, car.heldItemCharges));
    const flags =
      (car.isGrounded ? 2 : 0) |
      (car.isHeld ? 4 : 0) |
      (car.isBoosting ? 8 : 0) |
      (car.isStunned ? 16 : 0) |
      (car.isWrongWay ? 32 : 0) |
      ((carryCode & 7) << 9) |
      (car.isInvulnerable ? 4096 : 0) |
      ((stunCode & 7) << 13) |
      ((chargesCode & 15) << 16);
    const itemIndex = car.heldItem ? ITEM_LIST.indexOf(car.heldItem) + 1 : 0;
    return [
      r2(car.position.x),
      r2(car.position.y),
      r2(car.position.z),
      r3(car.yaw),
      r3(car.up.x),
      r3(car.up.y),
      r3(car.up.z),
      r2(car.speed),
      r2(car.steer),
      flags,
      r2(car.impact),
      car.damageMask,
      Math.round(car.hp),
      Math.round(car.maxHp),
      itemIndex,
      r2(car.wear),
      r2(car.progress),
      r2(car.lateral),
      car.place,
      car.lapTimesMs.map((ms) => Math.round(ms)),
    ];
  });

  let pickupBits = '';
  for (const pickup of pickups) {
    pickupBits += pickup.active ? '1' : '0';
  }

  const encodedHazards: EncodedHazard[] = hazards.map((hazard) => [
    hazard.id,
    HAZARD_LIST.indexOf(hazard.kind),
    r2(hazard.position.x),
    r2(hazard.position.y),
    r2(hazard.position.z),
    r3(hazard.yaw),
  ]);

  const encodedMovables: EncodedMovable[] = movables.map((m) => [
    m.index,
    r2(m.position.x),
    r2(m.position.y),
    r2(m.position.z),
    r3(m.yaw),
    r2(m.distance),
    r2(m.lateral),
  ]);

  const packet: EncodedSnapshotPacket = {
    t: 's',
    k: tick,
    r: [race.totalLaps, race.countdownTicks, Math.round(race.timeMs)],
    c: encodedCars,
    p: pickupBits,
    h: encodedHazards,
    m: encodedMovables,
  };
  return JSON.stringify(packet);
}

export function decodeSnapshot(
  raw: string,
  carIds: readonly string[],
  pickupLayout: readonly PickupLayoutItem[],
  movableLayout: readonly MovableLayoutItem[],
): WorldSnapshot | null {
  try {
    const packet = JSON.parse(raw) as Partial<EncodedSnapshotPacket>;
    if (packet.t !== 's' || typeof packet.k !== 'number') return null;
    if (
      !Array.isArray(packet.r) ||
      !Array.isArray(packet.c) ||
      typeof packet.p !== 'string' ||
      !Array.isArray(packet.h) ||
      !Array.isArray(packet.m)
    ) {
      return null;
    }

    const cars: CarSnapshot[] = [];
    for (let i = 0; i < Math.min(carIds.length, packet.c.length); i += 1) {
      const row = packet.c[i];
      if (!Array.isArray(row) || row.length < 20) continue;
      const flags = row[9];
      const isStunned = (flags & 16) !== 0;
      const isHeld = (flags & 4) !== 0;
      const rawStunCode = (flags >> 13) & 7;
      const stunKind: StunKind = isStunned
        ? (STUN_LIST[rawStunCode] ?? 'spin')
        : 'none';
      const heldItemCharges = (flags >> 16) & 15;
      const rawCarryCode = (flags >> 9) & 7;
      const carryKind: CarryKind =
        CARRY_LIST[rawCarryCode] ?? (isHeld ? 'fall' : 'none');
      const isInvulnerable = (flags & 4096) !== 0;
      const itemCode = row[14];
      cars.push({
        id: carIds[i],
        position: { x: row[0], y: row[1], z: row[2] },
        yaw: row[3],
        up: { x: row[4], y: row[5], z: row[6] },
        speed: row[7],
        steer: row[8],
        isGrounded: (flags & 2) !== 0,
        isHeld,
        carryKind,
        isInvulnerable,
        isBoosting: (flags & 8) !== 0,
        isStunned,
        stunKind,
        isWrongWay: (flags & 32) !== 0,
        impact: row[10],
        damageMask: row[11],
        hp: row[12],
        maxHp: row[13],
        heldItem: itemCode > 0 ? (ITEM_LIST[itemCode - 1] ?? null) : null,
        heldItemCharges,
        wear: row[15],
        progress: row[16],
        lateral: row[17],
        place: row[18],
        lapTimesMs: row[19],
      });
    }

    const pickups: PickupSnapshot[] = pickupLayout.map((item, i) => ({
      id: item.id,
      kind: item.kind,
      position: item.position,
      active: packet.p?.[i] !== '0',
    }));

    const hazards: HazardSnapshot[] = [];
    for (const row of packet.h) {
      const kind = HAZARD_LIST[row[1]];
      if (!kind) continue;
      hazards.push({
        id: row[0],
        kind,
        position: { x: row[2], y: row[3], z: row[4] },
        yaw: row[5],
      });
    }

    const layoutByIndex = new Map(movableLayout.map((m) => [m.index, m]));
    const movables: MovableSnapshot[] = [];
    for (const row of packet.m) {
      const meta = layoutByIndex.get(row[0]);
      if (!meta) continue;
      movables.push({
        index: row[0],
        kind: meta.kind,
        position: { x: row[1], y: row[2], z: row[3] },
        yaw: row[4],
        distance: row[5],
        lateral: row[6],
        halfWidth: meta.halfWidth,
        halfDepth: meta.halfDepth,
      });
    }

    return {
      tick: packet.k,
      race: {
        totalLaps: packet.r[0],
        countdownTicks: packet.r[1],
        timeMs: packet.r[2],
      },
      cars,
      pickups,
      hazards,
      movables,
    };
  } catch {
    return null;
  }
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

function lerpVec3(a: Vec3, b: Vec3, t: number): Vec3 {
  return {
    x: lerp(a.x, b.x, t),
    y: lerp(a.y, b.y, t),
    z: lerp(a.z, b.z, t),
  };
}

function normalizeVec3(v: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z);
  if (len <= 1e-6) return { x: 0, y: 1, z: 0 };
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

export function interpolateSnapshots(
  a: WorldSnapshot,
  b: WorldSnapshot,
  alpha: number,
): WorldSnapshot {
  const t = Math.max(0, Math.min(1, alpha));
  if (t <= 0) return a;
  if (t >= 1) return b;

  const cars: CarSnapshot[] = b.cars.map((carB, i) => {
    const carA = a.cars[i];
    if (!carA || carA.id !== carB.id) return carB;
    const dist = Math.hypot(
      carB.position.x - carA.position.x,
      carB.position.y - carA.position.y,
      carB.position.z - carA.position.z,
    );
    // Avoid smearing a car across the map after a rescue teleport
    if (dist > 15) return carB;
    return {
      ...carB,
      position: lerpVec3(carA.position, carB.position, t),
      yaw: lerpAngle(carA.yaw, carB.yaw, t),
      up: normalizeVec3(lerpVec3(carA.up, carB.up, t)),
      speed: lerp(carA.speed, carB.speed, t),
      steer: lerp(carA.steer, carB.steer, t),
      progress: lerp(carA.progress, carB.progress, t),
      lateral: lerp(carA.lateral, carB.lateral, t),
    };
  });

  const movablesA = new Map(a.movables.map((m) => [m.index, m]));
  const movables: MovableSnapshot[] = b.movables.map((mB) => {
    const mA = movablesA.get(mB.index);
    if (!mA) return mB;
    return {
      ...mB,
      position: lerpVec3(mA.position, mB.position, t),
      yaw: lerpAngle(mA.yaw, mB.yaw, t),
      distance: lerp(mA.distance, mB.distance, t),
      lateral: lerp(mA.lateral, mB.lateral, t),
    };
  });

  return {
    tick: Math.round(lerp(a.tick, b.tick, t)),
    race: {
      totalLaps: b.race.totalLaps,
      countdownTicks: Math.round(
        lerp(a.race.countdownTicks, b.race.countdownTicks, t),
      ),
      timeMs: lerp(a.race.timeMs, b.race.timeMs, t),
    },
    cars,
    pickups: b.pickups,
    hazards: b.hazards,
    movables,
  };
}
