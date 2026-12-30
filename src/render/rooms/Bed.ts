import * as THREE from 'three';
import { SceneryBatch } from '../SceneryBatch';
import { createGinghamTexture } from '../textures';
import { ball } from '../toys/shapes';
import { createBasin } from './furniture';
import { addCrayon, addRubberBall } from './looseToys';
import { addBoxes, FLOOR_Y } from './Room';

/*
 * Bed of the parents. LIVING_ROOM_TRACK goes in below its foot, turns around in the
 * dark and comes out again. The middle of the bed lies on the X axis.
 */
const FOOT = 222;
const HEAD = 290;
const HALF_WIDTH = 31;
/** The camera of the menu flies just below the slats. */
const SLATS_Y = 11.4;
const MATTRESS_Y = SLATS_Y + 2.8;

/** On the way in the torch shines at the alarm clock on the road. */
const TORCH = { x: 251, y: 1.15, z: 2.2 } as const;
const TORCH_TARGET = { x: 241.6, y: 2.6, z: -12.4 } as const;
const BEAM_LENGTH = 17;

/** Dad's ankles; his feet stick out over the foot of the bed. */
const ANKLE = { x: 219.6, y: 15.2 } as const;
const ANKLES_Z = [-4.7, 4.4] as const;
const BIG_TOE_Y = 6.2;

const CAT_X = 281;
const EYES = { x: CAT_X - 6.35, y: 6.6 } as const;

const color = (hex: number) => new THREE.Color(hex);
const WOOD = color(0x6d432a);
const WOOD_LIGHT = color(0x8a5a38);
const SLAT = color(0xc79a62);
const TICKING = color(0xcbbf9f);
const PILLOW = color(0xf2ebda);
const SKIN = color(0xe5a680);
const SOLE = color(0xeebc9c);
const SOCK = color(0x5d6b78);
const SOCK_STRIPE = color(0xb9412f);
const LEATHER = color(0x8b5a33);
const LEATHER_DARK = color(0x54351f);
const BRASS = color(0xd6b45a);
const ENAMEL = color(0xefece0);
const ENAMEL_RIM = color(0x3f6f9a);
const CARDBOARD = color(0xb98f5e);
const CARDBOARD_LID = color(0x4f7f78);
const DUST = [0x9b9285, 0x857d72, 0xaaa196].map(color);
const BLACK = color(0x1d1918);
const GUMS = color(0xd9747a);
const TOOTH = color(0xf6f1e2);
const TIN = color(0xb8322a);
const CHROME = color(0xc4c2ba);
const GLOW = color(0xffe7a6);
const RED = color(0xb9412f);
const MUSTARD = color(0xd9a032);
const TEAL = color(0x4b8a8a);
const CAT_EYE = color(0xd3ec4e);

/** 0 in the lane that leads under the bed, 1 in the one that leads out. */
export function getWayOut({ z }: THREE.Vector3): number {
  return THREE.MathUtils.smoothstep(z, -4, 12);
}

/**
 * How dark it is around a camera: all the way under the bed, not at all outside.
 * Eyes get used to it in advance, on the way in as well as on the way out.
 */
export function getDarkness(camera: THREE.Vector3): number {
  const { x, z } = camera;
  const from = FOOT - 20 + 18 * getWayOut(camera);
  return (
    THREE.MathUtils.smoothstep(x, from, from + 24) *
    (1 - THREE.MathUtils.smoothstep(Math.abs(z), 26, 34))
  );
}

