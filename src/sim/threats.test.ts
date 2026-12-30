import { describe, expect, it } from 'vitest';
import { hasIncomingMarbleThreat } from './threats';
import type { HazardSnapshot } from './types';

const CAR = {
  position: { x: 0, y: 0, z: 0 },
  yaw: 0, // facing -Z
  isHeld: false,
};

const marble = (
  id: number,
  x: number,
  y: number,
  z: number,
  yaw = 0,
): HazardSnapshot => ({
  id,
  kind: 'homing-marble',
  position: { x, y, z },
  yaw,
});

describe('hasIncomingMarbleThreat', () => {
  it('warns when a homing marble approaches from behind', () => {
    expect(hasIncomingMarbleThreat(CAR, [marble(1, 0, 0, 20, 0)])).toBe(true);
  });

  it('ignores marbles ahead of the car', () => {
    expect(hasIncomingMarbleThreat(CAR, [marble(1, 0, 0, -20, 0)])).toBe(false);
    expect(hasIncomingMarbleThreat(CAR, [marble(1, 0, 0, -10, Math.PI)])).toBe(
      false,
    );
  });

  it('ignores marbles heading away from the car', () => {
    expect(hasIncomingMarbleThreat(CAR, [marble(1, 0, 0, 20, Math.PI)])).toBe(
      false,
    );
  });

  it('ignores marbles beyond warning distance or on another floor', () => {
    expect(hasIncomingMarbleThreat(CAR, [marble(1, 0, 0, 46, 0)])).toBe(false);
    expect(hasIncomingMarbleThreat(CAR, [marble(1, 0, 8, 15, 0)])).toBe(false);
  });

  it('ignores non-marble hazards and held cars', () => {
    const others: HazardSnapshot[] = [
      { id: 1, kind: 'lego', position: { x: 0, y: 0, z: 10 }, yaw: 0 },
      { id: 2, kind: 'bomb-blast', position: { x: 0, y: 0, z: 10 }, yaw: 0 },
    ];
    expect(hasIncomingMarbleThreat(CAR, others)).toBe(false);
    expect(
      hasIncomingMarbleThreat({ ...CAR, isHeld: true }, [
        marble(3, 0, 0, 10, 0),
      ]),
    ).toBe(false);
  });
});
