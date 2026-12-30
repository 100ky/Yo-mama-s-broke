import * as THREE from 'three';
import { AnimalRig, type Gait } from './AnimalRig';
import { ball } from './shapes';
import type { UpgradeAnchors } from './upgradeVisuals';

const GINGER = new THREE.Color(0xcf7a35);
const WHITE = new THREE.Color(0xf8f0e2);
const BLACK = new THREE.Color(0x3a2f2b);
const PINK = new THREE.Color(0xe6a497);
const NOSE = new THREE.Color(0xcf7f74);

const BODY_Y = 0.5;
/** Tiny steps in quick succession [rad per metre]. */
const PATTER = 2.2;

/** Live guinea pig: a furry loaf on very short legs. */
export class GuineaPigRig extends AnimalRig {
  readonly gripHeight = 1.15;
  protected override readonly upgradeAnchors: UpgradeAnchors = {
    sideX: 0.6,
    sideY: 0.52,
    sideHalfZ: 0.66,
    frontZ: -1.44,
    frontY: 0.32,
    wingZ: 0.94,
    wingY: 0.98,
    wingWidth: 1.1,
    exhaustZ: 1.08,
    exhaustY: 0.5,
    exhaustX: 0.32,
    crownY: 1.16,
    crownZ: -0.86,
  };
  private readonly body: THREE.Mesh;
  private readonly head: THREE.Mesh;
  private readonly leftEar: THREE.Mesh;
  private readonly rightEar: THREE.Mesh;
  /** Front left, front right, rear left, rear right. */
  private readonly legs: readonly THREE.Mesh[];

  constructor() {
    super();

    const body = this.buildGeometry((batch) => {
      batch.addGeometry(
        ball(0.55, 0.46, 0.62, 16).translate(0, 0.08, 0.5),
        BLACK,
      );
      batch.addGeometry(
        ball(0.565, 0.475, 0.66, 16).translate(0, 0.08, 0),
        WHITE,
      );
      batch.addGeometry(
        ball(0.5, 0.45, 0.52, 16).translate(0, 0.1, -0.44),
        GINGER,
      );
      // Patches and a white belly
      batch.addGeometry(
        ball(0.24, 0.3, 0.3, 12).translate(0.36, 0.18, 0.02),
        GINGER,
      );
      batch.addGeometry(
        ball(0.4, 0.3, 0.95, 12).translate(0, -0.11, 0.02),
        WHITE,
      );
    });
    this.body = this.addPart('body', body, this.bodyTilt, 0, BODY_Y, 0);
    this.starter.position.set(0, 0.56, 0);
    this.body.add(this.starter);

    const head = this.buildGeometry((batch) => {
      batch.addGeometry(ball(0.41, 0.39, 0.46, 16), GINGER);
      // The blaze leads from the forehead to the blunt nose
      batch.addGeometry(
        ball(0.17, 0.37, 0.43, 12).translate(0, 0.045, -0.05),
        WHITE,
      );
      batch.addGeometry(
        ball(0.27, 0.23, 0.22, 12).translate(0, -0.08, -0.32),
        WHITE,
      );
      batch.addGeometry(
        ball(0.075, 0.05, 0.05, 8).translate(0, 0.02, -0.52),
        NOSE,
      );
      batch.addBox([-0.04, 0.04], [-0.22, -0.13], [-0.52, -0.49], WHITE);
      this.addEyes(batch, 0.355, 0.1, -0.15, 0.09);
      // Tuft that never lies down
      for (const [x, y, z] of [
        [0, 0.39, -0.06],
        [-0.08, 0.38, 0.06],
        [0.09, 0.39, 0.05],
        [0.01, 0.43, 0.02],
      ]) {
        batch.addGeometry(ball(0.1, 0.085, 0.12, 8).translate(x, y, z), WHITE);
      }
    });
    this.head = this.addPart('head', head, this.body, 0, 0.17, -0.86);

    const addEar = (name: string, side: number) => {
      const ear = this.buildGeometry((batch) => {
        batch.addGeometry(
          ball(0.17, 0.19, 0.045, 10).translate(side * 0.1, 0, 0),
          BLACK,
        );
        batch.addGeometry(
          ball(0.12, 0.135, 0.03, 10).translate(side * 0.1, 0, -0.035),
          PINK,
        );
      });
      const mesh = this.addPart(
        name,
        ear,
        this.head,
        side * 0.3,
        0.24,
        0.05,
        false,
      );
      mesh.rotation.y = side * 0.25;
      return mesh;
    };
    this.leftEar = addEar('ear_l', -1);
    this.rightEar = addEar('ear_r', 1);

    const leg = this.buildGeometry((batch) => {
      batch.addGeometry(ball(0.13, 0.2, 0.15, 8).translate(0, -0.1, 0), WHITE);
      batch.addGeometry(
        ball(0.12, 0.06, 0.18, 8).translate(0, -0.29, -0.06),
        PINK,
      );
    });
    this.legs = [
      [-0.3, -0.55],
      [0.3, -0.55],
      [-0.36, 0.56],
      [0.36, 0.56],
    ].map(([x, z], i) =>
      this.addPart(`leg_${i}`, leg, this.body, x, -0.14, z, false),
    );

    for (const [part, side] of [
      [this.leftEar, -1],
      [this.rightEar, 1],
    ] as const) {
      const facing = new THREE.Vector3(side * 0.85, 0.8, 0);
      this.addLosable(part, this.head, [side * 0.31, 0.27, 0.05], facing);
    }
    const right = new THREE.Vector3(1, -0.15, -0.2);
    this.addLosable(this.legs[1], this.body, [0.47, -0.02, -0.52], right);
    const left = new THREE.Vector3(-1, -0.15, 0.1);
    this.addLosable(this.legs[2], this.body, [-0.54, -0.02, 0.54], left);
  }

  protected move({ driven, run, leap, hang, strokes, time }: Gait): void {
    const phase = driven * PATTER;
    const step = run * (1 - leap) * (1 - hang);
    const idle = (1 - run) * (1 - leap);
    const pressed = Math.sin((strokes % 1) * Math.PI);
    const { body, head } = this;
    body.position.y =
      BODY_Y +
      Math.abs(Math.sin(phase)) * 0.07 * step +
      Math.sin(time * 3.6) * 0.012 * idle -
      pressed * 0.06;
    body.rotation.x = leap * 0.16 + hang * 0.18;
    body.rotation.y = Math.sin(phase) * 0.07 * step;
    body.rotation.z = Math.cos(phase) * 0.05 * step;
    head.rotation.x =
      Math.sin(phase * 2) * 0.05 * step + Math.sin(time * 9.5) * 0.04 * idle;
    head.rotation.y =
      -Math.sin(phase) * 0.09 * step + Math.sin(time * 1.1) * 0.2 * idle;

    for (let i = 0; i < this.legs.length; i += 1) {
      // Opposite corners step together
      const swing = i === 0 || i === 3 ? 1 : -1;
      const isFront = i < 2;
      this.legs[i].rotation.x =
        swing * Math.sin(phase) * 0.85 * step +
        leap * (isFront ? 1.1 : -1.1) +
        hang * swing * Math.sin(time * 14) * 0.5;
    }

    const flap =
      0.35 -
      Math.abs(Math.sin(phase)) * 0.35 * step -
      leap * 0.8 +
      pressed * 0.3;
    this.leftEar.rotation.z = flap;
    this.rightEar.rotation.z = -flap;
  }
}
