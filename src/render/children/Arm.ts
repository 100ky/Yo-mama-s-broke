import * as THREE from 'three';
import { ball } from '../toys/shapes';
import type { PuppetBuilder } from './PuppetBuilder';

const UPPER_LENGTH = 7.8;
const FOREARM_LENGTH = 7.2;
const PALM_LENGTH = 2.2;
/** A straight arm would leave no way for the elbow to bend. */
const MAX_REACH = (UPPER_LENGTH + FOREARM_LENGTH) * 0.995;

export interface ArmLook {
  skin: THREE.Color;
  sleeve: THREE.Color;
}

/** Articulated bend angles [rad] for index finger, other fingers, and thumb. */
export interface Grip {
  indexKnuckle: number;
  indexTip: number;
  otherKnuckles: number;
  otherTips: number;
  thumbBase: number;
  thumbTip: number;
}

export const OPEN_HAND: Grip = {
  indexKnuckle: 0.22,
  indexTip: 0.18,
  otherKnuckles: 0.34,
  otherTips: 0.26,
  thumbBase: 0.22,
  thumbTip: 0.14,
};
/** Flat open hand (pressing against glass or resting on a palm). */
export const FLAT_HAND: Grip = {
  indexKnuckle: 0.06,
  indexTip: 0.05,
  otherKnuckles: 0.08,
  otherTips: 0.06,
  thumbBase: 0.12,
  thumbTip: 0.05,
};
/** Softly curved palm for petting animals or tapping the steam engine. */
export const PETTING_HAND: Grip = {
  indexKnuckle: 0.28,
  indexTip: 0.24,
  otherKnuckles: 0.34,
  otherTips: 0.28,
  thumbBase: 0.25,
  thumbTip: 0.15,
};
/** Holds a toy firmly by its sides. */
export const HOLDING_HAND: Grip = {
  indexKnuckle: 1.15,
  indexTip: 0.55,
  otherKnuckles: 1.32,
  otherTips: 0.62,
  thumbBase: 1.05,
  thumbTip: 0.45,
};
/** Precision thumb + index pinch for winding up a brass key. */
export const PINCHING_HAND: Grip = {
  indexKnuckle: 0.82,
  indexTip: 0.78,
  otherKnuckles: 1.48,
  otherTips: 1.15,
  thumbBase: 0.92,
  thumbTip: 0.58,
};
/** Slightly opened index and thumb while re-gripping between key turns. */
export const RELEASE_HAND: Grip = {
  indexKnuckle: 0.42,
  indexTip: 0.35,
  otherKnuckles: 1.25,
  otherTips: 0.95,
  thumbBase: 0.45,
  thumbTip: 0.22,
};
/** Index finger extended to flick the robot's ON/OFF switch. */
export const POINTING_HAND: Grip = {
  indexKnuckle: 0.14,
  indexTip: 0.12,
  otherKnuckles: 1.55,
  otherTips: 1.2,
  thumbBase: 0.85,
  thumbTip: 0.45,
};

const PALM_WARMTH = new THREE.Color(0xd97d6a);
const KNUCKLE_WARMTH = new THREE.Color(0xd47664);
const NAIL_TINT = new THREE.Color(0xf7e6dd);

/** Tapered limb that hangs from a joint. */
function limb(
  top: number,
  bottom: number,
  length: number,
  radialSegs = 8,
): THREE.BufferGeometry {
  return new THREE.CylinderGeometry(
    top,
    bottom,
    length,
    radialSegs,
    1,
    true,
  ).translate(0, -length / 2, 0);
}

