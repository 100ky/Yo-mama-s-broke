import * as THREE from 'three';
import { createPrng } from '../sim/prng';
import { offsetFromCentre, type Track, type TrackSample } from '../sim/track';
import type { Vec3, WorldSnapshot } from '../sim/types';
import {
  addParts,
  createAlarmClock,
  createRubberDuck,
  createSlipper,
  createToiletRoll,
} from './household';
import { SCENERY_TILE, SceneryBatch } from './SceneryBatch';
import { createSlotTrackTexture } from './textures';

/**
 * The barrier is drawn this far behind the physical wall: the car collides as a
 * sphere that is narrower than its body, so the bodywork needs some room.
 */
const WALL_GAP = 0.35;
const BLOCK_DEPTH = 0.7;
const BLOCK_HEIGHT = 1;
/** Part of each block's length left free on both ends. */
const BLOCK_JOINT = 0.02;
/** Bends below this radius get red and cream blocks on the outside. */
const WARNING_BEND_RADIUS = 13;

/** Plastic pieces of the track, visible where it leaves the floor. */
export const DECK_THICKNESS = 0.55;
/** Lower parts of the road lie on the floor and hide their sides [m]. */
const MIN_DECK_Y = 0.05;

const LINE_WIDTH = 0.25;
const KERB_WIDTH = 0.8;
const PAINT_Y = 0.015;
/** Samples per piece of the slot-car track; one piece is one texture tile. */
const PIECE_SAMPLES = 4;
const ROAD_STRIPS = 4;
/** Arrows painted in front of a jump: how many samples, from the edge back. */
const ARROW_SAMPLES = 7;

const GATE_HEIGHT = 7.5;
const GATE_BLOCK = 1.5;

const NO_TINT = new THREE.Color(0xffffff);
const CREAM = new THREE.Color(0xf1e6c8);
const RED = new THREE.Color(0xc23a2c);
const BLACK = new THREE.Color(0x2a2624);
const RULER = new THREE.Color(0xe3b04b);
const DECK = new THREE.Color(0x3b3c42);
const ARROW = new THREE.Color(0xf2b632);
const BARE_WOOD = [0xd9b27c, 0xcfa56d, 0xe0bd8a].map((c) => new THREE.Color(c));
const PAINTED_WOOD = [0xb9412f, 0xd9a032, 0x3f7486, 0x5e8a4c].map(
  (c) => new THREE.Color(c),
);

/** Point in the frame of a sample: metres to the right, up and forwards. */
function place(
  sample: TrackSample,
  right: number,
  up: number,
  forward = 0,
): Vec3 {
  const { x, y, z } = offsetFromCentre(sample, right);
  return {
    x: x + sample.dirX * forward,
    y: y + up,
    z: z + sample.dirZ * forward,
  };
}

function mix(a: Vec3, b: Vec3, t: number): Vec3 {
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    z: a.z + (b.z - a.z) * t,
  };
}

/** Everything that follows the centreline: road, kerbs, barriers, start gate. */
export class TrackBuilder {
  readonly root = new THREE.Group();
  private readonly track: Track;
  private readonly prng = createPrng(5);
  private readonly ownedGeometries: THREE.BufferGeometry[] = [];
  private readonly ownedMaterials: THREE.Material[] = [];
  private readonly ownedTextures: THREE.Texture[] = [];
  /** Obstacles that cars can shove, in the order of snapshot.movables. */
  private readonly movables: THREE.Mesh[] = [];

  constructor(track: Track) {
    this.root.name = 'track_root';
    this.track = track;

    const roadTexture = createSlotTrackTexture();
    this.ownedTextures.push(roadTexture);
    const roadMat = new THREE.MeshLambertMaterial({ map: roadTexture });
    const paintMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.ownedMaterials.push(roadMat, paintMat);

    const road = new SceneryBatch();
    this.addRoad(road);
    this.addMesh('track_road', road.build(), roadMat);

    const paint = new SceneryBatch();
    this.addKerbs(paint);
    this.addStartLine(paint);
    this.addCheckpoints(paint);
    this.addOpenEdgeStripes(paint);
    this.addMilkSlicks(paint);
    this.addJumpArrows(paint);
    this.addBoostPadArrows(paint);
    this.addMesh('track_paint', paint.build(), paintMat);

    const blocks = new SceneryBatch();
    const glass = new SceneryBatch();
    this.addDeck(blocks);
    this.addBarriers(blocks);
    this.addStartGate(blocks);
    this.addCheckpointPosts(blocks);
    const hasGlass = this.addObstacles(blocks, glass, paintMat);
    for (const tile of blocks.buildTiles(SCENERY_TILE)) {
      this.addMesh('track_blocks', tile, paintMat).castShadow = true;
    }
    if (hasGlass) {
      const glassMat = new THREE.MeshPhongMaterial({
        color: 0xe2f5e6,
        transparent: true,
        opacity: 0.34,
        shininess: 90,
        depthWrite: false,
        side: THREE.FrontSide,
      });
      this.ownedMaterials.push(glassMat);
      const glassMesh = this.addMesh(
        'track_jar_glass',
        glass.build(),
        glassMat,
      );
      glassMesh.renderOrder = 2;
      glassMesh.receiveShadow = false;
    }
  }

