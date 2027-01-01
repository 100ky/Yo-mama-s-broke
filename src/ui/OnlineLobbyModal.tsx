import { useEffect, useState } from 'react';
import { requestTiltPermission } from '../input/tiltSteering';
import {
  type OnlineControllerState,
  onlineController,
} from '../net/OnlineController';
import { sanitizeNickname } from '../net/protocol';
import type { OnlineRoomMode } from '../net/roomApi';
import { TOYS, type ToyKind } from '../sim/racers';
import { TRACKS } from '../sim/tracks';
import { getPlayerToy, useGameStore } from '../store/gameStore';
import { GarageModal } from './GarageModal';
import {
  enterMobileFullscreen,
  isCoarsePointer,
  isFullscreenActive,
  isFullscreenSupported,
} from './mobileFullscreen';
import { ToyPicture } from './ToyPicture';

function useOnlineControllerState(): OnlineControllerState {
  const [state, setState] = useState<OnlineControllerState>(() =>
    onlineController.getState(),
  );
  useEffect(
    () =>
      onlineController.subscribe(() => setState(onlineController.getState())),
    [],
  );
  return state;
}

const TOY_NAME_BY_KIND = new Map(TOYS.map(({ kind, name }) => [kind, name]));
const TRACK_NAME_BY_ID = new Map(TRACKS.map(({ id, name }) => [id, name]));

