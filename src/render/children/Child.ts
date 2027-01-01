import * as THREE from 'three';
import { createPrng } from '../../sim/prng';
import { ball } from '../toys/shapes';
import { Arm } from './Arm';
import {
  type ChildLook,
  HEAD_Y,
  MOUTH_PITCH,
  paintBrows,
  paintEyes,
  paintHead,
  paintMouth,
} from './head';
import { disposePuppet, PuppetBuilder } from './PuppetBuilder';

/** Ginger boy in a striped T-shirt. */
export const BOY: ChildLook = {
  skin: 0xf0b48c,
  hair: 0xa8501f,
  eyes: 0x4f8f5a,
  shirt: [0xc4562a, 0xeadbb4, 0xc4562a, 0xeadbb4, 0xc4562a],
  bottoms: 0x3a5a7a,
  hairstyle: 'mop',
  hasFreckles: true,
};

/** Dark-haired girl with two pigtails. */
export const GIRL: ChildLook = {
  skin: 0xdb9e72,
  hair: 0x3a2419,
  eyes: 0x8a5428,
  shirt: [0xd9a032, 0xd9a032, 0xd9a032, 0xd9a032, 0xeadbb4],
  bottoms: 0x7d3345,
  hairstyle: 'pigtails',
  hasFreckles: false,
};

const color = (hex: number) => new THREE.Color(hex);
const SHOE = color(0x5a3626);
const SOCK = color(0xe9e2cf);

const TORSO_LENGTH = 11.5;
export const SHOULDER_X = 4.3;
const SHOULDER_Y = 10.4;
const MOUTH_Y = 4.35 * Math.sin(MOUTH_PITCH);
const THIGH = 7.6;
const SHIN = 7.9;
/** Of a child that stands up straight. */
export const LEG_LENGTH = THIGH + SHIN;

/** The eyes slide this far over the face, then the whole head has to turn [rad]. */
const MAX_EYE_TURN = 0.13;
/** Part of the way to the target that the eyes make on the face. */
const EYE_TURN_PART = 0.3;
const MAX_HEAD_TURN = 1.35;
const MAX_HEAD_PITCH = 1;
/** Eyes do the rest of looking up and down. */
const HEAD_PITCH_PART = 0.65;
/** Height of closed eyes, as a part of the open ones. */
const EYES_CLOSED = 0.08;

/** How the child sits, stands or lies, before it moves its head and hands. */
export interface Posture {
  /** Height of the hips above the ground. */
  hips: number;
  /** How far the back leans forwards [rad]. */
  lean: number;
  /** Angles of the thighs and of the knees [rad]; both 0 for standing. */
  thighs: number;
  knees: number;
}

export const STANDING: Posture = {
  hips: LEG_LENGTH,
  lean: 0.12,
  thighs: 0,
  knees: 0,
};
/** On the heels, bent over something on the floor. */
export const KNEELING: Posture = {
  hips: 6.4,
  lean: 0.5,
  thighs: 0.75,
  knees: -2.2,
};
/** On the floor with the knees apart. */
export const SITTING: Posture = {
  hips: 3.3,
  lean: 0.3,
  thighs: 1.35,
  knees: -2.5,
};
/** On the belly. */
export const LYING: Posture = {
  hips: 2.6,
  lean: 1.22,
  thighs: -1.5,
  knees: -0.9,
};

function limbBetween(
  top: number,
  bottom: number,
  length: number,
): THREE.BufferGeometry {
  return new THREE.CylinderGeometry(top, bottom, length, 8, 1, true);
}

/** Child that plays with the toys. It is a giant next to them and faces -Z. */
export class Child {
  readonly mesh: THREE.SkinnedMesh;
  readonly left: Arm;
  readonly right: Arm;
  /** 0 a calm smile, 1 laughing out loud. */
  joy = 0.6;
  /** 0 to 1, eyebrows up and the mouth round. */
  surprise = 0;
  /** Unique phase offset so children never sway, breathe, or wave in lockstep. */
  readonly phase: number;

  private readonly torso: THREE.Bone;
  private readonly head: THREE.Bone;
  private readonly eyes: THREE.Bone;
  private readonly brows: THREE.Bone;
  private readonly mouth: THREE.Bone;
  private readonly thighs: readonly THREE.Bone[];
  private readonly shins: readonly THREE.Bone[];
  private readonly toTarget = new THREE.Vector3();
  private readonly headTurn = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly swayRate: number;
  private readonly swayAmp: number;
  private readonly breathRate: number;
  private readonly nodRate: number;
  private readonly giggleRate: number;
  private readonly blinkScale: number;
  private readonly watchRate: number;
  private basePosture: Posture = STANDING;
  private yaw = 0;
  private pitch = 0;
  private blinkIn: number;
  private doubleBlinkPending = false;
  private time: number;

