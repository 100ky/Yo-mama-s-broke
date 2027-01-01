export type ToyId =
  'tin-car' | 'duck' | 'engine' | 'robot' | 'guinea-pig' | 'rabbit';

export const TOY_IDS: readonly ToyId[] = [
  'tin-car',
  'duck',
  'engine',
  'robot',
  'guinea-pig',
  'rabbit',
];

export const TRACK_IDS = ['snack', 'aquarium', 'living-room', 'attic'] as const;
export type TrackId = (typeof TRACK_IDS)[number];

export const MAX_ROOM_PLAYERS = 6;
export const MAX_UPGRADE_LEVEL = 4;

export interface ApiUpgradeLevels {
  sturdy: number;
  spring: number;
  wheels: number;
}

export const DEFAULT_API_UPGRADES: ApiUpgradeLevels = {
  sturdy: 0,
  spring: 0,
  wheels: 0,
};

export type RoomStatus = 'lobby' | 'racing';
export type OnlineRoomMode = 'classic' | 'cup';

export interface RoomPlayerRecord {
  id: string;
  token: string;
  nick: string;
  toy: ToyId;
  ready: boolean;
  upgrades: ApiUpgradeLevels;
  isHost: boolean;
  lastSeenAt: number;
}

export interface PublicRoomPlayer {
  id: string;
  nick: string;
  toy: ToyId;
  ready: boolean;
  upgrades: ApiUpgradeLevels;
  isHost: boolean;
  lastSeenAt: number;
}

export interface RoomRecord {
  code: string;
  hostId: string;
  isPublic: boolean;
  allowUpgrades: boolean;
  mode: OnlineRoomMode;
  trackId: TrackId;
  status: RoomStatus;
  createdAt: number;
  players: RoomPlayerRecord[];
}

export interface RoomState {
  code: string;
  hostId: string;
  isPublic: boolean;
  allowUpgrades: boolean;
  mode: OnlineRoomMode;
  trackId: TrackId;
  status: RoomStatus;
  createdAt: number;
  players: PublicRoomPlayer[];
}

export interface RoomSummary {
  code: string;
  hostNick: string;
  mode: OnlineRoomMode;
  trackId: TrackId;
  playerCount: number;
  maxPlayers: number;
  allowUpgrades: boolean;
}

export type SignalKind = 'offer' | 'answer' | 'ice';

export interface SignalMessage {
  fromId: string;
  toId: string;
  kind: SignalKind;
  data: unknown;
  ts: number;
}

export function isToyId(value: unknown): value is ToyId {
  return typeof value === 'string' && TOY_IDS.includes(value as ToyId);
}

export function isTrackId(value: unknown): value is TrackId {
  return (
    typeof value === 'string' &&
    (TRACK_IDS as readonly string[]).includes(value)
  );
}

export function isOnlineRoomMode(value: unknown): value is OnlineRoomMode {
  return value === 'classic' || value === 'cup';
}

function clampUpgrade(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(MAX_UPGRADE_LEVEL, Math.floor(value)));
}

export function sanitizeApiUpgrades(raw: unknown): ApiUpgradeLevels {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_API_UPGRADES };
  }
  const obj = raw as Record<string, unknown>;
  return {
    sturdy: clampUpgrade(obj.sturdy),
    spring: clampUpgrade(obj.spring),
    wheels: clampUpgrade(obj.wheels),
  };
}

export function toPublicRoom(room: RoomRecord): RoomState {
  return {
    code: room.code,
    hostId: room.hostId,
    isPublic: room.isPublic,
    allowUpgrades: room.allowUpgrades,
    mode: room.mode ?? 'classic',
    trackId: room.trackId,
    status: room.status,
    createdAt: room.createdAt,
    players: room.players.map(
      ({ id, nick, toy, ready, upgrades, isHost, lastSeenAt }) => ({
        id,
        nick,
        toy,
        ready,
        upgrades,
        isHost,
        lastSeenAt,
      }),
    ),
  };
}
