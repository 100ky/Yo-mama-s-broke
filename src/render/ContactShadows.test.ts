import type * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createTrack } from '../sim/track';
import { LIVING_ROOM_TRACK } from '../sim/tracks';
import type { CarSnapshot, WorldSnapshot } from '../sim/types';
import { ContactShadows } from './ContactShadows';

const track = createTrack(LIVING_ROOM_TRACK);

function makeCar(overrides: Partial<CarSnapshot> = {}): CarSnapshot {
  const sample = track.samples[0];
  return {
    id: 'p1',
    position: { x: sample.x, y: sample.y, z: sample.z },
    yaw: 0,
    up: { x: 0, y: 1, z: 0 },
    speed: 10,
    steer: 0,
    isDrifting: false,
    driftLevel: 0,
    isGrounded: true,
    isHeld: false,
    carryKind: 'none',
    isInvulnerable: false,
    progress: 0,
    lateral: 0,
    place: 1,
    lapTimesMs: [],
    isWrongWay: false,
    impact: 0,
    damageMask: 0,
    hp: 100,
    maxHp: 100,
    wear: 0,
    heldItem: null,
    isBoosting: false,
    isStunned: false,
    stunKind: 'none',
    ...overrides,
  };
}

function makeSnapshot(cars: CarSnapshot[]): WorldSnapshot {
  return {
    tick: 1,
    race: { countdownTicks: 0, timeMs: 1000, totalLaps: 3 },
    cars,
    pickups: [],
    hazards: [],
    movables: [],
  };
}

describe('ContactShadows', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('grounds shadows on road, hides held cars, fades on jumps, and hides over gaps', () => {
    vi.stubGlobal('document', {
      createElement: () => ({ getContext: () => null }),
    });

    const shadows = new ContactShadows(2);
    const [m0, m1] = shadows.root.children as THREE.Mesh[];
    const mat0 = m0.material as THREE.MeshBasicMaterial;

    // Grounded & held
    const grounded = makeCar({ isGrounded: true, isHeld: false });
    const held = makeCar({ id: 'p2', isGrounded: false, isHeld: true });
    shadows.sync(
      makeSnapshot([grounded, held]),
      makeSnapshot([grounded, held]),
      1,
      track,
    );
    expect(m0.visible).toBe(true);
    expect(m0.position.y).toBeCloseTo(track.samples[0].y + 0.035);
    expect(m1.visible).toBe(false);
    const groundOpacity = mat0.opacity;

    // Jumping above road fades and enlarges shadow
    const sample = track.samples[0];
    const jumping = makeCar({
      isGrounded: false,
      position: { x: sample.x, y: sample.y + 2, z: sample.z },
    });
    shadows.sync(
      makeSnapshot([jumping, held]),
      makeSnapshot([jumping, held]),
      1,
      track,
    );
    expect(m0.visible).toBe(true);
    expect(mat0.opacity).toBeLessThan(groundOpacity);
    expect(m0.scale.x).toBeGreaterThan(1);

    // Too high hides shadow
    const veryHigh = makeCar({
      isGrounded: false,
      position: { x: sample.x, y: sample.y + 8, z: sample.z },
    });
    shadows.sync(
      makeSnapshot([veryHigh, held]),
      makeSnapshot([veryHigh, held]),
      1,
      track,
    );
    expect(m0.visible).toBe(false);

    // Reset hides all shadows cleanly
    shadows.sync(
      makeSnapshot([grounded, held]),
      makeSnapshot([grounded, held]),
      1,
      track,
    );
    expect(m0.visible).toBe(true);
    shadows.reset();
    expect(m0.visible).toBe(false);
    expect(m1.visible).toBe(false);

    shadows.dispose();
  });

  it('hides shadows over an open jump gap without road', () => {
    vi.stubGlobal('document', {
      createElement: () => ({ getContext: () => null }),
    });
    const gapTrack = {
      ...track,
      samples: track.samples.map((sample, idx) =>
        idx === 0 ? { ...sample, hasRoad: false } : sample,
      ),
    };
    const shadows = new ContactShadows(1);
    const [m0] = shadows.root.children as THREE.Mesh[];
    const overGap = makeCar({ isGrounded: false, progress: 0 });
    shadows.sync(makeSnapshot([overGap]), makeSnapshot([overGap]), 1, gapTrack);
    expect(m0.visible).toBe(false);
    shadows.dispose();
  });
});
