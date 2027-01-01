import { describe, expect, it } from 'vitest';
import type { NetTransport, ReliableMessage } from '../net/protocol';
import { lineUpOnlineRacers } from '../sim/racers';
import { createTrack } from '../sim/track';
import { LIVING_ROOM_TRACK } from '../sim/tracks';
import { COUNTDOWN_TICKS, type InputCommand } from '../sim/types';
import { DEFAULT_UPGRADES, STANDARD_BUILD } from '../sim/upgrades';
import {
  ClientNetworkSession,
  computeInterpDelayTicks,
} from './ClientNetworkSession';
import { HostNetworkSession } from './HostNetworkSession';

class MockEndpoint implements NetTransport {
  readonly reliableHandlers = new Set<
    (peerId: string, message: ReliableMessage) => void
  >();
  readonly unreliableHandlers = new Set<
    (peerId: string, payload: string) => void
  >();
  readonly disconnectHandlers = new Set<(peerId: string) => void>();
  private readonly peers = new Map<string, MockEndpoint>();
  readonly id: string;

  constructor(id: string) {
    this.id = id;
  }

  connect(other: MockEndpoint): void {
    this.peers.set(other.id, other);
    other.peers.set(this.id, this);
  }

  disconnect(other: MockEndpoint): void {
    this.peers.delete(other.id);
    other.peers.delete(this.id);
    for (const h of this.disconnectHandlers) h(other.id);
    for (const h of other.disconnectHandlers) h(this.id);
  }

  sendReliable(peerId: string | 'all', message: ReliableMessage): void {
    const targets =
      peerId === 'all' ? [...this.peers.values()] : [this.peers.get(peerId)];
    for (const target of targets) {
      if (!target) continue;
      for (const h of target.reliableHandlers) h(this.id, message);
    }
  }

  sendUnreliable(peerId: string | 'all', payload: string): void {
    const targets =
      peerId === 'all' ? [...this.peers.values()] : [this.peers.get(peerId)];
    for (const target of targets) {
      if (!target) continue;
      for (const h of target.unreliableHandlers) h(this.id, payload);
    }
  }

  onReliable(
    handler: (peerId: string, message: ReliableMessage) => void,
  ): () => void {
    this.reliableHandlers.add(handler);
    return () => this.reliableHandlers.delete(handler);
  }

  onUnreliable(handler: (peerId: string, payload: string) => void): () => void {
    this.unreliableHandlers.add(handler);
    return () => this.unreliableHandlers.delete(handler);
  }

  onPeerDisconnect(handler: (peerId: string) => void): () => void {
    this.disconnectHandlers.add(handler);
    return () => this.disconnectHandlers.delete(handler);
  }
}

const GAS: InputCommand = {
  tick: 0,
  throttle: 1,
  steer: 0,
  drift: false,
  useItem: false,
};

const IDLE: InputCommand = {
  tick: 0,
  throttle: 0,
  steer: 0,
  drift: false,
  useItem: false,
};