  constructor(look: ChildLook) {
    const puppet = new PuppetBuilder();
    const skin = color(look.skin);
    const bottoms = color(look.bottoms);
    const shirt = look.shirt.map(color);
    const seed =
      ((look.hair ^ (look.skin * 3) ^ (look.eyes * 7) ^ (look.bottoms * 11)) >>>
        0) +
      (look.hairstyle === 'pigtails' ? 97 : 13) +
      (look.hasFreckles ? 31 : 0);
    const prng = createPrng(seed || 1);
    this.phase = prng.range(0, 25);
    this.swayRate = prng.range(1.05, 1.75);
    this.swayAmp = prng.range(0.045, 0.08);
    this.breathRate = prng.range(1.55, 2.25);
    this.nodRate = prng.range(0.62, 1.05);
    this.giggleRate = prng.range(11, 15.5);
    this.blinkScale = prng.range(0.8, 1.3);
    this.watchRate = prng.range(5.8, 8.2);
    this.blinkIn = prng.range(0.6, 3.3);
    this.time = prng.range(0, 40);

    this.torso = puppet.addBone(null, 0, 0, 0, (batch) => {
      const band = TORSO_LENGTH / shirt.length;
      // The hem hangs over the shorts all the way around
      const radiusAt = (y: number) => 4.1 - 0.35 * Math.sin((y / 11.5) * 1.9);
      shirt.forEach((paint, i) => {
        batch.addGeometry(
          new THREE.CylinderGeometry(
            radiusAt((i + 1) * band),
            radiusAt(i * band),
            band,
            14,
            1,
            true,
          )
            .scale(1.12, 1, 0.9)
            .translate(0, (i + 0.5) * band - 0.6, 0),
          paint,
        );
      });
      const top = shirt[shirt.length - 1];
      batch.addGeometry(
        ball(4.5, 1.6, 3.4, 12).translate(0, TORSO_LENGTH - 0.8, 0),
        top,
      );
      // Neckline
      batch.addGeometry(
        new THREE.TorusGeometry(1.62, 0.4, 5, 12)
          .rotateX(Math.PI / 2 - 0.1)
          .translate(0, TORSO_LENGTH + 0.7, 0.25),
        shirt[shirt.length - 2].clone().multiplyScalar(0.85),
      );
      batch.addGeometry(ball(4.3, 3, 3.45, 10).translate(0, -0.8, 0), bottoms);
    });

    this.head = puppet.addBone(null, 0, TORSO_LENGTH, 0, (batch) => {
      paintHead(batch, look);
    });
    // They turn around the middle of the head, so they keep to the face
    this.eyes = puppet.addBone(this.head, 0, HEAD_Y, 0, (batch) => {
      paintEyes(batch, look.eyes);
    });
    this.brows = puppet.addBone(this.head, 0, HEAD_Y, 0, (batch) => {
      paintBrows(batch, look);
    });
    this.mouth = puppet.addBone(this.head, 0, HEAD_Y, 0, paintMouth);

    const thighs: THREE.Bone[] = [];
    const shins: THREE.Bone[] = [];
    for (const side of [-1, 1]) {
      const thigh = puppet.addBone(null, side * 2, 0, 0, (batch) => {
        batch.addGeometry(
          limbBetween(2.1, 1.9, 5).translate(0, -2.5, 0),
          bottoms,
        );
        batch.addGeometry(
          limbBetween(1.6, 1.3, THIGH).translate(0, -THIGH / 2, 0),
          skin,
        );
      });
      thighs.push(thigh);
      shins.push(
        puppet.addBone(thigh, 0, -THIGH, 0, (batch) => {
          batch.addGeometry(ball(1.35, 1.35, 1.35, 7), skin);
          batch.addGeometry(
            limbBetween(1.3, 0.95, SHIN - 1).translate(0, -SHIN / 2, 0),
            skin,
          );
          batch.addGeometry(
            limbBetween(1.12, 1.05, 2.4).translate(0, 2 - SHIN, 0),
            SOCK,
          );
          batch.addGeometry(
            ball(1.25, 0.9, 2.3, 7).translate(0, 0.8 - SHIN, -0.9),
            SHOE,
          );
        }),
      );
    }
    this.thighs = thighs;
    this.shins = shins;

    const armLook = { skin, sleeve: shirt[shirt.length - 2] };
    this.left = new Arm(puppet, -1, armLook);
    this.right = new Arm(puppet, 1, armLook);
    this.mesh = puppet.build('child');
    this.setPosture(STANDING);
  }

