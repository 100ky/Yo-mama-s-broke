import * as THREE from 'three';
import type { Prng } from '../../sim/prng';
import { addParts, createToiletRoll } from '../household';
import { SceneryBatch } from '../SceneryBatch';
import { ball } from '../toys/shapes';
import { addBathtub } from './Bathtub';
import {
  createBasin,
  createCabinets,
  createRadiator,
  createWindow,
  place,
} from './furniture';
import { addBoxes, addWall, CEILING, FLOOR_Y, type Range, WHITE } from './Room';

/*
 * Bathroom next to the children's room. AQUARIUM_TRACK climbs along its south
 * wall, turns above the bathtub at the west one and goes down along the north one.
 */
export const BATH_WEST = -244;
/** The wall to the children's room as seen from here. */
export const BATH_EAST = -145;
export const BATH_NORTH = -42;
export const BATH_SOUTH = 118;
/** Tiles reach up to here, the wall above them is painted. */
const TILES_TOP = 46;

export const BATH_WINDOW = { x: -166, y: 38, size: [30, 24] } as const;

const color = (hex: number) => new THREE.Color(hex);
const PAINT = color(0xdfe5d3);
const PAINTED_LINE = color(0x4f8f92);
const ENAMEL = color(0xf1efe6);
const ENAMEL_SHADE = color(0xd3d3c8);
const CHROME = color(0xb9bfc0);
const BLACK = color(0x2a2726);
const BAKELITE = color(0x4a2f22);
const WOOD = color(0xb98348);
const WICKER = color(0xc79a5a);
const WICKER_DARK = color(0x9a7038);
const GLASS = color(0x35505c);
const MIRROR = color(0xc3d6da);
const WATER = color(0x86c4c4);
const FLAME = color(0x5aa9e6);
const RED = color(0xc23a2c);
const ORANGE = color(0xd9763a);
const MUSTARD = color(0xe0ac3c);
const TEAL = color(0x4f8f92);
const PINK = color(0xd98d92);
const LINEN = color(0xf4f0e4);
const LAUNDRY = [RED, LINEN, TEAL, MUSTARD, PINK, LINEN, ORANGE];

/** How much steam is around a camera: none behind the door, all of it inside. */
export function getSteam({ x }: THREE.Vector3): number {
  return THREE.MathUtils.smoothstep(-x, 126, 164);
}

/** Tiled walls with a painted part above; the doorways lead to the children. */
export function addBathroomWalls(
  tiles: SceneryBatch,
  painted: SceneryBatch,
  doorways: readonly Range[],
  doorTop: number,
): void {
  const add = (
    from: readonly [number, number],
    to: readonly [number, number],
    bottom = FLOOR_Y,
  ) => {
    if (bottom < TILES_TOP) {
      addWall(tiles, from, to, WHITE, bottom, TILES_TOP);
      addWall(painted, from, to, PAINTED_LINE, TILES_TOP, TILES_TOP + 1);
    }
    addWall(painted, from, to, PAINT, Math.max(bottom, TILES_TOP + 1), CEILING);
  };
  add([BATH_EAST, BATH_SOUTH], [BATH_WEST, BATH_SOUTH]);
  add([BATH_WEST, BATH_SOUTH], [BATH_WEST, BATH_NORTH]);
  add([BATH_WEST, BATH_NORTH], [BATH_EAST, BATH_NORTH]);
  let wallFrom = BATH_NORTH;
  for (const [from, to] of doorways) {
    add([BATH_EAST, wallFrom], [BATH_EAST, from]);
    add([BATH_EAST, from], [BATH_EAST, to], doorTop);
    wallFrom = to;
  }
  add([BATH_EAST, wallFrom], [BATH_EAST, BATH_SOUTH]);
}

