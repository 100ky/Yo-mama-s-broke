import * as THREE from 'three';
import { LocalSession } from '../session/LocalSession';
import type { SessionDriver } from '../session/SessionDriver';
import { DEFAULT_PAINT, type PaintFinishId } from '../sim/cosmetics';
import type { RacerDefinition, ToyKind } from '../sim/racers';
import { findHammerTargetIndex } from '../sim/SimulationWorld';
import { createTrack, type Track, type TrackDefinition } from '../sim/track';
import {
  buildFromUpgrades,
  DEFAULT_UPGRADES,
  type UpgradeLevels,
} from '../sim/upgrades';
import type { CarVisualRig } from './CarVisualRig';
import { ContactShadows } from './ContactShadows';
import { Children, type View } from './children/Children';
import { DebrisSystem } from './DebrisSystem';
import { OverheadBadges } from './OverheadBadges';
import { ParticleSystem } from './ParticleSystem';
import { PickupsView } from './PickupsView';
import { RoadThings } from './RoadThings';
import { createRoom } from './rooms/createRoom';
import type { Room, RoomLighting } from './rooms/Room';
import { RoomCuller } from './rooms/RoomCuller';
import { TrackBuilder } from './TrackBuilder';
import { createToyRig } from './toys/createToyRig';

/** One track with its room, toys, children and race. Another track means another stage. */
export class Stage {
  readonly root = new THREE.Group();
  readonly definition: TrackDefinition;
  readonly track: Track;
  readonly session: SessionDriver;
  readonly playerIndices: readonly number[];
  readonly playerIndex: number;
  readonly slotKey: string;
  /** The race can be simulated. */
  isReady = false;

  private readonly toys = new Map<ToyKind, CarVisualRig>();
  /** One toy for every car, in the order of snapshot.cars. */
  private readonly rigs: CarVisualRig[] = [];
  private racerUpgrades: readonly UpgradeLevels[];
  private racerPaints: readonly PaintFinishId[];
  private readonly room: Room;
  private readonly trackBuilder: TrackBuilder;
  private readonly things: RoadThings;
  private readonly roomCuller: RoomCuller;
  private readonly pickupsView: PickupsView;
  private readonly contactShadows: ContactShadows;
  private readonly particles: ParticleSystem;
  private readonly debris: DebrisSystem;
  private readonly overheadBadges: OverheadBadges;
  private readonly children: Children;
  private readonly pendingShake: [number, number] = [0, 0];
  private readonly seenBlastShakes = new Set<number>();
  private isDisposed = false;

  constructor(
    definition: TrackDefinition,
    racers: readonly RacerDefinition[],
    racerUpgrades: readonly UpgradeLevels[] = racers.map(
      () => DEFAULT_UPGRADES,
    ),
    externalSession?: SessionDriver,
    localPlayerIds?: readonly string[],
    showNames = false,
    racerPaints: readonly PaintFinishId[] = racers.map(() => DEFAULT_PAINT),
  ) {
    this.definition = definition;
    this.track = createTrack(definition);
    this.racerUpgrades = racerUpgrades;
    this.racerPaints = racerPaints;
    const builds = racerUpgrades.map(buildFromUpgrades);
    // The simulation is deterministic, so chance has to come from outside of it
    const seed = Math.floor(Math.random() * 2 ** 32);
    this.session =
      externalSession ?? new LocalSession(this.track, racers, seed, builds);
    this.playerIndices = localPlayerIds
      ? racers.flatMap(({ id }, i) => (localPlayerIds.includes(id) ? [i] : []))
      : racers.flatMap(({ bot }, i) => (bot ? [] : [i]));
    this.playerIndex = this.playerIndices[0] ?? Math.max(0, racers.length - 1);
    this.slotKey = racers.map(({ id }) => id).join(',');

    this.room = createRoom(definition, this.track);
    this.trackBuilder = new TrackBuilder(this.track);
    this.things = new RoadThings(this.track);
    this.roomCuller = new RoomCuller(this.room.partitions, [
      this.room.root,
      this.trackBuilder.root,
    ]);
    this.pickupsView = new PickupsView();
    this.contactShadows = new ContactShadows(racers.length);
    this.particles = new ParticleSystem(this.track);
    this.debris = new DebrisSystem();
    const racerLabels = showNames
      ? racers.map((r, i) => ({
          name: r.name,
          isHuman: r.bot === undefined,
          isLocal: this.playerIndices.includes(i),
        }))
      : undefined;
    this.overheadBadges = new OverheadBadges(
      racers.length,
      this.playerIndices,
      racerLabels,
    );
    for (const { toy } of racers) {
      this.toys.set(toy, createToyRig(toy));
    }
    this.lineUp(racers);
    this.children = new Children(
      this.track,
      this.rigs,
      this.room.lookouts,
      this.playerIndices,
      this.room.keepOut,
    );
    this.root.add(
      this.room.root,
      this.trackBuilder.root,
      this.things.root,
      this.pickupsView.root,
      this.contactShadows.root,
      this.particles.root,
      this.debris.root,
      this.overheadBadges.root,
      this.children.root,
    );
    for (const { root } of this.rigs) {
      this.root.add(root);
    }
  }

