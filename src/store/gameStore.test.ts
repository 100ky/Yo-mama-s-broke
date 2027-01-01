import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_KEY_BINDINGS } from '../input/keyBindings';
import { AQUARIUM_TRACK, SNACK_TRACK, TRACKS } from '../sim/tracks';
import {
  getBestLapMs,
  getPlayerToy,
  getSecondPlayerToy,
  useGameStore,
} from './gameStore';

const store = () => useGameStore.getState();

describe('lap records', () => {
  beforeEach(() => {
    useGameStore.setState({ track: SNACK_TRACK, bestLapsMs: {} });
    store().startRace();
  });

  it('takes the first lap ever as the record', () => {
    expect(getBestLapMs(store())).toBeNull();
    store().completeLap(20_000);
    expect(store()).toMatchObject({
      bestLapsMs: { snack: 20_000 },
      lastLapDeltaMs: null,
      isNewRecord: true,
    });
  });

  it('measures every lap against the record it had to beat', () => {
    store().completeLap(20_000);
    store().completeLap(20_300);
    expect(store().lastLapDeltaMs).toBe(300);
    expect(getBestLapMs(store())).toBe(20_000);
    store().completeLap(19_500);
    expect(store().lastLapDeltaMs).toBe(-500);
    expect(getBestLapMs(store())).toBe(19_500);
  });

  it('has a record of its own for every track', () => {
    store().completeLap(15_000);
    store().pickTrack(AQUARIUM_TRACK);
    store().startRace();
    expect(getBestLapMs(store())).toBeNull();

    store().completeLap(17_000);
    expect(store()).toMatchObject({ lastLapDeltaMs: null, isNewRecord: true });
    expect(getBestLapMs(store())).toBe(17_000);
    store().pickTrack(SNACK_TRACK);
    expect(getBestLapMs(store())).toBe(15_000);
  });

  it('starts anew on a track that has been made longer', () => {
    useGameStore.setState({
      track: AQUARIUM_TRACK,
      bestLapsMs: { snack: 15_000, aquarium: 17_000 },
    });
    expect(getBestLapMs(store())).toBeNull();

    store().completeLap(36_000);
    expect(store()).toMatchObject({ lastLapDeltaMs: null, isNewRecord: true });
    expect(getBestLapMs(store())).toBe(36_000);
    // Nothing that has been saved is lost
    expect(store().bestLapsMs).toMatchObject({
      snack: 15_000,
      aquarium: 17_000,
    });
  });

  it('keeps the record but not the laps when a new race starts', () => {
    store().completeLap(20_000);
    const { raceId } = store();
    store().startRace();
    expect(store()).toMatchObject({
      phase: 'racing',
      raceId: raceId + 1,
      bestLapsMs: { snack: 20_000 },
      isNewRecord: false,
      lapTimesMs: [],
    });

    store().completeLap(20_001);
    expect(store().isNewRecord).toBe(false);
  });
});

describe('picks in the menu', () => {
  /** What a freshly loaded page offers after the given save. */
  async function open(save: string | null) {
    const written: string[] = [];
    vi.stubGlobal('window', {
      localStorage: {
        getItem: () => save,
        setItem: (_key: string, value: string) => written.push(value),
      },
    });
    vi.resetModules();
    const fresh = await import('./gameStore');
    return { state: fresh.useGameStore.getState, written };
  }

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('begin with the first toy and track', async () => {
    const { state } = await open(null);
    expect(getPlayerToy(state())).toBe('tin-car');
    expect(state().track.id).toBe(TRACKS[0].id);
  });

  it('come back with the page', async () => {
    const { state, written } = await open(null);
    state().pickToy('robot');
    state().pickTrack(AQUARIUM_TRACK);
    expect(getPlayerToy(state())).toBe('robot');

    const { state: later } = await open(written.at(-1) ?? null);
    expect(getPlayerToy(later())).toBe('robot');
    expect(later().track.id).toBe(AQUARIUM_TRACK.id);
  });

  it('do without a toy or a track that is not there any more', async () => {
    const { state } = await open(
      '{"version":2,"toy":"tank","trackId":"garage"}',
    );
    expect(getPlayerToy(state())).toBe('tin-car');
    expect(state().track.id).toBe(TRACKS[0].id);
  });
});

