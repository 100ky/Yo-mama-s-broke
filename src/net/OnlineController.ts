import { ClientNetworkSession } from '../session/ClientNetworkSession';
import { HostNetworkSession } from '../session/HostNetworkSession';
import { scoreCupRace } from '../sim/cup';
import {
  lineUpOnlineRacers,
  type RacerDefinition,
  type ToyKind,
} from '../sim/racers';
import { getStandings } from '../sim/standings';
import { createTrack, type TrackDefinition } from '../sim/track';
import { TRACKS } from '../sim/tracks';
import type { WorldSnapshot } from '../sim/types';
import {
  buildFromUpgrades,
  DEFAULT_UPGRADES,
  sanitizeUpgrades,
  type UpgradeLevels,
} from '../sim/upgrades';
import { useGameStore } from '../store/gameStore';
import type { OnlineCupMeta, ReliableMessage } from './protocol';
import {
  createOnlineRoom,
  fetchPublicRooms,
  fetchRoom,
  joinOnlineRoom,
  leaveOnlineRoom,
  type OnlineRoomInfo,
  type OnlineRoomMode,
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
  postRaceReadyIds: readonly string[];
  postRaceRequiredIds: readonly string[];
  isBusy: boolean;
  error: string | null;
}

class OnlineControllerImpl {
  private state: OnlineControllerState = {
    publicRooms: [],
    room: null,
    playerId: null,
    peerStates: {},
    postRaceReadyIds: [],
    postRaceRequiredIds: [],
    isBusy: false,
    error: null,
  };
  private readonly listeners = new Set<() => void>();
  private token: string | null = null;
  private transport: WebRtcStarTransport | null = null;
  private reliableUnsub: (() => void) | null = null;
  private peerStateUnsub: (() => void) | null = null;
  private peerDisconnectUnsub: (() => void) | null = null;
  private storeUnsub: (() => void) | null = null;
  private lobbyPollTimer: number | null = null;
  private heartbeatTimer: number | null = null;
  private disconnectedDuringRace = new Set<string>();
  private activeCup: {
    raceIndex: number;
    totalRaces: number;
    trackIds: readonly string[];
    scores: Readonly<Record<string, number>>;
    scoredRaceIndex: number;
    racers: readonly RacerDefinition[];
    allowUpgrades: boolean;
    roomCode: string;
    upgradesById: Map<string, UpgradeLevels>;
  } | null = null;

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
    mode?: OnlineRoomMode;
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
      const { room: activeRoom, playerId: myId } = this.state;
      if (!activeRoom || useGameStore.getState().online === null) {
        return;
      }
      if (activeRoom.hostId === peerId) {
        this.handleHostDropped();
        return;
      }
      if (activeRoom.hostId === myId) {
        this.disconnectedDuringRace.add(peerId);
        const nextRequired = this.state.postRaceRequiredIds.filter(
          (id) => id !== peerId,
        );
        const nextReady = this.state.postRaceReadyIds.filter(
          (id) => id !== peerId && nextRequired.includes(id),
        );
        this.setState({
          postRaceRequiredIds: nextRequired,
          postRaceReadyIds: nextReady,
        });
        this.transport?.sendReliable('all', {
          type: 'post-ready-state',
          readyIds: nextReady,
          requiredIds: nextRequired,
        });
        if (
          nextReady.length > 0 &&
          nextRequired.length > 0 &&
          nextRequired.every((id) => nextReady.includes(id))
        ) {
          this.advanceAfterPostReady();
        }
      }
    });
    transport.startSignaling();
    this.storeUnsub?.();
    this.storeUnsub = useGameStore.subscribe((state, prev) => {
      if (state.upgrades === prev.upgrades || this.state.room === null) return;
      if (state.online !== null) {
        if (
          this.state.playerId &&
          this.state.room.hostId === this.state.playerId
        ) {
          this.activeCup?.upgradesById.set(this.state.playerId, state.upgrades);
        } else if (this.transport) {
          this.transport.sendReliable(this.state.room.hostId, {
            type: 'player-upgrades',
            upgrades: state.upgrades,
          });
        }
      } else {
        void this.updateMyUpgrades(state.upgrades);
      }
    });

    this.setState({
      room,
      playerId,
      peerStates: transport.getPeerStates(),
      postRaceReadyIds: [],
      postRaceRequiredIds: [],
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

  async updateMyUpgrades(upgrades: UpgradeLevels): Promise<void> {
    const { room, playerId } = this.state;
    if (!room || !playerId || !this.token) return;
    try {
      const updated = await updateOnlineRoom({
        code: room.code,
        playerId,
        token: this.token,
        upgrades,
      });
      this.setState({ room: updated, error: null });
    } catch {
      // Next poll or race start retries syncing upgrades
    }
  }

  async setLobbyReady(ready: boolean): Promise<void> {
    const { room, playerId } = this.state;
    if (!room || !playerId || !this.token) return;
    try {
      const updated = await updateOnlineRoom({
        code: room.code,
        playerId,
        token: this.token,
        ready,
      });
      this.setState({ room: updated, error: null });
    } catch (error) {
      this.setState({ error: (error as Error).message });
    }
  }

  setPostRaceReady(ready: boolean): void {
    const { room, playerId } = this.state;
    if (!room || !playerId || !this.transport) return;
    if (room.hostId === playerId) {
      this.applyHostPostRaceReady(playerId, ready);
      return;
    }
    const nextReady = ready
      ? this.state.postRaceReadyIds.includes(playerId)
        ? this.state.postRaceReadyIds
        : [...this.state.postRaceReadyIds, playerId]
      : this.state.postRaceReadyIds.filter((id) => id !== playerId);
    this.setState({ postRaceReadyIds: nextReady });
    this.transport.sendReliable(room.hostId, { type: 'post-ready', ready });
  }

  private applyHostPostRaceReady(memberId: string, ready: boolean): void {
    if (
      this.activeCup &&
      this.activeCup.scoredRaceIndex !== this.activeCup.raceIndex
    ) {
      return;
    }
    const { postRaceRequiredIds, postRaceReadyIds } = this.state;
    if (!postRaceRequiredIds.includes(memberId)) return;
    const nextReadyIds = ready
      ? postRaceReadyIds.includes(memberId)
        ? postRaceReadyIds
        : [...postRaceReadyIds, memberId]
      : postRaceReadyIds.filter((id) => id !== memberId);
    this.setState({ postRaceReadyIds: nextReadyIds });
    this.transport?.sendReliable('all', {
      type: 'post-ready-state',
      readyIds: nextReadyIds,
      requiredIds: postRaceRequiredIds,
    });
    if (
      postRaceRequiredIds.length > 0 &&
      postRaceRequiredIds.every((id) => nextReadyIds.includes(id))
    ) {
      this.advanceAfterPostReady();
    }
  }

  private advanceAfterPostReady(): void {
    const { playerId } = this.state;
    if (this.activeCup && playerId) {
      if (this.activeCup.scoredRaceIndex !== this.activeCup.raceIndex) {
        return;
      }
      if (this.activeCup.raceIndex + 1 < this.activeCup.totalRaces) {
        const nextIndex = this.activeCup.raceIndex + 1;
        this.activeCup.raceIndex = nextIndex;
        const nextTrackId = this.activeCup.trackIds[nextIndex];
        const nextTrack =
          TRACKS.find((t) => t.id === nextTrackId) ?? TRACKS[nextIndex];
        this.activeCup.upgradesById.set(
          playerId,
          useGameStore.getState().upgrades,
        );
        this.launchHostRace({
          trackDef: nextTrack,
          racers: this.activeCup.racers,
          upgradesById: this.activeCup.upgradesById,
          allowUpgrades: this.activeCup.allowUpgrades,
          roomCode: this.activeCup.roomCode,
          cup: {
            raceIndex: nextIndex,
            totalRaces: this.activeCup.totalRaces,
            trackIds: this.activeCup.trackIds,
            scores: this.activeCup.scores,
          },
        });
        return;
      }
    }
    void this.returnToLobby();
  }

  async updateRoomSettings(patch: {
    trackId?: string;
    allowUpgrades?: boolean;
    mode?: OnlineRoomMode;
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
      // Sync latest room players and host upgrades right before launching
      const latestRoom = await updateOnlineRoom({
        code: room.code,
        playerId,
        token: this.token,
        status: 'racing',
        upgrades: useGameStore.getState().upgrades,
      });
      this.setState({ room: latestRoom, isBusy: false });

      this.disconnectedDuringRace.clear();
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

      if (latestRoom.mode === 'cup') {
        const trackIds = TRACKS.map((t) => t.id);
        const scores: Record<string, number> = {};
        for (const racer of racers) {
          scores[racer.id] = 0;
        }
        this.activeCup = {
          raceIndex: 0,
          totalRaces: TRACKS.length,
          trackIds,
          scores,
          scoredRaceIndex: -1,
          racers,
          allowUpgrades: latestRoom.allowUpgrades,
          roomCode: latestRoom.code,
          upgradesById,
        };
        this.launchHostRace({
          trackDef: TRACKS[0],
          racers,
          upgradesById,
          allowUpgrades: latestRoom.allowUpgrades,
          roomCode: latestRoom.code,
          cup: {
            raceIndex: 0,
            totalRaces: TRACKS.length,
            trackIds,
            scores,
          },
        });
      } else {
        this.activeCup = null;
        const trackDef =
          TRACKS.find((t) => t.id === latestRoom.trackId) ?? TRACKS[0];
        this.launchHostRace({
          trackDef,
          racers,
          upgradesById,
          allowUpgrades: latestRoom.allowUpgrades,
          roomCode: latestRoom.code,
        });
      }
    } catch (error) {
      this.setState({ isBusy: false, error: (error as Error).message });
    }
  }

  private launchHostRace(input: {
    trackDef: TrackDefinition;
    racers: readonly RacerDefinition[];
    upgradesById: ReadonlyMap<string, UpgradeLevels>;
    allowUpgrades: boolean;
    roomCode: string;
    cup?: OnlineCupMeta;
  }): void {
    const { playerId } = this.state;
    if (!playerId || !this.transport) return;

    const track = createTrack(input.trackDef);
    const racerUpgrades = input.racers.map((r) =>
      input.allowUpgrades && r.bot === undefined
        ? (input.upgradesById.get(r.id) ?? DEFAULT_UPGRADES)
        : DEFAULT_UPGRADES,
    );
    const builds = racerUpgrades.map(buildFromUpgrades);
    const humanIds = input.racers
      .filter(
        (r) =>
          r.bot === undefined &&
          (r.id === playerId || !this.disconnectedDuringRace.has(r.id)),
      )
      .map((r) => r.id);

    this.setState({
      postRaceReadyIds: [],
      postRaceRequiredIds: humanIds,
    });

    // Pause all Vercel/Redis polling during active racing
    this.stopLobbyTimers();
    this.transport.stopPolling();

    const seed = Math.floor(Math.random() * 2 ** 32);
    const session = new HostNetworkSession({
      track,
      trackId: input.trackDef.id,
      racers: input.racers,
      racerUpgrades,
      allowUpgrades: input.allowUpgrades,
      localPlayerId: playerId,
      seed,
      builds,
      transport: this.transport,
      cup: input.cup,
      onAllHumansFinished: input.cup
        ? (snapshot) => this.handleHostCupFinished(snapshot)
        : undefined,
    });

    useGameStore.getState().startOnlineRace({
      roomCode: input.roomCode,
      playerId,
      isHost: true,
      allowUpgrades: input.allowUpgrades,
      track: input.trackDef,
      racers: input.racers,
      racerUpgrades,
      session,
      cup: input.cup,
    });
  }

  private handleHostCupFinished(snapshot: WorldSnapshot): void {
    const cup = this.activeCup;
    if (!cup || cup.scoredRaceIndex === cup.raceIndex) return;
    const standings = getStandings(snapshot);
    const isFinal = cup.raceIndex + 1 >= cup.totalRaces;
    const scored = scoreCupRace(standings, cup.scores, isFinal);
    cup.scores = scored.scores;
    cup.scoredRaceIndex = cup.raceIndex;
    const payload = {
      type: 'cup-scored' as const,
      raceIndex: cup.raceIndex,
      standings,
      scores: scored.scores,
      lastRace: scored.lastRace,
      cupOrder: scored.cupOrder,
      winnerId: scored.winnerId,
    };
    this.transport?.sendReliable('all', payload);
    useGameStore.getState().applyOnlineCupScore(payload);
  }

  private handleReliableMessage(
    peerId: string,
    message: ReliableMessage,
  ): void {
    const { room, playerId } = this.state;
    if (!room || !playerId || !this.transport) return;

    if (room.hostId === playerId) {
      if (message.type === 'post-ready') {
        this.applyHostPostRaceReady(peerId, message.ready);
      } else if (message.type === 'player-upgrades' && this.activeCup) {
        this.activeCup.upgradesById.set(
          peerId,
          sanitizeUpgrades(message.upgrades) ?? DEFAULT_UPGRADES,
        );
      }
      return;
    }

    if (peerId !== room.hostId) return;

    if (message.type === 'post-ready-state') {
      this.setState({
        postRaceReadyIds: message.readyIds,
        postRaceRequiredIds: message.requiredIds,
      });
      return;
    }

    if (message.type === 'cup-scored') {
      useGameStore.getState().applyOnlineCupScore(message);
      return;
    }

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
      const humanIds = message.racers
        .filter((slot) => slot.isHuman)
        .map((slot) => slot.id);
      this.setState({
        postRaceReadyIds: [],
        postRaceRequiredIds: humanIds,
      });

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
        cup: message.cup,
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
    const { room, playerId } = this.state;
    this.activeCup = null;
    this.disconnectedDuringRace.clear();
    this.setState({
      postRaceReadyIds: [],
      postRaceRequiredIds: [],
    });
    useGameStore.getState().exitOnlineToLobby();
    this.transport?.startSignaling();
    this.startLobbyTimers();
    if (room && playerId && this.token && room.hostId !== playerId) {
      void updateOnlineRoom({
        code: room.code,
        playerId,
        token: this.token,
        upgrades: useGameStore.getState().upgrades,
        ready: false,
      })
        .then((updated) => this.setState({ room: updated }))
        .catch(() => {});
    } else {
      void this.updateMyUpgrades(useGameStore.getState().upgrades);
    }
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
    this.activeCup = null;
    this.disconnectedDuringRace.clear();
    this.storeUnsub?.();
    this.storeUnsub = null;
    this.stopLobbyTimers();
    this.tearDownTransport();
    this.token = null;
    this.setState({
      room: null,
      playerId: null,
      peerStates: {},
      postRaceReadyIds: [],
      postRaceRequiredIds: [],
      isBusy: false,
    });
  }
}

export const onlineController = new OnlineControllerImpl();
