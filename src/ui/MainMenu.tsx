import {
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
  type SubmitEvent,
  useEffect,
  useRef,
  useState,
} from 'react';
import { requestTiltPermission } from '../input/tiltSteering';
import { TARGET_SCORE_OPTIONS } from '../sim/makeWay';
import { TOYS, type ToyKind } from '../sim/racers';
import { TRACKS } from '../sim/tracks';
import { getUpgradeCost, getWealthStatus } from '../sim/upgrades';
import {
  getBestLapMs,
  getPlayerToy,
  getSecondPlayerToy,
  useGameStore,
} from '../store/gameStore';
import { LEAFLET_SHARE } from '../store/menuLayout';
import { formatTime } from './formatTime';
import { GarageModal } from './GarageModal';
import { KeySettingsModal } from './KeySettingsModal';
import {
  isFullscreenActive,
  isFullscreenSupported,
  subscribeFullscreenChange,
  toggleMobileFullscreen,
} from './mobileFullscreen';
import { MusicButton, MuteButton } from './SoundButtons';
import { ToyPicture } from './ToyPicture';
import { TrackPlan } from './TrackPlan';

/** Their touch areas reach out to where there is nothing else to touch. */
const soundButtonClass =
  'retro-pill relative flex h-[2.55em] w-[2.7em] shrink-0 cursor-pointer items-center justify-center after:absolute after:-inset-x-1 after:-inset-y-2.5';

interface MainMenuProps {
  onStart: () => void;
  onOpenOnline: () => void;
}

function nextFreeToy(
  current: ToyKind,
  blocked: ToyKind,
  step: 1 | -1,
): ToyKind {
  const index = TOYS.findIndex(({ kind }) => kind === current);
  for (let offset = 1; offset <= TOYS.length; offset += 1) {
    const candidate =
      TOYS[(index + offset * step + TOYS.length) % TOYS.length].kind;
    if (candidate !== blocked) return candidate;
  }
  return current;
}

/**
 * Advertising leaflet in which a child circles the toy and the track with a crayon.
 * It leaves a part of the screen to the children who show the picked toy.
 */
