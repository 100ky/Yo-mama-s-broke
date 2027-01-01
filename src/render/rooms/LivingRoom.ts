import * as THREE from 'three';
import { createPrng } from '../../sim/prng';
import type { Lookout } from '../children/Children';
import { SceneryBatch } from '../SceneryBatch';
import {
  createBedroomWallpaperTexture,
  createLinoTexture,
  createParquetTexture,
  createRagRugTexture,
  createRugTexture,
  createStagPaintingTexture,
  createTestCardTexture,
  createWallpaperTexture,
} from '../textures';
import { addThingsUnderBed, BedLife, getDarkness, getWayOut } from './Bed';
import {
  addBedroomScenery,
  addBedroomWalls,
  addPainting,
  BEDROOM_EAST,
  BEDROOM_WEST,
  BEDROOM_WINDOW,
} from './bedroom';
import { createDoor, createWindowView, place } from './furniture';
import { addToys } from './livingRoomToys';
import {
  addBoxes,
  addFloor,
  addWall,
  type Box,
  FLOOR_Y,
  type Range,
  Room,
  type RoomLighting,
  WHITE,
} from './Room';
import type { Partition } from './RoomCuller';

const RUG_Y = -0.045;
const NORTH = -86;
const SOUTH = 82;
const WEST = -108;
const EAST = 174;
/** Both faces of the wall between the living room and the kitchen. */
const DIVIDER_WEST = 45.5;
const DIVIDER_EAST = 48.7;
/** Both faces of the wall between the kitchen and the hallway. */
const HALL_WEST = 112;
const HALL_EAST = 115;
const DOOR_TOP = 64;
/** The track leaves for the kitchen through one door and returns by the other. */
const DOORS: readonly (readonly [from: number, to: number])[] = [
  [-62, -36.4],
  [35.2, 60.8],
];
/** Wide openings between the kitchen and the retro hallway. */
const HALL_DOORS: readonly (readonly [from: number, to: number])[] = [
  [-60, -35],
  [0, 24],
];
/** Double door from the hallway to the bedroom, for both ways of the track. */
const BEDROOM_DOOR: Range = [-26, 26];
/** The bedroom is not drawn from any further; on the lap one only gets closer [m]. */
const BEDROOM_REACH = 160;
const PARTITIONS: readonly Partition[] = [
  { x: (DIVIDER_WEST + DIVIDER_EAST) / 2, doorways: DOORS },
  { x: (HALL_WEST + HALL_EAST) / 2, doorways: HALL_DOORS },
  // From the start one could see a sliver of the bed through three doors in a row
  {
    x: (EAST + BEDROOM_WEST) / 2,
    doorways: [BEDROOM_DOOR],
    reach: BEDROOM_REACH,
  },
];

const color = (hex: number) => new THREE.Color(hex);
const CREAM = color(0xece2c6);
const BLACK = color(0x2a2726);
const CHROME = color(0xc4c2ba);
const RADIATOR = color(0xb5ab90);
const VENEER = color(0x885839);
const VENEER_LIGHT = color(0xa56e48);
const VENEER_DARK = color(0x4d2f1e);
const OAK = color(0xa8733f);
const SKIRTING = color(0x5f3d26);
const SOFA = color(0xb35f2a);
const SOFA_LIGHT = color(0xc8783a);
const KITCHEN_WALL = color(0xcdd4b0);
const UNDER_BED = color(0x17120f);
/** Haze in front of the way out, as bright as the day behind it. */
const DAYLIGHT = color(0xe0c594);
const KITCHEN_FRONT = color(0x9dbdb6);
const WORKTOP = color(0x9a7a58);
const BOOK_COLORS = [
  0x7c2f28, 0x2f4a5c, 0xc79a45, 0x4d5b39, 0xd8c9a3, 0x8a5a3c, 0x3b3532,
].map(color);