/** Toilet with a high cistern and a chain. Like all furniture it faces +Z. */
function createToilet(): SceneryBatch {
  const batch = new SceneryBatch();
  const add = (part: THREE.BufferGeometry, paint: THREE.Color) =>
    batch.addGeometry(part, paint);
  const bowl = (outlines: Parameters<typeof createBasin>[0]) =>
    createBasin(outlines, 2.4, 18).translate(0, 0, 10.4);
  add(
    bowl([
      [0, 3.4, 4.6],
      [5, 2.6, 3.6],
      [9, 4.2, 5.6],
      [12.6, 5.4, 7.4],
      [12.6, 4.2, 6],
      [9.6, 2.6, 4],
    ]),
    ENAMEL,
  );
  add(
    bowl([
      [10, 3, 4.4],
      [10, 0.1, 0.1],
    ]),
    WATER,
  );
  add(
    bowl([
      [12.6, 5.7, 7.7],
      [13.5, 5.7, 7.7],
      [13.5, 4, 5.8],
      [12.6, 4, 5.8],
    ]),
    BAKELITE,
  );
  add(
    new THREE.CylinderGeometry(5.4, 5.4, 0.6, 16)
      .scale(1, 1, 1.25)
      .rotateX(Math.PI / 2 - 0.12)
      .translate(0, 20.4, 2.6),
    BAKELITE,
  );
  add(
    new THREE.CylinderGeometry(0.8, 0.8, 34, 8).translate(0, 29, 1.2),
    ENAMEL_SHADE,
  );
  batch.addBox([-8, 8], [44, 55], [0, 6.6], ENAMEL);
  batch.addBox([-8.4, 8.4], [55, 56.2], [0, 7], ENAMEL_SHADE);
  add(
    new THREE.CylinderGeometry(0.14, 0.14, 20, 4).translate(6.4, 34, 7.2),
    CHROME,
  );
  add(
    new THREE.CylinderGeometry(0.5, 0.75, 3.4, 8).translate(6.4, 22.6, 7.2),
    WOOD,
  );
  return batch;
}

/** Sink on a pedestal under a mirror. */
function createSink(): SceneryBatch {
  const batch = new SceneryBatch();
  const add = (part: THREE.BufferGeometry, paint: THREE.Color) =>
    batch.addGeometry(part, paint);
  add(
    createBasin(
      [
        [0, 3.6, 3],
        [3, 2.6, 2.2],
        [20, 2.8, 2.4],
        [23, 7.6, 5],
        [25.6, 10.2, 7],
        [26.8, 10.2, 7],
        [26.8, 8.8, 5.6],
        [24, 6, 3.8],
        [23.4, 0.1, 0.1],
      ],
      3,
      20,
    ).translate(0, 0, 8),
    ENAMEL,
  );
  addBoxes(batch, [
    [[-10, 10], [25.4, 28.4], [0, 2], ENAMEL],
    [[-0.6, 0.6], [28.4, 30.4], [1, 2.2], CHROME],
    [[-0.5, 0.5], [29.6, 30.4], [1.6, 6], CHROME],
    [[-4.4, -2.4], [28.4, 30], [0.8, 2.4], CHROME],
    [[2.4, 4.4], [28.4, 30], [0.8, 2.4], CHROME],
    [[-9, 9], [33.4, 34], [0, 4], ENAMEL_SHADE],
    [[-9.2, 9.2], [36, 60], [0, 0.8], WOOD],
    [[-8.2, 8.2], [37, 59], [0.8, 1], MIRROR],
  ]);
  // Mug with toothbrushes
  add(
    new THREE.CylinderGeometry(1.4, 1.2, 3, 10).translate(-5.4, 35.5, 2.2),
    RED,
  );
  for (const [lean, paint] of [
    [0.3, TEAL],
    [-0.25, MUSTARD],
  ] as const) {
    add(
      new THREE.BoxGeometry(0.4, 5.6, 0.4)
        .rotateZ(lean)
        .translate(-5.4 - lean * 2, 38, 2.2),
      paint,
    );
  }
  return batch;
}

