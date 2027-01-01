import { describe, expect, it } from 'vitest';
import type { WorldSnapshot } from '../sim/types';
import {
  decodeInput,
  decodeSnapshot,
  encodeInput,
  encodeSnapshot,
  extractMovableLayout,
  extractPickupLayout,
  interpolateSnapshots,
  sanitizeNickname,
} from './protocol';

function sampleSnapshot(): WorldSnapshot {
  return {
    tick: 42,
    race: { totalLaps: 3, countdownTicks: 0, timeMs: 12345.6 },
    cars: [
      {
        id: 'p-host',
        position: { x: 1.234, y: 0.751, z: -8.999 },
        yaw: 1.2345,
        up: { x: 0, y: 1, z: 0 },
        speed: 18.456,
        steer: -0.5,
        isGrounded: true,
        isHeld: false,
        carryKind: 'none',
        isInvulnerable: false,
        impact: 3.12,
        damageMask: 0b0101,
        hp: 75,
        maxHp: 100,
        heldItem: 'bomb',
        heldItemCharges: 1,
        isBoosting: true,
        isStunned: false,
        stunKind: 'none',
        wear: 0.35,
        progress: 120.5,
        lateral: -1.4,
        place: 1,
        lapTimesMs: [28412],
        isWrongWay: false,
      },
    ],
    pickups: [
      {
        id: 1,
        kind: 'item-box',
        position: { x: 0, y: 1, z: -10 },
        active: true,
      },
      {
        id: 2,
        kind: 'screw',
        position: { x: 2, y: 0.5, z: -20 },
        active: false,
      },
    ],
    hazards: [
      {
        id: 7,
        kind: 'lego',
        position: { x: 3.5, y: 0.2, z: -5.2 },
        yaw: 0.8,
      },
    ],
    movables: [
      {
        index: 0,
        kind: 'slipper',
        position: { x: 1, y: 0, z: -15 },
        yaw: 0.25,
        distance: 15,
        lateral: 1,
        halfWidth: 1.2,
        halfDepth: 2.1,
      },
    ],
  };
}

describe('network protocol', () => {
  it('sanitizes nicknames cleanly', () => {
    expect(sanitizeNickname('  Pepa\u0007   Závodník  ')).toBe('Pepa Závodník');
    expect(sanitizeNickname('   ')).toBe('Závodník');
    expect(sanitizeNickname('ABCDEFGHIJKLMNOPQRST')).toHaveLength(16);
  });

  it('round-trips player inputs', () => {
    const encoded = encodeInput({
      tick: 99,
      throttle: 1,
      steer: -0.75,
      useItem: false,
      reset: true,
    });
    expect(decodeInput(encoded)).toEqual({
      tick: 99,
      throttle: 1,
      steer: -0.75,
      useItem: false,
      reset: true,
    });
    const encodedNoReset = encodeInput({
      tick: 100,
      throttle: 0,
      steer: 0,
      useItem: true,
    });
    expect(decodeInput(encodedNoReset)).toEqual({
      tick: 100,
      throttle: 0,
      steer: 0,
      useItem: true,
      reset: false,
    });
    expect(decodeInput('not json')).toBeNull();
  });

  it('round-trips world snapshots with compact layouts', () => {
    const original = sampleSnapshot();
    const pickupLayout = extractPickupLayout(original.pickups);
    const movableLayout = extractMovableLayout(original.movables);
    const decoded = decodeSnapshot(
      encodeSnapshot(original),
      original.cars.map((c) => c.id),
      pickupLayout,
      movableLayout,
    );
    expect(decoded).not.toBeNull();
    expect(decoded?.tick).toBe(42);
    expect(decoded?.race.timeMs).toBe(12346);
    expect(decoded?.cars[0].id).toBe('p-host');
    expect(decoded?.cars[0].heldItem).toBe('bomb');
    expect(decoded?.cars[0].isBoosting).toBe(true);
    expect(decoded?.cars[0].isHeld).toBe(false);
    expect(decoded?.cars[0].carryKind).toBe('none');
    expect(decoded?.cars[0].isInvulnerable).toBe(false);
    expect(decoded?.cars[0].isStunned).toBe(false);
    expect(decoded?.cars[0].stunKind).toBe('none');
    expect(decoded?.cars[0].damageMask).toBe(0b0101);
    expect(decoded?.cars[0].lapTimesMs).toEqual([28412]);
    expect(decoded?.pickups.map((p) => p.active)).toEqual([true, false]);
    expect(decoded?.hazards[0].kind).toBe('lego');
    expect(decoded?.movables[0].kind).toBe('slipper');
    expect(decoded?.movables[0].halfWidth).toBe(1.2);

    const special = sampleSnapshot();
    special.cars = [
      {
        ...special.cars[0],
        heldItem: 'hammer',
        heldItemCharges: 3,
        isStunned: true,
        stunKind: 'squash',
        isHeld: true,
        carryKind: 'repair',
        isInvulnerable: true,
      },
    ];
    special.hazards = [
      { id: 10, kind: 'bubble', position: { x: 1, y: 1, z: 1 }, yaw: 0 },
      { id: 11, kind: 'glue', position: { x: 2, y: 0, z: 2 }, yaw: 0 },
    ];
    const decodedSpecial = decodeSnapshot(
      encodeSnapshot(special),
      special.cars.map((c) => c.id),
      pickupLayout,
      movableLayout,
    );
    expect(decodedSpecial?.cars[0].heldItem).toBe('hammer');
    expect(decodedSpecial?.cars[0].heldItemCharges).toBe(3);
    expect(decodedSpecial?.cars[0].isStunned).toBe(true);
    expect(decodedSpecial?.cars[0].stunKind).toBe('squash');
    expect(decodedSpecial?.cars[0].isHeld).toBe(true);
    expect(decodedSpecial?.cars[0].carryKind).toBe('repair');
    expect(decodedSpecial?.cars[0].isInvulnerable).toBe(true);
    expect(decodedSpecial?.hazards.map((h) => h.kind)).toEqual([
      'bubble',
      'glue',
    ]);
  });

  it('interpolates snapshots smoothly and skips teleport smears', () => {
    const a = sampleSnapshot();
    const b = sampleSnapshot();
    b.tick = 45;
    b.cars = [{ ...b.cars[0], position: { x: 5.234, y: 0.751, z: -8.999 } }];
    const mid = interpolateSnapshots(a, b, 0.5);
    expect(mid.tick).toBe(44);
    expect(mid.cars[0].position.x).toBeCloseTo(3.234, 2);

    const teleported = sampleSnapshot();
    teleported.cars = [
      { ...teleported.cars[0], position: { x: 40, y: 0, z: 0 } },
    ];
    expect(interpolateSnapshots(a, teleported, 0.5).cars[0].position.x).toBe(
      40,
    );
  });
});
