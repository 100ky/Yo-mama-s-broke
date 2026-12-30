import { ClientNetworkSession } from '../session/ClientNetworkSession';
import { HostNetworkSession } from '../session/HostNetworkSession';
import {
  lineUpOnlineRacers,
  type RacerDefinition,
  type ToyKind,
} from '../sim/racers';
import { createTrack } from '../sim/track';
import { TRACKS } from '../sim/tracks';
import {
  buildFromUpgrades,
  DEFAULT_UPGRADES,
  type UpgradeLevels,
} from '../sim/upgrades';
import { useGameStore } from '../store/gameStore';
import type { ReliableMessage } from './protocol';
import {
  createOnlineRoom,
  fetchPublicRooms,
  fetchRoom,
  joinOnlineRoom,
  leaveOnlineRoom,
  type OnlineRoomInfo,
  type OnlineRoomSummary,
  quickPlayRoom,
  sendRoomHeartbeat,
  updateOnlineRoom,
} from './roomApi';
import { type PeerConnState, WebRtcStarTransport } from './webrtcStar';

const LOBBY_POLL_MS = 1600;
const HEARTBEAT_MS = 10_000;

export interface OnlineControllerState {
  publicRooms: readonly OnlineRoomSummary[];
  room: OnlineRoomInfo | null;
  playerId: string | null;
  peerStates: Readonly<Record<string, PeerConnState>>;
  isBusy: boolean;
  error: string | null;
}

class OnlineControllerImpl {
  private state: OnlineControllerState = {
    publicRooms: [],
    room: null,
    playerId: null,
    peerStates: {},
    isBusy: false,
    error: null,
  };
  private readonly listeners = new Set<() => void>();
  private token: string | null = null;
  private transport: WebRtcStarTransport | null = null;
  private reliableUnsub: (() => void) | null = null;
  private peerStateUnsub: (() => void) | null = null;
  private peerDisconnectUnsub: (() => void) | null = null;
  private lobbyPollTimer: number | null = null;
  private heartbeatTimer: number | null = null;

