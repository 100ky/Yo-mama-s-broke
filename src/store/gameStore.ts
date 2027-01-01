import { create } from 'zustand';
import {
  bindKey,
  type ControlAction,
  DEFAULT_KEY_BINDINGS,
  type PlayerId,
  type PlayerKeyBindings,
} from '../input/keyBindings';
import type { TouchSteerMode } from '../input/tiltSteering';
import { type OnlineCupMeta, sanitizeNickname } from '../net/protocol';
import type { SessionDriver } from '../session/SessionDriver';
import {
  type CareerStats,
  DEFAULT_CAREER_STATS,
  DEFAULT_PAINT,
  DEFAULT_UNLOCKED_PAINTS,
  getPaintFinish,
  type PaintFinishId,
} from '../sim/cosmetics';
import {
  type CupRaceScoreEntry,
  getCupBonusForPlace,
  scoreCupRace,
} from '../sim/cup';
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
import {
  exportSaveCode,
  importSaveCode,
  loadSave,
  type SaveData,
  writeSave,
} from './saveStorage';

export type GamePhase = 'menu' | 'building' | 'racing' | 'paused' | 'finished';
export type GameMode = 'classic' | 'make-way' | 'cup';

export interface CupState {
  raceIndex: number;
  totalRaces: number;
  trackIds: readonly string[];
  scores: Readonly<Record<string, number>>;
  lastRace: readonly CupRaceScoreEntry[];
  cupOrder: readonly string[];
  winnerId: string | null;
  racePayout: number;
  cupBonus: number;
  p2RacePayout: number;
  p2CupBonus: number;
}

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

export interface LiveRacerStatus {
  readonly id: string;
  readonly place: number;
  readonly lap: number;
  readonly x: number;
  readonly z: number;
  readonly hasShield: boolean;
  readonly isFinished: boolean;
}

export interface GameTelemetry {
  speedKmh: number;
  isDrifting: boolean;
  driftLevel?: 0 | 1 | 2;
  incomingThreat?: boolean;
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
  p2DriftLevel?: 0 | 1 | 2;
  p2IncomingThreat?: boolean;
  p2LapTimeMs?: number;
  p2Place?: number;
  p2IsWrongWay?: boolean;
  p2HeldItem?: ItemKind | null;
  p2IsBoosting?: boolean;
  p2DamageMask?: number;
  p2Hp?: number;
  p2MaxHp?: number;
  p2Wear?: number;
  liveRacers?: readonly LiveRacerStatus[];
}

export interface OnlineRaceState {
  readonly roomCode: string;
  readonly playerId: string;
  readonly isHost: boolean;
  readonly allowUpgrades: boolean;
  readonly session: SessionDriver;
  readonly racerUpgrades: readonly UpgradeLevels[];
}

export interface StartOnlineRaceInput {
  readonly roomCode: string;
  readonly playerId: string;
  readonly isHost: boolean;
  readonly allowUpgrades: boolean;
  readonly track: TrackDefinition;
  readonly racers: readonly RacerDefinition[];
  readonly racerUpgrades: readonly UpgradeLevels[];
  readonly session: SessionDriver;
  readonly cup?: OnlineCupMeta;
}