  private addMesh(
    name: string,
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
  ): THREE.Mesh {
    this.ownedGeometries.push(geometry);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    this.root.add(mesh);
    return mesh;
  }

  private pick(colors: readonly THREE.Color[]): THREE.Color {
    return colors[Math.floor(this.prng.next() * colors.length)];
  }

  /** Visits all pieces of the road, but not the gaps. */
  private forEachSegment(
    visit: (from: TrackSample, to: TrackSample, index: number) => void,
  ): void {
    const { samples } = this.track;
    for (let i = 0; i < samples.length; i += 1) {
      if (!samples[i].hasRoad) continue;
      visit(samples[i], samples[(i + 1) % samples.length], i);
    }
  }

  private addRoad(batch: SceneryBatch): void {
    const edge = this.track.roadHalfWidth + WALL_GAP;
    this.forEachSegment((from, to, i) => {
      const v0 = (i % PIECE_SAMPLES) / PIECE_SAMPLES;
      const v1 = v0 + 1 / PIECE_SAMPLES;
      for (let strip = 0; strip < ROAD_STRIPS; strip += 1) {
        const u0 = strip / ROAD_STRIPS;
        const u1 = (strip + 1) / ROAD_STRIPS;
        const left = (u0 * 2 - 1) * edge;
        const right = (u1 * 2 - 1) * edge;
        batch.addQuad(
          [
            place(from, left, 0),
            place(from, right, 0),
            place(to, right, 0),
            place(to, left, 0),
          ],
          NO_TINT,
          [
            [u0, v0],
            [u1, v0],
            [u1, v1],
            [u0, v1],
          ],
        );
      }
    });
  }

  private addKerbs(batch: SceneryBatch): void {
    const edge = this.track.roadHalfWidth + WALL_GAP;
    this.forEachSegment((from, to, i) => {
      const isBend = from.curvature !== 0;
      const inner = edge - (isBend ? KERB_WIDTH : LINE_WIDTH);
      const color = isBend && i % 2 === 0 ? RED : CREAM;
      for (const [left, right] of [
        [-edge, -inner],
        [inner, edge],
      ]) {
        batch.addQuad(
          [
            place(from, left, PAINT_Y),
            place(from, right, PAINT_Y),
            place(to, right, PAINT_Y),
            place(to, left, PAINT_Y),
          ],
          color,
        );
      }
    });
  }

  private addStartLine(batch: SceneryBatch): void {
    const line = this.track.samples[0];
    this.addCheckeredLine(batch, line);
  }

  private addCheckeredLine(batch: SceneryBatch, line: TrackSample): void {
    const columns = 12;
    const square = ((this.track.roadHalfWidth - LINE_WIDTH) * 2) / columns;
    for (let column = 0; column < columns; column += 1) {
      for (let row = 0; row < 2; row += 1) {
        const left = (column - columns / 2) * square;
        const back = (row - 1) * square;
        batch.addQuad(
          [
            place(line, left, PAINT_Y, back),
            place(line, left + square, PAINT_Y, back),
            place(line, left + square, PAINT_Y, back + square),
            place(line, left, PAINT_Y, back + square),
          ],
          (column + row) % 2 === 0 ? CREAM : BLACK,
        );
      }
    }
  }

  private addCheckpoints(batch: SceneryBatch): void {
    const { samples, spacing, checkpoints, roadHalfWidth } = this.track;
    const half = roadHalfWidth - LINE_WIDTH;
    for (const dist of checkpoints) {
      const idx = Math.min(
        samples.length - 1,
        Math.max(0, Math.round(dist / spacing)),
      );
      const line = samples[idx];
      batch.addQuad(
        [
          place(line, -half, PAINT_Y * 1.8, -0.7),
          place(line, half, PAINT_Y * 1.8, -0.7),
          place(line, half, PAINT_Y * 1.8, 0.7),
          place(line, -half, PAINT_Y * 1.8, 0.7),
        ],
        ARROW,
      );
    }
  }

