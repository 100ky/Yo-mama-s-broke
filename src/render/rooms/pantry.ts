import * as THREE from 'three';
import type { Prng } from '../../sim/prng';
import { SceneryBatch } from '../SceneryBatch';
import { createCabinets, place } from './furniture';
import { addBoxes, FLOOR_Y } from './Room';

export const PANTRY_WEST = 121;
export const PANTRY_EAST = 214;
export const PANTRY_CEILING = 66;
export const PANTRY_NORTH = -64;
export const PANTRY_SOUTH = 62;

/** Hanging bare bulbs inside the dark pantry. */
export const PANTRY_BULBS: readonly (readonly [
  x: number,
  y: number,
  z: number,
])[] = [
  [168, 41.5, -8],
  [162, 41.5, 28],
];

/** When the light sags for a moment [s]; `depth` is how much of it gets lost. */
const BULB_DIPS = [
  { every: 3.2, from: 2.2, length: 0.45, depth: 0.45 },
  { every: 3.2, from: 2.75, length: 0.35, depth: 0.3 },
  { every: 7.5, from: 6.8, length: 0.6, depth: 0.45 },
] as const;

/**
 * How brightly the old bulbs glow, from 0 to 1. Everything in the picture is in
 * their light, so it only sags and comes back. Flashes would look like a broken
 * screen, the more the faster the car goes.
 */
export function getBulbGlow(time: number): number {
  let glow = 0.86 + Math.sin(time * 7.3) * 0.08 + Math.sin(time * 23.1) * 0.04;
  for (const { every, from, length, depth } of BULB_DIPS) {
    const part = ((time % every) - from) / length;
    if (part > 0 && part < 1) glow -= depth * Math.sin(part * Math.PI) ** 2;
  }
  return Math.max(0.3, glow);
}

const color = (hex: number) => new THREE.Color(hex);
const OAK = color(0x7c5330);
const OAK_DARK = color(0x583a22);
const CREAM = color(0xd9ceb2);
const ENAMEL = color(0x4b6a58);
const CORD = color(0x232120);
const STONEWARE = color(0xb79b73);
const STONEWARE_DARK = color(0x72523a);
const SACK = color(0xc9b998);
const TIN = color(0x9ea09a);
const PICKLE_GREEN = color(0x4f7c2f);
const JARS = [0x4f7c2f, 0x8c2436, 0xc9772a, 0x6d7a2f, 0xd9b04a, 0x5b2a45].map(
  color,
);
const LIDS = [0xc23a2c, 0xd9ceb2, 0xb8b5aa].map(color);

/** Stocks a wooden shelf row with preserve jars, pickle jars, crocks and tins. */
function addShelfRow(
  batch: SceneryBatch,
  prng: Prng,
  fromX: number,
  toX: number,
  y: number,
  depth: number,
): void {
  let x = fromX;
  while (x < toX - 3) {
    if (prng.next() < 0.14) {
      x += prng.range(2.5, 4.5);
      continue;
    }
    const roll = prng.next();
    if (roll < 0.18) {
      // Wide stoneware crock (zelák)
      const r = prng.range(2.1, 2.7);
      const h = prng.range(5.4, 7.2);
      batch.addGeometry(
        new THREE.CylinderGeometry(r, r * 0.94, h, 10).translate(
          x + r,
          y + h / 2,
          depth * 0.55,
        ),
        STONEWARE,
      );
      batch.addGeometry(
        new THREE.CylinderGeometry(r * 1.04, r * 1.04, 1.1, 10).translate(
          x + r,
          y + h - 0.5,
          depth * 0.55,
        ),
        STONEWARE_DARK,
      );
      x += r * 2 + 1.4;
    } else if (roll < 0.34) {
      // Retro biscuit / coffee tin
      const w = prng.range(3.2, 4.2);
      const h = prng.range(4.4, 6.2);
      batch.addBox(
        [x, x + w],
        [y, y + h],
        [depth * 0.25, depth * 0.85],
        roll < 0.26 ? TIN : JARS[Math.floor(prng.next() * JARS.length)],
      );
      x += w + 1.2;
    } else {
      // Preserve or pickled cucumber jar
      const r = prng.range(1.4, 2.1);
      const h = prng.range(4.2, 6.8);
      const paint =
        prng.next() < 0.35
          ? PICKLE_GREEN
          : JARS[Math.floor(prng.next() * JARS.length)];
      batch.addGeometry(
        new THREE.CylinderGeometry(r, r, h, 8).translate(
          x + r,
          y + h / 2,
          depth * 0.58,
        ),
        paint,
      );
      batch.addGeometry(
        new THREE.CylinderGeometry(r * 0.84, r * 0.88, 0.8, 8).translate(
          x + r,
          y + h + 0.35,
          depth * 0.58,
        ),
        LIDS[Math.floor(prng.next() * LIDS.length)],
      );
      x += r * 2 + prng.range(0.9, 1.8);
    }
  }
}