export interface GameStoreState {
  phase: GamePhase;
  speedKmh: number;
  isDrifting: boolean;
  driftLevel: 0 | 1 | 2;
  incomingThreat: boolean;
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
  p2DriftLevel: 0 | 1 | 2;
  p2IncomingThreat: boolean;
  p2LapTimeMs: number;
  p2Place: number;
  p2IsWrongWay: boolean;
  p2HeldItem: ItemKind | null;
  p2IsBoosting: boolean;
  p2DamageMask: number;
  p2Hp: number;
  p2MaxHp: number;
  p2Wear: number;
  liveRacers: readonly LiveRacerStatus[];
  muted: boolean;
  /** The tunes are off while the toys still sound. */
  isMusicOff: boolean;
  /** Optional mobile auto-accelerate toggle. */
  autoGas: boolean;
  /** Mobile steering mode: tilt phone or touch buttons. */
  touchSteerMode: TouchSteerMode;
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
  /** Equipped paint finish for player 1 and player 2. */
  paint: PaintFinishId;
  p2Paint: PaintFinishId;
  unlockedPaints: readonly PaintFinishId[];
  stats: CareerStats;
  /** Guards against paying prize money twice when bots finish later. */
  payoutAwardedRaceId: number;
  /** Number of local human players on PC. */
  playerCount: 1 | 2;
  /** Selected toy for player 2 (used in 2-player mode). */
  secondToy: ToyKind;
  /** Which player picked a toy most recently (shown in the menu portrait). */
  lastPickedPlayer: 1 | 2;
  /** Player nickname for online multiplayer. */
  nickname: string;
  /** Active online race session state, or null in offline modes. */
  online: OnlineRaceState | null;
  onlinePingMs: number | null;
  isOnlineLobbyOpen: boolean;
  onlineJoinCode: string | null;
  onlineNotice: string | null;
  keyBindings: PlayerKeyBindings;
  /** Saved classic track so toggling modes keeps the player's pick. */
  classicTrack: TrackDefinition;
  gameMode: GameMode;
  makeWayTargetScore: TargetScore;
  makeWay: MakeWayState | null;
  cup: CupState | null;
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
  selectOrBuyPaint: (paintId: PaintFinishId, player?: 1 | 2) => boolean;
  resetProgress: () => void;
  exportSave: () => string;
  importSave: (code: string) => boolean;
  setPlayerCount: (count: 1 | 2) => void;
  setLastPickedPlayer: (player: 1 | 2) => void;
  pickToy: (toy: ToyKind) => void;
  pickSecondToy: (toy: ToyKind) => void;
  setNickname: (nick: string) => void;
  openOnlineLobby: (joinCode?: string | null) => void;
  closeOnlineLobby: () => void;
  setOnlinePingMs: (pingMs: number | null) => void;
  setOnlineNotice: (notice: string | null) => void;
  startOnlineRace: (input: StartOnlineRaceInput) => void;
  applyOnlineCupScore: (payload: {
    readonly raceIndex: number;
    readonly standings: readonly Standing[];
    readonly scores: Readonly<Record<string, number>>;
    readonly lastRace: readonly CupRaceScoreEntry[];
    readonly cupOrder: readonly string[];
    readonly winnerId: string | null;
  }) => void;
  exitOnlineToLobby: () => void;
  exitOnlineToMenu: (notice?: string | null) => void;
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
  nextCupRace: () => void;
  startRace: () => void;
  togglePause: () => void;
  completeLap: (lapMs: number, player?: 1 | 2) => void;
  /** Opens the results; called again whenever another racer arrives. */
  finishRace: (standings: readonly Standing[], bonuses?: RoundBonuses) => void;
  returnToMenu: () => void;
  setTelemetry: (telemetry: GameTelemetry) => void;
  toggleMuted: () => void;
  toggleMusic: () => void;
  toggleAutoGas: () => void;
  setTouchSteerMode: (mode: TouchSteerMode) => void;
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

export function getLocalPlayerId(
  state: Pick<GameStoreState, 'online'>,
): string {
  return state.online?.playerId ?? PLAYER_CAR_ID;
}

export function getRacerUpgrades(
  state: Pick<
    GameStoreState,
    'upgrades' | 'p2Upgrades' | 'botEconomies' | 'online' | 'racers'
  >,
  id: string,
): UpgradeLevels {
  if (state.online) {
    const index = state.racers.findIndex((r) => r.id === id);
    return index >= 0
      ? (state.online.racerUpgrades[index] ?? DEFAULT_UPGRADES)
      : DEFAULT_UPGRADES;
  }
  if (id === PLAYER_CAR_ID) return state.upgrades;
  if (id === SECOND_PLAYER_CAR_ID) return state.p2Upgrades;
  return state.botEconomies[id]?.upgrades ?? DEFAULT_UPGRADES;
}

export function getRacerPaint(
  state: Pick<GameStoreState, 'paint' | 'p2Paint' | 'online'>,
  id: string,
): PaintFinishId {
  if (state.online) {
    return id === state.online.playerId ? state.paint : DEFAULT_PAINT;
  }
  if (id === PLAYER_CAR_ID) return state.paint;
  if (id === SECOND_PLAYER_CAR_ID) return state.p2Paint;
  return DEFAULT_PAINT;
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
  driftLevel: 0,
  incomingThreat: false,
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
  p2DriftLevel: 0,
  p2IncomingThreat: false,
  p2LapTimeMs: 0,
  p2Place: TOYS.length,
  p2IsWrongWay: false,
  p2HeldItem: null,
  p2IsBoosting: false,
  p2DamageMask: 0,
  p2Hp: buildFromUpgrades(save.p2Upgrades ?? DEFAULT_UPGRADES).maxHp,
  p2MaxHp: buildFromUpgrades(save.p2Upgrades ?? DEFAULT_UPGRADES).maxHp,
  p2Wear: 0,
  liveRacers: [],
  muted: save.muted,
  isMusicOff: save.isMusicOff ?? false,
  autoGas: save.autoGas ?? false,
  touchSteerMode: save.touchSteerMode ?? 'tilt',
  money: save.money ?? 0,
  upgrades: save.upgrades ?? DEFAULT_UPGRADES,
  lastPayout: 0,
  p2Money: save.p2Money ?? 0,
  p2Upgrades: save.p2Upgrades ?? DEFAULT_UPGRADES,
  p2LastPayout: 0,
  botEconomies: save.botEconomies ?? DEFAULT_BOT_ECONOMIES,
  lastBotPayouts: {},
  lastBotBought: {},
  paint: save.paint ?? DEFAULT_PAINT,
  p2Paint: save.p2Paint ?? DEFAULT_PAINT,
  unlockedPaints: save.unlockedPaints ?? DEFAULT_UNLOCKED_PAINTS,
  stats: save.stats ?? DEFAULT_CAREER_STATS,
  payoutAwardedRaceId: -1,
  playerCount: savedPlayerCount,
  secondToy: savedToy2.kind,
  lastPickedPlayer: 1,
  nickname: save.nickname ? sanitizeNickname(save.nickname) : '',
  online: null,
  onlinePingMs: null,
  isOnlineLobbyOpen: false,
  onlineJoinCode: null,
  onlineNotice: null,
  keyBindings: save.keyBindings ?? DEFAULT_KEY_BINDINGS,
  classicTrack: initialClassicTrack,
  gameMode: 'classic',
  makeWayTargetScore: DEFAULT_TARGET_SCORE,
  makeWay: null,
  cup: null,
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
  selectOrBuyPaint: (paintId, player = 1) => {
    const state = get();
    if (state.unlockedPaints.includes(paintId)) {
      set(player === 2 ? { p2Paint: paintId } : { paint: paintId });
      return true;
    }
    const finish = getPaintFinish(paintId);
    const wallet = player === 2 ? state.p2Money : state.money;
    if (wallet < finish.cost) return false;
    const nextUnlocked = [...state.unlockedPaints, paintId];
    if (player === 2) {
      set({
        p2Money: wallet - finish.cost,
        p2Paint: paintId,
        unlockedPaints: nextUnlocked,
      });
    } else {
      set({
        money: wallet - finish.cost,
        paint: paintId,
        unlockedPaints: nextUnlocked,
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
      paint: DEFAULT_PAINT,
      p2Paint: DEFAULT_PAINT,
      unlockedPaints: DEFAULT_UNLOCKED_PAINTS,
    }),
  exportSave: () => exportSaveCode(buildSaveData(get())),
  importSave: (code) => {
    const imported = importSaveCode(code);
    if (!imported) return false;
    const nextToy1 = TOYS.find(({ kind }) => kind === imported.toy) ?? TOYS[0];
    const nextToy2 =
      TOYS.find(
        ({ kind }) => kind === imported.toy2 && kind !== nextToy1.kind,
      ) ??
      TOYS.find(({ kind }) => kind !== nextToy1.kind) ??
      TOYS[1];
    const nextPlayerCount: 1 | 2 = imported.playerCount === 2 ? 2 : 1;
    const nextClassicTrack =
      TRACKS.find(({ id }) => id === imported.trackId) ?? TRACKS[0];
    const nextUpgrades = imported.upgrades ?? DEFAULT_UPGRADES;
    const nextP2Upgrades = imported.p2Upgrades ?? DEFAULT_UPGRADES;
    const maxHp = buildFromUpgrades(nextUpgrades).maxHp;
    const p2MaxHp = buildFromUpgrades(nextP2Upgrades).maxHp;
    set((state) => ({
      bestLapsMs: imported.bestLapsMs,
      muted: imported.muted,
      isMusicOff: imported.isMusicOff ?? false,
      autoGas: imported.autoGas ?? false,
      touchSteerMode: imported.touchSteerMode ?? 'tilt',
      money: imported.money ?? 0,
      upgrades: nextUpgrades,
      lastPayout: 0,
      p2Money: imported.p2Money ?? 0,
      p2Upgrades: nextP2Upgrades,
      p2LastPayout: 0,
      botEconomies: imported.botEconomies ?? DEFAULT_BOT_ECONOMIES,
      lastBotPayouts: {},
      lastBotBought: {},
      paint: imported.paint ?? DEFAULT_PAINT,
      p2Paint: imported.p2Paint ?? DEFAULT_PAINT,
      unlockedPaints: imported.unlockedPaints ?? DEFAULT_UNLOCKED_PAINTS,
      stats: imported.stats ?? DEFAULT_CAREER_STATS,
      playerCount: nextPlayerCount,
      secondToy: nextToy2.kind,
      nickname: imported.nickname ? sanitizeNickname(imported.nickname) : '',
      keyBindings: imported.keyBindings ?? DEFAULT_KEY_BINDINGS,
      classicTrack: nextClassicTrack,
      hp: maxHp,
      maxHp,
      p2Hp: p2MaxHp,
      p2MaxHp,
      ...(state.online === null && {
        racers: buildRacers(nextPlayerCount, nextToy1.kind, nextToy2.kind),
        ...(state.gameMode !== 'cup' && { track: nextClassicTrack }),
      }),
    }));
    return true;
  },
  setPlayerCount: (count) =>
    set((state) => {
      if (state.playerCount === count) return state;
      const p1Toy = getPlayerToy(state);
      return {
        playerCount: count,
        lastPickedPlayer: 1,
        racers: buildRacers(count, p1Toy, state.secondToy),
      };
    }),
  setLastPickedPlayer: (player) => set({ lastPickedPlayer: player }),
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
  setNickname: (nick) => set({ nickname: nick.slice(0, 16) }),
  openOnlineLobby: (joinCode = null) =>
    set({
      isOnlineLobbyOpen: true,
      onlineJoinCode: joinCode,
      onlineNotice: null,
    }),
  closeOnlineLobby: () =>
    set({ isOnlineLobbyOpen: false, onlineJoinCode: null }),
  setOnlinePingMs: (pingMs) => set({ onlinePingMs: pingMs }),
  setOnlineNotice: (notice) => set({ onlineNotice: notice }),
  startOnlineRace: (input) =>
    set((state) => {
      const localIdx = Math.max(
        0,
        input.racers.findIndex((r) => r.id === input.playerId),
      );
      const localMaxHp = buildFromUpgrades(
        input.racerUpgrades[localIdx] ?? DEFAULT_UPGRADES,
      ).maxHp;
      const cupMeta = input.cup;
      const cupOrder = cupMeta
        ? [...input.racers.map((r) => r.id)].sort(
            (a, b) => (cupMeta.scores[b] ?? 0) - (cupMeta.scores[a] ?? 0),
          )
        : [];
      return {
        phase: 'racing',
        isOnlineLobbyOpen: false,
        onlineJoinCode: null,
        onlineNotice: null,
        onlinePingMs: null,
        gameMode: cupMeta ? 'cup' : 'classic',
        makeWay: null,
        cup: cupMeta
          ? {
              raceIndex: cupMeta.raceIndex,
              totalRaces: cupMeta.totalRaces,
              trackIds: cupMeta.trackIds,
              scores: cupMeta.scores,
              lastRace: [],
              cupOrder,
              winnerId: null,
              racePayout: 0,
              cupBonus: 0,
              p2RacePayout: 0,
              p2CupBonus: 0,
            }
          : null,
        online: {
          roomCode: input.roomCode,
          playerId: input.playerId,
          isHost: input.isHost,
          allowUpgrades: input.allowUpgrades,
          session: input.session,
          racerUpgrades: input.racerUpgrades,
        },
        track: input.track,
        racers: input.racers,
        raceId: state.raceId + 1,
        speedKmh: 0,
        isDrifting: false,
        driftLevel: 0,
        incomingThreat: false,
        countdown: Math.ceil(COUNTDOWN_TICKS * FIXED_DT),
        lapTimeMs: 0,
        place: input.racers.length,
        isWrongWay: false,
        heldItem: null,
        isBoosting: false,
        damageMask: 0,
        hp: localMaxHp,
        maxHp: localMaxHp,
        wear: 0,
        liveRacers: [],
        lapTimesMs: [],
        lastLapDeltaMs: null,
        lastPayout: 0,
        lastBotPayouts: {},
        lastBotBought: {},
        isNewRecord: false,
        standings: [],
      };
    }),
  exitOnlineToLobby: () =>
    set((state) => {
      const maxHp = buildFromUpgrades(state.upgrades).maxHp;
      return {
        phase: 'menu',
        isOnlineLobbyOpen: true,
        gameMode: 'classic',
        cup: null,
        online: null,
        onlinePingMs: null,
        raceId: state.raceId + 1,
        track: state.classicTrack,
        racers: buildRacers(state.playerCount, savedToy.kind, state.secondToy),
        speedKmh: 0,
        isDrifting: false,
        driftLevel: 0,
        incomingThreat: false,
        heldItem: null,
        isBoosting: false,
        damageMask: 0,
        hp: maxHp,
        maxHp,
        wear: 0,
        liveRacers: [],
        standings: [],
      };
    }),
  exitOnlineToMenu: (notice = null) =>
    set((state) => {
      const maxHp = buildFromUpgrades(state.upgrades).maxHp;
      return {
        phase: 'menu',
        isOnlineLobbyOpen: false,
        onlineJoinCode: null,
        onlineNotice: notice,
        gameMode: 'classic',
        cup: null,
        online: null,
        onlinePingMs: null,
        raceId: state.raceId + 1,
        track: state.classicTrack,
        racers: buildRacers(state.playerCount, savedToy.kind, state.secondToy),
        speedKmh: 0,
        isDrifting: false,
        driftLevel: 0,
        incomingThreat: false,
        heldItem: null,
        isBoosting: false,
        damageMask: 0,
        hp: maxHp,
        maxHp,
        wear: 0,
        liveRacers: [],
        standings: [],
      };
    }),
  bindControlKey: (player, action, code) =>
    set((state) => {
      const next = bindKey(state.keyBindings, player, action, code);
      return next === state.keyBindings ? state : { keyBindings: next };
    }),
  resetKeyBindings: () => set({ keyBindings: DEFAULT_KEY_BINDINGS }),
  pickTrack: (track) =>
    set((state) =>
      state.gameMode === 'cup' ? { track } : { classicTrack: track, track },
    ),
  setGameMode: (mode) =>
    set((state) => ({
      gameMode: mode,
      makeWay: null,
      cup: null,
      track: mode === 'cup' ? TRACKS[0] : state.classicTrack,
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
        driftLevel: 0,
        incomingThreat: false,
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
        p2DriftLevel: 0,
        p2IncomingThreat: false,
        p2LapTimeMs: 0,
        p2Place: state.racers.length,
        p2IsWrongWay: false,
        p2HeldItem: null,
        p2IsBoosting: false,
        p2DamageMask: 0,
        p2Hp: p2MaxHp,
        p2MaxHp,
        p2Wear: 0,
        liveRacers: [],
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
  nextCupRace: () =>
    set((state) => {
      const { cup } = state;
      if (!cup) return state;
      const nextIndex = cup.raceIndex + 1;
      const nextTrack = TRACKS[nextIndex];
      if (!nextTrack) return state;
      const maxHp = buildFromUpgrades(state.upgrades).maxHp;
      const p2MaxHp = buildFromUpgrades(state.p2Upgrades).maxHp;
      return {
        phase: 'racing',
        raceId: state.raceId + 1,
        track: nextTrack,
        cup: {
          ...cup,
          raceIndex: nextIndex,
          lastRace: [],
          racePayout: 0,
          cupBonus: 0,
          p2RacePayout: 0,
          p2CupBonus: 0,
        },
        speedKmh: 0,
        isDrifting: false,
        driftLevel: 0,
        incomingThreat: false,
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
        p2DriftLevel: 0,
        p2IncomingThreat: false,
        p2LapTimeMs: 0,
        p2Place: state.racers.length,
        p2IsWrongWay: false,
        p2HeldItem: null,
        p2IsBoosting: false,
        p2DamageMask: 0,
        p2Hp: p2MaxHp,
        p2MaxHp,
        p2Wear: 0,
        liveRacers: [],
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
          cup: null,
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
          liveRacers: [],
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
      if (state.gameMode === 'cup') {
        const scores: Record<string, number> = {};
        for (const racer of state.racers) {
          scores[racer.id] = 0;
        }
        return {
          phase: 'racing',
          raceId: state.raceId + 1,
          track: TRACKS[0],
          makeWay: null,
          cup: {
            raceIndex: 0,
            totalRaces: TRACKS.length,
            trackIds: TRACKS.map((t) => t.id),
            scores,
            lastRace: [],
            cupOrder: state.racers.map(({ id }) => id),
            winnerId: null,
            racePayout: 0,
            cupBonus: 0,
            p2RacePayout: 0,
            p2CupBonus: 0,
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
          liveRacers: [],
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
        cup: null,
        speedKmh: 0,
        isDrifting: false,
        driftLevel: 0,
        incomingThreat: false,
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
        p2DriftLevel: 0,
        p2IncomingThreat: false,
        p2LapTimeMs: 0,
        p2Place: state.racers.length,
        p2IsWrongWay: false,
        p2HeldItem: null,
        p2IsBoosting: false,
        p2DamageMask: 0,
        p2Hp: p2MaxHp,
        p2MaxHp,
        p2Wear: 0,
        liveRacers: [],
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
      const bestLapMs = gameMode !== 'make-way' ? getBestLapMs(state) : null;
      const isRecord =
        gameMode !== 'make-way' && (bestLapMs === null || lapMs < bestLapMs);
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
  applyOnlineCupScore: (payload) =>
    set((state) => {
      if (
        state.online === null ||
        state.gameMode !== 'cup' ||
        state.cup === null ||
        state.cup.raceIndex !== payload.raceIndex ||
        state.payoutAwardedRaceId === state.raceId
      ) {
        return state;
      }
      const localId = state.online.playerId;
      const raceIdx = payload.standings.findIndex(({ id }) => id === localId);
      const racePayout = raceIdx >= 0 ? getPrizeForPlace(raceIdx + 1) : 0;
      const isFinal = state.cup.raceIndex + 1 >= state.cup.totalRaces;
      const cupIdx = payload.cupOrder.indexOf(localId);
      const cupBonus =
        isFinal && cupIdx >= 0 ? getCupBonusForPlace(cupIdx + 1) : 0;
      const totalPrize = racePayout + cupBonus;
      const wonRace = payload.standings[0]?.id === localId;
      const wonCup = payload.winnerId === localId;
      return {
        phase: 'finished',
        standings: payload.standings,
        cup: {
          ...state.cup,
          scores: payload.scores,
          lastRace: payload.lastRace,
          cupOrder: payload.cupOrder,
          winnerId: payload.winnerId,
          racePayout,
          cupBonus,
        },
        money: state.money + totalPrize,
        lastPayout: totalPrize,
        p2LastPayout: 0,
        lastBotPayouts: {},
        lastBotBought: {},
        stats: {
          races: state.stats.races + 1,
          wins: state.stats.wins + (wonRace ? 1 : 0),
          cupsWon: state.stats.cupsWon + (wonCup ? 1 : 0),
        },
        payoutAwardedRaceId: state.raceId,
      };
    }),
  finishRace: (standings, bonuses) =>
    set((state) => {
      if (state.payoutAwardedRaceId === state.raceId) {
        if (state.online !== null && state.gameMode === 'cup') {
          return { phase: 'finished' };
        }
        return { phase: 'finished', standings };
      }
      if (state.online !== null && state.gameMode === 'cup' && state.cup) {
        // Wait for the host's authoritative 'cup-scored' broadcast before scoring & paying out
        return { phase: 'finished', standings };
      }
      const nextBotEconomies: Record<string, RacerEconomy> = {
        ...state.botEconomies,
      };
      const lastBotPayouts: Record<string, number> = {};
      const lastBotBought: Record<string, readonly UpgradeStat[]> = {};
      const winnerId = standings[0]?.id;
      const localId = getLocalPlayerId(state);
      const wonRace =
        winnerId === localId ||
        (state.online === null &&
          state.playerCount === 2 &&
          winnerId === SECOND_PLAYER_CAR_ID);
      const bumpStats = (wonCup = false): CareerStats => ({
        races: state.stats.races + 1,
        wins: state.stats.wins + (wonRace ? 1 : 0),
        cupsWon: state.stats.cupsWon + (wonCup ? 1 : 0),
      });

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
          stats: bumpStats(
            scored.winnerId === PLAYER_CAR_ID ||
              (state.playerCount === 2 &&
                scored.winnerId === SECOND_PLAYER_CAR_ID),
          ),
          payoutAwardedRaceId: state.raceId,
        };
      }

      if (state.gameMode === 'cup' && state.cup) {
        const isFinal = state.cup.raceIndex + 1 >= state.cup.totalRaces;
        const scored = scoreCupRace(standings, state.cup.scores, isFinal);
        const cupPlaceById = new Map(
          scored.cupOrder.map((id, i) => [id, i + 1]),
        );

        let p1RacePayout = 0;
        let p1CupBonus = 0;
        let p2RacePayout = 0;
        let p2CupBonus = 0;

        for (let i = 0; i < standings.length; i += 1) {
          const { id } = standings[i];
          const racePrize = getPrizeForPlace(i + 1);
          const cupPlace = cupPlaceById.get(id) ?? standings.length;
          const cupBonus = isFinal ? getCupBonusForPlace(cupPlace) : 0;
          const totalPrize = racePrize + cupBonus;

          if (id === PLAYER_CAR_ID) {
            p1RacePayout = racePrize;
            p1CupBonus = cupBonus;
          } else if (state.playerCount === 2 && id === SECOND_PLAYER_CAR_ID) {
            p2RacePayout = racePrize;
            p2CupBonus = cupBonus;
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

        const p1Total = p1RacePayout + p1CupBonus;
        const p2Total = p2RacePayout + p2CupBonus;
        return {
          phase: 'finished',
          standings,
          cup: {
            ...state.cup,
            scores: scored.scores,
            lastRace: scored.lastRace,
            cupOrder: scored.cupOrder,
            winnerId: scored.winnerId,
            racePayout: p1RacePayout,
            cupBonus: p1CupBonus,
            p2RacePayout,
            p2CupBonus,
          },
          money: state.money + p1Total,
          lastPayout: p1Total,
          p2Money: state.p2Money + p2Total,
          p2LastPayout: p2Total,
          botEconomies: nextBotEconomies,
          lastBotPayouts,
          lastBotBought,
          stats: bumpStats(
            scored.winnerId === PLAYER_CAR_ID ||
              (state.playerCount === 2 &&
                scored.winnerId === SECOND_PLAYER_CAR_ID),
          ),
          payoutAwardedRaceId: state.raceId,
        };
      }

      if (state.online !== null) {
        const localId = state.online.playerId;
        const localIndex = standings.findIndex(({ id }) => id === localId);
        const prize = localIndex >= 0 ? getPrizeForPlace(localIndex + 1) : 0;
        return {
          phase: 'finished',
          standings,
          money: state.money + prize,
          lastPayout: prize,
          p2LastPayout: 0,
          lastBotPayouts: {},
          lastBotBought: {},
          stats: bumpStats(false),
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
        stats: bumpStats(false),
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
        cup: null,
        online: null,
        onlinePingMs: null,
        racers:
          state.online !== null
            ? buildRacers(state.playerCount, savedToy.kind, state.secondToy)
            : state.racers,
        track: state.classicTrack,
        speedKmh: 0,
        isDrifting: false,
        driftLevel: 0,
        incomingThreat: false,
        heldItem: null,
        isBoosting: false,
        damageMask: 0,
        hp: maxHp,
        maxHp,
        wear: 0,
        p2SpeedKmh: 0,
        p2IsDrifting: false,
        p2DriftLevel: 0,
        p2IncomingThreat: false,
        p2LapTimeMs: 0,
        p2IsWrongWay: false,
        p2HeldItem: null,
        p2IsBoosting: false,
        p2DamageMask: 0,
        p2Hp: p2MaxHp,
        p2MaxHp,
        p2Wear: 0,
        liveRacers: [],
        fps: 0,
      };
    }),
  setTelemetry: (telemetry) => set(telemetry),
  toggleMuted: () => set((state) => ({ muted: !state.muted })),
  toggleMusic: () => set((state) => ({ isMusicOff: !state.isMusicOff })),
  toggleAutoGas: () => set((state) => ({ autoGas: !state.autoGas })),
  setTouchSteerMode: (mode) => set({ touchSteerMode: mode }),
}));

function buildSaveData(state: GameStoreState): SaveData {
  return {
    version: 2,
    bestLapsMs: state.bestLapsMs,
    muted: state.muted,
    isMusicOff: state.isMusicOff,
    autoGas: state.autoGas,
    touchSteerMode: state.touchSteerMode,
    toy:
      state.online === null ? getPlayerToy(state) : (save.toy ?? savedToy.kind),
    toy2: state.secondToy,
    trackId: state.classicTrack.id,
    nickname: state.nickname,
    playerCount: state.playerCount,
    keyBindings: state.keyBindings,
    money: state.money,
    upgrades: state.upgrades,
    p2Money: state.p2Money,
    p2Upgrades: state.p2Upgrades,
    botEconomies: state.botEconomies,
    paint: state.paint,
    p2Paint: state.p2Paint,
    unlockedPaints: state.unlockedPaints,
    stats: state.stats,
  };
}

useGameStore.subscribe((state, previous) => {
  const {
    bestLapsMs,
    muted,
    isMusicOff,
    autoGas,
    touchSteerMode,
    racers,
    classicTrack,
    nickname,
    playerCount,
    secondToy,
    keyBindings,
    money,
    upgrades,
    p2Money,
    p2Upgrades,
    botEconomies,
    paint,
    p2Paint,
    unlockedPaints,
    stats,
    online,
  } = state;
  if (
    bestLapsMs !== previous.bestLapsMs ||
    muted !== previous.muted ||
    isMusicOff !== previous.isMusicOff ||
    autoGas !== previous.autoGas ||
    touchSteerMode !== previous.touchSteerMode ||
    (online === null && racers !== previous.racers) ||
    classicTrack !== previous.classicTrack ||
    nickname !== previous.nickname ||
    playerCount !== previous.playerCount ||
    secondToy !== previous.secondToy ||
    keyBindings !== previous.keyBindings ||
    money !== previous.money ||
    upgrades !== previous.upgrades ||
    p2Money !== previous.p2Money ||
    p2Upgrades !== previous.p2Upgrades ||
    botEconomies !== previous.botEconomies ||
    paint !== previous.paint ||
    p2Paint !== previous.p2Paint ||
    unlockedPaints !== previous.unlockedPaints ||
    stats !== previous.stats
  ) {
    writeSave(buildSaveData(state));
  }
});
