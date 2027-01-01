import type { Prng } from './prng';
import type { ItemKind } from './types';

export interface ItemRollContext {
  /** 1 = leader, totalCars = last place. */
  rank: number;
  totalCars: number;
  /** Current HP / max HP in [0, 1]. */
  hpRatio: number;
  /** Detached visual parts count in [0, 4]. */
  brokenParts: number;
  /** Horizontal distance [m] to nearest active rival (Infinity if alone). */
  nearestRivalDist: number;
  /** Currently held item being overwritten by a new box. */
  excludeItem?: ItemKind | null;
  /** Previously rolled items, most recent first (used for anti-repeat). */
  recentItems?: readonly ItemKind[];
}

const ALL_ITEMS: readonly ItemKind[] = [
  'bomb',
  'homing-marble',
  'lego',
  'spring-boost',
  'magnet-wrench',
  'shield',
  'peashooter',
  'hammer',
  'spinning-top',
  'bubble-blower',
  'glue',
];

const LEADER_CLOSE_DIST = 20;
const MID_CLOSE_DIST = 22;
const BACK_HAMMER_DIST = 22;
const BACK_BOMB_DIST = 16;
const DAMAGE_WRENCH_BONUS = 14;
const SECOND_RECENT_SCALE = 0.35;

/**
 * Computes context-aware drop weights for every toy item:
 * - leader gets defensive traps (never homing/peashooter/top; melee only in close fights)
 * - back of the pack gets comeback items (turbo, homing marble, peashooter, top)
 * - damaged cars get an additive wrench boost without erasing other items' ranges
 * - recent/excluded items are suppressed so players don't get the same bomb 3x in a row
 */
export function getItemWeights(ctx: ItemRollContext): Record<ItemKind, number> {
  const {
    rank,
    totalCars,
    hpRatio,
    brokenParts,
    nearestRivalDist,
    excludeItem,
    recentItems,
  } = ctx;

  const band: 'leader' | 'mid' | 'back' =
    totalCars < 3
      ? 'mid'
      : rank <= 1
        ? 'leader'
        : rank >= totalCars - 1
          ? 'back'
          : 'mid';

  const weights: Record<ItemKind, number> =
    band === 'leader'
      ? {
          shield: 24,
          'bubble-blower': 22,
          glue: 20,
          lego: 18,
          'magnet-wrench': 8,
          'spring-boost': 6,
          'homing-marble': 0,
          peashooter: 0,
          'spinning-top': 0,
          hammer: nearestRivalDist <= LEADER_CLOSE_DIST ? 8 : 0,
          bomb: nearestRivalDist <= LEADER_CLOSE_DIST ? 6 : 0,
        }
      : band === 'back'
        ? {
            'spring-boost': 30,
            'homing-marble': 28,
            peashooter: 14,
            'spinning-top': 14,
            'magnet-wrench': 12,
            shield: 3,
            lego: 0,
            glue: 0,
            'bubble-blower': 0,
            hammer: nearestRivalDist <= BACK_HAMMER_DIST ? 6 : 0,
            bomb: nearestRivalDist <= BACK_BOMB_DIST ? 4 : 0,
          }
        : {
            'homing-marble': 18,
            peashooter: 14,
            'spinning-top': 12,
            'spring-boost': 12,
            'bubble-blower': 8,
            glue: 8,
            lego: 8,
            shield: 8,
            'magnet-wrench': 8,
            hammer: nearestRivalDist <= MID_CLOSE_DIST ? 12 : 3,
            bomb: nearestRivalDist <= MID_CLOSE_DIST ? 10 : 2,
          };

  if (hpRatio < 0.65 || brokenParts >= 2) {
    weights['magnet-wrench'] += DAMAGE_WRENCH_BONUS;
  }

  if (excludeItem) {
    weights[excludeItem] = 0;
  }
  const lastItem = recentItems?.[0];
  if (lastItem) {
    weights[lastItem] = 0;
  }
  const prevItem = recentItems?.[1];
  if (prevItem && weights[prevItem] > 0) {
    weights[prevItem] *= SECOND_RECENT_SCALE;
  }

  return weights;
}

/** Draws one item according to `getItemWeights(ctx)` using a single PRNG call. */
export function pickWeightedItem(ctx: ItemRollContext, prng: Prng): ItemKind {
  const weights = getItemWeights(ctx);
  let total = 0;
  for (const item of ALL_ITEMS) {
    const w = weights[item];
    if (w > 0) total += w;
  }
  if (total <= 0) {
    return ctx.excludeItem === 'spring-boost' ? 'shield' : 'spring-boost';
  }
  let roll = prng.next() * total;
  for (const item of ALL_ITEMS) {
    const w = weights[item];
    if (w <= 0) continue;
    roll -= w;
    if (roll <= 0) return item;
  }
  for (let i = ALL_ITEMS.length - 1; i >= 0; i -= 1) {
    if (weights[ALL_ITEMS[i]] > 0) return ALL_ITEMS[i];
  }
  return 'spring-boost';
}
