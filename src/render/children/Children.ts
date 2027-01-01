import * as THREE from 'three';
import { createPrng } from '../../sim/prng';
import { offsetFromCentre, type Track } from '../../sim/track';
import {
  type CarSnapshot,
  WINDING_TICKS,
  type WorldSnapshot,
} from '../../sim/types';
import type { CarVisualRig } from '../CarVisualRig';
import type { KeepOutZone } from '../rooms/Room';
import {
  type Arm,
  FLAT_HAND,
  HOLDING_HAND,
  OPEN_HAND,
  PETTING_HAND,
  PINCHING_HAND,
  POINTING_HAND,
  RELEASE_HAND,
} from './Arm';
import {
  BOY,
  Child,
  GIRL,
  KNEELING,
  LYING,
  type Posture,
  SITTING,
  STANDING,
} from './Child';
import { FRIENDS, Rescuer } from './Rescuer';

/** Place from which a child watches the race every now and then. */
export interface Lookout {
  x: number;
  /** Ground under the child, 0 if missing. */
  y?: number;
  z: number;
  /** Point on the plan that the body faces. */
  faces: readonly [x: number, z: number];
  posture: 'standing' | 'kneeling' | 'sitting' | 'lying';
  /**
   * The child pops up from behind something this high and hides there again.
   * Without it, players must not see this place from both ends of the part below.
   */
  cover?: number;
  hands: 'edge' | 'glass' | 'chin' | 'wave';
  /** Where the hands rest: height above the ground and distance in front [m]. */
  edge?: readonly [height: number, distance: number];
  /** The part of the lap when somebody is there [m from the start line]. */
  from: number;
  to: number;
}

/** Where the camera is and what it looks at. */
export interface View {
  readonly eye: THREE.Vector3;
  readonly target: THREE.Vector3;
}

interface Watcher {
  child: Child;
  arms: readonly [front: Arm, back: Arm];
  /** -1 on the left of the track during the start, 1 on the right. */
  side: number;
  lookout: Lookout | null;
  /** 0 hidden, 1 all the way up. */
  presence: number;
}

/** Friend who only takes care of one toy at the start. */
interface Helper {
  child: Child;
  /** The hand on the toy, and the other one. */
  arm: Arm;
  free: Arm;
  side: number;
  slot: number;
}

const POSTURES: Record<Lookout['posture'], Posture> = {
  standing: STANDING,
  kneeling: KNEELING,
  sitting: SITTING,
  lying: LYING,
};
/** Up on the knees with joy. */
const CHEERING: Posture = { ...KNEELING, hips: 8, lean: 0.1 };

/** In the menu the active child kneels behind the toy on one palm. */
const SHOWING: Posture = { ...KNEELING, hips: 7, lean: 0.3 };
/** Height of that toy above the road [m]. */
const SHOW_HEIGHT = 17;
/** The palm gets another toy this much lower, out of the picture [m]. */
const SHOW_DROP = 9;
/** Spring that moves the palm up and down. */
const SHOW_STIFFNESS = 150;
const SHOW_DAMPING = 17;
/** The toy looks past the camera and turns to both sides of that [rad]. */
const SHOW_ANGLE = 0.85;
const SHOW_TURN = 0.75;
/** It runs on the spot as if it went this fast [m/s]. */
const SHOW_SPEED = 7;
/** Middle of the palm in front of the wrist, and its skin above it [m]. */
const PALM_REACH = 2.2;
const PALM_THICKNESS = 0.5;

const TURNS = 3;
/** Ticks of one turn of the key, as long as its sound. */
const TURN_TICKS = WINDING_TICKS / TURNS;
/** A wrist can turn this far to either side [rad]. */
const WRIST_TURN = 0.88;
/**
 * What a pinching hand holds, as seen from its wrist: how far it is [m] and at
 * what angle from the straight fingers [rad].
 */
