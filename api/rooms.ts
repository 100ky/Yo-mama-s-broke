import { getKvStore, RedisNotConfiguredError } from './_lib/kv.js';
import {
  createRoom,
  listPublicRooms,
  quickPlay,
  RoomServiceError,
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
  console.error('[api/rooms]', error);
  return json({ error: 'Chyba serveru při práci s pokoji.' }, 500);
}

export async function GET(): Promise<Response> {
  try {
    const kv = getKvStore();
    const rooms = await listPublicRooms(kv);
    return json({ rooms });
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
    if (body.action === 'quick') {
      const result = await quickPlay(kv, {
        nick: body.nick,
        toy: body.toy,
        upgrades: body.upgrades,
      });
      return json(result, 200);
    }
    if (body.action === 'create') {
      const result = await createRoom(kv, {
        nick: body.nick,
        toy: body.toy,
        upgrades: body.upgrades,
        isPublic: body.isPublic,
        allowUpgrades: body.allowUpgrades,
        mode: body.mode,
        trackId: body.trackId,
      });
      return json(result, 201);
    }
    return json({ error: 'Neznámá akce.' }, 400);
  } catch (error) {
    return handleError(error);
  }
}