function addFrame(batch: SceneryBatch): void {
  const inner = HALF_WIDTH - 1.6;
  for (const side of [-1, 1]) {
    const across = (from: number, to: number) =>
      side < 0 ? ([-to, -from] as const) : ([from, to] as const);
    addBoxes(batch, [
      [[FOOT, FOOT + 3], [FLOOR_Y, 15], across(28, HALF_WIDTH), WOOD],
      [[HEAD - 3, HEAD], [FLOOR_Y, 15], across(28, HALF_WIDTH), WOOD],
      [[FOOT, HEAD], [SLATS_Y, 14.4], across(inner, HALF_WIDTH), WOOD],
    ]);
    batch.addGeometry(
      ball(2, 1.2, 2, 8).translate(FOOT + 1.5, 15.4, side * 29.5),
      WOOD_LIGHT,
    );
    batch.addGeometry(
      ball(6, 2.8, 10.5, 10).translate(HEAD - 10, 17.4, side * 15),
      PILLOW,
    );
  }
  addBoxes(batch, [
    [[FOOT, FOOT + 1.6], [SLATS_Y, 13.2], [-inner, inner], WOOD],
    [[HEAD - 2.4, HEAD], [FLOOR_Y, 31], [-HALF_WIDTH, HALF_WIDTH], WOOD],
    [[HEAD - 2.8, HEAD - 2.4], [17, 29], [-28, -1.4], WOOD_LIGHT],
    [[HEAD - 2.8, HEAD - 2.4], [17, 29], [1.4, 28], WOOD_LIGHT],
    // The leg in the middle holds a beam
    [[240.4, 242.6], [FLOOR_Y, SLATS_Y], [-1.1, 1.1], WOOD],
    [[FOOT + 1.6, HEAD - 3], [SLATS_Y - 0.3, SLATS_Y + 0.2], [-0.8, 0.8], WOOD],
    [
      [FOOT + 1.6, HEAD - 3],
      [SLATS_Y + 0.8, MATTRESS_Y],
      [-inner, inner],
      TICKING,
    ],
  ]);
  for (let x = FOOT + 4; x < HEAD - 5; x += 5.4) {
    batch.addBox(
      [x, x + 2.2],
      [SLATS_Y + 0.1, SLATS_Y + 0.8],
      [-inner, inner],
      SLAT,
    );
  }
}

/** Soles to whoever comes in. One foot has a sock with a hole for the big toe. */
function addFeet(batch: SceneryBatch): void {
  ANKLES_Z.forEach((ankleZ, i) => {
    const hasSock = i === 1;
    const cover = hasSock ? SOCK : SKIN;
    const inside = -Math.sign(ankleZ);
    const add = (part: THREE.BufferGeometry, paint: THREE.Color) =>
      batch.addGeometry(part.translate(ANKLE.x, ANKLE.y, ankleZ), paint);
    const alongLeg = (part: THREE.BufferGeometry, distance: number) =>
      part
        .rotateZ(-Math.PI / 2)
        .translate(distance, 0, 0)
        .rotateZ(0.13);
    add(alongLeg(new THREE.CylinderGeometry(2.1, 1.6, 14, 12), 7.4), cover);
    if (hasSock) {
      for (const distance of [3.4, 5]) {
        add(
          alongLeg(new THREE.CylinderGeometry(1.86, 1.86, 0.8, 12), distance),
          SOCK_STRIPE,
        );
      }
    }
    add(ball(1.75, 2, 1.7, 12).translate(0.1, -0.7, 0), cover);
    add(ball(1.3, 4.3, 1.55, 12).translate(-0.4, 2.1, 0), cover);
    add(ball(1.15, 1.9, 2.15, 12).translate(-0.6, 4.2, 0), cover);
    if (hasSock) {
      // Toes make one bump under the wool
      add(ball(0.95, 1.1, 1.7, 12).translate(-0.4, 5.9, -inside * 0.5), cover);
      return;
    }
    add(ball(0.6, 1.4, 1.35, 10).translate(-1.45, -0.7, 0), SOLE);
    add(ball(0.5, 1.4, 1.75, 10).translate(-1.4, 4.2, 0), SOLE);
    for (let toe = 1; toe < 5; toe += 1) {
      const size = 0.56 - toe * 0.045;
      add(
        ball(size, size * 1.35, size, 8).translate(
          -0.7,
          6.35 - toe * 0.2,
          inside * (1.42 - toe * 0.82),
        ),
        SKIN,
      );
    }
  });
}

