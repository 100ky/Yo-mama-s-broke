import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { lineUpRacers } from '../sim/racers';
import { createTrack } from '../sim/track';
import { LIVING_ROOM_TRACK } from '../sim/tracks';
import type { WorldSnapshot } from '../sim/types';
import { Stage } from './Stage';
import { TrackBuilder } from './TrackBuilder';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('TrackBuilder', () => {
  it('draws a shoved slipper between its places in two ticks', () => {
    const canvas = { getContext: () => null };
    vi.stubGlobal('document', { createElement: () => canvas });
    const builder = new TrackBuilder(createTrack(LIVING_ROOM_TRACK));
    const meshes = builder.root.getObjectsByProperty('name', 'track_movable');
    expect(meshes).toHaveLength(2);

    const at = (x: number, yaw: number) =>
      ({
        movables: meshes.map(() => ({ position: { x, y: 0, z: 3 }, yaw })),
      }) as unknown as WorldSnapshot;
    builder.sync(at(10, 3.1), at(12, -3.1), 0.5);
    const position = new THREE.Vector3();
    const turn = new THREE.Quaternion();
    meshes[0].matrix.decompose(position, turn, new THREE.Vector3());
    expect(position.toArray()).toEqual([11, 0, 3]);
    // The short way round
    expect(Math.abs(turn.y)).toBeCloseTo(1, 5);
    builder.dispose();
  });
});

describe('Stage', () => {
  it('scatters the pickups elsewhere every time', async () => {
    // Textures are painted on a canvas, which Node does not have
    const canvas = { getContext: () => null };
    vi.stubGlobal('document', { createElement: () => canvas });

    const scatter = async () => {
      const stage = new Stage(LIVING_ROOM_TRACK, lineUpRacers('tin-car'));
      await stage.init();
      const { pickups } = stage.session.getCurrentSnapshot();
      stage.dispose();
      return pickups.map(({ position }) => position);
    };
    expect(await scatter()).not.toEqual(await scatter());
  });

  it('shows the slippers to whoever drives up to them', () => {
    const canvas = { getContext: () => null };
    vi.stubGlobal('document', { createElement: () => canvas });
    const stage = new Stage(LIVING_ROOM_TRACK, lineUpRacers('tin-car'));
    const slippers = stage.root.getObjectsByProperty('name', 'track_movable');
    expect(slippers).toHaveLength(2);
    const haze = new THREE.Fog(0xffffff);
    for (const slipper of slippers) {
      const camera = new THREE.Vector3().setFromMatrixPosition(slipper.matrix);
      camera.x -= 12;
      camera.y = 5;
      stage.adaptToCamera(0, camera, haze, haze);
      expect(slipper.visible).toBe(true);
    }
    stage.dispose();
  });
});
