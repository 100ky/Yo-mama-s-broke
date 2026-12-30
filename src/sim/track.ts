import type { MovableSnapshot, Vec3 } from './types';

/** Point of the centreline: the straights meeting here are joined by an arc. */
export interface TrackCorner {
  x: number;
  z: number;
  /**
   * Centreline radius of the bend [m]; has to be larger than roadHalfWidth.
   * Points on a straight, which only set the height, do not need any.
   */
  radius?: number;
  /** Height of the road in the middle of the bend [m]; 0, the floor, if missing. */
  y?: number;
  /** The road breaks off here and goes on at the next corner. */
  jump?: boolean;
  /** The road has no side barriers from this corner to the next one. */
  openSides?: boolean;
  /** Places a speed-boost pad centered on this corner. */
  boost?: boolean;
}

export type TrackModKind =
  | 'turbo-strip'
  | 'open-edge'
  | 'chicane-blocks'
  | 'milk-slick'
  | 'jump-bump'
  | 'extra-boxes'
  | 'gold-checkpoint';

export interface TrackMod {
  readonly kind: TrackModKind;
  /** Index into the 8 safe modification zones along the lap (0..7). */
  readonly zoneIndex: number;
}

export type TrackObstacleKind =
  | 'block'
  | 'pickle-jar'
  | 'milk-bottle'
  | 'flour-sack'
  | 'tin-can'
  | 'shoe-box'
  | 'toy-tower'
  | 'rubber-duck'
  | 'toilet-roll'
  | 'slipper'
  | 'alarm-clock';

/**
 * What the things on the road weigh [kg]; a car has 120. The light ones fly away
 * and hardly slow it down, the heavy ones stop it and move only a little.
 */
const OBSTACLE_MASSES: Record<TrackObstacleKind, number> = {
  'toilet-roll': 45,
  'rubber-duck': 60,
  'shoe-box': 90,
  'tin-can': 150,
  'toy-tower': 220,
  block: 350,
  'alarm-clock': 450,
  'milk-bottle': 700,
  slipper: 1500,
  'flour-sack': 2000,
  'pickle-jar': 2600,
};

export interface TrackObstacle {
  readonly distance: number;
  readonly lateral: number;
  readonly halfWidth: number;
  readonly halfDepth: number;
  readonly height: number;
  readonly kind: TrackObstacleKind;
  readonly mass: number;
}

/** What to steer around. */
export type ObstaclePlace = Pick<
  TrackObstacle,
  'distance' | 'lateral' | 'halfWidth' | 'halfDepth'
>;

export interface TrackObstaclePlacement {
  readonly x: number;
  readonly z: number;
  readonly halfWidth: number;
  readonly halfDepth: number;
  readonly height: number;
  readonly kind: TrackObstacleKind;
}

export interface SlickZone {
  readonly distance: number;
  readonly length: number;
  readonly halfWidth: number;
}

export interface TrackModMarker {
  readonly distance: number;
  readonly length: number;
  readonly kind: TrackModKind;
  readonly isPreview?: boolean;
}

export interface TrackDefinition {
  id: string;
  /** To be raised when the track gets so different that old lap records do not count. */
  layout?: number;
  name: string;
  /** A few words for the menu. */
  note: string;
  laps: number;
  roadHalfWidth: number;
  /** Height of the water that cars can fall into [m], if there is some. */
  waterY?: number;
  /** Optional intermediate checkpoint distances from the start line [m]. */
  checkpoints?: readonly number[];
  /** Built-in physical obstacles placed in world coordinates. */
  obstacles?: readonly TrackObstaclePlacement[];
  /** Applied Make Way modifications on top of the base track. */
  mods?: readonly TrackMod[];
  /** Currently hovered modification shown only in the draft preview. */
  previewMod?: TrackMod;
  /**
   * Corners in driving order. The start line is in the middle of the straight
   * that leads from the last corner back to the first one.
   */
  corners: readonly TrackCorner[];
}

export interface TrackSample {
  x: number;
  /** Height of the road; over a gap it leads straight from edge to edge. */
  y: number;
  z: number;
  /** Unit vector of the driving direction. */
  dirX: number;
  dirZ: number;
  /** 1 / radius, positive in right-hand bends, 0 on straights. */
  curvature: number;
  /** False where cars have to fly to the next sample. */
  hasRoad: boolean;
  /** False on jump gaps and open-sided stretches without barriers. */
  hasWalls: boolean;
}