/** Everything that has ever rolled or been pushed under there. */
function addLostThings(batch: SceneryBatch): void {
  // Suitcase from the honeymoon
  const [left, right, back, front] = [263, 285, -29.2, -24.6];
  addBoxes(batch, [
    [[left, right], [FLOOR_Y, 9.4], [back, front], LEATHER],
    [
      [left - 0.15, right + 0.15],
      [4.5, 4.9],
      [back - 0.1, front + 0.15],
      LEATHER_DARK,
    ],
    [[271, 277], [9.4, 10.4], [-27.4, -26.4], LEATHER_DARK],
  ]);
  for (const x of [266.4, 279.4]) {
    addBoxes(batch, [
      [[x, x + 1.8], [FLOOR_Y, 9.6], [back - 0.2, front + 0.25], LEATHER_DARK],
      [[x + 0.2, x + 1.6], [5.6, 7], [front + 0.25, front + 0.5], BRASS],
    ]);
  }
  for (const [x, y, size, sides, paint] of [
    [271.4, 3.2, 1.5, 16, RED],
    [275.4, 6.6, 1.4, 4, MUSTARD],
    [276.4, 2.4, 1.2, 3, TEAL],
    [283.2, 4, 1.1, 16, TOOTH],
  ] as const) {
    batch.addGeometry(
      new THREE.CylinderGeometry(size, size, 0.1, sides)
        .rotateX(Math.PI / 2)
        .rotateZ(x)
        .translate(x, y, front + 0.1),
      paint,
    );
  }

  // Chamber pot
  const pot = (part: THREE.BufferGeometry, paint: THREE.Color) =>
    batch.addGeometry(part.translate(234, FLOOR_Y, 26.4), paint);
  pot(
    createBasin(
      [
        [0, 1.9, 1.9],
        [1.6, 2.8, 2.8],
        [4.2, 2.9, 2.9],
        [5, 3.5, 3.5],
        [5, 3, 3],
        [1.2, 2.2, 2.2],
        [1, 0.1, 0.1],
      ],
      2,
      16,
    ),
    ENAMEL,
  );
  pot(
    new THREE.TorusGeometry(3.35, 0.24, 5, 16)
      .rotateX(Math.PI / 2)
      .translate(0, 5, 0),
    ENAMEL_RIM,
  );
  pot(
    new THREE.TorusGeometry(1.2, 0.3, 5, 9, Math.PI * 1.2)
      .rotateZ(Math.PI / 2 + 0.3)
      .translate(-3.2, 3.2, 0),
    ENAMEL,
  );

  // Boxes with shoes that did not go with anything
  batch.addTurnedBox(269, FLOOR_Y, 27, 0.1, [10, 3.6, 5.4], CARDBOARD);
  batch.addTurnedBox(269, 3.4, 27, 0.1, [10.4, 1.2, 5.8], CARDBOARD_LID);
  batch.addTurnedBox(268.4, 4.6, 27.2, -0.16, [9.4, 3.2, 5], CARDBOARD_LID);
  batch.addTurnedBox(268.4, 7.8, 27.2, -0.16, [9.8, 1, 5.4], CARDBOARD);

  addRubberBall(batch, 232, -3.4, RED);
  addCrayon(batch, 237, 5.6, 0.7, MUSTARD);
  // Sock whose other half has been looked for since spring
  const sock = (part: THREE.BufferGeometry, paint: THREE.Color) =>
    batch.addGeometry(part.rotateY(0.5).translate(227.6, 0.3, 4), paint);
  sock(ball(2.2, 0.5, 0.95, 9), MUSTARD);
  sock(ball(1, 0.52, 2, 9).translate(1.6, 0, 1.4), MUSTARD);
  sock(new THREE.BoxGeometry(0.9, 0.9, 1.9).translate(1.6, 0.02, 2.4), RED);

  addDentures(batch, 246.6, -5, 0.9);
  addTorch(batch);
}

/** Dad has been looking for them as well. */
function addDentures(
  batch: SceneryBatch,
  x: number,
  z: number,
  yaw: number,
): void {
  const add = (part: THREE.BufferGeometry, paint: THREE.Color) =>
    batch.addGeometry(part.rotateY(yaw).translate(x, FLOOR_Y, z), paint);
  // The upper row lies open on the lower one
  for (const [lift, lean, side] of [
    [0.5, 0, 1],
    [1.75, -0.42, -1],
  ]) {
    const place = (part: THREE.BufferGeometry) =>
      part.rotateX(lean).translate(0, lift, 0);
    add(
      place(
        new THREE.TorusGeometry(1.35, 0.48, 6, 12, Math.PI)
          .rotateX(-Math.PI / 2)
          .scale(1, 0.9, 1.15),
      ),
      GUMS,
    );
    for (let tooth = 0; tooth < 9; tooth += 1) {
      const angle = Math.PI * (0.08 + (tooth / 8) * 0.84);
      add(
        place(
          new THREE.BoxGeometry(0.42, 0.62, 0.28)
            .rotateY(Math.PI / 2 - angle)
            .translate(
              Math.cos(angle) * 1.5,
              side * 0.5,
              -Math.sin(angle) * 1.72,
            ),
        ),
        TOOTH,
      );
    }
  }
}