const PINCH_REACH = 3.25;
const PINCH_ANGLE = 0.44;
/** The children kneel this far from the centreline during the start [m]. */
const START_LATERAL = 14.2;
/** Two children have hands for this many toys at the back of the grid. */
const SERVED_TOYS = 4;
/** Distances from the start line to the first toy and between them [m]. */
const GRID_START = 8;
const GRID_STEP = 2.6;
/** A helper kneels this far in front of its toy [m]. */
const HELPER_AHEAD = 3.4;
const ON_THE_KNEE = { hands: 'edge', edge: [4.6, 5.2] } as const;
/** They cheer this long after the start [ms]. */
const CHEER_MS = 2600;
/** Moves of the hands from one thing to another [1/s]. */
const HAND_RATE = 14;
const CHEER_RATE = 9;
/** Moves of a child that pops up and hides again [1/s]. */
const SHOW_RATE = 5.5;
const HIDE_RATE = 4;
const SURPRISE_RATE = 10;
/** Chance that somebody comes to a lookout in a lap. */
const LOOKOUT_CHANCE = 0.75;

const WORLD_UP = new THREE.Vector3(0, 1, 0);
const ELBOW_BACK = new THREE.Vector3(0, 0, 1);

const approach = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);

/**
 * Two children who put the toys on the grid and wind them up. During the race they
 * turn up around the track, and their friends return the toys that fell off.
 */
export class Children {
  readonly root = new THREE.Group();
  private readonly track: Track;
  private readonly rigs: readonly CarVisualRig[];
  private readonly lookouts: readonly Lookout[];
  private readonly keepOut: readonly KeepOutZone[];
  private readonly playerIndices: readonly number[];
  private readonly watchers: readonly Watcher[];
  private readonly helpers: readonly Helper[];
  /** The first toy on the grid that the watchers take care of. */
  private readonly firstSlot: number;
  private readonly rescuers: readonly Rescuer[];
  private readonly prng = createPrng(12);
  /** Lookouts that somebody was, or was not, sent to in this lap. */
  private readonly isDecided: boolean[];
  private isAtStart = true;
  private time = 0;

  /** The menu looks from here at the toy on the palm and at the children. */
  readonly portrait: View;
  /** Directions in that picture: to the camera, and to the right. */
  private readonly showFront = new THREE.Vector3();
  private readonly showRight = new THREE.Vector3();
  private readonly showSpot = new THREE.Vector3();
  private shown: CarVisualRig | null = null;
  private shownPlayer: 1 | 2 = 1;
  /** 0 out of the picture, 1 up. */
  private showLift = 0;
  private showLiftSpeed = 0;
  private showTime = 0;

  private readonly forward = new THREE.Vector3();
  private readonly right = new THREE.Vector3();
  private readonly up = new THREE.Vector3();
  /** World pose of a hand: its wrist, where the fingers and its back point. */
  private readonly wrist = new THREE.Vector3();
  private readonly fingers = new THREE.Vector3();
  private readonly reach = new THREE.Vector3();
  private readonly back = new THREE.Vector3();
  private readonly axisX = new THREE.Vector3();
  private readonly basis = new THREE.Matrix4();
  private readonly turn = new THREE.Quaternion();
  private readonly unturn = new THREE.Quaternion();
  private readonly gaze = new THREE.Vector3();

  constructor(
    track: Track,
    rigs: readonly CarVisualRig[],
    lookouts: readonly Lookout[],
    playerIndices: number | readonly number[],
    keepOut: readonly KeepOutZone[] = [],
  ) {
    this.root.name = 'children_root';
    this.track = track;
    this.rigs = rigs;
    this.lookouts = lookouts;
    this.keepOut = keepOut;
    this.playerIndices =
      typeof playerIndices === 'number' ? [playerIndices] : playerIndices;
    this.isDecided = lookouts.map(() => false);

    // The nearer hand has the toy in front
    const boy = new Child(BOY);
    const girl = new Child(GIRL);
    this.watchers = [
      {
        child: boy,
        arms: [boy.left, boy.right],
        side: -1,
        lookout: null,
        presence: 1,
      },
      {
        child: girl,
        arms: [girl.right, girl.left],
        side: 1,
        lookout: null,
        presence: 1,
      },
    ];
    this.firstSlot = Math.max(0, rigs.length - SERVED_TOYS);
    this.helpers = rigs.slice(0, this.firstSlot).map((_, slot) => {
      const child = new Child(FRIENDS[(slot + 4) % FRIENDS.length]);
      const isLeft = slot % 2 === 0;
      return {
        child,
        arm: isLeft ? child.right : child.left,
        free: isLeft ? child.left : child.right,
        side: isLeft ? -1 : 1,
        slot,
      };
    });
    this.rescuers = rigs.map((_, i) => new Rescuer(i, track, keepOut));
    const helpers = this.helpers.map(({ child }) => child);
    for (const { mesh } of [boy, girl, ...helpers, ...this.rescuers]) {
      this.root.add(mesh);
    }

    // The sun comes from +X, so this is the side with the light on the faces
    const line = track.samples[0];
    const { showFront, showRight, showSpot } = this;
    showFront.set(line.dirX, 0, line.dirZ);
    if (showFront.x < 0) showFront.negate();
    showRight.crossVectors(WORLD_UP, showFront);
    showSpot.set(line.x, line.y + SHOW_HEIGHT, line.z);
    this.portrait = {
      eye: showSpot.clone().addScaledVector(showFront, 7),
      target: showSpot.clone(),
    };
    this.portrait.eye.y += 2.2;
    this.portrait.target.y += 1.6;
    this.reset();
  }

