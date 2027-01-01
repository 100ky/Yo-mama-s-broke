import * as THREE from 'three';
import type { Track } from '../../sim/track';
import type { CarryKind } from '../../sim/types';
import type { CarVisualRig } from '../CarVisualRig';
import type { KeepOutZone } from '../rooms/Room';
import {
  HOLDING_HAND,
  OPEN_HAND,
  PETTING_HAND,
  PINCHING_HAND,
  POINTING_HAND,
} from './Arm';
import { Child, LEG_LENGTH, SHOULDER_X } from './Child';
import type { ChildLook } from './head';

/** Friends who came to play; everybody looks after one toy. */
export const FRIENDS: readonly ChildLook[] = [
  {
    skin: 0xf3c19c,
    hair: 0xd9a94e,
    eyes: 0x4f86b5,
    shirt: [0x3f7486, 0xeadbb4, 0x3f7486, 0x3f7486, 0x3f7486],
    bottoms: 0x6e4a32,
    hairstyle: 'mop',
    hasFreckles: false,
  },
  {
    skin: 0xf0b48c,
    hair: 0xb4562a,
    eyes: 0x4f8f5a,
    shirt: [0x5b8e4c, 0x5b8e4c, 0xeadbb4, 0x5b8e4c, 0x5b8e4c],
    bottoms: 0x3a4a66,
    hairstyle: 'pigtails',
    hasFreckles: true,
  },
  {
    skin: 0x9a6442,
    hair: 0x2a1c16,
    eyes: 0x7a4a28,
    shirt: [0xe0a72f, 0xc2382b, 0xe0a72f, 0xc2382b, 0xe0a72f],
    bottoms: 0x3f5a6e,
    hairstyle: 'mop',
    hasFreckles: false,
  },
  {
    skin: 0xf3c19c,
    hair: 0xcf9f52,
    eyes: 0x4f86b5,
    shirt: [0xb84a5a, 0xeadbb4, 0xb84a5a, 0xeadbb4, 0xb84a5a],
    bottoms: 0x35506b,
    hairstyle: 'pigtails',
    hasFreckles: false,
  },
  {
    skin: 0xefc394,
    hair: 0x241a17,
    eyes: 0x4a2f1e,
    shirt: [0x35506b, 0x35506b, 0xe0a72f, 0x35506b, 0x35506b],
    bottoms: 0x7a5a3c,
    hairstyle: 'mop',
    hasFreckles: false,
  },
  {
    skin: 0xc48a5e,
    hair: 0x4a2a1a,
    eyes: 0x5a3a22,
    shirt: [0x7a9e8a, 0xeadbb4, 0x7a9e8a, 0x7a9e8a, 0xeadbb4],
    bottoms: 0x6b3a4a,
    hairstyle: 'pigtails',
    hasFreckles: true,
  },
];

/** The child comes quickly and leaves without hurry [1/s]. */
const COME_RATE = 13;
const LEAVE_RATE = 4;
/** How far aside it comes from [m]. */
const RUN = 18;
const LEGACY_RUN = 26;
/** Distance of the body from the toy, and of the shoulder above the hand [m]. */
const BODY_ASIDE = 9.5;
const MIN_TRACK_ASIDE = 10.5;
const ROAD_CLEARANCE_MARGIN = 6.4;
const KEEP_OUT_MARGIN = 1.0;
const SHOULDER_ABOVE = 9;
const SHOULDER_Y = 10.4;
/** Safely inside Arm.ts MAX_REACH (14.925) so the forearm never detaches. */
const ARM_SAFE_REACH = 14.6;
const WRIST_BACK = 1.35;
/** From the hips to the shoulders of a child that bends over the toy [m]. */
const BACK = 9.7;
const LEAN = 0.36;
const MAX_LEAN = 0.68;
const BODY_TURN = 0.28;
/** The lowest squat [m]. */
const MIN_HIPS = 5.5;
const CANDIDATE_ANGLES = 24;

