import * as THREE from 'three';
import { createPrng } from '../../sim/prng';
import type { CarSnapshot } from '../../sim/types';
import { addParts, createRubberDuck } from '../household';
import { SceneryBatch } from '../SceneryBatch';
import { createSoapBubbleTexture } from '../textures';
import { ball } from '../toys/shapes';
import { createBasin } from './furniture';
import { FLOOR_Y } from './Room';
import type { Surface } from './supports';

/** Cast-iron bathtub on feet; the track runs along it on boards and jumps. */
const CENTRE_X = -230;
const CENTRE_Z = 45;
const HALF_X = 13;
const HALF_Z = 31;
const RIM_Y = 18;
const WATER_Y = 15.6;
/** The foam reaches higher than the water; a toy that falls in is gone here. */
const FOAM_Y = 17.6;

export const BATHTUB: Surface = {
  x: [CENTRE_X - HALF_X, CENTRE_X + HALF_X],
  z: [CENTRE_Z - HALF_Z, CENTRE_Z + HALF_Z],
  y: RIM_Y,
  isOpen: true,
};

const color = (hex: number) => new THREE.Color(hex);
const ENAMEL = color(0xf1efe6);
const IRON = color(0xb7a98a);
const WATER = color(0x86c4c4);
const FOAM = [0xffffff, 0xf3f8f8, 0xe4f0f1].map(color);

/** Where the ducks float: on both sides of the jump and at the ends. */
const DUCKS: readonly (readonly [
  x: number,
  z: number,
  size: number,
  yaw: number,
])[] = [
  [-238.7, 46, 5.4, -2.2],
  [-221.4, 41, 4.6, 2.4],
  [-221.5, 63, 5, 2.9],
  [-238.6, 27, 4.2, -2.7],
];
const DUCK_SIZE = 5;

const BUBBLES = 22;
/** Crown of foam that a falling toy throws up. */
const DROPS = 18;
const SPLASH_SECONDS = 0.95;
const UP = new THREE.Vector3(0, 1, 0);

/** The tub and the foam in it. The boards across it belong to the supports. */
export function addBathtub(batch: SceneryBatch): void {
  const add = (part: THREE.BufferGeometry, paint: THREE.Color) =>
    batch.addGeometry(part.translate(CENTRE_X, 0, CENTRE_Z), paint);
  add(
    createBasin([
      [3, 8, 22],
      [5.4, 10.6, 27],
      [11, 11.7, 29.4],
      [RIM_Y - 1, 12, 30],
      [RIM_Y - 0.8, HALF_X, HALF_Z],
      [RIM_Y, HALF_X, HALF_Z],
      [RIM_Y, 11.6, 29.6],
      [WATER_Y - 1, 11.3, 29.2],
    ]),
    ENAMEL,
  );
  add(
    createBasin([
      [WATER_Y, 11.5, 29.4],
      [WATER_Y, 0.1, 0.1],
    ]),
    WATER,
  );
  for (const side of [-1, 1]) {
    for (const end of [-1, 1]) {
      // Lion's paws
      add(ball(1.7, 2.4, 1.7, 8).translate(side * 8, 2.6, end * 21), IRON);
      add(
        ball(1.8, 0.9, 2.2, 8).translate(side * 8.8, FLOOR_Y + 0.8, end * 21.8),
        IRON,
      );
    }
  }

  const prng = createPrng(33);
  for (let i = 0; i < 54; i += 1) {
    // Pushed to the sides, where the ducks are
    const across = Math.sign(prng.range(-1, 1)) * prng.next() ** 0.6;
    const size = prng.range(1.8, 3.3);
    add(
      ball(size, size * 0.62, size, 7)
        .rotateY(i)
        .translate(
          across * (11.2 - size),
          WATER_Y + prng.range(-0.2, 0.5),
          prng.range(-1, 1) * (28.6 - size),
        ),
      FOAM[i % FOAM.length],
    );
  }
}

/** What moves in the bathtub: ducks, soap bubbles and the splashes. */
export class BathFoam {
  readonly root = new THREE.Group();
  private readonly ducks: THREE.InstancedMesh;
  /** Bubbles and the drops of the last splash. */
  private readonly bubbles: THREE.InstancedMesh;
  private readonly areWet: boolean[] = [];
  private splashX = 0;
  private splashZ = 0;
  private splashTime = Number.NEGATIVE_INFINITY;
  private time = 0;

  private readonly bubbleTexture = createSoapBubbleTexture();
  private readonly matrix = new THREE.Matrix4();
  private readonly position = new THREE.Vector3();
  private readonly scale = new THREE.Vector3();
  private readonly turn = new THREE.Euler();

