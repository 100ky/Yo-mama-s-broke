import * as THREE from 'three';
import type { WorldSnapshot } from '../sim/types';

const MAX_PARTICLES = 120;
const GRAVITY = -18;

interface Particle {
  active: boolean;
  life: number;
  maxLife: number;
  size: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  r: number;
  g: number;
  b: number;
}

const SPARK_A = new THREE.Color(0xffb732);
const SPARK_B = new THREE.Color(0xff6b2b);
const DRIFT_T1_A = new THREE.Color(0x38bdf8);
const DRIFT_T1_B = new THREE.Color(0xe0f2fe);
const DRIFT_T2_A = new THREE.Color(0xff4d1a);
const DRIFT_T2_B = new THREE.Color(0xfff066);
const BOOST_A = new THREE.Color(0x22d3ee);
const BOOST_B = new THREE.Color(0xfef08a);
const DUST = new THREE.Color(0xf1e6c8);
const SHIELD_A = new THREE.Color(0x38bdf8);
const SHIELD_B = new THREE.Color(0xe0f2fe);
const BOMB_A = new THREE.Color(0xff7a1a);
const BOMB_B = new THREE.Color(0xffe066);

/** Single-draw-call instanced particles for drift sparks, landings, shield shatters, and bombs. */
export class ParticleSystem {
  readonly root = new THREE.Group();
  private readonly mesh: THREE.InstancedMesh;
  private readonly geometry: THREE.BufferGeometry;
  private readonly material: THREE.MeshBasicMaterial;
  private readonly pool: Particle[];
  private readonly seenBlasts = new Set<number>();
  private frameTick = 0;

  private readonly matrix = new THREE.Matrix4();
  private readonly position = new THREE.Vector3();
  private readonly quaternion = new THREE.Quaternion();
  private readonly euler = new THREE.Euler();
  private readonly scale = new THREE.Vector3();
  private readonly color = new THREE.Color();

  constructor() {
    this.root.name = 'particles';
    this.geometry = new THREE.BoxGeometry(0.28, 0.28, 0.28);
    this.material = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.mesh = new THREE.InstancedMesh(
      this.geometry,
      this.material,
      MAX_PARTICLES,
    );
    this.mesh.name = 'particles_mesh';
    this.mesh.count = 0;
    this.mesh.visible = false;
    this.mesh.frustumCulled = false;
    this.root.add(this.mesh);

    this.pool = Array.from({ length: MAX_PARTICLES }, () => ({
      active: false,
      life: 0,
      maxLife: 1,
      size: 1,
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      r: 1,
      g: 1,
      b: 1,
    }));
  }

  private emit(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    size: number,
    life: number,
    tint: THREE.Color,
  ): void {
    for (let i = 0; i < MAX_PARTICLES; i += 1) {
      const p = this.pool[i];
      if (!p.active) {
        p.active = true;
        p.x = x;
        p.y = y;
        p.z = z;
        p.vx = vx;
        p.vy = vy;
        p.vz = vz;
        p.size = size;
        p.life = life;
        p.maxLife = life;
        p.r = tint.r;
        p.g = tint.g;
        p.b = tint.b;
        return;
      }
    }
  }

  private burst(
    x: number,
    y: number,
    z: number,
    count: number,
    speed: number,
    upSpeed: number,
    size: number,
    life: number,
    colorA: THREE.Color,
    colorB: THREE.Color,
  ): void {
    for (let i = 0; i < count; i += 1) {
      const angle = (i * 2.39996 + this.frameTick * 0.7) % (Math.PI * 2);
      const mag = speed * (0.45 + ((i * 37) % 10) * 0.06);
      this.emit(
        x,
        y,
        z,
        Math.cos(angle) * mag,
        upSpeed * (0.5 + ((i * 17) % 10) * 0.08),
        Math.sin(angle) * mag,
        size * (0.75 + ((i * 29) % 5) * 0.1),
        life * (0.7 + ((i * 13) % 6) * 0.08),
        i % 2 === 0 ? colorA : colorB,
      );
    }
  }