export interface BoostPad {
  /** Centreline distance of the start of the pad [m]. */
  distance: number;
  /** Length along the centreline [m]. */
  length: number;
  /** Offset from centreline [m]. */
  lateral: number;
  /** Half width across the road [m]. */
  halfWidth: number;
  /** True when this pad sits on the existing jump run-up chevrons. */
  isJumpPad: boolean;
}

export interface Track {
  name: string;
  laps: number;
  roadHalfWidth: number;
  waterY?: number;
  /** Length of the closed centreline [m]. */
  length: number;
  /** Centreline distance between neighbouring samples [m]. */
  spacing: number;
  /** Evenly spaced centreline points; samples[0] lies on the start line. */
  samples: readonly TrackSample[];
  /** Speed-boost pads painted on the road. */
  boostPads: readonly BoostPad[];
  /** Intermediate checkpoint distances from the start line [m]. */
  checkpoints: readonly number[];
  /** Physical toy-block obstacles standing on the road. */
  obstacles: readonly TrackObstacle[];
  /** Slippery spilled-milk zones reducing lateral grip. */
  slicks: readonly SlickZone[];
  /** Extra mystery-box stations spawned by Make Way mods. */
  extraItemBoxDistances: readonly number[];
  /** Visual markers for applied and previewed mods on TrackPlan. */
  modMarkers: readonly TrackModMarker[];
}

export interface TrackPosition {
  /** Nearest centreline segment, going from samples[segment] to the next one. */
  segment: number;
  /** Centreline distance from the start line, 0 <= distance < track.length. */
  distance: number;
  /** Distance from the centreline, positive to the right of it. */
  lateral: number;
  /** Height of the road at that distance. */
  roadY: number;
}

export interface TriangleMesh {
  /** x, y, z of every vertex. */
  vertices: Float32Array;
  /** Three per triangle, counter-clockwise from the side that cars touch. */
  indices: Uint32Array;
}

/** Point of the centreline seen from above. */
type PlanSample = Omit<TrackSample, 'y' | 'hasRoad' | 'hasWalls'>;

interface CentrelinePiece {
  length: number;
  sampleAt(distance: number): PlanSample;
}

/** Corner in the height profile of the track. */
interface HeightPoint {
  /** Sample next to the middle of the corner. */
  index: number;
  y: number;
  jump: boolean;
  openSides: boolean;
}

const SAMPLE_SPACING = 2;
/** Parts of the road surface side by side. */
const ROAD_STRIPS = 10;
/** Corners that turn less than this are only points on a straight [rad]. */
const STRAIGHT_ANGLE = 1e-6;
/** Segments checked on each side of the previous position (~8 m each way). */
const SEARCH_WINDOW = 4;
/** Relative lap positions of the 8 modification zones. */
export const MOD_ZONE_FRACTIONS = [
  0.14, 0.25, 0.36, 0.47, 0.58, 0.69, 0.8, 0.89,
] as const;
/** A zone needs this much road ahead of it [m]. */
const ZONE_ROAD_AHEAD = 16;
/** And this much behind it, so that nobody lands in it after a jump [m]. */
const ZONE_ROAD_BEHIND = 45;

function linePiece(
  fromX: number,
  fromZ: number,
  dirX: number,
  dirZ: number,
  length: number,
): CentrelinePiece {
  return {
    length,
    sampleAt: (distance) => ({
      x: fromX + dirX * distance,
      z: fromZ + dirZ * distance,
      dirX,
      dirZ,
      curvature: 0,
    }),
  };
}

function arcPiece(
  fromX: number,
  fromZ: number,
  dirX: number,
  dirZ: number,
  radius: number,
  angle: number,
): CentrelinePiece {
  const side = Math.sign(angle);
  const centreX = fromX - dirZ * radius * side;
  const centreZ = fromZ + dirX * radius * side;
  return {
    length: radius * Math.abs(angle),
    sampleAt: (distance) => {
      const turned = (distance / radius) * side;
      const cos = Math.cos(turned);
      const sin = Math.sin(turned);
      const newDirX = dirX * cos - dirZ * sin;
      const newDirZ = dirZ * cos + dirX * sin;
      return {
        x: centreX + newDirZ * radius * side,
        z: centreZ - newDirX * radius * side,
        dirX: newDirX,
        dirZ: newDirZ,
        curvature: side / radius,
      };
    },
  };
}

