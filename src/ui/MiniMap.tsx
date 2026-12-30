import { useMemo } from 'react';
import { createTrack } from '../sim/track';
import { PLAYER_CAR_ID, SECOND_PLAYER_CAR_ID } from '../sim/types';
import { getLocalPlayerId, useGameStore } from '../store/gameStore';

const PADDING = 12;

/** Top-down SVG track minimap with live coloured dots for all racers. */
export function MiniMap() {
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

  return (
    <div className="h-24 w-32 rounded-xl border border-white/15 bg-slate-900/80 p-1.5 low:hidden">
      <svg
        viewBox={mapData.viewBox}
        preserveAspectRatio="xMidYMid meet"
        aria-hidden="true"
        className="h-full w-full"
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
        <circle
          cx={mapData.startX}
          cy={mapData.startZ}
          r={mapData.botRadius * 0.95}
          fill="#ffffff"
        />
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
          return (
            <circle
              key={player.id}
              cx={player.x}
              cy={player.z}
              r={mapData.playerRadius}
              fill={isP1 ? '#fbbf24' : '#38bdf8'}
              stroke="#ffffff"
              strokeWidth={mapData.playerRadius * 0.3}
            />
          );
        })}
      </svg>
    </div>
  );
}
