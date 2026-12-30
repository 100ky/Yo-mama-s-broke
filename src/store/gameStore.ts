import { create } from 'zustand';
import {
  bindKey,
  type ControlAction,
  DEFAULT_KEY_BINDINGS,
  type PlayerId,
  type PlayerKeyBindings,
} from '../input/keyBindings';
import {
  appendTrackMod,
  buildModdedClassicTrack,
  DEFAULT_TARGET_SCORE,
  getRoundPrizeForPlace,
  getTournamentPrizeForPlace,
  pickBotMod,
  type RoundBonuses,
  type RoundScoreEntry,
  rollModDraftOptions,
  scoreMakeWayRound,
  type TargetScore,
} from '../sim/makeWay';
import {
  lineUpRacers,
  type RacerDefinition,
  TOYS,
  type ToyKind,
} from '../sim/racers';
import type { Standing } from '../sim/standings';
import type { TrackDefinition, TrackMod } from '../sim/track';
import { TRACKS } from '../sim/tracks';
import {
  COUNTDOWN_TICKS,
  FIXED_DT,
  type ItemKind,
  PLAYER_CAR_ID,
  SECOND_PLAYER_CAR_ID,
} from '../sim/types';
import {
  type BotEconomies,
  buildFromUpgrades,
  DEFAULT_BOT_ECONOMIES,
  DEFAULT_ECONOMY,
  DEFAULT_UPGRADES,
  getPrizeForPlace,
  getUpgradeCost,
  type RacerEconomy,
  spendBotMoney,
  type UpgradeLevels,
  type UpgradeStat,
} from '../sim/upgrades';
import { loadSave, writeSave } from './saveStorage';

export type GamePhase = 'menu' | 'building' | 'racing' | 'paused' | 'finished';
export type GameMode = 'classic' | 'make-way';

export interface MakeWayState {
  round: number;
  targetScore: TargetScore;
  mods: readonly TrackMod[];
  scores: Readonly<Record<string, number>>;
  draftOptions: readonly TrackMod[];
  draftTurn: 1 | 2;
  draftSeed: number;
  botAddedMod: TrackMod | null;
  lastRound: readonly RoundScoreEntry[];
  roundPayout: number;
  tournamentBonus: number;
  p2RoundPayout: number;
  p2TournamentBonus: number;
  winnerId: string | null;
  isTieBreak: boolean;
  tournamentOrder: readonly string[];
}

export interface GameTelemetry {
  speedKmh: number;
  isDrifting: boolean;
  fps: number;
  /**
   * Seconds left until GO, 0 once the race is running. The toys are only being
   * put on the grid before the last three.
   */
  countdown: number;
  /** Running time of the current lap. */
  lapTimeMs: number;
  /** Current place of the player, 1 for the leader. */
  place: number;
  isWrongWay: boolean;
  heldItem?: ItemKind | null;
  isBoosting?: boolean;
  damageMask?: number;
  hp?: number;
  maxHp?: number;
  wear?: number;
  p2SpeedKmh?: number;
  p2IsDrifting?: boolean;
  p2LapTimeMs?: number;
  p2Place?: number;
  p2IsWrongWay?: boolean;
  p2HeldItem?: ItemKind | null;
  p2IsBoosting?: boolean;
  p2DamageMask?: number;
  p2Hp?: number;
  p2MaxHp?: number;
  p2Wear?: number;
}