function buildPieces(definition: TrackDefinition): CentrelinePiece[] {
  const { name, corners, roadHalfWidth } = definition;
  const count = corners.length;

  // edges[i] is the straight that arrives at corners[i]
  const edges = corners.map((corner, i) => {
    const prev = corners[(i + count - 1) % count];
    const length = Math.hypot(corner.x - prev.x, corner.z - prev.z);
    return {
      length,
      dirX: (corner.x - prev.x) / length,
      dirZ: (corner.z - prev.z) / length,
    };
  });

  const bends = corners.map(({ radius = 0 }, i) => {
    const arriving = edges[i];
    const leaving = edges[(i + 1) % count];
    // Positive angle = right-hand bend
    const angle = Math.atan2(
      arriving.dirX * leaving.dirZ - arriving.dirZ * leaving.dirX,
      arriving.dirX * leaving.dirX + arriving.dirZ * leaving.dirZ,
    );
    if (Math.abs(angle) < STRAIGHT_ANGLE) {
      return { angle: 0, radius: 1, tangent: 0 };
    }
    if (radius <= roadHalfWidth) {
      throw new Error(
        `Track "${name}": corner ${i} needs a radius above ${roadHalfWidth} m`,
      );
    }
    return {
      angle,
      radius,
      /** Part of both adjacent straights that the arc replaces. */
      tangent: radius * Math.tan(Math.abs(angle) / 2),
    };
  });

  const pieces: CentrelinePiece[] = [];
  for (let i = 0; i < count; i += 1) {
    const prevCorner = corners[(i + count - 1) % count];
    const prevTangent = bends[(i + count - 1) % count].tangent;
    const { tangent, radius, angle } = bends[i];
    const { length, dirX, dirZ } = edges[i];

    const straight = length - prevTangent - tangent;
    if (straight < 0) {
      throw new Error(
        `Track "${name}": the arcs before and at corner ${i} overlap by ${(-straight).toFixed(1)} m`,
      );
    }

    // Lap distance starts on the start line, halfway along the first straight
    const skipped = i === 0 ? straight / 2 : 0;
    const fromX = prevCorner.x + dirX * (prevTangent + skipped);
    const fromZ = prevCorner.z + dirZ * (prevTangent + skipped);
    pieces.push(linePiece(fromX, fromZ, dirX, dirZ, straight - skipped));
    pieces.push(
      arcPiece(
        corners[i].x - dirX * tangent,
        corners[i].z - dirZ * tangent,
        dirX,
        dirZ,
        radius,
        angle,
      ),
    );
  }

  const last = corners[count - 1];
  const { dirX, dirZ } = edges[0];
  const { tangent } = bends[count - 1];
  pieces.push(
    linePiece(
      last.x + dirX * tangent,
      last.z + dirZ * tangent,
      dirX,
      dirZ,
      pieces[0].length,
    ),
  );
  return pieces;
}

/**
 * Slopes of the road at all points [m per metre]. They take it through every
 * height smoothly and never above or below its neighbours (Fritsch-Butland).
 */
function getSlopes(
  points: readonly HeightPoint[],
  distances: readonly number[],
): number[] {
  const count = points.length;
  const before = (i: number) => (i + count - 1) % count;
  const after = (i: number) => (i + 1) % count;
  const rises = points.map(
    ({ y }, i) => (points[after(i)].y - y) / distances[i],
  );

  const slopes = points.map((_, i) => {
    const arriving = rises[before(i)];
    const leaving = rises[i];
    if (arriving * leaving <= 0) return 0;
    const arrivingWeight = 2 * distances[i] + distances[before(i)];
    const leavingWeight = distances[i] + 2 * distances[before(i)];
    return (
      (arrivingWeight + leavingWeight) /
      (arrivingWeight / arriving + leavingWeight / leaving)
    );
  });

  // The curve is even up to the very edge, which makes jumps kick up
  points.forEach(({ jump }, i) => {
    if (!jump) return;
    const landing = after(i);
    slopes[i] = 2 * rises[before(i)] - slopes[before(i)];
    slopes[landing] = 2 * rises[landing] - slopes[after(landing)];
  });
  return slopes;
}

