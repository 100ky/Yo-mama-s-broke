import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_KEY_BINDINGS } from '../input/keyBindings';
import {
  exportSaveCode,
  importSaveCode,
  loadSave,
  type SaveData,
  writeSave,
} from './saveStorage';

const NOTHING: SaveData = { version: 2, bestLapsMs: {}, muted: false };
const SAVE: SaveData = {
  version: 2,
  bestLapsMs: { snack: 15_000, aquarium: 17_500 },
  muted: true,
  isMusicOff: true,
  autoGas: true,
  touchSteerMode: 'buttons',
  toy: 'duck',
  toy2: 'robot',
  trackId: 'aquarium',
  playerCount: 2,
  keyBindings: DEFAULT_KEY_BINDINGS,
  money: 195,
  upgrades: { sturdy: 2, spring: 1, wheels: 0 },
  p2Money: 80,
  p2Upgrades: { sturdy: 0, spring: 1, wheels: 1 },
  botEconomies: {
    'bot-1': { money: 25, upgrades: { sturdy: 1, spring: 0, wheels: 0 } },
    'bot-2': { money: 50, upgrades: { sturdy: 0, spring: 0, wheels: 1 } },
    'bot-3': { money: 10, upgrades: { sturdy: 0, spring: 1, wheels: 0 } },
    'bot-4': { money: 5, upgrades: { sturdy: 1, spring: 1, wheels: 0 } },
    'bot-5': { money: 0, upgrades: { sturdy: 0, spring: 2, wheels: 0 } },
  },
  paint: 'gold',
  p2Paint: 'mint',
  unlockedPaints: ['classic', 'mint', 'gold'],
  stats: { races: 12, wins: 5, cupsWon: 2 },
};

describe('saved game', () => {
  let stored: string | null;

  beforeEach(() => {
    stored = null;
    vi.stubGlobal('window', {
      atob,
      btoa,
      localStorage: {
        getItem: () => stored,
        setItem: (_key: string, value: string) => {
          stored = value;
        },
      },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('comes back as it was written', () => {
    expect(loadSave()).toEqual(NOTHING);
    writeSave(SAVE);
    expect(loadSave()).toEqual(SAVE);
  });

  it('keeps the record from the time of the only track', () => {
    stored = JSON.stringify({ version: 1, bestLapMs: 20_312, muted: true });
    expect(loadSave()).toEqual({
      version: 2,
      bestLapsMs: { 'living-room': 20_312 },
      muted: true,
    });
    stored = JSON.stringify({ version: 1, bestLapMs: null, muted: false });
    expect(loadSave()).toEqual(NOTHING);
  });

  it.each([
    'nonsense',
    'null',
    '[]',
    '{"version":7,"bestLapsMs":{"snack":1}}',
    '{"version":2,"bestLapsMs":null}',
    '{"version":2,"bestLapsMs":{"snack":"fast"}}',
    '{"version":2,"toy":8,"trackId":{}}',
  ])('survives a damaged save: %s', (damaged) => {
    stored = damaged;
    expect(loadSave()).toEqual(NOTHING);
  });

  it('ignores malformed keyBindings while keeping the rest of the save', () => {
    stored = JSON.stringify({
      version: 2,
      bestLapsMs: { snack: 15_000 },
      muted: false,
      playerCount: 3,
      touchSteerMode: 'wheel',
      keyBindings: [{ gas: 'KeyW' }],
    });
    expect(loadSave()).toEqual({
      version: 2,
      bestLapsMs: { snack: 15_000 },
      muted: false,
    });
  });

  it('ignores malformed p2 wallet and bot economies while keeping valid fields', () => {
    stored = JSON.stringify({
      version: 2,
      bestLapsMs: { snack: 15_000 },
      muted: false,
      money: 100,
      p2Money: -20,
      p2Upgrades: { sturdy: 'bad' },
      botEconomies: { 'bot-1': { money: 'oops' } },
    });
    expect(loadSave()).toEqual({
      version: 2,
      bestLapsMs: { snack: 15_000 },
      muted: false,
      money: 100,
    });
  });

  it('travels to another device as a code', () => {
    const code = exportSaveCode(SAVE);
    expect(importSaveCode(` ${code}\n`)).toEqual(SAVE);
    expect(loadSave()).toEqual(SAVE);

    expect(importSaveCode('nonsense')).toBeNull();
    expect(loadSave()).toEqual(SAVE);
  });

  it('keeps Czech diacritics in nickname when exported and imported', () => {
    const withDiacritics: SaveData = { ...SAVE, nickname: 'Tomáš Černý' };
    const code = exportSaveCode(withDiacritics);
    expect(importSaveCode(code)).toEqual(withDiacritics);
    expect(loadSave()).toEqual(withDiacritics);
  });
});
