import * as THREE from 'three';
import type { Track, TrackObstacle } from '../sim/track';
import {
  FIXED_DT,
  type MovableSnapshot,
  type WorldSnapshot,
} from '../sim/types';
import {
  createAlarmClock,
  createRubberDuck,
  createSlipper,
  createToiletRoll,
  type Part,
} from './household';
import { SceneryBatch } from './SceneryBatch';

const color = (hex: number) => new THREE.Color(hex);
const NO_TINT = color(0xffffff);
const CREAM = color(0xf1e6c8);
const RED = color(0xc23a2c);
const YELLOW = color(0xf2b632);
const TEAL = color(0x4b8a8a);
const METAL = color(0xc4c2ba);
const FOIL = color(0xd9dee4);
const FOIL_BLUE = color(0x3f6fb0);
const MILK = color(0xfdfaf0);
const BRINE = color(0xc8cf7e);
const PICKLE_DARK = color(0x4c7c2c);
const PICKLE_LIGHT = color(0x639438);
const CARROT = color(0xd96e28);
const DILL = color(0x3a5422);
const SACK = color(0xe8dcc2);
const SACK_DARK = color(0xd4c39e);
const BOX_CARD = color(0xd9c293);
const BOX_LID = color(0x3a4a66);
const PAINTED_WOOD = [0xb9412f, 0xf1e6c8, 0x3f7486].map(color);

/** A thing that a car hits rocks on its bottom: a damped spring. */
const ROCK_STIFFNESS = 190;
const ROCK_DAMPING = 6;
const ROCK_KICK = 1.5;
const MAX_ROCK_KICK = 5;
/** Light things also hop [part of the speed that they get, m/s, m/s²]. */
const HOP_PART = 0.3;
const MAX_HOP = 6;
const HOP_GRAVITY = 24;
/** A slower change of speed is only friction [m/s]. */
const MIN_KICK = 0.8;
/** From here it is a few pixels in the haze [m]. */
const SIGHT = 95;
/** Nothing moves this far in a tick, it was put back instead [m]. */
const PUT_BACK = 3;

function cylinder(
  top: number,
  bottom: number,
  height: number,
  y: number,
  segments = 12,
): THREE.BufferGeometry {
  return new THREE.CylinderGeometry(top, bottom, height, segments).translate(
    0,
    y + height / 2,
    0,
  );
}

function box(
  width: number,
  height: number,
  depth: number,
  y: number,
  yaw = 0,
): THREE.BufferGeometry {
  return new THREE.BoxGeometry(width, height, depth)
    .rotateY(yaw)
    .translate(0, y + height / 2, 0);
}

function createPickleJar(radius: number, height: number): Part[] {
  const body = height * 0.78;
  const lid = body + height * 0.14;
  const parts: Part[] = [
    [cylinder(radius * 0.86, radius * 0.86, body * 0.9, 0.03, 10), BRINE],
    [
      cylinder(radius * 0.2, radius * 0.2, 0.12, 0, 8)
        .rotateZ(Math.PI / 2 - 0.15)
        .translate(radius * 0.7, body * 0.42, radius * 0.12),
      CARROT,
    ],
    [
      cylinder(0.05, 0.05, body * 0.68, 0, 4)
        .rotateZ(0.28)
        .translate(-radius * 0.35, body * 0.14, -radius * 0.35),
      DILL,
    ],
    // Paper label
    [cylinder(radius * 1.01, radius * 1.01, body * 0.28, body * 0.36), CREAM],
    [
      cylinder(radius * 1.02, radius * 1.02, body * 0.07, body * 0.385),
      PICKLE_DARK,
    ],
    [cylinder(radius * 0.84, radius * 0.86, height * 0.09, lid), RED],
  ];
  for (const [i, [x, z, leanX, leanZ, tall]] of [
    [-0.4, -0.2, 0.16, 0.12, 0.66],
    [0.36, -0.3, -0.14, 0.15, 0.7],
    [-0.12, 0.42, 0.12, -0.18, 0.62],
    [0.34, 0.34, -0.18, -0.12, 0.58],
    [0.02, -0.05, 0.08, -0.06, 0.74],
    [-0.46, 0.18, -0.1, 0.18, 0.52],
  ].entries()) {
    parts.push([
      new THREE.CapsuleGeometry(radius * 0.17, body * tall * 0.6, 2, 6)
        .rotateX(leanX)
        .rotateZ(leanZ)
        .translate(x * radius, body * (0.28 + tall * 0.25), z * radius),
      i % 2 === 0 ? PICKLE_DARK : PICKLE_LIGHT,
    ]);
  }
  return parts;
}