  setPosture(posture: Posture): void {
    this.basePosture = posture;
    this.applyTorsoPose();
    this.thighs.forEach((thigh, i) => {
      thigh.position.set(i === 0 ? -2 : 2, posture.hips, 0);
      thigh.rotation.x = posture.thighs;
      this.shins[i].rotation.x = posture.knees;
    });
  }

  private applyTorsoPose(): void {
    const breath = Math.sin(this.time * this.breathRate) * 0.016;
    const swayZ =
      Math.sin(this.time * this.swayRate * 0.72 + this.phase) * 0.02;
    const swayY = Math.sin(this.time * this.nodRate + this.phase * 0.5) * 0.022;
    this.torso.position.set(0, this.basePosture.hips, 0);
    this.torso.rotation.set(
      -this.basePosture.lean + breath,
      swayY,
      swayZ,
      'YXZ',
    );
    this.torso.updateMatrix();
    this.head.position.set(0, TORSO_LENGTH, 0).applyMatrix4(this.torso.matrix);
    for (const arm of [this.left, this.right]) {
      arm.shoulder
        .set(arm === this.left ? -SHOULDER_X : SHOULDER_X, SHOULDER_Y, 0)
        .applyMatrix4(this.torso.matrix);
    }
  }

  /** Follows the target with the eyes at once and with the head a bit later. */
  watch(target: THREE.Vector3, dt: number): void {
    this.time += dt;
    this.applyTorsoPose();
    const { toTarget } = this;
    this.mesh.worldToLocal(toTarget.copy(target)).sub(this.head.position);
    toTarget.y -= HEAD_Y;
    const yaw = Math.atan2(-toTarget.x, -toTarget.z);
    const pitch = Math.atan2(toTarget.y, Math.hypot(toTarget.x, toTarget.z));

    const clamp = THREE.MathUtils.clamp;
    const part = 1 - Math.exp(-this.watchRate * dt);
    this.yaw += (clamp(yaw, -MAX_HEAD_TURN, MAX_HEAD_TURN) - this.yaw) * part;
    this.pitch +=
      (clamp(pitch, -MAX_HEAD_PITCH, MAX_HEAD_PITCH) - this.pitch) * part;
    this.headTurn.set(
      this.pitch * HEAD_PITCH_PART + Math.sin(this.time * this.nodRate) * 0.025,
      this.yaw,
      Math.sin(this.time * this.swayRate + this.phase) * this.swayAmp,
    );
    this.head.quaternion.setFromEuler(this.headTurn);

    const eyePitch = pitch - this.pitch * HEAD_PITCH_PART;
    this.eyes.rotation.set(
      clamp(eyePitch * EYE_TURN_PART, -MAX_EYE_TURN, MAX_EYE_TURN),
      clamp((yaw - this.yaw) * EYE_TURN_PART, -MAX_EYE_TURN, MAX_EYE_TURN),
      0,
      'YXZ',
    );
    this.animateFace(dt);
  }

  private animateFace(dt: number): void {
    this.blinkIn -= dt;
    if (this.blinkIn < -0.14) {
      if (this.doubleBlinkPending) {
        this.doubleBlinkPending = false;
        this.blinkIn = 0.22;
      } else {
        this.blinkIn =
          (1.7 + 2.4 * Math.abs(Math.sin(this.time * 5.7 + this.phase))) *
          this.blinkScale;
        this.doubleBlinkPending =
          Math.sin(this.time * 13.1 + this.phase) > 0.78;
      }
    }
    const { surprise } = this;
    const open = this.blinkIn < 0 ? EYES_CLOSED : 1 + surprise * 0.12;
    this.eyes.scale.y += (open - this.eyes.scale.y) * (1 - Math.exp(-45 * dt));

    const giggle =
      1 + 0.08 * Math.sin(this.time * this.giggleRate + this.phase) * this.joy;
    this.brows.rotation.x = surprise * 0.09 + this.joy * 0.02;
    const openness =
      (0.2 + 0.7 * this.joy) * giggle * (1 - surprise) + surprise * 0.95;
    this.mouth.scale.set(1 - surprise * 0.45, openness, 1 + surprise * 0.03);
    // The mouth shrinks to its own middle, not to the middle of the head
    this.mouth.position.y = HEAD_Y + MOUTH_Y * (1 - openness);
  }

  dispose(): void {
    disposePuppet(this.mesh);
  }
}