describe('results', () => {
  it('are gone when another race starts', () => {
    store().startRace();
    useGameStore.setState({ place: 1 });
    store().finishRace([{ id: 'duck', totalMs: 60_000 }]);
    expect(store().phase).toBe('finished');
    expect(store().standings).toHaveLength(1);

    store().startRace();
    expect(store()).toMatchObject({
      phase: 'racing',
      standings: [],
      place: store().racers.length,
    });
  });
});

describe('two-player mode and keybindings', () => {
  beforeEach(() => {
    store().setPlayerCount(1);
    store().pickToy('tin-car');
    store().pickSecondToy('duck');
    store().resetKeyBindings();
    useGameStore.setState({ track: SNACK_TRACK, bestLapsMs: {} });
  });

  it('swaps toys when picking the other player toy and persists mode', () => {
    store().setPlayerCount(2);
    expect(store().playerCount).toBe(2);
    expect(getPlayerToy(store())).toBe('tin-car');
    expect(getSecondPlayerToy(store())).toBe('duck');
    expect(store().racers).toHaveLength(6);

    store().pickToy('duck');
    expect(getPlayerToy(store())).toBe('duck');
    expect(getSecondPlayerToy(store())).toBe('tin-car');

    store().pickSecondToy('duck');
    expect(getPlayerToy(store())).toBe('tin-car');
    expect(getSecondPlayerToy(store())).toBe('duck');
  });

  it('updates and resets keybindings cleanly', () => {
    store().bindControlKey(1, 'reset', 'KeyB');
    expect(store().keyBindings[0].reset).toBe('KeyB');
    store().resetKeyBindings();
    expect(store().keyBindings).toEqual(DEFAULT_KEY_BINDINGS);
  });

  it('tracks laps and records for both players', () => {
    store().setPlayerCount(2);
    store().startRace();
    store().completeLap(18_000, 1);
    store().completeLap(17_200, 2);
    expect(store().lapTimesMs).toEqual([18_000]);
    expect(store().p2LapTimesMs).toEqual([17_200]);
    expect(store().p2LastLapDeltaMs).toBe(-800);
    expect(getBestLapMs(store())).toBe(17_200);
    expect(store().isNewRecord).toBe(true);
  });
});