describe('HostNetworkSession & ClientNetworkSession', () => {
  it('syncs host race state to client and hands disconnected client to a bot', async () => {
    const track = createTrack({ ...LIVING_ROOM_TRACK, laps: 1 });
    const racers = lineUpOnlineRacers([
      { id: 'p-host', name: 'Host', toy: 'tin-car' },
      { id: 'p-client', name: 'Klient', toy: 'duck' },
    ]);
    const upgrades = racers.map(() => DEFAULT_UPGRADES);
    const builds = racers.map(() => STANDARD_BUILD);

    const hostNet = new MockEndpoint('p-host');
    const clientNet = new MockEndpoint('p-client');
    hostNet.connect(clientNet);

    let raceStartMsg: Extract<ReliableMessage, { type: 'race-start' }> | null =
      null;
    clientNet.onReliable((_, msg) => {
      if (msg.type === 'race-start') raceStartMsg = msg;
    });

    const host = new HostNetworkSession({
      track,
      trackId: LIVING_ROOM_TRACK.id,
      racers,
      racerUpgrades: upgrades,
      allowUpgrades: false,
      localPlayerId: 'p-host',
      seed: 12,
      builds,
      transport: hostNet,
    });
    await host.init();
    expect(raceStartMsg).not.toBeNull();

    const startMsg = raceStartMsg as unknown as Extract<
      ReliableMessage,
      { type: 'race-start' }
    >;
    const client = new ClientNetworkSession({
      track,
      racers,
      builds,
      transport: clientNet,
      hostPeerId: 'p-host',
      pickupLayout: startMsg.pickups,
      movableLayout: startMsg.movables,
    });
    await client.init();

    const clientSlot = racers.findIndex((r) => r.id === 'p-client');

    try {
      // Advance past countdown + let client drive forward
      for (let t = 0; t < COUNTDOWN_TICKS + 120; t += 1) {
        client.step(GAS);
        host.step(IDLE);
      }

      const hostClientCar = host.getCurrentSnapshot().cars[clientSlot];
      const syncedClientCar = client.getCurrentSnapshot().cars[clientSlot];
      expect(hostClientCar.progress).toBeGreaterThan(15);
      expect(syncedClientCar.progress).toBeGreaterThan(10);

      // Disconnect the client: a bot takes over and keeps moving the car
      const beforeDisconnect = hostClientCar.progress;
      hostNet.disconnect(clientNet);
      for (let t = 0; t < 180; t += 1) {
        host.step(IDLE);
      }
      expect(
        host.getCurrentSnapshot().cars[clientSlot].progress,
      ).toBeGreaterThan(beforeDisconnect + 20);
    } finally {
      client.dispose();
      host.dispose();
    }
  });

  it('broadcasts cup metadata and notifies when all connected humans finish', async () => {
    const track = createTrack({ ...LIVING_ROOM_TRACK, laps: 1 });
    const racers = lineUpOnlineRacers([
      { id: 'p-host', name: 'Host', toy: 'tin-car' },
      { id: 'p-client', name: 'Klient', toy: 'duck' },
    ]);
    const upgrades = racers.map(() => DEFAULT_UPGRADES);
    const builds = racers.map(() => STANDARD_BUILD);
    const cupMeta = {
      raceIndex: 1,
      totalRaces: 4,
      trackIds: ['snack', 'aquarium', 'living-room', 'attic'],
      scores: Object.fromEntries(racers.map((r) => [r.id, 0])),
    };

    const hostNet = new MockEndpoint('p-host');
    const clientNet = new MockEndpoint('p-client');
    hostNet.connect(clientNet);

    let receivedCup: Extract<ReliableMessage, { type: 'race-start' }>['cup'];
    clientNet.onReliable((_, msg) => {
      if (msg.type === 'race-start') receivedCup = msg.cup;
    });

    let finishedCount = 0;
    const host = new HostNetworkSession({
      track,
      trackId: LIVING_ROOM_TRACK.id,
      racers,
      racerUpgrades: upgrades,
      allowUpgrades: false,
      localPlayerId: 'p-host',
      seed: 9,
      builds,
      transport: hostNet,
      cup: cupMeta,
      onAllHumansFinished: () => {
        finishedCount += 1;
      },
    });
    await host.init();
    expect(receivedCup).toEqual(cupMeta);

    const hostSlot = racers.findIndex((r) => r.id === 'p-host');
    const clientSlot = racers.findIndex((r) => r.id === 'p-client');

    try {
      // Simulate host finishing on the current snapshot right before client disconnects
      host.step(IDLE);
      expect(finishedCount).toBe(0);
      host.getCurrentSnapshot().cars[hostSlot].lapTimesMs = [25_000];

      // Disconnecting the unfinished client unblocks scoring once
      hostNet.disconnect(clientNet);
      expect(finishedCount).toBe(1);
      // Further steps do not fire again
      host.getCurrentSnapshot().cars[clientSlot].lapTimesMs = [28_000];
      host.step(IDLE);
      expect(finishedCount).toBe(1);
    } finally {
      host.dispose();
    }
  });
});

describe('computeInterpDelayTicks', () => {
  it('shrinks to minimum on low latency and steady packets', () => {
    expect(computeInterpDelayTicks(0.1, 20)).toBe(2);
    expect(computeInterpDelayTicks(0, null)).toBe(2);
  });

  it('grows with higher RTT or jitter and caps at 6 ticks', () => {
    expect(computeInterpDelayTicks(0.5, 120)).toBeGreaterThan(2);
    expect(computeInterpDelayTicks(2, 40)).toBeGreaterThan(3);
    expect(computeInterpDelayTicks(10, 500)).toBe(6);
  });
});