  /** The toy on the palm, null unless the menu is open. */
  get shownToy(): THREE.Group | null {
    return this.shown?.root ?? null;
  }

  /** Back to the grid before a new race. */
  reset(): void {
    this.shown = null;
    this.shownPlayer = 1;
    this.isAtStart = true;
    this.isDecided.fill(false);
    this.watchers.forEach((watcher, i) => {
      // In the middle between the two toys on this side of the grid
      const slot = this.firstSlot + i + 1;
      this.kneelAtStart(watcher, GRID_START + slot * GRID_STEP);
      watcher.lookout = null;
      watcher.presence = 1;
    });
    for (const helper of this.helpers) {
      const toy = GRID_START + helper.slot * GRID_STEP;
      this.kneelAtStart(helper, toy - HELPER_AHEAD);
      // Too far in front of the player for its cost
      helper.child.mesh.castShadow = false;
    }
    for (const rescuer of this.rescuers) {
      rescuer.reset();
    }
    for (const rig of this.rigs) {
      rig.windUp = 0;
    }
  }

  private isClearForKneeling(
    x: number,
    y: number,
    z: number,
    faceX: number,
    faceZ: number,
  ): boolean {
    const { samples, roadHalfWidth } = this.track;
    const hipMin = roadHalfWidth + 6.8;
    const kneeMin = roadHalfWidth + 2.0;
    const kneeX = x + faceX * 5.2;
    const kneeZ = z + faceZ * 5.2;
    for (let i = 0; i < samples.length; i += 1) {
      const sample = samples[i];
      if (!sample.hasRoad || Math.abs(y - sample.y) >= 10) continue;
      if (Math.hypot(x - sample.x, z - sample.z) < hipMin) return false;
      if (Math.hypot(kneeX - sample.x, kneeZ - sample.z) < kneeMin)
        return false;
    }
    for (let i = 0; i < this.keepOut.length; i += 1) {
      const zone = this.keepOut[i];
      if (
        x > zone.x[0] - 1.5 &&
        x < zone.x[1] + 1.5 &&
        z > zone.z[0] - 1.5 &&
        z < zone.z[1] + 1.5
      ) {
        return false;
      }
    }
    return true;
  }

  private kneelAtStart(
    { child, side }: Pick<Watcher, 'child' | 'side'>,
    behind: number,
  ): void {
    const line = this.track.samples[0];
    const faceX = line.dirZ * side;
    const faceZ = -line.dirX * side;
    const rightX = -line.dirZ;
    const rightZ = line.dirX;

    const base = offsetFromCentre(line, side * START_LATERAL);
    let chosenX = base.x - line.dirX * behind;
    let chosenZ = base.z - line.dirZ * behind;
    const baseY = base.y;

    if (!this.isClearForKneeling(chosenX, baseY, chosenZ, faceX, faceZ)) {
      const dBehinds = [0, -2, -4, -6, 2, 4, -8, 6];
      const dLats = [0, 1.5, 3.0, 4.5, -1.0];
      let bestCost = Number.POSITIVE_INFINITY;
      for (const db of dBehinds) {
        for (const dl of dLats) {
          const cx = chosenX - line.dirX * db + rightX * side * dl;
          const cz = chosenZ - line.dirZ * db + rightZ * side * dl;
          if (!this.isClearForKneeling(cx, baseY, cz, faceX, faceZ)) continue;
          const cost = Math.abs(db) + Math.abs(dl) * 1.4;
          if (cost < bestCost) {
            bestCost = cost;
            chosenX = cx;
            chosenZ = cz;
          }
        }
      }
    }

    child.mesh.position.set(chosenX, baseY, chosenZ);
    child.mesh.rotation.y = Math.atan2(-faceX, -faceZ);
    child.mesh.visible = true;
    child.mesh.castShadow = true;
    child.surprise = 0;
    child.setPosture(KNEELING);
  }