describe('poverty economy and garage upgrades', () => {
  beforeEach(() => {
    store().resetProgress();
    store().setPlayerCount(1);
    store().startRace();
  });

  it('pays prize money once per race even as bots finish later', () => {
    expect(store().money).toBe(0);
    store().finishRace([
      { id: 'player', totalMs: 45_000 },
      { id: 'bot-1', totalMs: null },
    ]);
    expect(store().money).toBe(120);
    expect(store().lastPayout).toBe(120);

    // Second call when bot finishes must NOT double-pay
    store().finishRace([
      { id: 'player', totalMs: 45_000 },
      { id: 'bot-1', totalMs: 47_000 },
    ]);
    expect(store().money).toBe(120);
  });

  it('buys upgrades when affordable and resets back to broke', () => {
    expect(store().buyUpgrade('sturdy')).toBe(false);
    useGameStore.setState({ money: 100 });
    expect(store().buyUpgrade('sturdy')).toBe(true);
    expect(store().money).toBe(40);
    expect(store().upgrades).toEqual({ sturdy: 1, spring: 0, wheels: 0 });
    expect(store().buyUpgrade('sturdy')).toBe(false);

    store().resetProgress();
    expect(store().money).toBe(0);
    expect(store().upgrades).toEqual({ sturdy: 0, spring: 0, wheels: 0 });
    expect(store().p2Money).toBe(0);
    expect(store().p2Upgrades).toEqual({ sturdy: 0, spring: 0, wheels: 0 });
    expect(store().botEconomies['bot-1'].money).toBe(0);
  });

  it('tracks independent P1/P2 wallets and bot prize spending without double payout', () => {
    store().setPlayerCount(2);
    store().startRace();

    // P2 finishes 1st (120 Kč), bot-1 2nd (70 Kč -> buys 1 Lv 1 for 60, keeps 10),
    // P1 3rd (45 Kč), bot-2 4th (30 Kč -> cannot buy yet)
    const standings = [
      { id: 'player-2', totalMs: 40_000 },
      { id: 'bot-1', totalMs: 41_000 },
      { id: 'player', totalMs: 42_000 },
      { id: 'bot-2', totalMs: 43_000 },
    ];
    store().finishRace(standings);
    expect(store().money).toBe(45);
    expect(store().lastPayout).toBe(45);
    expect(store().p2Money).toBe(120);
    expect(store().p2LastPayout).toBe(120);
    expect(store().lastBotPayouts).toEqual({ 'bot-1': 70, 'bot-2': 30 });
    expect(store().lastBotBought['bot-1']).toHaveLength(1);
    expect(store().lastBotBought['bot-2']).toEqual([]);
    expect(store().botEconomies['bot-1'].money).toBe(10);
    expect(store().botEconomies['bot-2'].money).toBe(30);

    // Late finish call must not double-pay or re-shop bots
    store().finishRace(standings);
    expect(store().p2Money).toBe(120);
    expect(store().botEconomies['bot-1'].money).toBe(10);

    // P2 buys independently from P1
    expect(store().buyUpgrade('spring', 1)).toBe(false);
    expect(store().buyUpgrade('spring', 2)).toBe(true);
    expect(store().p2Money).toBe(60);
    expect(store().p2Upgrades.spring).toBe(1);
    expect(store().upgrades.spring).toBe(0);
    expect(store().money).toBe(45);

    store().resetProgress();
    expect(store().p2Money).toBe(0);
    expect(store().p2Upgrades).toEqual({ sturdy: 0, spring: 0, wheels: 0 });
    expect(store().botEconomies['bot-1']).toEqual({
      money: 0,
      upgrades: { sturdy: 0, spring: 0, wheels: 0 },
    });
  });
});

