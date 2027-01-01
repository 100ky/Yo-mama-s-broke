import { useEffect, useState } from 'react';
import { formatBindingsHint, formatKeyCode } from '../input/keyBindings';
import { requestTiltPermission } from '../input/tiltSteering';
import { onlineController } from '../net/OnlineController';
import { countBrokenParts, type ItemKind } from '../sim/types';
import { useGameStore } from '../store/gameStore';
import { KeySettingsModal } from './KeySettingsModal';
import { LapPanel } from './LapPanel';
import { LiveStandings } from './LiveStandings';
import { MiniMap } from './MiniMap';
import {
  isFullscreenActive,
  isFullscreenSupported,
  subscribeFullscreenChange,
  toggleMobileFullscreen,
} from './mobileFullscreen';
import { RaceMessage } from './RaceMessage';
import { MusicButton, MuteButton } from './SoundButtons';

const ITEM_META: Readonly<Record<ItemKind, { name: string; icon: string }>> = {
  bomb: { name: 'Bomba', icon: '💣' },
  'homing-marble': { name: 'Magnetka', icon: '🔴' },
  lego: { name: 'Kostka', icon: '🧱' },
  'spring-boost': { name: 'Pružina', icon: '⚡' },
  'magnet-wrench': { name: 'Šroubovák', icon: '🔧' },
  shield: { name: 'Štít', icon: '🛡️' },
};