/** Smoothly tapered finger phalanx with rounded end caps so bends never crack. */
function addPhalanx(
  batch: Parameters<PuppetBuilder['addBone']>[4] extends (b: infer B) => void
    ? B
    : never,
  topR: number,
  bottomR: number,
  length: number,
  skin: THREE.Color,
  transform?: THREE.Matrix4,
): void {
  const apply = (g: THREE.BufferGeometry) =>
    transform ? g.applyMatrix4(transform) : g;
  batch.addGeometry(apply(ball(topR, topR, topR, 7)), skin);
  batch.addGeometry(apply(limb(topR, bottomR, length, 7)), skin);
  batch.addGeometry(
    apply(ball(bottomR, bottomR, bottomR, 7).translate(0, -length, 0)),
    skin,
  );
}

/** Tiny pale oval fingernail on the dorsal (+Z) side of a distal fingertip. */
function fingernail(width: number, length: number): THREE.BufferGeometry {
  return ball(width, length, 0.06, 6);
}

interface FingerSpec {
  x: number;
  yOff: number;
  spread: number;
  rBase: number;
  len1: number;
  len2: number;
}

/**
 * Arm that finds its own elbow. The hand hangs down with its palm to -Z when it
 * is not turned; everything is in the space of the puppet.
 */
export class Arm {
  /** Target of the wrist and the direction in which the elbow sticks out. */
  readonly wrist = new THREE.Vector3();
  readonly turn = new THREE.Quaternion();
  readonly elbowHint = new THREE.Vector3(0, 0, 1);
  readonly shoulder = new THREE.Vector3();

  private readonly upper: THREE.Bone;
  private readonly forearm: THREE.Bone;
  private readonly hand: THREE.Bone;
  private readonly indexKnuckle: THREE.Bone;
  private readonly indexTip: THREE.Bone;
  private readonly otherKnuckles: THREE.Bone;
  private readonly otherTips: THREE.Bone;
  private readonly thumbBase: THREE.Bone;
  private readonly thumbTip: THREE.Bone;
  private readonly side: number;

  private readonly along = new THREE.Vector3();
  private readonly out = new THREE.Vector3();
  private readonly elbow = new THREE.Vector3();
  private readonly axisX = new THREE.Vector3();
  private readonly axisY = new THREE.Vector3();
  private readonly axisZ = new THREE.Vector3();
  private readonly basis = new THREE.Matrix4();

