import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createTrack, type Track } from '../../sim/track';
import { AQUARIUM_TRACK, TRACKS } from '../../sim/tracks';
import type { CarVisualRig } from '../CarVisualRig';
import { BATHTUB } from '../rooms/Bathtub';
import type { KeepOutZone } from '../rooms/Room';
import { Rescuer } from './Rescuer';

const AQUARIUM_KEEP_OUT: readonly KeepOutZone[] = [
  { x: [-27.5, 27.5], z: [-18.5, 18.5] },
  BATHTUB,
];

/** Toy that drives to -Z, on the floor or up on the furniture. */
function toyAt(y: number): CarVisualRig {
  const root = new THREE.Group();
  root.position.set(30, y, -12);
  const forward = new THREE.Vector3(0, 0, -1);
  const up = new THREE.Vector3(0, 1, 0);
  return { root, forward, up, gripHeight: 1.3 } as unknown as CarVisualRig;
}

function toyAtPoint(
  x: number,
  y: number,
  z: number,
  dirX = 0,
  dirZ = -1,
): CarVisualRig {
  const root = new THREE.Group();
  root.position.set(x, y, z);
  const forward = new THREE.Vector3(dirX, 0, dirZ).normalize();
  const up = new THREE.Vector3(0, 1, 0);
  return { root, forward, up, gripHeight: 1.3 } as unknown as CarVisualRig;
}

function play(rescuer: Rescuer, toy: CarVisualRig, isHeld: boolean): void {
  for (let i = 0; i < 90; i += 1) rescuer.update(toy, isHeld, 1 / 60);
}