/** Turns something that points to +Y so that it points where the torch does. */
function aimTorch(part: THREE.BufferGeometry): THREE.BufferGeometry {
  const { x, y, z } = TORCH;
  const way = new THREE.Vector3(
    TORCH_TARGET.x - x,
    TORCH_TARGET.y - y,
    TORCH_TARGET.z - z,
  ).normalize();
  return part
    .applyQuaternion(
      new THREE.Quaternion().setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        way,
      ),
    )
    .translate(x, y, z);
}

function addTorch(batch: SceneryBatch): void {
  const add = (part: THREE.BufferGeometry, paint: THREE.Color) =>
    batch.addGeometry(aimTorch(part), paint);
  add(
    new THREE.CylinderGeometry(0.72, 0.72, 4.6, 12).translate(0, -3.6, 0),
    TIN,
  );
  add(
    new THREE.CylinderGeometry(1.15, 0.72, 1.3, 12).translate(0, -0.65, 0),
    CHROME,
  );
  add(new THREE.CylinderGeometry(1, 1, 0.06, 12).translate(0, 0.02, 0), GLOW);
  add(
    new THREE.CylinderGeometry(0.76, 0.76, 0.4, 12).translate(0, -5.8, 0),
    CHROME,
  );
}

/** In Czech dust bunnies are kittens, so some of them have ears. */
function addDust(batch: SceneryBatch): void {
  for (const [x, z, size, hasEars] of [
    [228.5, -26.4, 1.5, 1],
    [234.5, -25, 1, 0],
    [239.4, -27, 1.7, 1],
    [257, -26.6, 1.2, 0],
    [276, -17.5, 1.5, 1],
    [274, 14.5, 1.2, 0],
    [279, 19, 1.7, 1],
    [256.4, 26.6, 1.6, 1],
    [247, 25.4, 1.1, 0],
    [241.4, 27.4, 1.5, 1],
    [225.8, -5.4, 0.9, 0],
    [255.4, 4.6, 1.1, 1],
  ]) {
    const paint = DUST[Math.round(x + z + 60) % DUST.length];
    const add = (part: THREE.BufferGeometry) =>
      batch.addGeometry(part.rotateY(x).translate(x, 0, z), paint);
    add(ball(size * 1.2, size * 0.8, size, 7).translate(0, size * 0.6, 0));
    add(
      ball(size * 0.7, size * 0.6, size * 0.7, 6).translate(
        -size,
        size * 0.95,
        0,
      ),
    );
    if (!hasEars) continue;
    for (const side of [-1, 1]) {
      add(
        new THREE.ConeGeometry(size * 0.26, size * 0.6, 4).translate(
          -size,
          size * 1.6,
          side * size * 0.36,
        ),
      );
    }
  }
}

/** Black cat at the far end. All that one sees of it are its eyes. */
function addCat(batch: SceneryBatch): void {
  const add = (part: THREE.BufferGeometry) =>
    batch.addGeometry(part.translate(CAT_X, 0, 0), BLACK);
  add(ball(5.4, 3.7, 4.2, 12).translate(1.6, 3.6, 0));
  add(ball(2.5, 3.2, 3, 10).translate(-2.4, 3.4, 0));
  add(ball(2.5, 2.3, 2.7, 12).translate(-3.8, 6.3, 0));
  for (const side of [-1, 1]) {
    add(
      new THREE.ConeGeometry(1, 2.3, 4)
        .rotateY(Math.PI / 4)
        .scale(0.55, 1, 1)
        .rotateX(side * 0.22)
        .translate(-3.6, 9, side * 1.6),
    );
    add(ball(2, 0.8, 0.95, 8).translate(-4, 0.7, side * 1.6));
  }
}

