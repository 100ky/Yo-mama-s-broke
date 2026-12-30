import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { CarSnapshot } from '../../sim/types';
import { createToyRig } from './createToyRig';

const STANDING = {
  position: { x: 0, y: 0, z: 0 },
  up: { x: 0, y: 1, z: 0 },
  yaw: 0,
  speed: 0,
  steer: 0,
  progress: 0,
  damageMask: 0,
  isGrounded: true,
} as CarSnapshot;

describe.each(['rabbit', 'guinea-pig'] as const)('live %s', (toy) => {
  it('stands on the road, not in it', () => {
    const rig = createToyRig(toy);
    for (let i = 0; i < 120; i += 1) {
      rig.syncFromSnapshot(STANDING, STANDING, 1, 1 / 60);
      rig.root.updateMatrixWorld(true);
      const { min } = new THREE.Box3().setFromObject(rig.root, true);
      expect(min.y).toBeGreaterThan(-0.08);
      expect(min.y).toBeLessThan(0.08);
    }
    rig.dispose();
  });

  it('stays an animal even with all the upgrades', () => {
    const rig = createToyRig(toy);
    rig.applyUpgrades({ sturdy: 4, spring: 4, wheels: 4 });
    expect(rig.root.getObjectByName('upgrades_kit')).toBeUndefined();
    rig.dispose();
  });

  it('wears a plaster only where it has lost something', () => {
    const rig = createToyRig(toy);
    const countPlasters = (damageMask: number) => {
      const car = { ...STANDING, damageMask };
      rig.syncFromSnapshot(car, car, 1, 1 / 60);
      let count = 0;
      rig.root.traverse(({ name, visible }) => {
        if (name.startsWith('plaster') && visible) count += 1;
      });
      return count;
    };
    expect(countPlasters(0)).toBe(0);
    expect(countPlasters(0b0101)).toBe(2);
    expect(countPlasters(0b1111)).toBe(4);
    expect(countPlasters(0)).toBe(0);
    rig.dispose();
  });
});
