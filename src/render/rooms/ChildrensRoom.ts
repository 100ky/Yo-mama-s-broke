import * as THREE from 'three';
import { createPrng } from '../../sim/prng';
import type { Track } from '../../sim/track';
import type { CarSnapshot } from '../../sim/types';
import type { Lookout } from '../children/Children';
import { SceneryBatch } from '../SceneryBatch';
import {
  createBathFloorTexture,
  createBathTilesTexture,
  createBlackboardTexture,
  createNurseryWallpaperTexture,
  createParquetTexture,
  createRagRugTexture,
  createSteamTexture,
} from '../textures';
import { ball } from '../toys/shapes';
import {
  Aquarium,
  addAquariumBottom,
  addAquariumFrame,
  TANK,
} from './Aquarium';
import { BATHTUB, BathFoam } from './Bathtub';
import {
  addBathroomScenery,
  addBathroomWalls,
  BATH_EAST,
  BATH_NORTH,
  BATH_SOUTH,
  BATH_WEST,
  BATH_WINDOW,
  getSteam,
} from './bathroom';
import {
  addBooks,
  createCabinets,
  createChair,
  createRadiator,
  createWindow,
  createWindowView,
  place,
} from './furniture';
import {
  addCrayon,
  addGlobe,
  addHummingTop,
  addRockingHorse,
  addRubberBall,
  addTeddy,
  TOY_COLORS,
} from './looseToys';
import {
  addBoxes,
  addFloor,
  addWall,
  FLOOR_Y,
  type KeepOutZone,
  type Range,
  Room,
  type RoomLighting,
  WHITE,
} from './Room';
import type { Partition } from './RoomCuller';
import { addSupports, type Surface } from './supports';

const WEST = -142;
const EAST = 84;
const NORTH = -84;
const SOUTH = 118;
/** Behind them is the bathroom; the track leaves by one and returns by the other. */
const DOORWAYS: readonly Range[] = [
  [-13, 9],
  [81, 103],
];
const DOOR_TOP = 64;
/** Middle of the wall to the bathroom. */
const BATH_WALL = (WEST + BATH_EAST) / 2;
/** From this far there is nothing but steam in the doorways [m]. */
const STEAM_REACH = 96;
const PARTITIONS: readonly Partition[] = [
  { x: BATH_WALL, doorways: DOORWAYS, reach: STEAM_REACH },
];

/** Low bookcase and a toy chest, both with the track across their tops. */
const BOOKCASE: Surface = { x: [2, 33], z: [-55, -37], y: 13 };
const CHEST: Surface = { x: [-36, -14], z: [38, 54.5], y: 10.4 };
/** Height of the lower bunk and the edge over which a child looks. */
const BUNK_Y = 14;
const BUNK_FRONT = NORTH + 26;

const color = (hex: number) => new THREE.Color(hex);
const CREAM = color(0xece2c6);
const OAK = color(0xb98348);
const OAK_DARK = color(0x8a5a30);
const VENEER = color(0xa56e48);
const PARCHMENT = color(0xf0e4c0);
const TEAL = color(0x4b7f88);
const ORANGE = color(0xcf6f35);
const MUSTARD = color(0xd9a032);
const RED = color(0xb9412f);
const PILLOW = color(0xf2ebda);
const BLACK = color(0x2a2726);
const GLASS = color(0x9fb8a8);
const STEAM = color(0xd8e2dc);
const STEAMY_LIGHT = color(0xf3fbff);
const CURTAIN = color(0x5e8a94);
const UNDERWATER = color(0x2f8a90);

const LOOKOUTS: readonly Lookout[] = [
  // Nose on the glass, seen from the tunnel
  {
    x: 11,
    z: -26,
    faces: [11, 0],
    posture: 'sitting',
    hands: 'glass',
    edge: [13, 8],
    from: 738,
    to: 74,
  },
  // Next to the landing
  {
    x: 14.5,
    z: 28,
    faces: [2, 0],
    posture: 'standing',
    hands: 'wave',
    from: 96,
    to: 262,
  },
  // On the lower bunk
  {
    x: -76,
    y: BUNK_Y,
    z: BUNK_FRONT - 9.5,
    faces: [-77, 0],
    posture: 'lying',
    hands: 'chin',
    from: 640,
    to: 818,
  },
  // On the floor behind the way out of the tunnel
  {
    x: 72,
    z: -25,
    faces: [36, 0],
    posture: 'lying',
    hands: 'chin',
    from: 820,
    to: 126,
  },
  // At the bathtub, right where the toys fly across it
  {
    x: -208.6,
    z: 44,
    faces: [-230, 44],
    posture: 'kneeling',
    hands: 'edge',
    edge: [18, 8.6],
    from: 400,
    to: 690,
  },
];

