import * as THREE from 'three';
import type { Track } from '../sim/track';
import { countBrokenParts, type WorldSnapshot } from '../sim/types';

const MAX_SPARKS = 200;
const MAX_PUFFS = 140;
const GRAVITY = -18;
const PUFF_LIFT = 2.6;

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
const IMPACT_A = new THREE.Color(0xfff4c2);
const IMPACT_B = new THREE.Color(0xffa732);
const DUST = new THREE.Color(0xf1e6c8);
const DRIFT_SMOKE_T0 = new THREE.Color(0xe6dfd0);
const DRIFT_SMOKE_T1 = new THREE.Color(0xbce3fa);
const DRIFT_SMOKE_T2 = new THREE.Color(0xffd79e);
const MILK = new THREE.Color(0xfbf8ef);
const SMOKE = new THREE.Color(0x4b423b);
const SHIELD_A = new THREE.Color(0x38bdf8);
const SHIELD_B = new THREE.Color(0xe0f2fe);
const BOMB_A = new THREE.Color(0xff7a1a);
const BOMB_B = new THREE.Color(0xffe066);
const REPAIR_A = new THREE.Color(0x34d399);
const REPAIR_B = new THREE.Color(0xfef08a);
const DAZE_A = new THREE.Color(0xfacc15);
const DAZE_B = new THREE.Color(0xfffbeb);
const FORWARD_Z = new THREE.Vector3(0, 0, 1);