  /** Call when the toys are already where they should be drawn. */
  update(snapshot: WorldSnapshot, dt: number): void {
    const { race, cars } = snapshot;
    this.time += dt;
    if (race.countdownTicks > 0 || race.timeMs < CHEER_MS) {
      for (const watcher of this.watchers) {
        this.playStart(watcher, snapshot, dt);
      }
      for (const helper of this.helpers) {
        this.helpAtStart(helper, snapshot, dt);
      }
    } else {
      if (this.isAtStart) this.leaveStart();
      this.watchRace(snapshot, dt);
    }
    for (let i = 0; i < this.rescuers.length; i += 1) {
      const carryKind = race.countdownTicks === 0 ? cars[i].carryKind : 'none';
      this.rescuers[i].update(this.rigs[i], carryKind, dt);
    }
  }

  // --- The menu --------------------------------------------------------------

  /** The girl shows Player 1's toy, the boy shows Player 2's — one at a time. */
  present(
    car: CarSnapshot,
    dt: number,
    shownIndex = this.playerIndices[0],
    shownPlayer: 1 | 2 = 1,
  ): void {
    this.time += dt;
    const [boy, girl] = this.watchers;
    const rig = this.rigs[shownIndex];
    if (!this.shown) {
      this.showPresenter(shownPlayer, rig);
      this.showLift = 0;
      this.showLiftSpeed = 0;
    }

    // Another toy or presenter enters only after the previous one dips away
    const goal = this.shown === rig && this.shownPlayer === shownPlayer ? 1 : 0;
    this.showLiftSpeed +=
      ((goal - this.showLift) * SHOW_STIFFNESS -
        this.showLiftSpeed * SHOW_DAMPING) *
      dt;
    this.showLift += this.showLiftSpeed * dt;
    if (goal === 0 && this.showLift < 0.05) {
      this.showPresenter(shownPlayer, rig);
    }

    const isGirl = this.shownPlayer === 1;
    const presenter = isGirl ? girl.child : boy.child;
    const holdArm = isGirl ? presenter.left : presenter.right;
    const freeArm = isGirl ? presenter.right : presenter.left;

    presenter.joy = 0.8;
    presenter.surprise *= Math.exp(-SURPRISE_RATE * 0.4 * dt);
    this.watchToy(presenter, shownIndex, dt);

    const { wrist, fingers, back, showFront, showRight, showSpot } = this;
    const breath = Math.sin(this.time * 1.9 + presenter.phase) * 0.1;
    this.showTime += dt;
    wrist.copy(showSpot);
    wrist.y -= SHOW_DROP * (1 - this.showLift) - breath;
    this.shown?.show(
      wrist,
      Math.atan2(-showFront.x, -showFront.z) +
        (isGirl ? SHOW_ANGLE : -SHOW_ANGLE) -
        SHOW_TURN * Math.sin(this.showTime * 0.7),
      this.showTime * SHOW_SPEED,
      car,
      dt,
    );

    fingers
      .copy(showFront)
      .addScaledVector(showRight, isGirl ? 0.22 : -0.22)
      .normalize();
    wrist.addScaledVector(fingers, -PALM_REACH).y -= PALM_THICKNESS;
    back.copy(WORLD_UP).negate();
    holdArm.elbowHint.set(isGirl ? -0.62 : 0.62, -0.88, 0.42);
    holdArm.bendFingers(FLAT_HAND);
    this.placeHand(presenter, holdArm, 1);
    holdArm.solve();

    this.rest(presenter, freeArm, ON_THE_KNEE);
    this.placeHand(presenter, freeArm, 1);
    freeArm.solve();
  }