function createPickleGlass(radius: number, height: number): Part[] {
  const body = height * 0.78;
  return [
    [cylinder(radius, radius, body, 0), NO_TINT],
    [cylinder(radius * 0.8, radius, height * 0.14, body), NO_TINT],
  ];
}

/** Old returnable bottle with a cap made of striped foil. */
function createMilkBottle(radius: number, height: number): Part[] {
  const parts: Part[] = [
    [cylinder(radius * 0.92, radius * 0.92, height * 0.54, 0.05), MILK],
    [
      cylinder(radius * 0.46, radius * 0.92, height * 0.17, height * 0.55),
      MILK,
    ],
    [cylinder(radius * 0.46, radius * 0.46, height * 0.2, height * 0.72), MILK],
    [cylinder(radius * 0.6, radius * 0.64, height * 0.07, height * 0.93), FOIL],
  ];
  for (let i = 0; i < 8; i += 1) {
    parts.push([
      new THREE.BoxGeometry(radius * 0.16, height * 0.074, 0.05)
        .translate(0, height * 0.965, radius * 0.6)
        .rotateY((i * Math.PI) / 4),
      FOIL_BLUE,
    ]);
  }
  return parts;
}

function createMilkGlass(radius: number, height: number): Part[] {
  return [
    [cylinder(radius, radius, height * 0.56, 0), NO_TINT],
    [cylinder(radius * 0.54, radius, height * 0.18, height * 0.56), NO_TINT],
    [
      cylinder(radius * 0.54, radius * 0.54, height * 0.19, height * 0.74),
      NO_TINT,
    ],
  ];
}

function createFlourSack(width: number, depth: number, height: number): Part[] {
  return [
    [
      new THREE.SphereGeometry(1, 12, 8)
        .scale(width * 0.95, height * 0.5, depth * 0.92)
        .translate(0, height * 0.45, 0),
      SACK,
    ],
    [
      cylinder(width * 0.52, width * 0.68, height * 0.26, height * 0.71, 9),
      SACK_DARK,
    ],
    [
      new THREE.TorusGeometry(width * 0.56, 0.08, 4, 10)
        .rotateX(Math.PI / 2)
        .translate(0, height * 0.74, 0),
      RED,
    ],
  ];
}

/** Two cans and a third one on top of them. */
function createCans(radius: number, height: number): Part[] {
  const parts: Part[] = [];
  for (const [x, y, z, label] of [
    [-radius * 0.85, 0, -radius * 0.2, RED],
    [radius * 0.82, 0, radius * 0.25, TEAL],
    [0, height, 0, YELLOW],
  ] as const) {
    parts.push(
      [cylinder(radius, radius, height, y, 10).translate(x, 0, z), METAL],
      [
        cylinder(
          radius * 1.02,
          radius * 1.02,
          height * 0.72,
          y + height * 0.14,
          10,
        ).translate(x, 0, z),
        label,
      ],
    );
  }
  return parts;
}

