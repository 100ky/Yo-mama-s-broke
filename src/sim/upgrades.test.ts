import { describe, expect, it } from 'vitest';
import {
  botUpgradesForPlayer,
  buildFromUpgrades,
  DEFAULT_ECONOMY,
  DEFAULT_UPGRADES,
  getPrizeForPlace,
  getUpgradeCost,
  getWealthStatus,
  MAX_UPGRADE_LEVEL,
  STANDARD_BUILD,
  sanitizeBotEconomies,
  sanitizeEconomy,
  sanitizeUpgrades,
  spendBotMoney,
} from './upgrades';

describe('upgrades', () => {
  it('pays prize money according to finishing place', () => {
    expect(getPrizeForPlace(1)).toBe(120);
    expect(getPrizeForPlace(2)).toBe(70);
    expect(getPrizeForPlace(3)).toBe(45);
    expect(getPrizeForPlace(6)).toBe(15);
    expect(getPrizeForPlace(8)).toBe(15);
  });

  it('returns upgrade costs up to max level and null beyond', () => {
    expect(getUpgradeCost(0)).toBe(60);
    expect(getUpgradeCost(MAX_UPGRADE_LEVEL - 1)).toBe(350);
    expect(getUpgradeCost(MAX_UPGRADE_LEVEL)).toBeNull();
  });

  it('scales speed, turn rate, boost, and breakage cleanly', () => {
    const broke = buildFromUpgrades(DEFAULT_UPGRADES);
    const rich = buildFromUpgrades({
      sturdy: MAX_UPGRADE_LEVEL,
      spring: MAX_UPGRADE_LEVEL,
      wheels: MAX_UPGRADE_LEVEL,
    });
    expect(broke.wearPerSecond).toBeGreaterThan(0);
    expect(rich.wearPerSecond).toBe(0);
    expect(rich.maxSpeed).toBeGreaterThan(broke.maxSpeed);
    expect(rich.acceleration).toBeGreaterThan(broke.acceleration);
    expect(rich.turnRate).toBeGreaterThan(broke.turnRate);
    expect(rich.boostScale).toBeGreaterThan(broke.boostScale);
    expect(rich.impactWearThreshold).toBeGreaterThan(broke.impactWearThreshold);
    expect(broke.maxHp).toBe(60);
    expect(rich.maxHp).toBe(120);
    expect(STANDARD_BUILD.wearPerSecond).toBe(0);
  });

  it('keeps bots broke at the start and scales them gently later', () => {
    expect(botUpgradesForPlayer(DEFAULT_UPGRADES)).toEqual(DEFAULT_UPGRADES);
    expect(botUpgradesForPlayer({ sturdy: 4, spring: 4, wheels: 4 })).toEqual({
      sturdy: 2,
      spring: 2,
      wheels: 2,
    });
  });

  it('describes wealth status and validates persisted upgrades', () => {
    expect(getWealthStatus(DEFAULT_UPGRADES).title).toBe('Máma je na mizině');
    expect(getWealthStatus({ sturdy: 4, spring: 4, wheels: 4 }).title).toBe(
      'Král pískoviště',
    );
    expect(sanitizeUpgrades({ sturdy: 2, spring: 9, wheels: -1 })).toEqual({
      sturdy: 2,
      spring: 4,
      wheels: 0,
    });
    expect(sanitizeUpgrades({ sturdy: 'bad', spring: 1, wheels: 1 })).toBe(
      undefined,
    );
    expect(sanitizeUpgrades(null)).toBeUndefined();
  });

  it('spends bot money deterministically, balances stats, and stops when broke or maxed', () => {
    const broke = spendBotMoney('bot-1', DEFAULT_ECONOMY, 7);
    expect(broke.bought).toEqual([]);
    expect(broke.economy).toEqual(DEFAULT_ECONOMY);

    // 140 Kč buys two Lv 1 upgrades (60 + 60) with 20 Kč left over
    const twoBuys = spendBotMoney(
      'bot-1',
      { money: 140, upgrades: DEFAULT_UPGRADES },
      0,
    );
    expect(twoBuys.bought).toEqual(['sturdy', 'wheels']);
    expect(twoBuys.economy).toEqual({
      money: 20,
      upgrades: { sturdy: 1, spring: 0, wheels: 1 },
    });

    // Different bots break ties differently at the same seed
    const bot3 = spendBotMoney(
      'bot-3',
      { money: 70, upgrades: DEFAULT_UPGRADES },
      0,
    );
    expect(bot3.bought).toEqual(['spring']);
    expect(bot3.economy.money).toBe(10);

    // Never overspends past MAX_UPGRADE_LEVEL
    const maxed = spendBotMoney(
      'bot-2',
      {
        money: 5000,
        upgrades: {
          sturdy: MAX_UPGRADE_LEVEL,
          spring: MAX_UPGRADE_LEVEL,
          wheels: MAX_UPGRADE_LEVEL,
        },
      },
      3,
    );
    expect(maxed.bought).toEqual([]);
    expect(maxed.economy.money).toBe(5000);
  });

  it('sanitizes persisted racer and bot economies', () => {
    expect(
      sanitizeEconomy({
        money: 85.9,
        upgrades: { sturdy: 1, spring: 2, wheels: 0 },
      }),
    ).toEqual({
      money: 85,
      upgrades: { sturdy: 1, spring: 2, wheels: 0 },
    });
    expect(sanitizeEconomy({ money: -5, upgrades: DEFAULT_UPGRADES })).toBe(
      undefined,
    );
    expect(sanitizeEconomy({ money: 10, upgrades: null })).toBeUndefined();

    expect(
      sanitizeBotEconomies({
        'bot-1': { money: 40, upgrades: { sturdy: 1, spring: 0, wheels: 0 } },
        'bot-2': 'broken',
      }),
    ).toEqual({
      'bot-1': { money: 40, upgrades: { sturdy: 1, spring: 0, wheels: 0 } },
      'bot-2': DEFAULT_ECONOMY,
      'bot-3': DEFAULT_ECONOMY,
      // Those who are not in the save yet start like the first ones
      'bot-4': { money: 40, upgrades: { sturdy: 1, spring: 0, wheels: 0 } },
      'bot-5': DEFAULT_ECONOMY,
    });
    expect(sanitizeBotEconomies({})).toBeUndefined();
    expect(sanitizeBotEconomies([])).toBeUndefined();
    expect(sanitizeBotEconomies(null)).toBeUndefined();
  });
});