  /** `side` is -1 for the left arm and 1 for the right one. */
  constructor(puppet: PuppetBuilder, side: number, look: ArmLook) {
    const { skin, sleeve } = look;
    const palmSkin = skin.clone().lerp(PALM_WARMTH, 0.14);
    const knuckleSkin = skin.clone().lerp(KNUCKLE_WARMTH, 0.09);
    const nailColor = skin.clone().lerp(NAIL_TINT, 0.62);
    const cuffColor = sleeve.clone().multiplyScalar(0.86);
    this.side = side;

    this.upper = puppet.addBone(null, 0, 0, 0, (batch) => {
      batch.addGeometry(limb(1.35, 1.58, 4.6, 10), sleeve);
      batch.addGeometry(
        new THREE.TorusGeometry(1.52, 0.16, 5, 10)
          .rotateX(Math.PI / 2)
          .translate(0, -4.55, 0),
        cuffColor,
      );
      batch.addGeometry(limb(1.02, 0.92, UPPER_LENGTH, 10), skin);
      batch.addGeometry(ball(1.4, 1.4, 1.4, 9), sleeve);
    });

    this.forearm = puppet.addBone(null, 0, -UPPER_LENGTH, 0, (batch) => {
      batch.addGeometry(ball(0.95, 0.95, 0.95, 9), skin);
      batch.addGeometry(
        limb(0.96, 0.72, FOREARM_LENGTH, 10).scale(1, 1, 0.88),
        skin,
      );
    });

    const wristY = -UPPER_LENGTH - FOREARM_LENGTH;
    this.hand = puppet.addBone(null, 0, wristY, 0, (batch) => {
      // Tapered oval wrist bridge
      batch.addGeometry(ball(0.76, 0.68, 0.56, 8), skin);
      // Main metacarpal palm
      batch.addGeometry(ball(1.18, 1.32, 0.5, 10).translate(0, -1.16, 0), skin);
      // Warmer palm center pad (-Z face)
      batch.addGeometry(
        ball(1.02, 1.08, 0.36, 8).translate(0, -1.24, -0.18),
        palmSkin,
      );
      // Thenar eminence (thumb base muscle pad)
      batch.addGeometry(
        ball(0.58, 0.84, 0.46, 8)
          .rotateZ(side * 0.32)
          .translate(side * 0.68, -0.96, -0.18),
        palmSkin,
      );
      // Hypothenar pad (outer heel of palm)
      batch.addGeometry(
        ball(0.46, 0.76, 0.4, 8)
          .rotateZ(-side * 0.14)
          .translate(-side * 0.78, -1.12, -0.14),
        palmSkin,
      );
      // Arched knuckle mounds across dorsal back (+Z)
      const mounds: readonly [number, number, number, number][] = [
        [side * 0.84, -2.14, 0.16, 0.29],
        [side * 0.27, -2.24, 0.19, 0.31],
        [-side * 0.32, -2.18, 0.17, 0.28],
        [-side * 0.84, -2.02, 0.14, 0.24],
      ];
      for (const [mx, my, mz, mr] of mounds) {
        batch.addGeometry(
          ball(mr, mr * 0.9, mr * 0.85, 7).translate(mx, my, mz),
          knuckleSkin,
        );
      }
    });

    // Separate articulated index finger for precision pinching & pointing
    const indexX = side * 0.84;
    const indexSpread = side * 0.06;
    const indexMat = new THREE.Matrix4().makeRotationZ(indexSpread);
    this.indexKnuckle = puppet.addBone(this.hand, indexX, -2.16, 0, (batch) => {
      addPhalanx(batch, 0.26, 0.22, 0.98, skin, indexMat);
    });
    this.indexTip = puppet.addBone(this.indexKnuckle, 0, -0.98, 0, (batch) => {
      addPhalanx(batch, 0.22, 0.18, 0.94, skin, indexMat);
      batch.addGeometry(
        fingernail(0.14, 0.22).translate(0, -0.78, 0.16).applyMatrix4(indexMat),
        nailColor,
      );
    });

    // Middle, ring, and pinky fingers with anatomical widths, lengths, and arch
    const otherSpecs: readonly FingerSpec[] = [
      {
        x: side * 0.27,
        yOff: 0,
        spread: side * 0.02,
        rBase: 0.27,
        len1: 1.06,
        len2: 1.04,
      },
      {
        x: -side * 0.32,
        yOff: 0.06,
        spread: -side * 0.05,
        rBase: 0.25,
        len1: 0.98,
        len2: 0.95,
      },
      {
        x: -side * 0.84,
        yOff: 0.22,
        spread: -side * 0.11,
        rBase: 0.21,
        len1: 0.8,
        len2: 0.76,
      },
    ];
    this.otherKnuckles = puppet.addBone(
      this.hand,
      0,
      -PALM_LENGTH,
      0,
      (batch) => {
        for (const spec of otherSpecs) {
          const mat = new THREE.Matrix4()
            .makeTranslation(spec.x, spec.yOff, 0)
            .multiply(new THREE.Matrix4().makeRotationZ(spec.spread));
          addPhalanx(
            batch,
            spec.rBase,
            spec.rBase * 0.86,
            spec.len1,
            skin,
            mat,
          );
        }
      },
    );
    this.otherTips = puppet.addBone(
      this.otherKnuckles,
      0,
      -1.04,
      0,
      (batch) => {
        for (const spec of otherSpecs) {
          const tipX = spec.x + spec.len1 * Math.sin(spec.spread);
          const tipY = spec.yOff + (1.04 - spec.len1);
          const mat = new THREE.Matrix4()
            .makeTranslation(tipX, tipY, 0)
            .multiply(new THREE.Matrix4().makeRotationZ(spec.spread));
          const rTop = spec.rBase * 0.86;
          const rTip = spec.rBase * 0.7;
          addPhalanx(batch, rTop, rTip, spec.len2, skin, mat);
          batch.addGeometry(
            fingernail(rTip * 0.78, 0.21)
              .translate(0, -spec.len2 + 0.15, rTip * 0.88)
              .applyMatrix4(mat),
            nailColor,
          );
        }
      },
    );

    // 2-joint opposing thumb positioned slightly on the palm side (-Z)
    const thumbMat1 = new THREE.Matrix4()
      .makeRotationY(-side * 0.22)
      .multiply(new THREE.Matrix4().makeRotationZ(side * 0.48));
    this.thumbBase = puppet.addBone(
      this.hand,
      side * 0.96,
      -0.96,
      -0.22,
      (batch) => {
        addPhalanx(batch, 0.34, 0.28, 0.86, skin, thumbMat1);
      },
    );
    const thumbMat2 = new THREE.Matrix4()
      .makeRotationY(-side * 0.28)
      .multiply(new THREE.Matrix4().makeRotationZ(side * 0.32));
    this.thumbTip = puppet.addBone(
      this.thumbBase,
      side * 0.42,
      -0.78,
      -0.16,
      (batch) => {
        addPhalanx(batch, 0.28, 0.23, 0.78, skin, thumbMat2);
        batch.addGeometry(
          fingernail(0.18, 0.24)
            .translate(0, -0.62, 0.2)
            .applyMatrix4(thumbMat2),
          nailColor,
        );
      },
    );
  }

