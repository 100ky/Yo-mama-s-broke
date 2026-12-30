import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createTrack } from '../sim/track';
import { LIVING_ROOM_TRACK, TRACKS } from '../sim/tracks';
import { FIXED_DT, type WorldSnapshot } from '../sim/types';
import { RoadThings } from './RoadThings';

const track = createTrack(LIVING_ROOM_TRACK);

const at = (x: number, yaw = 0) =>
  ({
    movables: track.obstacles.map(() => ({ position: { x, y: 0, z: 3 }, yaw })),
  }) as unknown as WorldSnapshot;

const getUp = (mesh: THREE.Object3D) =>
  new THREE.Vector3().setFromMatrixColumn(mesh.matrix, 1);

describe('RoadThings', () => {
  it('draws a shoved thing between its places in two ticks', () => {
    const things = new RoadThings(track);
    things.sync(at(10, 3.1), at(10.1, -3.1), 0.5, 0);
    const position = new THREE.Vector3();
    const turn = new THREE.Quaternion();
    const [mesh] = things.root.children;
    mesh.matrix.decompose(position, turn, new THREE.Vector3());
    expect(position.x).toBeCloseTo(10.05);
    // The short way round
    expect(Math.abs(turn.y)).toBeCloseTo(1, 3);
    things.dispose();
  });

  it('rocks a thing that a car has hit until it stands still again', () => {
    const things = new RoadThings(track);
    const [mesh] = things.root.children;
    things.sync(at(10), at(10), 1, FIXED_DT);
    expect(getUp(mesh).y).toBeCloseTo(1);
    let steepest = 1;
    for (let i = 1; i <= 240; i += 1) {
      const x = 10 + Math.min(i, 10) * 0.1;
      const before = 10 + Math.min(i - 1, 10) * 0.1;
      things.sync(at(before), at(x), 1, FIXED_DT);
      steepest = Math.min(steepest, getUp(mesh).y);
      // The top stays behind first
      if (i === 3) expect(getUp(mesh).x).toBeLessThan(0);
    }
    expect(steepest).toBeLessThan(0.999);
    expect(steepest).toBeGreaterThan(0.75);
    expect(getUp(mesh).y).toBeCloseTo(1);
    expect(mesh.matrix.elements[13]).toBeCloseTo(0);
    things.dispose();
  });

  it('hides what is far away and shows it again', () => {
    const things = new RoadThings(track);
    const [mesh] = things.root.children;
    const place = new THREE.Vector3().setFromMatrixPosition(mesh.matrix);
    things.hideFar(new THREE.Vector3(place.x - 200, 5, place.z));
    expect(mesh.visible).toBe(false);
    things.hideFar(new THREE.Vector3(place.x - 20, 5, place.z));
    expect(mesh.visible).toBe(true);
    things.dispose();
  });

  it.each(TRACKS)(
    'fits the things of $name to their colliders',
    (definition) => {
      const { obstacles, ...rest } = createTrack(definition);
      const things = new RoadThings({ ...rest, obstacles });
      const box = new THREE.Box3();
      for (const [i, child] of things.root.children.entries()) {
        const { kind, halfWidth, height } = obstacles[i];
        const { geometry } = child as THREE.Mesh<THREE.BufferGeometry>;
        geometry.computeBoundingBox();
        box.copy(geometry.boundingBox as THREE.Box3);
        expect(box.min.y, kind).toBeGreaterThan(-0.2);
        expect(box.max.y, kind).toBeLessThan(height * 1.6);
        expect(box.max.x, kind).toBeGreaterThan(halfWidth * 0.6);
        expect(box.max.x, kind).toBeLessThan(halfWidth * 1.5);
      }
      things.dispose();
    },
  );
});