/** Washing machine of the first owners of the flat, still going. */
function createWashingMachine(): SceneryBatch {
  const batch = new SceneryBatch();
  const front = 17;
  addBoxes(batch, [
    [[-9, 9], [0, 1.4], [0.6, front - 1], BLACK],
    [[-9.6, 9.6], [1.4, 26.4], [0, front], ENAMEL],
    [[-9.9, 9.9], [26.4, 27.4], [0, front + 0.3], ENAMEL_SHADE],
    [[-9.2, 9.2], [21.6, 25.6], [front, front + 0.3], TEAL],
  ]);
  const add = (part: THREE.BufferGeometry, paint: THREE.Color) =>
    batch.addGeometry(part.translate(0, 11.6, front), paint);
  const disc = (radius: number, depth: number) =>
    new THREE.CylinderGeometry(radius, radius, depth, 20).rotateX(Math.PI / 2);
  add(new THREE.TorusGeometry(6.4, 0.9, 6, 20).translate(0, 0, 0.3), CHROME);
  add(disc(6, 0.5), GLASS);
  // Somebody's laundry behind the glass
  for (const [x, y, size, paint] of [
    [-2.4, -2.6, 2.6, RED],
    [2, -3, 2.8, LINEN],
    [0.2, -1, 2.2, MUSTARD],
  ] as const) {
    add(ball(size, size * 0.8, 0.5, 9).translate(x, y, 0.1), paint);
  }
  for (const x of [3.4, 7]) {
    batch.addGeometry(
      disc(1.3, 1).translate(x, 23.6, front + 0.6),
      ENAMEL_SHADE,
    );
  }
  batch.addBox([-8, -4], [22.8, 24.4], [front + 0.3, front + 0.5], ENAMEL);

  // Washing powder and towels on top
  addBoxes(batch, [
    [[-8.4, -2.6], [27.4, 36], [4, 7.6], ORANGE],
    [[-8, -3], [30, 33.6], [7.6, 7.8], LINEN],
    [[0, 8.6], [27.4, 29.4], [3, 12], PINK],
    [[0.2, 8.4], [29.4, 31.2], [3.2, 11.8], LINEN],
    [[0.1, 8.5], [31.2, 33], [3, 12], TEAL],
  ]);
  return batch;
}

/** Laundry on a string: shorts, a towel, socks and grandpa's long johns. */
function addClothesLine(batch: SceneryBatch): void {
  const [x, y] = [-184, 45];
  batch.addBox(
    [x - 0.12, x + 0.12],
    [y, y + 0.24],
    [BATH_NORTH, BATH_SOUTH],
    LINEN,
  );
  /** Flat piece: from `z` along the string, from `down` below it. */
  const hang = (
    z: number,
    width: number,
    down: number,
    height: number,
    paint: THREE.Color,
  ) =>
    batch.addBox(
      [x - 0.3, x + 0.3],
      [y - down - height, y - down],
      [z, z + width],
      paint,
    );
  const peg = (z: number) =>
    batch.addBox([x - 0.45, x + 0.45], [y - 0.9, y + 1], [z, z + 0.5], WOOD);

  hang(16, 9.4, 0, 1.4, RED);
  hang(16, 9.4, 1.4, 3.4, LINEN);
  hang(16, 4.4, 4.8, 4.6, LINEN);
  hang(21, 4.4, 4.8, 4.6, LINEN);
  for (const [dotZ, down] of [
    [17.8, 2.9],
    [20.7, 5.4],
    [23.5, 3.4],
    [18, 7.6],
    [23.8, 7.6],
  ]) {
    batch.addGeometry(
      new THREE.CylinderGeometry(0.62, 0.62, 0.74, 8)
        .rotateZ(Math.PI / 2)
        .translate(x, y - down, dotZ),
      RED,
    );
  }
  for (let stripe = 0; stripe < 5; stripe += 1) {
    hang(31, 10, stripe * 3.4, 3.4, stripe % 2 === 0 ? TEAL : LINEN);
  }
  for (const [z, paint] of [
    [46, MUSTARD],
    [50.5, RED],
    [55, MUSTARD],
  ] as const) {
    hang(z, 2, 0, 6, paint);
    hang(z, 3.8, 6, 2, paint);
    peg(z + 0.7);
  }
  hang(64, 8.4, 0, 4, LINEN);
  hang(64, 3.4, 4, 15, LINEN);
  hang(69, 3.4, 4, 15, LINEN);
  for (const z of [16.6, 24.4, 31.6, 39.8, 64.4, 71.4]) peg(z);
}

