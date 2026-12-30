import * as THREE from 'three';
import { addParts, createSlipper } from '../household';
import { SceneryBatch } from '../SceneryBatch';
import { ball } from '../toys/shapes';
import { addBed } from './Bed';
import { createCabinets, createChair, createWindow, place } from './furniture';
import { addBoxes, addWall, FLOOR_Y, type Range, WHITE } from './Room';

/*
 * Bedroom of the parents at the end of the hallway. LIVING_ROOM_TRACK comes in by a
 * double door, goes around under the bed and leaves by the same door.
 */
export const BEDROOM_WEST = 177;
export const BEDROOM_EAST = 292;
const NORTH = -86;
const SOUTH = 82;

export const BEDROOM_WINDOW = { x: 258, y: 20, size: [34, 42] } as const;
/** Above the chest of drawers on the east wall. */
export const PAINTING = { y: 19.4, z: -63, size: [29, 18] } as const;

const color = (hex: number) => new THREE.Color(hex);
const CREAM = color(0xece2c6);
const CHROME = color(0xc4c2ba);
const VENEER = color(0x7a4a2e);
const VENEER_LIGHT = color(0x9c6440);
const VENEER_DARK = color(0x4a2c1c);
const GOLD = color(0xc9a24a);
const GOLD_DARK = color(0x8f6d2a);
const LAMPSHADE = color(0xd9853b);
const MIRROR = color(0xb9cdd2);
const TROUSERS = color(0x4a4f57);
const BRACES = color(0xb9412f);
const GOWN = color(0xd98d92);
const GOWN_LIGHT = color(0xf0d9c8);
const CURTAIN = color(0xa9584a);
const PERFUME = [0xd9a032, 0x4b8a8a, 0xc9736a, 0x7d5a8a].map(color);

export function addBedroomWalls(
  papered: SceneryBatch,
  [from, to]: Range,
  doorTop: number,
): void {
  const [west, east] = [BEDROOM_WEST, BEDROOM_EAST];
  addWall(papered, [west, NORTH], [east, NORTH], WHITE);
  addWall(papered, [east, NORTH], [east, SOUTH], WHITE);
  addWall(papered, [east, SOUTH], [west, SOUTH], WHITE);
  addWall(papered, [west, SOUTH], [west, to], WHITE);
  addWall(papered, [west, to], [west, from], WHITE, doorTop);
  addWall(papered, [west, from], [west, NORTH], WHITE);
}

/** Both leaves of the door are wide open and lie against the wall. */
function addDoorLeaves(batch: SceneryBatch, [from, to]: Range): void {
  const wall = BEDROOM_WEST;
  const width = (to - from) / 2 - 0.4;
  for (const [near, far] of [
    [from - 1.8, from - 1.8 - width],
    [to + 1.8, to + 1.8 + width],
  ]) {
    const leaf = [Math.min(near, far), Math.max(near, far)] as const;
    const panel = [leaf[0] + 3.4, leaf[1] - 3.4] as const;
    const handle = far + Math.sign(near - far) * 2.4;
    addBoxes(batch, [
      [[wall, wall + 1.2], [0.4, 63], leaf, CREAM],
      [[wall + 1.2, wall + 1.5], [5, 27], panel, GOWN_LIGHT],
      [[wall + 1.2, wall + 1.5], [32, 58], panel, GOWN_LIGHT],
      [
        [wall + 1.2, wall + 2.8],
        [28.6, 29.8],
        [handle - 0.6, handle + 0.6],
        CHROME,
      ],
    ]);
  }
}

/** Table with a drawer next to the pillow. */
function createBedsideTable(): SceneryBatch {
  const batch = createCabinets(
    [11.6, 15, 12],
    [['drawers', 1]],
    { body: VENEER, front: VENEER_LIGHT, top: VENEER_DARK, handle: GOLD },
    2,
  );
  // Lamp that is on even in the daytime
  const add = (part: THREE.BufferGeometry, paint: THREE.Color) =>
    batch.addGeometry(part.translate(0, 15, 6), paint);
  add(new THREE.CylinderGeometry(1.8, 2.3, 0.8, 12).translate(0, 0.4, 0), GOLD);
  add(ball(1.5, 2, 1.5, 10).translate(0, 2.6, 0), LAMPSHADE);
  add(new THREE.CylinderGeometry(0.3, 0.3, 3, 6).translate(0, 5.4, 0), GOLD);
  add(
    new THREE.CylinderGeometry(2.6, 4.4, 5.4, 14).translate(0, 8.6, 0),
    LAMPSHADE,
  );
  return batch;
}

