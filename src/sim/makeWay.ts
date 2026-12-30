import { createPrng } from './prng';
import type { Standing } from './standings';
import {
  computeModZones,
  createTrack,
  MOD_ZONE_FRACTIONS,
  type TrackDefinition,
  type TrackMod,
  type TrackModKind,
} from './track';

export interface TrackModMeta {
  readonly kind: TrackModKind;
  readonly name: string;
  readonly note: string;
  readonly tag: string;
  readonly icon: string;
}

export const TRACK_MODS: readonly TrackModMeta[] = [
  {
    kind: 'turbo-strip',
    name: 'Turbo pás',
    note: 'Přidá dlouhý zrychlovací pruh přes celý úsek',
    tag: 'Rychlost',
    icon: '⚡',
  },
  {
    kind: 'open-edge',
    name: 'Strhnout svodidla',
    note: 'Sundá kostky po stranách — můžeš shodit soupeře!',
    tag: 'Nebezpečí',
    icon: '🚧',
  },
  {
    kind: 'chicane-blocks',
    name: 'Zátaras z kostek',
    note: 'Dvě kostky na střídačku vytvoří úzkou šikanu',
    tag: 'Překážka',
    icon: '🧱',
  },
  {
    kind: 'milk-slick',
    name: 'Rozlité mléko',
    note: 'Kluzká louže, na které auta lítají do smyku',
    tag: 'Smyk',
    icon: '🥛',
  },
  {
    kind: 'jump-bump',
    name: 'Skokanský hup',
    note: 'Zvedne vozovku do vlny s boostem na nájezdu',
    tag: 'Skok',
    icon: '〰️',
  },
  {
    kind: 'extra-boxes',
    name: 'Krabičková smršť',
    note: 'Postaví další řadu `?` krabiček se zbraněmi',
    tag: 'Zbraně',
    icon: '❓',
  },
  {
    kind: 'gold-checkpoint',
    name: 'Zlatý checkpoint',
    note: 'Přidá bodovaný průjezd (+1 bod pro prvního)',
    tag: 'Body',
    icon: '🚩',
  },
];

const MOD_META_MAP = new Map<TrackModKind, TrackModMeta>(
  TRACK_MODS.map((meta) => [meta.kind, meta]),
);

export const MAX_TRACK_MODS = MOD_ZONE_FRACTIONS.length;
export const TARGET_SCORE_OPTIONS = [10, 15, 20] as const;
export type TargetScore = (typeof TARGET_SCORE_OPTIONS)[number];
export const DEFAULT_TARGET_SCORE: TargetScore = 15;

export const ROUND_PLACE_POINTS = [5, 4, 3, 2, 1, 0] as const;
export const CHECKPOINT_BONUS_POINTS = 1;
export const NO_FALL_BONUS_POINTS = 1;
export const ROUND_PRIZE_MONEY = [30, 20, 14, 10, 7, 5] as const;
export const TOURNAMENT_PRIZE_MONEY = [150, 90, 60, 40, 30, 20] as const;

export function getTrackModMeta(kind: TrackModKind): TrackModMeta {
  return MOD_META_MAP.get(kind) ?? TRACK_MODS[0];
}

export function getFreeZones(mods: readonly TrackMod[]): number[] {
  const used = new Set(mods.map((m) => m.zoneIndex));
  const free: number[] = [];
  for (let i = 0; i < MAX_TRACK_MODS; i += 1) {
    if (!used.has(i)) free.push(i);
  }
  return free;
}

/** Keeps at most one mod per zone and caps the total at MAX_TRACK_MODS. */
export function appendTrackMod(
  mods: readonly TrackMod[],
  next: TrackMod,
): readonly TrackMod[] {
  const filtered = mods.filter((m) => m.zoneIndex !== next.zoneIndex);
  const combined = [...filtered, next];
  if (combined.length <= MAX_TRACK_MODS) return combined;
  return combined.slice(combined.length - MAX_TRACK_MODS);
}

/** Builds a 1-lap Make Way round on top of one of the 3 Classic tracks. */
export function buildModdedClassicTrack(
  base: TrackDefinition,
  mods: readonly TrackMod[],
  round = 1,
  previewMod?: TrackMod,
): TrackDefinition {
  const baseLength = createTrack(base).length;
  return {
    ...base,
    name: `${base.name} · kolo ${round}`,
    laps: 1,
    checkpoints: [Math.round(baseLength * 0.5)],
    mods,
    previewMod,
  };
}

/** Picks a suitable free zone on the classic track for the given upgrade kind. */
export function pickSmartZone(
  base: TrackDefinition,
  kind: TrackModKind,
  freeZones: readonly number[],
  seed: number,
): number {
  const prng = createPrng(seed);
  if (freeZones.length === 0) {
    return Math.floor(prng.next() * MAX_TRACK_MODS);
  }
  const track = createTrack(base);
  const zones = computeModZones(track.samples, track.spacing, track.length);
  const scoreZone = (zoneIdx: number): number => {
    const dist = zones[zoneIdx % zones.length];
    const sample =
      track.samples[Math.floor(dist / track.spacing) % track.samples.length];
    const isCurvy = Math.abs(sample.curvature) > 0.025;
    const isHigh = sample.y > 4;
    let pref = 0;
    if (kind === 'open-edge') {
      pref = (isHigh ? 2 : 0) + (isCurvy ? 1.5 : 0);
    } else if (kind === 'milk-slick') {
      pref = isCurvy ? 2.5 : 0;
    } else if (kind === 'chicane-blocks' || kind === 'turbo-strip') {
      pref = isCurvy ? 0 : 2.5;
    } else if (kind === 'jump-bump') {
      pref = isCurvy ? 0 : 2;
    }
    return pref + prng.next();
  };

  let best = freeZones[0];
  let bestScore = Number.NEGATIVE_INFINITY;
  for (const zone of freeZones) {
    const score = scoreZone(zone);
    if (score > bestScore) {
      bestScore = score;
      best = zone;
    }
  }
  return best;
}