/** Taps, the shower and the gas heater at the bathtub. */
function addWestSide(batch: SceneryBatch): void {
  const wall = BATH_WEST;
  addBoxes(batch, [
    [[wall, wall + 2.6], [25, 27], [39, 47], CHROME],
    [[wall + 2.6, wall + 6], [25.4, 26.6], [42.4, 43.6], CHROME],
    // Heater with a little flame behind a window
    [[wall, wall + 7.6], [33, 55], [35, 51], ENAMEL],
    [[wall + 7.6, wall + 7.9], [35, 39.4], [39, 47], BLACK],
    [[wall + 7.8, wall + 8], [35.4, 38], [40.4, 45.6], FLAME],
    [[wall + 7.6, wall + 8.6], [46, 48.6], [41.4, 44.6], CHROME],
    // Shelf with shampoo
    [[wall, wall + 5], [27, 27.8], [60, 78], ENAMEL_SHADE],
    [[wall + 1, wall + 3.4], [27.8, 29.2], [73, 77], PINK],
  ]);
  for (const [z, paint] of [
    [37.8, RED],
    [48.2, TEAL],
  ] as const) {
    batch.addGeometry(
      new THREE.CylinderGeometry(1.7, 1.3, 2.2, 8)
        .rotateX((Math.PI / 2) * Math.sign(z - 43))
        .translate(wall + 2, 26, z),
      paint,
    );
  }
  for (const z of [38, 43, 48]) {
    batch.addGeometry(
      new THREE.CylinderGeometry(0.7, 0.7, CEILING - 55, 6).translate(
        wall + 3,
        (CEILING + 55) / 2,
        z,
      ),
      CHROME,
    );
  }
  // Shower on its hook, with a hose that comes back down to the taps
  batch.addGeometry(
    new THREE.CylinderGeometry(1.9, 0.7, 1.8, 12)
      .rotateZ(-0.7)
      .translate(wall + 5.4, 39, 29),
    CHROME,
  );
  batch.addGeometry(
    new THREE.CylinderGeometry(0.5, 0.5, 5, 6)
      .rotateZ(0.5)
      .translate(wall + 3.6, 36.6, 29),
    CHROME,
  );
  batch.addGeometry(
    new THREE.TorusGeometry(6.6, 0.42, 5, 14, Math.PI)
      .scale(1, 1.8, 1)
      .rotateZ(Math.PI)
      .rotateY(Math.PI / 2)
      .translate(wall + 2.4, 34.4, 35.6),
    CHROME,
  );
  [TEAL, ORANGE, MUSTARD, RED].forEach((paint, i) => {
    const height = [7, 5.4, 6.4, 4.8][i];
    batch.addGeometry(
      new THREE.CylinderGeometry(1.2, 1.4, height, 9).translate(
        wall + 2.6,
        27.8 + height / 2,
        61.6 + i * 3,
      ),
      paint,
    );
    batch.addGeometry(
      new THREE.CylinderGeometry(0.6, 0.6, 1.2, 7).translate(
        wall + 2.6,
        28.4 + height,
        61.6 + i * 3,
      ),
      ENAMEL,
    );
  });
  // Towel on a rail
  addBoxes(batch, [
    [[wall, wall + 2.4], [33, 33.8], [86, 104], CHROME],
    [[wall + 1.6, wall + 2.6], [16, 34], [88, 95], ORANGE],
    [[wall + 1.6, wall + 2.6], [18, 34], [96, 102], LINEN],
  ]);
}

function addNorthSide(batch: SceneryBatch): void {
  place(batch, createToilet(), -203, FLOOR_Y, BATH_NORTH);
  // Rolls in a pyramid, as if somebody were expecting a siege
  const [radius, height] = [1.9, 3.4];
  for (let level = 0; level < 3; level += 1) {
    for (let i = 0; i < 3 - level; i += 1) {
      addParts(batch, createToiletRoll(radius, height), {
        x: -188 + (i + level / 2) * (radius * 2 + 0.2),
        y: FLOOR_Y + level * height,
        z: BATH_NORTH + 5,
      });
    }
  }
  // Brush in its pot and a plunger
  const add = (part: THREE.BufferGeometry, paint: THREE.Color) =>
    batch.addGeometry(part, paint);
  add(
    new THREE.CylinderGeometry(2, 1.6, 4, 12).translate(-215, 2, -36),
    ENAMEL,
  );
  add(
    new THREE.CylinderGeometry(0.35, 0.35, 9, 6).translate(-215, 8, -36),
    ENAMEL_SHADE,
  );
  add(
    new THREE.SphereGeometry(1, 12, 5, 0, Math.PI * 2, 0, Math.PI / 2)
      .scale(2.6, 2.8, 2.6)
      .translate(-221, FLOOR_Y, -31),
    RED,
  );
  add(
    new THREE.CylinderGeometry(0.5, 0.5, 14, 6).translate(-221, 9.6, -31),
    WOOD,
  );

  place(batch, createRadiator(34, ENAMEL), -166, 4, BATH_NORTH);
  batch.addBox([-178, -168], [8, 22.6], [BATH_NORTH + 4, BATH_NORTH + 5], PINK);
  const { x, y, size } = BATH_WINDOW;
  place(batch, createWindow(size, ENAMEL, MUSTARD), x, y, BATH_NORTH);
}

