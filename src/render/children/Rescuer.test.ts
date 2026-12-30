import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { CarVisualRig } from '../CarVisualRig';
import { Rescuer } from './Rescuer';

/** Toy that drives to -Z, on the floor or up on the furniture. */
function toyAt(y: number): CarVisualRig {
  const root = new THREE.Group();
  root.position.set(30, y, -12);
  const forward = new THREE.Vector3(0, 0, -1);
  const up = new THREE.Vector3(0, 1, 0);
  return { root, forward, up, gripHeight: 1.3 } as unknown as CarVisualRig;
}

function play(rescuer: Rescuer, toy: CarVisualRig, isHeld: boolean): void {
  for (let i = 0; i < 90; i += 1) rescuer.update(toy, isHeld, 1 / 60);
}

describe('Rescuer', () => {
  it.each([0, 12, 29])(
    'is a whole child who reaches for a toy %d m above the floor',
    (height) => {
      const rescuer = new Rescuer(0);
      const toy = toyAt(height);
      play(rescuer, toy, true);
      const { mesh } = rescuer;
      expect(mesh.visible).toBe(true);
      // It stands on the floor next to the track, not in it
      expect(mesh.position.y).toBe(0);
      const aside = Math.abs(mesh.position.x - toy.root.position.x);
      expect(aside).toBeGreaterThan(6);
      expect(aside).toBeLessThan(12);

      // One of the hands is on the toy and its arm is long enough
      mesh.updateMatrixWorld(true);
      const bones = mesh.skeleton.bones.map((bone) =>
        new THREE.Vector3().setFromMatrixPosition(bone.matrixWorld),
      );
      const reach = Math.min(
        ...bones.map((bone) => bone.distanceTo(toy.root.position)),
      );
      expect(reach).toBeLessThan(3.5);
      rescuer.dispose();
    },
  );

  it('comes only for a fallen toy and leaves again', () => {
    const rescuer = new Rescuer(1);
    const toy = toyAt(5);
    play(rescuer, toy, false);
    expect(rescuer.mesh.visible).toBe(false);
    play(rescuer, toy, true);
    play(rescuer, toy, false);
    expect(rescuer.mesh.visible).toBe(false);
    rescuer.dispose();
  });
});