function makePool(size: number): Particle[] {
  return Array.from({ length: size }, () => ({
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

/** Two-draw-call instanced particles: velocity-aligned sparks/streaks + soft puffs. */
export class ParticleSystem {
  readonly root = new THREE.Group();
  private readonly track: Track | undefined;

  private readonly sparkMesh: THREE.InstancedMesh;
  private readonly sparkGeometry: THREE.BufferGeometry;
  private readonly sparkMaterial: THREE.MeshBasicMaterial;
  private readonly sparks: Particle[];

  private readonly puffMesh: THREE.InstancedMesh;
  private readonly puffGeometry: THREE.BufferGeometry;
  private readonly puffMaterial: THREE.MeshLambertMaterial;
  private readonly puffs: Particle[];

  private readonly seenBlasts = new Set<number>();
  private frameTick = 0;

  private readonly matrix = new THREE.Matrix4();
  private readonly position = new THREE.Vector3();
  private readonly quaternion = new THREE.Quaternion();
  private readonly scale = new THREE.Vector3();
  private readonly color = new THREE.Color();
  private readonly tempDir = new THREE.Vector3();

  constructor(track?: Track) {
    this.track = track;
    this.root.name = 'particles';

    this.sparkGeometry = new THREE.BoxGeometry(0.045, 0.045, 0.24);
    this.sparkMaterial = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.94,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.sparkMesh = new THREE.InstancedMesh(
      this.sparkGeometry,
      this.sparkMaterial,
      MAX_SPARKS,
    );
    this.sparkMesh.name = 'particles_sparks';
    this.sparkMesh.count = 0;
    this.sparkMesh.visible = false;
    this.sparkMesh.frustumCulled = false;
    this.sparkMesh.renderOrder = 2;
    this.root.add(this.sparkMesh);

    this.puffGeometry = new THREE.IcosahedronGeometry(0.24, 1);
    this.puffMaterial = new THREE.MeshLambertMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
    });
    this.puffMesh = new THREE.InstancedMesh(
      this.puffGeometry,
      this.puffMaterial,
      MAX_PUFFS,
    );
    this.puffMesh.name = 'particles_puffs';
    this.puffMesh.count = 0;
    this.puffMesh.visible = false;
    this.puffMesh.frustumCulled = false;
    this.puffMesh.renderOrder = 1;
    this.root.add(this.puffMesh);

    this.sparks = makePool(MAX_SPARKS);
    this.puffs = makePool(MAX_PUFFS);
  }

  private emit(
    pool: Particle[],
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
    for (let i = 0; i < pool.length; i += 1) {
      const p = pool[i];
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
    pool: Particle[],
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
        pool,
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

  private isInMilkSlick(progress: number, lateral: number): boolean {
    if (!this.track || this.track.slicks.length === 0) return false;
    const dist =
      ((progress % this.track.length) + this.track.length) % this.track.length;
    for (const slick of this.track.slicks) {
      const end = slick.distance + slick.length;
      if (
        dist >= slick.distance &&
        dist <= end &&
        Math.abs(lateral) <= slick.halfWidth + 0.35
      ) {
        return true;
      }
    }
    return false;
  }

  sync(prev: WorldSnapshot, curr: WorldSnapshot, dt: number): void {
    this.frameTick += 1;

    if (curr.race.countdownTicks === 0) {
      for (let i = 0; i < curr.cars.length; i += 1) {
        const car = curr.cars[i];
        const prevCar = prev.cars[i];
        if (!prevCar) continue;

        // Repair sparkles (also while held during 0-HP pit-stop repair)
        if (
          countBrokenParts(car.damageMask) <
          countBrokenParts(prevCar.damageMask)
        ) {
          this.burst(
            this.sparks,
            car.position.x,
            car.position.y + 0.85,
            car.position.z,
            14,
            7.2,
            4.8,
            1.05,
            0.36,
            REPAIR_A,
            REPAIR_B,
          );
        }

        if (car.isHeld) continue;

        // Daze star pop (and small dust puff on springy lego bounce)
        if (car.stunKind === 'daze' && prevCar.stunKind !== 'daze') {
          this.burst(
            this.sparks,
            car.position.x,
            car.position.y + 1.25,
            car.position.z,
            10,
            5.8,
            4.2,
            1.0,
            0.34,
            DAZE_A,
            DAZE_B,
          );
          if (!car.isGrounded || car.position.y > prevCar.position.y + 0.05) {
            this.burst(
              this.puffs,
              car.position.x,
              car.position.y + 0.25,
              car.position.z,
              6,
              4.2,
              2.8,
              1.1,
              0.38,
              DUST,
              DUST,
            );
          }
        }

        const backX = Math.sin(car.yaw);
        const backZ = Math.cos(car.yaw);
        const rightX = Math.cos(car.yaw);
        const rightZ = -Math.sin(car.yaw);

        // Drift sparks from both rear tires, tier-up pop burst, and low smoke wisps
        if (car.isDrifting && car.isGrounded && car.speed > 7) {
          if (car.driftLevel > prevCar.driftLevel) {
            const popA = car.driftLevel === 2 ? DRIFT_T2_A : DRIFT_T1_A;
            const popB = car.driftLevel === 2 ? DRIFT_T2_B : DRIFT_T1_B;
            this.burst(
              this.sparks,
              car.position.x + backX * 0.72,
              car.position.y + 0.24,
              car.position.z + backZ * 0.72,
              8,
              7.2,
              3.4,
              1.05,
              0.26,
              popA,
              popB,
            );
          }

          const seed = this.frameTick * 17 + i * 31;
          const isEven = ((this.frameTick + i) & 1) === 0;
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
            car.driftLevel === 2 ? 0.26 : car.driftLevel === 1 ? 0.22 : 0.18;

          const emitFromWheel = (side: number, salt: number) => {
            const hash = ((seed + salt * 13) % 10) / 10;
            const backSpeed = 4.5 + hash * 3.0;
            const fanOut = -car.steer * 3.2 + (hash - 0.5) * 2.2;
            const upSpeed = 1.8 + ((seed + salt * 7) % 10) * 0.16;
            this.emit(
              this.sparks,
              car.position.x + backX * 0.74 + rightX * side,
              car.position.y + 0.15,
              car.position.z + backZ * 0.74 + rightZ * side,
              backX * backSpeed + rightX * fanOut,
              upSpeed,
              backZ * backSpeed + rightZ * fanOut,
              sparkSize,
              sparkLife,
              sparkColor,
            );
          };

          if (car.driftLevel === 2) {
            emitFromWheel(-0.58, 1);
            emitFromWheel(0.58, 2);
          } else if (car.driftLevel === 1) {
            emitFromWheel(isEven ? -0.58 : 0.58, 1);
          } else if (isEven) {
            const wheelSide = ((this.frameTick + i) & 2) === 0 ? -0.58 : 0.58;
            emitFromWheel(wheelSide, 1);
          }

          const smokeInterval = car.driftLevel >= 1 ? 2 : 3;
          if ((this.frameTick + i) % smokeInterval === 0) {
            const smokeSide = ((this.frameTick + i) & 1) === 0 ? -0.56 : 0.56;
            const smokeColor =
              car.driftLevel === 2
                ? DRIFT_SMOKE_T2
                : car.driftLevel === 1
                  ? DRIFT_SMOKE_T1
                  : DRIFT_SMOKE_T0;
            const smokeSize =
              car.driftLevel === 2 ? 0.95 : car.driftLevel === 1 ? 0.84 : 0.72;
            const smokeLife =
              car.driftLevel === 2 ? 0.44 : car.driftLevel === 1 ? 0.39 : 0.34;
            this.emit(
              this.puffs,
              car.position.x + backX * 0.7 + rightX * smokeSide,
              car.position.y + 0.14,
              car.position.z + backZ * 0.7 + rightZ * smokeSide,
              backX * 2.2 - rightX * car.steer * 1.8,
              0.9 + (seed % 4) * 0.25,
              backZ * 2.2 - rightZ * car.steer * 1.8,
              smokeSize,
              smokeLife,
              smokeColor,
            );
          }
        }

        // Initial boost burst + lively alternating exhaust streaks
        if (!prevCar.isBoosting && car.isBoosting) {
          this.burst(
            this.sparks,
            car.position.x + backX * 0.9,
            car.position.y + 0.35,
            car.position.z + backZ * 0.9,
            10,
            7.5,
            3.2,
            1.0,
            0.26,
            BOOST_A,
            BOOST_B,
          );
        }
        if (car.isBoosting) {
          const isEven = ((this.frameTick + i) & 1) === 0;
          const side = isEven ? -0.34 : 0.34;
          const jitter =
            (((this.frameTick * 19 + i * 7) % 10) / 10 - 0.5) * 1.6;
          const speed = 8 + ((this.frameTick * 11 + i) % 4);
          this.emit(
            this.sparks,
            car.position.x + backX * 1.1 + rightX * side,
            car.position.y + 0.4 + jitter * 0.08,
            car.position.z + backZ * 1.1 + rightZ * side,
            backX * speed + rightX * jitter,
            0.3 + Math.abs(jitter) * 0.45,
            backZ * speed + rightZ * jitter,
            0.85,
            0.14,
            isEven ? BOOST_A : BOOST_B,
          );
          if ((this.frameTick + i) % 4 === 0) {
            this.emit(
              this.puffs,
              car.position.x + backX * 1.12,
              car.position.y + 0.32,
              car.position.z + backZ * 1.12,
              backX * 2.8,
              0.7,
              backZ * 2.8,
              0.8,
              0.28,
              DUST,
            );
          }
        }

        // Hard impact spark burst + puff
        if (car.impact > 7) {
          this.burst(
            this.sparks,
            car.position.x,
            car.position.y + 0.55,
            car.position.z,
            8,
            9.5,
            4.8,
            0.95,
            0.28,
            IMPACT_A,
            IMPACT_B,
          );
          this.burst(
            this.puffs,
            car.position.x,
            car.position.y + 0.4,
            car.position.z,
            3,
            3.5,
            2.2,
            1.1,
            0.4,
            DUST,
            DUST,
          );
        }

        // Jump landing dust puff
        if (!prevCar.isGrounded && car.isGrounded && car.speed > 9) {
          this.burst(
            this.puffs,
            car.position.x,
            car.position.y + 0.2,
            car.position.z,
            7,
            4.6,
            2.5,
            1.35,
            0.48,
            DUST,
            DUST,
          );
        }

        // Milk slick splash puffs
        if (
          car.isGrounded &&
          car.speed > 6 &&
          this.isInMilkSlick(car.progress, car.lateral)
        ) {
          const side = (this.frameTick + i) % 2 === 0 ? -0.58 : 0.58;
          this.emit(
            this.puffs,
            car.position.x + backX * 0.6 + rightX * side,
            car.position.y + 0.16,
            car.position.z + backZ * 0.6 + rightZ * side,
            backX * 2.2 + rightX * side * 2.6,
            2.2 + ((this.frameTick * 5) % 3) * 0.7,
            backZ * 2.2 + rightZ * side * 2.6,
            0.92,
            0.34,
            MILK,
          );
        }

        // Shield shatter
        if (
          prevCar.heldItem === 'shield' &&
          car.heldItem === null &&
          !car.isStunned
        ) {
          this.burst(
            this.sparks,
            car.position.x,
            car.position.y + 0.9,
            car.position.z,
            16,
            9.5,
            5.8,
            1.1,
            0.48,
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
          this.sparks,
          hazard.position.x,
          hazard.position.y + 0.6,
          hazard.position.z,
          22,
          15,
          9.5,
          1.3,
          0.5,
          BOMB_A,
          BOMB_B,
        );
        this.burst(
          this.puffs,
          hazard.position.x,
          hazard.position.y + 0.8,
          hazard.position.z,
          10,
          6.5,
          5.2,
          2.2,
          0.75,
          BOMB_A,
          SMOKE,
        );
      }
    }

    this.updateSparks(dt);
    this.updatePuffs(dt);
  }

  private updateSparks(dt: number): void {
    let active = 0;
    for (let i = 0; i < MAX_SPARKS; i += 1) {
      const p = this.sparks[i];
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
      const speed = Math.hypot(p.vx, p.vy, p.vz);
      if (speed > 0.01) {
        this.tempDir.set(p.vx / speed, p.vy / speed, p.vz / speed);
        this.quaternion.setFromUnitVectors(FORWARD_Z, this.tempDir);
      } else {
        this.quaternion.identity();
      }
      const w = p.size * (0.4 + 0.6 * ratio);
      const stretch =
        p.size * Math.min(1.7, 0.45 + speed * 0.055) * Math.min(1, ratio * 2.5);
      this.position.set(p.x, p.y, p.z);
      this.scale.set(w, w, stretch);
      this.matrix.compose(this.position, this.quaternion, this.scale);
      this.sparkMesh.setMatrixAt(active, this.matrix);
      this.color.setRGB(p.r, p.g, p.b);
      this.sparkMesh.setColorAt(active, this.color);
      active += 1;
    }

    this.sparkMesh.count = active;
    this.sparkMesh.visible = active > 0;
    if (active > 0) {
      this.sparkMesh.instanceMatrix.needsUpdate = true;
      if (this.sparkMesh.instanceColor) {
        this.sparkMesh.instanceColor.needsUpdate = true;
      }
    }
  }

  private updatePuffs(dt: number): void {
    const drag = Math.exp(-3.4 * dt);
    let active = 0;
    for (let i = 0; i < MAX_PUFFS; i += 1) {
      const p = this.puffs[i];
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      p.vx *= drag;
      p.vz *= drag;
      p.vy = p.vy * drag + PUFF_LIFT * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const ratio = p.life / p.maxLife;
      const s = p.size * Math.sin(ratio * Math.PI);
      this.position.set(p.x, p.y, p.z);
      this.quaternion.identity();
      this.scale.set(s, s, s);
      this.matrix.compose(this.position, this.quaternion, this.scale);
      this.puffMesh.setMatrixAt(active, this.matrix);
      this.color.setRGB(p.r, p.g, p.b);
      this.puffMesh.setColorAt(active, this.color);
      active += 1;
    }

    this.puffMesh.count = active;
    this.puffMesh.visible = active > 0;
    if (active > 0) {
      this.puffMesh.instanceMatrix.needsUpdate = true;
      if (this.puffMesh.instanceColor) {
        this.puffMesh.instanceColor.needsUpdate = true;
      }
    }
  }

  reset(): void {
    this.seenBlasts.clear();
    this.frameTick = 0;
    for (let i = 0; i < MAX_SPARKS; i += 1) {
      this.sparks[i].active = false;
    }
    for (let i = 0; i < MAX_PUFFS; i += 1) {
      this.puffs[i].active = false;
    }
    this.sparkMesh.count = 0;
    this.sparkMesh.visible = false;
    this.puffMesh.count = 0;
    this.puffMesh.visible = false;
  }

  dispose(): void {
    this.root.removeFromParent();
    this.sparkMesh.dispose();
    this.sparkGeometry.dispose();
    this.sparkMaterial.dispose();
    this.puffMesh.dispose();
    this.puffGeometry.dispose();
    this.puffMaterial.dispose();
  }
}