/** Down on the floor, because the camera of the race does not look any higher. */
const LOOKOUTS: readonly Lookout[] = [
  // Next to the television, seen from the start straight
  {
    x: -93,
    z: 7,
    faces: [-50, 40],
    posture: 'lying',
    hands: 'chin',
    from: 790,
    to: 112,
  },
  // At the end of the sofa
  {
    x: -59,
    z: -70.5,
    faces: [-47, -31],
    posture: 'lying',
    hands: 'chin',
    from: 60,
    to: 190,
  },
  // On the rug, straight ahead of the way from under the table
  {
    x: -4,
    z: 24,
    faces: [6, -20],
    posture: 'lying',
    hands: 'chin',
    from: 148,
    to: 290,
  },
  // By the balcony door in the kitchen
  {
    x: 84,
    z: 67,
    faces: [96, 36],
    posture: 'lying',
    hands: 'chin',
    from: 690,
    to: 829,
  },
  // Peeking under the lifted duvet from the other side of the bed
  {
    x: 252,
    z: -49,
    faces: [250, -14],
    posture: 'lying',
    hands: 'chin',
    from: 440,
    to: 630,
  },
];

/** Frame of a doorway through a wall, with a threshold under the track. */
function getDoorFrame([west, east]: Range, [from, to]: Range): Box[] {
  const frame = [west - 0.8, east + 0.8] as const;
  return [
    [frame, [FLOOR_Y, DOOR_TOP], [from - 1.6, from], CREAM],
    [frame, [FLOOR_Y, DOOR_TOP], [to, to + 1.6], CREAM],
    [frame, [DOOR_TOP, DOOR_TOP + 2.4], [from - 1.6, to + 1.6], CREAM],
    [frame, [FLOOR_Y, -0.03], [from, to], OAK],
  ];
}

/** The flat around LIVING_ROOM_TRACK: living room, kitchen, hallway and bedroom. */
export class LivingRoom extends Room {
  readonly lookouts = LOOKOUTS;
  override readonly partitions = PARTITIONS;
  private readonly prng = createPrng(20);
  private readonly bedLife = new BedLife();
  private readonly underBed = new THREE.Color();

  constructor() {
    super();
    this.addFloors();
    this.addWalls();

    const furniture = new SceneryBatch();
    this.addTable(furniture);

    const background = new SceneryBatch();
    addToys(background);
    this.addSofa(background);
    this.addTelevision(background);
    this.addWallUnit(background);
    this.addRadiator(background);
    this.addKitchen(background);
    this.addHallway(background);
    this.addFurniture(furniture, background);
    this.addBedroom();
  }

  private pick(colors: readonly THREE.Color[]): THREE.Color {
    return colors[Math.floor(this.prng.next() * colors.length)];
  }

  private addFloors(): void {
    // Planks 7 cm wide, laid diagonally
    const parquet = new SceneryBatch();
    const plankTile = 17.6 * Math.SQRT2;
    addFloor(
      parquet,
      [WEST, (DIVIDER_WEST + DIVIDER_EAST) / 2],
      [NORTH, SOUTH],
      FLOOR_Y,
      (x, z) => [(x + z) / plankTile, (x - z) / plankTile],
    );
    this.addMesh(
      'room_parquet',
      parquet,
      this.texturedMaterial(createParquetTexture(), {
        roughness: 0.36,
        metalness: 0.04,
        bumpScale: 0.045,
      }),
    );

    const lino = new SceneryBatch();
    addFloor(
      lino,
      [(DIVIDER_WEST + DIVIDER_EAST) / 2, (HALL_WEST + HALL_EAST) / 2],
      [NORTH, SOUTH],
      FLOOR_Y,
      (x, z) => [x / 12.8, z / 12.8],
    );
    this.addMesh(
      'room_lino',
      lino,
      this.texturedMaterial(createLinoTexture(), {
        roughness: 0.32,
        metalness: 0.03,
        bumpScale: 0.03,
      }),
    );

    const hallFloor = new SceneryBatch();
    addFloor(
      hallFloor,
      [(HALL_WEST + HALL_EAST) / 2, BEDROOM_EAST],
      [NORTH, SOUTH],
      FLOOR_Y,
      (x, z) => [(x + z) / plankTile, (x - z) / plankTile],
    );
    this.addMesh(
      'room_hall_parquet',
      hallFloor,
      this.texturedMaterial(createParquetTexture(), {
        roughness: 0.36,
        metalness: 0.04,
        bumpScale: 0.045,
      }),
    );

    const runner = new SceneryBatch();
    addFloor(runner, [128, 162], [-66, 52], RUG_Y, (x, z) => [x / 22, z / 22]);
    this.addMesh(
      'room_hall_runner',
      runner,
      this.texturedMaterial(createRagRugTexture()),
    );

    const rug = new SceneryBatch();
    const ring = 13.5;
    addFloor(rug, [-68, 13], [-20, 34], RUG_Y, (x, z) => [
      (x + 68) / ring,
      (z + 20) / ring,
    ]);
    // The other one from the same shop lies in front of the bed
    addFloor(rug, [180, 220.5], [-40.5, 40.5], RUG_Y, (x, z) => [
      (x - 180) / ring,
      (z + 40.5) / ring,
    ]);
    this.addMesh('room_rug', rug, this.texturedMaterial(createRugTexture()));
  }

