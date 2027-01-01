import type { KvStore } from './kv.js';
import {
  isOnlineRoomMode,
  isToyId,
  isTrackId,
  MAX_ROOM_PLAYERS,
  type OnlineRoomMode,
  type RoomPlayerRecord,
  type RoomRecord,
  type RoomState,
  type RoomStatus,
  type RoomSummary,
  type SignalKind,
  type SignalMessage,
  sanitizeApiUpgrades,
  TOY_IDS,
  type ToyId,
  type TrackId,
  toPublicRoom,
} from './types.js';

const PUBLIC_ROOMS_KEY = 'ym:public';
const ROOM_KEY = (code: string) => `ym:room:${code}`;
const SIGNAL_KEY = (code: string, playerId: string) =>
  `ym:sig:${code}:${playerId}`;

const ROOM_TTL_SEC = 1800;
const SIGNAL_TTL_SEC = 90;
const LOBBY_IDLE_MS = 35_000;
const RACING_IDLE_MS = 600_000;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 4;

export class RoomServiceError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'RoomServiceError';
    this.status = status;
  }
}

export function sanitizeNick(raw: unknown): string {
  if (typeof raw !== 'string') return 'Závodník';
  let cleaned = '';
  for (const ch of raw) {
    const code = ch.charCodeAt(0);
    if (code >= 0x20 && code !== 0x7f) {
      cleaned += ch;
    }
  }
  const trimmed = cleaned.replace(/\s+/g, ' ').trim().slice(0, 16);
  return trimmed.length > 0 ? trimmed : 'Závodník';
}

export function normalizeCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6);
}