  sync(prev: WorldSnapshot, curr: WorldSnapshot, dt: number): void {
    this.frameTick += 1;

    if (curr.race.countdownTicks === 0) {
      for (let i = 0; i < curr.cars.length; i += 1) {
        const car = curr.cars[i];
        const prevCar = prev.cars[i];
        if (!prevCar || car.isHeld) continue;

        if (
          car.isDrifting &&
          car.isGrounded &&
          car.speed > 8 &&
          (car.driftLevel === 2 || this.frameTick % 2 === 0)
        ) {
          const backX = Math.sin(car.yaw);
          const backZ = Math.cos(car.yaw);
          const side = (this.frameTick + i) % 4 < 2 ? -0.65 : 0.65;
          const rightX = Math.cos(car.yaw) * side;
          const rightZ = -Math.sin(car.yaw) * side;
          const isEven = (this.frameTick + i) % 2 === 0;
          const sparkColor =
            car.driftLevel === 2
              ? isEven
                ? DRIFT_T2_A
                : DRIFT_T2_B
              : car.driftLevel === 1
                ? isEven
                  ? DRIFT_T1_A
                  : DRIFT_T1_B
                : isEven
                  ? SPARK_A
                  : SPARK_B;
          const sparkSize =
            car.driftLevel === 2 ? 1.15 : car.driftLevel === 1 ? 0.95 : 0.75;
          const sparkLife =
            car.driftLevel === 2 ? 0.32 : car.driftLevel === 1 ? 0.28 : 0.24;
          this.emit(
            car.position.x + backX * 0.8 + rightX,
            car.position.y + 0.15,
            car.position.z + backZ * 0.8 + rightZ,
            backX * 4 + rightX * 3,
            2.4 + ((this.frameTick * 7) % 3) * 0.9,
            backZ * 4 + rightZ * 3,
            sparkSize,
            sparkLife,
            sparkColor,
          );
        }

        if (!prevCar.isBoosting && car.isBoosting) {
          const backX = Math.sin(car.yaw);
          const backZ = Math.cos(car.yaw);
          this.burst(
            car.position.x + backX * 0.9,
            car.position.y + 0.35,
            car.position.z + backZ * 0.9,
            8,
            6.5,
            3.2,
            0.95,
            0.3,
            BOOST_A,
            BOOST_B,
          );
        }

        if (!prevCar.isGrounded && car.isGrounded && car.speed > 9) {
          this.burst(
            car.position.x,
            car.position.y + 0.2,
            car.position.z,
            6,
            4.2,
            2.4,
            1.15,
            0.38,
            DUST,
            DUST,
          );
        }

        if (
          prevCar.heldItem === 'shield' &&
          car.heldItem === null &&
          !car.isStunned
        ) {
          this.burst(
            car.position.x,
            car.position.y + 0.9,
            car.position.z,
            14,
            8.5,
            5.5,
            1.05,
            0.52,
            SHIELD_A,
            SHIELD_B,
          );
        }
      }

      for (const hazard of curr.hazards) {
        if (hazard.kind !== 'bomb-blast' || this.seenBlasts.has(hazard.id)) {
          continue;
        }
        this.seenBlasts.add(hazard.id);
        this.burst(
          hazard.position.x,
          hazard.position.y + 0.6,
          hazard.position.z,
          20,
          14,
          9,
          1.35,
          0.56,
          BOMB_A,
          BOMB_B,
        );
      }
    }

    let active = 0;
    for (let i = 0; i < MAX_PARTICLES; i += 1) {
      const p = this.pool[i];
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      p.vy += GRAVITY * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const ratio = p.life / p.maxLife;
      const s = p.size * ratio;
      this.position.set(p.x, p.y, p.z);
      this.euler.set(ratio * 5, ratio * 7, 0);
      this.quaternion.setFromEuler(this.euler);
      this.scale.set(s, s, s);
      this.matrix.compose(this.position, this.quaternion, this.scale);
      this.mesh.setMatrixAt(active, this.matrix);
      this.color.setRGB(p.r, p.g, p.b);
      this.mesh.setColorAt(active, this.color);
      active += 1;
    }

    this.mesh.count = active;
    this.mesh.visible = active > 0;
    if (active > 0) {
      this.mesh.instanceMatrix.needsUpdate = true;
      if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    }
  }

  reset(): void {
    this.seenBlasts.clear();
    this.frameTick = 0;
    for (let i = 0; i < MAX_PARTICLES; i += 1) {
      this.pool[i].active = false;
    }
    this.mesh.count = 0;
    this.mesh.visible = false;
  }

  dispose(): void {
    this.root.removeFromParent();
    this.mesh.dispose();
    this.geometry.dispose();
    this.material.dispose();
  }
}
