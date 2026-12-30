import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { buildModdedClassicTrack } from '../../sim/makeWay';
import {
  createTrack,
  offsetFromCentre,
  type TrackDefinition,
} from '../../sim/track';
import {
  AQUARIUM_TRACK,
  ATTIC_TRACK,
  LIVING_ROOM_TRACK,
  SNACK_TRACK,
  TRACKS,
} from '../../sim/tracks';
import { createRoom } from './createRoom';
import type { RoomLighting } from './Room';

// Textures are painted on a canvas, which Node does not have
vi.mock('../textures', async (importOriginal) => {
  const { Texture } = await import('three');
  const names = Object.keys(await importOriginal<object>());
  return Object.fromEntries(names.map((name) => [name, () => new Texture()]));
});

/** Room for the tallest toy above the road [m]. */
const CLEARANCE = 3;
/** Steam, darkness and light get out of the way. */
const NOTHING_SOLID = new Set([
  'room_door_steam',
  'room_sunbeams',
  'bed_darkness',
  'torch_beam',
]);

const MODDED_LIVING_ROOM = buildModdedClassicTrack(
  LIVING_ROOM_TRACK,
  [
    { kind: 'turbo-strip', zoneIndex: 0 },
    { kind: 'open-edge', zoneIndex: 2 },
    { kind: 'milk-slick', zoneIndex: 4 },
    { kind: 'jump-bump', zoneIndex: 5 },
    { kind: 'gold-checkpoint', zoneIndex: 7 },
  ],
  5,
);

describe.each([...TRACKS, MODDED_LIVING_ROOM])(
  'room around $name',
  (definition) => {
    it('keeps the furniture off the road', () => {
      const track = createTrack(definition);
      const { samples, spacing, roadHalfWidth } = track;
      const room = createRoom(definition, track);
      room.root.updateMatrixWorld();
      const furniture = room.root
        .getObjectsByProperty('isMesh', true)
        // Fish and bubbles are somewhere else every time
        .filter((mesh) => !(mesh instanceof THREE.InstancedMesh))
        .filter(({ name }) => !NOTHING_SOLID.has(name));

      const caster = new THREE.Raycaster();
      const isFree = (from: THREE.Vector3, to: THREE.Vector3) => {
        const way = to.clone().sub(from);
        caster.far = way.length();
        caster.set(from, way.normalize());
        return caster.intersectObjects(furniture, false).length === 0;
      };
      const above = (index: number, side: number, height: number) => {
        const sample = samples[index % samples.length];
        const { x, y, z } = offsetFromCentre(sample, side * roadHalfWidth);
        return new THREE.Vector3(x, y + height, z);
      };

      const blockedAt = samples.flatMap(({ hasRoad }, i) => {
        if (!hasRoad) return [];
        const isDrivable = [-0.9, 0, 0.9].every(
          (side) =>
            isFree(above(i, side, CLEARANCE), above(i, side, 0)) &&
            isFree(above(i, side, 1), above(i + 1, side, 1)),
        );
        return isDrivable ? [] : [Math.round(i * spacing)];
      });
      expect(blockedAt, 'metres from the start line').toEqual([]);
      room.dispose();
    });
  },
);

const CLEAR_HAZE = new THREE.Fog(0xd2b98e, 60, 420);

function makeLighting(): RoomLighting {
  const hemi = new THREE.HemisphereLight(0xfff1d8, 0xc49a6c, 1.75);
  const sun = new THREE.DirectionalLight(0xffe3b5, 2.2);
  return {
    hemi,
    sun,
    baseHemiIntensity: hemi.intensity,
    baseSunIntensity: sun.intensity,
    baseHemiSky: hemi.color.clone(),
    baseHemiGround: hemi.groundColor.clone(),
    baseSunColor: sun.color.clone(),
  };
}