/** The room with the aquarium and the bathroom next to it, around AQUARIUM_TRACK. */
export class ChildrensRoom extends Room {
  readonly lookouts = LOOKOUTS;
  override readonly partitions = PARTITIONS;
  override readonly keepOut: readonly KeepOutZone[] = [
    { x: [-27.5, 27.5], z: [-18.5, 18.5] },
    BATHTUB,
  ];
  private readonly prng = createPrng(27);
  private readonly aquarium = new Aquarium();
  private readonly bathFoam = new BathFoam();
  private readonly doorSteam = new THREE.MeshBasicMaterial({
    map: this.own(createSteamTexture()),
    transparent: true,
    depthWrite: false,
  });

  constructor(track: Track) {
    super();
    this.addFloors();
    this.addWalls();
    this.root.add(this.aquarium.root, this.bathFoam.root);

    const furniture = new SceneryBatch();
    addAquariumFrame(furniture);
    this.addBookcase(furniture);
    this.addChest(furniture);
    this.addBlanketFort(furniture);
    this.addLooseToys(furniture);
    addSupports(furniture, track, [BOOKCASE, CHEST, TANK, BATHTUB]);

    const background = new SceneryBatch();
    addAquariumBottom(background);
    this.addBunkBed(background);
    this.addDesk(background);
    this.addSouthSide(background);
    this.addWestSide(background);
    this.addDoorways(background);
    this.addFurniture(furniture, background);
    this.addBathroom();
  }

  private addFloors(): void {
    const parquet = new SceneryBatch();
    const plankTile = 17.6 * Math.SQRT2;
    addFloor(parquet, [WEST, EAST], [NORTH, SOUTH], FLOOR_Y, (x, z) => [
      (x + z) / plankTile,
      (x - z) / plankTile,
    ]);
    this.addMesh(
      'room_parquet',
      parquet,
      this.texturedMaterial(createParquetTexture(), {
        roughness: 0.36,
        metalness: 0.04,
        bumpScale: 0.045,
      }),
    );

    const rug = new SceneryBatch();
    addFloor(rug, [-70, -31], [-31, 31], FLOOR_Y + 0.045, (x, z) => [
      x / 26,
      z / 26,
    ]);
    this.addMesh('room_rug', rug, this.texturedMaterial(createRagRugTexture()));

    const tiles = new SceneryBatch();
    addFloor(
      tiles,
      [BATH_WEST, BATH_WALL],
      [BATH_NORTH, BATH_SOUTH],
      FLOOR_Y,
      (x, z) => [x / 19.2, z / 19.2],
    );
    this.addMesh(
      'room_bath_floor',
      tiles,
      this.texturedMaterial(createBathFloorTexture(), {
        roughness: 0.28,
        metalness: 0.04,
        bumpScale: 0.04,
      }),
    );
  }