function randomHex(byteLength: number): string {
  const bytes = new Uint8Array(byteLength);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function generateRoomCode(): string {
  const bytes = new Uint8Array(CODE_LENGTH);
  globalThis.crypto.getRandomValues(bytes);
  let code = '';
  for (let i = 0; i < CODE_LENGTH; i += 1) {
    code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return code;
}

function pickFreeToy(
  players: readonly RoomPlayerRecord[],
  preferred: unknown,
): ToyId {
  const taken = new Set(players.map((p) => p.toy));
  if (isToyId(preferred) && !taken.has(preferred)) {
    return preferred;
  }
  return TOY_IDS.find((toy) => !taken.has(toy)) ?? TOY_IDS[0];
}

function isSignalKind(value: unknown): value is SignalKind {
  return value === 'offer' || value === 'answer' || value === 'ice';
}

function isRoomStatus(value: unknown): value is RoomStatus {
  return value === 'lobby' || value === 'racing';
}

async function loadActiveRoom(
  kv: KvStore,
  rawCode: unknown,
  now = Date.now(),
): Promise<RoomRecord | null> {
  const code = normalizeCode(rawCode);
  if (!code) return null;
  const room = await kv.get<RoomRecord>(ROOM_KEY(code));
  if (!room) {
    await kv.srem(PUBLIC_ROOMS_KEY, code);
    return null;
  }
  const idleLimit = room.status === 'racing' ? RACING_IDLE_MS : LOBBY_IDLE_MS;
  const activePlayers = room.players.filter(
    (p) => now - p.lastSeenAt <= idleLimit,
  );
  const hostAlive = activePlayers.some((p) => p.id === room.hostId);
  if (!hostAlive || activePlayers.length === 0) {
    await kv.del(ROOM_KEY(code));
    await kv.srem(PUBLIC_ROOMS_KEY, code);
    return null;
  }
  if (activePlayers.length !== room.players.length) {
    const updated: RoomRecord = { ...room, players: activePlayers };
    await kv.set(ROOM_KEY(code), updated, ROOM_TTL_SEC);
    return updated;
  }
  return room;
}

function requireMember(
  room: RoomRecord,
  playerId: unknown,
  token: unknown,
): RoomPlayerRecord {
  if (typeof playerId !== 'string' || typeof token !== 'string') {
    throw new RoomServiceError(403, 'Chybí ověření hráče.');
  }
  const member = room.players.find((p) => p.id === playerId);
  if (!member || member.token !== token) {
    throw new RoomServiceError(403, 'Neplatný přístup do pokoje.');
  }
  return member;
}

export async function listPublicRooms(
  kv: KvStore,
  now = Date.now(),
): Promise<RoomSummary[]> {
  const codes = await kv.smembers(PUBLIC_ROOMS_KEY);
  const summaries: RoomSummary[] = [];
  for (const code of codes) {
    const room = await loadActiveRoom(kv, code, now);
    if (!room?.isPublic) {
      await kv.srem(PUBLIC_ROOMS_KEY, code);
      continue;
    }
    if (room.status !== 'lobby' || room.players.length >= MAX_ROOM_PLAYERS) {
      continue;
    }
    const host = room.players.find((p) => p.id === room.hostId);
    summaries.push({
      code: room.code,
      hostNick: host?.nick ?? 'Host',
      mode: room.mode ?? 'classic',
      trackId: room.trackId,
      playerCount: room.players.length,
      maxPlayers: MAX_ROOM_PLAYERS,
      allowUpgrades: room.allowUpgrades,
    });
  }
  summaries.sort((a, b) => b.playerCount - a.playerCount);
  return summaries;
}

export interface CreateRoomInput {
  nick: unknown;
  toy?: unknown;
  upgrades?: unknown;
  isPublic?: unknown;
  allowUpgrades?: unknown;
  mode?: unknown;
  trackId?: unknown;
}

export interface RoomSessionResult {
  room: RoomState;
  playerId: string;
  token: string;
}

export async function createRoom(
  kv: KvStore,
  input: CreateRoomInput,
  now = Date.now(),
): Promise<RoomSessionResult> {
  let code = '';
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const candidate = generateRoomCode();
    const existing = await kv.get<RoomRecord>(ROOM_KEY(candidate));
    if (!existing) {
      code = candidate;
      break;
    }
  }
  if (!code) {
    throw new RoomServiceError(503, 'Nepodařilo se vytvořit nový pokoj.');
  }

  const hostId = `p-${randomHex(4)}`;
  const token = randomHex(16);
  const isPublic = input.isPublic !== false;
  const allowUpgrades = input.allowUpgrades === true;
  const mode: OnlineRoomMode = isOnlineRoomMode(input.mode)
    ? input.mode
    : 'classic';
  const trackId: TrackId = isTrackId(input.trackId) ? input.trackId : 'snack';
  const toy: ToyId = isToyId(input.toy) ? input.toy : TOY_IDS[0];

  const room: RoomRecord = {
    code,
    hostId,
    isPublic,
    allowUpgrades,
    mode,
    trackId,
    status: 'lobby',
    createdAt: now,
    players: [
      {
        id: hostId,
        token,
        nick: sanitizeNick(input.nick),
        toy,
        ready: true,
        upgrades: sanitizeApiUpgrades(input.upgrades),
        isHost: true,
        lastSeenAt: now,
      },
    ],
  };

  await kv.set(ROOM_KEY(code), room, ROOM_TTL_SEC);
  if (isPublic) {
    await kv.sadd(PUBLIC_ROOMS_KEY, code);
  }
  return { room: toPublicRoom(room), playerId: hostId, token };
}

export async function getRoom(
  kv: KvStore,
  rawCode: unknown,
  now = Date.now(),
): Promise<RoomState | null> {
  const room = await loadActiveRoom(kv, rawCode, now);
  return room ? toPublicRoom(room) : null;
}

export interface JoinRoomInput {
  code: unknown;
  nick: unknown;
  toy?: unknown;
  upgrades?: unknown;
}

export async function joinRoom(
  kv: KvStore,
  input: JoinRoomInput,
  now = Date.now(),
): Promise<RoomSessionResult> {
  const code = normalizeCode(input.code);
  if (!code) {
    throw new RoomServiceError(400, 'Zadej platný kód pokoje.');
  }
  const room = await loadActiveRoom(kv, code, now);
  if (!room) {
    throw new RoomServiceError(404, 'Pokoj neexistuje nebo už skončil.');
  }
  if (room.status !== 'lobby') {
    throw new RoomServiceError(409, 'V tomto pokoji už probíhá závod.');
  }
  if (room.players.length >= MAX_ROOM_PLAYERS) {
    throw new RoomServiceError(409, 'Pokoj je už plný (6/6).');
  }

  const playerId = `p-${randomHex(4)}`;
  const token = randomHex(16);
  const toy = pickFreeToy(room.players, input.toy);

  room.players.push({
    id: playerId,
    token,
    nick: sanitizeNick(input.nick),
    toy,
    ready: false,
    upgrades: sanitizeApiUpgrades(input.upgrades),
    isHost: false,
    lastSeenAt: now,
  });

  await kv.set(ROOM_KEY(code), room, ROOM_TTL_SEC);
  return { room: toPublicRoom(room), playerId, token };
}

export async function quickPlay(
  kv: KvStore,
  input: { nick: unknown; toy?: unknown; upgrades?: unknown },
  now = Date.now(),
): Promise<RoomSessionResult> {
  const openRooms = await listPublicRooms(kv, now);
  for (const summary of openRooms) {
    try {
      return await joinRoom(
        kv,
        {
          code: summary.code,
          nick: input.nick,
          toy: input.toy,
          upgrades: input.upgrades,
        },
        now,
      );
    } catch {
      // Room filled or started in the meantime; try the next one
    }
  }
  return createRoom(
    kv,
    {
      nick: input.nick,
      toy: input.toy,
      upgrades: input.upgrades,
      isPublic: true,
      allowUpgrades: false,
      mode: 'classic',
      trackId: 'snack',
    },
    now,
  );
}

export interface UpdateRoomInput {
  code: unknown;
  playerId: unknown;
  token: unknown;
  nick?: unknown;
  toy?: unknown;
  ready?: unknown;
  upgrades?: unknown;
  trackId?: unknown;
  allowUpgrades?: unknown;
  mode?: unknown;
  isPublic?: unknown;
  status?: unknown;
}

export async function updateRoom(
  kv: KvStore,
  input: UpdateRoomInput,
  now = Date.now(),
): Promise<RoomState> {
  const room = await loadActiveRoom(kv, input.code, now);
  if (!room) {
    throw new RoomServiceError(404, 'Pokoj neexistuje nebo už skončil.');
  }
  const member = requireMember(room, input.playerId, input.token);
  member.lastSeenAt = now;

  if (input.nick !== undefined) {
    member.nick = sanitizeNick(input.nick);
  }
  if (input.toy !== undefined && isToyId(input.toy)) {
    const takenByOther = room.players.some(
      (p) => p.id !== member.id && p.toy === input.toy,
    );
    if (!takenByOther) {
      member.toy = input.toy;
    }
  }
  if (typeof input.ready === 'boolean') {
    member.ready = input.ready;
  }
  if (input.upgrades !== undefined) {
    member.upgrades = sanitizeApiUpgrades(input.upgrades);
  }

  if (member.isHost) {
    if (input.trackId !== undefined && isTrackId(input.trackId)) {
      room.trackId = input.trackId;
    }
    if (typeof input.allowUpgrades === 'boolean') {
      room.allowUpgrades = input.allowUpgrades;
    }
    if (input.mode !== undefined && isOnlineRoomMode(input.mode)) {
      room.mode = input.mode;
    }
    if (typeof input.isPublic === 'boolean') {
      room.isPublic = input.isPublic;
    }
    if (input.status !== undefined && isRoomStatus(input.status)) {
      room.status = input.status;
    }
    if (room.isPublic && room.status === 'lobby') {
      await kv.sadd(PUBLIC_ROOMS_KEY, room.code);
    } else {
      await kv.srem(PUBLIC_ROOMS_KEY, room.code);
    }
  }

  await kv.set(ROOM_KEY(room.code), room, ROOM_TTL_SEC);
  return toPublicRoom(room);
}

export async function heartbeatRoom(
  kv: KvStore,
  input: { code: unknown; playerId: unknown; token: unknown },
  now = Date.now(),
): Promise<RoomState> {
  const room = await loadActiveRoom(kv, input.code, now);
  if (!room) {
    throw new RoomServiceError(404, 'Pokoj neexistuje nebo už skončil.');
  }
  const member = requireMember(room, input.playerId, input.token);
  member.lastSeenAt = now;
  await kv.set(ROOM_KEY(room.code), room, ROOM_TTL_SEC);
  return toPublicRoom(room);
}

export async function leaveRoom(
  kv: KvStore,
  input: { code: unknown; playerId: unknown; token: unknown },
  now = Date.now(),
): Promise<{ closed: boolean }> {
  const room = await loadActiveRoom(kv, input.code, now);
  if (!room) {
    return { closed: true };
  }
  const member = requireMember(room, input.playerId, input.token);
  if (member.isHost) {
    await kv.del(ROOM_KEY(room.code));
    await kv.srem(PUBLIC_ROOMS_KEY, room.code);
    return { closed: true };
  }
  room.players = room.players.filter((p) => p.id !== member.id);
  await kv.set(ROOM_KEY(room.code), room, ROOM_TTL_SEC);
  return { closed: false };
}

export async function pushSignal(
  kv: KvStore,
  input: {
    code: unknown;
    fromId: unknown;
    token: unknown;
    toId: unknown;
    kind: unknown;
    data: unknown;
  },
  now = Date.now(),
): Promise<void> {
  const room = await loadActiveRoom(kv, input.code, now);
  if (!room) {
    throw new RoomServiceError(404, 'Pokoj neexistuje nebo už skončil.');
  }
  const sender = requireMember(room, input.fromId, input.token);
  if (
    typeof input.toId !== 'string' ||
    !room.players.some((p) => p.id === input.toId)
  ) {
    throw new RoomServiceError(404, 'Cílový hráč už není v pokoji.');
  }
  if (!isSignalKind(input.kind)) {
    throw new RoomServiceError(400, 'Neplatný typ WebRTC signálu.');
  }
  sender.lastSeenAt = now;
  await kv.set(ROOM_KEY(room.code), room, ROOM_TTL_SEC);

  const message: SignalMessage = {
    fromId: sender.id,
    toId: input.toId,
    kind: input.kind,
    data: input.data,
    ts: now,
  };
  await kv.rpush(SIGNAL_KEY(room.code, input.toId), message, SIGNAL_TTL_SEC);
}

export async function pullSignals(
  kv: KvStore,
  input: { code: unknown; playerId: unknown; token: unknown },
  now = Date.now(),
): Promise<SignalMessage[]> {
  const room = await loadActiveRoom(kv, input.code, now);
  if (!room) {
    throw new RoomServiceError(404, 'Pokoj neexistuje nebo už skončil.');
  }
  const member = requireMember(room, input.playerId, input.token);
  member.lastSeenAt = now;
  await kv.set(ROOM_KEY(room.code), room, ROOM_TTL_SEC);
  return kv.lrangeAndClear<SignalMessage>(SIGNAL_KEY(room.code, member.id));
}