export interface GameStoreState {
  phase: GamePhase;
  speedKmh: number;
  isDrifting: boolean;
  fps: number;
  countdown: number;
  lapTimeMs: number;
  place: number;
  isWrongWay: boolean;
  heldItem: ItemKind | null;
  isBoosting: boolean;
  damageMask: number;
  hp: number;
  maxHp: number;
  wear: number;
  p2SpeedKmh: number;
  p2IsDrifting: boolean;
  p2LapTimeMs: number;
  p2Place: number;
  p2IsWrongWay: boolean;
  p2HeldItem: ItemKind | null;
  p2IsBoosting: boolean;
  p2DamageMask: number;
  p2Hp: number;
  p2MaxHp: number;
  p2Wear: number;
  muted: boolean;
  /** The tunes are off while the toys still sound. */
  isMusicOff: boolean;
  /** Wallet balance earned by player 1 [Kč]. */
  money: number;
  /** Player 1 garage upgrade levels; everyone starts broke (0/0/0). */
  upgrades: UpgradeLevels;
  /** Prize money paid out to player 1 for the just-finished race. */
  lastPayout: number;
  /** Wallet balance earned by player 2 [Kč]. */
  p2Money: number;
  /** Player 2 garage upgrade levels; everyone starts broke (0/0/0). */
  p2Upgrades: UpgradeLevels;
  /** Prize money paid out to player 2 for the just-finished race. */
  p2LastPayout: number;
  /** Individual wallets and upgrade levels for every bot. */
  botEconomies: BotEconomies;
  /** Prize money earned by each bot in the just-finished race. */
  lastBotPayouts: Readonly<Record<string, number>>;
  /** Upgrades bought by each bot right after the just-finished race. */
  lastBotBought: Readonly<Record<string, readonly UpgradeStat[]>>;
  /** Guards against paying prize money twice when bots finish later. */
  payoutAwardedRaceId: number;
  /** Number of local human players on PC. */
  playerCount: 1 | 2;
  /** Selected toy for player 2 (used in 2-player mode). */
  secondToy: ToyKind;
  /** Which player picked a toy most recently (shown in the menu portrait). */
  lastPickedPlayer: 1 | 2;
  keyBindings: PlayerKeyBindings;
  /** Saved classic track so toggling modes keeps the player's pick. */
  classicTrack: TrackDefinition;
  gameMode: GameMode;
  makeWayTargetScore: TargetScore;
  makeWay: MakeWayState | null;
  /** The picked track, which the engine shows. */
  track: TrackDefinition;
  /** Everybody in the race, in grid order; human players have their picked toys. */
  racers: readonly RacerDefinition[];
  /** Changes when the toys go back to the grid, which the engine takes care of. */
  raceId: number;
  /** Laps completed in the current race. */
  lapTimesMs: readonly number[];
  /** Last lap against the record it had to beat; null if there was none. */
  lastLapDeltaMs: number | null;
  p2LapTimesMs: readonly number[];
  p2LastLapDeltaMs: number | null;
  /** Saved records of all tracks; getBestLapMs picks the current one. */
  bestLapsMs: Readonly<Record<string, number>>;
  /** The current race has set the record. */
  isNewRecord: boolean;
  /** Results from the winner to the last racer, empty until all humans finish. */
  standings: readonly Standing[];
  buyUpgrade: (stat: UpgradeStat, player?: 1 | 2) => boolean;
  resetProgress: () => void;
  setPlayerCount: (count: 1 | 2) => void;
  pickToy: (toy: ToyKind) => void;
  pickSecondToy: (toy: ToyKind) => void;
  bindControlKey: (
    player: PlayerId,
    action: ControlAction,
    code: string,
  ) => void;
  resetKeyBindings: () => void;
  pickTrack: (track: TrackDefinition) => void;
  setGameMode: (mode: GameMode) => void;
  setMakeWayTargetScore: (score: TargetScore) => void;
  pickDraftMod: (mod: TrackMod) => void;
  nextMakeWayRound: () => void;
  startRace: () => void;
  togglePause: () => void;
  completeLap: (lapMs: number, player?: 1 | 2) => void;
  /** Opens the results; called again whenever another racer arrives. */
  finishRace: (standings: readonly Standing[], bonuses?: RoundBonuses) => void;
  returnToMenu: () => void;
  setTelemetry: (telemetry: GameTelemetry) => void;
  toggleMuted: () => void;
  toggleMusic: () => void;
}

/** Where the record of a track is saved. A track with another layout has a new one. */
function getRecordKey({ id, layout }: TrackDefinition): string {
  return layout === undefined ? id : `${id}-${layout}`;
}

/** Record of the picked track [ms], null as long as there is none. */
export function getBestLapMs({
  track,
  bestLapsMs,
}: Pick<GameStoreState, 'track' | 'bestLapsMs'>): number | null {
  return bestLapsMs[getRecordKey(track)] ?? null;
}

export function getPlayerToy({ racers }: GameStoreState): ToyKind {
  return racers.find(({ id }) => id === PLAYER_CAR_ID)?.toy ?? TOYS[0].kind;
}

export function getSecondPlayerToy({ secondToy }: GameStoreState): ToyKind {
  return secondToy;
}