  private addWalls(): void {
    const papered = new SceneryBatch();
    addWall(papered, [WEST, NORTH], [EAST, NORTH], WHITE);
    addWall(papered, [EAST, NORTH], [EAST, SOUTH], WHITE);
    addWall(papered, [EAST, SOUTH], [WEST, SOUTH], WHITE);
    let wallFrom = NORTH;
    for (const [from, to] of DOORWAYS) {
      addWall(papered, [WEST, from], [WEST, wallFrom], WHITE);
      addWall(papered, [WEST, to], [WEST, from], WHITE, DOOR_TOP);
      wallFrom = to;
    }
    addWall(papered, [WEST, SOUTH], [WEST, wallFrom], WHITE);
    this.addMesh(
      'room_wallpaper',
      papered,
      this.texturedMaterial(createNurseryWallpaperTexture()),
    );

    const view = new SceneryBatch();
    place(view, createWindowView([44, 36]), EAST, 32, 6, -Math.PI / 2);
    const { x, y, size } = BATH_WINDOW;
    place(view, createWindowView(size), x, y, BATH_NORTH);
    this.addMesh(
      'room_window_view',
      view,
      new THREE.MeshBasicMaterial({ vertexColors: true }),
    );

    const beams = new SceneryBatch();
    const beamTint = color(0xfff0c8);
    for (const [z0, z1, dz] of [
      [-10, 4, -4],
      [6, 22, -4],
    ] as const) {
      beams.addQuad(
        [
          { x: EAST - 0.5, y: 64, z: z0 },
          { x: EAST - 0.5, y: 64, z: z1 },
          { x: EAST - 48, y: 8, z: z1 + dz },
          { x: EAST - 48, y: 8, z: z0 + dz },
        ],
        beamTint,
        undefined,
        [1, 1, 0, 0],
      );
    }
    this.addSunbeams(beams);
  }

  /** Two beds above each other along the north wall. */
  private addBunkBed(batch: SceneryBatch): void {
    const [left, right] = [-104, -46];
    const back = NORTH + 1;
    for (const x of [left, right - 2]) {
      for (const z of [back, BUNK_FRONT - 2]) {
        batch.addBox([x, x + 2], [FLOOR_Y, 58], [z, z + 2], OAK);
      }
    }
    for (const [y, blanket] of [
      [BUNK_Y - 6, ORANGE],
      [40, TEAL],
    ] as const) {
      addBoxes(batch, [
        [[left, right], [y - 2.4, y + 1], [back, BUNK_FRONT], OAK],
        [
          [left + 2, right - 2],
          [y + 1, y + 4.6],
          [back + 1, BUNK_FRONT - 0.8],
          PILLOW,
        ],
        [
          [left + 14, right - 2.2],
          [y + 4.2, y + 6],
          [back + 0.8, BUNK_FRONT + 0.3],
          blanket,
        ],
        // Folded edge of the blanket
        [
          [left + 12, left + 17],
          [y + 4.4, y + 6.5],
          [back + 0.8, BUNK_FRONT + 0.4],
          PILLOW,
        ],
        [[left, right], [y + 8, y + 10], [back, back + 1], OAK],
      ]);
      batch.addGeometry(
        ball(4.4, 1.9, 7.4, 10).translate(
          left + 7.4,
          y + 6,
          (back + BUNK_FRONT) / 2,
        ),
        PILLOW,
      );
    }
    // Rail and ladder of the upper bunk
    batch.addBox(
      [left + 14, right],
      [49, 50.6],
      [BUNK_FRONT - 1.2, BUNK_FRONT],
      OAK,
    );
    for (const x of [right - 13, right - 4]) {
      batch.addBox(
        [x, x + 1.2],
        [FLOOR_Y, 50],
        [BUNK_FRONT, BUNK_FRONT + 1.2],
        OAK_DARK,
      );
    }
    for (const y of [8, 17, 26, 35]) {
      batch.addBox(
        [right - 12, right - 4],
        [y, y + 1.2],
        [BUNK_FRONT + 0.1, BUNK_FRONT + 1.1],
        OAK_DARK,
      );
    }

    // Paper flags on a string along the wall
    for (let i = 0; i < 12; i += 1) {
      const x = -36 + i * 7;
      const sag = Math.cos(((i - 5.5) / 6) * 1.4) * 5;
      batch.addGeometry(
        new THREE.CylinderGeometry(2.6, 0.1, 5, 3, 1)
          .rotateY(Math.PI / 6)
          .scale(1, 1, 0.1)
          .translate(x, 66 - sag, NORTH + 0.8),
        TOY_COLORS[i % TOY_COLORS.length],
      );
    }
    const wardrobe = createCabinets(
      [30, 62, 18],
      [
        ['door', 1],
        ['door', 1],
      ],
      { body: OAK_DARK, front: VENEER, top: OAK_DARK, handle: CREAM },
      2.4,
    );
    place(batch, wardrobe, 66, FLOOR_Y, NORTH);
  }