  private addWalls(): void {
    const papered = new SceneryBatch();
    const painted = new SceneryBatch();

    const addSkirting = (
      [minX, maxX]: readonly [number, number],
      [minZ, maxZ]: readonly [number, number],
    ) => {
      painted.addBox([minX, maxX], [FLOOR_Y, 2.6], [minZ, maxZ], SKIRTING);
    };

    addWall(papered, [WEST, SOUTH], [WEST, NORTH], WHITE);
    addWall(papered, [WEST, NORTH], [DIVIDER_WEST, NORTH], WHITE);
    addWall(papered, [DIVIDER_WEST, SOUTH], [WEST, SOUTH], WHITE);
    addWall(painted, [DIVIDER_EAST, NORTH], [EAST, NORTH], KITCHEN_WALL);
    const [doorFrom, doorTo] = BEDROOM_DOOR;
    addWall(painted, [EAST, NORTH], [EAST, doorFrom], KITCHEN_WALL);
    addWall(painted, [EAST, doorFrom], [EAST, doorTo], KITCHEN_WALL, DOOR_TOP);
    addWall(painted, [EAST, doorTo], [EAST, SOUTH], KITCHEN_WALL);
    addBoxes(painted, [
      ...getDoorFrame([EAST, BEDROOM_WEST], BEDROOM_DOOR),
      [
        [BEDROOM_WEST, BEDROOM_WEST + 0.6],
        [FLOOR_Y, 2.6],
        [NORTH, doorFrom - 1.6],
        SKIRTING,
      ],
      [
        [BEDROOM_WEST, BEDROOM_WEST + 0.6],
        [FLOOR_Y, 2.6],
        [doorTo + 1.6, SOUTH],
        SKIRTING,
      ],
    ]);
    addWall(painted, [EAST, SOUTH], [DIVIDER_EAST, SOUTH], KITCHEN_WALL);
    addSkirting([WEST, WEST + 0.6], [NORTH, SOUTH]);
    addSkirting([WEST, DIVIDER_WEST], [NORTH, NORTH + 0.6]);
    addSkirting([WEST, DIVIDER_WEST], [SOUTH - 0.6, SOUTH]);
    addSkirting([DIVIDER_EAST, EAST], [NORTH, NORTH + 0.6]);
    addSkirting([EAST - 0.6, EAST], [NORTH, doorFrom - 1.6]);
    addSkirting([EAST - 0.6, EAST], [doorTo + 1.6, SOUTH]);
    addSkirting([BEDROOM_WEST, BEDROOM_EAST], [NORTH, NORTH + 0.6]);
    addSkirting([BEDROOM_WEST, BEDROOM_EAST], [SOUTH - 0.6, SOUTH]);
    addSkirting([BEDROOM_EAST - 0.6, BEDROOM_EAST], [NORTH, SOUTH]);

    const addDivider = (minZ: number, maxZ: number, bottom?: number) => {
      const west = DIVIDER_WEST;
      const east = DIVIDER_EAST;
      addWall(papered, [west, minZ], [west, maxZ], WHITE, bottom);
      addWall(painted, [east, maxZ], [east, minZ], KITCHEN_WALL, bottom);
    };
    let wallFrom = NORTH;
    for (const [from, to] of DOORS) {
      addDivider(wallFrom, from);
      addSkirting([DIVIDER_WEST - 0.6, DIVIDER_EAST + 0.6], [wallFrom, from]);
      addDivider(from, to, DOOR_TOP);
      wallFrom = to;

      const frame = [DIVIDER_WEST - 0.8, DIVIDER_EAST + 0.8] as const;
      painted.addBox(
        frame,
        [FLOOR_Y, DOOR_TOP],
        [from - 1.6, from + 0.8],
        CREAM,
      );
      painted.addBox(frame, [FLOOR_Y, DOOR_TOP], [to - 0.8, to + 1.6], CREAM);
      painted.addBox(
        frame,
        [DOOR_TOP, DOOR_TOP + 2.4],
        [from - 1.6, to + 1.6],
        CREAM,
      );
      // Threshold under the track
      painted.addBox(frame, [FLOOR_Y, -0.03], [from, to], OAK);
    }
    addDivider(wallFrom, SOUTH);
    addSkirting([DIVIDER_WEST - 0.6, DIVIDER_EAST + 0.6], [wallFrom, SOUTH]);

    // Second divider wall between kitchen and retro hallway
    const addHallDivider = (minZ: number, maxZ: number, bottom?: number) => {
      addWall(
        painted,
        [HALL_WEST, minZ],
        [HALL_WEST, maxZ],
        KITCHEN_WALL,
        bottom,
      );
      addWall(papered, [HALL_EAST, maxZ], [HALL_EAST, minZ], WHITE, bottom);
    };
    let hallFrom = NORTH;
    for (const [from, to] of HALL_DOORS) {
      addHallDivider(hallFrom, from);
      addSkirting([HALL_WEST - 0.6, HALL_EAST + 0.6], [hallFrom, from]);
      addHallDivider(from, to, DOOR_TOP);
      hallFrom = to;
      addBoxes(painted, getDoorFrame([HALL_WEST, HALL_EAST], [from, to]));
    }
    addHallDivider(hallFrom, SOUTH);
    addSkirting([HALL_WEST - 0.6, HALL_EAST + 0.6], [hallFrom, SOUTH]);

    this.addMesh(
      'room_wallpaper',
      papered,
      this.texturedMaterial(createWallpaperTexture()),
    );
    this.addMesh(
      'room_walls',
      painted,
      new THREE.MeshLambertMaterial({ vertexColors: true }),
    );
  }

