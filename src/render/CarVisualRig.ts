import * as THREE from 'three';
import {
  DEFAULT_PAINT,
  getPaintFinish,
  type PaintFinishId,
} from '../sim/cosmetics';
import type { CarSnapshot, Vec3 } from '../sim/types';
import type { UpgradeLevels } from '../sim/upgrades';
import type { DebrisSystem } from './DebrisSystem';
import { SceneryBatch } from './SceneryBatch';
import { disposeTexture } from './textures';
import { buildLights, type Lamp } from './toys/lights';
import { addWindUpKey } from './toys/shapes';
import {
  buildUpgradeVisualGeometry,
  DEFAULT_UPGRADE_ANCHORS,
  type UpgradeAnchors,
} from './toys/upgradeVisuals';

function lerpAngle(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

/** How far the wind-up key turns while the toy drives one metre [rad]. */
const KEY_TURN = 0.35;
/** Toys nearer than this to the camera let the view through [m]. */
const GHOST_DISTANCE = 3.6;
const SOLID_DISTANCE = 5.4;
const GHOST_OPACITY = 0.2;
/** Farther from the camera nobody would notice the shadow of a toy [m]. */
const SHADOW_DISTANCE = 64;
const DAZE_STAR_COUNT = 4;
const DAZE_RING_RADIUS = 0.82;

function createDazeRingGeometry(): THREE.BufferGeometry {
  const batch = new SceneryBatch();
  const gold = new THREE.Color(0xfacc15);
  const bright = new THREE.Color(0xfef08a);
  for (let i = 0; i < DAZE_STAR_COUNT; i += 1) {
    const angle = (i / DAZE_STAR_COUNT) * Math.PI * 2;
    const x = Math.cos(angle) * DAZE_RING_RADIUS;
    const z = Math.sin(angle) * DAZE_RING_RADIUS;
    const tint = i % 2 === 0 ? gold : bright;
    // Two crossed thin diamonds form a lightweight 4-point star
    batch.addGeometry(
      new THREE.OctahedronGeometry(0.18, 0)
        .scale(1.5, 0.35, 0.45)
        .rotateY(angle)
        .translate(x, 0, z),
      tint,
    );
    batch.addGeometry(
      new THREE.OctahedronGeometry(0.18, 0)
        .scale(0.45, 0.35, 1.5)
        .rotateY(angle)
        .translate(x, 0, z),
      tint,
    );
  }
  return batch.build();
}

/**
 * Racing toy that follows one simulated car. Subclasses put the parts together
 * and move them. All nodes keep uniform (1, 1, 1) scale, so scene.attach() works
 * cleanly for future debris detachment.
 */
export abstract class CarVisualRig {
  /** Wind-up key (only on toys with a spring key), or null. */
  abstract readonly key: THREE.Object3D | null;
  /** Where a child's hand reaches during the 3-2-1 start countdown. */
  abstract readonly starter: THREE.Object3D;
  /** How the toy gets started on the grid. */
  abstract readonly starterKind: 'key' | 'switch' | 'steam' | 'pet';
  /** Where a hand that carries the toy has its palm [m above the ground]. */
  abstract readonly gripHeight: number;
  readonly root = new THREE.Group();
  /** Unit vectors of the drawn pose: out of the bonnet and out of the roof. */
  readonly forward = new THREE.Vector3(0, 0, -1);
  readonly up = new THREE.Vector3(0, 1, 0);
  yaw = 0;
  /** Extra turn of the key while a hand winds the toy up [rad]. */
  windUp = 0;
  /** Leans in bends; wheels belong directly to the root. */
  protected readonly bodyTilt = new THREE.Group();
  /** Places for the upgrades, or null when they are not to be seen. */
  protected readonly upgradeAnchors: UpgradeAnchors | null =
    DEFAULT_UPGRADE_ANCHORS;
  private readonly detachableParts: THREE.Mesh[] = [];
  private readonly casters: THREE.Mesh[] = [];
  private upgradeMesh: THREE.Mesh | null = null;
  private lastUpgradeKey = '0,0,0';
  private lastPaintId: PaintFinishId = DEFAULT_PAINT;
  private lastDamageMask = 0;
  private rattleTime = 0;
  private isInvulnerable = false;
  private readonly debrisVelocity: Vec3 = { x: 0, y: 0, z: 0 };
  private readonly material: THREE.MeshStandardMaterial;
  private readonly baseMetalness: number;
  private readonly baseRoughness: number;
  private lights: THREE.Mesh | null = null;
  /** 0 when the lamps are off, 1 when they shine fully. */
  private glow = 0;
  private readonly lightMaterial = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    depthWrite: false,
    // The haze would add its colour to the light
    fog: false,
  });
  private readonly shieldMaterial = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
    fog: false,
  });
  private readonly shieldBubble: THREE.Mesh;
  private readonly dazeRing: THREE.Mesh;
  private readonly dazeMaterial = new THREE.MeshBasicMaterial({
    vertexColors: true,
    fog: false,
  });
  private readonly bubbleTrap: THREE.Mesh;
  private readonly bubbleTrapMaterial = new THREE.MeshPhongMaterial({
    color: 0xa5f3fc,
    emissive: 0xc4b5fd,
    emissiveIntensity: 0.25,
    shininess: 110,
    transparent: true,
    opacity: 0.36,
    depthWrite: false,
  });
  private readonly hammerReticle: THREE.Mesh;
  private readonly hammerReticleMaterial = new THREE.MeshBasicMaterial({
    color: 0xf43f5e,
    transparent: true,
    opacity: 0.9,
    side: THREE.DoubleSide,
    depthWrite: false,
    fog: false,
  });
  private readonly ownedGeometries: THREE.BufferGeometry[] = [];
  private readonly nextUp = new THREE.Vector3();
  private readonly right = new THREE.Vector3();
  private readonly back = new THREE.Vector3();
  private readonly basis = new THREE.Matrix4();

  /** All parts share the material; the rig disposes it with its texture. */
  constructor(material: THREE.MeshStandardMaterial) {
    this.material = material;
    this.baseMetalness = material.metalness;
    this.baseRoughness = material.roughness;
    // From the start, because a change would compile another shader in a race
    this.material.transparent = true;
    this.root.name = 'car_root';
    this.bodyTilt.name = 'car_body_tilt';
    this.root.add(this.bodyTilt);
    const shieldGeometry = new THREE.SphereGeometry(
      1.55,
      16,
      10,
      0,
      Math.PI * 2,
      0,
      Math.PI * 0.5,
    ).translate(0, 0.05, 0);
    this.shieldBubble = new THREE.Mesh(shieldGeometry, this.shieldMaterial);
    this.shieldBubble.name = 'shield_bubble';
    this.shieldBubble.renderOrder = 2;
    this.shieldBubble.visible = false;
    this.bodyTilt.add(this.shieldBubble);
    this.dazeRing = new THREE.Mesh(createDazeRingGeometry(), this.dazeMaterial);
    this.dazeRing.name = 'daze_ring';
    this.dazeRing.renderOrder = 3;
    this.dazeRing.visible = false;
    this.root.add(this.dazeRing);
    this.bubbleTrap = new THREE.Mesh(
      new THREE.SphereGeometry(1.65, 16, 12).translate(0, 1.65, 0),
      this.bubbleTrapMaterial,
    );
    this.bubbleTrap.name = 'bubble_trap';
    this.bubbleTrap.renderOrder = 3;
    this.bubbleTrap.visible = false;
    this.bodyTilt.add(this.bubbleTrap);
    this.hammerReticle = new THREE.Mesh(
      new THREE.RingGeometry(0.9, 1.18, 24).rotateX(-Math.PI / 2),
      this.hammerReticleMaterial,
    );
    this.hammerReticle.name = 'hammer_reticle';
    this.hammerReticle.renderOrder = 4;
    this.hammerReticle.visible = false;
    this.root.add(this.hammerReticle);
  }

  /** Registers a mesh as detachable (bits 0..3 of CarSnapshot.damageMask). */
  protected registerDetachable(mesh: THREE.Mesh): void {
    this.detachableParts.push(mesh);
  }

  /** Shows a pulsing lock-on ring above a rival in hammer range. */
  setHammerTargeted(targeted: boolean): void {
    this.hammerReticle.visible = targeted;
    if (targeted) {
      this.hammerReticle.position.y = this.gripHeight + 0.55;
      const pulse = 1 + Math.sin(this.rattleTime * 14) * 0.14;
      this.hammerReticle.scale.setScalar(pulse);
    }
  }

  /** Restores all detached parts (used when restarting or showing in menu). */
  resetDamage(): void {
    this.lastDamageMask = 0;
    this.isInvulnerable = false;
    this.shieldBubble.visible = false;
    this.dazeRing.visible = false;
    this.bubbleTrap.visible = false;
    this.hammerReticle.visible = false;
    this.bodyTilt.scale.set(1, 1, 1);
    this.bodyTilt.position.y = 0;
    for (const part of this.detachableParts) {
      part.visible = true;
    }
  }

  /** Tints the shared toy material without adding any extra draw calls. */
  applyPaint(paintId: PaintFinishId): void {
    if (paintId === this.lastPaintId) return;
    this.lastPaintId = paintId;
    if (!this.upgradeAnchors) return;
    const finish = getPaintFinish(paintId);
    this.material.color.setHex(finish.tint);
    this.material.metalness = Math.min(
      0.85,
      this.baseMetalness + finish.metalnessBonus,
    );
    this.material.roughness = Math.max(
      0.12,
      this.baseRoughness * finish.roughnessScale,
    );
  }

  /** Attaches batched 3D upgrade visuals matching the racer's current levels. */
  applyUpgrades(levels: UpgradeLevels): void {
    const key = `${levels.sturdy},${levels.spring},${levels.wheels}`;
    if (key === this.lastUpgradeKey) return;
    this.lastUpgradeKey = key;
    if (this.upgradeMesh) {
      this.upgradeMesh.removeFromParent();
      this.upgradeMesh.geometry.dispose();
      this.upgradeMesh = null;
    }
    if (!this.upgradeAnchors) return;
    const geometry = buildUpgradeVisualGeometry(levels, this.upgradeAnchors);
    if (!geometry) return;
    const mesh = new THREE.Mesh(geometry, this.material);
    mesh.name = 'upgrades_kit';
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    this.bodyTilt.add(mesh);
    this.upgradeMesh = mesh;
  }

  /** Moves the parts; `driven` is the distance from the start line [m]. */
  protected abstract animate(
    driven: number,
    car: CarSnapshot,
    dt: number,
  ): void;

  protected buildGeometry(
    fill: (batch: SceneryBatch) => void,
  ): THREE.BufferGeometry {
    const batch = new SceneryBatch();
    fill(batch);
    const geometry = batch.build();
    this.ownedGeometries.push(geometry);
    return geometry;
  }

  /** Small parts in the shadow of the body do not have to cast their own. */
  protected addPart(
    name: string,
    geometry: THREE.BufferGeometry,
    parent: THREE.Object3D,
    x: number,
    y: number,
    z: number,
    castShadow = true,
  ): THREE.Mesh {
    const part = new THREE.Mesh(geometry, this.material);
    part.name = name;
    part.position.set(x, y, z);
    part.castShadow = castShadow;
    if (castShadow) this.casters.push(part);
    part.receiveShadow = true;
    parent.add(part);
    return part;
  }

  /** Makes the lamps shine; their places are relative to the parent. */
  protected addLights(parent: THREE.Object3D, lamps: readonly Lamp[]): void {
    const roadY = parent === this.bodyTilt ? 0 : -parent.position.y;
    const geometry = buildLights(lamps, roadY);
    this.ownedGeometries.push(geometry);
    const lights = new THREE.Mesh(geometry, this.lightMaterial);
    lights.name = 'lights';
    lights.renderOrder = 1;
    lights.visible = false;
    parent.add(lights);
    this.lights = lights;
  }

  protected createKey(
    parent: THREE.Object3D,
    x: number,
    y: number,
    z: number,
  ): THREE.Mesh {
    const geometry = this.buildGeometry(addWindUpKey);
    return this.addPart('key', geometry, parent, x, y, z, false);
  }

  syncFromSnapshot(
    prev: CarSnapshot,
    curr: CarSnapshot,
    alpha: number,
    dt: number,
    debris?: DebrisSystem,
  ): void {
    const x = prev.position.x + (curr.position.x - prev.position.x) * alpha;
    const y = prev.position.y + (curr.position.y - prev.position.y) * alpha;
    const z = prev.position.z + (curr.position.z - prev.position.z) * alpha;

    this.root.position.set(x, y, z);

    this.yaw = lerpAngle(prev.yaw, curr.yaw, alpha);
    this.up.copy(prev.up).lerp(this.nextUp.copy(curr.up), alpha).normalize();
    this.turnRoot();

    this.rattleTime += dt;
    this.isInvulnerable = curr.isInvulnerable && !curr.isHeld;
    const isDazed = curr.stunKind === 'daze' && !curr.isHeld;
    const rattle =
      curr.damageMask !== 0 && curr.speed > 3
        ? Math.sin(this.rattleTime * 34) * 0.055
        : 0;
    const dazeWobble = isDazed ? Math.sin(this.rattleTime * 22) * 0.14 : 0;
    const targetRoll = curr.steer * 0.08 + rattle + dazeWobble;
    this.bodyTilt.rotation.z +=
      (targetRoll - this.bodyTilt.rotation.z) * (1 - Math.exp(-12 * dt));

    this.dazeRing.visible = isDazed;
    if (isDazed) {
      this.dazeRing.position.y =
        this.gripHeight + 0.55 + Math.sin(this.rattleTime * 11) * 0.08;
      this.dazeRing.rotation.y += dt * 7.5;
    }

    const isSquashed = curr.stunKind === 'squash' && !curr.isHeld;
    const isBubbled = curr.stunKind === 'bubble' && !curr.isHeld;
    const scaleFollow = 1 - Math.exp(-14 * dt);
    const tx = isSquashed ? 1.28 : 1;
    const ty = isSquashed ? 0.34 : 1;
    const tz = isSquashed ? 1.24 : 1;
    this.bodyTilt.scale.set(
      this.bodyTilt.scale.x + (tx - this.bodyTilt.scale.x) * scaleFollow,
      this.bodyTilt.scale.y + (ty - this.bodyTilt.scale.y) * scaleFollow,
      this.bodyTilt.scale.z + (tz - this.bodyTilt.scale.z) * scaleFollow,
    );
    const targetLift = isBubbled
      ? 0.85 + Math.sin(this.rattleTime * 6) * 0.14
      : 0;
    this.bodyTilt.position.y +=
      (targetLift - this.bodyTilt.position.y) * scaleFollow;
    this.bubbleTrap.visible = isBubbled;
    if (isBubbled) {
      this.bubbleTrap.position.y = -0.85;
    }

    if (curr.damageMask !== this.lastDamageMask) {
      this.debrisVelocity.x = -Math.sin(this.yaw) * curr.speed;
      this.debrisVelocity.y = 0;
      this.debrisVelocity.z = -Math.cos(this.yaw) * curr.speed;
      for (let bit = 0; bit < this.detachableParts.length; bit += 1) {
        const flag = 1 << bit;
        const isMissing = (curr.damageMask & flag) !== 0;
        const wasMissing = (this.lastDamageMask & flag) !== 0;
        const part = this.detachableParts[bit];
        if (isMissing && !wasMissing && debris) {
          debris.spawn(part, this.debrisVelocity, curr.position.y);
        }
        part.visible = !isMissing;
      }
      this.lastDamageMask = curr.damageMask;
    }

    const driven = prev.progress + (curr.progress - prev.progress) * alpha;
    const hasShield = curr.heldItem === 'shield' && !curr.isHeld;
    this.shieldBubble.visible = hasShield;
    if (hasShield) {
      this.shieldMaterial.opacity =
        0.18 + 0.08 * Math.sin(this.rattleTime * 5.5);
    }
    this.run(driven, curr, dt);
  }

  /** Stands level somewhere off the road and runs on the spot, for the menu. */
  show(
    position: THREE.Vector3,
    yaw: number,
    driven: number,
    car: CarSnapshot,
    dt = 1 / 60,
  ): void {
    this.resetDamage();
    this.shine(0);
    this.root.position.copy(position);
    this.yaw = yaw;
    this.up.set(0, 1, 0);
    this.turnRoot();
    this.bodyTilt.rotation.z = 0;
    this.run(driven, car, dt);
  }

  /** Lamps come on as it gets dark around the toy; 0 is daylight, 1 darkness. */
  shine(darkness: number): void {
    this.glow = THREE.MathUtils.smoothstep(darkness, 0.2, 0.7);
    if (this.lights) this.lights.visible = this.glow > 0;
  }

  private turnRoot(): void {
    this.forward
      .set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw))
      .projectOnPlane(this.up)
      .normalize();
    this.right.crossVectors(this.forward, this.up).normalize();
    this.back.copy(this.forward).negate();
    this.basis.makeBasis(this.right, this.up, this.back);
    this.root.quaternion.setFromRotationMatrix(this.basis);
  }

  private run(driven: number, car: CarSnapshot, dt: number): void {
    if (this.key) {
      this.key.rotation.z = this.windUp - driven * KEY_TURN;
    }
    this.animate(driven, car, dt);
  }

  /**
   * Becomes a ghost right in front of the camera, so that it hides nothing, and
   * loses its shadow in the distance.
   */
  adaptToCamera(camera: THREE.Vector3): void {
    const distance = camera.distanceTo(this.root.position);
    for (const caster of this.casters) {
      caster.castShadow = distance < SHADOW_DISTANCE;
    }
    this.material.opacity = THREE.MathUtils.lerp(
      GHOST_OPACITY,
      1,
      THREE.MathUtils.smoothstep(distance, GHOST_DISTANCE, SOLID_DISTANCE),
    );
    if (this.isInvulnerable) {
      this.material.opacity *= 0.55 + 0.45 * Math.sin(this.rattleTime * 28);
    }
    this.lightMaterial.opacity = this.material.opacity * this.glow;
  }

  dispose(): void {
    if (this.upgradeMesh) {
      this.upgradeMesh.removeFromParent();
      this.upgradeMesh.geometry.dispose();
      this.upgradeMesh = null;
    }
    for (const geometry of this.ownedGeometries) {
      geometry.dispose();
    }
    if (this.material.map) disposeTexture(this.material.map);
    this.material.dispose();
    this.lightMaterial.dispose();
    this.shieldBubble.geometry.dispose();
    this.shieldMaterial.dispose();
    this.dazeRing.geometry.dispose();
    this.dazeMaterial.dispose();
    this.bubbleTrap.geometry.dispose();
    this.bubbleTrapMaterial.dispose();
    this.hammerReticle.geometry.dispose();
    this.hammerReticleMaterial.dispose();
  }
}