  /** Desk under the window, in the way of everybody who leaves the tunnel. */
  private addDesk(batch: SceneryBatch): void {
    addBoxes(batch, [
      [[64, EAST], [21.6, 23], [-16, 30], OAK],
      [[65, EAST], [18, 21.6], [-15, 29], OAK_DARK],
      [[66, EAST], [FLOOR_Y, 18], [16, 29], VENEER],
      [[65.4, 66], [10.6, 17.4], [16.6, 28.4], CREAM],
      [[65.4, 66], [2, 9.8], [16.6, 28.4], CREAM],
      [[65, 67], [FLOOR_Y, 18], [-15, -13], OAK_DARK],
      [[EAST - 3, EAST - 1], [FLOOR_Y, 18], [-15, -13], OAK_DARK],
      // Exercise books
      [[68, 74], [23, 23.4], [2, 10], RED],
      [[68.6, 74.6], [23.4, 23.8], [2.6, 10.4], PARCHMENT],
    ]);
    place(batch, createChair(OAK, TEAL), 57, FLOOR_Y, 5, Math.PI / 2 + 0.25);
    addGlobe(batch, [76, 23, -9]);
    place(
      batch,
      createWindow([44, 36], CREAM, CURTAIN),
      EAST,
      32,
      6,
      -Math.PI / 2,
    );

    // Lamp with a joint
    const add = (part: THREE.BufferGeometry, paint: THREE.Color) =>
      batch.addGeometry(part.translate(76, 23, 22), paint);
    add(
      new THREE.CylinderGeometry(2.4, 2.8, 0.9, 14).translate(0, 0.45, 0),
      RED,
    );
    add(
      new THREE.CylinderGeometry(0.3, 0.3, 9, 6)
        .rotateZ(-0.4)
        .translate(1.6, 4.8, 0),
      BLACK,
    );
    add(
      new THREE.CylinderGeometry(0.3, 0.3, 8, 6).rotateZ(1).translate(0, 11, 0),
      BLACK,
    );
    add(
      new THREE.CylinderGeometry(1, 3, 3.4, 14, 1, true)
        .rotateZ(-0.6)
        .translate(-4, 12, 0),
      RED,
    );
    add(ball(1.1, 1.1, 1.1, 8).translate(-3.8, 11.5, 0), PARCHMENT);
    for (const [z, lean, paint] of [
      [-2, 0.1, MUSTARD],
      [-2.6, -0.16, TEAL],
      [-1.6, -0.05, RED],
    ] as const) {
      batch.addGeometry(
        new THREE.CylinderGeometry(0.3, 0.3, 6, 6)
          .rotateX(lean)
          .translate(71, 27, z),
        paint,
      );
    }
    batch.addGeometry(
      new THREE.CylinderGeometry(1.5, 1.3, 3.6, 10).translate(71, 24.8, -2),
      ORANGE,
    );
  }

  /** Shelves with toys, the horse and a radiator. */
  private addSouthSide(batch: SceneryBatch): void {
    const shelves = new SceneryBatch();
    const half = 24;
    const depth = 13;
    for (const x of [-half, -8, 8, half]) {
      shelves.addBox([x - 0.6, x + 0.6], [0, 46], [0, depth], OAK);
    }
    shelves.addBox([-half, half], [0, 46], [0, 0.6], OAK_DARK);
    for (const y of [1, 16, 31, 45]) {
      shelves.addBox([-half, half], [y, y + 1], [0, depth], OAK);
    }
    addBooks(shelves, this.prng, [-23, -9], 17, [1, 10]);
    addBooks(shelves, this.prng, [9, 23], 32, [1, 10]);
    addBooks(shelves, this.prng, [-7, 7], 2, [1, 10]);
    for (const [x, y, size, paint] of [
      [-16, 2, 9, 1],
      [0, 17, 8, 2],
      [13, 17, 5, 0],
      [19, 17, 4, 3],
      [-16, 32, 7, 3],
      [-2.4, 32, 4.6, 4],
      [3.4, 32, 5.6, 0],
      [16, 2, 8, 1],
    ]) {
      shelves.addBox(
        [x - size / 2, x + size / 2],
        [y, y + size * 0.8],
        [3, 11],
        TOY_COLORS[paint],
      );
    }
    place(batch, shelves, 30, FLOOR_Y, SOUTH, Math.PI);
    addRockingHorse(batch, 34, 96, 1.8);
    place(batch, createRadiator(36, CREAM), -72, 4, SOUTH, Math.PI);
  }