  /** The track runs under the dining table twice, between its legs. */
  private addTable(batch: SceneryBatch): void {
    addBoxes(batch, [
      [[-9, 38], [22, 24], [-43, -9], OAK],
      [[-7, 36], [19.5, 22], [-41, -40], VENEER],
      [[-7, 36], [19.5, 22], [-12, -11], VENEER],
      [[-7.6, -5.6], [FLOOR_Y, 22], [-41.6, -39.6], VENEER],
      [[34.6, 36.6], [FLOOR_Y, 22], [-41.6, -39.6], VENEER],
      [[-7.6, -5.6], [FLOOR_Y, 22], [-12.4, -10.4], VENEER],
      [[34.6, 36.6], [FLOOR_Y, 22], [-12.4, -10.4], VENEER],
    ]);
    for (const z of [-34, -17]) {
      addBoxes(batch, [
        [[-25, -11.5], [13, 14.4], [z - 6.5, z + 6.5], SOFA],
        [[-25, -11.5], [11.6, 13], [z - 6.5, z + 6.5], OAK],
        [[-25, -23.8], [20, 28], [z - 6.5, z + 6.5], OAK],
      ]);
      for (const legZ of [z - 6, z + 4.8]) {
        batch.addBox([-25, -23.8], [FLOOR_Y, 28], [legZ, legZ + 1.2], OAK);
        batch.addBox([-12.8, -11.6], [FLOOR_Y, 11.6], [legZ, legZ + 1.2], OAK);
      }
    }
  }