  private showPresenter(player: 1 | 2, rig: CarVisualRig): void {
    const [boy, girl] = this.watchers;
    this.shownPlayer = player;
    for (const { child } of this.helpers) {
      child.mesh.visible = false;
    }
    if (player === 1) {
      boy.child.mesh.visible = false;
      girl.child.mesh.visible = true;
      this.gather(girl.child, -14.8, -3.2, SHOWING, 0.06);
    } else {
      girl.child.mesh.visible = false;
      boy.child.mesh.visible = true;
      this.gather(boy.child, -14.8, 3.2, SHOWING, -0.06);
    }
    this.takeToy(rig);
  }

  /** Children take their places in the picture. */
  private gather(
    child: Child,
    ahead: number,
    right: number,
    posture: Posture,
    turn: number,
  ): void {
    const { showFront, showRight, gaze } = this;
    child.mesh.position
      .copy(this.showSpot)
      .addScaledVector(showFront, ahead)
      .addScaledVector(showRight, right).y -= SHOW_HEIGHT;
    gaze.copy(showFront).addScaledVector(showRight, turn);
    child.mesh.rotation.y = Math.atan2(-gaze.x, -gaze.z);
    child.setPosture(posture);
    for (const arm of [child.left, child.right]) {
      const side = arm === child.left ? -1 : 1;
      arm.wrist.copy(arm.shoulder);
      arm.wrist.x += side * 2;
      arm.wrist.y -= 13;
      arm.turn.identity();
      arm.elbowHint.copy(ELBOW_BACK);
      arm.bendFingers(OPEN_HAND);
      arm.solve();
    }
  }

  private takeToy(rig: CarVisualRig): void {
    this.shown = rig;
    this.showTime = 0;
    for (const { child } of this.watchers) {
      child.surprise = 1;
    }
  }

  // --- The start -------------------------------------------------------------

  private playStart(
    watcher: Watcher,
    snapshot: WorldSnapshot,
    dt: number,
  ): void {
    const { child, arms, side } = watcher;
    const isRacing = snapshot.race.countdownTicks === 0;
    // The grid alternates between the left and the right side
    const first = this.firstSlot + (side < 0 ? 0 : 1);
    for (let row = 0; row < arms.length; row += 1) {
      const slot = first + row * 2;
      if (slot < this.rigs.length) {
        this.start(child, arms[row], side, slot, snapshot, dt);
      }
    }
    child.setPosture(isRacing ? CHEERING : KNEELING);
    child.joy = isRacing ? 1 : 0.45;
    this.watchToy(child, isRacing ? this.playerIndices[0] : first, dt);
  }

  /** A helper has only one toy to take care of. */
  private helpAtStart(
    { child, arm, free, side, slot }: Helper,
    snapshot: WorldSnapshot,
    dt: number,
  ): void {
    const isRacing = snapshot.race.countdownTicks === 0;
    child.setPosture(isRacing ? CHEERING : KNEELING);
    child.joy = isRacing ? 1 : 0.6;
    this.start(child, arm, side, slot, snapshot, dt);
    if (isRacing) {
      this.cheer(child, free, dt);
    } else {
      this.rest(child, free, ON_THE_KNEE);
      this.placeHand(child, free, 1);
    }
    free.solve();
    this.watchToy(child, isRacing ? this.playerIndices[0] : slot, dt);
  }

  /** What one hand does with one toy. */
  private start(
    child: Child,
    arm: Arm,
    side: number,
    slot: number,
    { race, cars }: WorldSnapshot,
    dt: number,
  ): void {
    const rig = this.rigs[slot];
    const armSide = arm === child.left ? -1 : 1;
    arm.elbowHint.set(armSide * 0.55, 0.22, 0.82);
    if (race.countdownTicks === 0) {
      this.cheer(child, arm, dt);
    } else if (cars[slot].isHeld) {
      this.holdToy(child, arm, rig, side);
    } else {
      this.windUp(child, arm, rig, side, race.countdownTicks, dt);
    }
    arm.solve();
  }

