import { describe, expect, it } from 'vitest';
import {
  CUP_BONUS_PRIZES,
  CUP_RACE_POINTS,
  getCupBonusForPlace,
  getCupPointsForPlace,
  scoreCupRace,
} from './cup';

describe('cup scoring', () => {
  it('looks up race points and final bonuses with 0 for out-of-range places', () => {
    expect(getCupPointsForPlace(1)).toBe(CUP_RACE_POINTS[0]);
    expect(getCupPointsForPlace(6)).toBe(CUP_RACE_POINTS[5]);
    expect(getCupPointsForPlace(0)).toBe(0);
    expect(getCupPointsForPlace(7)).toBe(0);

    expect(getCupBonusForPlace(1)).toBe(CUP_BONUS_PRIZES[0]);
    expect(getCupBonusForPlace(6)).toBe(CUP_BONUS_PRIZES[5]);
    expect(getCupBonusForPlace(0)).toBe(0);
    expect(getCupBonusForPlace(7)).toBe(0);
  });

  it('accumulates scores across multiple races for 6 racers', () => {
    const initialScores = {
      player: 0,
      'bot-1': 0,
      'bot-2': 0,
      'bot-3': 0,
      'bot-4': 0,
      'bot-5': 0,
    };
    const r1 = scoreCupRace(
      [
        { id: 'player', totalMs: 30_000 },
        { id: 'bot-1', totalMs: 31_000 },
        { id: 'bot-2', totalMs: 32_000 },
        { id: 'bot-3', totalMs: 33_000 },
        { id: 'bot-4', totalMs: 34_000 },
        { id: 'bot-5', totalMs: 35_000 },
      ],
      initialScores,
      false,
    );
    expect(r1.scores).toEqual({
      player: 10,
      'bot-1': 6,
      'bot-2': 4,
      'bot-3': 3,
      'bot-4': 2,
      'bot-5': 1,
    });
    expect(r1.cupOrder).toEqual([
      'player',
      'bot-1',
      'bot-2',
      'bot-3',
      'bot-4',
      'bot-5',
    ]);
    expect(r1.winnerId).toBeNull();
    expect(r1.lastRace[0]).toEqual({
      id: 'player',
      place: 1,
      racePoints: 10,
      prevScore: 0,
      newScore: 10,
    });

    const r2 = scoreCupRace(
      [
        { id: 'bot-1', totalMs: 29_000 },
        { id: 'player', totalMs: 30_000 },
        { id: 'bot-5', totalMs: 31_000 },
        { id: 'bot-3', totalMs: 32_000 },
        { id: 'bot-2', totalMs: 33_000 },
        { id: 'bot-4', totalMs: 34_000 },
      ],
      r1.scores,
      true,
    );
    expect(r2.scores).toEqual({
      player: 16,
      'bot-1': 16,
      'bot-2': 6,
      'bot-3': 6,
      'bot-4': 3,
      'bot-5': 5,
    });
    // Tie at 16 pts broken by latest race finish position (bot-1 won r2)
    expect(r2.cupOrder).toEqual([
      'bot-1',
      'player',
      'bot-3',
      'bot-2',
      'bot-5',
      'bot-4',
    ]);
    expect(r2.winnerId).toBe('bot-1');
  });

  it('sets winnerId only on the final race', () => {
    const standings = [
      { id: 'player', totalMs: 25_000 },
      { id: 'bot-1', totalMs: 26_000 },
    ];
    const mid = scoreCupRace(standings, { player: 0, 'bot-1': 0 }, false);
    expect(mid.winnerId).toBeNull();
    const end = scoreCupRace(standings, mid.scores, true);
    expect(end.winnerId).toBe('player');
  });
});
