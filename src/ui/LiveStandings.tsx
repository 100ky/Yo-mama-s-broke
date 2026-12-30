import { TOYS } from '../sim/racers';
import { PLAYER_CAR_ID, SECOND_PLAYER_CAR_ID } from '../sim/types';
import { getLocalPlayerId, useGameStore } from '../store/gameStore';

const TOY_NAMES = new Map(TOYS.map(({ kind, name }) => [kind, name]));

function placeColor(place: number): string {
  if (place === 1) return 'text-amber-300';
  if (place === 2) return 'text-slate-200';
  if (place === 3) return 'text-orange-300';
  return 'text-slate-400';
}

type StandingsSize = 'compact' | 'normal' | 'expanded' | 'large';

interface LiveStandingsProps {
  compact?: boolean;
  size?: StandingsSize;
}

const STANDINGS_CLASSES: Record<StandingsSize, string> = {
  compact: 'w-38 bg-slate-900/85 px-2 py-1.5 text-[11px] low:hidden',
  normal: 'w-44 bg-slate-900/85 px-2.5 py-2 text-xs low:hidden',
  expanded:
    'w-56 border border-amber-300/45 bg-slate-900/90 px-3 py-2 text-sm shadow-lg low:hidden',
  large:
    'w-60 sm:w-72 border border-white/15 bg-slate-900/90 px-3.5 py-2.5 text-sm shadow-xl',
};

/** Compact live race scoreboard showing every racer's position and lap/points. */
export function LiveStandings({ compact = false, size }: LiveStandingsProps) {
  const liveRacers = useGameStore((s) => s.liveRacers);
  const racers = useGameStore((s) => s.racers);
  const totalLaps = useGameStore((s) => s.track.laps);
  const gameMode = useGameStore((s) => s.gameMode);
  const makeWay = useGameStore((s) => s.makeWay);
  const cup = useGameStore((s) => s.cup);
  const online = useGameStore((s) => s.online);
  const localId = getLocalPlayerId({ online });

  if (liveRacers.length === 0) return null;

  const resolvedSize: StandingsSize = size ?? (compact ? 'compact' : 'normal');
  const isDetailed = resolvedSize === 'expanded' || resolvedSize === 'large';
  const sorted = [...liveRacers].sort((a, b) => a.place - b.place);
  const racerById = new Map(racers.map((r) => [r.id, r]));

  return (
    <div
      className={`rounded-xl text-white transition-all duration-300 ${STANDINGS_CLASSES[resolvedSize]}`}
    >
      <div className="mb-1 flex items-center justify-between border-b border-white/10 pb-0.5 text-[10px] font-bold tracking-wider text-slate-400 uppercase">
        <span>Pořadí</span>
        <span>
          {gameMode === 'make-way' || gameMode === 'cup' ? 'Body' : 'Kolo'}
        </span>
      </div>
      <ol className="flex flex-col gap-0.5">
        {sorted.map((entry) => {
          const racer = racerById.get(entry.id);
          const isOnline = online !== null;
          const isP1 = isOnline
            ? entry.id === localId
            : entry.id === PLAYER_CAR_ID;
          const isP2 = isOnline
            ? !isP1 && racer?.bot === undefined
            : entry.id === SECOND_PLAYER_CAR_ID;
          const toyName = (racer && TOY_NAMES.get(racer.toy)) || entry.id;
          const label = isOnline
            ? isP1
              ? `Ty · ${racer?.name ?? toyName}`
              : (racer?.name ?? toyName)
            : isP1
              ? `Ty · ${toyName}`
              : isP2
                ? `2P · ${toyName}`
                : toyName;
          const right =
            gameMode === 'make-way' && makeWay
              ? `${makeWay.scores[entry.id] ?? 0} b.`
              : gameMode === 'cup' && cup
                ? `${cup.scores[entry.id] ?? 0} b.`
                : entry.isFinished
                  ? 'Cíl'
                  : isDetailed
                    ? `K${entry.lap}/${totalLaps}`
                    : `K${entry.lap}`;

          return (
            <li
              key={entry.id}
              className={`flex items-center justify-between gap-1.5 rounded-md px-1.5 ${
                resolvedSize === 'large' ? 'py-1' : 'py-0.5'
              } ${
                isP1
                  ? 'bg-amber-400/20 font-bold text-amber-100'
                  : isP2
                    ? 'bg-sky-400/20 font-bold text-sky-100'
                    : 'text-slate-200'
              }`}
            >
              <div className="flex min-w-0 items-center gap-1.5">
                <span
                  className={`w-4 shrink-0 text-right font-black tabular-nums ${placeColor(entry.place)}`}
                >
                  {entry.place}.
                </span>
                <span className="truncate">{label}</span>
              </div>
              <div className="flex shrink-0 items-center gap-1 tabular-nums">
                {entry.hasShield && (
                  <span aria-hidden="true" className="text-[10px] leading-none">
                    🛡️
                  </span>
                )}
                <span
                  className={
                    entry.isFinished
                      ? 'font-bold text-emerald-300'
                      : 'text-slate-300'
                  }
                >
                  {right}
                </span>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
