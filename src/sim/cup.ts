import type { Standing } from './standings';

export const CUP_RACE_POINTS = [10, 6, 4, 3, 2, 1] as const;
export const CUP_BONUS_PRIZES = [240, 150, 90, 50, 30, 20] as const;

export function getCupPointsForPlace(place: number): number {
  return CUP_RACE_POINTS[place - 1] ?? 0;
}

export function getCupBonusForPlace(place: number): number {
  return CUP_BONUS_PRIZES[place - 1] ?? 0;
}

export interface CupRaceScoreEntry {
  readonly id: string;
  readonly place: number;
  readonly racePoints: number;
  readonly prevScore: number;
  readonly newScore: number;
}

export interface CupScoreResult {
  readonly scores: Readonly<Record<string, number>>;
  readonly lastRace: readonly CupRaceScoreEntry[];
  readonly cupOrder: readonly string[];
  readonly winnerId: string | null;
}

export function scoreCupRace(
  standings: readonly Standing[],
  prevScores: Readonly<Record<string, number>>,
  isFinalRace: boolean,
): CupScoreResult {
  const nextScores: Record<string, number> = { ...prevScores };
  const lastRace: CupRaceScoreEntry[] = standings.map(({ id }, index) => {
    const place = index + 1;
    const racePoints = getCupPointsForPlace(place);
    const prevScore = prevScores[id] ?? 0;
    const newScore = prevScore + racePoints;
    nextScores[id] = newScore;
    return {
      id,
      place,
      racePoints,
      prevScore,
      newScore,
    };
  });

  const raceRank = new Map(standings.map(({ id }, i) => [id, i]));
  const cupOrder = Object.keys(nextScores).sort((a, b) => {
    const diff = (nextScores[b] ?? 0) - (nextScores[a] ?? 0);
    if (diff !== 0) return diff;
    const rankDiff =
      (raceRank.get(a) ?? Number.MAX_SAFE_INTEGER) -
      (raceRank.get(b) ?? Number.MAX_SAFE_INTEGER);
    if (rankDiff !== 0) return rankDiff;
    return a.localeCompare(b);
  });

  return {
    scores: nextScores,
    lastRace,
    cupOrder,
    winnerId: isFinalRace ? (cupOrder[0] ?? null) : null,
  };
}
