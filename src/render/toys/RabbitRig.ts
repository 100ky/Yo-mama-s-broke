import * as THREE from 'three';
import { createPrng } from '../../sim/prng';
import { AnimalRig, type Gait } from './AnimalRig';
import { type Fur, furryBall } from './fur';
import { ball } from './shapes';

const WHITE = new THREE.Color(0xfaf5ec);
const CARAMEL = new THREE.Color(0xc99a6c);
const BROWN = new THREE.Color(0x94694a);
const DARK = new THREE.Color(0x5e4030);
const NOSE = new THREE.Color(0xdc938a);
const WHISKER = new THREE.Color(0xfffaf0);
const PURE = new THREE.Color(0xffffff);

/** Height of the middle of the body above the ground. */
const BODY_Y = 0.62;
/** One hop is seven metres long [rad per metre]. */
const HOP = 0.9;

const white = () => WHITE;

/** Caramel saddle from the middle of the back to the tail. */
function colorOfBody(x: number, y: number, z: number): THREE.Color {
  const width = 0.15 + 0.2 * THREE.MathUtils.smoothstep(z, 0, 0.75);
  return z > -0.08 && y > 0.18 && Math.abs(x + 0.04) < width ? CARAMEL : WHITE;
}

/** Caramel cap between the ears, the rest is white. */
function colorOfHead(x: number, y: number, z: number): THREE.Color {
  return y > 0.16 && z > -0.14 - Math.abs(x) * 0.3 ? CARAMEL : WHITE;
}

/** Brown ears with a bit of white hair at the front. */
function colorOfEar(_x: number, y: number, z: number): THREE.Color {
  if (z < -0.15 && y > -0.4) return WHITE;
  return y < -0.3 ? BROWN : CARAMEL;
}

/** Live lop-eared rabbit, all hair and in a hurry. Only as small as a toy. */
export class RabbitRig extends AnimalRig {
  readonly gripHeight = 1.3;
  private readonly body: THREE.Mesh;
  private readonly head: THREE.Mesh;
  private readonly leftEar: THREE.Mesh;
  private readonly rightEar: THREE.Mesh;
  private readonly forelegs: THREE.Mesh;
  private readonly leftLeg: THREE.Mesh;
  private readonly rightLeg: THREE.Mesh;

