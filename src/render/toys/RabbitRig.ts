import * as THREE from 'three';
import { AnimalRig, type Gait } from './AnimalRig';
import { ball } from './shapes';
import type { UpgradeAnchors } from './upgradeVisuals';

const FUR = new THREE.Color(0x9d8d7f);
const FUR_DARK = new THREE.Color(0x85766a);
const WHITE = new THREE.Color(0xf7f0e4);
const PINK = new THREE.Color(0xe9a29a);
const NOSE = new THREE.Color(0xd9786f);
const WHISKER = new THREE.Color(0xfffaf0);

/** Height of the middle of the body above the ground. */
const BODY_Y = 0.62;
/** One hop is seven metres long [rad per metre]. */
const HOP = 0.9;

/** Live rabbit in a hurry. It is no toy, only as small as one. */
export class RabbitRig extends AnimalRig {
  readonly gripHeight = 1.3;
  protected override readonly upgradeAnchors: UpgradeAnchors = {
    sideX: 0.52,
    sideY: 0.74,
    sideHalfZ: 0.52,
    frontZ: -1.02,
    frontY: 0.42,
    wingZ: 0.8,
    wingY: 1.18,
    wingWidth: 1.02,
    exhaustZ: 0.98,
    exhaustY: 0.62,
    exhaustX: 0.3,
    crownY: 1.62,
    crownZ: -0.72,
  };
  private readonly body: THREE.Mesh;
  private readonly head: THREE.Mesh;
  private readonly leftEar: THREE.Mesh;
  private readonly rightEar: THREE.Mesh;
  private readonly forelegs: THREE.Mesh;
  private readonly leftLeg: THREE.Mesh;
  private readonly rightLeg: THREE.Mesh;

  constructor() {
    super();

    const body = this.buildGeometry((batch) => {
      batch.addGeometry(ball(0.5, 0.52, 0.56, 16).translate(0, 0.1, 0.44), FUR);
      batch.addGeometry(
        ball(0.45, 0.47, 0.86, 18).translate(0, 0.13, 0.08),
        FUR,
      );
      batch.addGeometry(
        ball(0.37, 0.42, 0.42, 14).translate(0, 0.16, -0.48),
        FUR,
      );
      batch.addGeometry(
        ball(0.28, 0.3, 0.3, 12).translate(0, 0.04, -0.66),
        WHITE,
      );
      batch.addGeometry(
        ball(0.36, 0.3, 0.74, 12).translate(0, -0.14, 0.04),
        WHITE,
      );
    });
    this.body = this.addPart('body', body, this.bodyTilt, 0, BODY_Y, 0);
    this.starter.position.set(0, 0.66, 0.1);
    this.body.add(this.starter);

    const head = this.buildGeometry((batch) => {
      batch.addGeometry(ball(0.33, 0.33, 0.4, 16), FUR);
      batch.addGeometry(
        ball(0.24, 0.24, 0.22, 12).translate(0, 0.07, -0.24),
        FUR,
      );
      for (const side of [-1, 1]) {
        batch.addGeometry(
          ball(0.16, 0.14, 0.17, 10).translate(side * 0.1, -0.1, -0.35),
          WHITE,
        );
        batch.addGeometry(
          ball(0.19, 0.17, 0.2, 10).translate(side * 0.2, -0.12, -0.08),
          WHITE,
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
              .translate(side * 0.16, -0.07, -0.42),
            WHISKER,
          );
        }
      }
      batch.addGeometry(
        ball(0.065, 0.045, 0.05, 8).translate(0, 0, -0.52),
        NOSE,
      );
      // Two big front teeth
      batch.addBox([-0.05, -0.005], [-0.27, -0.16], [-0.46, -0.43], WHITE);
      batch.addBox([0.005, 0.05], [-0.27, -0.16], [-0.46, -0.43], WHITE);
      this.addEyes(batch, 0.29, 0.08, -0.16, 0.095);
    });
    this.head = this.addPart('head', head, this.body, 0, 0.58, -0.76);

    const ear = this.buildGeometry((batch) => {
      batch.addGeometry(ball(0.12, 0.46, 0.06, 12).translate(0, 0.42, 0), FUR);
      batch.addGeometry(
        ball(0.075, 0.36, 0.035, 10).translate(0, 0.42, -0.04),
        PINK,
      );
    });
    const addEar = (name: string, side: number) =>
      this.addPart(name, ear, this.head, side * 0.15, 0.25, 0.04, false);
    this.leftEar = addEar('ear_l', -1);
    this.rightEar = addEar('ear_r', 1);

    const tail = this.buildGeometry((batch) => {
      batch.addGeometry(ball(0.19, 0.19, 0.17, 10), WHITE);
      batch.addGeometry(ball(0.15, 0.12, 0.13, 8).translate(0, 0.09, 0), FUR);
    });
    const tailMesh = this.addPart(
      'tail',
      tail,
      this.body,
      0,
      0.32,
      1.02,
      false,
    );

    const forelegs = this.buildGeometry((batch) => {
      for (const side of [-1, 1]) {
        batch.addGeometry(
          ball(0.1, 0.27, 0.12, 8).translate(side * 0.19, -0.2, 0),
          FUR,
        );
        batch.addGeometry(
          ball(0.1, 0.08, 0.17, 8).translate(side * 0.19, -0.44, -0.05),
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
      batch.addGeometry(ball(0.17, 0.33, 0.35, 12).translate(0, -0.1, 0), FUR);
      batch.addGeometry(
        ball(0.1, 0.2, 0.12, 8).translate(0, -0.36, 0.14),
        FUR_DARK,
      );
      // Long foot
      batch.addGeometry(
        ball(0.12, 0.085, 0.38, 10).translate(0, -0.535, -0.12),
        WHITE,
      );
    });
    const addLeg = (name: string, x: number) =>
      this.addPart(name, leg, this.body, x, 0, 0.46, false);
    this.leftLeg = addLeg('leg_l', -0.42);
    this.rightLeg = addLeg('leg_r', 0.42);

    const { body: trunk } = this;
    for (const [part, side] of [
      [this.leftEar, -1],
      [this.rightEar, 1],
    ] as const) {
      const facing = new THREE.Vector3(side * 0.45, 1, 0.1);
      this.addLosable(part, this.head, [side * 0.16, 0.3, 0.04], facing);
    }
    const back = new THREE.Vector3(0, 0.35, 1);
    this.addLosable(tailMesh, trunk, [0, 0.29, 0.97], back);
    const aside = new THREE.Vector3(1, 0, 0.1);
    this.addLosable(this.rightLeg, trunk, [0.5, 0.06, 0.48], aside);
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

    // Up while it listens, in the wind of the ride they lie down
    const back =
      0.12 +
      run * 0.95 -
      Math.cos(phase - 0.5) * 0.22 * hop +
      leap * 0.25 +
      pressed * 0.5;
    const twitch = Math.max(0, Math.sin(time * 1.7)) ** 24 * 0.4 * idle;
    this.leftEar.rotation.set(back + twitch, 0, 0.16);
    this.rightEar.rotation.set(back + 0.06, 0, -0.16 - twitch * 0.4);
  }
}
