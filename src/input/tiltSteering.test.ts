import { describe, expect, it } from 'vitest';
import {
  computeTiltAngleDeg,
  mapTiltAngleToSteer,
  smoothTiltSteer,
  TILT_DEADZONE_DEG,
  TILT_MAX_DEG,
} from './tiltSteering';

describe('computeTiltAngleDeg', () => {
  it('handles landscape-primary (90) and landscape-secondary (270 / -90)', () => {
    expect(computeTiltAngleDeg(15, 0, 90)).toBeCloseTo(15, 5);
    expect(computeTiltAngleDeg(-15, 0, 90)).toBeCloseTo(-15, 5);
    expect(computeTiltAngleDeg(15, 0, 270)).toBeCloseTo(-15, 5);
    expect(computeTiltAngleDeg(15, 0, -90)).toBeCloseTo(-15, 5);
  });

  it('stays continuous across gimbal flips when gamma passes ±90°', () => {
    expect(computeTiltAngleDeg(20, 0, 90)).toBeCloseTo(
      computeTiltAngleDeg(160, 0, 90) ?? Number.NaN,
      5,
    );
    expect(computeTiltAngleDeg(-20, 0, 90)).toBeCloseTo(
      computeTiltAngleDeg(-160, 0, 90) ?? Number.NaN,
      5,
    );
    expect(computeTiltAngleDeg(20, 0, 270)).toBeCloseTo(
      computeTiltAngleDeg(160, 0, 270) ?? Number.NaN,
      5,
    );
  });

  it('handles portrait orientations (0 and 180)', () => {
    expect(computeTiltAngleDeg(0, 12, 0)).toBeCloseTo(12, 5);
    expect(computeTiltAngleDeg(0, -12, 0)).toBeCloseTo(-12, 5);
    expect(computeTiltAngleDeg(0, 12, 180)).toBeCloseTo(-12, 5);
    expect(computeTiltAngleDeg(0, -12, 180)).toBeCloseTo(12, 5);
  });

  it('returns null for missing or non-finite values and unknown angles', () => {
    expect(computeTiltAngleDeg(null, 0, 90)).toBeNull();
    expect(computeTiltAngleDeg(Number.NaN, 0, 90)).toBeNull();
    expect(computeTiltAngleDeg(0, null, 0)).toBeNull();
    expect(computeTiltAngleDeg(10, 10, 45)).toBeNull();
  });
});

describe('mapTiltAngleToSteer', () => {
  it('applies deadzone around neutral', () => {
    expect(mapTiltAngleToSteer(0)).toBe(0);
    expect(mapTiltAngleToSteer(TILT_DEADZONE_DEG)).toBe(0);
    expect(mapTiltAngleToSteer(-TILT_DEADZONE_DEG)).toBe(0);
    expect(mapTiltAngleToSteer(Number.NaN)).toBe(0);
  });

  it('is symmetric, monotonic, and non-linear', () => {
    const mid = (TILT_DEADZONE_DEG + TILT_MAX_DEG) / 2;
    const low = mapTiltAngleToSteer(TILT_DEADZONE_DEG + 4);
    const half = mapTiltAngleToSteer(mid);
    const high = mapTiltAngleToSteer(TILT_MAX_DEG - 2);

    expect(low).toBeGreaterThan(0);
    expect(half).toBeGreaterThan(low);
    expect(high).toBeGreaterThan(half);
    // Curve bends below linear 0.5 at midpoint for gentler center control
    expect(half).toBeLessThan(0.5);
    expect(mapTiltAngleToSteer(-mid)).toBeCloseTo(-half, 6);
  });

  it('clamps to ±1 beyond max angle', () => {
    expect(mapTiltAngleToSteer(TILT_MAX_DEG)).toBe(1);
    expect(mapTiltAngleToSteer(60)).toBe(1);
    expect(mapTiltAngleToSteer(-TILT_MAX_DEG)).toBe(-1);
    expect(mapTiltAngleToSteer(-60)).toBe(-1);
  });
});

describe('smoothTiltSteer', () => {
  it('moves toward the target smoothly and snaps to zero when close', () => {
    expect(smoothTiltSteer(0, 1, 0.25)).toBeCloseTo(0.25, 6);
    expect(smoothTiltSteer(0.5, 1, 0.5)).toBeCloseTo(0.75, 6);
    expect(smoothTiltSteer(0.006, 0, 0.35)).toBe(0);
    expect(smoothTiltSteer(-0.006, 0, 0.35)).toBe(0);
    expect(smoothTiltSteer(1.5, 2, 0.5)).toBe(1);
  });
});