export function MainMenu({ onStart, onOpenOnline }: MainMenuProps) {
  const isOpen = useGameStore((s) => s.phase === 'menu');
  const isOnlineLobbyOpen = useGameStore((s) => s.isOnlineLobbyOpen);
  const onlineNotice = useGameStore((s) => s.onlineNotice);
  const playerCount = useGameStore((s) => s.playerCount);
  const pickedToy = useGameStore(getPlayerToy);
  const secondToy = useGameStore(getSecondPlayerToy);
  const gameMode = useGameStore((s) => s.gameMode);
  const classicTrack = useGameStore((s) => s.classicTrack);
  const currentTrack = useGameStore((s) => s.track);
  const makeWayTargetScore = useGameStore((s) => s.makeWayTargetScore);
  const bestLapsMs = useGameStore((s) => s.bestLapsMs);
  const keyBindings = useGameStore((s) => s.keyBindings);
  const touchSteerMode = useGameStore((s) => s.touchSteerMode);
  const setTouchSteerMode = useGameStore((s) => s.setTouchSteerMode);
  const [isFullscreen, setIsFullscreen] = useState(() => isFullscreenActive());
  const canFullscreen = isFullscreenSupported();
  const money = useGameStore((s) => s.money);
  const p2Money = useGameStore((s) => s.p2Money);
  const upgrades = useGameStore((s) => s.upgrades);
  const p2Upgrades = useGameStore((s) => s.p2Upgrades);
  const setPlayerCount = useGameStore((s) => s.setPlayerCount);
  const setLastPickedPlayer = useGameStore((s) => s.setLastPickedPlayer);
  const setGameMode = useGameStore((s) => s.setGameMode);
  const setMakeWayTargetScore = useGameStore((s) => s.setMakeWayTargetScore);
  const pickToy = useGameStore((s) => s.pickToy);
  const pickSecondToy = useGameStore((s) => s.pickSecondToy);
  const pickTrack = useGameStore((s) => s.pickTrack);
  const formRef = useRef<HTMLFormElement | null>(null);
  const [isKeysOpen, setIsKeysOpen] = useState(false);
  const [isGarageOpen, setIsGarageOpen] = useState(false);
  const [activePicker, setActivePicker] = useState<1 | 2>(1);
  const isModalOpen = isKeysOpen || isGarageOpen || isOnlineLobbyOpen;
  const wealth = getWealthStatus(upgrades);
  const canBuy = (cash: number, levels: typeof upgrades) =>
    (['sturdy', 'spring', 'wheels'] as const).some((stat) => {
      const cost = getUpgradeCost(levels[stat]);
      return cost !== null && cost <= cash;
    });
  const hasAffordableUpgrade =
    canBuy(money, upgrades) ||
    (playerCount === 2 && canBuy(p2Money, p2Upgrades));

  useEffect(() => {
    setIsFullscreen(isFullscreenActive());
    return subscribeFullscreenChange(setIsFullscreen);
  }, []);

  // Arrows pick and Enter starts the race right away
  useEffect(() => {
    if (!isOpen) {
      setIsKeysOpen(false);
      setIsGarageOpen(false);
      return;
    }
    formRef.current
      ?.querySelector<HTMLInputElement>(':checked')
      ?.focus({ preventScroll: true });
  }, [isOpen]);

  // In 2-player mode both players can cycle their toys with their own left/right keys
  useEffect(() => {
    if (!isOpen || isModalOpen || playerCount !== 2) return;
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.repeat) return;
      const [p1, p2] = keyBindings;
      if (event.code === p1.left) {
        event.preventDefault();
        pickToy(nextFreeToy(pickedToy, secondToy, -1));
        setActivePicker(1);
      } else if (event.code === p1.right) {
        event.preventDefault();
        pickToy(nextFreeToy(pickedToy, secondToy, 1));
        setActivePicker(1);
      } else if (event.code === p2.left) {
        event.preventDefault();
        pickSecondToy(nextFreeToy(secondToy, pickedToy, -1));
        setActivePicker(2);
      } else if (event.code === p2.right) {
        event.preventDefault();
        pickSecondToy(nextFreeToy(secondToy, pickedToy, 1));
        setActivePicker(2);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    isOpen,
    isModalOpen,
    playerCount,
    keyBindings,
    pickedToy,
    secondToy,
    pickToy,
    pickSecondToy,
  ]);

  /** Up and down lead to the other row; left and right pick something in it. */
  const handleKeyDown = (event: KeyboardEvent<HTMLFormElement>) => {
    if (isModalOpen) return;
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    event.preventDefault();
    for (const input of event.currentTarget.querySelectorAll<HTMLInputElement>(
      ':checked',
    )) {
      if (input !== document.activeElement) {
        input.focus();
        return;
      }
    }
  };

  const selectPicker = (player: 1 | 2) => {
    setActivePicker(player);
    setLastPickedPlayer(player);
  };

  const handleToyPick = (kind: ToyKind) => {
    if (playerCount === 1) {
      pickToy(kind);
      return;
    }
    if (kind === pickedToy) {
      selectPicker(1);
      pickToy(kind);
      return;
    }
    if (kind === secondToy) {
      selectPicker(2);
      pickSecondToy(kind);
      return;
    }
    if (activePicker === 2) {
      pickSecondToy(kind);
    } else {
      pickToy(kind);
    }
  };

  const handleSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isModalOpen) return;
    onStart();
  };

  return (
    <>
      <form
        ref={formRef}
        onKeyDown={handleKeyDown}
        onSubmit={handleSubmit}
        inert={!isOpen || isModalOpen}
        data-open={isOpen}
        style={{ '--share': `${LEAFLET_SHARE * 100}%` } as CSSProperties}
        className="leaflet text-ink"
      >
        <header className="flex items-start justify-between gap-[0.8em]">
          {/* On phones the money is on the same line, the title gets what is left */}
          <div className="@container min-w-0 flex-1 roomy:@container-normal roomy:flex-none">
            <h1 className="misprint font-toy text-[min(3.4em,9.1cqi)] leading-none whitespace-nowrap roomy:text-[4.35em] roomy:leading-[0.94]">
              Yo Mama's <br className="hidden roomy:block" />
              Broke
            </h1>
            <p className="mt-[0.35em] hidden font-sans text-[1em] font-bold tracking-[0.02em] text-ink-light roomy:block">
              Závody hraček po celém bytě
            </p>
          </div>
          <div className="flex min-w-0 flex-col items-end gap-[0.45em]">
            <div className="flex items-center gap-[0.55em] roomy:flex-col roomy:items-end roomy:gap-[0.45em]">
              <button
                type="button"
                onClick={() => setIsGarageOpen(true)}
                className="retro-pill relative flex shrink-0 cursor-pointer items-center gap-[0.5em] px-[0.7em] py-[0.32em] font-sans text-[1em] font-bold whitespace-nowrap text-ink"
              >
                <span
                  aria-hidden="true"
                  className="inline-flex h-[1.35em] w-[1.35em] items-center justify-center rounded-full border-[0.12em] border-ink/40 bg-sun text-[0.78em] leading-none font-black text-ink"
                >
                  Kč
                </span>
                <span className="tabular-nums">
                  {playerCount === 2
                    ? `1P ${money} · 2P ${p2Money} Kč`
                    : `${money} Kč`}
                </span>
                <span className="rounded-[0.35em] bg-ink px-[0.5em] py-[0.14em] text-[0.86em] text-sun">
                  Dílna
                </span>
                {hasAffordableUpgrade && (
                  <>
                    <span
                      aria-hidden="true"
                      className="absolute -top-[0.28em] -right-[0.28em] h-[0.7em] w-[0.7em] rounded-full border-[0.12em] border-white bg-crayon"
                    />
                    <span className="sr-only"> — dostupné vylepšení</span>
                  </>
                )}
              </button>
              <div className="flex items-center gap-[0.45em]">
                <p className="hidden rounded-full border-[0.12em] border-ink/20 bg-white/75 px-[0.65em] py-[0.18em] text-right font-sans text-[0.9em] leading-tight font-bold text-ink-light roomy:block">
                  {wealth.title}
                </p>
                <MusicButton
                  className={soundButtonClass}
                  iconClassName="w-[1.85em]"
                />
                <MuteButton
                  className={soundButtonClass}
                  iconClassName="w-[1.95em]"
                />
                {canFullscreen && (
                  <button
                    type="button"
                    aria-label={
                      isFullscreen
                        ? 'Ukončit celou obrazovku'
                        : 'Celá obrazovka'
                    }
                    title={
                      isFullscreen
                        ? 'Ukončit celou obrazovku'
                        : 'Celá obrazovka'
                    }
                    onClick={() => void toggleMobileFullscreen()}
                    className={`${soundButtonClass} hidden pointer-coarse:flex`}
                  >
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.4"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="w-[1.5em] text-ink"
                    >
                      {isFullscreen ? (
                        <>
                          <path d="M9 4v5H4" />
                          <path d="M15 4v5h5" />
                          <path d="M9 20v-5H4" />
                          <path d="M15 20v-5h5" />
                        </>
                      ) : (
                        <>
                          <path d="M4 9V4h5" />
                          <path d="M20 9V4h-5" />
                          <path d="M4 15v5h5" />
                          <path d="M20 15v5h-5" />
                        </>
                      )}
                    </svg>
                  </button>
                )}
              </div>
            </div>
          </div>
        </header>

        <section className="flex min-h-0 flex-10 flex-col gap-[0.45em] portrait:flex-18">
          <div className="flex shrink-0 items-center justify-between gap-[0.6em]">
            <h2 className="font-sans text-[0.88em] font-black tracking-[0.12em] text-ink/75 uppercase">
              Závodník
            </h2>
            {playerCount === 2 && (
              <div className="retro-pill flex overflow-hidden font-sans text-[0.85em] font-bold pointer-coarse:hidden">
                <button
                  type="button"
                  aria-pressed={activePicker === 1}
                  onClick={() => selectPicker(1)}
                  className={`cursor-pointer px-[0.65em] py-[0.18em] transition-colors ${
                    activePicker === 1
                      ? 'bg-crayon text-white'
                      : 'text-crayon hover:bg-crayon/10'
                  }`}
                >
                  Vybírá 1P
                </button>
                <button
                  type="button"
                  aria-pressed={activePicker === 2}
                  onClick={() => selectPicker(2)}
                  className={`cursor-pointer px-[0.65em] py-[0.18em] transition-colors ${
                    activePicker === 2
                      ? 'bg-blue-700 text-white'
                      : 'text-blue-700 hover:bg-blue-700/10'
                  }`}
                >
                  Vybírá 2P
                </button>
              </div>
            )}
          </div>
          <fieldset className="grid max-h-[16.5em] min-h-0 flex-1 grid-cols-6 gap-[0.65em] portrait:max-h-[24em] portrait:grid-cols-3">
            <legend className="sr-only">Hračka</legend>
            {TOYS.map(({ kind, name, note }) => {
              const isP1 = kind === pickedToy;
              const isP2 = playerCount === 2 && kind === secondToy;
              return (
                <Offer
                  key={kind}
                  group="toy"
                  name={name}
                  note={note}
                  isPicked={isP1}
                  isSecondPicked={isP2}
                  playerLabel={
                    playerCount === 2
                      ? isP1
                        ? '1. hráč'
                        : isP2
                          ? '2. hráč'
                          : undefined
                      : undefined
                  }
                  onPick={() => handleToyPick(kind)}
                >
                  <ToyPicture toy={kind} />
                </Offer>
              );
            })}
          </fieldset>
        </section>

        <section className="flex min-h-0 flex-11 flex-col gap-[0.45em]">
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-[0.5em]">
            <h2 className="font-sans text-[0.88em] font-black tracking-[0.12em] text-ink/75 uppercase">
              Trať
            </h2>
            <div className="flex flex-wrap items-center gap-[0.5em]">
              <div className="retro-pill flex overflow-hidden font-sans text-[0.9em] font-bold">
                <button
                  type="button"
                  aria-pressed={gameMode === 'classic'}
                  onClick={() => setGameMode('classic')}
                  className={`cursor-pointer px-[0.8em] py-[0.22em] transition-colors ${
                    gameMode === 'classic'
                      ? 'bg-ink text-sun'
                      : 'text-ink hover:bg-ink-pale/45'
                  }`}
                >
                  Klasika · 3 kola
                </button>
                <button
                  type="button"
                  aria-pressed={gameMode === 'cup'}
                  onClick={() => setGameMode('cup')}
                  className={`cursor-pointer px-[0.8em] py-[0.22em] transition-colors ${
                    gameMode === 'cup'
                      ? 'bg-ink text-sun'
                      : 'text-ink hover:bg-ink-pale/45'
                  }`}
                >
                  Šampionát · 4 tratě
                </button>
                <button
                  type="button"
                  aria-pressed={gameMode === 'make-way'}
                  onClick={() => setGameMode('make-way')}
                  className={`cursor-pointer px-[0.8em] py-[0.22em] transition-colors ${
                    gameMode === 'make-way'
                      ? 'bg-ink text-sun'
                      : 'text-ink hover:bg-ink-pale/45'
                  }`}
                >
                  Úprava tratě
                </button>
              </div>

              {gameMode === 'cup' && (
                <p className="font-sans text-[0.85em] font-bold text-ink/75">
                  4 tratě v řadě · celkové body
                </p>
              )}

              {gameMode === 'make-way' && (
                <div className="flex items-center gap-[0.3em] font-sans text-[0.88em] font-bold">
                  <span className="text-ink/80">Cíl:</span>
                  {TARGET_SCORE_OPTIONS.map((score) => (
                    <button
                      key={score}
                      type="button"
                      aria-pressed={makeWayTargetScore === score}
                      onClick={() => setMakeWayTargetScore(score)}
                      className={`retro-pill cursor-pointer px-[0.58em] py-[0.18em] ${
                        makeWayTargetScore === score
                          ? 'bg-ink text-sun'
                          : 'text-ink hover:bg-ink-pale/45'
                      }`}
                    >
                      {score} b.
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <fieldset className="grid max-h-[15.5em] min-h-0 flex-1 grid-cols-4 gap-[0.65em] portrait:grid-cols-2">
            <legend className="sr-only">Trať</legend>
            {TRACKS.map((track, index) => (
              <Offer
                key={track.id}
                group="track"
                name={track.name}
                note={
                  gameMode === 'make-way'
                    ? 'Vyber a každé kolo ji upravuj!'
                    : track.note
                }
                recordMs={getBestLapMs({ track, bestLapsMs }) ?? undefined}
                badge={
                  gameMode === 'cup'
                    ? `${index + 1}/${TRACKS.length}`
                    : undefined
                }
                isPicked={
                  gameMode === 'cup'
                    ? track === currentTrack
                    : track === classicTrack
                }
                onPick={() => pickTrack(track)}
              >
                <TrackPlan track={track} />
              </Offer>
            ))}
          </fieldset>
        </section>

        <div className="flex shrink-0 items-stretch gap-[0.9em]">
          <div className="flex shrink-0 flex-col justify-between gap-[0.45em] pointer-coarse:hidden">
            <div className="retro-pill flex overflow-hidden font-sans text-[1em] font-bold">
              <button
                type="button"
                aria-pressed={playerCount === 1}
                onClick={() => {
                  setPlayerCount(1);
                  setActivePicker(1);
                }}
                className={`cursor-pointer px-[0.85em] py-[0.35em] transition-colors ${
                  playerCount === 1
                    ? 'bg-ink text-sun'
                    : 'text-ink hover:bg-ink-pale/45'
                }`}
              >
                1 hráč
              </button>
              <button
                type="button"
                aria-pressed={playerCount === 2}
                onClick={() => {
                  setPlayerCount(2);
                  setActivePicker(1);
                }}
                className={`cursor-pointer px-[0.85em] py-[0.35em] transition-colors ${
                  playerCount === 2
                    ? 'bg-ink text-sun'
                    : 'text-ink hover:bg-ink-pale/45'
                }`}
              >
                2 hráči
              </button>
            </div>

            <button
              type="button"
              onClick={() => setIsKeysOpen(true)}
              className="retro-pill flex-1 cursor-pointer px-[0.85em] py-[0.28em] font-sans text-[0.98em] font-bold text-ink"
            >
              Klávesy
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              const next = touchSteerMode === 'tilt' ? 'buttons' : 'tilt';
              setTouchSteerMode(next);
              if (next === 'tilt') void requestTiltPermission();
            }}
            className="retro-pill hidden shrink-0 cursor-pointer flex-col items-center justify-center px-[0.9em] font-sans font-black text-ink pointer-coarse:flex"
          >
            <span aria-hidden="true" className="text-[1.25em] leading-none">
              {touchSteerMode === 'tilt' ? '📱' : '◀▶'}
            </span>
            <span className="mt-[0.18em] text-[0.85em] leading-none whitespace-nowrap">
              {touchSteerMode === 'tilt' ? 'Naklánění' : 'Tlačítka'}
            </span>
          </button>

          <button
            type="button"
            onClick={onOpenOnline}
            className="retro-pill flex shrink-0 cursor-pointer flex-col items-center justify-center bg-sky-100 px-[1em] font-sans font-black text-ink hover:bg-sky-200"
          >
            <span aria-hidden="true" className="text-[1.4em] leading-none">
              🌐
            </span>
            <span className="mt-[0.15em] text-[0.92em] leading-none">
              Online
            </span>
          </button>

          <button
            type="submit"
            className="group ticket relative flex h-[5.4em] min-h-12 flex-1 cursor-pointer items-center justify-center gap-[1.15em] bg-ink text-sun outline-sun hover:bg-ink-light focus-visible:-outline-offset-[0.7em] focus-visible:outline-[0.2em] focus-visible:outline-dashed active:bg-ink-light"
          >
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-[0.42em] rounded-[0.35em] border-[0.12em] border-dashed border-sun/35"
            />
            <WindUpKeyIcon />
            <span className="font-toy text-[3.1em] leading-none">Start</span>
          </button>
        </div>
        {onlineNotice && (
          <p className="rounded-lg bg-rose-600 px-3 py-1.5 text-center font-sans text-[0.9em] font-bold text-white">
            {onlineNotice}
          </p>
        )}
      </form>

      <KeySettingsModal
        isOpen={isOpen && isKeysOpen}
        onClose={() => setIsKeysOpen(false)}
      />
      <GarageModal
        isOpen={isOpen && isGarageOpen}
        onClose={() => setIsGarageOpen(false)}
      />
    </>
  );
}

interface OfferProps {
  group: string;
  name: string;
  note: string;
  recordMs?: number;
  badge?: string;
  isPicked: boolean;
  isSecondPicked?: boolean;
  playerLabel?: string;
  onPick: () => void;
  children: ReactNode;
}

/** One thing in the leaflet: its picture, name and the record as a price tag. */
function Offer({
  group,
  name,
  note,
  recordMs,
  badge,
  isPicked,
  isSecondPicked = false,
  playerLabel,
  onPick,
  children,
}: OfferProps) {
  return (
    <label
      data-picked={isPicked || isSecondPicked}
      className="offer-card halftone relative flex min-h-0 min-w-0 cursor-pointer flex-col items-center px-[0.5em] pt-[0.8em] pb-[0.5em] text-center"
    >
      <input
        type="radio"
        name={group}
        checked={isPicked}
        onClick={() => {
          if (isPicked) onPick();
        }}
        onChange={onPick}
        className="peer sr-only"
      />
      <span className="relative block min-h-0 w-full flex-1">{children}</span>
      <span
        className={`relative font-toy leading-tight decoration-crayon decoration-[0.14em] underline-offset-[0.14em] pointer-fine:peer-focus-visible:underline ${
          group === 'toy' ? 'text-[1.2em]' : 'text-[1.45em]'
        }`}
      >
        {name}
      </span>
      <span className="relative hidden pb-[0.3em] text-[1.05em] leading-tight font-medium roomy:block">
        {note}
      </span>
      {recordMs !== undefined && <RecordTag ms={recordMs} />}
      {badge && !playerLabel && (
        <span className="absolute -top-[0.85em] left-[0.2em] z-20 rounded-[0.35em] bg-ink px-[0.55em] py-[0.2em] font-sans text-[0.95em] leading-none font-bold text-sun shadow-md">
          {badge}
        </span>
      )}
      {playerLabel && (
        <span
          className={`absolute -top-[0.85em] left-[0.2em] z-20 rounded-[0.35em] px-[0.55em] py-[0.2em] font-sans text-[0.95em] leading-none font-bold text-white shadow-md ${
            isSecondPicked ? 'bg-blue-700' : 'bg-crayon'
          }`}
        >
          {playerLabel}
        </span>
      )}
      {isPicked && <CrayonRing />}
      {isSecondPicked && <CrayonRing color="blue" />}
    </label>
  );
}

/** Seconds are printed large and their fractions small, like the price in a shop. */
function RecordTag({ ms }: { ms: number }) {
  const time = formatTime(ms);
  const [seconds, fraction] = time.replace(/^0:0?/, '').split('.');

  return (
    <span className="absolute -top-[1em] -right-[0.5em] z-20 flex rotate-4 items-baseline rounded-[0.35em] bg-crayon px-[0.7em] py-[0.35em] text-white shadow-md">
      <span className="mr-[0.4em] text-[1.15em] leading-none font-semibold">
        Rekord
      </span>
      <span className="sr-only">{time}</span>
      <span aria-hidden="true" className="font-toy text-[1.8em] leading-none">
        {seconds}
        <span className="relative -top-[0.32em] ml-[0.08em] text-[0.62em]">
          {fraction}
        </span>
      </span>
    </span>
  );
}

/** Drawn around the picked thing by a child. */
function CrayonRing({ color = 'red' }: { color?: 'red' | 'blue' }) {
  return (
    <svg
      viewBox="0 0 200 130"
      preserveAspectRatio="none"
      aria-hidden="true"
      className="pointer-events-none absolute -inset-[0.8em] z-10 h-[calc(100%+1.6em)] w-[calc(100%+1.6em)] overflow-visible"
    >
      <path
        d="M52 11C94 2 170 0 188 20C202 40 199 98 184 114C168 129 38 130 17 117C-1 103 1 34 15 19C30 5 84 5 126 12"
        pathLength={1}
        className={`crayon-ring fill-none stroke-[0.42em] ${
          color === 'blue' ? 'stroke-blue-700/90' : 'stroke-crayon/90'
        }`}
        vectorEffect="non-scaling-stroke"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** It turns once somebody reaches for the start. */
function WindUpKeyIcon() {
  return (
    <svg
      viewBox="-10 -9 20 22"
      aria-hidden="true"
      className="wind-up-key h-[3.6em] w-[3.3em]"
    >
      <g fill="none" stroke="currentColor" strokeWidth={3.4}>
        <ellipse cx={-5} cy={-3.5} rx={3.2} ry={3.8} />
        <ellipse cx={5} cy={-3.5} rx={3.2} ry={3.8} />
        <path d="M0-4V12" />
      </g>
      <path d="M-3 6.5H3V10H-3Z" fill="currentColor" />
    </svg>
  );
}