/** Cycles a mod to the next available zone on the classic track. */
export function cycleModZone(
  mod: TrackMod,
  existingMods: readonly TrackMod[],
): TrackMod {
  const free = getFreeZones(existingMods);
  const candidates = free.length > 0 ? free : [0, 1, 2, 3, 4, 5, 6, 7];
  const currentPos = candidates.indexOf(mod.zoneIndex);
  const nextZone = candidates[(currentPos + 1) % candidates.length];
  return { ...mod, zoneIndex: nextZone };
}

export function rollModDraftOptions(
  base: TrackDefinition,
  seed: number,
  existingMods: readonly TrackMod[],
  count = 3,
): readonly TrackMod[] {
  const prng = createPrng(seed);
  const free = getFreeZones(existingMods);
  const usedKinds = new Set(existingMods.slice(-2).map((m) => m.kind));
  const weighted = TRACK_MODS.map(({ kind }) => ({
    kind,
    weight: prng.next() + (usedKinds.has(kind) ? 0.45 : 0),
  }))
    .sort((a, b) => a.weight - b.weight)
    .slice(0, Math.min(count, TRACK_MODS.length));

  return weighted.map(({ kind }, idx) => {
    const pool = free.length > 0 ? free : [0, 1, 2, 3, 4, 5, 6, 7];
    const zoneIndex = pickSmartZone(base, kind, pool, seed * 19 + idx * 31 + 5);
    return { kind, zoneIndex };
  });
}

export function pickBotMod(
  base: TrackDefinition,
  seed: number,
  existingMods: readonly TrackMod[],
): TrackMod | null {
  return rollModDraftOptions(base, seed, existingMods, 1)[0] ?? null;
}

export interface RoundBonuses {
  readonly checkpointLeaders: readonly string[];
  readonly rescuedCarIds: readonly string[];
}

export interface RoundScoreEntry {
  readonly id: string;
  readonly place: number;
  readonly placePoints: number;
  readonly checkpointBonus: number;
  readonly noFallBonus: number;
  readonly roundTotal: number;
  readonly prevScore: number;
  readonly newScore: number;
}

export interface RoundScoreResult {
  readonly scores: Readonly<Record<string, number>>;
  readonly breakdown: readonly RoundScoreEntry[];
  readonly winnerId: string | null;
  readonly isTieBreak: boolean;
  readonly tournamentOrder: readonly string[];
}

export function scoreMakeWayRound(
  standings: readonly Standing[],
  prevScores: Readonly<Record<string, number>>,
  bonuses: RoundBonuses,
  targetScore: TargetScore,
): RoundScoreResult {
  const rescued = new Set(bonuses.rescuedCarIds);
  const nextScores: Record<string, number> = { ...prevScores };
  const breakdown: RoundScoreEntry[] = standings.map(({ id }, index) => {
    const place = index + 1;
    const placePoints = ROUND_PLACE_POINTS[index] ?? 0;
    const checkpointBonus =
      bonuses.checkpointLeaders.filter((leader) => leader === id).length *
      CHECKPOINT_BONUS_POINTS;
    const noFallBonus = rescued.has(id) ? 0 : NO_FALL_BONUS_POINTS;
    const roundTotal = placePoints + checkpointBonus + noFallBonus;
    const prevScore = prevScores[id] ?? 0;
    const newScore = prevScore + roundTotal;
    nextScores[id] = newScore;
    return {
      id,
      place,
      placePoints,
      checkpointBonus,
      noFallBonus,
      roundTotal,
      prevScore,
      newScore,
    };
  });

  const roundPlaceById = new Map(
    breakdown.map((entry) => [entry.id, entry.place]),
  );
  const tournamentOrder = [...Object.keys(nextScores)].sort((a, b) => {
    const diff = (nextScores[b] ?? 0) - (nextScores[a] ?? 0);
    if (diff !== 0) return diff;
    return (roundPlaceById.get(a) ?? 99) - (roundPlaceById.get(b) ?? 99);
  });

  const topId = tournamentOrder[0] ?? null;
  const secondId = tournamentOrder[1] ?? null;
  const topScore = topId ? (nextScores[topId] ?? 0) : 0;
  const secondScore = secondId ? (nextScores[secondId] ?? 0) : -1;
  const tiedAtTop = secondId !== null && topScore === secondScore;
  const reachedTarget = topScore >= targetScore;

  return {
    scores: nextScores,
    breakdown,
    winnerId: reachedTarget && !tiedAtTop ? topId : null,
    isTieBreak: reachedTarget && tiedAtTop,
    tournamentOrder,
  };
}

export function getRoundPrizeForPlace(place: number): number {
  return ROUND_PRIZE_MONEY[place - 1] ?? 5;
}

export function getTournamentPrizeForPlace(place: number): number {
  return TOURNAMENT_PRIZE_MONEY[place - 1] ?? 20;
}
