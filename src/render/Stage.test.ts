import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { lineUpRacers } from '../sim/racers';
import { LIVING_ROOM_TRACK } from '../sim/tracks';
import { Stage } from './Stage';

afterEach(() => {
  vi.unstubAllGlobals();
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

  it('shows the things on the road to whoever drives up to them', () => {
    const canvas = { getContext: () => null };
    vi.stubGlobal('document', { createElement: () => canvas });
    const stage = new Stage(LIVING_ROOM_TRACK, lineUpRacers('tin-car'));
    const things = stage.root.getObjectsByProperty('name', 'road_thing');
    expect(things).toHaveLength(stage.track.obstacles.length);
    const haze = new THREE.Fog(0xffffff);
    for (const thing of things) {
      const camera = new THREE.Vector3().setFromMatrixPosition(thing.matrix);
      camera.x -= 12;
      camera.y = 5;
      stage.adaptToCamera(0, camera, haze, haze);
      expect(thing.visible).toBe(true);
    }
    stage.dispose();
  });
});