  /** The palm is on the roof, the fingers reach over the far side. */
  private holdToy(
    child: Child,
    arm: Arm,
    rig: CarVisualRig,
    side: number,
  ): void {
    this.readFrame(rig);
    this.wrist
      .copy(rig.root.position)
      .addScaledVector(this.up, rig.gripHeight + 0.6)
      .addScaledVector(this.right, side * 1.35);
    this.fingers
      .copy(this.right)
      .multiplyScalar(-side)
      .addScaledVector(this.up, -0.12);
    this.back.copy(this.up);
    this.placeHand(child, arm, 1);
    arm.bendFingers(HOLDING_HAND);
  }

  /** Turn of the wrist (key), flick (switch), tap (steam) or stroke (pet). */
  private windUp(
    child: Child,
    arm: Arm,
    rig: CarVisualRig,
    side: number,
    countdownTicks: number,
    dt: number,
  ): void {
    const turn = TURNS - Math.ceil(countdownTicks / TURN_TICKS);
    const played = 1 - ((countdownTicks - 1) % TURN_TICKS) / TURN_TICKS;
    const turning =
      turn < 0 ? 0 : THREE.MathUtils.smoothstep(played, 0.05, 0.5);
    const returning =
      turn < 0 ? 0 : THREE.MathUtils.smoothstep(played, 0.58, 0.95);

    this.readFrame(rig);
    const { reach, back } = this;
    reach
      .copy(this.forward)
      .multiplyScalar(0.55)
      .addScaledVector(this.up, -0.62)
      .addScaledVector(this.right, -side * 0.6)
      .normalize();

    if (rig.starterKind === 'switch') {
      rig.windUp = turn >= 2 ? 1 : 0;
      const tapLift = turn >= 2 ? 0.28 : Math.sin(played * Math.PI) * 0.22;
      rig.starter
        .getWorldPosition(this.wrist)
        .addScaledVector(this.forward, -0.5)
        .addScaledVector(this.up, tapLift)
        .addScaledVector(reach, -PINCH_REACH * 0.92);
      back.copy(this.up).projectOnPlane(reach).normalize();
      this.fingers
        .copy(reach)
        .multiplyScalar(Math.cos(PINCH_ANGLE))
        .addScaledVector(back, Math.sin(PINCH_ANGLE));
      this.placeHand(child, arm, approach(HAND_RATE, dt));
      arm.bendFingers(POINTING_HAND);
      return;
    }

    if (rig.starterKind === 'steam') {
      rig.windUp = Math.max(0, turn + turning);
      const pat = Math.sin(played * Math.PI) * 0.45;
      rig.starter
        .getWorldPosition(this.wrist)
        .addScaledVector(this.up, 2.2 + pat)
        .addScaledVector(this.right, side * 0.8);
      this.fingers
        .copy(this.up)
        .multiplyScalar(-0.7)
        .addScaledVector(this.right, -side * 0.5);
      back.copy(this.up);
      this.placeHand(child, arm, approach(HAND_RATE, dt));
      arm.bendFingers(PETTING_HAND);
      return;
    }

    if (rig.starterKind === 'pet') {
      // From the shoulders to the tail and back above the fur
      rig.windUp = Math.max(0, turn + turning);
      const stroke = turning - returning;
      rig.starter
        .getWorldPosition(this.wrist)
        .addScaledVector(this.forward, 1.1 - stroke * 1.1)
        .addScaledVector(this.up, 0.75 + 0.6 * returning * (1 - returning) * 4)
        .addScaledVector(this.right, side * 2.5);
      this.fingers
        .copy(this.right)
        .multiplyScalar(-side)
        .addScaledVector(this.up, -0.2);
      back.copy(this.up);
      this.placeHand(child, arm, approach(HAND_RATE, dt));
      arm.bendFingers(PETTING_HAND);
      return;
    }

    rig.windUp = 2 * WRIST_TURN * (Math.max(0, turn) + turning);
    const isLoose = returning > 0 && returning < 1;
    const releasePull = isLoose ? Math.sin(returning * Math.PI) * 0.55 : 0;
    // From behind, above and the side, so that players see their toy
    rig.starter
      .getWorldPosition(this.wrist)
      .addScaledVector(this.forward, -0.45)
      .addScaledVector(reach, -(PINCH_REACH + releasePull));
    // The hand turns around the line from the wrist to what the fingers pinch
    back
      .copy(this.up)
      .projectOnPlane(reach)
      .normalize()
      .applyAxisAngle(
        this.forward,
        -WRIST_TURN * (2 * (turning - returning) - 1),
      )
      .projectOnPlane(reach)
      .normalize();
    this.fingers
      .copy(reach)
      .multiplyScalar(Math.cos(PINCH_ANGLE))
      .addScaledVector(back, Math.sin(PINCH_ANGLE));
    this.placeHand(child, arm, approach(HAND_RATE, dt));
    arm.bendFingers(isLoose ? RELEASE_HAND : PINCHING_HAND);
  }