/** Child that runs up to a fallen toy and puts it back on the track. */
export class Rescuer {
  private readonly child: Child;
  private readonly track?: Track;
  private readonly keepOut: readonly KeepOutZone[];
  /** 0 out of sight, 1 at the toy. */
  private presence = 0;
  private wasHeld = false;
  /** 1 if the right hand reaches for the toy, -1 for the left one. */
  private hand = 1;
  private hasStand = false;
  private retreatLimit = RUN;
  private activeKind: Exclude<CarryKind, 'none'> = 'fall';
  private holdTime = 0;
  /** Where the toy was let go. */
  private readonly anchor = new THREE.Vector3();
  /** Temporary target for the second (repairing) hand. */
  private readonly fixTarget = new THREE.Vector3();
  private readonly fixDelta = new THREE.Vector3();
  /** Floor spot where the child stands when rescuing. */
  private readonly standPos = new THREE.Vector3();
  private readonly targetStand = new THREE.Vector3();
  /** Preferred direction from the anchor toward the child. */
  private readonly preferred = new THREE.Vector3(1, 0, 0);
  /** From the toy to the child, level. */
  private readonly aside = new THREE.Vector3(1, 0, 0);
  private readonly along = new THREE.Vector3();
  private readonly gaze = new THREE.Vector3();
  private readonly axisX = new THREE.Vector3();
  private readonly axisY = new THREE.Vector3();
  private readonly axisZ = new THREE.Vector3();
  private readonly basis = new THREE.Matrix4();
  private readonly unturn = new THREE.Quaternion();
  private readonly posture = { hips: 0, lean: LEAN, thighs: 0, knees: 0 };

  constructor(
    index: number,
    track?: Track,
    keepOut: readonly KeepOutZone[] = [],
  ) {
    this.child = new Child(FRIENDS[index % FRIENDS.length]);
    this.track = track;
    this.keepOut = keepOut;
    this.child.joy = 0.75;
    this.mesh.name = 'rescuer';
    this.mesh.castShadow = false;
    this.mesh.visible = false;
  }

  get mesh(): THREE.SkinnedMesh {
    return this.child.mesh;
  }

  reset(): void {
    this.presence = 0;
    this.wasHeld = false;
    this.hasStand = false;
    this.retreatLimit = RUN;
    this.activeKind = 'fall';
    this.holdTime = 0;
    this.mesh.visible = false;
  }

