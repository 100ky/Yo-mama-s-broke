import type { CarSnapshot, HazardSnapshot } from './types';

const MAX_THREAT_DISTANCE = 45;
const MIN_THREAT_DISTANCE = 0.5;
const MAX_THREAT_DY = 6;
const MIN_APPROACH_COS = 0.35;
const MAX_AHEAD_OF_CAR = 4;

/** Returns true when an active homing marble is closing in from behind or beside the car. */
export function hasIncomingMarbleThreat(
  car: Pick<CarSnapshot, 'position' | 'yaw' | 'isHeld'>,
  hazards: readonly HazardSnapshot[],
): boolean {
  if (car.isHeld) return false;
  const cFwdX = -Math.sin(car.yaw);
  const cFwdZ = -Math.cos(car.yaw);

  for (const hazard of hazards) {
    if (hazard.kind !== 'homing-marble') continue;
    if (Math.abs(hazard.position.y - car.position.y) > MAX_THREAT_DY) continue;

    const toCarX = car.position.x - hazard.position.x;
    const toCarZ = car.position.z - hazard.position.z;
    const dist = Math.hypot(toCarX, toCarZ);
    if (dist <= MIN_THREAT_DISTANCE || dist > MAX_THREAT_DISTANCE) continue;

    const hFwdX = -Math.sin(hazard.yaw);
    const hFwdZ = -Math.cos(hazard.yaw);
    if ((toCarX * hFwdX + toCarZ * hFwdZ) / dist <= MIN_APPROACH_COS) continue;

    const aheadOfCar = -toCarX * cFwdX - toCarZ * cFwdZ;
    if (aheadOfCar < MAX_AHEAD_OF_CAR) return true;
  }

  return false;
}