export function getRacerUpgrades(
  state: Pick<GameStoreState, 'upgrades' | 'p2Upgrades' | 'botEconomies'>,
  id: string,
): UpgradeLevels {
  if (id === PLAYER_CAR_ID) return state.upgrades;
  if (id === SECOND_PLAYER_CAR_ID) return state.p2Upgrades;
  return state.botEconomies[id]?.upgrades ?? DEFAULT_UPGRADES;
}

function buildRacers(
  playerCount: 1 | 2,
  firstToy: ToyKind,
  secondToy: ToyKind,
): readonly RacerDefinition[] {
  return playerCount === 2
    ? lineUpRacers(firstToy, secondToy)
    : lineUpRacers(firstToy);
}

const save = loadSave();
const savedToy = TOYS.find(({ kind }) => kind === save.toy) ?? TOYS[0];
const savedToy2 =
  TOYS.find(({ kind }) => kind === save.toy2 && kind !== savedToy.kind) ??
  TOYS.find(({ kind }) => kind !== savedToy.kind) ??
  TOYS[1];
const savedPlayerCount: 1 | 2 = save.playerCount === 2 ? 2 : 1;

const initialClassicTrack =
  TRACKS.find(({ id }) => id === save.trackId) ?? TRACKS[0];

export const useGameStore = create<GameStoreState>((set, get) => ({
  phase: 'menu',
  speedKmh: 0,
  isDrifting: false,
  fps: 0,
  countdown: 0,
  lapTimeMs: 0,
  place: TOYS.length,
  isWrongWay: false,
  heldItem: null,
  isBoosting: false,
  damageMask: 0,
  hp: buildFromUpgrades(save.upgrades ?? DEFAULT_UPGRADES).maxHp,
  maxHp: buildFromUpgrades(save.upgrades ?? DEFAULT_UPGRADES).maxHp,
  wear: 0,
  p2SpeedKmh: 0,
  p2IsDrifting: false,
  p2LapTimeMs: 0,
  p2Place: TOYS.length,
  p2IsWrongWay: false,
  p2HeldItem: null,
  p2IsBoosting: false,
  p2DamageMask: 0,
  p2Hp: buildFromUpgrades(save.p2Upgrades ?? DEFAULT_UPGRADES).maxHp,
  p2MaxHp: buildFromUpgrades(save.p2Upgrades ?? DEFAULT_UPGRADES).maxHp,
  p2Wear: 0,
  muted: save.muted,
  isMusicOff: save.isMusicOff ?? false,
  money: save.money ?? 0,
  upgrades: save.upgrades ?? DEFAULT_UPGRADES,
  lastPayout: 0,
  p2Money: save.p2Money ?? 0,
  p2Upgrades: save.p2Upgrades ?? DEFAULT_UPGRADES,
  p2LastPayout: 0,
  botEconomies: save.botEconomies ?? DEFAULT_BOT_ECONOMIES,
  lastBotPayouts: {},
  lastBotBought: {},
  payoutAwardedRaceId: -1,
  playerCount: savedPlayerCount,
  secondToy: savedToy2.kind,
  lastPickedPlayer: 1,
  keyBindings: save.keyBindings ?? DEFAULT_KEY_BINDINGS,
  classicTrack: initialClassicTrack,
  gameMode: 'classic',
  makeWayTargetScore: DEFAULT_TARGET_SCORE,
  makeWay: null,
  track: initialClassicTrack,
  racers: buildRacers(savedPlayerCount, savedToy.kind, savedToy2.kind),
  raceId: 0,
  lapTimesMs: [],
  lastLapDeltaMs: null,
  p2LapTimesMs: [],
  p2LastLapDeltaMs: null,
  bestLapsMs: save.bestLapsMs,
  isNewRecord: false,
  standings: [],
  buyUpgrade: (stat, player = 1) => {
    const state = get();
    const money = player === 2 ? state.p2Money : state.money;
    const upgrades = player === 2 ? state.p2Upgrades : state.upgrades;
    const cost = getUpgradeCost(upgrades[stat]);
    if (cost === null || money < cost) return false;
    if (player === 2) {
      set({
        p2Money: money - cost,
        p2Upgrades: { ...upgrades, [stat]: upgrades[stat] + 1 },
      });
    } else {
      set({
        money: money - cost,
        upgrades: { ...upgrades, [stat]: upgrades[stat] + 1 },
      });
    }
    return true;
  },
  resetProgress: () =>
    set({
      money: 0,
      upgrades: DEFAULT_UPGRADES,
      lastPayout: 0,
      p2Money: 0,
      p2Upgrades: DEFAULT_UPGRADES,
      p2LastPayout: 0,
      botEconomies: DEFAULT_BOT_ECONOMIES,
      lastBotPayouts: {},
      lastBotBought: {},
    }),
  setPlayerCount: (count) =>
    set((state) => {
      if (state.playerCount === count) return state;
      const p1Toy = getPlayerToy(state);
      return {
        playerCount: count,
        lastPickedPlayer: count,
        racers: buildRacers(count, p1Toy, state.secondToy),
      };
    }),
  pickToy: (toy) =>
    set((state) => {
      const previousP1 = getPlayerToy(state);
      const nextP2 = toy === state.secondToy ? previousP1 : state.secondToy;
      return {
        secondToy: nextP2,
        lastPickedPlayer: 1,
        racers: buildRacers(state.playerCount, toy, nextP2),
      };
    }),
  pickSecondToy: (toy) =>
    set((state) => {
      const currentP1 = getPlayerToy(state);
      const nextP1 = toy === currentP1 ? state.secondToy : currentP1;
      return {
        secondToy: toy,
        lastPickedPlayer: 2,
        racers:
          state.playerCount === 2
            ? buildRacers(2, nextP1, toy)
            : buildRacers(1, nextP1, toy),
      };
    }),
  bindControlKey: (player, action, code) =>
    set((state) => {
      const next = bindKey(state.keyBindings, player, action, code);
      return next === state.keyBindings ? state : { keyBindings: next };
    }),
  resetKeyBindings: () => set({ keyBindings: DEFAULT_KEY_BINDINGS }),
  pickTrack: (track) => set({ classicTrack: track, track }),
  setGameMode: (mode) =>
    set((state) => ({
      gameMode: mode,
      makeWay: null,
      track: state.classicTrack,
    })),
  setMakeWayTargetScore: (score) => set({ makeWayTargetScore: score }),
  pickDraftMod: (mod) =>
    set((state) => {
      const { makeWay, playerCount, upgrades, classicTrack } = state;
      if (!makeWay) return state;
      const nextMods = appendTrackMod(makeWay.mods, mod);
      const nextSeed = makeWay.draftSeed + 1;

      // In 2-player mode both humans add a modification each round
      if (playerCount === 2 && makeWay.draftTurn === 1) {
        return {
          makeWay: {
            ...makeWay,
            mods: nextMods,
            draftTurn: 2,
            draftSeed: nextSeed,
            draftOptions: rollModDraftOptions(
              classicTrack,
              nextSeed * 31 + 7,
              nextMods,
              3,
            ),
          },
          track: buildModdedClassicTrack(classicTrack, nextMods, makeWay.round),
        };
      }

      const maxHp = buildFromUpgrades(upgrades).maxHp;
      const p2MaxHp = buildFromUpgrades(state.p2Upgrades).maxHp;
      return {
        phase: 'racing',
        track: buildModdedClassicTrack(classicTrack, nextMods, makeWay.round),
        raceId: state.raceId + 1,
        makeWay: {
          ...makeWay,
          mods: nextMods,
          draftSeed: nextSeed,
          lastRound: [],
          roundPayout: 0,
          tournamentBonus: 0,
          p2RoundPayout: 0,
          p2TournamentBonus: 0,
        },
        speedKmh: 0,
        isDrifting: false,
        countdown: Math.ceil(COUNTDOWN_TICKS * FIXED_DT),
        lapTimeMs: 0,
        place: state.racers.length - (playerCount === 2 ? 1 : 0),
        isWrongWay: false,
        heldItem: null,
        isBoosting: false,
        damageMask: 0,
        hp: maxHp,
        maxHp,
        wear: 0,
        p2SpeedKmh: 0,
        p2IsDrifting: false,
        p2LapTimeMs: 0,
        p2Place: state.racers.length,
        p2IsWrongWay: false,
        p2HeldItem: null,
        p2IsBoosting: false,
        p2DamageMask: 0,
        p2Hp: p2MaxHp,
        p2MaxHp,
        p2Wear: 0,
        lapTimesMs: [],
        lastLapDeltaMs: null,
        p2LapTimesMs: [],
        p2LastLapDeltaMs: null,
        lastPayout: 0,
        p2LastPayout: 0,
        lastBotPayouts: {},
        lastBotBought: {},
        isNewRecord: false,
        standings: [],
      };
    }),
  nextMakeWayRound: () =>
    set((state) => {
      const { makeWay, playerCount, classicTrack } = state;
      if (!makeWay) return state;
      const nextRound = makeWay.round + 1;
      let nextMods = makeWay.mods;
      let nextSeed = makeWay.draftSeed + 13;
      let botAddedMod: TrackMod | null = null;
      // In 1P mode a bot adds an extra upgrade on even rounds
      if (playerCount === 1 && nextRound % 2 === 0) {
        const picked = pickBotMod(
          classicTrack,
          nextSeed * 17 + nextRound,
          nextMods,
        );
        if (picked) {
          botAddedMod = picked;
          nextMods = appendTrackMod(nextMods, picked);
          nextSeed += 1;
        }
      }
      return {
        phase: 'building',
        track: buildModdedClassicTrack(classicTrack, nextMods, nextRound),
        makeWay: {
          ...makeWay,
          round: nextRound,
          mods: nextMods,
          draftTurn: 1,
          draftSeed: nextSeed,
          draftOptions: rollModDraftOptions(
            classicTrack,
            nextSeed * 31 + nextRound,
            nextMods,
            3,
          ),
          botAddedMod,
          lastRound: [],
          roundPayout: 0,
          tournamentBonus: 0,
          p2RoundPayout: 0,
          p2TournamentBonus: 0,
        },
        standings: [],
        lapTimesMs: [],
        p2LapTimesMs: [],
        lastPayout: 0,
        p2LastPayout: 0,
        lastBotPayouts: {},
        lastBotBought: {},
      };
    }),
  startRace: () =>
    set((state) => {
      const maxHp = buildFromUpgrades(state.upgrades).maxHp;
      const p2MaxHp = buildFromUpgrades(state.p2Upgrades).maxHp;
      if (state.gameMode === 'make-way') {
        const scores: Record<string, number> = {};
        for (const racer of state.racers) {
          scores[racer.id] = 0;
        }
        const draftSeed = (state.raceId + 1) * 97 + 3;
        return {
          phase: 'building',
          raceId: state.raceId + 1,
          track: buildModdedClassicTrack(state.classicTrack, [], 1),
          makeWay: {
            round: 1,
            targetScore: state.makeWayTargetScore,
            mods: [],
            scores,
            draftOptions: rollModDraftOptions(
              state.classicTrack,
              draftSeed,
              [],
              3,
            ),
            draftTurn: 1,
            draftSeed,
            botAddedMod: null,
            lastRound: [],
            roundPayout: 0,
            tournamentBonus: 0,
            p2RoundPayout: 0,
            p2TournamentBonus: 0,
            winnerId: null,
            isTieBreak: false,
            tournamentOrder: state.racers.map(({ id }) => id),
          },
          speedKmh: 0,
          isDrifting: false,
          countdown: Math.ceil(COUNTDOWN_TICKS * FIXED_DT),
          lapTimeMs: 0,
          place: state.racers.length - (state.playerCount === 2 ? 1 : 0),
          isWrongWay: false,
          heldItem: null,
          isBoosting: false,
          damageMask: 0,
          hp: maxHp,
          maxHp,
          wear: 0,
          p2SpeedKmh: 0,
          p2IsDrifting: false,
          p2LapTimeMs: 0,
          p2Place: state.racers.length,
          p2IsWrongWay: false,
          p2HeldItem: null,
          p2IsBoosting: false,
          p2DamageMask: 0,
          p2Hp: p2MaxHp,
          p2MaxHp,
          p2Wear: 0,
          lapTimesMs: [],
          lastLapDeltaMs: null,
          p2LapTimesMs: [],
          p2LastLapDeltaMs: null,
          lastPayout: 0,
          p2LastPayout: 0,
          lastBotPayouts: {},
          lastBotBought: {},
          isNewRecord: false,
          standings: [],
        };
      }
      return {
        phase: 'racing',
        raceId: state.raceId + 1,
        makeWay: null,
        speedKmh: 0,
        isDrifting: false,
        countdown: Math.ceil(COUNTDOWN_TICKS * FIXED_DT),
        lapTimeMs: 0,
        place: state.racers.length - (state.playerCount === 2 ? 1 : 0),
        isWrongWay: false,
        heldItem: null,
        isBoosting: false,
        damageMask: 0,
        hp: maxHp,
        maxHp,
        wear: 0,
        p2SpeedKmh: 0,
        p2IsDrifting: false,
        p2LapTimeMs: 0,
        p2Place: state.racers.length,
        p2IsWrongWay: false,
        p2HeldItem: null,
        p2IsBoosting: false,
        p2DamageMask: 0,
        p2Hp: p2MaxHp,
        p2MaxHp,
        p2Wear: 0,
        lapTimesMs: [],
        lastLapDeltaMs: null,
        p2LapTimesMs: [],
        p2LastLapDeltaMs: null,
        lastPayout: 0,
        p2LastPayout: 0,
        lastBotPayouts: {},
        lastBotBought: {},
        isNewRecord: false,
        standings: [],
      };
    }),
  togglePause: () =>
    set((state) => {
      if (state.phase === 'racing') return { phase: 'paused' };
      if (state.phase === 'paused') return { phase: 'racing' };
      return state;
    }),
  completeLap: (lapMs, player = 1) =>
    set((state) => {
      const {
        gameMode,
        track,
        lapTimesMs,
        p2LapTimesMs,
        bestLapsMs,
        isNewRecord,
      } = state;
      const bestLapMs = gameMode === 'classic' ? getBestLapMs(state) : null;
      const isRecord =
        gameMode === 'classic' && (bestLapMs === null || lapMs < bestLapMs);
      const deltaMs = bestLapMs === null ? null : lapMs - bestLapMs;
      return {
        ...(player === 2
          ? {
              p2LapTimesMs: [...p2LapTimesMs, lapMs],
              p2LastLapDeltaMs: deltaMs,
            }
          : {
              lapTimesMs: [...lapTimesMs, lapMs],
              lastLapDeltaMs: deltaMs,
            }),
        bestLapsMs: isRecord
          ? { ...bestLapsMs, [getRecordKey(track)]: lapMs }
          : bestLapsMs,
        isNewRecord: isNewRecord || isRecord,
      };
    }),
  finishRace: (standings, bonuses) =>
    set((state) => {
      if (state.payoutAwardedRaceId === state.raceId) {
        return { phase: 'finished', standings };
      }
      const nextBotEconomies: Record<string, RacerEconomy> = {
        ...state.botEconomies,
      };
      const lastBotPayouts: Record<string, number> = {};
      const lastBotBought: Record<string, readonly UpgradeStat[]> = {};

      if (state.gameMode === 'make-way' && state.makeWay) {
        const safeBonuses: RoundBonuses = bonuses ?? {
          checkpointLeaders: [],
          rescuedCarIds: [],
        };
        const scored = scoreMakeWayRound(
          standings,
          state.makeWay.scores,
          safeBonuses,
          state.makeWay.targetScore,
        );
        const tourPlaceById = new Map(
          scored.tournamentOrder.map((id, i) => [id, i + 1]),
        );

        let p1RoundPayout = 0;
        let p1TourBonus = 0;
        let p2RoundPayout = 0;
        let p2TourBonus = 0;

        for (let i = 0; i < standings.length; i += 1) {
          const { id } = standings[i];
          const place = i + 1;
          const roundPrize = getRoundPrizeForPlace(place);
          const tourPlace = tourPlaceById.get(id) ?? standings.length;
          const tourBonus = scored.winnerId
            ? getTournamentPrizeForPlace(tourPlace)
            : 0;
          const totalPrize = roundPrize + tourBonus;

          if (id === PLAYER_CAR_ID) {
            p1RoundPayout = roundPrize;
            p1TourBonus = tourBonus;
          } else if (state.playerCount === 2 && id === SECOND_PLAYER_CAR_ID) {
            p2RoundPayout = roundPrize;
            p2TourBonus = tourBonus;
          } else if (id.startsWith('bot-')) {
            const currentEco = state.botEconomies[id] ?? DEFAULT_ECONOMY;
            const spent = spendBotMoney(
              id,
              {
                money: currentEco.money + totalPrize,
                upgrades: currentEco.upgrades,
              },
              state.raceId * 37 + i * 13 + 7,
            );
            nextBotEconomies[id] = spent.economy;
            lastBotPayouts[id] = totalPrize;
            lastBotBought[id] = spent.bought;
          }
        }

        const p1Total = p1RoundPayout + p1TourBonus;
        const p2Total = p2RoundPayout + p2TourBonus;
        return {
          phase: 'finished',
          standings,
          makeWay: {
            ...state.makeWay,
            scores: scored.scores,
            lastRound: scored.breakdown,
            roundPayout: p1RoundPayout,
            tournamentBonus: p1TourBonus,
            p2RoundPayout,
            p2TournamentBonus: p2TourBonus,
            winnerId: scored.winnerId,
            isTieBreak: scored.isTieBreak,
            tournamentOrder: scored.tournamentOrder,
          },
          money: state.money + p1Total,
          lastPayout: p1Total,
          p2Money: state.p2Money + p2Total,
          p2LastPayout: p2Total,
          botEconomies: nextBotEconomies,
          lastBotPayouts,
          lastBotBought,
          payoutAwardedRaceId: state.raceId,
        };
      }

      let p1Payout = 0;
      let p2Payout = 0;
      for (let i = 0; i < standings.length; i += 1) {
        const { id } = standings[i];
        const prize = getPrizeForPlace(i + 1);
        if (id === PLAYER_CAR_ID) {
          p1Payout = prize;
        } else if (state.playerCount === 2 && id === SECOND_PLAYER_CAR_ID) {
          p2Payout = prize;
        } else if (id.startsWith('bot-')) {
          const currentEco = state.botEconomies[id] ?? DEFAULT_ECONOMY;
          const spent = spendBotMoney(
            id,
            {
              money: currentEco.money + prize,
              upgrades: currentEco.upgrades,
            },
            state.raceId * 37 + i * 13 + 7,
          );
          nextBotEconomies[id] = spent.economy;
          lastBotPayouts[id] = prize;
          lastBotBought[id] = spent.bought;
        }
      }
      return {
        phase: 'finished',
        standings,
        money: state.money + p1Payout,
        lastPayout: p1Payout,
        p2Money: state.p2Money + p2Payout,
        p2LastPayout: p2Payout,
        botEconomies: nextBotEconomies,
        lastBotPayouts,
        lastBotBought,
        payoutAwardedRaceId: state.raceId,
      };
    }),
  returnToMenu: () =>
    set((state) => {
      const maxHp = buildFromUpgrades(state.upgrades).maxHp;
      const p2MaxHp = buildFromUpgrades(state.p2Upgrades).maxHp;
      return {
        phase: 'menu',
        raceId: state.raceId + 1,
        makeWay: null,
        track: state.classicTrack,
        speedKmh: 0,
        isDrifting: false,
        heldItem: null,
        isBoosting: false,
        damageMask: 0,
        hp: maxHp,
        maxHp,
        wear: 0,
        p2SpeedKmh: 0,
        p2IsDrifting: false,
        p2LapTimeMs: 0,
        p2IsWrongWay: false,
        p2HeldItem: null,
        p2IsBoosting: false,
        p2DamageMask: 0,
        p2Hp: p2MaxHp,
        p2MaxHp,
        p2Wear: 0,
        fps: 0,
      };
    }),
  setTelemetry: (telemetry) => set(telemetry),
  toggleMuted: () => set((state) => ({ muted: !state.muted })),
  toggleMusic: () => set((state) => ({ isMusicOff: !state.isMusicOff })),
}));

useGameStore.subscribe((state, previous) => {
  const {
    bestLapsMs,
    muted,
    isMusicOff,
    racers,
    classicTrack,
    playerCount,
    secondToy,
    keyBindings,
    money,
    upgrades,
    p2Money,
    p2Upgrades,
    botEconomies,
  } = state;
  if (
    bestLapsMs !== previous.bestLapsMs ||
    muted !== previous.muted ||
    isMusicOff !== previous.isMusicOff ||
    racers !== previous.racers ||
    classicTrack !== previous.classicTrack ||
    playerCount !== previous.playerCount ||
    secondToy !== previous.secondToy ||
    keyBindings !== previous.keyBindings ||
    money !== previous.money ||
    upgrades !== previous.upgrades ||
    p2Money !== previous.p2Money ||
    p2Upgrades !== previous.p2Upgrades ||
    botEconomies !== previous.botEconomies
  ) {
    writeSave({
      version: 2,
      bestLapsMs,
      muted,
      isMusicOff,
      toy: getPlayerToy(state),
      toy2: secondToy,
      trackId: classicTrack.id,
      playerCount,
      keyBindings,
      money,
      upgrades,
      p2Money,
      p2Upgrades,
      botEconomies,
    });
  }
});
