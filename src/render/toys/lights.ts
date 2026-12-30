import * as THREE from 'three';

/** Lamp, or a glowing eye, that shines to the front or to the back. */
export interface Lamp {
  x: number;
  y: number;
  /** Front of the bulb. */
  z: number;
  radius: number;
  color: THREE.Color;
  isRear?: boolean;
}

export const LAMP_LIGHT = new THREE.Color(0xffe2a0);
export const TAIL_LIGHT = new THREE.Color(0xff3018);

const HALO_SEGMENTS = 14;
const HALO_SIZE = 3.4;
const REAR_HALO_SIZE = 2.6;
/** Beam through the dusty air [m]; it points a little down to the road. */
const BEAM_LENGTH = 6;
const BEAM_WIDTH = 0.85;
const BEAM_DROP = 0.35;
const BEAM_SEGMENTS = 10;
/** Patch of light on the road [m]. */
const PATCH = { z: -6.2, y: 0.14, halfWidth: 1.9, halfLength: 4.2 };
const PATCH_SEGMENTS = 18;

/** Parts of the full light, which is added to whatever is behind it. */
const HALO_LIGHT = 0.45;
const BEAM_LIGHT = 0.045;
const PATCH_LIGHT = 0.2;

/**
 * Glow of all lamps of a toy in one additive mesh. It lights nothing, because
 * real lights would be too much for phones, but it looks like it does. The road is
 * at `roadY` from the origin of the lamps.
 */
export function buildLights(
  lamps: readonly Lamp[],
  roadY: number,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const colors: number[] = [];
  const add = (
    x: number,
    y: number,
    z: number,
    { r, g, b }: THREE.Color,
    light: number,
  ) => {
    positions.push(x, y, z);
    colors.push(r * light, g * light, b * light);
  };

  for (const { x, y, z, radius, color, isRear = false } of lamps) {
    const out = isRear ? 1 : -1;
    const size = radius * (isRear ? REAR_HALO_SIZE : HALO_SIZE);
    for (let i = 0; i < HALO_SEGMENTS; i += 1) {
      const [from, to] = [i, i + 1].map(
        (step) => (step * 2 * Math.PI) / HALO_SEGMENTS,
      );
      const plane = z + out * 0.03;
      const at = (angle: number, part: number, light: number) =>
        add(
          x + Math.cos(angle) * part * size,
          y + Math.sin(angle) * part * size,
          plane,
          color,
          light,
        );
      const core = 1 / (isRear ? REAR_HALO_SIZE : HALO_SIZE);
      at(from, 0, 1);
      at(from, core, HALO_LIGHT);
      at(to, core, HALO_LIGHT);
      at(from, core, HALO_LIGHT);
      at(from, 1, 0);
      at(to, core, HALO_LIGHT);
      at(to, core, HALO_LIGHT);
      at(from, 1, 0);
      at(to, 1, 0);
    }
    if (isRear) continue;

    for (let i = 0; i < BEAM_SEGMENTS; i += 1) {
      const [from, to] = [i, i + 1].map(
        (step) => (step * 2 * Math.PI) / BEAM_SEGMENTS,
      );
      const near = (angle: number) =>
        add(
          x + Math.cos(angle) * radius,
          y + Math.sin(angle) * radius,
          z,
          color,
          BEAM_LIGHT,
        );
      const farY = Math.max(y - BEAM_DROP, roadY + 0.1 + BEAM_WIDTH / 2);
      const far = (angle: number) =>
        add(
          x * 1.6 + Math.cos(angle) * BEAM_WIDTH,
          farY + (Math.sin(angle) * BEAM_WIDTH) / 2,
          z - BEAM_LENGTH,
          color,
          0,
        );
      near(from);
      far(from);
      near(to);
      near(to);
      far(from);
      far(to);
    }
  }

  const front = lamps.find(({ isRear }) => !isRear);
  if (front) {
    const ring = (angle: number, part: number, light: number) =>
      add(
        Math.cos(angle) * part * PATCH.halfWidth,
        roadY + PATCH.y,
        PATCH.z + Math.sin(angle) * part * PATCH.halfLength,
        front.color,
        light * PATCH_LIGHT,
      );
    for (let i = 0; i < PATCH_SEGMENTS; i += 1) {
      const [from, to] = [i, i + 1].map(
        (step) => (step * 2 * Math.PI) / PATCH_SEGMENTS,
      );
      ring(from, 0, 1);
      ring(to, 0.5, 0.5);
      ring(from, 0.5, 0.5);
      ring(from, 0.5, 0.5);
      ring(to, 0.5, 0.5);
      ring(from, 1, 0);
      ring(to, 0.5, 0.5);
      ring(to, 1, 0);
      ring(from, 1, 0);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(positions, 3),
  );
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return geometry;
}
