import type { NetTransport, ReliableMessage } from './protocol';
import {
  pullRoomSignals,
  pushRoomSignal,
  type SignalEnvelope,
} from './roomApi';

export type PeerConnState = 'connecting' | 'open' | 'closed';

const DEFAULT_ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
];

function getIceServers(): RTCIceServer[] {
  const custom = import.meta.env.VITE_ICE_SERVERS as string | undefined;
  if (!custom) return DEFAULT_ICE_SERVERS;
  try {
    const parsed = JSON.parse(custom);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed as RTCIceServer[];
    }
  } catch {
    // Fall back to default public STUN servers
  }
  return DEFAULT_ICE_SERVERS;
}

const SIGNAL_POLL_MS = 750;

interface PeerEntry {
  peerId: string;
  pc: RTCPeerConnection;
  reliable: RTCDataChannel | null;
  state: RTCDataChannel | null;
  pendingIce: RTCIceCandidateInit[];
  status: PeerConnState;
}

/**
 * Star-topology WebRTC DataChannel transport.
 * Clients connect directly to the room host; signaling flows briefly via Vercel/Redis.
 */
export class WebRtcStarTransport implements NetTransport {
  private readonly roomCode: string;
  private readonly localId: string;
  private readonly token: string;
  private readonly isHost: boolean;
  private readonly hostId: string;
  private readonly peers = new Map<string, PeerEntry>();
  private readonly reliableHandlers = new Set<
    (peerId: string, message: ReliableMessage) => void
  >();
  private readonly unreliableHandlers = new Set<
    (peerId: string, payload: string) => void
  >();
  private readonly disconnectHandlers = new Set<(peerId: string) => void>();
  private readonly stateChangeHandlers = new Set<() => void>();
  private pollTimer: number | null = null;
  private isPollingSignals = false;
  private closed = false;

  constructor(options: {
    roomCode: string;
    localId: string;
    token: string;
    isHost: boolean;
    hostId: string;
  }) {
    this.roomCode = options.roomCode;
    this.localId = options.localId;
    this.token = options.token;
    this.isHost = options.isHost;
    this.hostId = options.hostId;
  }

  onPeerStateChange(handler: () => void): () => void {
    this.stateChangeHandlers.add(handler);
    return () => this.stateChangeHandlers.delete(handler);
  }

  getPeerStates(): Record<string, PeerConnState> {
    const states: Record<string, PeerConnState> = {};
    for (const [id, entry] of this.peers) {
      states[id] = entry.status;
    }
    return states;
  }

  /** Starts polling signals in lobby (host waits for offers; client connects to host). */
  startSignaling(): void {
    if (this.closed) return;
    if (!this.isHost && !this.peers.has(this.hostId)) {
      void this.initiateConnection(this.hostId);
    }
    this.ensurePolling();
  }

  private ensurePolling(): void {
    if (this.pollTimer !== null || this.closed) return;
    this.pollTimer = window.setInterval(() => {
      void this.pollSignals();
    }, SIGNAL_POLL_MS);
    void this.pollSignals();
  }

