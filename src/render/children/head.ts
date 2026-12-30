import * as THREE from 'three';
import type { SceneryBatch } from '../SceneryBatch';
import { ball } from '../toys/shapes';

export interface ChildLook {
  skin: number;
  hair: number;
  eyes: number;
  /** Stripes of the T-shirt from the hem up. */
  shirt: readonly number[];
  bottoms: number;
  hairstyle: 'mop' | 'pigtails';
  hasFreckles: boolean;
}

const color = (hex: number) => new THREE.Color(hex);
const EYE = color(0x2a1d1a);
const SHINE = color(0xffffff);
const MOUTH = color(0x7d2d2b);
const TONGUE = color(0xe88a80);
const ROSY = color(0xe8604e);
const RIBBON = color(0xc4362a);

/** Middle of the head above the top of the shirt. */
export const HEAD_Y = 5.4;
const HEAD = { x: 4.3, y: 4.35, z: 4.1 };

/** Angles from the middle of the face, to +X and up [rad]. */
const EYES = { yaw: 0.4, pitch: -0.02 };
export const MOUTH_PITCH = -0.44;
const BROW_PITCH = 0.34;

/**
 * Everything on the face is painted right on the skull, like on a doll, so no
 * part of it sticks out or sinks in when it moves. The face looks to -Z.
 */
function onSkull(yaw: number, pitch: number, lift = 0): THREE.Vector3 {
  const point = new THREE.Vector3(
    Math.sin(yaw) * Math.cos(pitch),
    Math.sin(pitch),
    -Math.cos(yaw) * Math.cos(pitch),
  );
  const cheeks = Math.exp(-(((point.y + 0.3) / 0.36) ** 2));
  const size = 1 + lift / HEAD.y;
  return point.set(
    point.x * HEAD.x * (1 + 0.08 * cheeks) * size,
    point.y * HEAD.y * size,
    point.z * HEAD.z * (1 + 0.03 * cheeks) * size,
  );
}