  private addSofa(batch: SceneryBatch): void {
    addBoxes(batch, [
      [[-40, 30], [3, 9], [-84, -62.5], SOFA],
      [[-35, 25], [9, 26], [-85, -78], SOFA],
      [[-40, -35], [3, 19], [-85, -62], SOFA_LIGHT],
      [[25, 30], [3, 19], [-85, -62], SOFA_LIGHT],
    ]);
    for (let i = 0; i < 3; i += 1) {
      const x = -34.8 + i * 20;
      batch.addBox([x, x + 19.6], [9, 13.6], [-78, -62], SOFA_LIGHT);
      batch.addBox([x + 0.4, x + 19.2], [14, 27], [-79, -75.5], SOFA_LIGHT);
    }
    for (const x of [-39, 27.5]) {
      for (const z of [-83, -65]) {
        batch.addBox([x, x + 1.5], [FLOOR_Y, 3], [z, z + 1.5], VENEER_DARK);
      }
    }
  }

  /** Low enough to be seen under the start gate, straight ahead of the grid. */
  private addTelevision(batch: SceneryBatch): void {
    const front = WEST + 14;
    addBoxes(batch, [
      [[WEST + 2, front], [5, 24], [30, 65], VENEER_LIGHT],
      [[front, front + 0.3], [6, 23], [31, 64], BLACK],
    ]);
    for (const y of [19.4, 15.7]) {
      batch.addGeometry(
        new THREE.CylinderGeometry(1.2, 1.3, 1.6, 16)
          .rotateZ(-Math.PI / 2)
          .translate(front + 0.7, y, 36.2),
        CHROME,
      );
    }
    for (const y of [7.4, 9, 10.6, 12.2]) {
      batch.addBox(
        [front + 0.3, front + 0.5],
        [y, y + 0.8],
        [32.5, 40],
        VENEER,
      );
    }
    for (const x of [WEST + 3, front - 2.5]) {
      for (const z of [32, 61.5]) {
        batch.addBox([x, x + 1.4], [FLOOR_Y, 5], [z, z + 1.4], VENEER_DARK);
      }
    }

    const screen = new SceneryBatch();
    const x = front + 0.4;
    screen.addQuad(
      [
        { x, y: 7, z: 62.5 },
        { x, y: 7, z: 42.5 },
        { x, y: 22, z: 42.5 },
        { x, y: 22, z: 62.5 },
      ],
      WHITE,
      [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ],
    );
    const picture = this.own(createTestCardTexture());
    // Unlit, so that the picture glows
    this.addMesh(
      'room_tv_screen',
      screen,
      new THREE.MeshBasicMaterial({ map: picture }),
    );
  }