  update(rig: CarVisualRig, hold: boolean | CarryKind, dt: number): void {
    const kind: CarryKind =
      typeof hold === 'boolean' ? (hold ? 'fall' : 'none') : hold;
    const isHeld = kind !== 'none';
    if (isHeld) {
      this.activeKind = kind;
    }
    const isNudge = this.activeKind === 'nudge';
    const rate = isHeld
      ? COME_RATE * (isNudge ? 1.9 : 1)
      : LEAVE_RATE * (isNudge ? 1.8 : 1);
    this.presence +=
      ((isHeld ? 1 : 0) - this.presence) * (1 - Math.exp(-rate * dt));
    this.mesh.visible = this.presence > 0.03;
    const started = isHeld && !this.wasHeld;
    if (started) {
      this.holdTime = 0;
      if (!this.track) this.chooseSide(rig);
    } else if (isHeld) {
      this.holdTime += dt;
    }
    this.wasHeld = isHeld;
    if (!this.mesh.visible) return;

    const { anchor, aside, along, child, mesh, posture } = this;
    if (isHeld) {
      anchor.copy(rig.root.position);
      anchor.y += rig.gripHeight + (isNudge ? 0.4 : 1.15);
    }

    let retreat: number;
    let bodyTurn = 0;
    if (this.track) {
      if (started || !this.hasStand) {
        this.pickPreferredSide(rig, anchor.x, anchor.z);
        this.findBestStand(anchor.x, anchor.y, anchor.z);
        this.standPos.copy(this.targetStand);
        this.hasStand = true;
      } else if (isHeld) {
        this.findBestStand(anchor.x, anchor.y, anchor.z);
        const minRoad = this.track.roadHalfWidth + ROAD_CLEARANCE_MARGIN;
        const step = 1 - Math.exp(-8 * dt);
        const nextX =
          this.standPos.x + (this.targetStand.x - this.standPos.x) * step;
        const nextZ =
          this.standPos.z + (this.targetStand.z - this.standPos.z) * step;
        if (
          this.minRoadDistance(nextX, nextZ) >= minRoad &&
          this.keepOutDepth(nextX, nextZ) === 0
        ) {
          this.standPos.set(nextX, 0, nextZ);
        } else if (
          this.minRoadDistance(this.targetStand.x, this.targetStand.z) >=
            minRoad &&
          this.keepOutDepth(this.targetStand.x, this.targetStand.z) === 0
        ) {
          this.standPos.copy(this.targetStand);
        }
      }

      const dx = this.standPos.x - anchor.x;
      const dz = this.standPos.z - anchor.z;
      const standDist = Math.hypot(dx, dz) || 1;
      aside.set(dx / standDist, 0, dz / standDist);
      posture.hips = THREE.MathUtils.clamp(
        anchor.y + SHOULDER_ABOVE - BACK,
        MIN_HIPS,
        LEG_LENGTH,
      );
      posture.lean = THREE.MathUtils.clamp(
        LEAN + Math.max(0, standDist - 10) * 0.045,
        LEAN,
        MAX_LEAN,
      );
      posture.thighs = Math.acos(posture.hips / LEG_LENGTH);
      posture.knees = -2 * posture.thighs;
      child.setPosture(posture);

      retreat = this.retreatLimit * (1 - this.presence);
      bodyTurn = this.hand * BODY_TURN;
      mesh.position.set(
        this.standPos.x + aside.x * retreat,
        0,
        this.standPos.z + aside.z * retreat,
      );
    } else {
      posture.hips = THREE.MathUtils.clamp(
        anchor.y + SHOULDER_ABOVE - BACK,
        MIN_HIPS,
        LEG_LENGTH,
      );
      posture.lean = LEAN;
      // The feet stay under the hips
      posture.thighs = Math.acos(posture.hips / LEG_LENGTH);
      posture.knees = -2 * posture.thighs;
      child.setPosture(posture);

      retreat = LEGACY_RUN * (1 - this.presence);
      mesh.position
        .copy(anchor)
        .addScaledVector(aside, BODY_ASIDE + retreat)
        .addScaledVector(along, SHOULDER_X).y = 0;
    }

    const { hand } = this;
    mesh.rotation.y = Math.atan2(aside.x, aside.z) + bodyTurn;
    mesh.updateMatrixWorld();
    this.unturn.copy(mesh.quaternion).invert();

    const [arm, other] =
      hand > 0 ? [child.right, child.left] : [child.left, child.right];
    // Fingers across the toy, the palm down
    this.axisY.copy(aside);
    this.axisY.y = 0.28;
    this.axisY.normalize();
    this.axisX.set(0, 1, 0).cross(this.axisY).negate().normalize();
    this.axisZ.crossVectors(this.axisX, this.axisY);
    this.basis.makeBasis(this.axisX, this.axisY, this.axisZ);
    arm.turn.setFromRotationMatrix(this.basis).premultiply(this.unturn);
    arm.wrist.copy(anchor).addScaledVector(aside, WRIST_BACK + retreat);
    if (isNudge && isHeld) {
      const flick = Math.sin(Math.min(1, this.holdTime / 0.35) * Math.PI);
      arm.wrist.addScaledVector(rig.forward, flick * 0.9);
      arm.wrist.y -= 0.45;
    }
    mesh.worldToLocal(arm.wrist);
    arm.elbowHint.set(hand * 0.8, 0.2, 0.6);
    arm.bendFingers(
      isNudge && isHeld ? POINTING_HAND : isHeld ? HOLDING_HAND : OPEN_HAND,
    );
    arm.solve();

    const isRepairing =
      isHeld &&
      this.activeKind === 'repair' &&
      this.holdTime >= 0.2 &&
      this.holdTime <= 1.2;
    if (isRepairing) {
      const fixT = (this.holdTime - 0.2) / 1.0;
      if (rig.starter) {
        rig.starter.getWorldPosition(this.fixTarget);
      } else {
        this.fixTarget.copy(rig.root.position);
        this.fixTarget.y += rig.gripHeight;
      }
      if (rig.starterKind === 'key') {
        rig.windUp += dt * 9;
        other.bendFingers(PINCHING_HAND);
        this.fixTarget.y += 0.25 + Math.sin(fixT * Math.PI * 4) * 0.15;
      } else if (rig.starterKind === 'switch') {
        other.bendFingers(POINTING_HAND);
        this.fixTarget.y += Math.sin(fixT * Math.PI * 2) * 0.35;
      } else if (rig.starterKind === 'steam') {
        other.bendFingers(PETTING_HAND);
        this.fixTarget.y += 1.4 + Math.abs(Math.sin(fixT * Math.PI * 3)) * 0.45;
      } else {
        other.bendFingers(PETTING_HAND);
        this.fixTarget.addScaledVector(
          rig.forward,
          Math.sin(fixT * Math.PI * 4) * 0.65,
        );
        this.fixTarget.y += 0.55;
      }
      other.wrist.copy(this.fixTarget);
      mesh.worldToLocal(other.wrist);
      this.fixDelta.subVectors(other.wrist, other.shoulder);
      const fixDist = this.fixDelta.length();
      if (fixDist > ARM_SAFE_REACH) {
        other.wrist
          .copy(other.shoulder)
          .addScaledVector(this.fixDelta, ARM_SAFE_REACH / fixDist);
      }
      other.turn.copy(arm.turn);
      if (rig.starterKind === 'key') {
        other.turn.multiply(
          this.unturn.setFromAxisAngle(
            this.axisZ.set(0, 0, 1),
            Math.sin(fixT * Math.PI * 4) * 0.55,
          ),
        );
      }
      other.elbowHint.set(-hand * 0.7, 0.25, 0.6);
      other.solve();
    } else {
      other.wrist.copy(other.shoulder);
      other.wrist.x -= hand * 1.5;
      other.wrist.y -= 12.5;
      other.wrist.z -= 3;
      other.turn.identity();
      other.elbowHint.set(-hand * 0.5, 0, 1);
      other.bendFingers(OPEN_HAND);
      other.solve();
    }

    this.gaze.copy(rig.root.position);
    child.watch(this.gaze, dt);
  }