  /** Red/amber hazard edges where barriers have been stripped away. */
  private addOpenEdgeStripes(batch: SceneryBatch): void {
    const edge = this.track.roadHalfWidth + WALL_GAP;
    const inner = edge - 0.5;
    this.forEachSegment((from, to, i) => {
      if (from.hasWalls) return;
      const tint = i % 2 === 0 ? ARROW : RED;
      for (const [left, right] of [
        [-edge, -inner],
        [inner, edge],
      ]) {
        batch.addQuad(
          [
            place(from, left, PAINT_Y * 2.2),
            place(from, right, PAINT_Y * 2.2),
            place(to, right, PAINT_Y * 2.2),
            place(to, left, PAINT_Y * 2.2),
          ],
          tint,
        );
      }
    });
  }

  /** Creamy spilled-milk puddles along slippery Make Way slick zones. */
  private addMilkSlicks(batch: SceneryBatch): void {
    const { samples, spacing, slicks } = this.track;
    const count = samples.length;
    const MILK = new THREE.Color(0xfbf8ef);
    for (const slick of slicks) {
      const startIdx = Math.floor(slick.distance / spacing);
      const steps = Math.max(2, Math.round(slick.length / spacing));
      for (let s = 0; s < steps; s += 1) {
        const from = samples[(startIdx + s) % count];
        const to = samples[(startIdx + s + 1) % count];
        if (!from.hasRoad || !to.hasRoad) continue;
        const wobble = 0.72 + Math.sin(s * 0.9) * 0.24;
        const half =
          slick.halfWidth *
          Math.sin(((s + 0.5) / steps) * Math.PI * 0.9 + 0.15) *
          wobble;
        const shift = Math.sin(s * 0.7) * 0.55;
        batch.addQuad(
          [
            place(from, shift - half, PAINT_Y * 2.4),
            place(from, shift + half, PAINT_Y * 2.4),
            place(to, shift + half, PAINT_Y * 2.4),
            place(to, shift - half, PAINT_Y * 2.4),
          ],
          MILK,
        );
      }
    }
  }

  /** Arrows lead to every edge of the road, which has a striped rim. */
  private addJumpArrows(batch: SceneryBatch): void {
    const { samples, roadHalfWidth } = this.track;
    const count = samples.length;
    const at = (index: number) => samples[(index + count) % count];
    const addStripes = (from: TrackSample, to: TrackSample, t: number) => {
      const stripes = 10;
      const width = (roadHalfWidth * 2) / stripes;
      for (let i = 0; i < stripes; i += 1) {
        const left = -roadHalfWidth + i * width;
        batch.addQuad(
          [
            place(from, left, PAINT_Y * 2),
            place(from, left + width, PAINT_Y * 2),
            mix(
              place(from, left + width, PAINT_Y * 2),
              place(to, left + width, PAINT_Y * 2),
              t,
            ),
            mix(
              place(from, left, PAINT_Y * 2),
              place(to, left, PAINT_Y * 2),
              t,
            ),
          ],
          i % 2 === 0 ? RED : CREAM,
        );
      }
    };

    samples.forEach(({ hasRoad }, edge) => {
      if (hasRoad || !at(edge - 1).hasRoad) return;
      let landing = edge;
      while (!at(landing).hasRoad) landing += 1;
      addStripes(at(edge - 1), at(edge), 1);
      addStripes(at(landing), at(landing + 1), 0.5);

      for (let i = 2; i <= ARROW_SAMPLES; i += 2) {
        const back = at(edge - i - 1);
        const front = at(edge - i);
        for (const side of [-1, 1]) {
          // One half of the arrow; the order keeps its front up
          const inner = [place(back, 0, PAINT_Y), place(front, 0, PAINT_Y)];
          const outer = [
            mix(
              place(back, side * 2.6, PAINT_Y),
              place(at(edge - i - 2), side * 2.6, PAINT_Y),
              0.8,
            ),
            mix(
              place(front, side * 2.6, PAINT_Y),
              place(back, side * 2.6, PAINT_Y),
              0.8,
            ),
          ];
          batch.addQuad(
            side < 0
              ? [outer[0], inner[0], inner[1], outer[1]]
              : [inner[0], outer[0], outer[1], inner[1]],
            ARROW,
          );
        }
      }
    });
  }