  bendFingers(grip: Grip): void {
    this.indexKnuckle.rotation.x = grip.indexKnuckle;
    this.indexTip.rotation.x = grip.indexTip;
    this.otherKnuckles.rotation.x = grip.otherKnuckles;
    this.otherTips.rotation.x = grip.otherTips;
    this.thumbBase.rotation.x = grip.thumbBase;
    this.thumbBase.rotation.z = -this.side * grip.thumbBase * 0.42;
    this.thumbBase.rotation.y = this.side * grip.thumbBase * 0.32;
    this.thumbTip.rotation.x = grip.thumbTip;
  }

  /** Call after moving the shoulder or the wrist. */
  solve(): void {
    const { shoulder, wrist, along, out, elbow } = this;
    along.subVectors(wrist, shoulder);
    const distance = Math.min(MAX_REACH, Math.max(0.1, along.length()));
    along.normalize();
    out
      .copy(this.elbowHint)
      .addScaledVector(along, -this.elbowHint.dot(along))
      .normalize();

    const near =
      (UPPER_LENGTH ** 2 - FOREARM_LENGTH ** 2 + distance ** 2) /
      (2 * distance);
    const bend = Math.sqrt(Math.max(0, UPPER_LENGTH ** 2 - near ** 2));
    elbow
      .copy(shoulder)
      .addScaledVector(along, near)
      .addScaledVector(out, bend);

    this.upper.position.copy(shoulder);
    this.point(this.upper, shoulder, elbow);
    this.forearm.position.copy(elbow);
    // An arm that is too short leaves the hand where it is supposed to be
    this.point(this.forearm, elbow, wrist);
    this.hand.position.copy(wrist);
    this.hand.quaternion.copy(this.turn);
  }

  /** Turns a bone so that its limb leads from one point to the other. */
  private point(
    bone: THREE.Bone,
    from: THREE.Vector3,
    to: THREE.Vector3,
  ): void {
    this.axisY.subVectors(from, to).normalize();
    this.axisX.crossVectors(this.axisY, this.out).normalize();
    this.axisZ.crossVectors(this.axisX, this.axisY);
    this.basis.makeBasis(this.axisX, this.axisY, this.axisZ);
    bone.quaternion.setFromRotationMatrix(this.basis);
  }
}