/** The bed and dad in it, but for the duvet. */
export function addBed(batch: SceneryBatch): void {
  addFrame(batch);
  addFeet(batch);
}

/** The shadow of the bed covers all of it, so nothing here needs its own. */
export function addThingsUnderBed(batch: SceneryBatch): void {
  addLostThings(batch);
  addDust(batch);
  addCat(batch);
}

/**
 * Duvet that hangs down to the floor on both sides. Somebody has lifted its hem on
 * the north side, to see where the toys have gone.
 */
export function createDuvet(): THREE.BufferGeometry {
  const [from, to] = [FOOT + 1.2, HEAD - 6];
  const stations = 26;
  const check = 8;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let columns = 0;
  for (let i = 0; i <= stations; i += 1) {
    const x = from + ((to - from) * i) / stations;
    const lifted = Math.exp(-(((x - 252) / 11) ** 4));
    // Legs lie under it up to here, dad's belly is further
    const legs = 1.5 * (1 - THREE.MathUtils.smoothstep(x, 246, 258));
    const belly = 6.5 * Math.exp(-(((x - 262) / 7) ** 2));
    const getSide = (side: number): [y: number, z: number][] => {
      const fold = Math.sin(x * 1.15 + side) * 0.7 + Math.sin(x * 0.47) * 0.4;
      const hem = side < 0 ? 4.4 + 7.2 * lifted : 4.4;
      return [
        [hem, side * (HALF_WIDTH + 1.6 + fold)],
        [Math.max(hem + 0.6, 10), side * (HALF_WIDTH + 1.2 + fold * 0.6)],
        [14.6, side * (HALF_WIDTH + 0.5 + fold * 0.2)],
        [16.2, side * (HALF_WIDTH - 2.4)],
        [16.8, side * 14],
        [16.6 + legs + belly * 0.6, side * 4.6],
      ];
    };
    const profile = [
      ...getSide(-1),
      [16.6 + belly, 0] as const,
      ...getSide(1).reverse(),
    ];
    columns = profile.length;
    let along = 0;
    profile.forEach(([y, z], column) => {
      if (column > 0) {
        const [lastY, lastZ] = profile[column - 1];
        along += Math.hypot(y - lastY, z - lastZ);
      }
      positions.push(x, y, z);
      uvs.push(x / check, along / check);
      if (i === 0 || column === 0) return;
      const here = i * columns + column;
      const [left, before] = [here - 1, here - columns];
      indices.push(before - 1, before, left, before, here, left);
    });
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(positions, 3),
  );
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/** Open and shut again; the cat blinks slowly, because it trusts you. */
export function getEyelids(time: number): number {
  const phase = time % 5.2;
  const shut =
    THREE.MathUtils.smoothstep(phase, 4.2, 4.5) *
    (1 - THREE.MathUtils.smoothstep(phase, 4.7, 5.1));
  return 1 - 0.94 * shut;
}

/** What lives and shines in the bed and below it. */
export class BedLife {
  readonly root = new THREE.Group();
  private readonly duvetTexture = createGinghamTexture('#3b6ea5');
  /** From the door one sees only darkness below the bed, and the eyes in it. */
  private readonly darkness: THREE.Mesh<
    THREE.BufferGeometry,
    THREE.MeshBasicMaterial
  >;
  private readonly eyes: THREE.Mesh;
  private readonly beam: THREE.Mesh<
    THREE.BufferGeometry,
    THREE.MeshBasicMaterial
  >;
  private readonly light = new THREE.PointLight(0xffcf87, 0, 62, 0.7);
  private readonly toes: THREE.Mesh[];
  /** The mattress gives in under dad. */
  private readonly bulge: THREE.Mesh;
  private time = 0;

  constructor() {
    this.root.name = 'bed_life';
    this.addMesh(
      'bed_duvet',
      createDuvet(),
      new THREE.MeshLambertMaterial({
        map: this.duvetTexture,
        side: THREE.DoubleSide,
      }),
    );

    this.darkness = this.addMesh(
      'bed_darkness',
      new THREE.PlaneGeometry(HALF_WIDTH * 2 - 6, SLATS_Y - FLOOR_Y)
        .rotateY(-Math.PI / 2)
        .translate(FOOT + 1.8, (SLATS_Y + FLOOR_Y) / 2, 0),
      new THREE.MeshBasicMaterial({
        color: 0x0d0a09,
        transparent: true,
        depthWrite: false,
      }),
    );
    this.darkness.renderOrder = 1;

    const eyes = new SceneryBatch();
    for (const side of [-1, 1]) {
      const add = (part: THREE.BufferGeometry, paint: THREE.Color) =>
        eyes.addGeometry(
          part.rotateY(-Math.PI / 2 + side * 0.32).translate(0, 0, side * 1.12),
          paint,
        );
      add(new THREE.CircleGeometry(0.72, 14), CAT_EYE);
      add(
        new THREE.CircleGeometry(0.62, 10)
          .scale(0.24, 1, 1)
          .translate(0, 0, 0.05),
        BLACK,
      );
    }
    this.eyes = this.addMesh(
      'cat_eyes',
      eyes.build(),
      new THREE.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        fog: false,
      }),
      [EYES.x, EYES.y, 0],
    );
    this.eyes.renderOrder = 2;

    this.beam = this.addMesh(
      'torch_beam',
      createBeam(),
      new THREE.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
        fog: false,
      }),
    );
    this.beam.renderOrder = 2;
    this.light.position.set(245, 6.4, -7.4);
    this.root.add(this.light);

    const skin = new THREE.MeshLambertMaterial({ color: SKIN });
    this.toes = ANKLES_Z.map((ankleZ) =>
      this.addMesh(
        'dad_toe',
        ball(0.84, 1.25, 0.78, 10).translate(0, 0.9, 0),
        skin,
        [ANKLE.x - 0.7, ANKLE.y + BIG_TOE_Y - 0.4, ankleZ * 0.7],
      ),
    );
    this.bulge = this.addMesh(
      'dad_bulge',
      ball(12, 1.7, 8.5, 14),
      new THREE.MeshLambertMaterial({ color: TICKING }),
      [251, SLATS_Y + 0.6, 0],
    );
    this.animate(0, this.root.position);
  }

  private addMesh<Material extends THREE.Material>(
    name: string,
    geometry: THREE.BufferGeometry,
    material: Material,
    [x, y, z]: readonly [number, number, number] = [0, 0, 0],
  ): THREE.Mesh<THREE.BufferGeometry, Material> {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    mesh.position.set(x, y, z);
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    this.root.add(mesh);
    return mesh;
  }

  animate(dt: number, camera: THREE.Vector3): void {
    this.time += dt;
    const { time } = this;
    const dark = getDarkness(camera);
    const { smoothstep } = THREE.MathUtils;

    this.darkness.material.opacity =
      0.94 * (1 - smoothstep(camera.x, FOOT - 46, FOOT - 16));
    this.beam.material.opacity = 0.25 + 0.75 * dark;
    this.light.intensity = 3 * dark;

    this.eyes.scale.y = getEyelids(time);
    this.eyes.updateMatrix();
    // One wiggle now and then, each foot on its own
    for (let i = 0; i < this.toes.length; i += 1) {
      const phase = (time + i * 1.7) % 3.4;
      const wiggle = phase < 1.1 ? Math.sin((phase / 1.1) * Math.PI * 4) : 0;
      this.toes[i].rotation.z = wiggle * 0.3;
      this.toes[i].updateMatrix();
    }
    this.bulge.scale.y = 1 + 0.32 * Math.sin(time * 1.5);
    this.bulge.updateMatrix();
  }

  dispose(): void {
    for (const mesh of this.root.children) {
      if (!(mesh instanceof THREE.Mesh)) continue;
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    this.duvetTexture.dispose();
  }
}

/** Cone of light that fades with the distance from the torch. */
function createBeam(): THREE.BufferGeometry {
  const geometry = new THREE.CylinderGeometry(
    4.4,
    0.9,
    BEAM_LENGTH,
    18,
    3,
    true,
  ).translate(0, BEAM_LENGTH / 2, 0);
  const { array, count } = geometry.getAttribute('position');
  const colors: number[] = [];
  for (let i = 0; i < count; i += 1) {
    const left = 1 - array[i * 3 + 1] / BEAM_LENGTH;
    const strength = 0.3 * left ** 1.6;
    colors.push(strength, strength * 0.86, strength * 0.56);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return aimTorch(geometry);
}