  /** Wall unit along the start straight: drawers, shelves with books, doors. */
  private addWallUnit(batch: SceneryBatch): void {
    const front = SOUTH - 13;
    const sectionWidth = 16;
    const sections = 6;
    const left = -62;
    const right = left + sections * sectionWidth;
    addBoxes(batch, [
      [[left, right], [2, 58], [SOUTH - 2, SOUTH - 0.6], VENEER_DARK],
      [[left, right], [FLOOR_Y, 2], [front + 1, SOUTH - 0.6], VENEER_DARK],
      [[left, right], [57, 58.4], [front, SOUTH - 0.6], VENEER],
    ]);
    for (let i = 0; i <= sections; i += 1) {
      const x = left + i * sectionWidth;
      batch.addBox([x - 0.5, x + 0.5], [2, 57], [front, SOUTH - 1], VENEER);
    }

    for (let i = 0; i < sections; i += 1) {
      const from = left + i * sectionWidth + 0.7;
      const to = from + sectionWidth - 1.4;
      const middle = (from + to) / 2;
      const addPanel = (bottom: number, top: number, knobY: number) => {
        batch.addBox(
          [from, to],
          [bottom, top],
          [front, front + 1],
          VENEER_LIGHT,
        );
        batch.addBox(
          [middle - 1.4, middle + 1.4],
          [knobY, knobY + 0.6],
          [front - 0.6, front],
          CREAM,
        );
      };
      if (i % 2 === 0) {
        for (const bottom of [2.6, 8.8, 15]) {
          addPanel(bottom, bottom + 5.6, bottom + 2.6);
        }
        addPanel(38, 56.6, 40);
        this.addBookRow(batch, from, to, 21.4, front);
      } else {
        addPanel(2.6, 20.6, 17);
        for (const shelfY of [21.4, 38]) {
          this.addBookRow(batch, from, to, shelfY, front);
        }
      }
      for (const shelfY of [20.6, 37.2]) {
        batch.addBox(
          [from, to],
          [shelfY, shelfY + 0.8],
          [front + 0.6, SOUTH - 1],
          VENEER,
        );
      }
    }
  }

  private addBookRow(
    batch: SceneryBatch,
    from: number,
    to: number,
    y: number,
    front: number,
  ): void {
    let x = from + 0.4;
    while (x < to - 2) {
      const thickness = this.prng.range(0.7, 1.7);
      const height = this.prng.range(7.5, 11.5);
      const depth = this.prng.range(1.6, 2.6);
      batch.addBox(
        [x, x + thickness],
        [y, y + height],
        [front + depth, SOUTH - 3],
        this.pick(BOOK_COLORS),
      );
      // Every now and then there is a gap where a book is missing
      x += thickness + (this.prng.next() < 0.12 ? 2.5 : 0.08);
    }
  }

  private addRadiator(batch: SceneryBatch): void {
    const wall = DIVIDER_WEST;
    batch.addBox([wall - 2.8, wall - 1.2], [4.6, 21.4], [1, 31], RADIATOR);
    for (let z = 0.8; z < 30; z += 2.1) {
      batch.addBox([wall - 4, wall - 1], [4, 22], [z, z + 1.7], CREAM);
    }
  }

  /** Kitchen cabinets, cooker and fridge along the north wall (clear of hallway doors). */
  private addKitchen(batch: SceneryBatch): void {
    const front = NORTH + 17.5;
    addBoxes(batch, [
      [[50, 92], [FLOOR_Y, 3], [NORTH + 1, front - 2], BLACK],
      [[50, 92], [26.6, 28], [NORTH + 1, front + 0.6], WORKTOP],
      [[50, 92], [3, 26.6], [NORTH + 1, front], CREAM],
    ]);
    // Cupboard doors
    for (const from of [51, 61.5]) {
      batch.addBox(
        [from, from + 9.8],
        [4, 26],
        [front, front + 0.5],
        KITCHEN_FRONT,
      );
      batch.addBox(
        [from + 3.4, from + 6.4],
        [24.4, 25],
        [front + 0.5, front + 1.1],
        CHROME,
      );
    }
    // Cooker with oven door and row of knobs
    batch.addBox([72.5, 91.5], [3.4, 26.6], [front, front + 0.6], CREAM);
    batch.addBox([74, 90], [6, 18], [front + 0.6, front + 1.0], BLACK);
    batch.addBox([74.5, 89.5], [19, 19.8], [front + 0.6, front + 1.8], CHROME);
    for (let i = 0; i < 4; i += 1) {
      const x = 74.5 + i * 3.8;
      batch.addBox([x, x + 1.6], [22, 23.8], [front + 0.6, front + 1.4], BLACK);
    }
    // Fridge
    addBoxes(batch, [
      [[93, 110], [1, 46], [NORTH + 1, front + 1], CREAM],
      [[93.4, 109.6], [2, 32], [front + 1, front + 1.5], WHITE],
      [[93.4, 109.6], [33, 45], [front + 1, front + 1.5], WHITE],
      [[94.5, 95.5], [22, 30], [front + 1.5, front + 2.4], CHROME],
      [[94.5, 95.5], [35, 41], [front + 1.5, front + 2.4], CHROME],
      [[94, 109], [FLOOR_Y, 1], [NORTH + 2, front - 1], BLACK],
    ]);

    // Stool well clear of track at x = 24, x = 96 and z = 12
    batch.addBox([56, 66.5], [13, 14.6], [-4, 6.5], SOFA);
    for (const x of [56.5, 64.5]) {
      for (const z of [-3.5, 4.5]) {
        batch.addBox([x, x + 1.4], [FLOOR_Y, 13], [z, z + 1.4], CHROME);
      }
    }

    this.addBalconyDoor(batch);
  }