function addSouthSide(batch: SceneryBatch): void {
  place(batch, createSink(), -186, FLOOR_Y, BATH_SOUTH, Math.PI);
  // Towel next to the sink
  addBoxes(batch, [
    [[-170, -160], [31, 31.8], [BATH_SOUTH - 2, BATH_SOUTH], CHROME],
    [[-169, -161], [13, 32], [BATH_SOUTH - 2.4, BATH_SOUTH - 1.6], TEAL],
    [[-169, -161], [16, 18], [BATH_SOUTH - 2.6, BATH_SOUTH - 1.4], LINEN],
  ]);
  // Wicker basket that nobody hits with a sock
  const [x, z] = [-214, 109];
  for (let ring = 0; ring < 6; ring += 1) {
    batch.addGeometry(
      new THREE.CylinderGeometry(5.6, 5.4, 2.6, 14).translate(
        x,
        FLOOR_Y + 1.3 + ring * 2.6,
        z,
      ),
      ring % 2 === 0 ? WICKER : WICKER_DARK,
    );
  }
  batch.addGeometry(
    new THREE.CylinderGeometry(4.6, 6, 1.2, 14).translate(x, 16.1, z),
    WICKER,
  );
}

function addEastSide(batch: SceneryBatch): void {
  place(batch, createWashingMachine(), BATH_EAST, FLOOR_Y, 28, -Math.PI / 2);
  const cabinet = createCabinets(
    [24, 34, 13],
    [
      ['door', 1],
      ['door', 1],
    ],
    { body: ENAMEL, front: PAINT, top: TEAL },
    2,
  );
  place(batch, cabinet, BATH_EAST, FLOOR_Y, 60, -Math.PI / 2);
}

/** Everything but the walls. All of it keeps clear of the track. */
export function addBathroomScenery(
  near: SceneryBatch,
  alongWalls: SceneryBatch,
  prng: Prng,
): void {
  addBathtub(near);
  addWestSide(alongWalls);
  addNorthSide(alongWalls);
  addSouthSide(alongWalls);
  addEastSide(alongWalls);
  addClothesLine(alongWalls);

  // Mat in front of the bathtub
  addBoxes(near, [
    [[-214, -200], [FLOOR_Y, 0.5], [32, 58], PINK],
    [[-212.4, -201.6], [0.5, 0.62], [34, 56], LINEN],
    [[-211, -203], [0.62, 0.74], [35.6, 54.4], PINK],
  ]);
  // Scales that everybody in the family avoids
  near.addBox([-201, -192], [FLOOR_Y, 1.4], [66, 75], TEAL);
  near.addBox([-200.4, -192.6], [1.4, 1.6], [69.4, 74.4], BLACK);
  near.addGeometry(
    new THREE.CylinderGeometry(1.5, 1.5, 0.3, 12).translate(-196.5, 1.6, 67.8),
    LINEN,
  );
  // What did not fit into the washing machine
  for (let i = 0; i < 11; i += 1) {
    const size = prng.range(1.8, 3.2);
    const reach = prng.range(0, 6);
    const angle = i * 2.4;
    near.addGeometry(
      ball(size, size * 0.5, size * 0.8, 7)
        .rotateY(i)
        .translate(
          -174 + Math.cos(angle) * reach,
          size * 0.35 + Math.max(0, 3 - reach) * 0.9,
          28 + Math.sin(angle) * reach,
        ),
      LAUNDRY[i % LAUNDRY.length],
    );
  }
}
