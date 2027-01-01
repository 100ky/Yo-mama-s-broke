import { describe, expect, it } from 'vitest';
import {
  getItemWeights,
  type ItemRollContext,
  pickWeightedItem,
} from './itemBalance';
import { createPrng } from './prng';
import type { ItemKind } from './types';

function sample(ctx: ItemRollContext, count = 400, seed = 42) {
  const prng = createPrng(seed);
  const counts: Partial<Record<ItemKind, number>> = {};
  for (let i = 0; i < count; i += 1) {
    const item = pickWeightedItem(ctx, prng);
    counts[item] = (counts[item] ?? 0) + 1;
  }
  return counts;
}

describe('itemBalance', () => {
  it('still rolls homing-marble frequently when last place is heavily damaged', () => {
    const damagedBack: ItemRollContext = {
      rank: 6,
      totalCars: 6,
      hpRatio: 0.35,
      brokenParts: 3,
      nearestRivalDist: 50,
    };
    const counts = sample(damagedBack, 600, 7);
    // Regression: old rollOnce checked `broken >= 2 && r < 0.22` reusing `r`,
    // which completely erased homing-marble (r < 0.21) for damaged cars.
    expect(counts['homing-marble'] ?? 0).toBeGreaterThan(80);
    expect(counts['spring-boost'] ?? 0).toBeGreaterThan(80);
    expect(counts['magnet-wrench'] ?? 0).toBeGreaterThan(60);
    expect(counts.bomb ?? 0).toBe(0);
    expect(counts.lego ?? 0).toBe(0);
    expect(counts.glue ?? 0).toBe(0);
    expect(counts['bubble-blower'] ?? 0).toBe(0);
  });

  it('gives an isolated leader defensive traps and never melee or homing items', () => {
    const isolatedLeader: ItemRollContext = {
      rank: 1,
      totalCars: 6,
      hpRatio: 1,
      brokenParts: 0,
      nearestRivalDist: 60,
    };
    const weights = getItemWeights(isolatedLeader);
    expect(weights.bomb).toBe(0);
    expect(weights.hammer).toBe(0);
    expect(weights['homing-marble']).toBe(0);
    expect(weights.peashooter).toBe(0);
    expect(weights['spinning-top']).toBe(0);

    const counts = sample(isolatedLeader, 400, 11);
    const defensive =
      (counts.shield ?? 0) +
      (counts['bubble-blower'] ?? 0) +
      (counts.glue ?? 0) +
      (counts.lego ?? 0);
    expect(defensive).toBeGreaterThan(300);
  });

  it('allows bomb and hammer for the leader only when rivals are close', () => {
    const closeLeader: ItemRollContext = {
      rank: 1,
      totalCars: 6,
      hpRatio: 1,
      brokenParts: 0,
      nearestRivalDist: 10,
    };
    const weights = getItemWeights(closeLeader);
    expect(weights.bomb).toBeGreaterThan(0);
    expect(weights.hammer).toBeGreaterThan(0);
  });

  it('never rolls the same item twice in a row with recentItems history', () => {
    const prng = createPrng(99);
    let recent: ItemKind[] = [];
    for (let i = 0; i < 200; i += 1) {
      const item = pickWeightedItem(
        {
          rank: 3,
          totalCars: 6,
          hpRatio: 0.9,
          brokenParts: 0,
          nearestRivalDist: 12,
          recentItems: recent,
        },
        prng,
      );
      expect(item).not.toBe(recent[0]);
      recent = [item, ...recent].slice(0, 2);
    }
  });
});