  /** Chevrons painted on non-jump boost pads (jump pads already draw them). */
  private addBoostPadArrows(batch: SceneryBatch): void {
    const { samples, spacing, boostPads } = this.track;
    const count = samples.length;
    const at = (index: number) => samples[(index + count) % count];
    for (const pad of boostPads) {
      if (pad.isJumpPad) continue;
      const startIndex = Math.floor(pad.distance / spacing);
      const steps = Math.max(2, Math.floor(pad.length / spacing));
      for (let step = 0; step + 1 < steps; step += 2) {
        const back = at(startIndex + step);
        const front = at(startIndex + step + 1);
        const prev = at(startIndex + step - 1);
        const half = pad.halfWidth;
        for (const side of [-1, 1]) {
          const inner = [
            place(back, pad.lateral, PAINT_Y * 2),
            place(front, pad.lateral, PAINT_Y * 2),
          ];
          const outer = [
            mix(
              place(back, pad.lateral + side * half, PAINT_Y * 2),
              place(prev, pad.lateral + side * half, PAINT_Y * 2),
              0.7,
            ),
            mix(
              place(front, pad.lateral + side * half, PAINT_Y * 2),
              place(back, pad.lateral + side * half, PAINT_Y * 2),
              0.7,
            ),
          ];
          batch.addQuad(
            side < 0
              ? [outer[0], inner[0], inner[1], outer[1]]
              : [inner[0], outer[0], outer[1], inner[1]],
            step % 4 === 0 ? ARROW : RED,
          );
        }
      }
    }
  }

  /** Sides and the bottom of the track where it is up in the air. */
  private addDeck(batch: SceneryBatch): void {
    const { samples, roadHalfWidth } = this.track;
    const edge = roadHalfWidth + WALL_GAP + BLOCK_DEPTH;
    const count = samples.length;
    this.forEachSegment((from, to, i) => {
      if (Math.max(from.y, to.y) < MIN_DECK_Y) return;
      const frame = (sample: TrackSample) => ({
        left: place(sample, -edge, -0.01),
        right: place(sample, edge, -0.01),
        lowLeft: place(sample, -edge, -DECK_THICKNESS),
        lowRight: place(sample, edge, -DECK_THICKNESS),
      });
      const a = frame(from);
      const b = frame(to);
      // The road hides the top but for the strips under the barriers
      for (const side of [-1, 1]) {
        const [outer, inner] = [edge, roadHalfWidth].map((lateral) => [
          place(from, side * lateral, -0.01),
          place(to, side * lateral, -0.01),
        ]);
        const [left, right] = side < 0 ? [outer, inner] : [inner, outer];
        batch.addQuad([left[0], right[0], right[1], left[1]], DECK);
      }
      batch.addQuad([a.lowRight, a.lowLeft, b.lowLeft, b.lowRight], DECK);
      batch.addQuad([a.lowRight, b.lowRight, b.right, a.right], DECK);
      batch.addQuad([b.lowLeft, a.lowLeft, a.left, b.left], DECK);
      if (!samples[(i + 1) % count].hasRoad) {
        batch.addQuad([b.lowRight, b.lowLeft, b.left, b.right], DECK);
      }
      if (!samples[(i + count - 1) % count].hasRoad) {
        batch.addQuad([a.lowLeft, a.lowRight, a.right, a.left], DECK);
      }
    });
  }

  /** Both edges of the road are lined with wooden toy blocks. */
  private addBarriers(batch: SceneryBatch): void {
    const near = this.track.roadHalfWidth + WALL_GAP;
    const far = near + BLOCK_DEPTH;
    this.forEachSegment((from, to, i) => {
      if (!from.hasWalls) return;
      for (const side of [-1, 1]) {
        const isWarning = from.curvature * side < -1 / WARNING_BEND_RADIUS;
        const warning = i % 2 === 0 ? RED : CREAM;
        const wood = this.pick(
          this.prng.next() < 0.35 ? PAINTED_WOOD : BARE_WOOD,
        );
        const left = Math.min(side * near, side * far);
        const right = Math.max(side * near, side * far);
        const between = (lateral: number, t: number) =>
          mix(place(from, lateral, 0), place(to, lateral, 0), t);
        batch.addPrism(
          [
            between(left, BLOCK_JOINT),
            between(right, BLOCK_JOINT),
            between(right, 1 - BLOCK_JOINT),
            between(left, 1 - BLOCK_JOINT),
          ],
          BLOCK_HEIGHT * this.prng.range(0.88, 1.08),
          isWarning ? warning : wood,
        );
      }
    });
  }