describe('make-way championship', () => {
  beforeEach(() => {
    store().resetProgress();
    store().setPlayerCount(1);
    store().pickTrack(SNACK_TRACK);
    store().setGameMode('make-way');
    store().setMakeWayTargetScore(10);
  });

  afterEach(() => {
    store().setGameMode('classic');
  });

  it('preserves classicTrack when toggling modes and starting a tournament', () => {
    expect(store().classicTrack.id).toBe(SNACK_TRACK.id);
    expect(store().track.id).toBe(SNACK_TRACK.id);

    store().startRace();
    expect(store().phase).toBe('building');
    expect(store().makeWay?.round).toBe(1);
    expect(store().makeWay?.draftOptions).toHaveLength(3);

    store().setGameMode('classic');
    expect(store().track.id).toBe(SNACK_TRACK.id);
  });

  it('drafts 1 mod in 1P and 2 mods in 2P before launching the race', () => {
    store().startRace();
    const first = store().makeWay?.draftOptions[0];
    expect(first).toBeDefined();
    if (first) store().pickDraftMod(first);
    expect(store().phase).toBe('racing');
    expect(store().makeWay?.mods).toHaveLength(1);

    store().setPlayerCount(2);
    store().startRace();
    const p1Pick = store().makeWay?.draftOptions[0];
    if (p1Pick) store().pickDraftMod(p1Pick);
    expect(store().phase).toBe('building');
    expect(store().makeWay?.draftTurn).toBe(2);
    expect(store().makeWay?.mods).toHaveLength(1);

    const p2Pick = store().makeWay?.draftOptions[0];
    if (p2Pick) store().pickDraftMod(p2Pick);
    expect(store().phase).toBe('racing');
    expect(store().makeWay?.mods.length).toBeGreaterThanOrEqual(1);
  });

  it('scores rounds with bonuses, pays tournament prize once, and builds next round', () => {
    store().startRace();
    const pick = store().makeWay?.draftOptions[0];
    if (pick) store().pickDraftMod(pick);

    // Round 1: player gets 1st (+5) + checkpoint (+1) + no-fall (+1) = 7 pts
    const r1Standings = [
      { id: 'player', totalMs: 12_000 },
      { id: 'bot-1', totalMs: 12_500 },
      { id: 'bot-2', totalMs: 13_000 },
      { id: 'bot-3', totalMs: 14_000 },
    ];
    store().finishRace(r1Standings, {
      checkpointLeaders: ['player'],
      rescuedCarIds: ['bot-3'],
    });
    expect(store().phase).toBe('finished');
    expect(store().makeWay?.scores.player).toBe(7);
    expect(store().makeWay?.winnerId).toBeNull();
    expect(store().makeWay?.roundPayout).toBe(30);
    expect(store().money).toBe(30);

    // Next round (even round -> bot adds 1 mod in 1P mode)
    store().nextMakeWayRound();
    expect(store().phase).toBe('building');
    expect(store().makeWay?.round).toBe(2);
    expect(store().makeWay?.botAddedMod).not.toBeNull();
    expect(store().makeWay?.mods.length).toBeGreaterThanOrEqual(2);

    const r2Pick = store().makeWay?.draftOptions[0];
    if (r2Pick) store().pickDraftMod(r2Pick);
    store().finishRace(r1Standings, {
      checkpointLeaders: ['player'],
      rescuedCarIds: [],
    });
    expect(store().makeWay?.scores.player).toBe(14);
    expect(store().makeWay?.winnerId).toBe('player');
    expect(store().makeWay?.tournamentBonus).toBe(150);
    expect(store().money).toBe(30 + 30 + 150);

    // Guard against double payout on late bot finish
    store().finishRace(r1Standings);
    expect(store().money).toBe(210);
  });
});

describe('grand prix cup', () => {
  beforeEach(() => {
    store().resetProgress();
    store().setPlayerCount(1);
    store().pickTrack(AQUARIUM_TRACK);
    useGameStore.setState({ bestLapsMs: {} });
    store().setGameMode('cup');
  });

  afterEach(() => {
    store().setGameMode('classic');
  });

  it('switches to track 0 while preserving classicTrack and restores it on toggle', () => {
    expect(store().classicTrack.id).toBe(AQUARIUM_TRACK.id);
    expect(store().track.id).toBe(TRACKS[0].id);

    store().pickTrack(TRACKS[2]);
    expect(store().track.id).toBe(TRACKS[2].id);
    expect(store().classicTrack.id).toBe(AQUARIUM_TRACK.id);

    store().setGameMode('classic');
    expect(store().track.id).toBe(AQUARIUM_TRACK.id);
  });

  it('runs all 4 tracks sequentially, saves lap records, awards final bonus once, and cleans up on menu', () => {
    store().startRace();
    expect(store().phase).toBe('racing');
    expect(store().track.id).toBe(TRACKS[0].id);
    expect(store().cup?.raceIndex).toBe(0);
    expect(store().cup?.totalRaces).toBe(TRACKS.length);

    const standings = [
      { id: 'player', totalMs: 40_000 },
      { id: 'bot-1', totalMs: 41_000 },
      { id: 'bot-2', totalMs: 42_000 },
      { id: 'bot-3', totalMs: 43_000 },
      { id: 'bot-4', totalMs: 44_000 },
      { id: 'bot-5', totalMs: 45_000 },
    ];

    for (let i = 0; i < TRACKS.length; i += 1) {
      expect(store().track.id).toBe(TRACKS[i].id);
      expect(store().cup?.raceIndex).toBe(i);

      store().completeLap(15_000 + i * 1_000);
      expect(getBestLapMs(store())).toBe(15_000 + i * 1_000);

      store().finishRace(standings);
      expect(store().phase).toBe('finished');
      expect(store().cup?.scores.player).toBe((i + 1) * 10);
      expect(store().cup?.racePayout).toBe(120);

      if (i < TRACKS.length - 1) {
        expect(store().cup?.winnerId).toBeNull();
        expect(store().cup?.cupBonus).toBe(0);
        store().nextCupRace();
        expect(store().phase).toBe('racing');
      } else {
        expect(store().cup?.winnerId).toBe('player');
        expect(store().cup?.cupBonus).toBe(240);
        expect(store().money).toBe(TRACKS.length * 120 + 240);
        expect(store().lastBotPayouts['bot-1']).toBe(70 + 150);
        expect(store().lastBotBought['bot-1'].length).toBeGreaterThan(0);

        // Guard against double payout on late bot finish
        store().finishRace(standings);
        expect(store().money).toBe(TRACKS.length * 120 + 240);
      }
    }

    store().returnToMenu();
    expect(store().cup).toBeNull();
    expect(store().track.id).toBe(AQUARIUM_TRACK.id);
  });
});