function buildProfile(
  points: readonly HeightPoint[],
  count: number,
  spacing: number,
): Pick<TrackSample, 'y' | 'hasRoad' | 'hasWalls'>[] {
  const steps = points.map(({ index }, i) => {
    const next = points[(i + 1) % points.length];
    return (next.index - index + count) % count;
  });
  const distances = steps.map((step) => step * spacing);
  const slopes = getSlopes(points, distances);

  const profile = new Array<Pick<TrackSample, 'y' | 'hasRoad' | 'hasWalls'>>(
    count,
  );
  points.forEach(({ index, y: fromY, jump, openSides }, i) => {
    const next = (i + 1) % points.length;
    const rise = points[next].y - fromY;
    for (let step = 0; step < steps[i]; step += 1) {
      const t = step / steps[i];
      const bend =
        distances[i] * t * (1 - t) * (slopes[i] * (1 - t) - slopes[next] * t);
      const y = jump
        ? fromY + rise * t
        : fromY + rise * t * t * (3 - 2 * t) + bend;
      profile[(index + step) % count] = {
        y,
        hasRoad: !jump,
        hasWalls: !jump && !openSides,
      };
    }
  });
  return profile;
}

function buildBoostPads(
  samples: readonly TrackSample[],
  spacing: number,
  length: number,
  roadHalfWidth: number,
  explicitBoostIndices: readonly number[] = [],
): BoostPad[] {
  const count = samples.length;
  const pads: BoostPad[] = [];

  for (const idx of explicitBoostIndices) {
    pads.push({
      distance: Math.max(0, idx * spacing - 6),
      length: 12,
      lateral: 0,
      halfWidth: roadHalfWidth * 0.65,
      isJumpPad: false,
    });
  }

  for (let i = 0; i < count; i += 1) {
    if (!samples[i].hasRoad && samples[(i + count - 1) % count].hasRoad) {
      pads.push({
        distance: ((i - 7 + count) % count) * spacing,
        length: 6 * spacing,
        lateral: 0,
        halfWidth: roadHalfWidth * 0.75,
        isJumpPad: true,
      });
    }
  }

  const targetExtras = pads.length === 0 ? 2 : 1;
  const minPadGap = 95;
  const padLength = 12;
  const minStraightSamples = Math.ceil(30 / spacing);
  const wrapDist = (a: number, b: number) => {
    const diff = Math.abs(a - b) % length;
    return Math.min(diff, length - diff);
  };

  let runStart = -1;
  for (
    let i = 0;
    i <= count && pads.filter((p) => !p.isJumpPad).length < targetExtras;
    i += 1
  ) {
    const sample = i < count ? samples[i] : null;
    const isStraight = Boolean(sample?.hasRoad && sample.curvature === 0);
    if (isStraight) {
      if (runStart === -1) runStart = i;
      continue;
    }
    if (runStart === -1) continue;

    const runLen = i - runStart;
    if (runLen >= minStraightSamples) {
      const midDist = ((runStart + i) / 2) * spacing - padLength / 2;
      const clearOfStart = midDist > 25 && midDist < length - 35;
      const clearOfPads = pads.every(
        (pad) =>
          wrapDist(pad.distance + pad.length / 2, midDist + padLength / 2) >=
          minPadGap,
      );
      if (clearOfStart && clearOfPads) {
        pads.push({
          distance: midDist,
          length: padLength,
          lateral: 0,
          halfWidth: roadHalfWidth * 0.55,
          isJumpPad: false,
        });
      }
    }
    runStart = -1;
  }

  return pads;
}

function wrapDistance(distance: number, length: number): number {
  return ((distance % length) + length) % length;
}

function signedLoopDelta(from: number, to: number, length: number): number {
  const diff = wrapDistance(to - from, length);
  return diff > length / 2 ? diff - length : diff;
}

