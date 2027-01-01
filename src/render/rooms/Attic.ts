import * as THREE from 'three';
import { createPrng } from '../../sim/prng';
import type { Track } from '../../sim/track';
import type { Lookout } from '../children/Children';
import { SceneryBatch } from '../SceneryBatch';
import { createAtticFloorTexture } from '../textures';
import { addBooks, createWindow, createWindowView, place } from './furniture';
import {
  addBoxes,
  addFloor,
  addWall,
  FLOOR_Y,
  type KeepOutZone,
  Room,
  type RoomLighting,
  WHITE,
} from './Room';
import { addSupports, type Surface } from './supports';

const WEST = -114;
const EAST = 166;
const NORTH = -84;
const SOUTH = 82;
const ATTIC_CEILING = 86;

const WORKBENCH: Surface = { x: [-90, -10], z: [-64, -36], y: 17.6 };
const TRUNKS: Surface = { x: [-2, 14], z: [-62, -40], y: 12 };
const CHIMNEY: KeepOutZone = { x: [18, 36], z: [-8, 10] };

const color = (hex: number) => new THREE.Color(hex);
const PLASTER = color(0xdcd0b6);
const EAVES_PLASTER = color(0x8d826e);
const TIMBER = color(0x6b472a);
const TIMBER_DARK = color(0x4a301b);
const OAK = color(0xa57442);
const BRICK_A = color(0x9b543b);
const BRICK_B = color(0x844430);
const MORTAR = color(0xc9bfa8);
const CREAM = color(0xeadfc4);
const SHEET = color(0xe4dcc6);
const LEATHER = color(0x6e4326);
const LEATHER_DARK = color(0x4f2f1a);
const BRASS = color(0xcfa146);
const IRON = color(0x3a3b3f);
const BOX_BROWN = color(0xb9966a);
const TIN_TEAL = color(0x4f7f86);
const TIN_RED = color(0xb34a3c);
const CURTAIN = color(0x7c8f78);
const BULB_GLOW = color(0xffdca0);
const ATTIC_DARK_FOG = color(0x1d1814);

const LANTERN_POS = new THREE.Vector3(114, 34, 24);

const LOOKOUTS: readonly Lookout[] = [
  // Lying on the sunlit floor near the armchair
  {
    x: -36,
    z: 24,
    faces: [-36, 54],
    posture: 'lying',
    hands: 'chin',
    from: 500,
    to: 110,
  },
  // Behind the workbench looking over the jump
  {
    x: 6,
    z: -72,
    faces: [6, -52],
    posture: 'standing',
    cover: 14,
    hands: 'wave',
    from: 150,
    to: 290,
  },
  // Peeking around the brick chimney
  {
    x: 42,
    z: 22,
    faces: [74, 34],
    posture: 'lying',
    hands: 'chin',
    from: 380,
    to: 520,
  },
];

/** Grandpa's dusty attic with a workbench, steamer trunks, brick chimney and dark eaves. */
export class Attic extends Room {
  readonly lookouts = LOOKOUTS;
  override readonly keepOut: readonly KeepOutZone[] = [
    WORKBENCH,
    TRUNKS,
    CHIMNEY,
  ];
  private readonly prng = createPrng(53);
  private readonly lanternLight: THREE.PointLight;
  private time = 0;