describe('save backup export and import', () => {
  beforeEach(() => {
    vi.stubGlobal('window', {
      atob,
      btoa,
      localStorage: {
        getItem: () => null,
        setItem: () => {},
      },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('restores progress, records, and Czech nickname from an exported code', () => {
    store().setNickname('Tomáš Černý');
    useGameStore.setState({
      money: 420,
      upgrades: { sturdy: 2, spring: 1, wheels: 3 },
      bestLapsMs: { snack: 28_500 },
    });

    const code = store().exportSave();
    store().resetProgress();
    store().setNickname('');
    useGameStore.setState({ bestLapsMs: {} });

    expect(store().importSave(code)).toBe(true);
    expect(store().money).toBe(420);
    expect(store().upgrades).toEqual({ sturdy: 2, spring: 1, wheels: 3 });
    expect(store().bestLapsMs).toEqual({ snack: 28_500 });
    expect(store().nickname).toBe('Tomáš Černý');
  });

  it('returns false and leaves state untouched for an invalid backup code', () => {
    useGameStore.setState({ money: 150 });
    expect(store().importSave('not-a-valid-backup')).toBe(false);
    expect(store().money).toBe(150);
  });
});

describe('Lakovna paint finishes and career stats', () => {
  beforeEach(() => {
    store().resetProgress();
    useGameStore.setState({
      stats: { races: 0, wins: 0, cupsWon: 0 },
      payoutAwardedRaceId: -1,
    });
  });

  it('buys, unlocks, and equips paints across players', () => {
    expect(store().selectOrBuyPaint('mint', 1)).toBe(false);
    expect(store().paint).toBe('classic');

    useGameStore.setState({ money: 200 });
    expect(store().selectOrBuyPaint('mint', 1)).toBe(true);
    expect(store().money).toBe(20);
    expect(store().paint).toBe('mint');
    expect(store().unlockedPaints).toContain('mint');

    // Once unlocked, equipping it for P2 costs nothing
    expect(store().selectOrBuyPaint('mint', 2)).toBe(true);
    expect(store().p2Paint).toBe('mint');
  });

  it('counts completed races and wins once per raceId', () => {
    store().startRace();
    const standings = [
      { id: 'player', totalMs: 30_000 },
      { id: 'bot-1', totalMs: 31_000 },
    ];
    store().finishRace(standings);
    store().finishRace(standings);
    expect(store().stats).toEqual({ races: 1, wins: 1, cupsWon: 0 });
  });
});

describe('online championship lifecycle', () => {
  beforeEach(() => {
    store().resetProgress();
    useGameStore.setState({
      stats: { races: 0, wins: 0, cupsWon: 0 },
      payoutAwardedRaceId: -1,
    });
  });

  it('waits for authoritative cup-scored, pays out once, and cleans up on lobby exit', () => {
    const fakeSession = {
      init: async () => {},
      step: () => ({
        tick: 0,
        race: { totalLaps: 3, countdownTicks: 0, timeMs: 0 },
        cars: [],
        pickups: [],
        hazards: [],
        movables: [],
      }),
      restart: () => {},
      getTick: () => 0,
      getPreviousSnapshot: () => ({
        tick: 0,
        race: { totalLaps: 3, countdownTicks: 0, timeMs: 0 },
        cars: [],
        pickups: [],
        hazards: [],
        movables: [],
      }),
      getCurrentSnapshot: () => ({
        tick: 0,
        race: { totalLaps: 3, countdownTicks: 0, timeMs: 0 },
        cars: [],
        pickups: [],
        hazards: [],
        movables: [],
      }),
      dispose: () => {},
    };
    const racers = [
      { id: 'p-1', name: 'Pepa', toy: 'tin-car' as const },
      { id: 'p-2', name: 'Karel', toy: 'duck' as const },
    ];
    const upgrades = [
      { sturdy: 0, spring: 0, wheels: 0 },
      { sturdy: 0, spring: 0, wheels: 0 },
    ];

    store().startOnlineRace({
      roomCode: 'ABCD',
      playerId: 'p-1',
      isHost: false,
      allowUpgrades: false,
      track: TRACKS[TRACKS.length - 1],
      racers,
      racerUpgrades: upgrades,
      session: fakeSession,
      cup: {
        raceIndex: TRACKS.length - 1,
        totalRaces: TRACKS.length,
        trackIds: TRACKS.map((t) => t.id),
        scores: { 'p-1': 30, 'p-2': 18 },
      },
    });
    expect(store().gameMode).toBe('cup');
    expect(store().cup?.raceIndex).toBe(TRACKS.length - 1);

    // Local finishRace waits without awarding money or incrementing stats
    store().finishRace([
      { id: 'p-1', totalMs: 25_000 },
      { id: 'p-2', totalMs: null },
    ]);
    expect(store().money).toBe(0);
    expect(store().stats.races).toBe(0);
    expect(store().cup?.lastRace).toEqual([]);

    // Authoritative cup-scored updates scores, payouts (120 + 240 = 360), and cupsWon
    const payload = {
      raceIndex: TRACKS.length - 1,
      standings: [
        { id: 'p-1', totalMs: 25_000 },
        { id: 'p-2', totalMs: 27_000 },
      ],
      scores: { 'p-1': 40, 'p-2': 24 },
      lastRace: [
        {
          id: 'p-1',
          place: 1,
          racePoints: 10,
          prevScore: 30,
          newScore: 40,
        },
        {
          id: 'p-2',
          place: 2,
          racePoints: 6,
          prevScore: 18,
          newScore: 24,
        },
      ],
      cupOrder: ['p-1', 'p-2'],
      winnerId: 'p-1',
    };
    store().applyOnlineCupScore(payload);
    expect(store().money).toBe(360);
    expect(store().cup?.racePayout).toBe(120);
    expect(store().cup?.cupBonus).toBe(240);
    expect(store().cup?.winnerId).toBe('p-1');
    expect(store().stats).toEqual({ races: 1, wins: 1, cupsWon: 1 });

    // Duplicate cup-scored and later finishRace calls cannot double-pay or overwrite standings
    store().applyOnlineCupScore(payload);
    store().finishRace([
      { id: 'p-2', totalMs: 24_000 },
      { id: 'p-1', totalMs: 25_000 },
    ]);
    expect(store().money).toBe(360);
    expect(store().standings[0].id).toBe('p-1');

    // Exiting back to lobby resets cup mode cleanly
    store().exitOnlineToLobby();
    expect(store().gameMode).toBe('classic');
    expect(store().cup).toBeNull();
    expect(store().online).toBeNull();
  });
});