/** Everything looks to -Z, which is where the track leads. */
function createParts({
  kind,
  halfWidth,
  halfDepth,
  height,
}: TrackObstacle): Part[] {
  const [width, depth] = [halfWidth * 2, halfDepth * 2];
  switch (kind) {
    case 'pickle-jar':
      return createPickleJar(halfWidth * 0.96, height);
    case 'milk-bottle':
      return createMilkBottle(halfWidth * 0.96, height);
    case 'flour-sack':
      return createFlourSack(halfWidth, halfDepth, height);
    case 'tin-can':
      return createCans(halfWidth * 0.5, height * 0.55);
    case 'shoe-box':
      return [
        [box(width * 0.97, height * 0.8, depth * 0.97, 0), BOX_CARD],
        [box(width, height * 0.26, depth, height * 0.74, 0.14), BOX_LID],
      ];
    case 'toy-tower':
      return PAINTED_WOOD.map((paint, i) => {
        const side = halfWidth * (1.9 - i * 0.28);
        const tier = height / PAINTED_WOOD.length;
        return [box(side, tier, side, i * tier, (i - 1) * 0.22), paint];
      });
    case 'rubber-duck':
      // It looks back at those who are coming
      return createRubberDuck(height).map(([shape, paint]) => [
        shape.rotateY(Math.PI - 0.6),
        paint,
      ]);
    case 'toilet-roll':
      return createToiletRoll(halfWidth, height);
    case 'slipper':
      return createSlipper(depth, 10).map(([shape, paint]) => [
        shape.rotateY(0.2),
        paint,
      ]);
    case 'alarm-clock':
      return createAlarmClock(height).map(([shape, paint]) => [
        shape.rotateY(Math.PI),
        paint,
      ]);
    case 'block':
      return [
        [box(width, height * 0.55, depth, 0), RED],
        [box(width * 0.92, height * 0.45, depth * 0.92, height * 0.55), CREAM],
      ];
  }
}

function createGlass({ kind, halfWidth, height }: TrackObstacle): Part[] {
  if (kind === 'pickle-jar') return createPickleGlass(halfWidth * 0.96, height);
  if (kind === 'milk-bottle') return createMilkGlass(halfWidth * 0.96, height);
  return [];
}

function merge(parts: readonly Part[]): THREE.BufferGeometry {
  const batch = new SceneryBatch();
  for (const [shape, paint] of parts) batch.addGeometry(shape, paint);
  return batch.build();
}

interface Thing {
  mesh: THREE.Mesh;
  /** Tall and narrow things rock more. */
  slenderness: number;
  halfWidth: number;
  /** Speed on the plan in the last tick [m/s]. */
  speedX: number;
  speedZ: number;
  /** How far the top leans to +X and +Z [rad], and how fast. */
  leanX: number;
  leanZ: number;
  leanSpeedX: number;
  leanSpeedZ: number;
  hop: number;
  hopSpeed: number;
}

