import * as THREE from 'three';
import type { SceneryBatch } from './SceneryBatch';
import { ball } from './toys/shapes';

/*
 * Small things from the bathroom and the bedroom. Some lie around the rooms, some
 * stand on the road. All of them stand on y = 0 and look to -Z.
 */

export type Part = readonly [shape: THREE.BufferGeometry, paint: THREE.Color];

const color = (hex: number) => new THREE.Color(hex);
const BLACK = color(0x2a2726);
const CREAM = color(0xe6d8b2);
const RUBBER = color(0xf2c02c);
const RUBBER_WING = color(0xe3a51e);
const BEAK = color(0xe0622a);
const PAPER = color(0xf3efe6);
const PAPER_SHADE = color(0xd9d2c4);
const CARDBOARD = color(0xa98458);
const FELT = color(0x7d3345);
const ENAMEL = color(0xc23a2c);
const BRASS = color(0xdcbc62);
/** The paint on the dial and the hands glows a little. */
const DIAL = color(0xe9f0c4);

/** Puts a thing on `y`, turned by `yaw`. */
export function addParts(
  batch: SceneryBatch,
  parts: readonly Part[],
  { x, y, z }: { x: number; y: number; z: number },
  yaw = 0,
): void {
  for (const [shape, paint] of parts) {
    batch.addGeometry(shape.rotateY(yaw).translate(x, y, z), paint);
  }
}

export function createRubberDuck(height: number): Part[] {
  const parts: Part[] = [
    [ball(1.25, 0.95, 1.5, 10).translate(0, 0.95, 0.35), RUBBER],
    [
      new THREE.ConeGeometry(0.6, 1.3, 6)
        .rotateX(0.75)
        .translate(0, 1.65, 1.75),
      RUBBER,
    ],
    [ball(0.86, 0.86, 0.86, 10).translate(0, 2.14, -0.6), RUBBER],
    [ball(0.46, 0.17, 0.55, 7).translate(0, 1.98, -1.45), BEAK],
  ];
  for (const side of [-1, 1]) {
    parts.push(
      [ball(0.28, 0.5, 0.85, 7).translate(side * 1.14, 1.15, 0.5), RUBBER_WING],
      [ball(0.13, 0.17, 0.1, 5).translate(side * 0.4, 2.38, -1.32), BLACK],
    );
  }
  for (const [shape] of parts) shape.scale(height / 3, height / 3, height / 3);
  return parts;
}

/** Roll standing on its end; the first sheet hangs loose on the side. */
export function createToiletRoll(radius: number, height: number): Part[] {
  const tube = (size: number, lift: number) =>
    new THREE.CylinderGeometry(size, size, height, 16).translate(
      0,
      height / 2 + lift,
      0,
    );
  return [
    [tube(radius, 0), PAPER],
    [tube(radius * 0.42, 0.02), CARDBOARD],
    [tube(radius * 0.34, 0.04), BLACK],
    [
      new THREE.BoxGeometry(radius * 1.1, height, 0.06)
        .rotateY(-0.5)
        .translate(radius * 0.72, height / 2, radius * 0.98),
      PAPER_SHADE,
    ],
  ];
}

/** Felt slipper with a bobble. */
export function createSlipper(length: number, segments = 14): Part[] {
  const parts: Part[] = [
    [ball(1.75, 0.5, 4.4, segments).translate(0, 0.35, 0), BLACK],
    [ball(1.5, 0.35, 3.9, segments).translate(0, 0.7, 0.2), CREAM],
    [
      new THREE.SphereGeometry(
        1,
        segments + 2,
        Math.round(segments * 0.57),
        0,
        Math.PI * 2,
        0,
        Math.PI / 2,
      )
        .scale(1.8, 2.1, 2.7)
        .translate(0, 0.4, -1.7),
      FELT,
    ],
    [ball(1.2, 1, 0.5, segments).translate(0, 1, 0.65), CREAM],
    [ball(0.7, 0.7, 0.7, segments).translate(0, 2.5, -2.4), CREAM],
  ];
  const size = length / 8.8;
  for (const [shape] of parts) shape.scale(size, size, size);
  return parts;
}

/** Wind-up clock with two bells. */
export function createAlarmClock(height: number): Part[] {
  const disc = (radius: number, depth: number, segments = 16) =>
    new THREE.CylinderGeometry(radius, radius, depth, segments).rotateX(
      Math.PI / 2,
    );
  const parts: Part[] = [
    [disc(1.35, 1.3).translate(0, 1.7, 0), ENAMEL],
    [disc(1.12, 0.1).translate(0, 1.7, -0.66), DIAL],
    [
      new THREE.TorusGeometry(0.62, 0.09, 4, 8, Math.PI).translate(0, 3.2, 0),
      BRASS,
    ],
    [ball(0.16, 0.32, 0.16, 5).translate(0, 3.2, 0), BLACK],
  ];
  for (let hour = 0; hour < 12; hour += 1) {
    parts.push([
      new THREE.BoxGeometry(0.1, 0.2, 0.04)
        .translate(0, 0.94, 0)
        .rotateZ((hour * Math.PI) / 6)
        .translate(0, 1.7, -0.72),
      BLACK,
    ]);
  }
  // Seven o'clock, nobody is getting up
  for (const [long, angle] of [
    [0.55, (-7 * Math.PI) / 6],
    [0.82, 0],
  ]) {
    parts.push([
      new THREE.BoxGeometry(0.13, long, 0.04)
        .translate(0, long / 2, 0)
        .rotateZ(-angle)
        .translate(0, 1.7, -0.75),
      BLACK,
    ]);
  }
  for (const side of [-1, 1]) {
    parts.push(
      [
        new THREE.SphereGeometry(0.62, 9, 4, 0, Math.PI * 2, 0, Math.PI / 2)
          .rotateZ(-side * 0.5)
          .translate(side * 0.72, 2.95, 0),
        BRASS,
      ],
      [
        new THREE.CylinderGeometry(0.12, 0.16, 0.8, 5)
          .rotateZ(side * 0.5)
          .translate(side * 0.85, 0.35, 0),
        BRASS,
      ],
    );
  }
  const size = height / 3.85;
  for (const [shape] of parts) shape.scale(size, size, size);
  return parts;
}
