import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { ToyKind } from '../../sim/racers';
import { createToyRig } from './createToyRig';

describe('lights of the toys', () => {
  it.each(['tin-car', 'duck', 'engine', 'robot'] satisfies ToyKind[])(
    'shine on the road ahead of the %s',
    (toy) => {
      const rig = createToyRig(toy);
      rig.root.updateMatrixWorld(true);
      const lights = rig.root.getObjectByName('lights') as THREE.Mesh;
      const box = new THREE.Box3().setFromObject(lights);
      // The patch lies right on the road and the glow never reaches under it
      expect(box.min.y).toBeGreaterThan(0.05);
      expect(box.min.y).toBeLessThan(0.3);
      expect(box.min.z).toBeLessThan(-8);
      rig.dispose();
    },
  );
});