  /** Two towers of blocks with a school ruler laid across. */
  private addStartGate(batch: SceneryBatch): void {
    const line = this.track.samples[0];
    const yaw = Math.atan2(-line.dirX, -line.dirZ);
    const reach = this.track.roadHalfWidth + WALL_GAP + BLOCK_DEPTH + 1;

    for (const side of [-1, 1]) {
      const { x, y, z } = place(line, side * reach, 0);
      for (let height = 0; height < GATE_HEIGHT; height += GATE_BLOCK) {
        batch.addTurnedBox(
          x,
          y + height,
          z,
          yaw + this.prng.range(-0.2, 0.2),
          [GATE_BLOCK, GATE_BLOCK, GATE_BLOCK],
          this.pick(PAINTED_WOOD),
        );
      }
    }

    const half = reach + 1.4;
    batch.addTurnedBox(
      line.x,
      line.y + GATE_HEIGHT,
      line.z,
      yaw,
      [half * 2, 1.3, 0.16],
      RULER,
    );
    // One mark per centimetre at the 1:32 scale of the room
    const centimetre = 0.3125;
    const marks = Math.floor((half - 0.2) / centimetre);
    for (let i = -marks; i <= marks; i += 1) {
      const left = i * centimetre - 0.03;
      const right = left + 0.06;
      const top =
        GATE_HEIGHT + (i % 10 === 0 ? 0.75 : i % 5 === 0 ? 0.55 : 0.35);
      batch.addQuad(
        [
          place(line, left, GATE_HEIGHT, -0.1),
          place(line, right, GATE_HEIGHT, -0.1),
          place(line, right, top, -0.1),
          place(line, left, top, -0.1),
        ],
        BLACK,
      );
    }
  }

  /** Twin golden/red checkpoint marker posts flanking scored checkpoints. */
  private addCheckpointPosts(batch: SceneryBatch): void {
    const { samples, spacing, checkpoints } = this.track;
    const reach = this.track.roadHalfWidth + WALL_GAP + BLOCK_DEPTH + 1;
    for (const dist of checkpoints) {
      const cp = samples[Math.floor(dist / spacing) % samples.length];
      const cpYaw = Math.atan2(-cp.dirX, -cp.dirZ);
      for (const side of [-1, 1]) {
        const p = place(cp, side * reach, 0);
        batch.addTurnedBox(p.x, p.y, p.z, cpYaw, [1.1, 4.2, 1.1], ARROW);
        batch.addTurnedBox(p.x, p.y + 4.2, p.z, cpYaw, [1.4, 0.9, 1.4], RED);
      }
    }
  }