/** Things standing on the road. Cars shove them, so each is drawn on its own. */
export class RoadThings {
  readonly root = new THREE.Group();
  /** In the order of snapshot.movables. */
  private readonly things: readonly Thing[];
  private readonly solidMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.45,
    metalness: 0.14,
  });
  private readonly glassMaterial = new THREE.MeshStandardMaterial({
    color: 0xe2f5e6,
    transparent: true,
    opacity: 0.34,
    roughness: 0.08,
    metalness: 0.12,
    depthWrite: false,
  });
  private readonly axis = new THREE.Vector3();
  private readonly lean = new THREE.Matrix4();

  constructor({ obstacles, samples, spacing }: Track) {
    this.root.name = 'things_root';
    this.things = obstacles.map((obstacle) => {
      const { distance, lateral, halfWidth, height } = obstacle;
      const mesh = new THREE.Mesh(
        merge(createParts(obstacle)),
        this.solidMaterial,
      );
      mesh.name = 'road_thing';
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;

      const glass = createGlass(obstacle);
      if (glass.length > 0) {
        const shell = new THREE.Mesh(merge(glass), this.glassMaterial);
        shell.name = 'road_thing_glass';
        shell.renderOrder = 2;
        shell.matrixAutoUpdate = false;
        mesh.add(shell);
      }

      // Where it stands until the first snapshot
      const { x, y, z, dirX, dirZ } =
        samples[Math.floor(distance / spacing) % samples.length];
      mesh.matrix
        .makeRotationY(Math.atan2(-dirX, -dirZ))
        .setPosition(x - dirZ * lateral, y, z + dirX * lateral);
      mesh.matrixWorldNeedsUpdate = true;
      this.root.add(mesh);
      return {
        mesh,
        slenderness: height / (2 * halfWidth),
        halfWidth,
        speedX: 0,
        speedZ: 0,
        leanX: 0,
        leanZ: 0,
        leanSpeedX: 0,
        leanSpeedZ: 0,
        hop: 0,
        hopSpeed: 0,
      };
    });
  }

  /** Draws the moment between two ticks; `dt` is the length of the frame [s]. */
  sync(
    prev: WorldSnapshot,
    curr: WorldSnapshot,
    alpha: number,
    dt: number,
  ): void {
    for (let i = 0; i < this.things.length; i += 1) {
      const to = curr.movables[i];
      const from = prev.movables[i];
      if (from && to) this.move(this.things[i], from, to, alpha, dt);
    }
  }

  private move(
    thing: Thing,
    from: MovableSnapshot,
    to: MovableSnapshot,
    alpha: number,
    dt: number,
  ): void {
    let { x, y, z } = to.position;
    let { yaw } = to;
    const dx = x - from.position.x;
    const dz = z - from.position.z;
    if (Math.hypot(dx, dz) < PUT_BACK) {
      this.kick(thing, dx / FIXED_DT, dz / FIXED_DT);
      const back = 1 - alpha;
      const turn = yaw - from.yaw;
      x -= dx * back;
      y -= (y - from.position.y) * back;
      z -= dz * back;
      yaw -= Math.atan2(Math.sin(turn), Math.cos(turn)) * back;
    }
    this.swing(thing, Math.min(dt, 1 / 30));

    const angle = Math.hypot(thing.leanX, thing.leanZ);
    const { matrix } = thing.mesh;
    matrix.makeRotationY(yaw);
    if (angle > 1e-4) {
      // It stands on the edge of its bottom while it leans
      this.axis.set(thing.leanZ / angle, 0, -thing.leanX / angle);
      matrix.premultiply(this.lean.makeRotationAxis(this.axis, angle));
      y += Math.sin(angle) * thing.halfWidth * 0.8;
    }
    matrix.setPosition(x, y + thing.hop, z);
    thing.mesh.matrixWorldNeedsUpdate = true;
  }

  /** The bottom shoots off and the top stays behind. */
  private kick(thing: Thing, speedX: number, speedZ: number): void {
    const gainX = speedX - thing.speedX;
    const gainZ = speedZ - thing.speedZ;
    const isPushed =
      Math.hypot(speedX, speedZ) > Math.hypot(thing.speedX, thing.speedZ);
    thing.speedX = speedX;
    thing.speedZ = speedZ;
    const gain = Math.hypot(gainX, gainZ);
    if (!isPushed || gain < MIN_KICK) return;
    const strength =
      Math.min(MAX_ROCK_KICK, gain * thing.slenderness * ROCK_KICK) / gain;
    thing.leanSpeedX -= gainX * strength;
    thing.leanSpeedZ -= gainZ * strength;
    if (gain > MIN_KICK * 4) {
      thing.hopSpeed = Math.min(MAX_HOP, gain * HOP_PART);
    }
  }

  private swing(thing: Thing, dt: number): void {
    const damping = Math.exp(-ROCK_DAMPING * dt);
    thing.leanSpeedX =
      (thing.leanSpeedX - thing.leanX * ROCK_STIFFNESS * dt) * damping;
    thing.leanSpeedZ =
      (thing.leanSpeedZ - thing.leanZ * ROCK_STIFFNESS * dt) * damping;
    thing.leanX += thing.leanSpeedX * dt;
    thing.leanZ += thing.leanSpeedZ * dt;
    thing.hopSpeed -= HOP_GRAVITY * dt;
    thing.hop = Math.max(0, thing.hop + thing.hopSpeed * dt);
    if (thing.hop === 0) thing.hopSpeed = Math.max(0, thing.hopSpeed);
  }

  /** They can be shoved to another room, so only the distance decides. */
  hideFar(camera: THREE.Vector3): void {
    for (const { mesh } of this.things) {
      const { elements } = mesh.matrix;
      const distance = Math.hypot(
        elements[12] - camera.x,
        elements[14] - camera.z,
      );
      mesh.visible = distance < SIGHT;
    }
  }

  dispose(): void {
    this.root.removeFromParent();
    this.root.traverse((mesh) => {
      if (mesh instanceof THREE.Mesh) mesh.geometry.dispose();
    });
    this.solidMaterial.dispose();
    this.glassMaterial.dispose();
  }
}