  /** Maximum horizontal stand distance from the anchor where the reaching arm stays attached. */
  private computeReachLimit(anchorY: number): number {
    const hips = THREE.MathUtils.clamp(
      anchorY + SHOULDER_ABOVE - BACK,
      MIN_HIPS,
      LEG_LENGTH,
    );
    const shoulderY = hips + SHOULDER_Y * Math.cos(MAX_LEAN);
    const shoulderFwd = SHOULDER_Y * Math.sin(MAX_LEAN);
    const sinTurn = Math.sin(BODY_TURN);
    const cosTurn = Math.cos(BODY_TURN);
    const forwardReach = SHOULDER_X * sinTurn + shoulderFwd * cosTurn;
    const lateralOff = SHOULDER_X * cosTurn - shoulderFwd * sinTurn;
    const dy = anchorY - shoulderY;
    const maxAlong = Math.sqrt(
      Math.max(0, ARM_SAFE_REACH ** 2 - dy * dy - lateralOff * lateralOff),
    );
    return forwardReach + maxAlong + WRIST_BACK;
  }

  private minRoadDistance(x: number, z: number): number {
    const samples = this.track?.samples;
    if (!samples) return Number.POSITIVE_INFINITY;
    let bestSq = Number.POSITIVE_INFINITY;
    for (let i = 0; i < samples.length; i += 1) {
      const sample = samples[i];
      if (!sample.hasRoad) continue;
      const dx = x - sample.x;
      const dz = z - sample.z;
      const distSq = dx * dx + dz * dz;
      if (distSq < bestSq) bestSq = distSq;
    }
    return Math.sqrt(bestSq);
  }

  private keepOutDepth(x: number, z: number): number {
    let worst = 0;
    for (let i = 0; i < this.keepOut.length; i += 1) {
      const zone = this.keepOut[i];
      const penX = Math.min(
        x - (zone.x[0] - KEEP_OUT_MARGIN),
        zone.x[1] + KEEP_OUT_MARGIN - x,
      );
      const penZ = Math.min(
        z - (zone.z[0] - KEEP_OUT_MARGIN),
        zone.z[1] + KEEP_OUT_MARGIN - z,
      );
      if (penX > 0 && penZ > 0) {
        const depth = Math.min(penX, penZ);
        if (depth > worst) worst = depth;
      }
    }
    return worst;
  }

  private safeRetreatDistance(
    x: number,
    z: number,
    dx: number,
    dz: number,
    minRoad: number,
  ): number {
    const kneeClearance = (this.track?.roadHalfWidth ?? 0) + 1.5;
    let safe = 0;
    for (let step = 1.5; step <= RUN; step += 1.5) {
      const rx = x + dx * step;
      const rz = z + dz * step;
      if (this.minRoadDistance(rx, rz) < minRoad) break;
      if (this.minRoadDistance(rx - dx * 4.5, rz - dz * 4.5) < kneeClearance) {
        break;
      }
      if (this.keepOutDepth(rx, rz) > 0) break;
      safe = step;
    }
    return safe;
  }