  constructor(track: Track) {
    super();
    const floor = new SceneryBatch();
    addFloor(floor, [WEST, EAST], [NORTH, SOUTH], FLOOR_Y, (x, z) => [
      x / 24,
      z / 24,
    ]);
    this.addMesh(
      'room_attic_floor',
      floor,
      this.texturedMaterial(createAtticFloorTexture(), {
        roughness: 0.58,
        metalness: 0.02,
        bumpScale: 0.06,
      }),
    );

    this.addWallsAndBeams();

    const near = new SceneryBatch();
    this.addWorkbench(near);
    this.addTrunks(near);
    this.addChimney(near);
    this.addArmchair(near);
    addSupports(near, track, [WORKBENCH, TRUNKS]);

    const alongWalls = new SceneryBatch();
    this.addWallClutter(alongWalls);
    this.addCourtyardProps(alongWalls);
    this.addFurniture(near, alongWalls);

    // Warm steady hanging lantern bulb in the dark east eaves (shadowless)
    const bulb = new SceneryBatch();
    bulb.addGeometry(
      new THREE.CylinderGeometry(0.2, 0.2, 16, 6).translate(
        LANTERN_POS.x,
        LANTERN_POS.y + 9,
        LANTERN_POS.z,
      ),
      IRON,
    );
    bulb.addGeometry(
      new THREE.CylinderGeometry(1.1, 4.2, 2, 10, 1, true).translate(
        LANTERN_POS.x,
        LANTERN_POS.y + 1.2,
        LANTERN_POS.z,
      ),
      TIN_TEAL,
    );
    bulb.addGeometry(
      new THREE.SphereGeometry(0.95, 8, 6).translate(
        LANTERN_POS.x,
        LANTERN_POS.y,
        LANTERN_POS.z,
      ),
      WHITE,
    );
    const bulbMesh = this.addMesh(
      'room_attic_lantern',
      bulb,
      new THREE.MeshBasicMaterial({ color: BULB_GLOW }),
    );
    bulbMesh.receiveShadow = false;

    this.lanternLight = new THREE.PointLight(0xffcb78, 5.5, 115, 0.5);
    this.lanternLight.castShadow = false;
    this.lanternLight.position.set(
      LANTERN_POS.x,
      LANTERN_POS.y - 2,
      LANTERN_POS.z,
    );
    this.root.add(this.lanternLight);
  }

  private addWallsAndBeams(): void {
    const walls = new SceneryBatch();
    addWall(
      walls,
      [WEST, SOUTH],
      [WEST, NORTH],
      PLASTER,
      FLOOR_Y,
      ATTIC_CEILING,
    );
    addWall(
      walls,
      [WEST, NORTH],
      [EAST, NORTH],
      PLASTER,
      FLOOR_Y,
      ATTIC_CEILING,
    );
    addWall(
      walls,
      [EAST, NORTH],
      [EAST, SOUTH],
      EAVES_PLASTER,
      FLOOR_Y,
      ATTIC_CEILING,
    );
    addWall(
      walls,
      [EAST, SOUTH],
      [WEST, SOUTH],
      PLASTER,
      FLOOR_Y,
      ATTIC_CEILING,
    );

    // Low sloped ceiling over the dark east eaves (strictly above floor roads)
    walls.addQuad(
      [
        { x: 86, y: 58, z: -20 },
        { x: EAST, y: 36, z: -20 },
        { x: EAST, y: 36, z: SOUTH },
        { x: 86, y: 58, z: SOUTH },
      ],
      TIMBER_DARK,
    );
    walls.addQuad(
      [
        { x: 86, y: 58, z: SOUTH },
        { x: EAST, y: 36, z: SOUTH },
        { x: EAST, y: 36, z: -20 },
        { x: 86, y: 58, z: -20 },
      ],
      EAVES_PLASTER,
    );

    // Timber posts along walls and overhead rafters well above every track segment
    for (const x of [-96, -34, 28, 90, 152]) {
      walls.addBox(
        [x - 1.5, x + 1.5],
        [FLOOR_Y, ATTIC_CEILING],
        [NORTH, NORTH + 3],
        TIMBER,
      );
      walls.addBox(
        [x - 1.5, x + 1.5],
        [FLOOR_Y, ATTIC_CEILING],
        [SOUTH - 3, SOUTH],
        TIMBER,
      );
      walls.addBox([x - 1.6, x + 1.6], [70, 74], [NORTH, SOUTH], TIMBER_DARK);
    }

    // South-west dormer window
    place(
      walls,
      createWindow([42, 32], CREAM, CURTAIN),
      -26,
      36,
      SOUTH,
      Math.PI,
    );
    this.addMesh(
      'room_attic_walls',
      walls,
      new THREE.MeshLambertMaterial({ vertexColors: true }),
    );

    const view = new SceneryBatch();
    place(view, createWindowView([42, 32]), -26, 36, SOUTH, Math.PI);
    this.addMesh(
      'room_window_view',
      view,
      new THREE.MeshBasicMaterial({ vertexColors: true }),
    );

    const beams = new SceneryBatch();
    const beamTint = color(0xffe6b0);
    for (const [x0, x1, dx] of [
      [-45, -30, 8],
      [-26, -9, 10],
    ] as const) {
      beams.addQuad(
        [
          { x: x0, y: 52, z: SOUTH - 0.8 },
          { x: x1, y: 52, z: SOUTH - 0.8 },
          { x: x1 + dx, y: 2, z: SOUTH - 52 },
          { x: x0 + dx, y: 2, z: SOUTH - 52 },
        ],
        beamTint,
        undefined,
        [1, 1, 0, 0],
      );
    }
    this.addSunbeams(beams);
  }

