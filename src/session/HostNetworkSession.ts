import {
  decodeInput,
  encodeSnapshot,
  extractMovableLayout,
  extractPickupLayout,
  type NetTransport,
  type OnlineCupMeta,
  type OnlineRacerSlot,
} from '../net/protocol';
import { BotController, type BotSkill } from '../sim/BotController';
import type { RacerDefinition } from '../sim/racers';
import { SimulationWorld } from '../sim/SimulationWorld';
import type { Track } from '../sim/track';
import type { InputCommand, WorldSnapshot } from '../sim/types';
import type { CarBuild, UpgradeLevels } from '../sim/upgrades';
import type { SessionDriver } from './SessionDriver';

const EMPTY_SNAPSHOT: WorldSnapshot = {
  tick: 0,
  race: { totalLaps: 0, countdownTicks: 0, timeMs: 0 },
  cars: [],
  pickups: [],
  hazards: [],
  movables: [],
};

const CO_DRIVER: BotSkill = { pace: 24, lane: 0 };
const SNAPSHOT_INTERVAL_TICKS = 3;
const REMOTE_INPUT_TIMEOUT_MS = 3500;

interface RemoteInputState {
  input: InputCommand;
  receivedAtMs: number;
}

/**
 * Authoritative multiplayer session running on the room host.
 * Bots drive empty slots, finished cars, and any disconnected remote players.
 */
export class HostNetworkSession implements SessionDriver {
  private readonly track: Track;
  private readonly trackId: string;
  private readonly racers: readonly RacerDefinition[];
  private readonly racerUpgrades: readonly UpgradeLevels[];
  private readonly allowUpgrades: boolean;
  private readonly localPlayerId: string;
  private readonly humanIndices: readonly number[];
  private readonly peerToSlot = new Map<string, number>();
  private readonly remoteInputs = new Map<string, RemoteInputState>();
  private readonly disconnectedPeers = new Set<string>();
  private readonly seed: number;
  private readonly builds: readonly CarBuild[];
  private readonly transport: NetTransport;
  private readonly cup?: OnlineCupMeta;
  private readonly onAllHumansFinished?: (snapshot: WorldSnapshot) => void;
  private allHumansFinishedNotified = false;
  private races = 0;
  private world: SimulationWorld | null = null;
  private bots: readonly BotController[] = [];
  private prevSnapshot = EMPTY_SNAPSHOT;
  private currSnapshot = EMPTY_SNAPSHOT;
  private unsubs: (() => void)[] = [];

  constructor(options: {
    track: Track;
    trackId: string;
    racers: readonly RacerDefinition[];
    racerUpgrades: readonly UpgradeLevels[];
    allowUpgrades: boolean;
    localPlayerId: string;
    seed: number;
    builds: readonly CarBuild[];
    transport: NetTransport;
    cup?: OnlineCupMeta;
    onAllHumansFinished?: (snapshot: WorldSnapshot) => void;
  }) {
    this.track = options.track;
    this.trackId = options.trackId;
    this.racers = options.racers;
    this.racerUpgrades = options.racerUpgrades;
    this.allowUpgrades = options.allowUpgrades;
    this.localPlayerId = options.localPlayerId;
    this.seed = options.seed;
    this.builds = options.builds;
    this.transport = options.transport;
    this.cup = options.cup;
    this.onAllHumansFinished = options.onAllHumansFinished;
    this.humanIndices = options.racers.flatMap(({ bot }, i) =>
      bot ? [] : [i],
    );
    options.racers.forEach((racer, i) => {
      if (!racer.bot && racer.id !== options.localPlayerId) {
        this.peerToSlot.set(racer.id, i);
      }
    });
  }

  private get raceSeed(): number {
    return this.seed + this.races * (1 + this.racers.length);
  }

  private buildRacerSlots(): OnlineRacerSlot[] {
    return this.racers.map((racer, i) => ({
      id: racer.id,
      name: racer.name,
      toy: racer.toy,
      isHuman: racer.bot === undefined,
      upgrades: this.racerUpgrades[i],
    }));
  }

  private broadcastRaceStart(snapshot: WorldSnapshot, usedSeed: number): void {
    this.transport.sendReliable('all', {
      type: 'race-start',
      trackId: this.trackId,
      seed: usedSeed,
      allowUpgrades: this.allowUpgrades,
      racers: this.buildRacerSlots(),
      pickups: extractPickupLayout(snapshot.pickups),
      movables: extractMovableLayout(snapshot.movables),
      ...(this.cup ? { cup: this.cup } : {}),
    });
    this.transport.sendUnreliable('all', encodeSnapshot(snapshot));
  }