  private addWestSide(batch: SceneryBatch): void {
    // Blackboard on an easel between the two ways to the bathroom
    const [x, z] = [-132, 46];
    for (const side of [-1, 1]) {
      batch.addGeometry(
        new THREE.BoxGeometry(1.2, 40, 1.2)
          .rotateZ(0.14)
          .translate(x + 1.4, 19.6, z + side * 14),
        OAK,
      );
      batch.addGeometry(
        new THREE.BoxGeometry(1.2, 40, 1.2)
          .rotateZ(-0.16)
          .translate(x - 5.6, 19.6, z + side * 12),
        OAK_DARK,
      );
    }
    batch.addBox([x + 2.2, x + 4.4], [10.6, 11.6], [z - 14, z + 14], OAK);

    const board = new SceneryBatch();
    const lean = 0.14;
    const corner = (across: number, up: number) => ({
      x: x + 3.4 - up * lean,
      y: 11.6 + up,
      z: z + across,
    });
    board.addQuad(
      [corner(13.4, 0), corner(-13.4, 0), corner(-13.4, 21), corner(13.4, 21)],
      WHITE,
      [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ],
    );
    this.addMesh(
      'room_blackboard',
      board,
      this.texturedMaterial(createBlackboardTexture()),
    );
  }

  /** Ways to the bathroom, from which steam comes out. */
  private addDoorways(batch: SceneryBatch): void {
    const frame = [BATH_EAST - 0.8, WEST + 0.8] as const;
    const steam = new SceneryBatch();
    for (const [from, to] of DOORWAYS) {
      const [x, bottom, top] = [BATH_WALL, FLOOR_Y, DOOR_TOP];
      steam.addQuad(
        [
          { x, y: bottom, z: to },
          { x, y: bottom, z: from },
          { x, y: top, z: from },
          { x, y: top, z: to },
        ],
        WHITE,
        [
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 1],
        ],
      );
      addBoxes(batch, [
        [frame, [FLOOR_Y, DOOR_TOP], [from - 1.6, from], CREAM],
        [frame, [FLOOR_Y, DOOR_TOP], [to, to + 1.6], CREAM],
        [frame, [DOOR_TOP, DOOR_TOP + 2.4], [from - 1.6, to + 1.6], CREAM],
        // Threshold under the track
        [frame, [FLOOR_Y, -0.03], [from, to], OAK],
      ]);
    }
    // The door is wide open, with its glass and handle to the room
    const [hinge] = DOORWAYS[0];
    const door = [hinge - 24, hinge - 2] as const;
    addBoxes(batch, [
      [[WEST, WEST + 1.2], [0.4, DOOR_TOP - 0.6], door, CREAM],
      [
        [WEST + 1.2, WEST + 1.5],
        [31, 58],
        [door[0] + 3.4, door[1] - 3.4],
        GLASS,
      ],
      [
        [WEST + 1.2, WEST + 1.5],
        [4, 26],
        [door[0] + 3.4, door[1] - 3.4],
        PARCHMENT,
      ],
      [
        [WEST + 1.2, WEST + 2.6],
        [28.4, 29.4],
        [door[0] + 0.8, door[0] + 4.4],
        BLACK,
      ],
    ]);