function minRoadDistance(track: Track, x: number, z: number): number {
  let best = Number.POSITIVE_INFINITY;
  for (const sample of track.samples) {
    if (!sample.hasRoad) continue;
    const dist = Math.hypot(x - sample.x, z - sample.z);
    if (dist < best) best = dist;
  }
  return best;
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

  it.each([
    { label: 'aquarium centre', x: 0, y: 22.5, z: 0 },
    { label: 'aquarium north side', x: 0, y: 22.5, z: -4 },
    { label: 'aquarium south side', x: 0, y: 22.5, z: 4 },
    { label: 'bathtub foam', x: -230, y: 17.6, z: 45 },
  ])(
    'stays out of the road and water when rescuing from $label',
    ({ x, y, z }) => {
      const track = createTrack(AQUARIUM_TRACK);
      const rescuer = new Rescuer(0, track, AQUARIUM_KEEP_OUT);
      const toy = toyAtPoint(x, y, z, 0, 1);
      play(rescuer, toy, true);

      const { mesh } = rescuer;
      expect(mesh.visible).toBe(true);
      expect(mesh.position.y).toBe(0);
      expect(
        minRoadDistance(track, mesh.position.x, mesh.position.z),
      ).toBeGreaterThanOrEqual(track.roadHalfWidth + 4.5);

      // Outside aquarium glass walls and bathtub rim
      const inTank =
        mesh.position.x > -27.5 &&
        mesh.position.x < 27.5 &&
        mesh.position.z > -18.5 &&
        mesh.position.z < 18.5;
      const inTub =
        mesh.position.x > BATHTUB.x[0] &&
        mesh.position.x < BATHTUB.x[1] &&
        mesh.position.z > BATHTUB.z[0] &&
        mesh.position.z < BATHTUB.z[1];
      expect(inTank).toBe(false);
      expect(inTub).toBe(false);

      // Arm stays attached and reaches the toy
      mesh.updateMatrixWorld(true);
      const bones = mesh.skeleton.bones.map((bone) =>
        new THREE.Vector3().setFromMatrixPosition(bone.matrixWorld),
      );
      const reach = Math.min(
        ...bones.map((bone) => bone.distanceTo(toy.root.position)),
      );
      expect(reach).toBeLessThan(3.5);
      // Confirm arm stays within Arm.ts MAX_REACH (14.925)
      const child = (
        rescuer as unknown as {
          child: {
            left: { shoulder: THREE.Vector3; wrist: THREE.Vector3 };
            right: { shoulder: THREE.Vector3; wrist: THREE.Vector3 };
          };
        }
      ).child;
      const hand = (rescuer as unknown as { hand: number }).hand;
      const arm = hand > 0 ? child.right : child.left;
      expect(arm.shoulder.distanceTo(arm.wrist)).toBeLessThan(14.95);

      // Also stays off the road while stepping back
      for (let i = 0; i < 20; i += 1) {
        rescuer.update(toy, false, 1 / 60);
        if (!mesh.visible) break;
        expect(
          minRoadDistance(track, mesh.position.x, mesh.position.z),
        ).toBeGreaterThanOrEqual(track.roadHalfWidth + 4.5);
      }

      rescuer.dispose();
    },
  );

  it.each(TRACKS)(
    'keeps off the road even for spun toys on $name',
    (definition) => {
      const track = createTrack(definition);
      const rescuer = new Rescuer(2, track);
      const step = Math.max(1, Math.floor(track.samples.length / 8));
      for (let i = 0; i < track.samples.length; i += step) {
        const sample = track.samples[i];
        if (!sample.hasRoad) continue;
        for (const turn of [Math.PI / 2, Math.PI]) {
          const cos = Math.cos(turn);
          const sin = Math.sin(turn);
          const dirX = sample.dirX * cos - sample.dirZ * sin;
          const dirZ = sample.dirX * sin + sample.dirZ * cos;
          rescuer.reset();
          const toy = toyAtPoint(sample.x, sample.y, sample.z, dirX, dirZ);
          play(rescuer, toy, true);
          expect(
            minRoadDistance(
              track,
              rescuer.mesh.position.x,
              rescuer.mesh.position.z,
            ),
          ).toBeGreaterThanOrEqual(track.roadHalfWidth + 4.5);
        }
      }
      rescuer.dispose();
    },
  );

  it('uses the second hand to wind up a key toy during repair rescue', () => {
    const rescuer = new Rescuer(0);
    const starter = new THREE.Object3D();
    starter.position.set(0, 0.9, 1.1);
    const root = new THREE.Group();
    root.position.set(30, 3.2, -12);
    root.add(starter);
    root.updateMatrixWorld(true);
    const toy = {
      root,
      forward: new THREE.Vector3(0, 0, -1),
      up: new THREE.Vector3(0, 1, 0),
      gripHeight: 1.3,
      starter,
      starterKind: 'key' as const,
      windUp: 0,
    } as unknown as CarVisualRig;

    for (let i = 0; i < 60; i += 1) rescuer.update(toy, 'repair', 1 / 60);
    expect(toy.windUp).toBeGreaterThan(2);
    const child = (
      rescuer as unknown as {
        child: {
          left: { shoulder: THREE.Vector3; wrist: THREE.Vector3 };
          right: { shoulder: THREE.Vector3; wrist: THREE.Vector3 };
        };
      }
    ).child;
    expect(child.left.shoulder.distanceTo(child.left.wrist)).toBeLessThan(
      14.95,
    );
    expect(child.right.shoulder.distanceTo(child.right.wrist)).toBeLessThan(
      14.95,
    );
    rescuer.dispose();
  });

  it('stays off the road during quick nudge straightening', () => {
    const track = createTrack(AQUARIUM_TRACK);
    const rescuer = new Rescuer(1, track, AQUARIUM_KEEP_OUT);
    const sample = track.samples[10];
    const toy = toyAtPoint(
      sample.x,
      sample.y,
      sample.z,
      sample.dirX,
      sample.dirZ,
    );
    for (let i = 0; i < 30; i += 1) rescuer.update(toy, 'nudge', 1 / 60);
    expect(rescuer.mesh.visible).toBe(true);
    expect(
      minRoadDistance(track, rescuer.mesh.position.x, rescuer.mesh.position.z),
    ).toBeGreaterThanOrEqual(track.roadHalfWidth + 4.5);
    rescuer.dispose();
  });
});