/** Surface over the skull from points in rows, as [yaw, pitch, lift]. */
function drape(
  rows: number,
  columns: number,
  at: (row: number, column: number) => readonly [number, number, number],
): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  const isDisc = rows === 1;
  const normal = new THREE.Vector3();
  for (let row = 0; row <= rows; row += 1) {
    for (let column = 0; column <= columns; column += 1) {
      const point = onSkull(...at(row, column));
      normal
        .set(
          point.x / HEAD.x ** 2,
          point.y / HEAD.y ** 2,
          point.z / HEAD.z ** 2,
        )
        .normalize();
      positions.push(point.x, point.y, point.z);
      normals.push(normal.x, normal.y, normal.z);
      if (row === rows || column === columns) continue;
      const a = row * (columns + 1) + column;
      const b = a + columns + 1;
      indices.push(a + 1, b, b + 1);
      // The first row of a disc is a single point
      if (!isDisc) indices.push(a, b, a + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(positions, 3),
  );
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setIndex(indices);
  return geometry;
}

interface Spot {
  yaw: number;
  pitch: number;
  /** Half of the size [m]. */
  width: number;
  height: number;
  lift?: number;
  /** How much the ends are higher than the middle [m]. */
  bend?: number;
}

/** Oval painted on the skin; its middle and rim are as high above the skin. */
function spot({ yaw, pitch, width, height, lift = 0.04, bend = 0 }: Spot) {
  const segments = width > 0.3 ? 16 : 8;
  return drape(1, segments, (ring, i) => {
    const angle = (i / segments) * -2 * Math.PI;
    const x = Math.cos(angle) * ring;
    const y = Math.sin(angle) * ring;
    return [
      yaw + (x * width) / HEAD.x / Math.cos(pitch),
      pitch + (y * height + x * x * bend) / HEAD.y,
      lift,
    ];
  });
}

export function paintEyes(batch: SceneryBatch, iris: number): void {
  const { pitch } = EYES;
  for (const side of [-1, 1]) {
    const yaw = side * EYES.yaw;
    const add = (part: Spot, paint: THREE.Color) =>
      batch.addGeometry(spot(part), paint);
    add({ yaw, pitch, width: 0.66, height: 0.92, lift: 0.07 }, EYE);
    // A little colour at the bottom, and the light of the window at the top
    add(
      { yaw, pitch: pitch - 0.085, width: 0.45, height: 0.42, lift: 0.09 },
      color(iris),
    );
    add(
      {
        yaw: yaw + 0.05,
        pitch: pitch + 0.085,
        width: 0.23,
        height: 0.28,
        lift: 0.11,
      },
      SHINE,
    );
    add(
      {
        yaw: yaw - 0.055,
        pitch: pitch - 0.09,
        width: 0.1,
        height: 0.12,
        lift: 0.11,
      },
      SHINE,
    );
  }
}

export function paintBrows(batch: SceneryBatch, look: ChildLook): void {
  for (const side of [-1, 1]) {
    batch.addGeometry(
      spot({
        yaw: side * 0.41,
        pitch: BROW_PITCH,
        width: 0.62,
        height: 0.14,
        lift: 0.1,
        bend: -0.22,
      }),
      color(look.hair).lerp(color(look.skin), 0.15),
    );
  }
}

/** Open smile; flattened it becomes a line that goes up at both ends. */
export function paintMouth(batch: SceneryBatch): void {
  const [width, depth] = [1.45, 1.35];
  const columns = 10;
  const smile = (
    halfWidth: number,
    top: (x: number) => number,
    bottom: (x: number) => number,
    lift: number,
  ) =>
    drape(2, columns, (row, column) => {
      const x = 1 - (2 * column) / columns;
      const y = THREE.MathUtils.lerp(top(x), bottom(x), row / 2);
      return [
        (x * halfWidth) / HEAD.x / Math.cos(MOUTH_PITCH),
        MOUTH_PITCH + y / HEAD.y,
        lift,
      ];
    });
  const upper = (x: number) => 0.66 * x * x;
  const lower = (x: number) => upper(x) - depth * (1 - x * x) ** 0.7 - 0.05;
  batch.addGeometry(smile(width, upper, lower, 0.07), MOUTH);
  const tongueTop = (x: number) => -0.76 - 0.2 * x * x;
  const tongueWidth = 0.62;
  batch.addGeometry(
    smile(
      width * tongueWidth,
      tongueTop,
      (x) => Math.min(tongueTop(x), lower(x * tongueWidth) + 0.1),
      0.1,
    ),
    TONGUE,
  );
}

/** Cap of hair down to the hairline, whose pitch depends on the direction. */
function hairCap(hairline: (yaw: number) => number, thickness: number) {
  return drape(4, 28, (row, column) => {
    const yaw = Math.PI - (column / 28) * 2 * Math.PI;
    const part = row / 4;
    const pitch = THREE.MathUtils.lerp(Math.PI / 2, hairline(yaw), part);
    return [yaw, pitch, thickness * (1 - 0.7 * part ** 5)];
  });
}

/** Hairline that is high above the face and goes behind the ears to the neck. */
function hairlineAt(yaw: number, front: number, temple: number): number {
  const angle = Math.abs(yaw);
  const { lerp, smoothstep } = THREE.MathUtils;
  return angle < 1.55
    ? lerp(front, temple, smoothstep(angle, 0.75, 1.15))
    : lerp(temple, -0.72, smoothstep(angle, 1.6, 2.1));
}

export function paintHead(batch: SceneryBatch, look: ChildLook): void {
  const skin = color(look.skin);
  const hair = color(look.hair);
  const add = (part: THREE.BufferGeometry, paint: THREE.Color) =>
    batch.addGeometry(part.translate(0, HEAD_Y, 0), paint);

  add(
    new THREE.CylinderGeometry(1.5, 1.6, 2.6, 12, 1, true).translate(
      0,
      -4.7,
      0.3,
    ),
    skin,
  );
  add(
    drape(11, 18, (row, column) => [
      Math.PI - (column / 18) * 2 * Math.PI,
      Math.PI / 2 - (row / 11) * Math.PI,
      0,
    ]),
    skin,
  );
  const nose = onSkull(0, -0.17, 0.12);
  add(
    ball(0.5, 0.42, 0.42, 8).translate(nose.x, nose.y, nose.z),
    skin.clone().lerp(ROSY, 0.12),
  );
  for (const side of [-1, 1]) {
    add(ball(0.5, 0.95, 0.8, 7).translate(side * 4.35, -0.5, 0.4), skin);
    const [yaw, pitch] = [side * 0.74, -0.27];
    // Two layers, so that the cheek has no hard edge
    const cheek = { yaw, pitch };
    add(
      spot({ ...cheek, width: 0.95, height: 0.68, lift: 0.05 }),
      skin.clone().lerp(ROSY, 0.13),
    );
    add(
      spot({ ...cheek, width: 0.66, height: 0.46, lift: 0.065 }),
      skin.clone().lerp(ROSY, 0.26),
    );
    if (!look.hasFreckles) continue;
    for (const [x, y] of [
      [-0.14, 0.05],
      [0, 0.09],
      [0.13, 0.04],
      [-0.03, -0.02],
    ]) {
      add(
        spot({
          yaw: yaw + side * x,
          pitch: pitch + y,
          width: 0.11,
          height: 0.1,
          lift: 0.08,
        }),
        skin.clone().lerp(hair, 0.45),
      );
    }
  }

  if (look.hairstyle === 'mop') {
    add(
      hairCap(
        (yaw) => hairlineAt(yaw, 0.62 + 0.07 * Math.sin(yaw * 9), -0.12),
        0.5,
      ),
      hair,
    );
    // Locks combed to one side, and a cowlick
    for (const [yaw, pitch, turn, size] of [
      [-0.72, 0.62, -0.75, 0.9],
      [-0.36, 0.72, -0.6, 1.05],
      [0.02, 0.76, -0.5, 1.15],
      [0.4, 0.72, -0.35, 1.05],
      [0.74, 0.6, -0.1, 0.85],
      [2.4, 1.3, 0.9, 0.7],
      [-2.2, 1.25, -0.4, 0.62],
    ]) {
      const { x, y, z } = onSkull(yaw, pitch, 0.25);
      add(
        ball(0.9, 1.4, 0.45, 7)
          .scale(size, size, size)
          .rotateZ(turn)
          .rotateX(-pitch * 0.75)
          .rotateY(-yaw)
          .translate(x, y, z),
        hair,
      );
    }
    return;
  }

  add(
    hairCap(
      (yaw) => hairlineAt(yaw, 0.5 + 0.03 * Math.cos(yaw * 14), -0.3),
      0.45,
    ),
    hair,
  );
  for (const side of [-1, 1]) {
    const addToTail = (part: THREE.BufferGeometry, paint: THREE.Color) =>
      add(part.rotateZ(side * 0.42).translate(side * 4.5, 1.5, 1.1), paint);
    addToTail(ball(0.62, 0.62, 0.62, 6), RIBBON);
    addToTail(ball(1.25, 2.1, 1.2, 9).translate(side * 0.2, -2.1, 0), hair);
    addToTail(ball(0.72, 1.3, 0.72, 7).translate(side * 0.1, -4, 0), hair);
    for (const lift of [-0.6, 0.6]) {
      addToTail(
        ball(0.85, 0.48, 0.32, 6)
          .rotateZ(lift)
          .translate(side * 0.7, lift * 1.1, -0.3),
        RIBBON,
      );
    }
  }
}