  private cheer(child: Child, arm: Arm, dt: number): void {
    this.raiseHand(child, arm);
    this.placeHand(child, arm, approach(CHEER_RATE, dt));
  }

  // --- The race --------------------------------------------------------------

  private leaveStart(): void {
    this.isAtStart = false;
    for (const watcher of this.watchers) {
      watcher.presence = 0;
      watcher.child.mesh.visible = false;
      // Hands on the toys need a shadow, heads far from the road do not
      watcher.child.mesh.castShadow = false;
    }
    for (const { child } of this.helpers) {
      child.mesh.visible = false;
    }
  }

  private watchRace({ cars }: WorldSnapshot, dt: number): void {
    const { length } = this.track;
    for (let i = 0; i < this.lookouts.length; i += 1) {
      const lookout = this.lookouts[i];
      const isAnyOpen = this.playerIndices.some((index) => {
        const { progress } = cars[index];
        return this.isOpen(lookout, ((progress % length) + length) % length);
      });
      if (!isAnyOpen) {
        this.isDecided[i] = false;
      } else if (!this.isDecided[i]) {
        this.isDecided[i] = true;
        if (this.prng.next() < LOOKOUT_CHANCE) this.sendTo(lookout);
      }
    }

    const focusIndex = this.playerIndices[0];
    const focusCar = cars[focusIndex];
    const isFlying = !focusCar.isGrounded || focusCar.isHeld;
    for (const watcher of this.watchers) {
      const { lookout, child, arms } = watcher;
      if (!lookout) continue;
      const watcherIndex =
        this.playerIndices.find((index) => {
          const { progress } = cars[index];
          return this.isOpen(lookout, ((progress % length) + length) % length);
        }) ?? focusIndex;
      const isOpenLookout = this.playerIndices.some((index) => {
        const { progress } = cars[index];
        return this.isOpen(lookout, ((progress % length) + length) % length);
      });
      const { y = 0, cover = 0 } = lookout;
      watcher.presence +=
        ((isOpenLookout ? 1 : 0) - watcher.presence) *
        approach(isOpenLookout ? SHOW_RATE : HIDE_RATE, dt);
      if (!isOpenLookout && (cover === 0 || watcher.presence < 0.02)) {
        watcher.lookout = null;
        child.mesh.visible = false;
        continue;
      }
      child.mesh.position.y = y - cover * (1 - watcher.presence);
      child.joy = 0.8;
      child.surprise +=
        ((isFlying ? 1 : 0) - child.surprise) * approach(SURPRISE_RATE, dt);
      for (const arm of arms) {
        this.rest(child, arm, lookout);
        this.placeHand(child, arm, 1);
        arm.solve();
      }
      this.watchToy(child, watcherIndex, dt);
    }
  }

  private isOpen({ from, to }: Lookout, distance: number): boolean {
    return from < to
      ? distance >= from && distance < to
      : distance >= from || distance < to;
  }

  /** Whoever is free goes to the lookout. */
  private sendTo(lookout: Lookout): void {
    const first = this.prng.next() < 0.5 ? 0 : 1;
    let watcher = this.watchers[first];
    if (watcher.lookout) watcher = this.watchers[1 - first];
    if (watcher.lookout) return;

    const { x, y = 0, z, faces, cover = 0 } = lookout;
    const { child } = watcher;
    watcher.lookout = lookout;
    watcher.presence = cover > 0 ? 0 : 1;
    child.mesh.position.set(x, y - cover, z);
    child.mesh.rotation.y = Math.atan2(x - faces[0], z - faces[1]);
    child.mesh.visible = true;
    child.setPosture(POSTURES[lookout.posture]);
  }