  /** Retro apartment hallway (předsíň) with entrance door, coat rack and shoe cabinet. */
  private addHallway(batch: SceneryBatch): void {
    // Front entrance door on north wall + doormat
    place(batch, createDoor(VENEER, VENEER_DARK), 144, FLOOR_Y, NORTH, 0);
    batch.addBox([132, 156], [FLOOR_Y, 0.08], [NORTH + 2, NORTH + 12], SOFA);

    // Coat rack and hanging retro coats between the entrance and the bedroom
    addBoxes(batch, [
      [[EAST - 1.4, EAST], [26, 48], [-70, -38], VENEER],
      [[EAST - 5, EAST], [47, 48.5], [-70, -38], OAK],
    ]);
    for (const [cz, coat] of [
      [-64, SOFA],
      [-56, color(0x3f5f68)],
      [-48, color(0x6d5a3b)],
    ] as const) {
      batch.addBox(
        [EAST - 5.2, EAST - 1.8],
        [10, 42],
        [cz - 2.6, cz + 2.6],
        coat,
      );
    }

    // Umbrella stand near the entrance corner
    batch.addGeometry(
      new THREE.CylinderGeometry(2.6, 2.2, 11, 10).translate(
        166,
        FLOOR_Y + 5.5,
        -72,
      ),
      VENEER_DARK,
    );

    // Wooden shoe cabinet ("botník") and tall mirror on south wall
    addBoxes(batch, [
      [[126, 162], [FLOOR_Y, 18], [SOUTH - 10, SOUTH], VENEER_LIGHT],
      [[125.4, 162.6], [18, 19.2], [SOUTH - 10.6, SOUTH], VENEER_DARK],
      [[136, 152], [24, 58], [SOUTH - 1.2, SOUTH], OAK],
      [
        [137.4, 150.6],
        [25.4, 56.6],
        [SOUTH - 1.5, SOUTH - 1.2],
        color(0xcbdbe0),
      ],
    ]);
    // Oversized pair of hallway boots beside the shoe cabinet
    for (const bx of [165, 169]) {
      batch.addBox(
        [bx, bx + 2.8],
        [FLOOR_Y, 5.5],
        [SOUTH - 8, SOUTH - 3],
        BLACK,
      );
    }
  }

  private addBedroom(): void {
    const papered = new SceneryBatch();
    addBedroomWalls(papered, BEDROOM_DOOR, DOOR_TOP);
    this.addMesh(
      'room_bedroom_wallpaper',
      papered,
      this.texturedMaterial(createBedroomWallpaperTexture()),
    );
    const painting = new SceneryBatch();
    addPainting(painting);
    this.addMesh(
      'room_stag',
      painting,
      this.texturedMaterial(createStagPaintingTexture()),
    );
    const view = new SceneryBatch();
    const { x, y, size } = BEDROOM_WINDOW;
    place(view, createWindowView(size), x, y, SOUTH, Math.PI);
    this.addMesh(
      'room_bedroom_view',
      view,
      new THREE.MeshBasicMaterial({ vertexColors: true }),
    );

    const underBed = new SceneryBatch();
    addThingsUnderBed(underBed);
    this.addMesh(
      'room_under_bed',
      underBed,
      new THREE.MeshLambertMaterial({ vertexColors: true }),
    );
    const near = new SceneryBatch();
    const alongWalls = new SceneryBatch();
    addBedroomScenery(near, alongWalls, BEDROOM_DOOR);
    this.addFurniture(near, alongWalls);
    this.root.add(this.bedLife.root);
  }