function ItemAndHealth({
  player,
  compact = false,
}: {
  player: 1 | 2;
  compact?: boolean;
}) {
  const heldItem = useGameStore((s) =>
    player === 2 ? s.p2HeldItem : s.heldItem,
  );
  const damageMask = useGameStore((s) =>
    player === 2 ? s.p2DamageMask : s.damageMask,
  );
  const hp = useGameStore((s) => (player === 2 ? s.p2Hp : s.hp));
  const maxHp = useGameStore((s) => (player === 2 ? s.p2MaxHp : s.maxHp));
  const itemKey = useGameStore((s) => s.keyBindings[player - 1].item);
  const broken = countBrokenParts(damageMask);
  const meta = heldItem ? ITEM_META[heldItem] : null;
  const isShield = heldItem === 'shield';
  const hpPct = Math.max(0, Math.min(100, (hp / Math.max(1, maxHp)) * 100));
  const hpColor =
    hpPct > 60 ? 'bg-emerald-400' : hpPct > 30 ? 'bg-amber-400' : 'bg-rose-500';

  return (
    <div className="flex flex-wrap items-center gap-2 pointer-coarse:hidden">
      <div
        className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1 ${
          isShield
            ? 'border-sky-400/80 bg-sky-950/90 text-sky-200'
            : meta
              ? 'border-amber-400/70 bg-slate-900/90 text-amber-200'
              : 'border-dashed border-white/25 bg-slate-900/70 text-slate-400'
        } ${compact ? 'text-xs' : 'text-sm'}`}
      >
        <span aria-hidden="true">{meta ? meta.icon : '❓'}</span>
        <span className="font-bold">{meta ? meta.name : 'Krabička'}</span>
        {isShield ? (
          <>
            <span className="rounded bg-sky-400/20 px-1 font-sans text-[10px] font-bold text-sky-200">
              AUTO
            </span>
            <span
              title="Pasivní štít — klávesou ho zahodíš"
              className="rounded bg-white/10 px-1 font-sans text-[10px] font-semibold text-sky-100 pointer-coarse:hidden"
            >
              Zahodit: {formatKeyCode(itemKey)}
            </span>
          </>
        ) : (
          <span className="rounded bg-white/10 px-1 font-sans text-[10px] font-semibold text-slate-200 pointer-coarse:hidden">
            {formatKeyCode(itemKey)}
          </span>
        )}
      </div>

      <div className="flex items-center gap-1.5 rounded-xl bg-slate-900/85 px-2.5 py-1">
        <span aria-hidden="true" className="text-xs leading-none">
          ❤️
        </span>
        <div
          className={`overflow-hidden rounded-full bg-slate-700 ${
            compact ? 'h-2 w-14' : 'h-2.5 w-20'
          }`}
        >
          <div
            className={`h-full rounded-full transition-all duration-150 ${hpColor}`}
            style={{ width: `${hpPct}%` }}
          />
        </div>
        <span className="font-sans text-[11px] font-bold text-slate-100 tabular-nums">
          {hp}
        </span>

        <span className="mx-0.5 h-3 w-px bg-white/20" />

        <div className="flex items-center gap-1">
          {[0, 1, 2, 3].map((bit) => {
            const intact = (damageMask & (1 << bit)) === 0;
            return (
              <span
                key={bit}
                title={intact ? 'Díl drží' : 'Upadlý díl'}
                className={`h-2 w-2 rounded-full ${
                  intact ? 'bg-emerald-400' : 'bg-rose-500/70'
                }`}
              />
            );
          })}
        </div>
        {(broken >= 3 || hpPct <= 30) && (
          <span className="ml-0.5 text-[10px] font-bold text-rose-300">
            Seber šroubek!
          </span>
        )}
      </div>
    </div>
  );
}

export function HudOverlay() {
  const phase = useGameStore((s) => s.phase);
  const online = useGameStore((s) => s.online);
  const onlinePingMs = useGameStore((s) => s.onlinePingMs);
  const playerCount = useGameStore((s) => s.playerCount);
  const countdown = useGameStore((s) => s.countdown);
  const keyBindings = useGameStore((s) => s.keyBindings);
  const speedKmh = useGameStore((s) => s.speedKmh);
  const isDrifting = useGameStore((s) => s.isDrifting);
  const driftLevel = useGameStore((s) => s.driftLevel);
  const isBoosting = useGameStore((s) => s.isBoosting);
  const isLapHighlight = useGameStore(
    (s) => s.lapTimesMs.length > 0 && s.lapTimeMs < 3500,
  );
  const fps = useGameStore((s) => s.fps);
  const togglePause = useGameStore((s) => s.togglePause);
  const returnToMenu = useGameStore((s) => s.returnToMenu);
  const startRace = useGameStore((s) => s.startRace);
  const [isKeysOpen, setIsKeysOpen] = useState(false);
  const [isOnlineMenuOpen, setIsOnlineMenuOpen] = useState(false);

  useEffect(() => {
    if (phase !== 'paused') setIsKeysOpen(false);
    if (!online) setIsOnlineMenuOpen(false);
  }, [phase, online]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (isKeysOpen) return;
      if (event.code !== 'Escape' || event.repeat) return;
      if (online) {
        setIsOnlineMenuOpen((open) => !open);
      } else {
        togglePause();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [togglePause, isKeysOpen, online]);

  if (phase === 'menu' || phase === 'building' || phase === 'finished')
    return null;

  const isSplitHud = !online && playerCount === 2 && countdown <= 3;

  return (
    <div className="pointer-events-none absolute inset-0">
      {isSplitHud ? (
        <div className="flex h-full flex-col landscape:flex-row-reverse">
          <SplitView player={1} />
          <div className="h-0.5 w-full shrink-0 bg-slate-950/90 landscape:h-full landscape:w-0.5" />
          <SplitView player={2} />

          {/* Shared countdown overlay */}
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <SharedCountdown />
          </div>
        </div>
      ) : (
        <div className="p-safe relative flex h-full flex-col justify-between">
          <div className="race-vignette pointer-events-none absolute inset-0" />
          {isBoosting && (
            <div className="boost-speed-lines pointer-events-none absolute inset-0" />
          )}
          <div className="absolute inset-x-0 top-[16%] flex justify-center">
            <RaceMessage />
          </div>

          <div className="flex items-start justify-between">
            <div className="flex flex-col items-start gap-2">
              <LapPanel />
              <ItemAndHealth player={1} />
              <LiveStandings size={isLapHighlight ? 'expanded' : 'normal'} />
              <div className="flex items-center gap-2 rounded-lg bg-slate-900/60 px-3 py-1.5 text-xs font-medium">
                <span>{fps} FPS</span>
                {online && (
                  <span className="rounded bg-sky-500/25 px-1.5 py-0.5 font-bold text-sky-200">
                    ONLINE · {online.roomCode}
                    {onlinePingMs !== null ? ` · ${onlinePingMs} ms` : ''}
                  </span>
                )}
                {isDrifting && <DriftBadge level={driftLevel} />}
                {isBoosting && (
                  <span className="rounded bg-cyan-400 px-1.5 py-0.5 font-bold text-slate-950">
                    TURBO!
                  </span>
                )}
              </div>
            </div>

            <div className="flex flex-col items-end gap-2">
              <RaceButtons
                onOnlineMenu={
                  online
                    ? () => setIsOnlineMenuOpen((open) => !open)
                    : undefined
                }
              />
              <MiniMap size={isLapHighlight ? 'expanded' : 'normal'} />
            </div>
          </div>

          <IncomingThreatBanner player={1} />

          <div className="flex items-end justify-between pointer-coarse:justify-center">
            <p className="rounded-lg bg-slate-900/60 px-3 py-1.5 text-xs text-slate-200 pointer-coarse:hidden">
              {formatBindingsHint(keyBindings[0])} · Esc pauza
            </p>

            <div className="rounded-2xl bg-slate-900/85 px-4 py-2 text-right">
              <span className="text-3xl leading-none font-black text-white tabular-nums">
                {speedKmh}
              </span>
              <span className="ml-1 text-xs font-semibold text-slate-300">
                km/h
              </span>
            </div>
          </div>
        </div>
      )}

      {online && isOnlineMenuOpen && (
        <div className="pointer-events-auto absolute inset-0 flex items-center justify-center bg-slate-950/65">
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-slate-700 bg-slate-900/95 p-6 shadow-xl">
            <h2 className="text-xl font-bold text-white">Online závod běží</h2>
            <p className="text-xs text-slate-400">
              Pokoj {online.roomCode} · ostatní hráči jedou dál
            </p>
            <MobileControlsSettings />
            <div className="flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={() => setIsOnlineMenuOpen(false)}
                className="min-h-12 cursor-pointer rounded-xl bg-emerald-500 px-5 font-semibold text-slate-950 active:bg-emerald-400"
              >
                Pokračovat
              </button>
              <button
                type="button"
                onClick={() => setIsKeysOpen(true)}
                className="min-h-12 cursor-pointer rounded-xl bg-slate-700 px-5 font-semibold text-white pointer-coarse:hidden active:bg-slate-600"
              >
                Klávesy
              </button>
              <button
                type="button"
                onClick={() => void onlineController.leaveRoom()}
                className="min-h-12 cursor-pointer rounded-xl bg-rose-600 px-5 font-semibold text-white active:bg-rose-500"
              >
                Opustit online
              </button>
            </div>
          </div>
        </div>
      )}

      {!online && phase === 'paused' && (
        <div className="pointer-events-auto absolute inset-0 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs">
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-slate-700 bg-slate-900/95 p-6 shadow-xl">
            <h2 className="text-xl font-bold text-white">Pauza</h2>
            <MobileControlsSettings />
            <div className="flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={togglePause}
                className="min-h-12 cursor-pointer rounded-xl bg-emerald-500 px-5 font-semibold text-slate-950 active:bg-emerald-400"
              >
                Pokračovat
              </button>
              <button
                type="button"
                onClick={startRace}
                className="min-h-12 cursor-pointer rounded-xl bg-slate-700 px-5 font-semibold text-white active:bg-slate-600"
              >
                Začít znovu
              </button>
              <button
                type="button"
                onClick={() => setIsKeysOpen(true)}
                className="min-h-12 cursor-pointer rounded-xl bg-slate-700 px-5 font-semibold text-white pointer-coarse:hidden active:bg-slate-600"
              >
                Klávesy
              </button>
              <button
                type="button"
                onClick={returnToMenu}
                className="min-h-12 cursor-pointer rounded-xl bg-slate-700 px-5 font-semibold text-white active:bg-slate-600"
              >
                Menu
              </button>
            </div>
          </div>
        </div>
      )}

      <KeySettingsModal
        isOpen={(phase === 'paused' || isOnlineMenuOpen) && isKeysOpen}
        onClose={() => setIsKeysOpen(false)}
      />
    </div>
  );
}

function DriftBadge({ level }: { level: 0 | 1 | 2 }) {
  const style =
    level === 2
      ? 'bg-orange-400 text-slate-950'
      : level === 1
        ? 'bg-sky-400 text-slate-950'
        : 'bg-amber-500 text-slate-950';
  const label =
    level === 2 ? 'DRIFT · SUPER!' : level === 1 ? 'DRIFT · MINI' : 'DRIFT';
  return (
    <span className={`rounded px-1.5 py-0.5 font-bold ${style}`}>{label}</span>
  );
}

function IncomingThreatBanner({
  player,
  compact = false,
}: {
  player: 1 | 2;
  compact?: boolean;
}) {
  const isThreatened = useGameStore((s) =>
    player === 2 ? s.p2IncomingThreat : s.incomingThreat,
  );
  if (!isThreatened) return null;
  return (
    <div
      className={`pointer-events-none absolute inset-x-0 flex justify-center ${
        compact ? 'bottom-14' : 'bottom-20'
      }`}
    >
      <p
        className={`animate-pulse rounded-xl border border-rose-300 bg-rose-600/90 font-black tracking-wide text-white shadow-lg ${
          compact ? 'px-2.5 py-1 text-[11px]' : 'px-3.5 py-1.5 text-xs'
        }`}
      >
        🔴 POZOR · MAGNETKA!
      </p>
    </div>
  );
}

/**
 * Half of the screen of one player, laid over the same half that splitScreen.ts
 * gives to the camera.
 */
function SplitView({ player }: { player: 1 | 2 }) {
  const isFirst = player === 1;
  const isDrifting = useGameStore((s) =>
    isFirst ? s.isDrifting : s.p2IsDrifting,
  );
  const driftLevel = useGameStore((s) =>
    isFirst ? s.driftLevel : s.p2DriftLevel,
  );
  const isBoosting = useGameStore((s) =>
    isFirst ? s.isBoosting : s.p2IsBoosting,
  );
  const speedKmh = useGameStore((s) => (isFirst ? s.speedKmh : s.p2SpeedKmh));
  const keyBindings = useGameStore((s) => s.keyBindings[player - 1]);
  const isLapHighlight = useGameStore(
    (s) =>
      (s.lapTimesMs.length > 0 && s.lapTimeMs < 3500) ||
      (s.p2LapTimesMs.length > 0 && s.p2LapTimeMs < 3500) ||
      s.lapTimesMs.length >= s.track.laps ||
      s.p2LapTimesMs.length >= s.track.laps,
  );

  return (
    <div className="p-safe relative flex min-h-0 min-w-0 flex-1 flex-col justify-between">
      <div className="race-vignette pointer-events-none absolute inset-0" />
      {isBoosting && (
        <div className="boost-speed-lines pointer-events-none absolute inset-0" />
      )}
      <div className="absolute inset-x-0 top-[18%] flex justify-center">
        <RaceMessage player={player} showGlobalCountdown={false} />
      </div>

      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col items-start gap-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`rounded-md px-2 py-0.5 text-xs font-bold text-white ${
                isFirst ? 'bg-red-600/90' : 'bg-blue-600/90'
              }`}
            >
              Hráč {player}
            </span>
            <ItemAndHealth player={player} compact />
          </div>
          <LapPanel player={player} compact />
          {isFirst && (
            <LiveStandings size={isLapHighlight ? 'expanded' : 'compact'} />
          )}
          <div className="flex items-center gap-2 text-xs font-bold text-slate-950">
            {isFirst && <FrameRate />}
            {isDrifting && <DriftBadge level={driftLevel} />}
            {isBoosting && (
              <span className="rounded bg-cyan-400 px-1.5 py-0.5">TURBO!</span>
            )}
          </div>
        </div>
        {isFirst && (
          <div className="flex flex-col items-end gap-2">
            <RaceButtons compact />
            <MiniMap size={isLapHighlight ? 'expanded' : 'normal'} />
          </div>
        )}
      </div>

      <IncomingThreatBanner player={player} compact />

      <div className="flex items-end justify-between gap-2">
        <p className="rounded-lg bg-slate-900/60 px-2.5 py-1 text-xs text-slate-200 pointer-coarse:hidden">
          {formatBindingsHint(keyBindings)}
          {isFirst ? '' : ' · Esc pauza'}
        </p>
        <div className="rounded-xl bg-slate-900/85 px-3 py-1.5 text-right whitespace-nowrap">
          <span className="text-2xl leading-none font-black text-white tabular-nums">
            {speedKmh}
          </span>
          <span className="ml-1 text-xs font-semibold text-slate-300">
            km/h
          </span>
        </div>
      </div>
    </div>
  );
}

function FrameRate() {
  const fps = useGameStore((s) => s.fps);
  return (
    <span className="rounded-lg bg-slate-900/60 px-2.5 py-1 font-medium text-white">
      {fps} FPS
    </span>
  );
}

function MobileControlsSettings() {
  const touchSteerMode = useGameStore((s) => s.touchSteerMode);
  const setTouchSteerMode = useGameStore((s) => s.setTouchSteerMode);
  const autoGas = useGameStore((s) => s.autoGas);
  const toggleAutoGas = useGameStore((s) => s.toggleAutoGas);
  const [isFullscreen, setIsFullscreen] = useState(() => isFullscreenActive());
  const canFullscreen = isFullscreenSupported();

  useEffect(() => {
    setIsFullscreen(isFullscreenActive());
    return subscribeFullscreenChange(setIsFullscreen);
  }, []);

  return (
    <div className="hidden w-full flex-col items-center gap-2 rounded-xl border border-slate-700/80 bg-slate-800/70 p-3 pointer-coarse:flex">
      <p className="text-[11px] font-bold tracking-wider text-slate-300 uppercase">
        Ovládání na mobilu
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        <div className="flex overflow-hidden rounded-xl border border-slate-600">
          <button
            type="button"
            aria-pressed={touchSteerMode === 'tilt'}
            onClick={() => {
              setTouchSteerMode('tilt');
              void requestTiltPermission();
            }}
            className={`min-h-11 cursor-pointer px-3 text-xs font-bold ${
              touchSteerMode === 'tilt'
                ? 'bg-sky-500 text-slate-950'
                : 'bg-slate-900 text-slate-200'
            }`}
          >
            📱 Naklánění
          </button>
          <button
            type="button"
            aria-pressed={touchSteerMode === 'buttons'}
            onClick={() => setTouchSteerMode('buttons')}
            className={`min-h-11 cursor-pointer px-3 text-xs font-bold ${
              touchSteerMode === 'buttons'
                ? 'bg-sky-500 text-slate-950'
                : 'bg-slate-900 text-slate-200'
            }`}
          >
            ◀▶ Tlačítka
          </button>
        </div>

        <button
          type="button"
          aria-pressed={autoGas}
          onClick={toggleAutoGas}
          className={`min-h-11 cursor-pointer rounded-xl border px-3 text-xs font-bold ${
            autoGas
              ? 'border-emerald-300 bg-emerald-500 text-slate-950'
              : 'border-slate-600 bg-slate-900 text-slate-200'
          }`}
        >
          {autoGas ? 'Auto plyn: ZAP' : 'Auto plyn: VYP'}
        </button>

        {canFullscreen && (
          <button
            type="button"
            onClick={() => void toggleMobileFullscreen()}
            className="min-h-11 cursor-pointer rounded-xl border border-slate-600 bg-slate-900 px-3 text-xs font-bold text-slate-100 active:bg-slate-700"
          >
            {isFullscreen ? 'Okno' : 'Celá obrazovka'}
          </button>
        )}
      </div>
    </div>
  );
}

function RaceButtons({
  compact = false,
  onOnlineMenu,
}: {
  compact?: boolean;
  onOnlineMenu?: () => void;
}) {
  const phase = useGameStore((s) => s.phase);
  const togglePause = useGameStore((s) => s.togglePause);
  const [isFullscreen, setIsFullscreen] = useState(() => isFullscreenActive());
  const canFullscreen = isFullscreenSupported();

  useEffect(() => {
    setIsFullscreen(isFullscreenActive());
    return subscribeFullscreenChange(setIsFullscreen);
  }, []);

  const className = `${
    compact ? 'min-h-10 min-w-10' : 'min-h-11 min-w-11'
  } grid cursor-pointer place-items-center rounded-xl bg-slate-900/85 text-xs font-semibold whitespace-nowrap text-slate-100 active:bg-slate-700 pointer-coarse:min-h-12 pointer-coarse:min-w-12`;

  return (
    <div className="pointer-events-auto flex items-center gap-2">
      {canFullscreen && !isFullscreen && (
        <button
          type="button"
          aria-label="Celá obrazovka"
          title="Celá obrazovka"
          onClick={() => void toggleMobileFullscreen()}
          className={`${className} hidden pointer-coarse:grid`}
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="h-5 w-5"
          >
            <path d="M4 9V4h5" />
            <path d="M20 9V4h-5" />
            <path d="M4 15v5h5" />
            <path d="M20 15v5h-5" />
          </svg>
        </button>
      )}
      <MusicButton className={className} iconClassName="w-5" />
      <MuteButton className={className} iconClassName="w-5" />
      <button
        type="button"
        onClick={onOnlineMenu ?? togglePause}
        className={`${className} px-3`}
      >
        {onOnlineMenu ? 'Menu' : phase === 'paused' ? 'Pokračovat' : 'Pauza'}
      </button>
    </div>
  );
}

function SharedCountdown() {
  const countdown = useGameStore((s) => s.countdown);
  const isStarting = useGameStore(
    (s) => s.lapTimesMs.length === 0 && s.lapTimeMs < 1000,
  );
  if (countdown <= 0 && !isStarting) return null;
  return (
    <p
      key={countdown}
      className="outlined-text count-pop text-8xl font-black text-amber-300"
    >
      {countdown > 0 ? countdown : 'Start!'}
    </p>
  );
}