  private addWorkbench(batch: SceneryBatch): void {
    const [minX, maxX] = WORKBENCH.x;
    const [minZ, maxZ] = WORKBENCH.z;
    const { y } = WORKBENCH;
    addBoxes(batch, [
      [[minX, maxX], [y - 2, y], [minZ, maxZ], OAK],
      [[minX + 2, maxX - 2], [4, 5.2], [minZ + 2, maxZ - 2], TIMBER],
      [[minX + 2, maxX - 2], [11.6, 15.6], [minZ + 2, maxZ - 1.5], TIMBER],
      // Wooden vice protruding slightly on the south edge (clear of road)
      [[-28, -18], [13.5, 17.4], [maxZ, maxZ + 2.6], TIMBER_DARK],
      [[-24, -22], [14.8, 16.2], [maxZ + 2.6, maxZ + 4.4], IRON],
    ]);
    for (const x of [minX + 2, maxX - 5]) {
      for (const z of [minZ + 2, maxZ - 5]) {
        batch.addBox([x, x + 3], [FLOOR_Y, y - 2], [z, z + 3], TIMBER_DARK);
      }
    }
  }

  private addTrunks(batch: SceneryBatch): void {
    const [minX, maxX] = TRUNKS.x;
    const [minZ, maxZ] = TRUNKS.z;
    addBoxes(batch, [
      [[minX, maxX], [FLOOR_Y, 6.2], [minZ, maxZ], LEATHER],
      [
        [minX + 0.6, maxX - 0.6],
        [6.2, TRUNKS.y],
        [minZ + 1, maxZ - 1],
        LEATHER_DARK,
      ],
      // Brass corner straps
      [[minX + 2, minX + 3.2], [FLOOR_Y, 6.3], [minZ - 0.2, maxZ + 0.2], BRASS],
      [[maxX - 3.2, maxX - 2], [FLOOR_Y, 6.3], [minZ - 0.2, maxZ + 0.2], BRASS],
      [
        [minX + 2.4, minX + 3.6],
        [6.2, TRUNKS.y + 0.1],
        [minZ + 0.8, maxZ - 0.8],
        BRASS,
      ],
      [
        [maxX - 3.6, maxX - 2.4],
        [6.2, TRUNKS.y + 0.1],
        [minZ + 0.8, maxZ - 0.8],
        BRASS,
      ],
    ]);
  }

  private addChimney(batch: SceneryBatch): void {
    const [minX, maxX] = CHIMNEY.x;
    const [minZ, maxZ] = CHIMNEY.z;
    batch.addBox([minX, maxX], [FLOOR_Y, ATTIC_CEILING], [minZ, maxZ], MORTAR);
    for (let y = 0; y < ATTIC_CEILING; y += 6) {
      batch.addBox(
        [minX - 0.25, maxX + 0.25],
        [y, y + 4.8],
        [minZ - 0.25, maxZ + 0.25],
        y % 12 === 0 ? BRICK_A : BRICK_B,
      );
    }
    // Iron soot hatch facing south
    batch.addBox([24, 30], [10, 17], [maxZ + 0.25, maxZ + 0.9], IRON);
    batch.addBox([26.5, 27.5], [12.5, 14.5], [maxZ + 0.9, maxZ + 1.5], BRASS);
  }

  private addArmchair(batch: SceneryBatch): void {
    // Vintage armchair tucked safely inside the central courtyard under a dust sheet
    addBoxes(batch, [
      [[-34, -12], [2, 12], [-10, 12], SHEET],
      [[-34, -12], [12, 26], [-10, -2], SHEET],
      [[-34, -29], [12, 18], [-2, 12], SHEET],
      [[-17, -12], [12, 18], [-2, 12], SHEET],
    ]);
    for (const x of [-33, -14]) {
      for (const z of [-9, 9]) {
        batch.addBox([x, x + 2], [FLOOR_Y, 2], [z, z + 2], TIMBER_DARK);
      }
    }
  }