  async init(): Promise<void> {
    if (this.world) return;
    this.attachListeners();
    const carIds = this.racers.map(({ id }) => id);
    const usedSeed = this.raceSeed;
    this.lineUp(
      await SimulationWorld.create(this.track, carIds, usedSeed, this.builds),
      usedSeed,
    );
  }

  restart(): void {
    if (!this.world) {
      throw new Error('HostNetworkSession.restart() called before init()');
    }
    const usedSeed = this.raceSeed;
    this.remoteInputs.clear();
    this.lineUp(this.world.restart(usedSeed, this.builds), usedSeed);
  }

  private attachListeners(): void {
    if (this.unsubs.length > 0) return;
    this.unsubs.push(
      this.transport.onUnreliable((peerId, payload) => {
        if (!this.peerToSlot.has(peerId)) return;
        const input = decodeInput(payload);
        if (!input) return;
        this.remoteInputs.set(peerId, {
          input,
          receivedAtMs: Date.now(),
        });
      }),
      this.transport.onReliable((peerId, message) => {
        if (message.type === 'ping') {
          this.transport.sendReliable(peerId, {
            type: 'pong',
            ts: message.ts,
          });
        }
      }),
      this.transport.onPeerDisconnect((peerId) => {
        this.disconnectedPeers.add(peerId);
        this.remoteInputs.delete(peerId);
        this.checkAllHumansFinished();
      }),
    );
  }

  private checkAllHumansFinished(): void {
    if (this.allHumansFinishedNotified || !this.world) return;
    for (const idx of this.humanIndices) {
      if (this.disconnectedPeers.has(this.racers[idx].id)) continue;
      if (
        this.currSnapshot.cars[idx].lapTimesMs.length <
        this.currSnapshot.race.totalLaps
      ) {
        return;
      }
    }
    this.allHumansFinishedNotified = true;
    this.onAllHumansFinished?.(this.currSnapshot);
  }

  private lineUp(world: SimulationWorld, usedSeed: number): void {
    this.world = world;
    this.allHumansFinishedNotified = false;
    this.bots = this.racers.map(
      ({ bot }, i) =>
        new BotController(
          this.track,
          bot ?? CO_DRIVER,
          usedSeed + 1 + i,
          i,
          this.humanIndices,
        ),
    );
    this.races += 1;
    this.prevSnapshot = world.getSnapshot();
    this.currSnapshot = this.prevSnapshot;
    this.broadcastRaceStart(this.currSnapshot, usedSeed);
  }

  step(localInput: InputCommand | readonly InputCommand[]): WorldSnapshot {
    if (!this.world) {
      throw new Error('HostNetworkSession.step() called before init()');
    }
    const localCmd = Array.isArray(localInput)
      ? (localInput[0] as InputCommand | undefined)
      : (localInput as InputCommand);
    const snapshot = this.currSnapshot;
    const nowMs = Date.now();

    const inputs = this.bots.map((bot, i) => {
      const racer = this.racers[i];
      const hasFinished =
        snapshot.cars[i].lapTimesMs.length >= snapshot.race.totalLaps;
      if (hasFinished || racer.bot !== undefined) {
        return bot.drive(snapshot);
      }
      if (racer.id === this.localPlayerId && localCmd) {
        return localCmd;
      }
      if (!this.disconnectedPeers.has(racer.id)) {
        const remote = this.remoteInputs.get(racer.id);
        if (remote && nowMs - remote.receivedAtMs <= REMOTE_INPUT_TIMEOUT_MS) {
          return remote.input;
        }
      }
      return bot.drive(snapshot);
    });

    this.prevSnapshot = snapshot;
    this.currSnapshot = this.world.step(inputs);

    if (this.currSnapshot.tick % SNAPSHOT_INTERVAL_TICKS === 0) {
      this.transport.sendUnreliable('all', encodeSnapshot(this.currSnapshot));
    }
    this.checkAllHumansFinished();
    return this.currSnapshot;
  }

  getTick(): number {
    return this.world?.getTick() ?? 0;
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
    this.world?.dispose();
    this.world = null;
  }
}