/** Mirror, perfumes and curlers. */
function createVanity(): SceneryBatch {
  const batch = new SceneryBatch();
  addBoxes(batch, [
    [[-17, 17], [20.6, 22], [0, 12], VENEER_DARK],
    [[-16.4, -6], [4, 20.6], [0.6, 11], VENEER],
    [[6, 16.4], [4, 20.6], [0.6, 11], VENEER],
    [[-15.8, -6.6], [13, 19.6], [11, 11.5], VENEER_LIGHT],
    [[-15.8, -6.6], [5, 12.2], [11, 11.5], VENEER_LIGHT],
    [[6.6, 15.8], [13, 19.6], [11, 11.5], VENEER_LIGHT],
    [[6.6, 15.8], [5, 12.2], [11, 11.5], VENEER_LIGHT],
  ]);
  for (const x of [-15.6, -7.6, 6.8, 14.8]) {
    batch.addBox([x, x + 0.9], [0, 4], [1.4, 2.3], VENEER_DARK);
    batch.addBox([x, x + 0.9], [0, 4], [9.4, 10.3], VENEER_DARK);
  }
  const disc = (radius: number, depth: number) =>
    new THREE.CylinderGeometry(radius, radius, depth, 22)
      .rotateX(Math.PI / 2)
      .scale(1, 1.25, 1);
  batch.addGeometry(disc(9.4, 0.8).translate(0, 34.4, 0.6), GOLD);
  batch.addGeometry(disc(8.5, 0.2).translate(0, 34.4, 1.1), MIRROR);
  PERFUME.forEach((glass, i) => {
    const x = -13.6 + i * 2.9;
    const height = [3.6, 2.4, 3, 2][i];
    batch.addGeometry(
      new THREE.CylinderGeometry(0.8, 1.1, height, 8).translate(
        x,
        22 + height / 2,
        5 + (i % 2) * 1.6,
      ),
      glass,
    );
    batch.addGeometry(
      ball(0.55, 0.55, 0.55, 7).translate(x, 22.4 + height, 5 + (i % 2) * 1.6),
      GOLD,
    );
  });
  for (let i = 0; i < 5; i += 1) {
    batch.addGeometry(
      new THREE.CylinderGeometry(0.75, 0.75, 3, 9)
        .rotateZ(Math.PI / 2)
        .rotateY(i * 0.8)
        .translate(8 + (i % 3) * 2.2, 22.8, 4 + (i % 2) * 3),
      i % 2 === 0 ? GOWN : PERFUME[1],
    );
  }
  return batch;
}

/** Dad's trousers fell asleep on a chair, with the braces still on. */
function createDressedChair(): SceneryBatch {
  const batch = createChair(VENEER_LIGHT, CURTAIN);
  addBoxes(batch, [
    [[-5, 5], [27.6, 28.6], [-0.8, 2.2], TROUSERS],
    [[-5, -0.4], [6.4, 28.4], [1.3, 2.2], TROUSERS],
    [[0.4, 5], [8.6, 28.4], [1.3, 2.2], TROUSERS],
    [[-5, 5], [16, 28.4], [-0.9, -0.1], TROUSERS],
    [[-3.4, -2.6], [9, 16], [-0.8, -0.3], BRACES],
    [[2.6, 3.4], [7, 16], [-0.8, -0.3], BRACES],
  ]);
  return batch;
}

function addWardrobe(batch: SceneryBatch): void {
  const wardrobe = createCabinets(
    [46, 63, 17],
    [
      ['door', 1],
      ['door', 1],
      ['door', 1],
    ],
    { body: VENEER, front: VENEER_LIGHT, top: VENEER_DARK, handle: GOLD },
    2.6,
  );
  // Dressing gown on a hanger
  addBoxes(wardrobe, [
    [[13.6, 14.4], [51, 53.4], [17.4, 19.4], CHROME],
    [[8.4, 19.6], [49.4, 50.6], [18.2, 19.4], VENEER_DARK],
    [[8.8, 19.2], [12, 49.6], [17.8, 19.8], GOWN],
    [[6.6, 9.4], [28, 49], [18, 19.6], GOWN],
    [[18.6, 21.4], [28, 49], [18, 19.6], GOWN],
    [[13, 15], [12, 49.8], [19.8, 20.1], GOWN_LIGHT],
    [[8.6, 19.4], [30, 31.6], [19.8, 20.3], GOWN_LIGHT],
  ]);
  place(batch, wardrobe, 216, FLOOR_Y, NORTH);
}

