import { describe, expect, it } from 'vitest';
import { getBulbGlow } from './pantry';

describe('getBulbGlow', () => {
  const frames = Array.from({ length: 60 * 120 }, (_, i) =>
    getBulbGlow(i / 60),
  );

  it('sags and comes back, as old bulbs do', () => {
    expect(Math.min(...frames)).toBeLessThan(0.5);
    expect(Math.max(...frames)).toBeGreaterThan(0.9);
  });

  it('never flashes, because it lights the whole picture', () => {
    const steps = frames.slice(1).map((glow, i) => Math.abs(glow - frames[i]));
    expect(Math.max(...steps)).toBeLessThan(0.15);
  });
});
