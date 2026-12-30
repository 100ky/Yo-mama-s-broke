import * as THREE from 'three';
import type { Range } from './Room';

/** Wall across the whole flat that one can see through only where it has a doorway. */
export interface Partition {
  /** Middle of the wall. */
  readonly x: number;
  readonly doorways: readonly Range[];
  /** Whoever is further from the wall than this does not see through at all [m]. */
  readonly reach?: number;
}

/**
 * Leaves out what is hidden behind the walls. Three.js skips only what is outside of
 * the view, so without this the next room is drawn even if nobody can see into it.
 */
export class RoomCuller {
  private readonly partitions: readonly Partition[];
  private readonly items: {
    readonly mesh: THREE.Mesh;
    readonly box: THREE.Box3;
  }[] = [];

  /**
   * Takes over the visibility of all meshes in `roots` that stay where they are,
   * or at least in the same room.
   */
  constructor(
    partitions: readonly Partition[],
    roots: readonly THREE.Object3D[],
  ) {
    this.partitions = partitions;
    if (partitions.length === 0) return;
    for (const root of roots) {
      root.traverse((mesh) => {
        if (!(mesh instanceof THREE.Mesh)) return;
        const isStatic =
          mesh instanceof THREE.InstancedMesh
            ? mesh.boundingBox !== null
            : !mesh.matrixAutoUpdate;
        if (!isStatic) return;
        this.items.push({ mesh, box: new THREE.Box3().setFromObject(mesh) });
      });
    }
  }

  update(camera: THREE.Vector3): void {
    for (const { mesh, box } of this.items) {
      mesh.visible = this.isInSight(camera, box);
    }
  }

  private isInSight(camera: THREE.Vector3, box: THREE.Box3): boolean {
    for (const partition of this.partitions) {
      if (!canSeeThrough(partition, camera, box)) return false;
    }
    return true;
  }
}

/** Looks whether the shadow that the camera as a lamp casts on the wall meets a doorway. */
function canSeeThrough(
  { x: wall, doorways, reach = Number.POSITIVE_INFINITY }: Partition,
  { x, z }: THREE.Vector3,
  { min, max }: THREE.Box3,
): boolean {
  const isWallBetween = x < wall ? min.x > wall : max.x < wall;
  if (!isWallBetween) return true;
  if (Math.abs(wall - x) > reach) return false;
  const near = (wall - x) / ((x < wall ? min.x : max.x) - x);
  const far = (wall - x) / ((x < wall ? max.x : min.x) - x);
  const from = z + (min.z - z) * (min.z < z ? near : far);
  const to = z + (max.z - z) * (max.z > z ? near : far);
  for (const [left, right] of doorways) {
    if (from < right && to > left) return true;
  }
  return false;
}