export function OnlineLobbyModal() {
  const isOpen = useGameStore((s) => s.isOnlineLobbyOpen);
  const joinCodePrefill = useGameStore((s) => s.onlineJoinCode);
  const nickname = useGameStore((s) => s.nickname);
  const setNickname = useGameStore((s) => s.setNickname);
  const closeOnlineLobby = useGameStore((s) => s.closeOnlineLobby);
  const localToy = useGameStore(getPlayerToy);
  const money = useGameStore((s) => s.money);
  const upgrades = useGameStore((s) => s.upgrades);
  const classicTrackId = useGameStore((s) => s.classicTrack.id);

  const onlineState = useOnlineControllerState();
  const { publicRooms, room, playerId, peerStates, isBusy, error } =
    onlineState;

  const [codeInput, setCodeInput] = useState('');
  const [createIsPublic, setCreateIsPublic] = useState(true);
  const [createAllowUpgrades, setCreateAllowUpgrades] = useState(false);
  const [createMode, setCreateMode] = useState<OnlineRoomMode>('classic');
  const [copied, setCopied] = useState(false);
  const [isGarageOpen, setIsGarageOpen] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      setIsGarageOpen(false);
      return;
    }
    if (joinCodePrefill) setCodeInput(joinCodePrefill);
    if (!room) {
      void onlineController.refreshPublicRooms();
    }
  }, [isOpen, joinCodePrefill, room]);

  useEffect(() => {
    if (!isOpen || isGarageOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.code !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      if (!room) closeOnlineLobby();
    };
    window.addEventListener('keydown', handleKeyDown, { capture: true });
    return () =>
      window.removeEventListener('keydown', handleKeyDown, { capture: true });
  }, [isOpen, isGarageOpen, room, closeOnlineLobby]);

  if (!isOpen) return null;

  const cleanNick = sanitizeNickname(nickname);
  const isHost = room !== null && room.hostId === playerId;
  const hasConnectingPeer =
    isHost &&
    room.players.some(
      (p) => p.id !== playerId && peerStates[p.id] === 'connecting',
    );
  const hasFailedPeer =
    isHost &&
    room.players.some(
      (p) => p.id !== playerId && peerStates[p.id] === 'failed',
    );
  const hostConnState = !isHost && room ? peerStates[room.hostId] : undefined;
  const me = room?.players.find((p) => p.id === playerId);
  const guests = room ? room.players.filter((p) => !p.isHost) : [];
  const readyGuestsCount = guests.filter((p) => p.ready).length;
  const allGuestsReady = guests.every((p) => p.ready);

  const openGarage = () => {
    if (room && !isHost && me?.ready) {
      void onlineController.setLobbyReady(false);
    }
    setIsGarageOpen(true);
  };

  const handleCopyInvite = () => {
    if (!room) return;
    const url = `${window.location.origin}/?room=${room.code}`;
    void navigator.clipboard?.writeText(url).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    });
  };

  const handleLeave = async () => {
    await onlineController.leaveRoom();
    void onlineController.refreshPublicRooms();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Online multiplayer"
      className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-slate-950/82 p-4"
    >
      <div className="max-h-[92dvh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-700 bg-slate-900 p-5 text-slate-100 shadow-2xl">
        {room ? (
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-xl font-black text-white">
                    Pokoj{' '}
                    <span className="font-mono text-amber-300">
                      {room.code}
                    </span>
                  </h2>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                      room.mode === 'cup'
                        ? 'bg-amber-500/25 text-amber-200'
                        : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    {room.mode === 'cup' ? '🏆 Šampionát' : 'Klasika'}
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                      room.allowUpgrades
                        ? 'bg-amber-500/20 text-amber-300'
                        : 'bg-emerald-500/20 text-emerald-300'
                    }`}
                  >
                    {room.allowUpgrades ? 'Vlastní dílna' : 'Férovka'}
                  </span>
                  <span className="rounded-full bg-slate-800 px-2.5 py-0.5 text-[11px] font-semibold text-slate-300">
                    {room.isPublic ? 'Veřejný' : 'Soukromý'}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-slate-400">
                  {room.players.length}/6 hráčů · prázdná místa doplní boti
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={openGarage}
                  className="min-h-10 cursor-pointer rounded-xl border border-amber-400/50 bg-amber-400 px-3 text-xs font-black text-slate-950 hover:bg-amber-300"
                >
                  {room.allowUpgrades
                    ? `🔧 Dílna · ${money} Kč`
                    : `🎨 Lakovna · ${money} Kč`}
                </button>
                <button
                  type="button"
                  onClick={handleCopyInvite}
                  className="min-h-10 cursor-pointer rounded-xl border border-amber-400/50 bg-amber-500/15 px-3 text-xs font-bold text-amber-200 hover:bg-amber-500/25"
                >
                  {copied ? 'Odkaz zkopírován!' : 'Zkopírovat odkaz'}
                </button>
              </div>
            </div>

            {error && (
              <p className="rounded-xl border border-rose-500/50 bg-rose-950/60 px-3 py-2 text-xs font-semibold text-rose-200">
                {error}
              </p>
            )}

            {hostConnState === 'failed' && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-500/60 bg-rose-950/60 px-3 py-2 text-xs text-rose-100">
                <span>
                  Přímé P2P spojení se nezdařilo (pravděpodobně přísný mobilní
                  nebo firemní NAT). Zkus Wi-Fi nebo se připoj znovu.
                </span>
                <button
                  type="button"
                  onClick={() => onlineController.retryConnection()}
                  className="min-h-11 shrink-0 cursor-pointer rounded-xl bg-rose-500 px-3 font-bold text-white hover:bg-rose-400"
                >
                  Zkusit znovu
                </button>
              </div>
            )}

            {hasFailedPeer && (
              <p className="rounded-xl border border-amber-500/50 bg-amber-950/50 px-3 py-2 text-xs font-semibold text-amber-200">
                S jedním z hráčů selhalo přímé P2P spojení (přísný NAT /
                firewall).
              </p>
            )}

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {room.players.map((player) => {
                const isMe = player.id === playerId;
                const connState = isHost
                  ? isMe
                    ? 'open'
                    : peerStates[player.id]
                  : player.isHost
                    ? peerStates[player.id]
                    : undefined;
                return (
                  <div
                    key={player.id}
                    className={`rounded-xl border px-3 py-2 text-xs ${
                      isMe
                        ? 'border-amber-400/70 bg-amber-500/10'
                        : 'border-slate-700 bg-slate-950/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="truncate font-bold text-white">
                        {player.nick}
                      </span>
                      {connState && (
                        <span
                          title={
                            connState === 'open'
                              ? 'Spojeno P2P'
                              : connState === 'connecting'
                                ? 'Navazuje se P2P…'
                                : connState === 'failed'
                                  ? 'Selhalo P2P (NAT)'
                                  : 'Odpojeno'
                          }
                          className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                            connState === 'open'
                              ? 'bg-emerald-400'
                              : connState === 'connecting'
                                ? 'animate-pulse bg-amber-400'
                                : 'bg-rose-500'
                          }`}
                        />
                      )}
                    </div>
                    <p className="mt-0.5 text-slate-400">
                      {TOY_NAME_BY_KIND.get(player.toy) ?? player.toy}
                      {player.isHost ? ' · Host' : ''}
                      {isMe ? ' · Ty' : ''}
                    </p>
                    {room.allowUpgrades && (
                      <p className="mt-0.5 font-sans text-[11px] font-semibold text-amber-300/90 tabular-nums">
                        🔩{player.upgrades.sturdy} ⚙️{player.upgrades.spring} 🛞
                        {player.upgrades.wheels}
                      </p>
                    )}
                    {!player.isHost && (
                      <p
                        className={`mt-1 text-[11px] font-bold ${
                          player.ready ? 'text-emerald-300' : 'text-amber-300'
                        }`}
                      >
                        {player.ready ? '✓ Připraven' : 'Čeká se…'}
                      </p>
                    )}
                  </div>
                );
              })}
              {Array.from({ length: Math.max(0, 6 - room.players.length) }).map(
                (_, idx) => (
                  <div
                    // biome-ignore lint/suspicious/noArrayIndexKey: fixed filler slots
                    key={`bot-slot-${idx}`}
                    className="rounded-xl border border-dashed border-slate-700/70 bg-slate-950/30 px-3 py-2 text-xs text-slate-500"
                  >
                    <span className="font-semibold">Bot</span>
                    <p className="mt-0.5 text-[11px]">Doplní startovní rošt</p>
                  </div>
                ),
              )}
            </div>

            <div>
              <h3 className="mb-1.5 text-xs font-bold tracking-wide text-slate-400 uppercase">
                Tvoje hračka
              </h3>
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                {TOYS.map(({ kind, name }) => {
                  const owner = room.players.find((p) => p.toy === kind);
                  const isMine = owner?.id === playerId;
                  const takenByOther = owner !== undefined && !isMine;
                  return (
                    <button
                      key={kind}
                      type="button"
                      disabled={takenByOther}
                      onClick={() =>
                        void onlineController.updateMyToy(kind as ToyKind)
                      }
                      className={`flex flex-col items-center rounded-xl border p-1.5 text-[11px] font-bold transition-colors ${
                        isMine
                          ? 'border-amber-400 bg-amber-500/20 text-white'
                          : takenByOther
                            ? 'cursor-not-allowed border-slate-800 bg-slate-950/40 text-slate-600 opacity-60'
                            : 'cursor-pointer border-slate-700 bg-slate-950/60 text-slate-200 hover:border-slate-500'
                      }`}
                    >
                      <span className="h-10 w-12">
                        <ToyPicture toy={kind} />
                      </span>
                      <span className="truncate">{name}</span>
                      {takenByOther && (
                        <span className="max-w-full truncate text-[9px] font-normal text-slate-500">
                          {owner.nick}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-col gap-2 rounded-xl border border-slate-700/80 bg-slate-950/50 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold tracking-wide text-slate-400 uppercase">
                  {room.mode === 'cup'
                    ? 'Šampionát · 4 tratě (po 3 kolech)'
                    : 'Trať (3 kola)'}
                </span>
                {isHost && (
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex overflow-hidden rounded-lg border border-slate-700 text-[11px] font-bold">
                      <button
                        type="button"
                        aria-pressed={room.mode === 'classic'}
                        onClick={() =>
                          void onlineController.updateRoomSettings({
                            mode: 'classic',
                          })
                        }
                        className={`cursor-pointer px-2.5 py-1 ${
                          room.mode === 'classic'
                            ? 'bg-sky-500 text-slate-950'
                            : 'bg-slate-900 text-slate-300'
                        }`}
                      >
                        Klasika
                      </button>
                      <button
                        type="button"
                        aria-pressed={room.mode === 'cup'}
                        onClick={() =>
                          void onlineController.updateRoomSettings({
                            mode: 'cup',
                          })
                        }
                        className={`cursor-pointer px-2.5 py-1 ${
                          room.mode === 'cup'
                            ? 'bg-amber-400 text-slate-950'
                            : 'bg-slate-900 text-slate-300'
                        }`}
                      >
                        🏆 Šampionát
                      </button>
                    </div>
                    <div className="flex overflow-hidden rounded-lg border border-slate-700 text-[11px] font-bold">
                      <button
                        type="button"
                        aria-pressed={!room.allowUpgrades}
                        onClick={() =>
                          void onlineController.updateRoomSettings({
                            allowUpgrades: false,
                          })
                        }
                        className={`cursor-pointer px-2.5 py-1 ${
                          !room.allowUpgrades
                            ? 'bg-emerald-500 text-slate-950'
                            : 'bg-slate-900 text-slate-300'
                        }`}
                      >
                        Férovka
                      </button>
                      <button
                        type="button"
                        aria-pressed={room.allowUpgrades}
                        onClick={() =>
                          void onlineController.updateRoomSettings({
                            allowUpgrades: true,
                          })
                        }
                        className={`cursor-pointer px-2.5 py-1 ${
                          room.allowUpgrades
                            ? 'bg-amber-400 text-slate-950'
                            : 'bg-slate-900 text-slate-300'
                        }`}
                      >
                        Vlastní dílna
                      </button>
                    </div>
                  </div>
                )}
              </div>
              {room.mode === 'cup' ? (
                <div className="flex flex-col gap-1.5">
                  <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                    {TRACKS.map((track, idx) => (
                      <div
                        key={track.id}
                        className="rounded-lg border border-amber-400/35 bg-amber-500/10 px-2 py-1.5 text-center text-xs font-bold text-amber-200"
                      >
                        {idx + 1}. {track.name}
                      </div>
                    ))}
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Body 10–6–4–3–2–1 · celkový pohárový bonus až +240 Kč
                  </p>
                </div>
              ) : isHost ? (
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {TRACKS.map((track) => (
                    <button
                      key={track.id}
                      type="button"
                      onClick={() =>
                        void onlineController.updateRoomSettings({
                          trackId: track.id,
                        })
                      }
                      className={`min-h-10 cursor-pointer rounded-lg border px-2 text-xs font-bold ${
                        room.trackId === track.id
                          ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                          : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
                      }`}
                    >
                      {track.name}
                    </button>
                  ))}
                </div>
              ) : (
                <p className="text-sm font-bold text-white">
                  {TRACK_NAME_BY_ID.get(room.trackId) ?? room.trackId}
                </p>
              )}
              {!room.allowUpgrades && (
                <p className="text-[11px] text-slate-400">
                  Férovka = všichni jedou bez vylepšení (přepni na Vlastní
                  dílna, aby upgrady platily).
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <button
                type="button"
                onClick={() => void handleLeave()}
                className="min-h-11 cursor-pointer rounded-xl bg-slate-800 px-4 text-sm font-semibold text-slate-200 hover:bg-slate-700"
              >
                Opustit pokoj
              </button>
              {isHost ? (
                <button
                  type="button"
                  disabled={isBusy || hasConnectingPeer || !allGuestsReady}
                  onClick={() => {
                    if (isCoarsePointer()) {
                      if (isFullscreenSupported() && !isFullscreenActive()) {
                        void enterMobileFullscreen();
                      }
                      if (useGameStore.getState().touchSteerMode === 'tilt') {
                        void requestTiltPermission();
                      }
                    }
                    void onlineController.startRace();
                  }}
                  className="min-h-11 cursor-pointer rounded-xl bg-emerald-500 px-6 text-sm font-black text-slate-950 hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {hasConnectingPeer
                    ? 'Navazuje se spojení…'
                    : !allGuestsReady
                      ? `Čekám na hráče (${readyGuestsCount + 1}/${room.players.length})`
                      : isBusy
                        ? 'Spouštím…'
                        : room.mode === 'cup'
                          ? 'Odstartovat šampionát'
                          : 'Odstartovat závod'}
                </button>
              ) : (
                <div className="flex flex-wrap items-center justify-end gap-2">
                  {hostConnState !== 'open' ? (
                    <span
                      className={`text-xs font-semibold ${
                        hostConnState === 'failed'
                          ? 'text-rose-300'
                          : 'text-amber-300'
                      }`}
                    >
                      {hostConnState === 'failed'
                        ? 'P2P selhalo'
                        : 'Připojuji P2P…'}
                    </span>
                  ) : (
                    me?.ready && (
                      <span className="text-xs font-semibold text-emerald-300">
                        Čeká se na start od Hosta…
                      </span>
                    )
                  )}
                  <button
                    type="button"
                    aria-pressed={Boolean(me?.ready)}
                    onClick={() => {
                      if (!me?.ready && isCoarsePointer()) {
                        if (isFullscreenSupported() && !isFullscreenActive()) {
                          void enterMobileFullscreen();
                        }
                        if (useGameStore.getState().touchSteerMode === 'tilt') {
                          void requestTiltPermission();
                        }
                      }
                      void onlineController.setLobbyReady(!me?.ready);
                    }}
                    className={`min-h-11 cursor-pointer rounded-xl px-5 text-sm font-black ${
                      me?.ready
                        ? 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                        : 'bg-amber-400 text-slate-950 hover:bg-amber-300'
                    }`}
                  >
                    {me?.ready
                      ? '✓ Připraven (zrušit)'
                      : 'Potvrdit připravenost'}
                  </button>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-xl font-black text-white">
                  Online multiplayer
                </h2>
                <p className="text-xs text-slate-400">
                  Zvol si nick a vyraž na trať přes WebRTC (zdarma na Vercelu)
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={openGarage}
                  className="min-h-10 cursor-pointer rounded-xl border border-amber-400/50 bg-amber-400 px-3 text-xs font-black text-slate-950 hover:bg-amber-300"
                >
                  🔧 Dílna · {money} Kč
                </button>
                <button
                  type="button"
                  onClick={closeOnlineLobby}
                  className="min-h-10 cursor-pointer rounded-xl bg-slate-800 px-3 text-xs font-bold text-slate-200 hover:bg-slate-700"
                >
                  Zavřít
                </button>
              </div>
            </div>

            {error && (
              <p className="rounded-xl border border-rose-500/50 bg-rose-950/60 px-3 py-2 text-xs font-semibold text-rose-200">
                {error}
              </p>
            )}

            <label className="flex flex-col gap-1">
              <span className="text-xs font-bold tracking-wide text-slate-300 uppercase">
                Tvůj nick
              </span>
              <input
                type="text"
                maxLength={16}
                value={nickname}
                placeholder="Závodník"
                onChange={(e) => setNickname(e.target.value)}
                className="min-h-11 rounded-xl border border-slate-600 bg-slate-950 px-3 text-sm font-bold text-white outline-none focus:border-amber-400"
              />
            </label>

            <button
              type="button"
              disabled={isBusy}
              onClick={() =>
                void onlineController.quickPlay(cleanNick, localToy, upgrades)
              }
              className="min-h-12 cursor-pointer rounded-xl bg-emerald-500 px-5 text-base font-black text-slate-950 hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-60"
            >
              ⚡ Rychlá hra (Klasika · 3 kola)
            </button>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-2.5 rounded-xl border border-slate-700 bg-slate-950/55 p-3">
                <h3 className="text-sm font-bold text-white">Založit pokoj</h3>
                <div className="flex overflow-hidden rounded-lg border border-slate-700 text-xs font-bold">
                  <button
                    type="button"
                    aria-pressed={createMode === 'classic'}
                    onClick={() => setCreateMode('classic')}
                    className={`flex-1 cursor-pointer py-1.5 ${
                      createMode === 'classic'
                        ? 'bg-sky-500 text-slate-950'
                        : 'bg-slate-900 text-slate-300'
                    }`}
                  >
                    Klasika
                  </button>
                  <button
                    type="button"
                    aria-pressed={createMode === 'cup'}
                    onClick={() => setCreateMode('cup')}
                    className={`flex-1 cursor-pointer py-1.5 ${
                      createMode === 'cup'
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-slate-900 text-slate-300'
                    }`}
                  >
                    🏆 Šampionát
                  </button>
                </div>
                <div className="flex overflow-hidden rounded-lg border border-slate-700 text-xs font-bold">
                  <button
                    type="button"
                    aria-pressed={createIsPublic}
                    onClick={() => setCreateIsPublic(true)}
                    className={`flex-1 cursor-pointer py-1.5 ${
                      createIsPublic
                        ? 'bg-sky-500 text-slate-950'
                        : 'bg-slate-900 text-slate-300'
                    }`}
                  >
                    Veřejný
                  </button>
                  <button
                    type="button"
                    aria-pressed={!createIsPublic}
                    onClick={() => setCreateIsPublic(false)}
                    className={`flex-1 cursor-pointer py-1.5 ${
                      !createIsPublic
                        ? 'bg-sky-500 text-slate-950'
                        : 'bg-slate-900 text-slate-300'
                    }`}
                  >
                    Soukromý
                  </button>
                </div>
                <div className="flex overflow-hidden rounded-lg border border-slate-700 text-xs font-bold">
                  <button
                    type="button"
                    aria-pressed={!createAllowUpgrades}
                    onClick={() => setCreateAllowUpgrades(false)}
                    className={`flex-1 cursor-pointer py-1.5 ${
                      !createAllowUpgrades
                        ? 'bg-emerald-500 text-slate-950'
                        : 'bg-slate-900 text-slate-300'
                    }`}
                  >
                    Férovka
                  </button>
                  <button
                    type="button"
                    aria-pressed={createAllowUpgrades}
                    onClick={() => setCreateAllowUpgrades(true)}
                    className={`flex-1 cursor-pointer py-1.5 ${
                      createAllowUpgrades
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-slate-900 text-slate-300'
                    }`}
                  >
                    Vlastní dílna
                  </button>
                </div>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() =>
                    void onlineController.createRoom({
                      nick: cleanNick,
                      toy: localToy,
                      upgrades,
                      isPublic: createIsPublic,
                      allowUpgrades: createAllowUpgrades,
                      mode: createMode,
                      trackId: classicTrackId,
                    })
                  }
                  className="min-h-10 cursor-pointer rounded-xl bg-amber-400 px-3 text-sm font-black text-slate-950 hover:bg-amber-300 disabled:opacity-60"
                >
                  Založit
                </button>
              </div>

              <div className="flex flex-col justify-between gap-2.5 rounded-xl border border-slate-700 bg-slate-950/55 p-3">
                <h3 className="text-sm font-bold text-white">
                  Připojit přes kód
                </h3>
                <input
                  type="text"
                  maxLength={4}
                  value={codeInput}
                  placeholder="ABCD"
                  onChange={(e) =>
                    setCodeInput(
                      e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''),
                    )
                  }
                  className="min-h-11 rounded-xl border border-slate-600 bg-slate-900 px-3 text-center font-mono text-lg font-black tracking-[0.25em] text-amber-300 outline-none focus:border-amber-400"
                />
                <button
                  type="button"
                  disabled={isBusy || codeInput.length < 4}
                  onClick={() =>
                    void onlineController.joinRoom(
                      codeInput,
                      cleanNick,
                      localToy,
                      upgrades,
                    )
                  }
                  className="min-h-10 cursor-pointer rounded-xl bg-sky-500 px-3 text-sm font-black text-slate-950 hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Připojit
                </button>
              </div>
            </div>

            <div className="rounded-xl border border-slate-700/80 bg-slate-950/45 p-3">
              <div className="mb-2 flex items-center justify-between">
                <h3 className="text-xs font-bold tracking-wide text-slate-400 uppercase">
                  Otevřené veřejné pokoje
                </h3>
                <button
                  type="button"
                  onClick={() => void onlineController.refreshPublicRooms()}
                  className="cursor-pointer text-xs font-bold text-sky-400 hover:text-sky-300"
                >
                  Obnovit
                </button>
              </div>
              {publicRooms.length === 0 ? (
                <p className="text-xs text-slate-500">
                  Zatím tu není žádný volný pokoj — klikni na Rychlá hra nebo
                  založ vlastní.
                </p>
              ) : (
                <ul className="flex flex-col gap-1.5">
                  {publicRooms.map((item) => (
                    <li
                      key={item.code}
                      className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <span className="font-mono font-bold text-amber-300">
                          {item.code}
                        </span>{' '}
                        <span className="font-bold text-white">
                          {item.hostNick}
                        </span>{' '}
                        <span className="text-slate-400">
                          ·{' '}
                          {item.mode === 'cup'
                            ? '🏆 Šampionát (4 tratě)'
                            : (TRACK_NAME_BY_ID.get(item.trackId) ??
                              item.trackId)}{' '}
                          · {item.playerCount}/{item.maxPlayers} ·{' '}
                          {item.allowUpgrades ? 'Dílna' : 'Férovka'}
                        </span>
                      </div>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          void onlineController.joinRoom(
                            item.code,
                            cleanNick,
                            localToy,
                            upgrades,
                          )
                        }
                        className="shrink-0 cursor-pointer rounded-lg bg-emerald-500 px-3 py-1 font-bold text-slate-950 hover:bg-emerald-400"
                      >
                        Vstoupit
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </div>

      <GarageModal
        isOpen={isGarageOpen}
        isFairPlay={room !== null && !room.allowUpgrades}
        onClose={() => setIsGarageOpen(false)}
      />
    </div>
  );
}
