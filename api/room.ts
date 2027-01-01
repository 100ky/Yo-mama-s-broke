import { getKvStore, RedisNotConfiguredError } from './_lib/kv.js';
import {
  getRoom,
  heartbeatRoom,
  joinRoom,
  leaveRoom,
  RoomServiceError,
  updateRoom,
} from './_lib/roomService.js';

function json(body: unknown, status = 200): Response {
  return Response.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  });
}

function handleError(error: unknown): Response {
  if (error instanceof RedisNotConfiguredError) {
    return json({ error: error.message }, 503);
  }
  if (error instanceof RoomServiceError) {
    return json({ error: error.message }, error.status);
  }
  console.error('[api/room]', error);
  return json({ error: 'Chyba serveru při práci s pokojem.' }, 500);
}

export async function GET(request: Request): Promise<Response> {
  try {
    const code = new URL(request.url).searchParams.get('code');
    if (!code) return json({ error: 'Chybí kód pokoje.' }, 400);
    const kv = getKvStore();
    const room = await getRoom(kv, code);
    if (!room) return json({ error: 'Pokoj neexistuje nebo už skončil.' }, 404);
    return json({ room });
  } catch (error) {
    return handleError(error);
  }
}

export async function POST(request: Request): Promise<Response> {
  try {
    const body = (await request.json().catch(() => null)) as Record<
      string,
      unknown
    > | null;
    if (!body) return json({ error: 'Neplatný JSON požadavek.' }, 400);

    const kv = getKvStore();
    if (body.action === 'join') {
      const result = await joinRoom(kv, {
        code: body.code,
        nick: body.nick,
        toy: body.toy,
        upgrades: body.upgrades,
      });
      return json(result, 200);
    }
    if (body.action === 'update') {
      const room = await updateRoom(kv, {
        code: body.code,
        playerId: body.playerId,
        token: body.token,
        nick: body.nick,
        toy: body.toy,
        ready: body.ready,
        upgrades: body.upgrades,
        trackId: body.trackId,
        allowUpgrades: body.allowUpgrades,
        mode: body.mode,
        isPublic: body.isPublic,
        status: body.status,
      });
      return json({ room }, 200);
    }
    if (body.action === 'heartbeat') {
      const room = await heartbeatRoom(kv, {
        code: body.code,
        playerId: body.playerId,
        token: body.token,
      });
      return json({ room }, 200);
    }
    if (body.action === 'leave') {
      const result = await leaveRoom(kv, {
        code: body.code,
        playerId: body.playerId,
        token: body.token,
      });
      return json(result, 200);
    }
    return json({ error: 'Neznámá akce.' }, 400);
  } catch (error) {
    return handleError(error);
  }
}
