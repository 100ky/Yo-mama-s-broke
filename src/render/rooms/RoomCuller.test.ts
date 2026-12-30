import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createPrng } from '../../sim/prng';
import { type Partition, RoomCuller } from './RoomCuller';

const PARTITIONS: readonly Partition[] = [
  {
    x: 0,
    doorways: [
      [-40, -20],
      [10, 30],
    ],
  },
  { x: 60, doorways: [[-5, 15]] },
];

/** Box standing on the floor, as everything that a room or a track consists of. */
function createBox(from: readonly [x: number, z: number], size: number) {
  const geometry = new THREE.BoxGeometry(size, 4, size).translate(
    from[0] + size / 2,
    2,
    from[1] + size / 2,
  );
  const mesh = new THREE.Mesh(geometry);
  mesh.matrixAutoUpdate = false;
  return mesh;
}

function look(camera: THREE.Vector3, ...meshes: readonly THREE.Object3D[]) {
  const root = new THREE.Group().add(...meshes);
  new RoomCuller(PARTITIONS, [root]).update(camera);
  return meshes.map(({ visible }) => visible);
}

describe('RoomCuller', () => {
  it('leaves out what is behind a wall and not what is seen through a doorway', () => {
    const camera = new THREE.Vector3(-30, 6, 20);
    const inRoom = createBox([-60, -50], 5);
    const straightAhead = createBox([20, 18], 5);
    const behindWall = createBox([4, -10], 5);
    expect(look(camera, inRoom, straightAhead, behindWall)).toEqual([
      true,
      true,
      false,
    ]);
    // From the doorway itself one can see the whole room
    expect(look(new THREE.Vector3(0, 6, 20), behindWall)).toEqual([true]);
  });

  it('never leaves out anything that can be seen', () => {
    const prng = createPrng(8);
    let seen = 0;
    let hidden = 0;
    for (let i = 0; i < 4000; i += 1) {
      const camera = new THREE.Vector3(
        prng.range(-80, 140),
        6,
        prng.range(-60, 60),
      );
      const corner = [prng.range(-80, 130), prng.range(-60, 50)] as const;
      const size = prng.range(1, 20);
      const [isVisible] = look(camera, createBox(corner, size));
      if (!isVisible) hidden += 1;
      for (let ray = 0; ray < 12; ray += 1) {
        const x = corner[0] + prng.next() * size;
        const z = corner[1] + prng.next() * size;
        const isFree = PARTITIONS.every(({ x: wall, doorways }) => {
          const part = (wall - camera.x) / (x - camera.x);
          if (part < 0 || part > 1) return true;
          const at = camera.z + (z - camera.z) * part;
          return doorways.some(([from, to]) => at > from && at < to);
        });
        if (!isFree) continue;
        seen += 1;
        expect(isVisible, `box ${corner} from ${camera.toArray()}`).toBe(true);
      }
    }
    expect(seen).toBeGreaterThan(1000);
    expect(hidden).toBeGreaterThan(500);
  });

  it('sees nothing through doorways that are too far', () => {
    const [near, far] = [-30, -40].map((x) => {
      const box = createBox([20, 18], 5);
      new RoomCuller([{ ...PARTITIONS[0], reach: 35 }], [box]).update(
        new THREE.Vector3(x, 6, 20),
      );
      return box.visible;
    });
    expect([near, far]).toEqual([true, false]);
  });

  it('does not touch what moves', () => {
    const fish = createBox([4, -10], 5);
    fish.matrixAutoUpdate = true;
    expect(look(new THREE.Vector3(-30, 6, 20), fish)).toEqual([true]);
  });
});