  getState(): OnlineControllerState {
    return this.state;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private setState(patch: Partial<OnlineControllerState>): void {
    this.state = { ...this.state, ...patch };
    for (const listener of this.listeners) listener();
  }

  clearError(): void {
    if (this.state.error !== null) this.setState({ error: null });
  }

  retryConnection(): void {
    if (!this.transport) return;
    this.setState({ error: null });
    this.transport.retryHostConnection();
  }

  async refreshPublicRooms(): Promise<void> {
    try {
      const publicRooms = await fetchPublicRooms();
      this.setState({ publicRooms, error: null });
    } catch (error) {
      this.setState({ error: (error as Error).message });
    }
  }

  async quickPlay(
    nick: string,
    toy: ToyKind,
    upgrades: UpgradeLevels,
  ): Promise<void> {
    this.setState({ isBusy: true, error: null });
    try {
      const result = await quickPlayRoom({ nick, toy, upgrades });
      this.enterRoom(result.room, result.playerId, result.token);
    } catch (error) {
      this.setState({ isBusy: false, error: (error as Error).message });
    }
  }

  async createRoom(input: {
    nick: string;
    toy: ToyKind;
    upgrades: UpgradeLevels;
    isPublic: boolean;
    allowUpgrades: boolean;
    trackId: string;
  }): Promise<void> {
    this.setState({ isBusy: true, error: null });
    try {
      const result = await createOnlineRoom(input);
      this.enterRoom(result.room, result.playerId, result.token);
    } catch (error) {
      this.setState({ isBusy: false, error: (error as Error).message });
    }
  }

  async joinRoom(
    code: string,
    nick: string,
    toy: ToyKind,
    upgrades: UpgradeLevels,
  ): Promise<void> {
    this.setState({ isBusy: true, error: null });
    try {
      const result = await joinOnlineRoom({ code, nick, toy, upgrades });
      this.enterRoom(result.room, result.playerId, result.token);
    } catch (error) {
      this.setState({ isBusy: false, error: (error as Error).message });
    }
  }

  private enterRoom(
    room: OnlineRoomInfo,
    playerId: string,
    token: string,
  ): void {
    this.tearDownTransport();
    this.stopLobbyTimers();
    this.token = token;
    const isHost = room.hostId === playerId;

    const transport = new WebRtcStarTransport({
      roomCode: room.code,
      localId: playerId,
      token,
      isHost,
      hostId: room.hostId,
    });
    this.transport = transport;
    this.peerStateUnsub = transport.onPeerStateChange(() => {
      this.setState({ peerStates: transport.getPeerStates() });
    });
    this.reliableUnsub = transport.onReliable((peerId, message) => {
      this.handleReliableMessage(peerId, message);
    });
    this.peerDisconnectUnsub = transport.onPeerDisconnect((peerId) => {
      const { room: activeRoom } = this.state;
      if (
        !activeRoom ||
        useGameStore.getState().online === null ||
        activeRoom.hostId !== peerId
      ) {
        return;
      }
      this.handleHostDropped();
    });
    transport.startSignaling();

    this.setState({
      room,
      playerId,
      peerStates: {},
      isBusy: false,
      error: null,
    });
    this.startLobbyTimers();
  }

  private startLobbyTimers(): void {
    this.stopLobbyTimers();
    this.lobbyPollTimer = window.setInterval(() => {
      void this.pollLobbyRoom();
    }, LOBBY_POLL_MS);
    this.heartbeatTimer = window.setInterval(() => {
      void this.sendHeartbeat();
    }, HEARTBEAT_MS);
  }

  private stopLobbyTimers(): void {
    if (this.lobbyPollTimer !== null) {
      window.clearInterval(this.lobbyPollTimer);
      this.lobbyPollTimer = null;
    }
    if (this.heartbeatTimer !== null) {
      window.clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private async pollLobbyRoom(): Promise<void> {
    const { room } = this.state;
    if (!room || useGameStore.getState().online !== null) return;
    try {
      const updated = await fetchRoom(room.code);
      this.setState({ room: updated });
    } catch {
      this.handleHostDropped();
    }
  }

  private async sendHeartbeat(): Promise<void> {
    const { room, playerId } = this.state;
    if (!room || !playerId || !this.token) return;
    if (useGameStore.getState().online !== null) return;
    try {
      const updated = await sendRoomHeartbeat({
        code: room.code,
        playerId,
        token: this.token,
      });
      this.setState({ room: updated });
    } catch {
      // Poll handles room closure
    }
  }

  async updateMyToy(toy: ToyKind): Promise<void> {
    const { room, playerId } = this.state;
    if (!room || !playerId || !this.token) return;
    try {
      const updated = await updateOnlineRoom({
        code: room.code,
        playerId,
        token: this.token,
        toy,
      });
      this.setState({ room: updated, error: null });
    } catch (error) {
      this.setState({ error: (error as Error).message });
    }
  }

  async updateRoomSettings(patch: {
    trackId?: string;
    allowUpgrades?: boolean;
    isPublic?: boolean;
  }): Promise<void> {
    const { room, playerId } = this.state;
    if (!room || !playerId || !this.token) return;
    try {
      const updated = await updateOnlineRoom({
        code: room.code,
        playerId,
        token: this.token,
        ...patch,
      });
      this.setState({ room: updated, error: null });
    } catch (error) {
      this.setState({ error: (error as Error).message });
    }
  }

  async startRace(): Promise<void> {
    const { room, playerId } = this.state;
    if (!room || !playerId || !this.token || !this.transport) return;
    if (room.hostId !== playerId) return;

    this.setState({ isBusy: true, error: null });
    try {
      // Sync latest room players right before launching
      const latestRoom = await updateOnlineRoom({
        code: room.code,
        playerId,
        token: this.token,
        status: 'racing',
      });
      this.setState({ room: latestRoom, isBusy: false });

      const trackDef =
        TRACKS.find((t) => t.id === latestRoom.trackId) ?? TRACKS[0];
      const track = createTrack(trackDef);
      const racers = lineUpOnlineRacers(
        latestRoom.players.map((p) => ({
          id: p.id,
          name: p.nick,
          toy: p.toy,
        })),
      );
      const upgradesById = new Map(
        latestRoom.players.map((p) => [p.id, p.upgrades]),
      );
      const racerUpgrades = racers.map((r) =>
        latestRoom.allowUpgrades && r.bot === undefined
          ? (upgradesById.get(r.id) ?? DEFAULT_UPGRADES)
          : DEFAULT_UPGRADES,
      );
      const builds = racerUpgrades.map(buildFromUpgrades);

      // Pause all Vercel/Redis polling during active racing
      this.stopLobbyTimers();
      this.transport.stopPolling();

      const seed = Math.floor(Math.random() * 2 ** 32);
      const session = new HostNetworkSession({
        track,
        trackId: trackDef.id,
        racers,
        racerUpgrades,
        allowUpgrades: latestRoom.allowUpgrades,
        localPlayerId: playerId,
        seed,
        builds,
        transport: this.transport,
      });

      useGameStore.getState().startOnlineRace({
        roomCode: latestRoom.code,
        playerId,
        isHost: true,
        allowUpgrades: latestRoom.allowUpgrades,
        track: trackDef,
        racers,
        racerUpgrades,
        session,
      });
    } catch (error) {
      this.setState({ isBusy: false, error: (error as Error).message });
    }
  }

  private handleReliableMessage(
    peerId: string,
    message: ReliableMessage,
  ): void {
    const { room, playerId } = this.state;
    if (!room || !playerId || !this.transport) return;
    if (peerId !== room.hostId) return;

    if (message.type === 'race-start') {
      const trackDef =
        TRACKS.find((t) => t.id === message.trackId) ?? TRACKS[0];
      const track = createTrack(trackDef);
      const racers: RacerDefinition[] = message.racers.map((slot) => ({
        id: slot.id,
        name: slot.name,
        toy: slot.toy,
        ...(slot.isHuman ? {} : { bot: { pace: 22, lane: 0 } }),
      }));
      const racerUpgrades = message.racers.map((slot) => slot.upgrades);
      const builds = racerUpgrades.map(buildFromUpgrades);

      this.stopLobbyTimers();
      this.transport.stopPolling();

      const session = new ClientNetworkSession({
        track,
        racers,
        builds,
        transport: this.transport,
        hostPeerId: room.hostId,
        pickupLayout: message.pickups,
        movableLayout: message.movables,
        onPing: (rttMs) => useGameStore.getState().setOnlinePingMs(rttMs),
        onHostDisconnect: () => this.handleHostDropped(),
      });

      useGameStore.getState().startOnlineRace({
        roomCode: room.code,
        playerId,
        isHost: false,
        allowUpgrades: message.allowUpgrades,
        track: trackDef,
        racers,
        racerUpgrades,
        session,
      });
      return;
    }

    if (message.type === 'return-lobby') {
      this.resumeLobbyAfterRace();
    }
  }

  async returnToLobby(): Promise<void> {
    const { room, playerId } = this.state;
    if (!room || !playerId || !this.token) {
      await this.leaveRoom();
      return;
    }
    if (room.hostId === playerId) {
      this.transport?.sendReliable('all', { type: 'return-lobby' });
      const updated = await updateOnlineRoom({
        code: room.code,
        playerId,
        token: this.token,
        status: 'lobby',
      }).catch(() => room);
      this.setState({ room: updated });
    }
    this.resumeLobbyAfterRace();
  }

  private resumeLobbyAfterRace(): void {
    useGameStore.getState().exitOnlineToLobby();
    this.transport?.startSignaling();
    this.startLobbyTimers();
    void this.pollLobbyRoom();
  }

  private handleHostDropped(): void {
    this.cleanupLocal();
    useGameStore
      .getState()
      .exitOnlineToMenu('Hostitel ukončil pokoj nebo došlo ke ztrátě spojení.');
  }

  async leaveRoom(): Promise<void> {
    const { room, playerId } = this.state;
    const token = this.token;
    this.cleanupLocal();
    if (room && playerId && token) {
      await leaveOnlineRoom({ code: room.code, playerId, token });
    }
    if (useGameStore.getState().online !== null) {
      useGameStore.getState().exitOnlineToMenu();
    }
  }

  private tearDownTransport(): void {
    this.reliableUnsub?.();
    this.reliableUnsub = null;
    this.peerStateUnsub?.();
    this.peerStateUnsub = null;
    this.peerDisconnectUnsub?.();
    this.peerDisconnectUnsub = null;
    this.transport?.closeAll();
    this.transport = null;
  }

  private cleanupLocal(): void {
    this.stopLobbyTimers();
    this.tearDownTransport();
    this.token = null;
    this.setState({
      room: null,
      playerId: null,
      peerStates: {},
      isBusy: false,
    });
  }
}

export const onlineController = new OnlineControllerImpl();