  get player(): CarVisualRig {
    return this.rigs[this.playerIndex];
  }

  get secondPlayer(): CarVisualRig | undefined {
    const index = this.playerIndices[1];
    return index === undefined ? undefined : this.rigs[index];
  }

  /** View of the children who show the player's toy in the menu. */
  get portrait(): View {
    return this.children.portrait;
  }

  /** The same toys go to other cars after the player has picked one. */
  lineUp(
    racers: readonly RacerDefinition[],
    racerUpgrades?: readonly UpgradeLevels[],
    racerPaints?: readonly PaintFinishId[],
  ): void {
    if (racerUpgrades !== undefined) {
      this.racerUpgrades = racerUpgrades;
      this.session.setBuilds?.(racerUpgrades.map(buildFromUpgrades));
    }
    if (racerPaints !== undefined) {
      this.racerPaints = racerPaints;
    }
    racers.forEach(({ toy }, i) => {
      const rig = this.toys.get(toy);
      if (rig) {
        this.rigs[i] = rig;
        rig.applyUpgrades(this.racerUpgrades[i] ?? DEFAULT_UPGRADES);
        rig.applyPaint(this.racerPaints[i] ?? DEFAULT_PAINT);
      }
    });
  }

  /** Applies updated paint finishes without rebuilding the room or track. */
  updatePaints(racerPaints: readonly PaintFinishId[]): void {
    this.racerPaints = racerPaints;
    this.rigs.forEach((rig, i) => {
      rig.applyPaint(racerPaints[i] ?? DEFAULT_PAINT);
    });
  }

  /** Applies updated garage upgrades without rebuilding the room or track. */
  updateUpgrades(racerUpgrades: readonly UpgradeLevels[]): void {
    this.racerUpgrades = racerUpgrades;
    this.session.setBuilds?.(racerUpgrades.map(buildFromUpgrades));
    this.rigs.forEach((rig, i) => {
      rig.applyUpgrades(racerUpgrades[i] ?? DEFAULT_UPGRADES);
    });
  }

  async init(): Promise<void> {
    await this.session.init();
    if (this.isDisposed) {
      this.session.dispose();
      return;
    }
    this.isReady = true;
  }

  /** Back to the grid, where the children hold the toys. */
  restart(): void {
    this.session.restart();
    this.contactShadows.reset();
    this.particles.reset();
    this.debris.reset();
    this.pendingShake[0] = 0;
    this.pendingShake[1] = 0;
    this.seenBlastShakes.clear();
    this.overheadBadges.reset();
    this.children.reset();
    this.children.root.visible = true;
    for (const rig of this.rigs) {
      rig.resetDamage();
      rig.root.visible = true;
    }
  }

  /**
   * Behind the menu: the children show the picked toy, or nobody is there while
   * the camera flies along the track.
   */
  present(isPortrait: boolean, dt: number, shownPlayer: 1 | 2 = 1): void {
    const { cars } = this.session.getCurrentSnapshot();
    const slot = this.playerIndices[shownPlayer - 1] ?? this.playerIndex;
    this.pickupsView.root.visible = !isPortrait;
    this.contactShadows.root.visible = false;
    this.overheadBadges.root.visible = false;
    if (!isPortrait) {
      const snapshot = this.session.getCurrentSnapshot();
      this.pickupsView.sync(snapshot, dt);
      this.things.sync(snapshot, snapshot, 1, dt);
    }
    this.children.root.visible = isPortrait;
    if (isPortrait) this.children.present(cars[slot], dt, slot, shownPlayer);
    for (const { root } of this.rigs) {
      root.visible = isPortrait && root === this.children.shownToy;
    }
  }