  constructor() {
    super();
    const prng = createPrng(7);
    const furry = (fur: Fur) => furryBall(fur, prng);
    const back = [0, -0.45, 1] as const;

    const body = this.buildGeometry((batch) => {
      for (const [radii, centre, locks] of [
        [[0.52, 0.5, 0.54], [0, 0.11, 0.36], 230],
        [[0.48, 0.47, 0.76], [0, 0.12, 0.02], 170],
        [[0.42, 0.43, 0.4], [0, 0.08, -0.42], 130],
      ] as const) {
        batch.addGeometry(
          furry({
            radii,
            centre,
            segments: 14,
            locks,
            length: 0.26,
            width: 0.085,
            comb: back,
            lift: 0.3,
            colorAt: colorOfBody,
          }),
          PURE,
        );
      }
    });
    this.body = this.addPart('body', body, this.bodyTilt, 0, BODY_Y, 0);
    this.starter.position.set(0, 0.66, 0.1);
    this.body.add(this.starter);

    const head = this.buildGeometry((batch) => {
      batch.addGeometry(
        furry({
          radii: [0.41, 0.39, 0.42],
          centre: [0, 0, 0],
          segments: 16,
          locks: 220,
          length: 0.17,
          width: 0.06,
          comb: back,
          lift: 0.3,
          colorAt: colorOfHead,
          isBare: (_x, y, z) => z < -0.26 && y < 0.24,
        }),
        PURE,
      );
      for (const side of [-1, 1]) {
        // Fluffy cheeks and a blunt muzzle
        batch.addGeometry(
          furry({
            radii: [0.19, 0.19, 0.22],
            centre: [side * 0.22, -0.17, -0.09],
            locks: 46,
            length: 0.18,
            width: 0.065,
            comb: [side * 0.4, -0.8, 0.6],
            lift: 0.4,
            colorAt: white,
          }),
          PURE,
        );
        batch.addGeometry(
          ball(0.15, 0.13, 0.15, 12).translate(side * 0.09, -0.11, -0.35),
          WHITE,
        );
        // Dark hair around the eyes
        batch.addGeometry(
          ball(0.05, 0.14, 0.14, 12)
            .rotateY(side * 0.5)
            .translate(side * 0.345, 0.05, -0.2),
          DARK,
        );
        for (const [tilt, turn] of [
          [0.16, 0.25],
          [0, 0.05],
          [-0.16, -0.15],
        ]) {
          batch.addGeometry(
            new THREE.CylinderGeometry(0.004, 0.009, 0.42, 4)
              .rotateZ(side * (-Math.PI / 2 + tilt))
              .translate(side * 0.21, 0, 0)
              .rotateY(side * -turn)
              .translate(side * 0.14, -0.09, -0.42),
            WHISKER,
          );
        }
      }
      batch.addGeometry(
        ball(0.065, 0.045, 0.05, 8).translate(0, -0.02, -0.495),
        NOSE,
      );
      this.addEyes(batch, 0.365, 0.07, -0.24, 0.088, DARK);
    });
    this.head = this.addPart('head', head, this.body, 0, 0.47, -0.72);

    const addEar = (name: string, side: number) => {
      const ear = this.buildGeometry((batch) => {
        batch.addGeometry(
          furry({
            radii: [0.08, 0.42, 0.2],
            centre: [side * 0.06, -0.34, 0],
            locks: 130,
            length: 0.24,
            width: 0.075,
            comb: [side * 0.1, -1, 0.15],
            lift: 0.22,
            colorAt: colorOfEar,
          }),
          PURE,
        );
      });
      return this.addPart(name, ear, this.head, side * 0.34, 0.25, 0.06, false);
    };
    this.leftEar = addEar('ear_l', -1);
    this.rightEar = addEar('ear_r', 1);

    const tail = this.buildGeometry((batch) => {
      batch.addGeometry(
        furry({
          radii: [0.15, 0.15, 0.13],
          centre: [0, 0, 0],
          segments: 8,
          locks: 60,
          length: 0.15,
          width: 0.07,
          comb: [0, 0.3, 1],
          lift: 0.7,
          colorAt: white,
        }),
        PURE,
      );
    });
    const tailMesh = this.addPart(
      'tail',
      tail,
      this.body,
      0,
      0.26,
      0.98,
      false,
    );

    const forelegs = this.buildGeometry((batch) => {
      for (const side of [-1, 1]) {
        batch.addGeometry(
          furry({
            radii: [0.1, 0.26, 0.12],
            centre: [side * 0.19, -0.18, 0],
            segments: 8,
            locks: 36,
            length: 0.12,
            width: 0.05,
            comb: [0, -1, 0.5],
            lift: 0.35,
            colorAt: white,
          }),
          PURE,
        );
        batch.addGeometry(
          ball(0.105, 0.08, 0.17, 8).translate(side * 0.19, -0.44, -0.05),
          WHITE,
        );
      }
    });
    this.forelegs = this.addPart(
      'forelegs',
      forelegs,
      this.body,
      0,
      -0.1,
      -0.5,
      false,
    );

    const leg = this.buildGeometry((batch) => {
      batch.addGeometry(
        furry({
          radii: [0.17, 0.32, 0.34],
          centre: [0, -0.1, 0],
          locks: 80,
          length: 0.2,
          width: 0.075,
          comb: back,
          lift: 0.35,
          colorAt: white,
        }),
        PURE,
      );
      batch.addGeometry(
        ball(0.1, 0.2, 0.12, 8).translate(0, -0.36, 0.1),
        WHITE,
      );
      // Long foot
      batch.addGeometry(
        ball(0.12, 0.085, 0.38, 10).translate(0, -0.535, -0.12),
        WHITE,
      );
    });
    const addLeg = (name: string, x: number) =>
      this.addPart(name, leg, this.body, x, 0, 0.44, false);
    this.leftLeg = addLeg('leg_l', -0.42);
    this.rightLeg = addLeg('leg_r', 0.42);

    const { body: trunk } = this;
    for (const [part, side] of [
      [this.leftEar, -1],
      [this.rightEar, 1],
    ] as const) {
      const facing = new THREE.Vector3(side, 0.75, 0.1);
      this.addLosable(part, this.head, [side * 0.43, 0.3, 0.04], facing);
    }
    const behind = new THREE.Vector3(0, 0.35, 1);
    this.addLosable(tailMesh, trunk, [0, 0.32, 1.07], behind);
    const aside = new THREE.Vector3(1, 0, 0.1);
    this.addLosable(this.rightLeg, trunk, [0.65, 0.08, 0.44], aside);
  }

  protected move({ driven, run, leap, hang, strokes, time }: Gait): void {
    const phase = driven * HOP;
    const hop = run * (1 - leap) * (1 - hang);
    const idle = (1 - run) * (1 - leap);
    // It crouches under the hand that strokes it
    const pressed = Math.sin((strokes % 1) * Math.PI);
    const { body, head } = this;
    body.position.y =
      BODY_Y +
      Math.max(0, Math.sin(phase)) * 0.4 * hop +
      Math.sin(time * 3.1) * 0.012 * idle -
      pressed * 0.07;
    const pitch = Math.cos(phase) * 0.2 * hop + leap * 0.12 + hang * 0.22;
    body.rotation.x = pitch;
    head.rotation.x = -pitch * 0.8 + Math.sin(time * 8.5) * 0.035 * idle;
    head.rotation.y = Math.sin(time * 0.9) * 0.22 * idle * (1 - hang);

    // Behind at the take-off, under the belly at the landing
    const kick = -0.85 * Math.sin(phase + 0.9) * hop - 1.05 * leap;
    const dangle = Math.sin(time * 11) * 0.3 * hang;
    this.leftLeg.rotation.x = kick + hang * 0.45 + dangle;
    this.rightLeg.rotation.x = kick + hang * 0.45 - dangle;
    this.forelegs.rotation.x =
      0.85 * Math.sin(phase + 0.4) * hop + 1.15 * leap + hang * 0.5;

    // They hang, flap with every hop and spread like wings in a long jump
    const blown = -0.55 * run - 0.2 * leap - pressed * 0.15;
    const flap = Math.max(0, -Math.cos(phase - 0.3)) * 0.55 * hop;
    const spread = 0.26 + 0.05 * run + flap + leap * 1.15;
    const twitch = Math.max(0, Math.sin(time * 1.7)) ** 24 * 0.3 * idle;
    this.leftEar.rotation.set(blown, 0, -spread - twitch);
    this.rightEar.rotation.set(blown, 0, spread + twitch * 0.3);
  }
}