/** Picks 8 safe, evenly spaced modification zone distances along a closed lap. */
export function computeModZones(
  samples: readonly TrackSample[],
  spacing: number,
  length: number,
): number[] {
  const count = samples.length;
  const ahead = Math.ceil(ZONE_ROAD_AHEAD / spacing);
  const behind = Math.ceil(ZONE_ROAD_BEHIND / spacing);
  const isZoneSafe = (distance: number): boolean => {
    if (distance < 34 || distance > length - 34) return false;
    const center = Math.floor(distance / spacing) % count;
    for (let offset = -behind; offset <= ahead; offset += 1) {
      const idx = (center + offset + count) % count;
      if (!samples[idx].hasRoad) return false;
    }
    return true;
  };

  return MOD_ZONE_FRACTIONS.map((fraction) => {
    const base = fraction * length;
    if (isZoneSafe(base)) return base;
    for (let step = 1; step <= 40; step += 1) {
      const plus = wrapDistance(base + step * 3, length);
      if (isZoneSafe(plus)) return plus;
      const minus = wrapDistance(base - step * 3, length);
      if (isZoneSafe(minus)) return minus;
    }
    return Math.max(36, Math.min(length - 36, base));
  });
}

function applyModToTrack(
  mod: TrackMod,
  isPreview: boolean,
  zones: readonly number[],
  samples: TrackSample[],
  spacing: number,
  length: number,
  roadHalfWidth: number,
  boostPads: BoostPad[],
  checkpoints: number[],
  obstacles: TrackObstacle[],
  slicks: SlickZone[],
  extraItemBoxDistances: number[],
  modMarkers: TrackModMarker[],
): void {
  const zoneDist = zones[mod.zoneIndex % zones.length];
  modMarkers.push({
    distance: zoneDist,
    length: 24,
    kind: mod.kind,
    isPreview,
  });

  if (mod.kind === 'open-edge') {
    for (let i = 0; i < samples.length; i += 1) {
      const d = i * spacing;
      if (d < 25 || d > length - 25) continue;
      if (
        samples[i].hasRoad &&
        Math.abs(signedLoopDelta(zoneDist, d, length)) <= 16
      ) {
        samples[i] = { ...samples[i], hasWalls: false };
      }
    }
    return;
  }

  if (mod.kind === 'jump-bump') {
    const halfLen = 13;
    let allRoad = true;
    for (let i = 0; i < samples.length; i += 1) {
      const delta = signedLoopDelta(zoneDist, i * spacing, length);
      if (Math.abs(delta) <= halfLen && !samples[i].hasRoad) {
        allRoad = false;
        break;
      }
    }
    if (allRoad) {
      for (let i = 0; i < samples.length; i += 1) {
        const delta = signedLoopDelta(zoneDist, i * spacing, length);
        if (Math.abs(delta) >= halfLen) continue;
        const t = (delta + halfLen) / (2 * halfLen);
        const lift = 2.0 * 0.5 * (1 - Math.cos(2 * Math.PI * t));
        samples[i] = { ...samples[i], y: samples[i].y + lift };
      }
    }
    if (!isPreview) {
      boostPads.push({
        distance: wrapDistance(zoneDist - 12, length),
        length: 10,
        lateral: 0,
        halfWidth: roadHalfWidth * 0.6,
        isJumpPad: false,
      });
    }
    return;
  }

  if (mod.kind === 'gold-checkpoint') {
    if (
      !checkpoints.some(
        (cp) => Math.abs(signedLoopDelta(cp, zoneDist, length)) < 12,
      )
    ) {
      checkpoints.push(zoneDist);
    }
    return;
  }

  if (isPreview) return;

  if (mod.kind === 'turbo-strip') {
    boostPads.push({
      distance: wrapDistance(zoneDist - 8, length),
      length: 16,
      lateral: 0,
      halfWidth: roadHalfWidth * 0.65,
      isJumpPad: false,
    });
  } else if (mod.kind === 'chicane-blocks') {
    const latOffset = Math.min(2.1, roadHalfWidth * 0.42);
    const nudgeIfNear = (baseDist: number): number => {
      let candidate = wrapDistance(baseDist, length);
      for (let attempt = 0; attempt < 4; attempt += 1) {
        const collides = obstacles.some(
          (obs) =>
            Math.abs(signedLoopDelta(obs.distance, candidate, length)) < 6,
        );
        if (!collides) break;
        candidate = wrapDistance(candidate + 8, length);
      }
      return candidate;
    };
    // One by one, so that the second block keeps off the first one as well
    for (const side of [-1, 1]) {
      obstacles.push({
        distance: nudgeIfNear(zoneDist + side * 8),
        lateral: side * latOffset,
        halfWidth: 1.45,
        halfDepth: 0.9,
        height: 1.8,
        kind: 'block',
        mass: OBSTACLE_MASSES.block,
      });
    }
  } else if (mod.kind === 'milk-slick') {
    slicks.push({
      distance: wrapDistance(zoneDist - 11, length),
      length: 22,
      halfWidth: roadHalfWidth * 0.85,
    });
  } else if (mod.kind === 'extra-boxes') {
    extraItemBoxDistances.push(zoneDist);
  }
}

