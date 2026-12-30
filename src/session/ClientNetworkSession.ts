import {
  decodeSnapshot,
  encodeInput,
  interpolateSnapshots,
  type MovableLayoutItem,
  type NetTransport,
  type PickupLayoutItem,
} from '../net/protocol';
import type { RacerDefinition } from '../sim/racers';
import { offsetFromCentre, type Track } from '../sim/track';
import {
  type CarSnapshot,
  COUNTDOWN_TICKS,
  type InputCommand,
  type WorldSnapshot,
} from '../sim/types';
import type { CarBuild } from '../sim/upgrades';
import type { SessionDriver } from './SessionDriver';

const GRID_DISTANCE = 8;
const GRID_STAGGER = 2.6;
const GRID_LATERAL = 2.3;
const CAR_RADIUS = 0.7;
const PLACING_HEIGHT = 13;

const INPUT_SEND_INTERVAL_TICKS = 3;
const INTERP_DELAY_TICKS = 3;
const MAX_BUFFER_SIZE = 60;
const SNAP_DRIFT_TICKS = 20;
const PING_INTERVAL_MS = 2500;

function buildInitialSnapshot(
  track: Track,
  racers: readonly RacerDefinition[],
  builds: readonly CarBuild[],
): WorldSnapshot {
  const line = track.samples[0];
  const yaw = Math.atan2(-line.dirX, -line.dirZ);
  const cars: CarSnapshot[] = racers.map((racer, slot) => {
    const distance = GRID_DISTANCE + slot * GRID_STAGGER;
    const lateral = slot % 2 === 0 ? -GRID_LATERAL : GRID_LATERAL;
    const pt = offsetFromCentre(line, lateral);
    const maxHp = builds[slot]?.maxHp ?? 60;
    return {
      id: racer.id,
      position: {
        x: pt.x - line.dirX * distance,
        y: pt.y + CAR_RADIUS + 0.05 + PLACING_HEIGHT,
        z: pt.z - line.dirZ * distance,
      },
      yaw,
      up: { x: 0, y: 1, z: 0 },
      speed: 0,
      steer: 0,
      isDrifting: false,
      driftLevel: 0,
      isGrounded: false,
      isHeld: true,
      impact: 0,
      damageMask: 0,
      hp: maxHp,
      maxHp,
      heldItem: null,
      isBoosting: false,
      isStunned: false,
      wear: 0,
      progress: -distance,
      lateral,
      place: slot + 1,
      lapTimesMs: [],
      isWrongWay: false,
    };
  });

  return {
    tick: 0,
    race: {
      totalLaps: track.laps,
      countdownTicks: COUNTDOWN_TICKS,
      timeMs: 0,
    },
    cars,
    pickups: [],
    hazards: [],
    movables: [],
  };
}

/**
 * Client-side multiplayer session: sends local inputs to the host and
 * smoothly interpolates host snapshots for rendering.
 */
export class ClientNetworkSession implements SessionDriver {
  private readonly carIds: readonly string[];
  private readonly transport: NetTransport;
  private readonly hostPeerId: string;
  private readonly pickupLayout: readonly PickupLayoutItem[];
  private readonly movableLayout: readonly MovableLayoutItem[];
  private readonly onPing?: (rttMs: number) => void;
  private readonly onHostDisconnect?: () => void;
  private readonly buffer: WorldSnapshot[] = [];
  private prevSnapshot: WorldSnapshot;
  private currSnapshot: WorldSnapshot;
  private playbackTick = 0;
  private localTick = 0;
  private lastSentSig = '';
  private lastSentTick = -999;
  private lastPingMs = 0;
  private unsubs: (() => void)[] = [];

  constructor(options: {
    track: Track;
    racers: readonly RacerDefinition[];
    builds: readonly CarBuild[];
    transport: NetTransport;
    hostPeerId: string;
    pickupLayout: readonly PickupLayoutItem[];
    movableLayout: readonly MovableLayoutItem[];
    onPing?: (rttMs: number) => void;
    onHostDisconnect?: () => void;
  }) {
    this.carIds = options.racers.map(({ id }) => id);
    this.transport = options.transport;
    this.hostPeerId = options.hostPeerId;
    this.pickupLayout = options.pickupLayout;
    this.movableLayout = options.movableLayout;
    this.onPing = options.onPing;
    this.onHostDisconnect = options.onHostDisconnect;
    const initial = buildInitialSnapshot(
      options.track,
      options.racers,
      options.builds,
    );
    this.prevSnapshot = initial;
    this.currSnapshot = initial;
  }

