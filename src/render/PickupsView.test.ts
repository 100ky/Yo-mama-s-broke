import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildModdedClassicTrack, MAX_TRACK_MODS } from '../sim/makeWay';
import { SimulationWorld } from '../sim/SimulationWorld';
import { createTrack } from '../sim/track';
import { TRACKS } from '../sim/tracks';
import { PickupsView } from './PickupsView';

describe('PickupsView', () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each(TRACKS)(
    'draws everything there is to pick up with extra boxes all over $name',
    async (definition) => {
      vi.stubGlobal('document', {
        createElement: () => ({ getContext: () => null }),
      });
      const mods = Array.from({ length: MAX_TRACK_MODS }, (_, zoneIndex) => ({
        kind: 'extra-boxes' as const,
        zoneIndex,
      }));
      const track = createTrack(buildModdedClassicTrack(definition, mods));
      const world = await SimulationWorld.create(track, ['solo']);
      const view = new PickupsView();
      try {
        const snapshot = world.getSnapshot();
        view.sync(snapshot, 1 / 60);

        const drawn: THREE.Vector3[] = [];
        const matrix = new THREE.Matrix4();
        for (const mesh of view.root.children as THREE.InstancedMesh[]) {
          for (let i = 0; i < mesh.count; i += 1) {
            mesh.getMatrixAt(i, matrix);
            drawn.push(new THREE.Vector3().setFromMatrixPosition(matrix));
          }
        }
        expect(drawn).toHaveLength(snapshot.pickups.length);
        // They bob up and down a little
        const hidden = snapshot.pickups.filter(({ position: { x, y, z } }) =>
          drawn.every((place) => place.distanceTo({ x, y, z }) > 0.3),
        );
        expect(hidden).toEqual([]);
      } finally {
        view.dispose();
        world.dispose();
      }
    },
  );
});
