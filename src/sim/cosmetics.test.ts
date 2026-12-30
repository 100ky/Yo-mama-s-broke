import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PAINT,
  getPaintFinish,
  PAINT_FINISHES,
  sanitizeCareerStats,
  sanitizePaintId,
  sanitizeUnlockedPaints,
} from './cosmetics';

describe('cosmetics', () => {
  it('resolves known paint finishes and falls back to classic', () => {
    expect(getPaintFinish('gold').cost).toBe(600);
    expect(getPaintFinish('classic')).toBe(PAINT_FINISHES[0]);
    expect(sanitizePaintId('mint')).toBe('mint');
    expect(sanitizePaintId('neon-pink')).toBeUndefined();
    expect(sanitizePaintId(42)).toBeUndefined();
  });

  it('deduplicates unlocked paints and always keeps classic first', () => {
    expect(sanitizeUnlockedPaints(['gold', 'mint', 'gold', 'bogus'])).toEqual([
      DEFAULT_PAINT,
      'gold',
      'mint',
    ]);
    expect(sanitizeUnlockedPaints('not-an-array')).toBeUndefined();
  });

  it('validates career stats strictly', () => {
    expect(sanitizeCareerStats({ races: 12, wins: 4, cupsWon: 1 })).toEqual({
      races: 12,
      wins: 4,
      cupsWon: 1,
    });
    expect(
      sanitizeCareerStats({ races: -1, wins: 0, cupsWon: 0 }),
    ).toBeUndefined();
    expect(
      sanitizeCareerStats({ races: 1.5, wins: 0, cupsWon: 0 }),
    ).toBeUndefined();
    expect(sanitizeCareerStats(null)).toBeUndefined();
  });
});