  constructor() {
    this.root.name = 'bath_foam';
    const duck = new SceneryBatch();
    addParts(duck, createRubberDuck(DUCK_SIZE), { x: 0, y: -0.7, z: 0 });
    this.ducks = this.addSwarm(
      'bath_ducks',
      duck.build(),
      new THREE.MeshLambertMaterial({ vertexColors: true }),
      DUCKS.length,
    );
    this.bubbles = this.addSwarm(
      'bath_bubbles',
      new THREE.PlaneGeometry(2, 2),
      new THREE.MeshBasicMaterial({
        map: this.bubbleTexture,
        transparent: true,
        depthWrite: false,
      }),
      BUBBLES + DROPS,
    );
    this.animate(0, UP);
  }

  private addSwarm(
    name: string,
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    count: number,
  ): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.name = name;
    // Everything stays above the tub, which does not move
    mesh.boundingBox = new THREE.Box3(
      new THREE.Vector3(CENTRE_X - HALF_X, RIM_Y - 4, CENTRE_Z - HALF_Z),
      new THREE.Vector3(CENTRE_X + HALF_X, RIM_Y + 28, CENTRE_Z + HALF_Z),
    );
    mesh.boundingSphere = mesh.boundingBox.getBoundingSphere(
      new THREE.Sphere(),
    );
    this.root.add(mesh);
    return mesh;
  }

  animate(dt: number, camera: THREE.Vector3): void {
    this.time += dt;
    const { time, matrix, scale, turn, position } = this;
    for (let i = 0; i < DUCKS.length; i += 1) {
      const [x, z, size, yaw] = DUCKS[i];
      const phase = i * 1.9;
      turn.set(
        Math.sin(time * 1.3 + phase) * 0.07,
        yaw + Math.sin(time * 0.35 + phase) * 0.3,
        Math.sin(time * 1.1 + phase * 2) * 0.09,
      );
      matrix
        .makeRotationFromEuler(turn)
        .scale(scale.setScalar(size / DUCK_SIZE))
        .setPosition(x, FOAM_Y + Math.sin(time * 1.6 + phase) * 0.22, z);
      this.ducks.setMatrixAt(i, matrix);
    }
    this.ducks.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < BUBBLES; i += 1) {
      const risen = (time * 0.13 + i * 0.373) % 1;
      // They swell, and burst before they get to the ceiling
      const size = (0.3 + (i % 4) * 0.16) * Math.min(1, risen * 6);
      const isWhole = risen < 0.96;
      position.set(
        CENTRE_X +
          (((i * 7.3) % 21) - 10.5) +
          Math.sin(time * 0.9 + i * 2.1) * 1.6 * risen,
        FOAM_Y + risen * 25,
        CENTRE_Z +
          (((i * 17.9) % 54) - 27) +
          Math.cos(time * 0.7 + i) * 1.6 * risen,
      );
      this.showBubble(i, isWhole ? size : 0, camera);
    }

    const elapsed = time - this.splashTime;
    for (let i = 0; i < DROPS; i += 1) {
      const angle = (i * 2 * Math.PI) / DROPS;
      const reach = 1.4 + (2.6 + (i % 3) * 1.7) * elapsed;
      const height = (8 + (i % 2) * 4) * elapsed - 13 * elapsed * elapsed;
      const isFlying = elapsed < SPLASH_SECONDS && height > -0.5;
      position.set(
        this.splashX + Math.cos(angle) * reach,
        FOAM_Y + height,
        this.splashZ + Math.sin(angle) * reach,
      );
      const size = isFlying ? 0.45 + (i % 3) * 0.2 : 0;
      this.showBubble(BUBBLES + i, size, camera);
    }
    this.bubbles.instanceMatrix.needsUpdate = true;
  }

  /** Puts a flat picture of a bubble at `position` and turns it to the camera. */
  private showBubble(index: number, size: number, camera: THREE.Vector3): void {
    this.matrix
      .lookAt(camera, this.position, UP)
      .scale(this.scale.setScalar(size))
      .setPosition(this.position);
    this.bubbles.setMatrixAt(index, this.matrix);
  }

  /** The foam splashes when a toy falls in and when a hand takes it out. */
  followCars(cars: readonly CarSnapshot[]): void {
    for (let i = 0; i < cars.length; i += 1) {
      const { x, y, z } = cars[i].position;
      const isWet =
        Math.abs(x - CENTRE_X) < HALF_X &&
        Math.abs(z - CENTRE_Z) < HALF_Z &&
        y < FOAM_Y + 0.6;
      if (isWet !== (this.areWet[i] ?? false)) {
        this.splashX = x;
        this.splashZ = z;
        this.splashTime = this.time;
      }
      this.areWet[i] = isWet;
    }
  }

  dispose(): void {
    for (const { geometry, material } of [this.ducks, this.bubbles]) {
      geometry.dispose();
      if (!Array.isArray(material)) material.dispose();
    }
    this.ducks.dispose();
    this.bubbles.dispose();
    this.bubbleTexture.dispose();
  }
}
