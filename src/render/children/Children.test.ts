import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { lineUpRacers } from '../../sim/racers';
import { createTrack, offsetFromCentre, type Track } from '../../sim/track';
import { TRACKS } from '../../sim/tracks';
import {
  type CarSnapshot,
  WINDING_TICKS,
  type WorldSnapshot,
} from '../../sim/types';
import { createRoom } from '../rooms/createRoom';
import { createToyRig } from '../toys/createToyRig';
import {
  HOLDING_HAND,
  OPEN_HAND,
  PETTING_HAND,
  PINCHING_HAND,
  POINTING_HAND,
  RELEASE_HAND,
} from './Arm';
import { BOY, Child, GIRL, KNEELING, LYING, SITTING, STANDING } from './Child';
import { Children, type Lookout } from './Children';

// Textures are painted on a canvas, which Node does not have
vi.mock('../textures', async (importOriginal) => {
  const { Texture } = await import('three');
  const names = Object.keys(await importOriginal<object>());
  return Object.fromEntries(names.map((name) => [name, () => new Texture()]));
});

const POSTURES = {
  standing: STANDING,
  kneeling: KNEELING,
  sitting: SITTING,
  lying: LYING,
} as const;

/** Body bones: torso(0), head(1), eyes(2), brows(3), mouth(4), thighs/shins(5..8). */
const BODY_BONE_COUNT = 9;

function getCheckPoints(child: Child): { label: string; pos: THREE.Vector3 }[] {
  const bones = child.mesh.skeleton.bones;
  const points: { label: string; pos: THREE.Vector3 }[] = [];
  for (let b = 0; b < Math.min(BODY_BONE_COUNT, bones.length); b += 1) {
    points.push({
      label: `bone ${b}`,
      pos: new THREE.Vector3().setFromMatrixPosition(bones[b].matrixWorld),
    });
  }
  if (bones[1]) {
    points.push({
      label: 'head-center',
      pos: new THREE.Vector3(0, 4.35, 0).applyMatrix4(bones[1].matrixWorld),
    });
  }
  for (const idx of [6, 8]) {
    if (bones[idx]) {
      points.push({
        label: `shoe-${idx}`,
        pos: new THREE.Vector3(0, 0.8 - 7.9, -0.9).applyMatrix4(
          bones[idx].matrixWorld,
        ),
      });
    }
  }
  return points;
}

function nearestRoadClearance(
  track: Track,
  point: THREE.Vector3,
): { clearance: number; sampleY: number } | null {
  let best = Number.POSITIVE_INFINITY;
  let bestY = 0;
  for (const sample of track.samples) {
    if (!sample.hasRoad) continue;
    if (Math.abs(point.y - sample.y) >= 6) continue;
    const dist = Math.hypot(point.x - sample.x, point.z - sample.z);
    if (dist < best) {
      best = dist;
      bestY = sample.y;
    }
  }
  if (!Number.isFinite(best)) return null;
  return { clearance: best - track.roadHalfWidth, sampleY: bestY };
}

function makeStartSnapshot(track: Track, count: number): WorldSnapshot {
  const line = track.samples[0];
  const yaw = Math.atan2(-line.dirX, -line.dirZ);
  const cars: CarSnapshot[] = Array.from({ length: count }, (_, slot) => {
    const distance = 8 + slot * 2.6;
    const lateral = slot % 2 === 0 ? -2.3 : 2.3;
    const pt = offsetFromCentre(line, lateral);
    return {
      id: `car-${slot}`,
      position: {
        x: pt.x - line.dirX * distance,
        y: pt.y,
        z: pt.z - line.dirZ * distance,
      },
      yaw,
      up: { x: 0, y: 1, z: 0 },
      speed: 0,
      steer: 0,
      isDrifting: false,
      driftLevel: 0,
      isGrounded: true,
      isHeld: false,
      carryKind: 'none',
      isInvulnerable: false,
      impact: 0,
      damageMask: 0,
      hp: 60,
      maxHp: 60,
      heldItem: null,
      isBoosting: false,
      isStunned: false,
      stunKind: 'none',
      wear: 0,
      progress: -distance,
      lateral,
      place: slot + 1,
      lapTimesMs: [],
      isWrongWay: false,
    };
  });
  return {
    tick: 1,
    race: {
      totalLaps: track.laps,
      countdownTicks: Math.min(120, WINDING_TICKS - 1),
      timeMs: 0,
    },
    cars,
    pickups: [],
    hazards: [],
    movables: [],
  };
}

