export type TouchSteerMode = 'tilt' | 'buttons';

export type TiltPermissionState =
  'prompt' | 'granted' | 'denied' | 'unsupported';

export const TILT_DEADZONE_DEG = 3;
export const TILT_MAX_DEG = 26;
export const TILT_SMOOTHING = 0.35;

interface DeviceOrientationEventWithPermission {
  requestPermission?: () => Promise<PermissionState>;
}

let cachedPermission: TiltPermissionState | null = null;

/** Current screen orientation angle in degrees, defaulting to landscape-primary (90). */
export function getScreenOrientationAngle(): number {
  if (typeof window === 'undefined') return 90;
  const apiAngle = window.screen?.orientation?.angle;
  if (typeof apiAngle === 'number' && Number.isFinite(apiAngle)) {
    return apiAngle;
  }
  const legacyAngle = (window as { orientation?: unknown }).orientation;
  if (typeof legacyAngle === 'number' && Number.isFinite(legacyAngle)) {
    return legacyAngle;
  }
  return 90;
}

/**
 * Computes steering tilt angle in degrees relative to the screen's top/bottom edges.
 * Uses arcsin(sin(beta)) in landscape to stay continuous across gimbal flips (gamma = ±90°).
 * Positive values correspond to tilting right; negative values to tilting left.
 */
export function computeTiltAngleDeg(
  beta: number | null,
  gamma: number | null,
  screenAngle: number,
): number | null {
  const norm = ((screenAngle % 360) + 360) % 360;
  if (norm === 90 || norm === 270) {
    if (typeof beta !== 'number' || !Number.isFinite(beta)) return null;
    const folded =
      (Math.asin(Math.max(-1, Math.min(1, Math.sin((beta * Math.PI) / 180)))) *
        180) /
      Math.PI;
    return norm === 90 ? folded : -folded;
  }
  if (norm === 0 || norm === 180) {
    if (typeof gamma !== 'number' || !Number.isFinite(gamma)) return null;
    return norm === 0 ? gamma : -gamma;
  }
  return null;
}

/**
 * Maps a raw tilt angle [deg] to a normalized steer command in [-1, 1]
 * with a deadzone and quadratic-blended response curve.
 */
export function mapTiltAngleToSteer(
  angleDeg: number,
  deadzoneDeg = TILT_DEADZONE_DEG,
  maxDeg = TILT_MAX_DEG,
): number {
  if (!Number.isFinite(angleDeg)) return 0;
  const abs = Math.abs(angleDeg);
  if (abs <= deadzoneDeg) return 0;
  const norm = Math.min(
    1,
    (abs - deadzoneDeg) / Math.max(1, maxDeg - deadzoneDeg),
  );
  const curved = norm * (0.55 + 0.45 * norm);
  return Math.sign(angleDeg) * curved;
}

/** Exponential smoothing with snap-to-zero when returning to neutral. */
export function smoothTiltSteer(
  previous: number,
  target: number,
  alpha = TILT_SMOOTHING,
): number {
  const next = previous + (target - previous) * alpha;
  if (target === 0 && Math.abs(next) < 0.005) return 0;
  return Math.max(-1, Math.min(1, next));
}

export function supportsDeviceOrientation(): boolean {
  return typeof window !== 'undefined' && 'DeviceOrientationEvent' in window;
}

export function needsTiltPermissionRequest(): boolean {
  if (!supportsDeviceOrientation()) return false;
  const ctor =
    window.DeviceOrientationEvent as unknown as DeviceOrientationEventWithPermission;
  return typeof ctor.requestPermission === 'function';
}

export function getTiltPermissionState(): TiltPermissionState {
  if (cachedPermission !== null) return cachedPermission;
  if (!supportsDeviceOrientation()) return 'unsupported';
  if (needsTiltPermissionRequest()) return 'prompt';
  return 'granted';
}

export async function requestTiltPermission(): Promise<TiltPermissionState> {
  if (!supportsDeviceOrientation()) {
    cachedPermission = 'unsupported';
    return cachedPermission;
  }
  if (!needsTiltPermissionRequest()) {
    cachedPermission = 'granted';
    return cachedPermission;
  }
  try {
    const ctor =
      window.DeviceOrientationEvent as unknown as DeviceOrientationEventWithPermission;
    const result = await ctor.requestPermission?.();
    cachedPermission = result === 'granted' ? 'granted' : 'denied';
  } catch {
    cachedPermission = 'denied';
  }
  return cachedPermission;
}