/** Chest of drawers below the pride of the room. */
function addPaintingCorner(batch: SceneryBatch): void {
  const chest = createCabinets(
    [30, 15.6, 12],
    [
      ['drawers', 1],
      ['drawers', 1],
    ],
    { body: VENEER, front: VENEER_LIGHT, top: VENEER_DARK, handle: GOLD },
    2,
  );
  place(batch, chest, BEDROOM_EAST, FLOOR_Y, PAINTING.z, -Math.PI / 2);

  const { y, z, size } = PAINTING;
  const [width, height] = size;
  const wall = BEDROOM_EAST;
  const half = width / 2;
  for (const [thickness, depth, paint] of [
    [1.9, 0.9, GOLD],
    [0.7, 1.2, GOLD_DARK],
  ] as const) {
    const x = [wall - depth, wall] as const;
    const wide = [z - half - thickness, z + half + thickness] as const;
    addBoxes(batch, [
      [x, [y - thickness, y], wide, paint],
      [x, [y + height, y + height + thickness], wide, paint],
      [x, [y, y + height], [z - half - thickness, z - half], paint],
      [x, [y, y + height], [z + half, z + half + thickness], paint],
    ]);
  }
}

/** The painting itself has a texture of its own. */
export function addPainting(batch: SceneryBatch): void {
  const { y, z, size } = PAINTING;
  const [width, height] = size;
  const x = BEDROOM_EAST - 0.4;
  const [left, right] = [z - width / 2, z + width / 2];
  batch.addQuad(
    [
      { x, y, z: left },
      { x, y, z: right },
      { x, y: y + height, z: right },
      { x, y: y + height, z: left },
    ],
    WHITE,
    [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ],
  );
}

/** Everything but the walls. All of it keeps clear of the track. */
export function addBedroomScenery(
  near: SceneryBatch,
  alongWalls: SceneryBatch,
  door: Range,
): void {
  addBed(near);
  addDoorLeaves(alongWalls, door);
  addWardrobe(alongWalls);
  addPaintingCorner(alongWalls);
  for (const z of [-41, 41]) {
    place(
      alongWalls,
      createBedsideTable(),
      BEDROOM_EAST,
      FLOOR_Y,
      z,
      -Math.PI / 2,
    );
  }
  place(alongWalls, createVanity(), 214, FLOOR_Y, SOUTH, Math.PI);
  const { x, y, size } = BEDROOM_WINDOW;
  place(alongWalls, createWindow(size, CREAM, CURTAIN), x, y, SOUTH, Math.PI);
  place(near, createDressedChair(), 188, FLOOR_Y, 66, Math.PI - 0.5);

  // Somebody big has stepped out of his slippers on the way to bed
  addParts(near, createSlipper(8.8), { x: 207, y: 0, z: -30.4 }, -1.3);
  addParts(near, createSlipper(8.8), { x: 212, y: 0, z: -37 }, -1.75);
  // Whodunits for the evening, one of them left open
  for (const [level, yaw, paint] of [
    [0, 0.5, BRACES],
    [1, 0.2, TROUSERS],
    [2, 0.8, PERFUME[1]],
  ] as const) {
    near.addTurnedBox(
      206,
      FLOOR_Y + level * 1.3,
      31,
      yaw,
      [6.4, 1.25, 9.2],
      paint,
    );
  }
  for (const side of [-1, 1]) {
    near.addGeometry(
      new THREE.BoxGeometry(6.2, 0.5, 9)
        .rotateZ(-side * 0.36)
        .translate(side * 2.9, 1.3, 0)
        .rotateY(0.6)
        .translate(214.5, FLOOR_Y, 38),
      GOLD_DARK,
    );
  }
}
