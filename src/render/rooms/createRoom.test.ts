import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { buildModdedClassicTrack } from '../../sim/makeWay';
import { createTrack, offsetFromCentre } from '../../sim/track';
import { LIVING_ROOM_TRACK, SNACK_TRACK, TRACKS } from '../../sim/tracks';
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
      const furniture = room.root
        .getObjectsByProperty('isMesh', true)
        // Fish and bubbles are somewhere else every time
        .filter((mesh) => !(mesh instanceof THREE.InstancedMesh));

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

describe('Kitchen pantry atmosphere', () => {
  it('darkens and flickers lighting and fog inside the pantry', () => {
    const track = createTrack(SNACK_TRACK);
    const room = createRoom(SNACK_TRACK, track);
    const clearHaze = new THREE.Fog(0xd2b98e, 60, 420);
    const makeLighting = (): RoomLighting => {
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
    };

    const kitchenHaze = clearHaze.clone();
    const kitchenLighting = makeLighting();
    room.animate(
      0.1,
      new THREE.Vector3(0, 5, 0),
      kitchenHaze,
      clearHaze,
      kitchenLighting,
    );
    expect(kitchenLighting.hemi.intensity).toBeCloseTo(1.75, 4);
    expect(kitchenLighting.sun.intensity).toBeCloseTo(2.2, 4);
    expect(kitchenHaze.far).toBeCloseTo(420, 4);

    const pantryCam = new THREE.Vector3(165, 5, 0);
    const sampleAt = (dt: number) => {
      const haze = clearHaze.clone();
      const lighting = makeLighting();
      room.animate(dt, pantryCam, haze, clearHaze, lighting);
      return { haze, lighting };
    };

    const first = sampleAt(0.1);
    expect(first.lighting.hemi.intensity).toBeLessThan(0.6);
    expect(first.lighting.sun.intensity).toBeLessThan(0.5);
    expect(first.haze.far).toBeLessThan(130);

    const intensities = new Set<number>();
    for (let i = 0; i < 40; i += 1) {
      intensities.add(Math.round(sampleAt(0.1).lighting.hemi.intensity * 1000));
    }
    expect(intensities.size).toBeGreaterThan(2);
    room.dispose();
  });
});