  /** Physical track obstacles: wooden blocks, pickle/jam jars, flour sacks, crates, etc. */
  private addObstacles(
    blocks: SceneryBatch,
    glass: SceneryBatch,
    paintMat: THREE.Material,
  ): boolean {
    const { samples, spacing, obstacles } = this.track;
    const BRINE = new THREE.Color(0xc8cf7e);
    const PICKLE_DARK = new THREE.Color(0x4c7c2c);
    const PICKLE_LIGHT = new THREE.Color(0x639438);
    const CARROT = new THREE.Color(0xd96e28);
    const DILL = new THREE.Color(0x3a5422);
    const METAL = new THREE.Color(0xc4c2ba);
    const BERRY = new THREE.Color(0x8c2436);
    const APRICOT = new THREE.Color(0xd47e28);
    const SACK = new THREE.Color(0xe8dcc2);
    const SACK_DARK = new THREE.Color(0xd4c39e);
    const WOOD = new THREE.Color(0xa8733f);
    const WOOD_DARK = new THREE.Color(0x885839);
    const POTATO = new THREE.Color(0xc4a472);
    const ONION = new THREE.Color(0xb35f2a);
    const TEAL = new THREE.Color(0x4b8a8a);
    const BOX_CARD = new THREE.Color(0xd9c293);
    const BOX_LID = new THREE.Color(0x3a4a66);

    let hasGlass = false;
    for (const obs of obstacles) {
      const sample =
        samples[Math.floor(obs.distance / spacing) % samples.length];
      const isMovable = obs.mass !== undefined;
      const batch = isMovable ? new SceneryBatch() : blocks;
      const yaw = isMovable ? 0 : Math.atan2(-sample.dirX, -sample.dirZ);
      const base = isMovable
        ? { x: 0, y: 0, z: 0 }
        : place(sample, obs.lateral, 0);
      const kind = obs.kind ?? 'block';
      const addPart = (
        target: SceneryBatch,
        geo: THREE.BufferGeometry,
        paint: THREE.Color,
      ) =>
        target.addGeometry(
          geo.rotateY(yaw).translate(base.x, base.y, base.z),
          paint,
        );

      if (kind === 'pickle-jar') {
        hasGlass = true;
        const r = Math.min(obs.halfWidth, obs.halfDepth) * 0.96;
        const bodyH = obs.height * 0.78;
        const neckH = obs.height * 0.14;
        const lidH = obs.height * 0.09;

        // Brine disc at the bottom and subtle liquid cylinder
        addPart(
          batch,
          new THREE.CylinderGeometry(
            r * 0.86,
            r * 0.86,
            bodyH * 0.9,
            10,
          ).translate(0, bodyH * 0.46, 0),
          BRINE,
        );
        // Packed pickled cucumbers tilted inside the jar
        const pickleOffsets: readonly (readonly [
          x: number,
          z: number,
          leanX: number,
          leanZ: number,
          tall: number,
        ])[] = [
          [-0.4, -0.2, 0.16, 0.12, 0.66],
          [0.36, -0.3, -0.14, 0.15, 0.7],
          [-0.12, 0.42, 0.12, -0.18, 0.62],
          [0.34, 0.34, -0.18, -0.12, 0.58],
          [0.02, -0.05, 0.08, -0.06, 0.74],
          [-0.46, 0.18, -0.1, 0.18, 0.52],
        ];
        pickleOffsets.forEach(([ox, oz, lx, lz, tall], idx) => {
          addPart(
            batch,
            new THREE.CapsuleGeometry(r * 0.17, bodyH * tall * 0.6, 2, 6)
              .rotateX(lx)
              .rotateZ(lz)
              .translate(ox * r, bodyH * (0.28 + tall * 0.25), oz * r),
            idx % 2 === 0 ? PICKLE_DARK : PICKLE_LIGHT,
          );
        });
        // Carrot slice and dill sprig peeking near the side
        addPart(
          batch,
          new THREE.CylinderGeometry(r * 0.2, r * 0.2, 0.12, 8)
            .rotateZ(Math.PI / 2 - 0.15)
            .translate(r * 0.56, bodyH * 0.42, r * 0.12),
          CARROT,
        );
        addPart(
          batch,
          new THREE.CylinderGeometry(0.05, 0.05, bodyH * 0.68, 4)
            .rotateZ(0.28)
            .translate(-r * 0.35, bodyH * 0.48, -r * 0.35),
          DILL,
        );
        // Cream paper label band + green stripe
        addPart(
          batch,
          new THREE.CylinderGeometry(
            r * 1.01,
            r * 1.01,
            bodyH * 0.28,
            12,
          ).translate(0, bodyH * 0.5, 0),
          CREAM,
        );
        addPart(
          batch,
          new THREE.CylinderGeometry(
            r * 1.02,
            r * 1.02,
            bodyH * 0.07,
            12,
          ).translate(0, bodyH * 0.42, 0),
          PICKLE_DARK,
        );
        // Omnia twist-off lid (red ring with metallic top)
        addPart(
          batch,
          new THREE.CylinderGeometry(r * 0.84, r * 0.86, lidH, 12).translate(
            0,
            bodyH + neckH + lidH * 0.35,
            0,
          ),
          RED,
        );
        addPart(
          batch,
          new THREE.CylinderGeometry(
            r * 0.8,
            r * 0.8,
            lidH * 0.28,
            12,
          ).translate(0, bodyH + neckH + lidH * 0.82, 0),
          METAL,
        );
        // Outer glass shell
        addPart(
          glass,
          new THREE.CylinderGeometry(r, r, bodyH, 12).translate(
            0,
            bodyH / 2,
            0,
          ),
          NO_TINT,
        );
        addPart(
          glass,
          new THREE.CylinderGeometry(r * 0.8, r, neckH, 12).translate(
            0,
            bodyH + neckH / 2,
            0,
          ),
          NO_TINT,
        );
      } else if (kind === 'jam-jar') {
        hasGlass = true;
        const r = Math.min(obs.halfWidth, obs.halfDepth) * 0.96;
        const bodyH = obs.height * 0.72;
        const neckH = obs.height * 0.14;
        const lidH = obs.height * 0.14;
        const filling = Math.floor(obs.distance) % 2 === 0 ? BERRY : APRICOT;
        addPart(
          batch,
          new THREE.CylinderGeometry(
            r * 0.9,
            r * 0.9,
            bodyH * 0.86,
            12,
          ).translate(0, bodyH * 0.44, 0),
          filling,
        );
        addPart(
          batch,
          new THREE.CylinderGeometry(
            r * 1.01,
            r * 1.01,
            bodyH * 0.3,
            12,
          ).translate(0, bodyH * 0.48, 0),
          CREAM,
        );
        // Gingham-like cloth lid & twine
        addPart(
          batch,
          new THREE.CylinderGeometry(r * 0.94, r * 0.82, lidH, 12).translate(
            0,
            bodyH + neckH + lidH * 0.3,
            0,
          ),
          RED,
        );
        addPart(
          batch,
          new THREE.CylinderGeometry(
            r * 0.8,
            r * 0.8,
            lidH * 0.25,
            12,
          ).translate(0, bodyH + neckH + lidH * 0.8, 0),
          CREAM,
        );
        addPart(
          glass,
          new THREE.CylinderGeometry(r, r, bodyH, 12).translate(
            0,
            bodyH / 2,
            0,
          ),
          NO_TINT,
        );
        addPart(
          glass,
          new THREE.CylinderGeometry(r * 0.8, r, neckH, 12).translate(
            0,
            bodyH + neckH / 2,
            0,
          ),
          NO_TINT,
        );
      } else if (kind === 'flour-sack') {
        const w = obs.halfWidth;
        const d = obs.halfDepth;
        const h = obs.height;
        addPart(
          batch,
          new THREE.SphereGeometry(1, 10, 7)
            .scale(w * 0.95, h * 0.5, d * 0.92)
            .translate(0, h * 0.45, 0),
          SACK,
        );
        addPart(
          batch,
          new THREE.CylinderGeometry(w * 0.52, w * 0.68, h * 0.26, 9).translate(
            0,
            h * 0.84,
            0,
          ),
          SACK_DARK,
        );
        addPart(
          batch,
          new THREE.TorusGeometry(w * 0.56, 0.08, 4, 10)
            .rotateX(Math.PI / 2)
            .translate(0, h * 0.74, 0),
          RED,
        );
        // Spilled flour dusting next to the sack
        addPart(
          batch,
          new THREE.CylinderGeometry(w * 0.85, w * 0.85, 0.05, 10).translate(
            w * 0.25,
            0.03,
            d * 0.2,
          ),
          CREAM,
        );
      } else if (kind === 'tin-can') {
        const r = Math.min(obs.halfWidth, obs.halfDepth) * 0.5;
        const h = obs.height * 0.55;
        const spots: readonly (readonly [
          number,
          number,
          number,
          THREE.Color,
        ])[] = [
          [-r * 0.85, 0, -r * 0.2, RED],
          [r * 0.82, 0, r * 0.25, TEAL],
          [0, h, 0, ARROW],
        ];
        for (const [cx, cy, cz, label] of spots) {
          addPart(
            batch,
            new THREE.CylinderGeometry(r, r, h, 10).translate(
              cx,
              cy + h / 2,
              cz,
            ),
            METAL,
          );
          addPart(
            batch,
            new THREE.CylinderGeometry(
              r * 1.02,
              r * 1.02,
              h * 0.72,
              10,
            ).translate(cx, cy + h / 2, cz),
            label,
          );
        }
      } else if (kind === 'milk-crate') {
        const w = obs.halfWidth * 1.92;
        const d = obs.halfDepth * 1.92;
        const h = obs.height * 0.78;
        batch.addTurnedBox(
          base.x,
          base.y,
          base.z,
          yaw,
          [w, h * 0.3, d],
          WOOD_DARK,
        );
        batch.addTurnedBox(
          base.x,
          base.y + h * 0.38,
          base.z,
          yaw,
          [w * 1.02, h * 0.24, d * 1.02],
          WOOD,
        );
        batch.addTurnedBox(
          base.x,
          base.y + h * 0.72,
          base.z,
          yaw,
          [w * 1.03, h * 0.26, d * 1.03],
          WOOD,
        );
        const veggies: readonly (readonly [
          number,
          number,
          number,
          THREE.Color,
        ])[] = [
          [-w * 0.26, -d * 0.2, 0.56, POTATO],
          [w * 0.24, -d * 0.18, 0.54, ONION],
          [-w * 0.12, d * 0.22, 0.58, POTATO],
          [w * 0.26, d * 0.2, 0.52, ONION],
          [0, 0, 0.62, POTATO],
        ];
        for (const [vx, vz, vr, tint] of veggies) {
          addPart(
            batch,
            new THREE.DodecahedronGeometry(vr).translate(vx, h + vr * 0.28, vz),
            tint,
          );
        }
      } else if (kind === 'shoe-box') {
        const w = obs.halfWidth * 1.95;
        const d = obs.halfDepth * 1.95;
        const h = obs.height;
        batch.addTurnedBox(
          base.x,
          base.y,
          base.z,
          yaw,
          [w, h * 0.8, d],
          BOX_CARD,
        );
        batch.addTurnedBox(
          base.x,
          base.y + h * 0.74,
          base.z,
          yaw + 0.14,
          [w * 1.06, h * 0.26, d * 1.06],
          BOX_LID,
        );
      } else if (kind === 'toy-tower') {
        const tierCount = 3;
        const tierH = obs.height / tierCount;
        for (let t = 0; t < tierCount; t += 1) {
          const side = obs.halfWidth * (1.9 - t * 0.28);
          batch.addTurnedBox(
            base.x,
            base.y + t * tierH,
            base.z,
            yaw + (t - 1) * 0.22,
            [side, tierH, side],
            t % 2 === 0 ? PAINTED_WOOD[t % PAINTED_WOOD.length] : CREAM,
          );
        }
      } else if (kind === 'rubber-duck') {
        // It looks back at those who are coming
        addParts(
          batch,
          createRubberDuck(obs.height),
          base,
          yaw + Math.PI - 0.6,
        );
      } else if (kind === 'toilet-roll') {
        addParts(batch, createToiletRoll(obs.halfWidth, obs.height), base, yaw);
      } else if (kind === 'slipper') {
        addParts(batch, createSlipper(obs.halfDepth * 2, 10), base, yaw + 0.2);
      } else if (kind === 'alarm-clock') {
        addParts(batch, createAlarmClock(obs.height), base, yaw + Math.PI);
      } else {
        const lower = obs.height * 0.55;
        batch.addTurnedBox(
          base.x,
          base.y,
          base.z,
          yaw,
          [obs.halfWidth * 2, lower, obs.halfDepth * 2],
          RED,
        );
        batch.addTurnedBox(
          base.x,
          base.y + lower,
          base.z,
          yaw,
          [obs.halfWidth * 1.85, obs.height - lower, obs.halfDepth * 1.85],
          CREAM,
        );
      }

      if (isMovable) {
        const mesh = this.addMesh('track_movable', batch.build(), paintMat);
        mesh.castShadow = true;
        const { x, y, z } = place(sample, obs.lateral, 0);
        mesh.matrix
          .makeRotationY(Math.atan2(-sample.dirX, -sample.dirZ))
          .setPosition(x, y, z);
        mesh.matrixWorldNeedsUpdate = true;
        this.movables.push(mesh);
      }
    }
    return hasGlass;
  }

  /** Moves what cars have shoved to where it was between two ticks. */
  sync(prev: WorldSnapshot, curr: WorldSnapshot, alpha: number): void {
    for (let i = 0; i < this.movables.length; i += 1) {
      const from = prev.movables[i];
      const to = curr.movables[i];
      if (!from || !to) continue;
      const { matrix } = this.movables[i];
      const turn = to.yaw - from.yaw;
      const { x, y, z } = from.position;
      matrix
        .makeRotationY(
          from.yaw + Math.atan2(Math.sin(turn), Math.cos(turn)) * alpha,
        )
        .setPosition(
          x + (to.position.x - x) * alpha,
          y + (to.position.y - y) * alpha,
          z + (to.position.z - z) * alpha,
        );
      this.movables[i].matrixWorldNeedsUpdate = true;
    }
  }

  dispose(): void {
    for (const geometry of this.ownedGeometries) {
      geometry.dispose();
    }
    for (const material of this.ownedMaterials) {
      material.dispose();
    }
    for (const texture of this.ownedTextures) {
      texture.dispose();
    }
  }
}