  /** Returns and clears accumulated camera shake for the given human player slot. */
  consumeShake(playerSlot: 0 | 1): number {
    const amount = this.pendingShake[playerSlot];
    this.pendingShake[playerSlot] = 0;
    return amount;
  }

  /** Draws the moment between the last two ticks; `dt` is the length of the frame [s]. */
  sync(alpha: number, dt: number): void {
    const prev = this.session.getPreviousSnapshot();
    const curr = this.session.getCurrentSnapshot();
    this.pickupsView.root.visible = true;
    this.contactShadows.root.visible = true;
    this.pickupsView.sync(curr, dt);
    this.contactShadows.sync(prev, curr, alpha, this.track);
    this.particles.sync(prev, curr, dt);
    this.things.sync(prev, curr, alpha, dt);
    for (let i = 0; i < this.rigs.length; i += 1) {
      const rig = this.rigs[i];
      rig.syncFromSnapshot(prev.cars[i], curr.cars[i], alpha, dt, this.debris);
      // They only shine on their own wheels, not in somebody's hand
      const { isHeld } = curr.cars[i];
      rig.shine(isHeld ? 0 : this.room.getDarkness(rig.root.position));
    }
    if (curr.race.countdownTicks === 0) {
      const targeted = new Set<number>();
      for (const idx of this.playerIndices) {
        const pCar = curr.cars[idx];
        if (pCar?.heldItem === 'hammer' && !pCar.isHeld) {
          const targetIdx = findHammerTargetIndex(curr.cars, idx);
          if (targetIdx !== -1) targeted.add(targetIdx);
        }
      }
      for (let i = 0; i < this.rigs.length; i += 1) {
        this.rigs[i].setHammerTargeted(targeted.has(i));
      }

      for (let s = 0; s < Math.min(2, this.playerIndices.length); s += 1) {
        const idx = this.playerIndices[s];
        const prevCar = prev.cars[idx];
        const currCar = curr.cars[idx];
        if (!prevCar || !currCar || currCar.isHeld) continue;
        if (currCar.impact > 6) {
          this.pendingShake[s] = Math.min(
            0.65,
            this.pendingShake[s] + Math.min(0.35, (currCar.impact - 5) * 0.04),
          );
        }
        if (!prevCar.isStunned && currCar.isStunned) {
          this.pendingShake[s] = Math.min(
            0.65,
            this.pendingShake[s] +
              (currCar.stunKind === 'squash' ? 0.55 : 0.45),
          );
        }
        for (const hazard of curr.hazards) {
          if (hazard.kind !== 'bomb-blast') continue;
          const key = hazard.id * 2 + s;
          if (this.seenBlastShakes.has(key)) continue;
          const dist = Math.hypot(
            hazard.position.x - currCar.position.x,
            hazard.position.z - currCar.position.z,
          );
          if (dist < 24) {
            this.seenBlastShakes.add(key);
            this.pendingShake[s] = Math.min(0.65, this.pendingShake[s] + 0.5);
          }
        }
      }
    }
    this.debris.update(dt);
    this.overheadBadges.sync(curr, this.rigs, dt);
    this.children.update(curr, dt);
    this.room.followCars(curr.cars);
  }

  /** What depends on the camera of this frame. */
  adaptToCamera(
    dt: number,
    camera: THREE.Vector3,
    haze: THREE.Fog,
    clearHaze: THREE.Fog,
    lighting?: RoomLighting,
  ): void {
    this.room.animate(dt, camera, haze, clearHaze, lighting);
    this.roomCuller.update(camera);
    this.things.hideFar(camera);
    // Rivals that would hide the player's toy become see-through
    for (const rig of this.rigs) {
      rig.adaptToCamera(camera);
    }
    this.overheadBadges.adaptToCamera(camera);
  }

  dispose(): void {
    this.isDisposed = true;
    this.root.removeFromParent();
    for (const rig of this.rigs) {
      rig.dispose();
    }
    this.overheadBadges.dispose();
    this.debris.dispose();
    this.particles.dispose();
    this.contactShadows.dispose();
    this.pickupsView.dispose();
    this.children.dispose();
    this.things.dispose();
    this.trackBuilder.dispose();
    this.room.dispose();
    this.session.dispose();
  }
}
