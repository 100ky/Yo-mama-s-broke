import * as THREE from 'three';
import type { Prng } from '../../sim/prng';
import { ball } from './shapes';

type Triple = readonly [x: number, y: number, z: number];

export interface Fur {
  radii: Triple;
  centre: Triple;
  segments?: number;
  locks: number;
  /** Of one lock [m]. */
  length: number;
  width: number;
  /** Which way the hair is combed. */
  comb: Triple;
  /** 0 lies flat on the skin, 1 stands up from it. */
  lift: number;
  /** Colour of the hair that grows at a point of the part. */
  colorAt: (x: number, y: number, z: number) => THREE.Color;
  /** Where only the smooth skin shows, such as on a face. */
  isBare?: (x: number, y: number, z: number) => boolean;
}

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
/** Hair is darker at the skin, which makes the locks stand out. */
const ROOT_SHADE = 0.93;

/**
 * Ball covered with locks of hair. Each lock is three triangles bent back to
 * the skin and takes the light like the skin does, so the coat is soft, not spiky.
 */
export function furryBall(
  { radii, centre, segments = 12, ...fur }: Fur,
  prng: Prng,
): THREE.BufferGeometry {
  const [radiusX, radiusY, radiusZ] = radii;
  const skin = ball(radiusX, radiusY, radiusZ, segments).translate(...centre);
  const positions = [...skin.getAttribute('position').array];
  const normals = [...skin.getAttribute('normal').array];
  const indices = [...(skin.getIndex()?.array ?? [])];
  const colors: number[] = [];
  skin.dispose();
  for (let i = 0; i < positions.length; i += 3) {
    const { r, g, b } = fur.colorAt(
      positions[i],
      positions[i + 1],
      positions[i + 2],
    );
    colors.push(r, g, b);
  }

  const comb = new THREE.Vector3(...fur.comb).normalize();
  const root = new THREE.Vector3();
  const out = new THREE.Vector3();
  const along = new THREE.Vector3();
  const across = new THREE.Vector3();
  const point = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const jitter = (size: number) => (prng.next() - 0.5) * 2 * size;

  for (let i = 0; i < fur.locks; i += 1) {
    const height = 1 - (2 * (i + 0.5)) / fur.locks;
    const ring = Math.sqrt(1 - height * height);
    const angle = i * GOLDEN_ANGLE + jitter(0.2);
    out.set(Math.cos(angle) * ring, height, Math.sin(angle) * ring);
    root
      .set(out.x * radiusX, out.y * radiusY, out.z * radiusZ)
      .add(point.set(...centre));
    if (fur.isBare?.(root.x, root.y, root.z)) continue;
    out.set(out.x / radiusX, out.y / radiusY, out.z / radiusZ).normalize();

    along
      .copy(comb)
      .add(point.set(jitter(0.35), jitter(0.35), jitter(0.35)))
      .projectOnPlane(out)
      .normalize();
    across.crossVectors(along, out);

    const length = fur.length * (1 + jitter(0.35));
    const width = fur.width * (1 + jitter(0.25));
    const { r, g, b } = fur.colorAt(root.x, root.y, root.z);
    const tone = 1 + jitter(0.03);
    const first = positions.length / 3;
    const add = (side: number, raise: number, reach: number, shade: number) => {
      point
        .copy(root)
        .addScaledVector(across, side * width)
        .addScaledVector(out, raise)
        .addScaledVector(along, reach);
      normal
        .copy(out)
        .addScaledVector(across, side * 0.2)
        .normalize();
      positions.push(point.x, point.y, point.z);
      normals.push(normal.x, normal.y, normal.z);
      colors.push(r * shade * tone, g * shade * tone, b * shade * tone);
    };
    const raise = length * fur.lift;
    add(-0.8, -0.02, 0, ROOT_SHADE);
    add(0.8, -0.02, 0, ROOT_SHADE);
    add(-0.9, raise, length * 0.6, 1);
    add(0.9, raise, length * 0.6, 1);
    add(0, raise * 0.9, length, 1);
    for (const [a, b, c] of [
      [0, 1, 2],
      [2, 1, 3],
      [2, 3, 4],
    ]) {
      indices.push(first + a, first + b, first + c);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(positions, 3),
  );
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  return geometry;
}
