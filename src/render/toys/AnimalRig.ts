import * as THREE from 'three';
import type { CarSnapshot } from '../../sim/types';
import { CarVisualRig } from '../CarVisualRig';
import type { SceneryBatch } from '../SceneryBatch';
import { ball } from './shapes';

const EYE = new THREE.Color(0x1d1512);
const EYE_RIM = new THREE.Color(0xf6ecd9);
const CATCHLIGHT = new THREE.Color(0xffffff);
const PLASTER = new THREE.Color(0xe3a878);
const PLASTER_PAD = new THREE.Color(0xf8efe0);

const UP = new THREE.Vector3(0, 1, 0);

/** The legs go at their full swing from here [m/s]. */
const FULL_PACE = 9;

/** How the animal moves at the moment; all parts from 0 to 1. */
export interface Gait {
  /** Distance from the start line [m]. */
  driven: number;
  /** 0 stands, 1 runs. */
  run: number;
  /** 0 on the ground, 1 stretched out in a long jump. */
  leap: number;
  /** 0 on its own feet, 1 hanging in a hand. */
  hang: number;
  /** Strokes along its back before the start; whole numbers between them. */
  strokes: number;
  /** Goes on even when the animal stands [s]. */
  time: number;
}

/**
 * Pet that races against the toys. It has nothing to wind up, so children stroke
 * it instead. Lost parts leave a plaster behind and do not hurt.
 */
export abstract class AnimalRig extends CarVisualRig {
  readonly key = null;
  readonly starterKind = 'pet' as const;
  readonly starter = new THREE.Object3D();
  /** Nobody screws exhausts and bumpers to an animal. */
  protected override readonly upgradeAnchors = null;
  private plaster: THREE.BufferGeometry | null = null;
  private readonly wounds: { part: THREE.Mesh; plaster: THREE.Mesh }[] = [];
  private readonly gait: Gait = {
    driven: 0,
    run: 0,
    leap: 0,
    hang: 0,
    strokes: 0,
    time: 0,
  };

  constructor() {
    super(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }));
  }

  protected abstract move(gait: Gait): void;

  protected animate(
    driven: number,
    { isHeld, isGrounded }: CarSnapshot,
    dt: number,
  ): void {
    const { gait } = this;
    const pace = dt > 0 ? Math.abs(driven - gait.driven) / dt : 0;
    const follow = (value: number, goal: number, rate: number) =>
      value + (goal - value) * (1 - Math.exp(-rate * dt));
    gait.driven = driven;
    gait.time += dt;
    gait.strokes = this.windUp;
    gait.run = follow(gait.run, Math.min(1, pace / FULL_PACE), 10);
    gait.hang = follow(gait.hang, isHeld ? 1 : 0, 12);
    gait.leap = follow(gait.leap, isGrounded || isHeld ? 0 : 1, 9);
    this.move(gait);
    for (const { part, plaster } of this.wounds) {
      plaster.visible = !part.visible;
    }
  }

  /** Eyes on both sides of the head; the places are for the right one. */
  protected addEyes(
    batch: SceneryBatch,
    x: number,
    y: number,
    z: number,
    radius: number,
    rim = EYE_RIM,
  ): void {
    for (const side of [-1, 1]) {
      batch.addGeometry(
        ball(radius * 0.7, radius * 1.18, radius * 1.18, 12).translate(
          side * (x - radius * 0.12),
          y,
          z,
        ),
        rim,
      );
      batch.addGeometry(
        ball(radius * 0.8, radius, radius, 12).translate(side * x, y, z),
        EYE,
      );
      batch.addGeometry(
        ball(radius * 0.26, radius * 0.3, radius * 0.3, 6).translate(
          side * (x + radius * 0.62),
          y + radius * 0.38,
          z - radius * 0.36,
        ),
        CATCHLIGHT,
      );
    }
  }

  /**
   * Registers a part that can fall off. A plaster shows up in its place, on the
   * skin at the given point and with its back to `facing`.
   */
  protected addLosable(
    part: THREE.Mesh,
    parent: THREE.Object3D,
    [x, y, z]: readonly [number, number, number],
    facing: THREE.Vector3,
  ): void {
    this.registerDetachable(part);
    this.plaster ??= this.buildGeometry((batch) => {
      for (const yaw of [Math.PI / 4, -Math.PI / 4]) {
        batch.addGeometry(
          new THREE.BoxGeometry(0.34, 0.035, 0.1).rotateY(yaw),
          PLASTER,
        );
      }
      batch.addBox([-0.05, 0.05], [0.01, 0.03], [-0.05, 0.05], PLASTER_PAD);
    });
    const mesh = this.addPart(
      `plaster_${part.name}`,
      this.plaster,
      parent,
      x,
      y,
      z,
      false,
    );
    mesh.quaternion.setFromUnitVectors(UP, facing.normalize());
    mesh.visible = false;
    this.wounds.push({ part, plaster: mesh });
  }
}
