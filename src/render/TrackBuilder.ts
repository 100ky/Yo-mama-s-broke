import * as THREE from 'three';
import { createPrng } from '../sim/prng';
import { offsetFromCentre, type Track, type TrackSample } from '../sim/track';
import type { Vec3 } from '../sim/types';
import { SCENERY_TILE, SceneryBatch } from './SceneryBatch';
import {
  createSlotTrackBumpTexture,
  createSlotTrackRoughnessTexture,
  createSlotTrackTexture,
  disposeTexture,
} from './textures';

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
const DECK = new THREE.Color(0x35373d);
const ARROW = new THREE.Color(0xf2b632);
const BARE_WOOD = [0xdcb886, 0xd2aa76, 0xe3c394].map((c) => new THREE.Color(c));
const PAINTED_WOOD = [0xb85242, 0xd6a648, 0x4e7c8a, 0x688c58].map(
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

  constructor(track: Track) {
    this.root.name = 'track_root';
    this.track = track;

    const roadTexture = createSlotTrackTexture();
    const roadRoughness = createSlotTrackRoughnessTexture();
    const roadBump = createSlotTrackBumpTexture();
    this.ownedTextures.push(roadTexture, roadRoughness, roadBump);
    const roadMat = new THREE.MeshStandardMaterial({
      map: roadTexture,
      roughnessMap: roadRoughness,
      bumpMap: roadBump,
      bumpScale: 0.055,
      roughness: 0.92,
      metalness: 0.22,
    });
    const paintMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.52,
      metalness: 0.05,
    });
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
    this.addDeck(blocks);
    this.addBarriers(blocks);
    this.addStartGate(blocks);
    this.addCheckpointPosts(blocks);
    for (const tile of blocks.buildTiles(SCENERY_TILE)) {
      this.addMesh('track_blocks', tile, paintMat).castShadow = true;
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
          this.prng.next() < 0.15 ? PAINTED_WOOD : BARE_WOOD,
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

  dispose(): void {
    for (const geometry of this.ownedGeometries) {
      geometry.dispose();
    }
    for (const material of this.ownedMaterials) {
      material.dispose();
    }
    for (const texture of this.ownedTextures) {
      disposeTexture(texture);
    }
  }
}