  stopPolling(): void {
    if (this.pollTimer !== null) {
      window.clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }

  private emitStateChange(): void {
    for (const handler of this.stateChangeHandlers) handler();
  }

  private createPeerEntry(peerId: string): PeerEntry {
    const pc = new RTCPeerConnection({ iceServers: getIceServers() });
    const entry: PeerEntry = {
      peerId,
      pc,
      reliable: null,
      state: null,
      pendingIce: [],
      status: 'connecting',
    };
    this.peers.set(peerId, entry);

    pc.onicecandidate = (event) => {
      if (!event.candidate || this.closed) return;
      void pushRoomSignal({
        code: this.roomCode,
        fromId: this.localId,
        token: this.token,
        toId: peerId,
        kind: 'ice',
        data: event.candidate.toJSON(),
      }).catch(() => {
        // Ignore transient ICE push error
      });
    };

    pc.onconnectionstatechange = () => {
      const conn = pc.connectionState;
      if (conn === 'failed' || conn === 'closed' || conn === 'disconnected') {
        this.markPeerClosed(peerId);
      }
    };

    pc.ondatachannel = (event) => {
      this.attachChannel(entry, event.channel);
    };

    this.emitStateChange();
    return entry;
  }

  private attachChannel(entry: PeerEntry, channel: RTCDataChannel): void {
    if (channel.label === 'reliable') {
      entry.reliable = channel;
      channel.onmessage = (event) => {
        if (typeof event.data !== 'string') return;
        try {
          const message = JSON.parse(event.data) as ReliableMessage;
          for (const handler of this.reliableHandlers) {
            handler(entry.peerId, message);
          }
        } catch {
          // Ignore malformed control message
        }
      };
    } else if (channel.label === 'state') {
      entry.state = channel;
      channel.onmessage = (event) => {
        if (typeof event.data !== 'string') return;
        for (const handler of this.unreliableHandlers) {
          handler(entry.peerId, event.data);
        }
      };
    }

    const checkOpen = () => {
      if (
        entry.reliable?.readyState === 'open' &&
        entry.state?.readyState === 'open'
      ) {
        if (entry.status !== 'open') {
          entry.status = 'open';
          this.emitStateChange();
        }
      }
    };
    channel.onopen = checkOpen;
    channel.onclose = () => this.markPeerClosed(entry.peerId);
    checkOpen();
  }

  private markPeerClosed(peerId: string): void {
    const entry = this.peers.get(peerId);
    if (!entry || entry.status === 'closed') return;
    entry.status = 'closed';
    entry.reliable?.close();
    entry.state?.close();
    entry.pc.close();
    this.emitStateChange();
    for (const handler of this.disconnectHandlers) {
      handler(peerId);
    }
  }

  private async initiateConnection(hostId: string): Promise<void> {
    const entry = this.createPeerEntry(hostId);
    const reliable = entry.pc.createDataChannel('reliable', { ordered: true });
    const state = entry.pc.createDataChannel('state', {
      ordered: false,
      maxRetransmits: 0,
    });
    this.attachChannel(entry, reliable);
    this.attachChannel(entry, state);

    const offer = await entry.pc.createOffer();
    await entry.pc.setLocalDescription(offer);
    await pushRoomSignal({
      code: this.roomCode,
      fromId: this.localId,
      token: this.token,
      toId: hostId,
      kind: 'offer',
      data: offer,
    });
  }

  private async pollSignals(): Promise<void> {
    if (this.closed || this.isPollingSignals) return;
    this.isPollingSignals = true;
    try {
      const signals = await pullRoomSignals({
        code: this.roomCode,
        playerId: this.localId,
        token: this.token,
      });
      for (const signal of signals) {
        await this.handleSignal(signal);
      }
    } catch {
      // Next poll tick retries
    } finally {
      this.isPollingSignals = false;
    }
  }

  private async handleSignal(signal: SignalEnvelope): Promise<void> {
    if (this.closed) return;
    let entry = this.peers.get(signal.fromId);

    if (signal.kind === 'offer') {
      if (!this.isHost) return;
      if (entry) {
        entry.pc.close();
        this.peers.delete(signal.fromId);
      }
      entry = this.createPeerEntry(signal.fromId);
      await entry.pc.setRemoteDescription(
        new RTCSessionDescription(signal.data as RTCSessionDescriptionInit),
      );
      for (const candidate of entry.pendingIce) {
        await entry.pc.addIceCandidate(candidate).catch(() => {});
      }
      entry.pendingIce = [];
      const answer = await entry.pc.createAnswer();
      await entry.pc.setLocalDescription(answer);
      await pushRoomSignal({
        code: this.roomCode,
        fromId: this.localId,
        token: this.token,
        toId: signal.fromId,
        kind: 'answer',
        data: answer,
      });
      return;
    }

    if (!entry) return;

    if (signal.kind === 'answer') {
      if (entry.pc.signalingState !== 'have-local-offer') return;
      await entry.pc.setRemoteDescription(
        new RTCSessionDescription(signal.data as RTCSessionDescriptionInit),
      );
      for (const candidate of entry.pendingIce) {
        await entry.pc.addIceCandidate(candidate).catch(() => {});
      }
      entry.pendingIce = [];
      return;
    }

    if (signal.kind === 'ice') {
      const candidate = signal.data as RTCIceCandidateInit;
      if (entry.pc.remoteDescription) {
        await entry.pc.addIceCandidate(candidate).catch(() => {});
      } else {
        entry.pendingIce.push(candidate);
      }
    }
  }

  sendReliable(peerId: string | 'all', message: ReliableMessage): void {
    const encoded = JSON.stringify(message);
    if (peerId === 'all') {
      for (const entry of this.peers.values()) {
        if (entry.reliable?.readyState === 'open') {
          entry.reliable.send(encoded);
        }
      }
      return;
    }
    const entry = this.peers.get(peerId);
    if (entry?.reliable?.readyState === 'open') {
      entry.reliable.send(encoded);
    }
  }

  sendUnreliable(peerId: string | 'all', payload: string): void {
    if (peerId === 'all') {
      for (const entry of this.peers.values()) {
        if (
          entry.state?.readyState === 'open' &&
          entry.state.bufferedAmount < 65_536
        ) {
          entry.state.send(payload);
        }
      }
      return;
    }
    const entry = this.peers.get(peerId);
    if (
      entry?.state?.readyState === 'open' &&
      entry.state.bufferedAmount < 65_536
    ) {
      entry.state.send(payload);
    }
  }

  onReliable(
    handler: (peerId: string, message: ReliableMessage) => void,
  ): () => void {
    this.reliableHandlers.add(handler);
    return () => this.reliableHandlers.delete(handler);
  }

  onUnreliable(handler: (peerId: string, payload: string) => void): () => void {
    this.unreliableHandlers.add(handler);
    return () => this.unreliableHandlers.delete(handler);
  }

  onPeerDisconnect(handler: (peerId: string) => void): () => void {
    this.disconnectHandlers.add(handler);
    return () => this.disconnectHandlers.delete(handler);
  }

  closeAll(): void {
    this.closed = true;
    this.stopPolling();
    for (const entry of this.peers.values()) {
      entry.reliable?.close();
      entry.state?.close();
      entry.pc.close();
    }
    this.peers.clear();
    this.reliableHandlers.clear();
    this.unreliableHandlers.clear();
    this.disconnectHandlers.clear();
    this.stateChangeHandlers.clear();
  }
}