describe('atmosphere of a room', () => {
  /** What the light and the haze are like for a camera somewhere in the room. */
  function openRoom(definition: TrackDefinition) {
    const track = createTrack(definition);
    const room = createRoom(definition, track);
    const lookFrom = (camera: THREE.Vector3, dt = 0.1) => {
      const haze = CLEAR_HAZE.clone();
      const { hemi, sun, ...base } = makeLighting();
      room.animate(dt, camera, haze, CLEAR_HAZE, { hemi, sun, ...base });
      return { haze, hemi: hemi.intensity, sun: sun.intensity };
    };
    return { track, room, lookFrom };
  }

  it.each([
    { definition: SNACK_TRACK, place: new THREE.Vector3(0, 5, 0) },
    { definition: AQUARIUM_TRACK, place: new THREE.Vector3(40, 9, 20) },
    { definition: LIVING_ROOM_TRACK, place: new THREE.Vector3(6, 5, -30) },
    { definition: ATTIC_TRACK, place: new THREE.Vector3(0, 5, 45) },
  ])('is clear in the first room of $definition.name', (example) => {
    const { room, lookFrom } = openRoom(example.definition);
    const { haze, hemi, sun } = lookFrom(example.place);
    expect(hemi).toBeCloseTo(1.75, 4);
    expect(sun).toBeCloseTo(2.2, 4);
    expect(haze.far).toBeCloseTo(420, 4);
    room.dispose();
  });

  it('darkens and flickers inside the pantry', () => {
    const { room, lookFrom } = openRoom(SNACK_TRACK);
    const pantry = new THREE.Vector3(165, 5, 0);
    const { haze, hemi, sun } = lookFrom(pantry);
    expect(hemi).toBeLessThan(0.6);
    expect(sun).toBeLessThan(0.5);
    expect(haze.far).toBeLessThan(130);

    const intensities = new Set<number>();
    for (let i = 0; i < 40; i += 1) {
      intensities.add(Math.round(lookFrom(pantry).hemi * 1000));
    }
    expect(intensities.size).toBeGreaterThan(2);
    room.dispose();
  });

  it('is steamy in the bathroom', () => {
    const { room, lookFrom } = openRoom(AQUARIUM_TRACK);
    const { haze, hemi } = lookFrom(new THREE.Vector3(-215, 25, 60));
    expect(haze.far).toBeLessThan(200);
    // Steam is bright, nobody has to drive in the dark here
    expect(hemi).toBeCloseTo(1.75, 4);
    expect(haze.color.b).toBeGreaterThan(CLEAR_HAZE.color.b);
    room.dispose();
  });

  it('is dark under the bed with light at the end', () => {
    const { room, lookFrom } = openRoom(LIVING_ROOM_TRACK);
    const wayIn = lookFrom(new THREE.Vector3(250, 5, -15));
    expect(wayIn.hemi).toBeLessThan(0.6);
    expect(wayIn.sun).toBeLessThan(0.5);
    expect(wayIn.haze.far).toBeLessThan(130);

    const wayOut = lookFrom(new THREE.Vector3(250, 5, 16));
    const brightness = ({ r, g, b }: THREE.Color) => r + g + b;
    expect(brightness(wayOut.haze.color)).toBeGreaterThan(
      brightness(wayIn.haze.color) * 5,
    );
    room.dispose();
  });

  it.each(TRACKS)('has a dark place for the lamps on $name', (definition) => {
    const { track, room } = openRoom(definition);
    const place = new THREE.Vector3();
    const darkness = track.samples.map((sample) =>
      room.getDarkness(place.copy(sample)),
    );
    expect(darkness[0]).toBe(0);
    expect(Math.max(...darkness)).toBeGreaterThan(0.9);
    // Most of the lap is in the light
    const isDark = darkness.filter((dark) => dark > 0.2).length;
    expect(isDark / darkness.length).toBeLessThan(0.45);
    room.dispose();
  });

  it.each(TRACKS)('never changes at once on $name', (definition) => {
    const { track, room, lookFrom } = openRoom(definition);
    const { samples, spacing, length } = track;
    const dt = 1 / 60;
    /** Of a toy that is just using a boost [m/s]. */
    const topSpeed = 37;
    const camera = new THREE.Vector3();
    const next = new THREE.Vector3();
    let before: readonly number[] | undefined;
    let biggestStep = 0;
    for (let distance = 0; distance < length; distance += topSpeed * dt) {
      const index = Math.floor(distance / spacing);
      camera.copy(samples[index]);
      next.copy(samples[(index + 1) % samples.length]);
      camera.lerp(next, distance / spacing - index).y += 5.2;
      const { haze, hemi, sun } = lookFrom(camera, dt);
      const now = [
        haze.near / CLEAR_HAZE.near,
        haze.far / CLEAR_HAZE.far,
        ...haze.color.toArray(),
        hemi / 1.75,
        sun / 2.2,
      ];
      const steps = now.map((value, i) => Math.abs(value - (before ?? now)[i]));
      biggestStep = Math.max(biggestStep, ...steps);
      before = now;
    }
    expect(biggestStep).toBeLessThan(0.15);
    room.dispose();
  });
});