  private addCourtyardProps(batch: SceneryBatch): void {
    // Stacked moving boxes & books clear of every road segment
    addBoxes(batch, [
      [[-8, 6], [FLOOR_Y, 8.5], [-16, -2], BOX_BROWN],
      [[-6, 4], [8.5, 15], [-14, -4], BOX_BROWN],
      [[-4, 12], [FLOOR_Y, 7], [14, 24], TIMBER],
      [[40, 48], [FLOOR_Y, 8], [-12, -2], TIN_RED],
    ]);
    addBooks(batch, this.prng, [-34, -18], FLOOR_Y, [16, 24], 9);

    // Standing brass floor lamp beside the armchair
    batch.addGeometry(
      new THREE.CylinderGeometry(2.8, 3.2, 1, 12).translate(-40, 0.5, -2),
      BRASS,
    );
    batch.addGeometry(
      new THREE.CylinderGeometry(0.45, 0.45, 34, 8).translate(-40, 17, -2),
      BRASS,
    );
    batch.addGeometry(
      new THREE.CylinderGeometry(2.8, 5.4, 7, 14).translate(-40, 35, -2),
      CREAM,
    );
  }

  private addWallClutter(batch: SceneryBatch): void {
    // Tool pegboard behind the workbench along the north wall
    addBoxes(batch, [
      [[-82, -18], [26, 48], [NORTH, NORTH + 1.2], TIMBER],
      // Hanging saw blade & wooden handle
      [[-72, -56], [36, 40], [NORTH + 1.2, NORTH + 1.8], IRON],
      [[-76, -72], [35, 42], [NORTH + 1.2, NORTH + 2.2], OAK],
      // Hanging hammer & wrench silhouettes
      [[-46, -44], [30, 42], [NORTH + 1.2, NORTH + 2.0], OAK],
      [[-49, -41], [40, 43], [NORTH + 1.2, NORTH + 2.2], IRON],
      [[-32, -29], [31, 44], [NORTH + 1.2, NORTH + 2.0], IRON],
    ]);
    // Paint tins along the north-west floor edge
    for (const [tx, tz, tint] of [
      [-104, -72, TIN_RED],
      [-98, -70, TIN_TEAL],
      [-102, 70, TIN_TEAL],
    ] as const) {
      batch.addGeometry(
        new THREE.CylinderGeometry(3.2, 3.2, 7.6, 12).translate(tx, 3.8, tz),
        tint,
      );
    }

    // Crates & dusty suitcases in the dark east eaves (clear of x = 132 road)
    addBoxes(batch, [
      [[151, 165], [FLOOR_Y, 13], [-10, 8], TIMBER],
      [[152, 165], [13, 23], [-8, 6], BOX_BROWN],
      [[151, 165], [FLOOR_Y, 15], [32, 48], LEATHER],
      [[153, 165], [15, 24], [34, 46], BOX_BROWN],
      [[126, 164], [FLOOR_Y, 12], [68, 81], TIMBER_DARK],
      [[130, 154], [12, 22], [70, 80], LEATHER_DARK],
      [[98, 120], [FLOOR_Y, 14], [69, 81], BOX_BROWN],
      // North-east wall crates (well behind x = 132, z = -52)
      [[152, 165], [FLOOR_Y, 16], [-78, -58], TIMBER],
      [[96, 132], [FLOOR_Y, 14], [-83, -70], BOX_BROWN],
    ]);
  }

  /** Dim under the low sloped roof in the east eaves; sunlit elsewhere. */
  override getDarkness({ x, z }: THREE.Vector3): number {
    return (
      THREE.MathUtils.smoothstep(x, 78, 102) *
      THREE.MathUtils.smoothstep(z, -30, -4)
    );
  }

  override animate(
    dt: number,
    camera: THREE.Vector3,
    haze: THREE.Fog,
    clearHaze: THREE.Fog,
    lighting?: RoomLighting,
  ): void {
    this.time += dt;
    this.lanternLight.intensity = 5.4 + Math.sin(this.time * 2.1) * 0.35;

    const dark = this.getDarkness(camera);
    if (dark <= 0.001) return;
    const { lerp } = THREE.MathUtils;
    haze.color.lerpColors(clearHaze.color, ATTIC_DARK_FOG, dark);
    haze.near = lerp(clearHaze.near, 14, dark);
    haze.far = lerp(clearHaze.far, 115, dark);
    if (lighting) {
      lighting.hemi.intensity = lerp(lighting.baseHemiIntensity, 0.52, dark);
      lighting.sun.intensity = lerp(lighting.baseSunIntensity, 0.25, dark);
    }
  }
}