export function createTrack(definition: TrackDefinition): Track {
  const pieces = buildPieces(definition);
  const length = pieces.reduce((sum, piece) => sum + piece.length, 0);
  const count = Math.round(length / SAMPLE_SPACING);
  const spacing = length / count;

  // Every corner has two pieces: the straight that leads to it and its arc
  let covered = 0;
  const explicitBoostIndices: number[] = [];
  const points = definition.corners.map(
    ({ y = 0, jump = false, openSides = false, boost = false }, i) => {
      const middle =
        covered + pieces[2 * i].length + pieces[2 * i + 1].length / 2;
      covered += pieces[2 * i].length + pieces[2 * i + 1].length;
      const index = Math.round(middle / spacing) % count;
      if (boost) explicitBoostIndices.push(index);
      return { index, y, jump, openSides };
    },
  );
  const profile = buildProfile(points, count, spacing);

  const samples: TrackSample[] = [];
  let pieceIndex = 0;
  let pieceStart = 0;
  for (let i = 0; i < count; i += 1) {
    const distance = i * spacing;
    while (distance > pieceStart + pieces[pieceIndex].length) {
      pieceStart += pieces[pieceIndex].length;
      pieceIndex += 1;
    }
    const plan = pieces[pieceIndex].sampleAt(distance - pieceStart);
    samples.push({ ...plan, ...profile[i] });
  }

  const boostPads = buildBoostPads(
    samples,
    spacing,
    length,
    definition.roadHalfWidth,
    explicitBoostIndices,
  );
  const checkpoints = [...(definition.checkpoints ?? [])];
  const obstacles: TrackObstacle[] = [];
  const slicks: SlickZone[] = [];
  const extraItemBoxDistances: number[] = [];
  const modMarkers: TrackModMarker[] = [];

  if (definition.obstacles && definition.obstacles.length > 0) {
    const baseTrack: Track = {
      name: definition.name,
      laps: definition.laps,
      roadHalfWidth: definition.roadHalfWidth,
      waterY: definition.waterY,
      length,
      spacing,
      samples,
      boostPads,
      checkpoints,
      obstacles,
      slicks,
      extraItemBoxDistances,
      modMarkers,
    };
    for (const item of definition.obstacles) {
      const pos = locateOnTrack(baseTrack, item.x, item.z);
      obstacles.push({
        distance: pos.distance,
        lateral: pos.lateral,
        halfWidth: item.halfWidth,
        halfDepth: item.halfDepth,
        height: item.height,
        kind: item.kind,
        mass: OBSTACLE_MASSES[item.kind],
      });
    }
  }

  if (
    (definition.mods && definition.mods.length > 0) ||
    definition.previewMod
  ) {
    const zones = computeModZones(samples, spacing, length);
    for (const mod of definition.mods ?? []) {
      applyModToTrack(
        mod,
        false,
        zones,
        samples,
        spacing,
        length,
        definition.roadHalfWidth,
        boostPads,
        checkpoints,
        obstacles,
        slicks,
        extraItemBoxDistances,
        modMarkers,
      );
    }
    if (definition.previewMod) {
      applyModToTrack(
        definition.previewMod,
        true,
        zones,
        samples,
        spacing,
        length,
        definition.roadHalfWidth,
        boostPads,
        checkpoints,
        obstacles,
        slicks,
        extraItemBoxDistances,
        modMarkers,
      );
    }
    checkpoints.sort((a, b) => a - b);
  }

  return {
    name: definition.name,
    laps: definition.laps,
    roadHalfWidth: definition.roadHalfWidth,
    waterY: definition.waterY,
    length,
    spacing,
    samples,
    boostPads,
    checkpoints,
    obstacles,
    slicks,
    extraItemBoxDistances,
    modMarkers,
  };
}

/** All obstacles where they are now, as cars have shoved them. */
export function locateObstacles(
  { obstacles }: Track,
  movables: readonly MovableSnapshot[],
): readonly ObstaclePlace[] {
  if (movables.length === 0) return obstacles;
  return obstacles.map(
    (obstacle, i) => movables.find(({ index }) => index === i) ?? obstacle,
  );
}