/** Builds a tall wooden pantry shelving unit centered on x = 0, back at z = 0. */
function createRack(width: number, depth: number, prng: Prng): SceneryBatch {
  const rack = new SceneryBatch();
  const half = width / 2;
  const uprights = Math.max(2, Math.round(width / 26));
  for (let i = 0; i <= uprights; i += 1) {
    const x = -half + (width * i) / uprights;
    rack.addBox([x - 0.6, x + 0.6], [0, 56], [0, depth], OAK_DARK);
  }
  for (const y of [2, 15, 28, 41, 55]) {
    rack.addBox([-half, half], [y, y + 1], [0, depth], OAK);
    if (y > 50) continue;
    for (let i = 0; i < uprights; i += 1) {
      const segFrom = -half + (width * i) / uprights + 1.4;
      const segTo = -half + (width * (i + 1)) / uprights - 1.4;
      addShelfRow(rack, prng, segFrom, segTo, y + 1, depth);
    }
  }
  return rack;
}

/**
 * Adds dark cellar-pantry shelves, pickle crocks, central island crates/sacks
 * and hanging enamel lamps. All coordinates keep clear of SNACK_TRACK.
 */
export function addPantryScenery(
  furniture: SceneryBatch,
  background: SceneryBatch,
  prng: Prng,
): void {
  // Wall shelving along NORTH, EAST and SOUTH pantry walls
  place(
    background,
    createRack(78, 9.5, prng),
    165,
    FLOOR_Y,
    PANTRY_NORTH + 0.5,
    0,
  );
  place(
    background,
    createRack(98, 9.5, prng),
    PANTRY_EAST - 0.5,
    FLOOR_Y,
    -2,
    -Math.PI / 2,
  );
  place(
    background,
    createRack(78, 9.5, prng),
    165,
    FLOOR_Y,
    PANTRY_SOUTH - 0.5,
    Math.PI,
  );

  // Low storage cupboard tucked in the far south-west corner (clear of road at z = 32)
  place(
    background,
    createCabinets(
      [26, 20, 9.5],
      [
        ['door', 1],
        ['door', 1],
      ],
      { body: OAK_DARK, front: OAK, top: STONEWARE, handle: TIN },
      2,
    ),
    136,
    FLOOR_Y,
    PANTRY_SOUTH - 0.5,
    Math.PI,
  );

  // Central pantry island rack (x = 158..176, z = -24..14, >= 8 m clear of every road edge)
  addBoxes(furniture, [
    [[158, 176], [FLOOR_Y, 1.4], [-24, 14], OAK_DARK],
    [[159, 160.2], [1.4, 34], [-23, -21.8], OAK_DARK],
    [[173.8, 175], [1.4, 34], [-23, -21.8], OAK_DARK],
    [[159, 160.2], [1.4, 34], [11.8, 13], OAK_DARK],
    [[173.8, 175], [1.4, 34], [11.8, 13], OAK_DARK],
    [[158, 176], [14, 15.2], [-24, 14], OAK],
    [[158, 176], [28, 29.2], [-24, 14], OAK],
  ]);

  // Flour sacks and wooden crates stacked on the lower shelf
  for (const [cx, cz, h, tint] of [
    [164, -17, 6.2, SACK],
    [170.5, -13, 5.4, SACK],
    [166, 2, 7.2, OAK],
    [166.5, 9, 5.6, STONEWARE],
  ] as const) {
    if (tint === SACK) {
      furniture.addGeometry(
        new THREE.SphereGeometry(1, 9, 7)
          .scale(3.4, h * 0.55, 3.1)
          .translate(cx, 1.4 + h * 0.5, cz),
        SACK,
      );
    } else if (tint === OAK) {
      furniture.addBox([cx - 5, cx + 5], [1.4, 1.4 + h], [cz - 4, cz + 4], OAK);
    } else {
      furniture.addGeometry(
        new THREE.CylinderGeometry(3.2, 3, h, 10).translate(
          cx,
          1.4 + h / 2,
          cz,
        ),
        STONEWARE,
      );
    }
  }

  // Giant pickle jars & preserve jars on the middle and top island shelves
  for (const shelfY of [15.2, 29.2]) {
    for (let z = -20; z <= 10; z += 7.5) {
      const x = z % 15 === 0 ? 163.5 : 170;
      const r = prng.range(2.2, 3.0);
      const h = prng.range(6.8, 9.2);
      const paint =
        prng.next() < 0.5
          ? PICKLE_GREEN
          : JARS[Math.floor(prng.next() * JARS.length)];
      furniture.addGeometry(
        new THREE.CylinderGeometry(r, r, h, 9).translate(x, shelfY + h / 2, z),
        paint,
      );
      furniture.addGeometry(
        new THREE.CylinderGeometry(r * 0.84, r * 0.88, 1.0, 9).translate(
          x,
          shelfY + h + 0.45,
          z,
        ),
        LIDS[Math.floor(prng.next() * LIDS.length)],
      );
    }
  }

  // Hanging bare-bulb enamel lamp shades from the pantry ceiling
  for (const [bx, by, bz] of PANTRY_BULBS) {
    const cordLen = PANTRY_CEILING - (by + 2.8);
    background.addGeometry(
      new THREE.CylinderGeometry(0.22, 0.22, cordLen, 6).translate(
        bx,
        by + 2.8 + cordLen / 2,
        bz,
      ),
      CORD,
    );
    background.addGeometry(
      new THREE.CylinderGeometry(1.1, 1.1, 2.0, 8).translate(bx, by + 2.4, bz),
      CREAM,
    );
    background.addGeometry(
      new THREE.CylinderGeometry(1.2, 5.2, 2.2, 12, 1, true).translate(
        bx,
        by + 1.0,
        bz,
      ),
      ENAMEL,
    );
  }
}
