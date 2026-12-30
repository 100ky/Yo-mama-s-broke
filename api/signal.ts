import { getKvStore, RedisNotConfiguredError } from './_lib/kv.js';
import {
  pullSignals,
  pushSignal,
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
  console.error('[api/signal]', error);
  return json({ error: 'Chyba serveru při WebRTC signalizaci.' }, 500);
}

export async function GET(request: Request): Promise<Response> {
  try {
    const params = new URL(request.url).searchParams;
    const kv = getKvStore();
    const signals = await pullSignals(kv, {
      code: params.get('code'),
      playerId: params.get('playerId'),
      token: params.get('token'),
    });
    return json({ signals });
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
    await pushSignal(kv, {
      code: body.code,
      fromId: body.fromId,
      token: body.token,
      toId: body.toId,
      kind: body.kind,
      data: body.data,
    });
    return json({ ok: true });
  } catch (error) {
    return handleError(error);
  }
}
