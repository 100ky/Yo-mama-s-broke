import * as THREE from 'three';
import type { Track } from '../sim/track';
import type { WorldSnapshot } from '../sim/types';
import { createContactShadowTexture, disposeTexture } from './textures';

const BASE_OPACITY = 0.56;
const MAX_JUMP_HEIGHT = 5.5;

/** Soft oval contact shadow anchored underneath each toy car to ground it on the track. */
export class ContactShadows {
  readonly root = new THREE.Group();
  private readonly geometry: THREE.BufferGeometry;
  private readonly texture: THREE.CanvasTexture;
  private readonly meshes: THREE.Mesh[] = [];
  private readonly materials: THREE.MeshBasicMaterial[] = [];

  private readonly up = new THREE.Vector3();
  private readonly nextUp = new THREE.Vector3();
  private readonly forward = new THREE.Vector3();
  private readonly right = new THREE.Vector3();
  private readonly back = new THREE.Vector3();
  private readonly basis = new THREE.Matrix4();

  constructor(carCount: number) {
    this.root.name = 'contact_shadows';
    this.geometry = new THREE.PlaneGeometry(2.35, 3.35).rotateX(-Math.PI / 2);
    this.texture = createContactShadowTexture();

    for (let i = 0; i < carCount; i += 1) {
      const material = new THREE.MeshBasicMaterial({
        map: this.texture,
        transparent: true,
        opacity: BASE_OPACITY,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      });
      const mesh = new THREE.Mesh(this.geometry, material);
      mesh.name = `contact_shadow_${i}`;
      mesh.visible = false;
      mesh.renderOrder = 1;
      this.root.add(mesh);
      this.meshes.push(mesh);
      this.materials.push(material);
    }
  }

  sync(
    prev: WorldSnapshot,
    curr: WorldSnapshot,
    alpha: number,
    track: Track,
  ): void {
    const count = Math.min(this.meshes.length, curr.cars.length);
    for (let i = 0; i < count; i += 1) {
      const prevCar = prev.cars[i];
      const currCar = curr.cars[i];
      const mesh = this.meshes[i];
      const material = this.materials[i];

      if (!prevCar || !currCar || currCar.isHeld) {
        mesh.visible = false;
        continue;
      }

      const x =
        prevCar.position.x + (currCar.position.x - prevCar.position.x) * alpha;
      const y =
        prevCar.position.y + (currCar.position.y - prevCar.position.y) * alpha;
      const z =
        prevCar.position.z + (currCar.position.z - prevCar.position.z) * alpha;
      let yawDiff =
        ((currCar.yaw - prevCar.yaw + Math.PI) % (Math.PI * 2)) - Math.PI;
      if (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
      const yaw = prevCar.yaw + yawDiff * alpha;

      if (currCar.isGrounded) {
        this.up
          .copy(prevCar.up)
          .lerp(this.nextUp.copy(currCar.up), alpha)
          .normalize();
        mesh.position.set(x, y + 0.035, z);
        this.orientMesh(mesh, yaw, this.up);
        mesh.scale.set(1, 1, 1);
        material.opacity = BASE_OPACITY;
        mesh.visible = true;
      } else {
        const dist =
          ((currCar.progress % track.length) + track.length) % track.length;
        const sample =
          track.samples[
            Math.floor(dist / track.spacing) % track.samples.length
          ];
        if (!sample.hasRoad) {
          mesh.visible = false;
          continue;
        }
        const heightAbove = Math.max(0, y - sample.y);
        if (heightAbove >= MAX_JUMP_HEIGHT) {
          mesh.visible = false;
          continue;
        }
        this.up.set(0, 1, 0);
        mesh.position.set(x, sample.y + 0.04, z);
        this.orientMesh(mesh, yaw, this.up);
        const s = 1 + heightAbove * 0.08;
        mesh.scale.set(s, 1, s);
        material.opacity = BASE_OPACITY * (1 - heightAbove / MAX_JUMP_HEIGHT);
        mesh.visible = true;
      }
    }
  }

  private orientMesh(mesh: THREE.Mesh, yaw: number, up: THREE.Vector3): void {
    this.forward
      .set(-Math.sin(yaw), 0, -Math.cos(yaw))
      .projectOnPlane(up)
      .normalize();
    this.right.crossVectors(this.forward, up);
    this.back.copy(this.forward).negate();
    this.basis.makeBasis(this.right, up, this.back);
    mesh.quaternion.setFromRotationMatrix(this.basis);
  }

  reset(): void {
    for (const mesh of this.meshes) {
      mesh.visible = false;
    }
  }

  dispose(): void {
    this.root.removeFromParent();
    this.geometry.dispose();
    for (const material of this.materials) {
      material.dispose();
    }
    disposeTexture(this.texture);
  }
}
