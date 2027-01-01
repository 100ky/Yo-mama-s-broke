import { describe, expect, it } from 'vitest';
import { MemoryKvStore } from '../../api/_lib/kv';
import {
  createRoom,
  getRoom,
  joinRoom,
  leaveRoom,
  listPublicRooms,
  pullSignals,
  pushSignal,
  quickPlay,
  updateRoom,
} from '../../api/_lib/roomService';

describe('roomService', () => {
  it('creates public and private rooms and hides private ones from listing', async () => {
    const kv = new MemoryKvStore();
    const pub = await createRoom(kv, {
      nick: 'Honza',
      toy: 'tin-car',
      isPublic: true,
      allowUpgrades: false,
      trackId: 'snack',
    });
    const priv = await createRoom(kv, {
      nick: 'Tajný',
      toy: 'duck',
      isPublic: false,
      allowUpgrades: true,
      trackId: 'aquarium',
    });

    const listed = await listPublicRooms(kv);
    expect(listed).toHaveLength(1);
    expect(listed[0].code).toBe(pub.room.code);
    expect(listed[0].allowUpgrades).toBe(false);
    expect(await getRoom(kv, priv.room.code)).not.toBeNull();
  });

  it('matches players with quickPlay and keeps toys unique', async () => {
    const kv = new MemoryKvStore();
    const first = await quickPlay(kv, { nick: 'Hráč A', toy: 'rabbit' });
    const second = await quickPlay(kv, { nick: 'Hráč B', toy: 'rabbit' });

    expect(second.room.code).toBe(first.room.code);
    expect(second.room.players).toHaveLength(2);
    expect(second.room.players[0].toy).toBe('rabbit');
    expect(second.room.players[1].toy).not.toBe('rabbit');
  });

  it('allows only the host to change room settings and closes room when host leaves', async () => {
    const kv = new MemoryKvStore();
    const host = await createRoom(kv, {
      nick: 'Host',
      toy: 'tin-car',
      isPublic: true,
      trackId: 'snack',
    });
    const guest = await joinRoom(kv, {
      code: host.room.code,
      nick: 'Hosté',
      toy: 'duck',
    });

    // Guest joins unready and can toggle their own ready status
    expect(guest.room.players.find((p) => p.id === guest.playerId)?.ready).toBe(
      false,
    );

    // Guest joins unready and can toggle their own ready status
    expect(guest.room.players.find((p) => p.id === guest.playerId)?.ready).toBe(
      false,
    );

    // Guest cannot change trackId or allowUpgrades
    const afterGuest = await updateRoom(kv, {
      code: host.room.code,
      playerId: guest.playerId,
      token: guest.token,
      ready: true,
      trackId: 'attic',
      allowUpgrades: true,
    });
    expect(afterGuest.trackId).toBe('snack');
    expect(afterGuest.allowUpgrades).toBe(false);
    expect(afterGuest.players.find((p) => p.id === guest.playerId)?.ready).toBe(
      true,
    );
    expect(afterGuest.players.find((p) => p.id === guest.playerId)?.ready).toBe(
      true,
    );

    // Host can change trackId and allowUpgrades
    const afterHost = await updateRoom(kv, {
      code: host.room.code,
      playerId: host.playerId,
      token: host.token,
      trackId: 'attic',
      allowUpgrades: true,
    });
    expect(afterHost.trackId).toBe('attic');
    expect(afterHost.allowUpgrades).toBe(true);

    // Guest (2nd player) can update their own upgrades without affecting the host
    const afterGuestUpgrade = await updateRoom(kv, {
      code: host.room.code,
      playerId: guest.playerId,
      token: guest.token,
      upgrades: { sturdy: 2, spring: 1, wheels: 3 },
    });
    expect(
      afterGuestUpgrade.players.find((p) => p.id === guest.playerId)?.upgrades,
    ).toEqual({ sturdy: 2, spring: 1, wheels: 3 });
    expect(
      afterGuestUpgrade.players.find((p) => p.id === host.playerId)?.upgrades,
    ).toEqual({ sturdy: 0, spring: 0, wheels: 0 });

    const closed = await leaveRoom(kv, {
      code: host.room.code,
      playerId: host.playerId,
      token: host.token,
    });
    expect(closed.closed).toBe(true);
    expect(await getRoom(kv, host.room.code)).toBeNull();
  });

  it('delivers and clears WebRTC signals securely', async () => {
    const kv = new MemoryKvStore();
    const host = await createRoom(kv, { nick: 'Host', toy: 'tin-car' });
    const guest = await joinRoom(kv, {
      code: host.room.code,
      nick: 'Client',
      toy: 'duck',
    });

    await pushSignal(kv, {
      code: host.room.code,
      fromId: guest.playerId,
      token: guest.token,
      toId: host.playerId,
      kind: 'offer',
      data: { sdp: 'fake-offer' },
    });

    const received = await pullSignals(kv, {
      code: host.room.code,
      playerId: host.playerId,
      token: host.token,
    });
    expect(received).toHaveLength(1);
    expect(received[0].kind).toBe('offer');
    expect(received[0].fromId).toBe(guest.playerId);

    const empty = await pullSignals(kv, {
      code: host.room.code,
      playerId: host.playerId,
      token: host.token,
    });
    expect(empty).toHaveLength(0);
  });

  it('supports classic and cup modes with host-only mode changes', async () => {
    const kv = new MemoryKvStore();
    const host = await createRoom(kv, {
      nick: 'Host',
      toy: 'tin-car',
      isPublic: true,
      mode: 'cup',
      trackId: 'snack',
    });
    expect(host.room.mode).toBe('cup');

    const listed = await listPublicRooms(kv);
    expect(listed[0].mode).toBe('cup');

    const guest = await joinRoom(kv, {
      code: host.room.code,
      nick: 'Klient',
      toy: 'duck',
    });

    // Guest cannot change room mode
    const afterGuest = await updateRoom(kv, {
      code: host.room.code,
      playerId: guest.playerId,
      token: guest.token,
      mode: 'classic',
    });
    expect(afterGuest.mode).toBe('cup');

    // Host can switch room mode
    const afterHost = await updateRoom(kv, {
      code: host.room.code,
      playerId: host.playerId,
      token: host.token,
      mode: 'classic',
    });
    expect(afterHost.mode).toBe('classic');
  });
});