  /** Glazed almost to the floor, the only place where the outside shows. */
  private addBalconyDoor(batch: SceneryBatch): void {
    const wall = SOUTH;
    addBoxes(batch, [
      [[58, 61], [2, 70], [wall - 1.4, wall], CREAM],
      [[73.5, 76.5], [2, 70], [wall - 1.4, wall], CREAM],
      [[89, 92], [2, 70], [wall - 1.4, wall], CREAM],
      [[58, 92], [2, 8], [wall - 1.4, wall], CREAM],
      [[58, 92], [66, 70], [wall - 1.4, wall], CREAM],
      [[52, 57.4], [4, 78], [wall - 3, wall - 1.4], SOFA_LIGHT],
      [[92.6, 98], [4, 78], [wall - 3, wall - 1.4], SOFA_LIGHT],
    ]);

    const glass = new SceneryBatch();
    const z = wall - 0.5;
    const addPane = (bottom: number, top: number, tint: THREE.Color) => {
      glass.addQuad(
        [
          { x: 91, y: bottom, z },
          { x: 59, y: bottom, z },
          { x: 59, y: top, z },
          { x: 91, y: top, z },
        ],
        tint,
      );
    };
    addPane(7, 22, color(0xb9cf9a));
    addPane(22, 67, color(0xd6ecf5));
    this.addMesh(
      'room_glass',
      glass,
      new THREE.MeshBasicMaterial({ vertexColors: true }),
    );

    const beams = new SceneryBatch();
    const beamTint = color(0xffe6b0);
    for (const [x0, x1, dx] of [
      [61, 74, -6],
      [76, 89, -4],
    ] as const) {
      beams.addQuad(
        [
          { x: x0, y: 64, z: SOUTH - 0.8 },
          { x: x1, y: 64, z: SOUTH - 0.8 },
          { x: x1 + dx, y: 2, z: SOUTH - 46 },
          { x: x0 + dx, y: 2, z: SOUTH - 46 },
        ],
        beamTint,
        undefined,
        [1, 1, 0, 0],
      );
    }
    this.addSunbeams(beams);
  }

  override getDarkness(place: THREE.Vector3): number {
    return getDarkness(place);
  }

  /** It gets dark under the bed; the rest of the flat stays as it is. */
  override animate(
    dt: number,
    camera: THREE.Vector3,
    haze: THREE.Fog,
    clearHaze: THREE.Fog,
    lighting?: RoomLighting,
  ): void {
    this.bedLife.animate(dt, camera);
    const dark = this.getDarkness(camera);
    if (dark === 0) return;
    const { lerp } = THREE.MathUtils;
    const wayOut = getWayOut(camera);
    this.underBed.lerpColors(UNDER_BED, DAYLIGHT, wayOut);
    haze.color.lerpColors(clearHaze.color, this.underBed, dark);
    haze.near = lerp(clearHaze.near, lerp(8, 24, wayOut), dark);
    haze.far = lerp(clearHaze.far, lerp(100, 116, wayOut), dark);
    if (lighting) {
      lighting.hemi.intensity = lerp(lighting.baseHemiIntensity, 0.5, dark);
      lighting.sun.intensity = lerp(lighting.baseSunIntensity, 0.2, dark);
    }
  }

  override dispose(): void {
    super.dispose();
    this.bedLife.dispose();
  }
}