describe('Children', () => {
  it('supports articulated hand grips without NaN', () => {
    const child = new Child(BOY);
    const grips = [
      OPEN_HAND,
      HOLDING_HAND,
      PINCHING_HAND,
      RELEASE_HAND,
      POINTING_HAND,
      PETTING_HAND,
    ];
    for (const grip of grips) {
      child.left.bendFingers(grip);
      child.right.bendFingers(grip);
      child.left.solve();
      child.right.solve();
      child.mesh.updateMatrixWorld(true);
      for (const bone of child.mesh.skeleton.bones) {
        expect(Number.isFinite(bone.position.x)).toBe(true);
        expect(Number.isFinite(bone.position.y)).toBe(true);
        expect(Number.isFinite(bone.position.z)).toBe(true);
        expect(Number.isFinite(bone.quaternion.w)).toBe(true);
      }
    }
    child.dispose();
  });

  it.each(TRACKS)(
    'keeps start-grid children off the road and within reach on $name',
    (definition) => {
      const track = createTrack(definition);
      const room = createRoom(definition, track);
      const racers = lineUpRacers('tin-car');
      const rigs = racers.map(({ toy }) => createToyRig(toy));
      const children = new Children(
        track,
        rigs,
        room.lookouts,
        racers.length - 1,
        room.keepOut,
      );
      const snap = makeStartSnapshot(track, racers.length);
      rigs.forEach((rig, i) => {
        rig.syncFromSnapshot(snap.cars[i], snap.cars[i], 1, 1 / 60);
      });
      for (let step = 0; step < 30; step += 1) {
        children.update(snap, 1 / 60);
      }

      const internal = children as unknown as {
        watchers: {
          child: Child;
          arms: { shoulder: THREE.Vector3; wrist: THREE.Vector3 }[];
        }[];
        helpers: {
          child: Child;
          arm: { shoulder: THREE.Vector3; wrist: THREE.Vector3 };
        }[];
      };

      const violations: string[] = [];
      const checkChild = (label: string, child: Child) => {
        child.mesh.updateMatrixWorld(true);
        for (const { label: part, pos } of getCheckPoints(child)) {
          const hit = nearestRoadClearance(track, pos);
          if (hit && hit.clearance < 1.0) {
            violations.push(
              `${label} ${part} at (${pos.x.toFixed(1)}, ${pos.y.toFixed(1)}, ${pos.z.toFixed(1)}) clearance=${hit.clearance.toFixed(2)}`,
            );
          }
        }
      };

      internal.watchers.forEach(({ child, arms }, i) => {
        checkChild(`watcher-${i}`, child);
        for (const arm of arms) {
          expect(
            arm.shoulder.distanceTo(arm.wrist),
            `watcher-${i} arm reach`,
          ).toBeLessThan(14.95);
        }
      });
      internal.helpers.forEach(({ child, arm }, i) => {
        checkChild(`helper-${i}`, child);
        expect(
          arm.shoulder.distanceTo(arm.wrist),
          `helper-${i} arm reach`,
        ).toBeLessThan(14.95);
      });

      expect(violations).toEqual([]);

      children.dispose();
      for (const rig of rigs) rig.dispose();
      room.dispose();
    },
  );

  it.each(TRACKS)(
    'keeps all room lookouts off the road on $name',
    (definition) => {
      const track = createTrack(definition);
      const room = createRoom(definition, track);
      const child = new Child(BOY);
      const violations: string[] = [];

      room.lookouts.forEach((lookout: Lookout, idx: number) => {
        const { x, y = 0, z, faces, posture } = lookout;
        child.mesh.position.set(x, y, z);
        child.mesh.rotation.y = Math.atan2(x - faces[0], z - faces[1]);
        child.setPosture(POSTURES[posture]);
        child.mesh.updateMatrixWorld(true);

        for (const { label: part, pos } of getCheckPoints(child)) {
          const hit = nearestRoadClearance(track, pos);
          if (hit && hit.clearance < 1.0) {
            violations.push(
              `lookout-${idx} (${x}, ${y}, ${z}) ${posture} ${part} at (${pos.x.toFixed(1)}, ${pos.y.toFixed(1)}, ${pos.z.toFixed(1)}) clearance=${hit.clearance.toFixed(2)}`,
            );
          }
        }
      });

      expect(violations).toEqual([]);

      child.dispose();
      room.dispose();
    },
  );

  it('gives boy and girl asynchronous motion and blinking', () => {
    const boy = new Child(BOY);
    const girl = new Child(GIRL);
    expect(boy.phase).not.toBeCloseTo(girl.phase, 2);

    const target = new THREE.Vector3(0, 12, -20);
    let sawDiff = false;
    for (let i = 0; i < 60; i += 1) {
      boy.watch(target, 1 / 60);
      girl.watch(target, 1 / 60);
      const bHead = boy.mesh.skeleton.bones[1].quaternion.z;
      const gHead = girl.mesh.skeleton.bones[1].quaternion.z;
      if (Math.abs(bHead - gHead) > 0.01) {
        sawDiff = true;
        break;
      }
    }
    expect(sawDiff).toBe(true);
    boy.dispose();
    girl.dispose();
  });

  it('presents one child at a time in the menu (girl for P1, boy for P2)', () => {
    const track = createTrack(TRACKS[0]);
    const room = createRoom(TRACKS[0], track);
    const racers = lineUpRacers('tin-car', 'duck');
    const rigs = racers.map(({ toy }) => createToyRig(toy));
    const children = new Children(
      track,
      rigs,
      room.lookouts,
      [racers.length - 2, racers.length - 1],
      room.keepOut,
    );
    const snap = makeStartSnapshot(track, racers.length);
    const internal = children as unknown as {
      watchers: { child: Child }[];
    };
    const [boy, girl] = internal.watchers.map((w) => w.child);

    children.present(snap.cars[0], 1 / 60, racers.length - 1, 1);
    expect(girl.mesh.visible).toBe(true);
    expect(boy.mesh.visible).toBe(false);

    // Switch to player 2: toy dips down and swaps to the boy alone
    for (let i = 0; i < 50; i += 1) {
      children.present(snap.cars[0], 1 / 60, racers.length - 2, 2);
    }
    expect(boy.mesh.visible).toBe(true);
    expect(girl.mesh.visible).toBe(false);

    children.dispose();
    for (const rig of rigs) rig.dispose();
    room.dispose();
  });
});
