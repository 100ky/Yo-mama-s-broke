import type { ToyKind } from '../sim/racers';
import type { UpgradeLevels } from '../sim/upgrades';

export type RoomStatus = 'lobby' | 'racing';
export type OnlineRoomMode = 'classic' | 'cup';

export interface OnlinePlayerInfo {
  readonly id: string;
  readonly nick: string;
  readonly toy: ToyKind;
  readonly ready: boolean;
  readonly upgrades: UpgradeLevels;
  readonly isHost: boolean;
  readonly lastSeenAt: number;
}

export interface OnlineRoomInfo {
  readonly code: string;
  readonly hostId: string;
  readonly isPublic: boolean;
  readonly allowUpgrades: boolean;
  readonly mode: OnlineRoomMode;
  readonly trackId: string;
  readonly status: RoomStatus;
  readonly createdAt: number;
  readonly players: readonly OnlinePlayerInfo[];
}

export interface OnlineRoomSummary {
  readonly code: string;
  readonly hostNick: string;
  readonly mode: OnlineRoomMode;
  readonly trackId: string;
  readonly playerCount: number;
  readonly maxPlayers: number;
  readonly allowUpgrades: boolean;
}

export interface RoomJoinResult {
  readonly room: OnlineRoomInfo;
  readonly playerId: string;
  readonly token: string;
}

export type SignalKind = 'offer' | 'answer' | 'ice';

export interface SignalEnvelope {
  readonly fromId: string;
  readonly toId: string;
  readonly kind: SignalKind;
  readonly data: unknown;
  readonly ts: number;
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(init?.headers ?? {}),
      },
      cache: 'no-store',
    });
  } catch {
    throw new Error('Nelze se spojit se serverem. Zkontroluj připojení.');
  }
  const data = (await response.json().catch(() => null)) as
    | (T & { error?: string })
    | null;
  if (!response.ok) {
    throw new Error(data?.error ?? `Chyba serveru (${response.status}).`);
  }
  if (!data) {
    throw new Error('Server vrátil neplatnou odpověď.');
  }
  return data;
}

export async function fetchPublicRooms(): Promise<OnlineRoomSummary[]> {
  const data = await requestJson<{ rooms: OnlineRoomSummary[] }>('/api/rooms');
  return data.rooms;
}

export async function quickPlayRoom(input: {
  nick: string;
  toy: ToyKind;
  upgrades: UpgradeLevels;
}): Promise<RoomJoinResult> {
  return requestJson<RoomJoinResult>('/api/rooms', {
    method: 'POST',
    body: JSON.stringify({ action: 'quick', ...input }),
  });
}

export async function createOnlineRoom(input: {
  nick: string;
  toy: ToyKind;
  upgrades: UpgradeLevels;
  isPublic: boolean;
  allowUpgrades: boolean;
  mode?: OnlineRoomMode;
  trackId: string;
}): Promise<RoomJoinResult> {
  return requestJson<RoomJoinResult>('/api/rooms', {
    method: 'POST',
    body: JSON.stringify({ action: 'create', ...input }),
  });
}

export async function fetchRoom(code: string): Promise<OnlineRoomInfo> {
  const params = new URLSearchParams({ code });
  const data = await requestJson<{ room: OnlineRoomInfo }>(
    `/api/room?${params.toString()}`,
  );
  return data.room;
}

export async function joinOnlineRoom(input: {
  code: string;
  nick: string;
  toy: ToyKind;
  upgrades: UpgradeLevels;
}): Promise<RoomJoinResult> {
  return requestJson<RoomJoinResult>('/api/room', {
    method: 'POST',
    body: JSON.stringify({ action: 'join', ...input }),
  });
}

export async function updateOnlineRoom(input: {
  code: string;
  playerId: string;
  token: string;
  nick?: string;
  toy?: ToyKind;
  ready?: boolean;
  upgrades?: UpgradeLevels;
  trackId?: string;
  allowUpgrades?: boolean;
  mode?: OnlineRoomMode;
  isPublic?: boolean;
  status?: RoomStatus;
}): Promise<OnlineRoomInfo> {
  const data = await requestJson<{ room: OnlineRoomInfo }>('/api/room', {
    method: 'POST',
    body: JSON.stringify({ action: 'update', ...input }),
  });
  return data.room;
}

export async function sendRoomHeartbeat(input: {
  code: string;
  playerId: string;
  token: string;
}): Promise<OnlineRoomInfo> {
  const data = await requestJson<{ room: OnlineRoomInfo }>('/api/room', {
    method: 'POST',
    body: JSON.stringify({ action: 'heartbeat', ...input }),
  });
  return data.room;
}

export async function leaveOnlineRoom(input: {
  code: string;
  playerId: string;
  token: string;
}): Promise<void> {
  await requestJson('/api/room', {
    method: 'POST',
    body: JSON.stringify({ action: 'leave', ...input }),
  }).catch(() => {
    // Best-effort cleanup when closing
  });
}

export async function pushRoomSignal(input: {
  code: string;
  fromId: string;
  token: string;
  toId: string;
  kind: SignalKind;
  data: unknown;
}): Promise<void> {
  await requestJson('/api/signal', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function pullRoomSignals(input: {
  code: string;
  playerId: string;
  token: string;
}): Promise<SignalEnvelope[]> {
  const params = new URLSearchParams({
    code: input.code,
    playerId: input.playerId,
    token: input.token,
  });
  const data = await requestJson<{ signals: SignalEnvelope[] }>(
    `/api/signal?${params.toString()}`,
  );
  return data.signals;
}