    this.addMesh('room_door_steam', steam, this.doorSteam);
  }

  private addBathroom(): void {
    const near = new SceneryBatch();
    const alongWalls = new SceneryBatch();
    const tiles = new SceneryBatch();
    addBathroomWalls(tiles, alongWalls, DOORWAYS, DOOR_TOP);
    this.addMesh(
      'room_bath_tiles',
      tiles,
      this.texturedMaterial(createBathTilesTexture(), {
        roughness: 0.22,
        metalness: 0.06,
        bumpScale: 0.035,
      }),
    );
    addBathroomScenery(near, alongWalls, this.prng);
    this.addFurniture(near, alongWalls);
  }

  private addBookcase(batch: SceneryBatch): void {
    const [minX, maxX] = BOOKCASE.x;
    const [minZ, maxZ] = BOOKCASE.z;
    addBoxes(batch, [
      [[minX, maxX], [BOOKCASE.y - 1, BOOKCASE.y], [minZ, maxZ], OAK],
      [[minX, maxX], [FLOOR_Y, 1], [minZ, maxZ], OAK],
      [[minX, maxX], [1, BOOKCASE.y - 1], [minZ, minZ + 0.6], OAK_DARK],
    ]);
    const boards = [minX, minX + 10, minX + 20, maxX - 1];
    for (const x of boards) {
      batch.addBox([x, x + 1], [1, BOOKCASE.y - 1], [minZ, maxZ], OAK);
    }
    for (const x of boards.slice(0, 3)) {
      addBooks(
        batch,
        this.prng,
        [x + 1, x + 10],
        1,
        [minZ + 6, maxZ - 0.4],
        10.4,
      );
    }
  }

  private addChest(batch: SceneryBatch): void {
    const [minX, maxX] = CHEST.x;
    const [minZ, maxZ] = CHEST.z;
    addBoxes(batch, [
      [[minX, maxX], [FLOOR_Y, 8.6], [minZ, maxZ], TEAL],
      [[minX - 0.5, maxX + 0.5], [8.6, CHEST.y], [minZ - 0.5, maxZ + 0.5], OAK],
    ]);
    for (const z of [minZ - 0.3, maxZ]) {
      batch.addBox([minX, maxX], [3.4, 5.4], [z, z + 0.3], MUSTARD);
    }
  }

  /** Cozy blanket fort arching high over the south straight (z = 92). */
  private addBlanketFort(batch: SceneryBatch): void {
    // Supporting chairs stand well outside the track edges (z = 87..97)
    for (const cx of [-90, -72]) {
      place(batch, createChair(OAK, MUSTARD), cx, FLOOR_Y, 79, Math.PI);
      place(batch, createChair(OAK, TEAL), cx, FLOOR_Y, 103, 0);
    }
    // Broomstick ridgepole spanning above the track
    batch.addGeometry(
      new THREE.CylinderGeometry(0.45, 0.45, 36, 8)
        .rotateZ(Math.PI / 2)
        .translate(-81, 27.2, 91),
      OAK_DARK,
    );
    // Pitched striped blanket canopy draped between the chairs
    const stripes = [ORANGE, CREAM, TEAL, MUSTARD, RED];
    const minX = -98;
    const maxX = -64;
    const stripeW = (maxX - minX) / stripes.length;
    stripes.forEach((tint, i) => {
      const x0 = minX + i * stripeW;
      const x1 = x0 + stripeW;
      // North slope (faces up/north)
      batch.addQuad(
        [
          { x: x0, y: 21, z: 78.5 },
          { x: x1, y: 21, z: 78.5 },
          { x: x1, y: 27.4, z: 91 },
          { x: x0, y: 27.4, z: 91 },
        ],
        tint,
      );
      batch.addQuad(
        [
          { x: x0, y: 27.3, z: 91 },
          { x: x1, y: 27.3, z: 91 },
          { x: x1, y: 20.9, z: 78.5 },
          { x: x0, y: 20.9, z: 78.5 },
        ],
        tint,
      );
      // South slope
      batch.addQuad(
        [
          { x: x0, y: 27.4, z: 91 },
          { x: x1, y: 27.4, z: 91 },
          { x: x1, y: 21, z: 103.5 },
          { x: x0, y: 21, z: 103.5 },
        ],
        tint,
      );
      batch.addQuad(
        [
          { x: x0, y: 20.9, z: 103.5 },
          { x: x1, y: 20.9, z: 103.5 },
          { x: x1, y: 27.3, z: 91 },
          { x: x0, y: 27.3, z: 91 },
        ],
        tint,
      );
    });
    // Cushions tucked outside the track barriers
    for (const [cx, cz, tint] of [
      [-95, 81, RED],
      [-67, 81, MUSTARD],
      [-95, 102, TEAL],
      [-67, 102, ORANGE],
    ] as const) {
      batch.addGeometry(ball(3.6, 1.8, 2.8, 10).translate(cx, 1.6, cz), tint);
    }
  }

  /** Everything keeps clear of the track and of the children at the start. */
  private addLooseToys(batch: SceneryBatch): void {
    addTeddy(batch, -132, 18);
    addHummingTop(batch, -36, -30);
    addRubberBall(batch, 32, 26, RED);
    const cube = 2.6;
    const addCube = (x: number, y: number, z: number) =>
      batch.addTurnedBox(
        x,
        y,
        z,
        this.prng.range(-0.3, 0.3),
        [cube, cube, cube],
        TOY_COLORS[Math.floor(this.prng.next() * TOY_COLORS.length)],
      );
    for (let level = 0; level < 4; level += 1) {
      for (let i = 0; i < 4 - level; i += 1) {
        addCube(-55 + (i + level / 2) * (cube + 0.3), level * cube - 0.05, -48);
      }
    }
    for (const [x, z] of [
      [-82, 68],
      [-92, 66],
      [-20, -30],
      [-14, -44],
      [60, 38],
      [36, -20],
      [22, 38],
    ]) {
      addCube(x, -0.05, z);
    }
    for (const [x, z, yaw, shade] of [
      [-96, 62, 0.4, 0],
      [-88, 70, 1.5, 1],
      [-74, 68, 2.4, 2],
      [-22, -38, 0.7, 3],
    ]) {
      addCrayon(batch, x, z, yaw, TOY_COLORS[shade]);
    }
  }

  override followCars(cars: readonly CarSnapshot[]): void {
    this.aquarium.followCars(cars);
    this.bathFoam.followCars(cars);
  }

  /** It is dim in the fort of blankets. */
  override getDarkness({ x, z }: THREE.Vector3): number {
    const { smoothstep } = THREE.MathUtils;
    return (
      smoothstep(x, -104, -96) *
      (1 - smoothstep(x, -66, -58)) *
      smoothstep(z, 79, 85) *
      (1 - smoothstep(z, 99, 105))
    );
  }

  /**
   * The fish swim and the ducks float. Under the water everything is in a blue-green
   * haze, in the bathroom in steam.
   */
  override animate(
    dt: number,
    camera: THREE.Vector3,
    haze: THREE.Fog,
    clearHaze: THREE.Fog,
    lighting?: RoomLighting,
  ): void {
    this.aquarium.animate(dt);
    this.bathFoam.animate(dt, camera);
    const part = THREE.MathUtils.smoothstep(Aquarium.getDepth(camera), -3, 4);
    haze.color.lerpColors(clearHaze.color, UNDERWATER, part);
    haze.near = THREE.MathUtils.lerp(clearHaze.near, 8, part);
    haze.far = THREE.MathUtils.lerp(clearHaze.far, 105, part);

    const cover = THREE.MathUtils.smoothstep(
      camera.x - BATH_WALL,
      STEAM_REACH * 0.5,
      STEAM_REACH,
    );
    this.doorSteam.opacity = cover;
    this.doorSteam.visible = cover > 0;
    const steam = getSteam(camera);
    if (steam > 0.001) {
      haze.color.lerpColors(clearHaze.color, STEAM, steam);
      haze.near = THREE.MathUtils.lerp(clearHaze.near, 24, steam);
      haze.far = THREE.MathUtils.lerp(clearHaze.far, 175, steam);
      if (lighting) {
        lighting.hemi.color.lerpColors(
          lighting.baseHemiSky,
          STEAMY_LIGHT,
          steam,
        );
        lighting.sun.intensity = lighting.baseSunIntensity * (1 - 0.35 * steam);
      }
    }

    if (lighting) {
      const inFort = this.getDarkness(camera);
      if (inFort > 0.001) {
        lighting.hemi.intensity = THREE.MathUtils.lerp(
          lighting.baseHemiIntensity,
          lighting.baseHemiIntensity * 0.65,
          inFort,
        );
        lighting.sun.intensity = THREE.MathUtils.lerp(
          lighting.baseSunIntensity,
          lighting.baseSunIntensity * 0.55,
          inFort,
        );
      }
    }
  }

  override dispose(): void {
    super.dispose();
    this.aquarium.dispose();
    this.bathFoam.dispose();
  }
}