/** Point `lateral` metres to the right of a centreline sample. */
export function offsetFromCentre(sample: TrackSample, lateral: number): Vec3 {
  return {
    x: sample.x - sample.dirZ * lateral,
    y: sample.y,
    z: sample.z + sample.dirX * lateral,
  };
}

/**
 * Projects a point onto the centreline. Pass the previous segment to search
 * only around it: that keeps a car on its own part of the track even where two
 * parts run close to each other or one above the other.
 */
export function locateOnTrack(
  track: Track,
  x: number,
  z: number,
  previousSegment?: number,
): TrackPosition {
  const { samples, spacing } = track;
  const count = samples.length;
  const first =
    previousSegment === undefined ? 0 : previousSegment - SEARCH_WINDOW;
  const last =
    previousSegment === undefined ? count - 1 : previousSegment + SEARCH_WINDOW;

  let segment = 0;
  let along = 0;
  let side = 1;
  let roadY = 0;
  let nearestSq = Number.POSITIVE_INFINITY;

  for (let i = first; i <= last; i += 1) {
    const index = (i + count) % count;
    const a = samples[index];
    const b = samples[(index + 1) % count];
    const abX = b.x - a.x;
    const abZ = b.z - a.z;
    const apX = x - a.x;
    const apZ = z - a.z;
    const t = Math.max(
      0,
      Math.min(1, (apX * abX + apZ * abZ) / (abX * abX + abZ * abZ)),
    );
    const offX = apX - abX * t;
    const offZ = apZ - abZ * t;
    const distanceSq = offX * offX + offZ * offZ;
    if (distanceSq < nearestSq) {
      nearestSq = distanceSq;
      segment = index;
      along = index + t;
      side = abX * offZ - abZ * offX >= 0 ? 1 : -1;
      roadY = a.y + (b.y - a.y) * t;
    }
  }

  return {
    segment,
    distance: (along >= count ? along - count : along) * spacing,
    lateral: side * Math.sqrt(nearestSq),
    roadY,
  };
}

/** Joins rows of points, one row per centreline sample, into a surface. */
function buildSheet(
  rows: readonly (readonly Vec3[])[],
  hasQuads: (index: number) => boolean,
): TriangleMesh {
  const vertices: number[] = [];
  const indices: number[] = [];
  const width = rows[0].length;
  rows.forEach((row, i) => {
    for (const { x, y, z } of row) {
      vertices.push(x, y, z);
    }
    if (!hasQuads(i)) return;
    for (let column = 0; column + 1 < width; column += 1) {
      const from = i * width + column;
      const to = ((i + 1) % rows.length) * width + column;
      indices.push(from, from + 1, to + 1, from, to + 1, to);
    }
  });
  return {
    vertices: Float32Array.from(vertices),
    indices: Uint32Array.from(indices),
  };
}

/**
 * Surface of the road, reaching `margin` metres under the walls. A bend on a slope
 * is steeper inside than outside, so it needs narrow strips to be smooth.
 */
export function buildRoadMesh(track: Track, margin: number): TriangleMesh {
  const { samples, roadHalfWidth } = track;
  const edge = roadHalfWidth + margin;
  return buildSheet(
    samples.map((sample) =>
      Array.from({ length: ROAD_STRIPS + 1 }, (_, i) =>
        offsetFromCentre(sample, edge * ((2 * i) / ROAD_STRIPS - 1)),
      ),
    ),
    (i) => samples[i].hasRoad,
  );
}

/**
 * Inner faces of the walls on both edges of the road, from `depth` metres under
 * it to `height` metres above. Jump gaps and open sides stay open so flying or
 * shoved cars can fall off.
 */
export function buildWallMeshes(
  track: Track,
  height: number,
  depth: number,
): TriangleMesh[] {
  const { samples, roadHalfWidth } = track;
  return [-1, 1].map((side) =>
    buildSheet(
      samples.map((sample) => {
        const edge = offsetFromCentre(sample, side * roadHalfWidth);
        const bottom = { ...edge, y: edge.y - depth };
        const top = { ...edge, y: edge.y + height };
        // Both walls show their front to the road
        return side < 0 ? [top, bottom] : [bottom, top];
      }),
      (i) => samples[i].hasRoad && samples[i].hasWalls,
    ),
  );
}