  private pickPreferredSide(rig: CarVisualRig, x: number, z: number): void {
    const samples = this.track?.samples;
    if (!samples || samples.length === 0) return;
    let bestIdx = 0;
    let bestSq = Number.POSITIVE_INFINITY;
    for (let i = 0; i < samples.length; i += 1) {
      const sample = samples[i];
      const dx = x - sample.x;
      const dz = z - sample.z;
      const distSq = dx * dx + dz * dz;
      if (distSq < bestSq) {
        bestSq = distSq;
        bestIdx = i;
      }
    }
    const sample = samples[bestIdx];
    this.preferred.set(-sample.dirZ, 0, sample.dirX).normalize();
    // Pick the arm on the side of the body facing away from the toy's travel
    this.along.set(this.preferred.z, 0, -this.preferred.x);
    this.hand = this.along.dot(rig.forward) < 0 ? 1 : -1;
  }

  private findBestStand(
    anchorX: number,
    anchorY: number,
    anchorZ: number,
  ): void {
    if (!this.track) return;
    const maxDist = Math.max(MIN_TRACK_ASIDE, this.computeReachLimit(anchorY));
    const minRoad = this.track.roadHalfWidth + ROAD_CLEARANCE_MARGIN;
    const frontClearance = this.track.roadHalfWidth + 2.8;
    const hips = THREE.MathUtils.clamp(
      anchorY + SHOULDER_ABOVE - BACK,
      MIN_HIPS,
      LEG_LENGTH,
    );
    const kneeReach = Math.min(
      5.5,
      7.6 * Math.sin(Math.acos(hips / LEG_LENGTH)),
    );
    const kneeClearance = this.track.roadHalfWidth + 1.8;

    let bestCost = Number.POSITIVE_INFINITY;
    let bestX = anchorX + this.preferred.x * MIN_TRACK_ASIDE;
    let bestZ = anchorZ + this.preferred.z * MIN_TRACK_ASIDE;
    let bestRetreat = 0;

    for (let a = 0; a < CANDIDATE_ANGLES; a += 1) {
      const angle = (a * Math.PI * 2) / CANDIDATE_ANGLES;
      const dx = Math.cos(angle);
      const dz = Math.sin(angle);
      for (let d = MIN_TRACK_ASIDE; ; d += 1.5) {
        const dist = Math.min(d, maxDist);
        const cx = anchorX + dx * dist;
        const cz = anchorZ + dz * dist;
        const bodyRoad = this.minRoadDistance(cx, cz);
        const frontRoad = this.minRoadDistance(cx - dx * 2.5, cz - dz * 2.5);
        const kneeRoad = this.minRoadDistance(
          cx - dx * kneeReach,
          cz - dz * kneeReach,
        );
        const keepPen = this.keepOutDepth(cx, cz);

        let cost = Math.abs(dist - 12) * 1.6;
        if (bodyRoad < minRoad) cost += (minRoad - bodyRoad) * 1000 + 5000;
        if (frontRoad < frontClearance) {
          cost += (frontClearance - frontRoad) * 400 + 1000;
        }
        if (kneeRoad < kneeClearance) {
          cost += (kneeClearance - kneeRoad) * 400 + 1200;
        }
        if (keepPen > 0) cost += keepPen * 1000 + 6000;
        if (cost >= bestCost) {
          if (dist >= maxDist) break;
          continue;
        }
        const retreat = this.safeRetreatDistance(cx, cz, dx, dz, minRoad);
        if (retreat < 8) cost += (8 - retreat) * 12;

        if (this.hasStand) {
          cost += Math.hypot(cx - this.standPos.x, cz - this.standPos.z) * 1.2;
          const midX = (cx + this.standPos.x) * 0.5;
          const midZ = (cz + this.standPos.z) * 0.5;
          if (this.minRoadDistance(midX, midZ) < minRoad) cost += 500;
        } else {
          cost += (1 - (dx * this.preferred.x + dz * this.preferred.z)) * 4;
        }

        if (cost < bestCost) {
          bestCost = cost;
          bestX = cx;
          bestZ = cz;
          bestRetreat = retreat;
        }
        if (dist >= maxDist) break;
      }
    }

    this.targetStand.set(bestX, 0, bestZ);
    this.retreatLimit = bestRetreat;
  }

  /** To the right of the toy, with the body rather in front of it than behind. */
  private chooseSide({ forward, up }: CarVisualRig): void {
    const { aside, along } = this;
    aside.crossVectors(forward, up).setY(0).normalize();
    along.set(aside.z, 0, -aside.x);
    // Which arm is behind the body as the child looks at the toy
    this.hand = -1;
    if (along.dot(forward) < 0) {
      along.negate();
      this.hand = 1;
    }
  }

  dispose(): void {
    this.child.dispose();
  }
}