  /** Where the hands are while the child only watches. */
  private rest(
    child: Child,
    arm: Arm,
    { hands, edge }: Pick<Lookout, 'hands' | 'edge'>,
  ): void {
    if (hands === 'wave') {
      this.raiseHand(child, arm);
      return;
    }
    const { wrist, fingers, back } = this;
    const side = arm === child.left ? -1 : 1;
    const { quaternion } = child.mesh;
    if (hands === 'chin') {
      // The elbows are on the floor
      arm.elbowHint.set(side * 0.6, -1, -0.2);
      wrist.copy(arm.shoulder);
      wrist.set(side * 2.6, wrist.y + 1.4, wrist.z - 5.2);
      fingers.set(side * 0.35, 1, 0.3).applyQuaternion(quaternion);
      back.set(side * 0.4, -0.2, -1).applyQuaternion(quaternion);
      arm.bendFingers(OPEN_HAND);
    } else {
      const [height, distance] = edge ?? [10, 6];
      arm.elbowHint.set(side * 0.7, -0.6, 0.5);
      if (hands === 'edge') {
        wrist.set(side * 5, height + 0.7, 0.6 - distance);
        fingers.set(-side * 0.25, -0.12, -1).applyQuaternion(quaternion);
        back.copy(WORLD_UP);
        arm.bendFingers(OPEN_HAND);
      } else {
        wrist.set(side * 6.2, height, 0.75 - distance);
        fingers.set(side * 0.3, 1, 0).applyQuaternion(quaternion);
        back.set(0, 0, 1).applyQuaternion(quaternion);
        arm.bendFingers(FLAT_HAND);
      }
    }
    child.mesh.localToWorld(wrist);
  }

  // --- Hands -----------------------------------------------------------------

  private raiseHand(child: Child, arm: Arm): void {
    const side = arm === child.left ? -1 : 1;
    arm.elbowHint.copy(ELBOW_BACK);
    const wave = Math.sin(
      this.time * (14.5 + (child.phase % 3.5)) + child.phase + side * 0.6,
    );
    const { quaternion } = child.mesh;
    this.wrist.copy(arm.shoulder);
    this.wrist.x += side * (3 + wave * 0.5);
    this.wrist.y += 9 + wave * 1.3;
    this.wrist.z -= 2;
    child.mesh.localToWorld(this.wrist);
    this.fingers.set(side * 0.25, 1, 0).applyQuaternion(quaternion);
    this.back.set(0, 0, 1).applyQuaternion(quaternion);
    arm.bendFingers(OPEN_HAND);
  }

  private readFrame({ forward, up }: CarVisualRig): void {
    this.forward.copy(forward);
    this.up.copy(up);
    this.right.crossVectors(forward, up);
  }

  /** Moves the hand by `part` of its way to the pose in wrist, fingers and back. */
  private placeHand({ mesh }: Child, arm: Arm, part: number): void {
    this.fingers.normalize().negate();
    this.axisX.crossVectors(this.fingers, this.back).normalize();
    this.back.crossVectors(this.axisX, this.fingers);
    this.basis.makeBasis(this.axisX, this.fingers, this.back);
    this.turn
      .setFromRotationMatrix(this.basis)
      .premultiply(this.unturn.copy(mesh.quaternion).invert());
    mesh.updateMatrixWorld();
    arm.wrist.lerp(mesh.worldToLocal(this.wrist), part);
    arm.turn.slerp(this.turn, part);
  }

  private watchToy(child: Child, index: number, dt: number): void {
    this.gaze.copy(this.rigs[index].root.position).y += 0.8;
    child.watch(this.gaze, dt);
  }

  dispose(): void {
    for (const { child } of [...this.watchers, ...this.helpers]) {
      child.dispose();
    }
    for (const rescuer of this.rescuers) {
      rescuer.dispose();
    }
  }
}
