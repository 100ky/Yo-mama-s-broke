import * as THREE from 'three';
import type { CarVisualRig } from '../CarVisualRig';
import { HOLDING_HAND, OPEN_HAND } from './Arm';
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
const RUN = 26;
/** Distance of the body from the toy, and of the shoulder above the hand [m]. */
const BODY_ASIDE = 9.5;
const SHOULDER_ABOVE = 9;
/** From the hips to the shoulders of a child that bends over the toy [m]. */
const BACK = 9.7;
const LEAN = 0.36;
/** The lowest squat [m]. */
const MIN_HIPS = 5.5;

/** Child that runs up to a fallen toy and puts it back on the track. */
export class Rescuer {
  private readonly child: Child;
  /** 0 out of sight, 1 at the toy. */
  private presence = 0;
  private wasHeld = false;
  /** 1 if the right hand reaches for the toy, -1 for the left one. */
  private hand = 1;
  /** Where the toy was let go. */
  private readonly anchor = new THREE.Vector3();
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

  constructor(index: number) {
    this.child = new Child(FRIENDS[index % FRIENDS.length]);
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
    this.mesh.visible = false;
  }

  update(rig: CarVisualRig, isHeld: boolean, dt: number): void {
    const rate = isHeld ? COME_RATE : LEAVE_RATE;
    this.presence +=
      ((isHeld ? 1 : 0) - this.presence) * (1 - Math.exp(-rate * dt));
    this.mesh.visible = this.presence > 0.03;
    if (isHeld && !this.wasHeld) this.chooseSide(rig);
    this.wasHeld = isHeld;
    if (!this.mesh.visible) return;

    const { anchor, aside, along, child, mesh, posture, hand } = this;
    if (isHeld) {
      anchor.copy(rig.root.position);
      anchor.y += rig.gripHeight + 1.15;
    }
    posture.hips = THREE.MathUtils.clamp(
      anchor.y + SHOULDER_ABOVE - BACK,
      MIN_HIPS,
      LEG_LENGTH,
    );
    // The feet stay under the hips
    posture.thighs = Math.acos(posture.hips / LEG_LENGTH);
    posture.knees = -2 * posture.thighs;
    child.setPosture(posture);

    mesh.position
      .copy(anchor)
      .addScaledVector(aside, BODY_ASIDE + RUN * (1 - this.presence))
      .addScaledVector(along, SHOULDER_X).y = 0;
    mesh.rotation.y = Math.atan2(aside.x, aside.z);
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
    arm.wrist
      .copy(anchor)
      .addScaledVector(aside, 1.35 + RUN * (1 - this.presence));
    mesh.worldToLocal(arm.wrist);
    arm.elbowHint.set(hand * 0.8, 0.2, 0.6);
    arm.bendFingers(isHeld ? HOLDING_HAND : OPEN_HAND);
    arm.solve();

    other.wrist.copy(other.shoulder);
    other.wrist.x -= hand * 1.5;
    other.wrist.y -= 12.5;
    other.wrist.z -= 3;
    other.turn.identity();
    other.elbowHint.set(-hand * 0.5, 0, 1);
    other.bendFingers(OPEN_HAND);
    other.solve();

    this.gaze.copy(rig.root.position);
    child.watch(this.gaze, dt);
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