  async init(): Promise<void> {
    if (this.unsubs.length > 0) return;
    this.unsubs.push(
      this.transport.onUnreliable((peerId, payload) => {
        if (peerId !== this.hostPeerId) return;
        const snapshot = decodeSnapshot(
          payload,
          this.carIds,
          this.pickupLayout,
          this.movableLayout,
        );
        if (!snapshot) return;
        this.pushSnapshot(snapshot);
      }),
      this.transport.onReliable((peerId, message) => {
        if (peerId !== this.hostPeerId) return;
        if (message.type === 'pong') {
          this.onPing?.(Math.max(0, Math.round(Date.now() - message.ts)));
        }
      }),
      this.transport.onPeerDisconnect((peerId) => {
        if (peerId === this.hostPeerId) {
          this.onHostDisconnect?.();
        }
      }),
    );
    this.sendPing();
  }

  private pushSnapshot(snapshot: WorldSnapshot): void {
    const existingIdx = this.buffer.findIndex((s) => s.tick === snapshot.tick);
    if (existingIdx >= 0) {
      this.buffer[existingIdx] = snapshot;
      return;
    }
    this.buffer.push(snapshot);
    this.buffer.sort((a, b) => a.tick - b.tick);
    while (this.buffer.length > MAX_BUFFER_SIZE) {
      this.buffer.shift();
    }
    if (this.buffer.length === 1) {
      this.playbackTick = Math.max(0, snapshot.tick - INTERP_DELAY_TICKS);
      this.prevSnapshot = snapshot;
      this.currSnapshot = snapshot;
    }
  }

  private sendPing(): void {
    const now = Date.now();
    this.lastPingMs = now;
    this.transport.sendReliable(this.hostPeerId, { type: 'ping', ts: now });
  }

  restart(): void {
    this.buffer.length = 0;
    this.playbackTick = 0;
    this.localTick = 0;
    this.lastSentSig = '';
    this.lastSentTick = -999;
  }

  step(localInput: InputCommand | readonly InputCommand[]): WorldSnapshot {
    const cmd = Array.isArray(localInput)
      ? (localInput[0] as InputCommand | undefined)
      : (localInput as InputCommand);
    if (cmd) {
      const sig = `${Math.round(cmd.throttle * 10)},${Math.round(cmd.steer * 10)},${cmd.drift ? 1 : 0},${cmd.useItem ? 1 : 0}`;
      if (
        sig !== this.lastSentSig ||
        this.localTick - this.lastSentTick >= INPUT_SEND_INTERVAL_TICKS
      ) {
        this.lastSentSig = sig;
        this.lastSentTick = this.localTick;
        this.transport.sendUnreliable(
          this.hostPeerId,
          encodeInput({ ...cmd, tick: this.localTick }),
        );
      }
    }
    this.localTick += 1;

    if (Date.now() - this.lastPingMs >= PING_INTERVAL_MS) {
      this.sendPing();
    }

    if (this.buffer.length === 0) {
      return this.currSnapshot;
    }

    const latest = this.buffer[this.buffer.length - 1];
    const targetTick = Math.max(0, latest.tick - INTERP_DELAY_TICKS);
    if (Math.abs(targetTick - this.playbackTick) > SNAP_DRIFT_TICKS) {
      this.playbackTick = targetTick;
    } else if (this.playbackTick < targetTick) {
      // Gently advance, catching up slightly faster if behind
      const catchUp = targetTick - this.playbackTick > 4 ? 0.25 : 0;
      this.playbackTick = Math.min(
        latest.tick,
        this.playbackTick + 1 + catchUp,
      );
    } else {
      this.playbackTick = Math.min(latest.tick, this.playbackTick + 0.9);
    }

    this.prevSnapshot = this.currSnapshot;
    this.currSnapshot = this.sampleAt(this.playbackTick);
    return this.currSnapshot;
  }

  private sampleAt(targetTick: number): WorldSnapshot {
    const { buffer } = this;
    if (targetTick <= buffer[0].tick) return buffer[0];
    const last = buffer[buffer.length - 1];
    if (targetTick >= last.tick) return last;

    for (let i = 0; i < buffer.length - 1; i += 1) {
      const a = buffer[i];
      const b = buffer[i + 1];
      if (targetTick >= a.tick && targetTick <= b.tick) {
        const span = Math.max(1, b.tick - a.tick);
        return interpolateSnapshots(a, b, (targetTick - a.tick) / span);
      }
    }
    return last;
  }

  getTick(): number {
    return this.currSnapshot.tick;
  }

  getPreviousSnapshot(): WorldSnapshot {
    return this.prevSnapshot;
  }

  getCurrentSnapshot(): WorldSnapshot {
    return this.currSnapshot;
  }

  dispose(): void {
    for (const unsub of this.unsubs) unsub();
    this.unsubs = [];
  }
}
