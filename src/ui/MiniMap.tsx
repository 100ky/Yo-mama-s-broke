import { useMemo } from 'react';
import { createTrack } from '../sim/track';
import { PLAYER_CAR_ID, SECOND_PLAYER_CAR_ID } from '../sim/types';
import { getLocalPlayerId, useGameStore } from '../store/gameStore';

const PADDING = 12;

interface MiniMapProps {
  size?: 'normal' | 'expanded' | 'large';
}

const CONTAINER_CLASSES: Record<'normal' | 'expanded' | 'large', string> = {
  normal:
    'h-24 w-32 rounded-xl border border-white/15 bg-slate-900/80 p-1.5 low:hidden',
  expanded:
    'h-36 w-48 rounded-2xl border border-amber-300/45 bg-slate-900/90 p-2 shadow-lg low:hidden',
  large:
    'h-44 w-60 sm:h-52 sm:w-72 rounded-2xl border border-white/20 bg-slate-900/90 p-2.5 shadow-xl',
};

/** Top-down SVG track minimap with live coloured dots for all racers. */
export function MiniMap({ size = 'normal' }: MiniMapProps) {
  const trackDef = useGameStore((s) => s.track);
  const liveRacers = useGameStore((s) => s.liveRacers);
  const racers = useGameStore((s) => s.racers);
  const online = useGameStore((s) => s.online);
  const localId = getLocalPlayerId({ online });

  const mapData = useMemo(() => {
    const track = createTrack(trackDef);
    const { samples } = track;
    let minX = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let minZ = Number.POSITIVE_INFINITY;
    let maxZ = Number.NEGATIVE_INFINITY;

    for (const s of samples) {
      if (s.x < minX) minX = s.x;
      if (s.x > maxX) maxX = s.x;
      if (s.z < minZ) minZ = s.z;
      if (s.z > maxZ) maxZ = s.z;
    }

    const path = `${samples
      .filter((s) => s.hasRoad)
      .map(
        (s, i) => `${i === 0 ? 'M' : 'L'}${s.x.toFixed(1)} ${s.z.toFixed(1)}`,
      )
      .join(' ')} Z`;
    const start = samples[0];
    const span = Math.max(maxX - minX, maxZ - minZ);
    return {
      viewBox: `${minX - PADDING} ${minZ - PADDING} ${maxX - minX + PADDING * 2} ${maxZ - minZ + PADDING * 2}`,
      path,
      startX: start.x,
      startZ: start.z,
      startAngleDeg: (Math.atan2(start.dirZ, start.dirX) * 180) / Math.PI,
      checkCell: Math.max(2.2, span * 0.017),
      strokeWidth: Math.max(4, span * 0.032),
      botRadius: Math.max(3, span * 0.022),
      playerRadius: Math.max(4.6, span * 0.034),
    };
  }, [trackDef]);

  const humanIds = new Set(
    online
      ? racers.filter((r) => r.bot === undefined).map((r) => r.id)
      : [PLAYER_CAR_ID, SECOND_PLAYER_CAR_ID],
  );
  const bots = liveRacers.filter((r) => !humanIds.has(r.id));
  const players = liveRacers
    .filter((r) => humanIds.has(r.id))
    .sort((a) => (a.id === localId ? 1 : -1));
  const stillRacing = liveRacers.filter((r) => !r.isFinished).length;

  return (
    <div
      className={`flex flex-col transition-all duration-300 ${CONTAINER_CLASSES[size]}`}
    >
      {size === 'large' && (
        <div className="mb-1 flex items-center justify-between gap-2 text-[11px] font-bold">
          <span className="tracking-wide text-slate-300 uppercase">
            Živá mapa
          </span>
          <span
            className={stillRacing > 0 ? 'text-amber-300' : 'text-emerald-300'}
          >
            {stillRacing > 0 ? `Ještě jedou: ${stillRacing}` : 'Všichni v cíli'}
          </span>
        </div>
      )}
      <svg
        viewBox={mapData.viewBox}
        preserveAspectRatio="xMidYMid meet"
        aria-hidden="true"
        className="min-h-0 flex-1 w-full"
      >
        <path
          d={mapData.path}
          fill="none"
          stroke="rgba(148, 163, 184, 0.45)"
          strokeWidth={mapData.strokeWidth * 1.45}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        <path
          d={mapData.path}
          fill="none"
          stroke="rgba(241, 245, 249, 0.85)"
          strokeWidth={mapData.strokeWidth * 0.65}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        <g
          transform={`translate(${mapData.startX} ${mapData.startZ}) rotate(${mapData.startAngleDeg})`}
        >
          <rect
            x={-mapData.checkCell * 1.22}
            y={-mapData.checkCell * 2.22}
            width={mapData.checkCell * 2.44}
            height={mapData.checkCell * 4.44}
            rx={mapData.checkCell * 0.2}
            fill="#0f172a"
          />
          {[0, 1].flatMap((col) =>
            [0, 1, 2, 3].map((row) => (
              <rect
                key={`${col}-${row}`}
                x={(col - 1) * mapData.checkCell}
                y={(row - 2) * mapData.checkCell}
                width={mapData.checkCell}
                height={mapData.checkCell}
                fill={(col + row) % 2 === 0 ? '#ffffff' : '#0f172a'}
              />
            )),
          )}
          <polygon
            points={`${mapData.checkCell * 1.35},${-mapData.checkCell * 0.95} ${mapData.checkCell * 2.85},0 ${mapData.checkCell * 1.35},${mapData.checkCell * 0.95}`}
            fill="#fbbf24"
            stroke="#0f172a"
            strokeWidth={mapData.checkCell * 0.28}
            strokeLinejoin="round"
          />
        </g>
        {bots.map((bot) => (
          <circle
            key={bot.id}
            cx={bot.x}
            cy={bot.z}
            r={mapData.botRadius}
            fill="#cbd5e1"
            stroke="#0f172a"
            strokeWidth={mapData.botRadius * 0.28}
          />
        ))}
        {players.map((player) => {
          const isP1 = player.id === localId;
          const color = isP1 ? '#fbbf24' : '#38bdf8';
          return (
            <g key={player.id}>
              {size === 'large' && !player.isFinished && (
                <circle
                  cx={player.x}
                  cy={player.z}
                  r={mapData.playerRadius * 1.55}
                  fill="none"
                  stroke={color}
                  strokeOpacity={0.65}
                  strokeWidth={mapData.playerRadius * 0.25}
                />
              )}
              <circle
                cx={player.x}
                cy={player.z}
                r={mapData.playerRadius}
                fill={color}
                stroke="#ffffff"
                strokeWidth={mapData.playerRadius * 0.3}
              />
            </g>
          );
        })}
      </svg>
    </div>
  );
}
