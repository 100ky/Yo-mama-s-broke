import { useEffect, useRef, useState } from 'react';
import {
  type OnlineControllerState,
  onlineController,
} from '../net/OnlineController';
import { TRACKS } from '../sim/tracks';
import { PLAYER_CAR_ID, SECOND_PLAYER_CAR_ID } from '../sim/types';
import { UPGRADE_STAT_LABELS } from '../sim/upgrades';
import {
  getBestLapMs,
  getLocalPlayerId,
  useGameStore,
} from '../store/gameStore';
import { formatTime } from './formatTime';
import { GarageModal } from './GarageModal';
import { LiveStandings } from './LiveStandings';
import { MiniMap } from './MiniMap';

function FinishLivePanel() {
  const liveRacers = useGameStore((s) => s.liveRacers);
  if (liveRacers.length === 0) return null;
  return (
    <div className="flex flex-col items-center gap-3">
      <MiniMap size="large" />
      <LiveStandings size="large" />
    </div>
  );
}

/** The race comes out as a till receipt: racers are the items, place the total. */
export function RaceResults() {
  const gameMode = useGameStore((s) => s.gameMode);
  const makeWay = useGameStore((s) => s.makeWay);
  const cup = useGameStore((s) => s.cup);
  const trackName = useGameStore((s) => s.track.name);
  const online = useGameStore((s) => s.online);
  const playerCount = useGameStore((s) => s.playerCount);
  const racers = useGameStore((s) => s.racers);
  const standings = useGameStore((s) => s.standings);
  const lapTimesMs = useGameStore((s) => s.lapTimesMs);
  const p2LapTimesMs = useGameStore((s) => s.p2LapTimesMs);
  const bestLapMs = useGameStore(getBestLapMs);
  const isNewRecord = useGameStore((s) => s.isNewRecord);
  const lastPayout = useGameStore((s) => s.lastPayout);
  const money = useGameStore((s) => s.money);
  const p2LastPayout = useGameStore((s) => s.p2LastPayout);
  const p2Money = useGameStore((s) => s.p2Money);
  const lastBotPayouts = useGameStore((s) => s.lastBotPayouts);
  const lastBotBought = useGameStore((s) => s.lastBotBought);
  const startRace = useGameStore((s) => s.startRace);
  const nextMakeWayRound = useGameStore((s) => s.nextMakeWayRound);
  const nextCupRace = useGameStore((s) => s.nextCupRace);
  const returnToMenu = useGameStore((s) => s.returnToMenu);
  const againRef = useRef<HTMLButtonElement | null>(null);
  const [isGarageOpen, setIsGarageOpen] = useState(false);
  const [onlineState, setOnlineState] = useState<OnlineControllerState>(() =>
    onlineController.getState(),
  );

  useEffect(() => {
    againRef.current?.focus();
  }, []);

  useEffect(
    () =>
      onlineController.subscribe(() =>
        setOnlineState(onlineController.getState()),
      ),
    [],
  );

  const isOnline = online !== null;
  const isTwoPlayers = !isOnline && playerCount === 2;
  const localId = getLocalPlayerId({ online });
  const { postRaceReadyIds, postRaceRequiredIds } = onlineState;
  const amPostReady = isOnline && postRaceReadyIds.includes(localId);
  const totalOnlineHumans = Math.max(1, postRaceRequiredIds.length);
  const postReadyCount = postRaceReadyIds.filter((id) =>
    postRaceRequiredIds.includes(id),
  ).length;
  const p1Place = standings.findIndex(({ id }) => id === localId) + 1;
  const p2Place =
    standings.findIndex(({ id }) => id === SECOND_PLAYER_CAR_ID) + 1;
  const racerName = (id: string) =>
    racers.find((racer) => racer.id === id)?.name;
  const labelFor = (id: string) =>
    id === PLAYER_CAR_ID
      ? isTwoPlayers
        ? `Hráč 1 · ${racerName(id)}`
        : 'Ty'
      : isTwoPlayers && id === SECOND_PLAYER_CAR_ID
        ? `Hráč 2 · ${racerName(id)}`
        : racerName(id);
  const garageLabel = isTwoPlayers
    ? `Dílna (1P ${money} · 2P ${p2Money} Kč)`
    : isOnline && !online.allowUpgrades
      ? `Lakovna (${money} Kč)`
      : `Dílna (${money} Kč)`;
  const formatBought = (id: string) => {
    const bought = lastBotBought[id];
    if (!bought || bought.length === 0) return null;
    return bought.map((stat) => UPGRADE_STAT_LABELS[stat]).join(', ');
  };

  if (gameMode === 'make-way' && makeWay) {
    const breakdownById = new Map(
      makeWay.lastRound.map((entry) => [entry.id, entry]),
    );
    const hasWinner = makeWay.winnerId !== null;
    const winnerLabel = makeWay.winnerId ? labelFor(makeWay.winnerId) : null;

    return (
      <section
        aria-label="Výsledky kola stavby dráhy"
        className="p-safe absolute inset-0 flex flex-wrap items-center justify-center gap-5 overflow-y-auto bg-slate-950/60 portrait:flex-col"
      >
        <div className="receipt relative w-full max-w-md bg-zinc-50 px-6 py-5 font-mono text-sm text-zinc-800">
          <h2 className="text-center text-base font-bold">
            Úprava tratě · kolo {makeWay.round}
          </h2>
          <p className="text-center text-xs text-zinc-600">
            Cíl turnaje: {makeWay.targetScore} bodů
          </p>

          {hasWinner && winnerLabel && (
            <p className="mt-2 rounded-lg border-2 border-amber-500 bg-amber-100 px-3 py-1.5 text-center font-sans text-sm font-black text-amber-900">
              🏆 Šampion: {winnerLabel}!
            </p>
          )}
          {makeWay.isTieBreak && (
            <p className="mt-2 rounded-lg border-2 border-rose-500 bg-rose-100 px-3 py-1.5 text-center font-sans text-sm font-black text-rose-900">
              ROZSTŘEL! Shoda na prvním místě!
            </p>
          )}

          <ol className="mt-3 space-y-2.5 border-t border-dashed border-zinc-400 pt-3">
            {makeWay.tournamentOrder.map((id, idx) => {
              const entry = breakdownById.get(id);
              const prev = entry?.prevScore ?? makeWay.scores[id] ?? 0;
              const gained = entry?.roundTotal ?? 0;
              const total = makeWay.scores[id] ?? 0;
              const prevPct = Math.min(100, (prev / makeWay.targetScore) * 100);
              const gainPct = Math.min(
                100 - prevPct,
                (gained / makeWay.targetScore) * 100,
              );
              const isHuman =
                id === PLAYER_CAR_ID ||
                (isTwoPlayers && id === SECOND_PLAYER_CAR_ID);
              const botPayout = lastBotPayouts[id];
              const botBoughtText = formatBought(id);
              return (
                <li key={id} className={isHuman ? 'font-bold' : ''}>
                  <div className="flex items-baseline justify-between gap-2 tabular-nums">
                    <span className="truncate">
                      {idx + 1}. {labelFor(id)}
                    </span>
                    <span className="shrink-0">
                      {total}/{makeWay.targetScore} b.{' '}
                      {gained > 0 && (
                        <span className="text-emerald-700">(+{gained})</span>
                      )}
                    </span>
                  </div>
                  <div className="mt-1 flex h-2.5 w-full overflow-hidden rounded-full bg-zinc-200">
                    <div
                      className={isHuman ? 'bg-ink' : 'bg-zinc-500'}
                      style={{ width: `${prevPct}%` }}
                    />
                    <div
                      className="bg-emerald-500"
                      style={{ width: `${gainPct}%` }}
                    />
                  </div>
                  {(entry || botPayout !== undefined) && (
                    <div className="mt-1 flex flex-wrap gap-1 font-sans text-[10px] font-bold">
                      {entry && (
                        <span className="rounded bg-zinc-200 px-1.5 py-0.5 text-zinc-800">
                          {entry.place}. místo +{entry.placePoints}
                        </span>
                      )}
                      {entry && entry.checkpointBonus > 0 && (
                        <span className="rounded bg-amber-200 px-1.5 py-0.5 text-amber-900">
                          🚩 Checkpoint +{entry.checkpointBonus}
                        </span>
                      )}
                      {entry && entry.noFallBonus > 0 && (
                        <span className="rounded bg-emerald-200 px-1.5 py-0.5 text-emerald-900">
                          🛡️ Bez pádu +{entry.noFallBonus}
                        </span>
                      )}
                      {!isHuman && botPayout !== undefined && (
                        <span className="rounded bg-sky-100 px-1.5 py-0.5 text-sky-900">
                          +{botPayout} Kč
                          {botBoughtText ? ` · 🛒 ${botBoughtText}` : ''}
                        </span>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ol>

          <div className="mt-3 border-t border-dashed border-zinc-400 pt-2 tabular-nums">
            {isTwoPlayers ? (
              <>
                <p className="flex justify-between font-bold text-emerald-700">
                  <span>Hráč 1</span>
                  <span>
                    +{makeWay.roundPayout + makeWay.tournamentBonus} Kč ({money}{' '}
                    Kč)
                  </span>
                </p>
                <p className="flex justify-between font-bold text-sky-700">
                  <span>Hráč 2</span>
                  <span>
                    +{makeWay.p2RoundPayout + makeWay.p2TournamentBonus} Kč (
                    {p2Money} Kč)
                  </span>
                </p>
                {(makeWay.tournamentBonus > 0 ||
                  makeWay.p2TournamentBonus > 0) && (
                  <p className="mt-0.5 text-[11px] text-amber-700">
                    Z toho bonus za turnaj: 1P +{makeWay.tournamentBonus} · 2P +
                    {makeWay.p2TournamentBonus} Kč
                  </p>
                )}
              </>
            ) : (
              <>
                <p className="flex justify-between font-bold text-emerald-700">
                  <span>Za kolo</span>
                  <span>+{makeWay.roundPayout} Kč</span>
                </p>
                {makeWay.tournamentBonus > 0 && (
                  <p className="flex justify-between font-bold text-amber-700">
                    <span>Bonus za turnaj</span>
                    <span>+{makeWay.tournamentBonus} Kč</span>
                  </p>
                )}
                <p className="flex justify-between text-xs text-zinc-600">
                  <span>Kasa celkem</span>
                  <span>{money} Kč</span>
                </p>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-col gap-3 portrait:flex-row">
          <button
            ref={againRef}
            type="button"
            onClick={hasWinner ? startRace : nextMakeWayRound}
            className="min-h-12 cursor-pointer rounded-xl bg-emerald-500 px-6 font-bold text-slate-950 active:bg-emerald-400"
          >
            {hasWinner ? 'Nový turnaj' : 'Upravit trať →'}
          </button>
          <button
            type="button"
            onClick={() => setIsGarageOpen(true)}
            className="min-h-12 cursor-pointer rounded-xl bg-amber-400 px-6 font-bold text-slate-950 active:bg-amber-300"
          >
            {garageLabel}
          </button>
          <button
            type="button"
            onClick={returnToMenu}
            className="min-h-12 cursor-pointer rounded-xl bg-slate-800 px-6 font-semibold text-white active:bg-slate-600"
          >
            Menu
          </button>
        </div>

        <FinishLivePanel />

        <GarageModal
          isOpen={isGarageOpen}
          onClose={() => setIsGarageOpen(false)}
        />
      </section>
    );
  }

  if (gameMode === 'cup' && cup) {
    const isCupRaceScored = !isOnline || cup.lastRace.length > 0;
    const hasWinner = isCupRaceScored && cup.winnerId !== null;
    const cupLabelFor = (id: string) =>
      isOnline
        ? id === localId
          ? `${racerName(id)} · Ty`
          : racerName(id)
        : labelFor(id);
    const winnerLabel = cup.winnerId ? cupLabelFor(cup.winnerId) : null;
    const nextTrack =
      TRACKS.find((t) => t.id === cup.trackIds[cup.raceIndex + 1]) ??
      TRACKS[cup.raceIndex + 1];
    const entryById = new Map(cup.lastRace.map((entry) => [entry.id, entry]));
    const medals = ['🥇', '🥈', '🥉'] as const;

    return (
      <section
        aria-label="Výsledky šampionátu"
        className="p-safe absolute inset-0 flex flex-wrap items-center justify-center gap-5 overflow-y-auto bg-slate-950/60 portrait:flex-col"
      >
        <div className="receipt relative w-full max-w-md bg-zinc-50 px-6 py-5 font-mono text-sm text-zinc-800">
          <h2 className="text-center text-base font-bold">
            {isOnline ? 'Online šampionát' : 'Šampionát'} · závod{' '}
            {cup.raceIndex + 1}/{cup.totalRaces}
          </h2>
          <p className="text-center text-xs text-zinc-600">Trať {trackName}</p>

          {!isCupRaceScored ? (
            <>
              <p className="mt-2 rounded-lg border border-sky-400 bg-sky-50 px-3 py-1.5 text-center font-sans text-xs font-bold text-sky-900">
                ⏳ Čeká se na dojezd ostatních hráčů…
              </p>
              <ol className="mt-3 space-y-1 border-t border-dashed border-zinc-400 pt-3">
                {standings.map(({ id, totalMs }, i) => {
                  const isMe = id === localId;
                  return (
                    <li
                      key={id}
                      className={`flex justify-between gap-2 tabular-nums ${isMe ? 'font-bold' : ''}`}
                    >
                      <span className="truncate">
                        {i + 1}. {cupLabelFor(id)}
                      </span>
                      <span className="shrink-0">
                        {totalMs === null ? 'ještě jede' : formatTime(totalMs)}
                      </span>
                    </li>
                  );
                })}
              </ol>
            </>
          ) : (
            <>
              {hasWinner && winnerLabel && (
                <div className="mt-2 rounded-lg border-2 border-amber-500 bg-amber-100 px-3 py-2 text-center font-sans text-amber-900">
                  <p className="text-sm font-black">
                    🏆 Vítěz šampionátu: {winnerLabel}!
                  </p>
                  <div className="mt-1.5 grid grid-cols-3 gap-1.5 text-xs">
                    {cup.cupOrder.slice(0, 3).map((id, idx) => (
                      <div
                        key={id}
                        className="rounded bg-white/75 px-1.5 py-1 font-bold"
                      >
                        <p
                          aria-hidden="true"
                          className="text-base leading-none"
                        >
                          {medals[idx]}
                        </p>
                        <p className="mt-0.5 truncate">{cupLabelFor(id)}</p>
                        <p className="text-[11px] text-amber-800 tabular-nums">
                          {cup.scores[id] ?? 0} b.
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <ol className="mt-3 space-y-2 border-t border-dashed border-zinc-400 pt-3">
                {cup.cupOrder.map((id, idx) => {
                  const entry = entryById.get(id);
                  const total = cup.scores[id] ?? 0;
                  const isHuman = isOnline
                    ? id === localId
                    : id === PLAYER_CAR_ID ||
                      (isTwoPlayers && id === SECOND_PLAYER_CAR_ID);
                  const botPayout = lastBotPayouts[id];
                  const botBoughtText = formatBought(id);
                  return (
                    <li key={id} className={isHuman ? 'font-bold' : ''}>
                      <div className="flex items-baseline justify-between gap-2 tabular-nums">
                        <span className="truncate">
                          {idx + 1}. {cupLabelFor(id)}
                          {isOnline && postRaceReadyIds.includes(id) && (
                            <span className="ml-1 font-sans text-xs font-bold text-emerald-700">
                              ✓
                            </span>
                          )}
                        </span>
                        <span className="shrink-0">
                          {total} b.{' '}
                          {entry && entry.racePoints > 0 && (
                            <span className="text-emerald-700">
                              (+{entry.racePoints})
                            </span>
                          )}
                        </span>
                      </div>
                      {(entry || botPayout !== undefined) && (
                        <div className="mt-0.5 flex flex-wrap gap-1 font-sans text-[10px] font-bold">
                          {entry && (
                            <span className="rounded bg-zinc-200 px-1.5 py-0.5 text-zinc-800">
                              {entry.place}. v závodě
                            </span>
                          )}
                          {!isHuman && botPayout !== undefined && (
                            <span className="rounded bg-sky-100 px-1.5 py-0.5 text-sky-900">
                              +{botPayout} Kč
                              {botBoughtText ? ` · 🛒 ${botBoughtText}` : ''}
                            </span>
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ol>

              <div className="mt-3 border-t border-dashed border-zinc-400 pt-2 tabular-nums">
                {isTwoPlayers ? (
                  <>
                    <p className="flex justify-between font-bold text-emerald-700">
                      <span>Hráč 1</span>
                      <span>
                        +{cup.racePayout + cup.cupBonus} Kč ({money} Kč)
                      </span>
                    </p>
                    <p className="flex justify-between font-bold text-sky-700">
                      <span>Hráč 2</span>
                      <span>
                        +{cup.p2RacePayout + cup.p2CupBonus} Kč ({p2Money} Kč)
                      </span>
                    </p>
                    {(cup.cupBonus > 0 || cup.p2CupBonus > 0) && (
                      <p className="mt-0.5 text-[11px] text-amber-700">
                        Z toho bonus za šampionát: 1P +{cup.cupBonus} · 2P +
                        {cup.p2CupBonus} Kč
                      </p>
                    )}
                  </>
                ) : (
                  <>
                    <p className="flex justify-between font-bold text-emerald-700">
                      <span>Za závod</span>
                      <span>+{cup.racePayout} Kč</span>
                    </p>
                    {cup.cupBonus > 0 && (
                      <p className="flex justify-between font-bold text-amber-700">
                        <span>Bonus za šampionát</span>
                        <span>+{cup.cupBonus} Kč</span>
                      </p>
                    )}
                    <p className="flex justify-between text-xs text-zinc-600">
                      <span>Kasa celkem</span>
                      <span>{money} Kč</span>
                    </p>
                  </>
                )}
              </div>
            </>
          )}
        </div>

        <div className="flex flex-col gap-3 portrait:flex-row">
          {isOnline ? (
            <>
              <button
                ref={againRef}
                type="button"
                disabled={!isCupRaceScored}
                onClick={() => onlineController.setPostRaceReady(!amPostReady)}
                className={`min-h-12 cursor-pointer rounded-xl px-6 font-bold disabled:cursor-not-allowed disabled:opacity-60 ${
                  amPostReady
                    ? 'bg-sky-400 text-slate-950 active:bg-sky-300'
                    : 'bg-emerald-500 text-slate-950 active:bg-emerald-400'
                }`}
              >
                {!isCupRaceScored
                  ? 'Čekám na dojezd…'
                  : hasWinner
                    ? totalOnlineHumans <= 1
                      ? 'Zpět do pokoje'
                      : amPostReady
                        ? `✓ Potvrzeno · čekám (${postReadyCount}/${totalOnlineHumans})`
                        : `Zpět do pokoje (${postReadyCount}/${totalOnlineHumans})`
                    : totalOnlineHumans <= 1
                      ? `Další: ${nextTrack?.name ?? 'závod'} →`
                      : amPostReady
                        ? `✓ Připraven (${postReadyCount}/${totalOnlineHumans})`
                        : `Další: ${nextTrack?.name ?? 'závod'} (${postReadyCount}/${totalOnlineHumans})`}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (amPostReady) onlineController.setPostRaceReady(false);
                  setIsGarageOpen(true);
                }}
                className="min-h-12 cursor-pointer rounded-xl bg-amber-400 px-6 font-bold text-slate-950 active:bg-amber-300"
              >
                {garageLabel}
              </button>
              <button
                type="button"
                onClick={() => void onlineController.leaveRoom()}
                className="min-h-12 cursor-pointer rounded-xl bg-slate-800 px-6 font-semibold text-white active:bg-slate-600"
              >
                Opustit online
              </button>
            </>
          ) : (
            <>
              <button
                ref={againRef}
                type="button"
                onClick={hasWinner ? startRace : nextCupRace}
                className="min-h-12 cursor-pointer rounded-xl bg-emerald-500 px-6 font-bold text-slate-950 active:bg-emerald-400"
              >
                {hasWinner
                  ? 'Nový šampionát'
                  : `Další: ${nextTrack?.name ?? 'závod'} →`}
              </button>
              <button
                type="button"
                onClick={() => setIsGarageOpen(true)}
                className="min-h-12 cursor-pointer rounded-xl bg-amber-400 px-6 font-bold text-slate-950 active:bg-amber-300"
              >
                {garageLabel}
              </button>
              <button
                type="button"
                onClick={returnToMenu}
                className="min-h-12 cursor-pointer rounded-xl bg-slate-800 px-6 font-semibold text-white active:bg-slate-600"
              >
                Menu
              </button>
            </>
          )}
        </div>

        <FinishLivePanel />

        <GarageModal
          isOpen={isGarageOpen}
          onClose={() => setIsGarageOpen(false)}
        />
      </section>
    );
  }

  return (
    <section
      aria-label="Výsledky závodu"
      className="p-safe absolute inset-0 flex flex-wrap items-center justify-center gap-5 overflow-y-auto bg-slate-950/45 portrait:flex-col"
    >
      <div className="receipt relative w-full max-w-sm bg-zinc-50 px-6 py-5 font-mono text-sm text-zinc-800">
        <h2 className="text-center text-base font-bold">Yo Mama's Broke</h2>
        <p className="text-center">Trať {trackName}</p>

        <ol className="mt-2 border-t border-dashed border-zinc-400 pt-2">
          {standings.map(({ id, totalMs }, i) => {
            const isP1 = id === localId;
            const isP2 = isTwoPlayers && id === SECOND_PLAYER_CAR_ID;
            const label = isOnline
              ? isP1
                ? `${racerName(id)} · Ty`
                : racerName(id)
              : isP1
                ? isTwoPlayers
                  ? `Hráč 1 · ${racerName(id)}`
                  : 'Ty'
                : isP2
                  ? `Hráč 2 · ${racerName(id)}`
                  : racerName(id);
            return (
              <li
                key={id}
                className={`flex justify-between gap-2 tabular-nums ${isP1 || isP2 ? 'font-bold' : ''}`}
              >
                <span className="truncate">
                  {i + 1}. {label}
                  {isOnline && postRaceReadyIds.includes(id) && (
                    <span className="ml-1 font-sans text-xs font-bold text-emerald-700">
                      ✓
                    </span>
                  )}
                </span>
                <span className="shrink-0">
                  {totalMs === null ? 'ještě jede' : formatTime(totalMs)}
                </span>
              </li>
            );
          })}
        </ol>

        {isTwoPlayers ? (
          <div className="mt-2 border-t border-dashed border-zinc-400 pt-2 tabular-nums">
            <p className="flex justify-between text-base font-bold">
              <span>Duel</span>
              <span>
                {p1Place < p2Place ? 'Vyhrál Hráč 1' : 'Vyhrál Hráč 2'}
              </span>
            </p>
            <p className="flex justify-between">
              <span>Hráč 1 ({p1Place}.)</span>
              <span>
                {lapTimesMs.length > 0
                  ? formatTime(Math.min(...lapTimesMs))
                  : '—'}
              </span>
            </p>
            <p className="flex justify-between">
              <span>Hráč 2 ({p2Place}.)</span>
              <span>
                {p2LapTimesMs.length > 0
                  ? formatTime(Math.min(...p2LapTimesMs))
                  : '—'}
              </span>
            </p>
          </div>
        ) : (
          <>
            <p className="mt-2 flex items-baseline justify-between border-t border-dashed border-zinc-400 pt-2 text-xl font-bold tabular-nums">
              <span>Celkem</span>
              <span>{p1Place}. místo</span>
            </p>
            <p className="flex justify-between tabular-nums">
              <span>Nejlepší kolo</span>
              <span>{formatTime(Math.min(...lapTimesMs))}</span>
            </p>
          </>
        )}

        <div className="mt-2 border-t border-dashed border-zinc-400 pt-2 tabular-nums">
          {isTwoPlayers ? (
            <>
              <p className="flex justify-between font-bold text-emerald-700">
                <span>Hráč 1</span>
                <span>
                  +{lastPayout} Kč ({money} Kč)
                </span>
              </p>
              <p className="flex justify-between font-bold text-sky-700">
                <span>Hráč 2</span>
                <span>
                  +{p2LastPayout} Kč ({p2Money} Kč)
                </span>
              </p>
            </>
          ) : (
            <>
              <p className="flex justify-between font-bold text-emerald-700">
                <span>Výhra</span>
                <span>+{lastPayout} Kč</span>
              </p>
              <p className="flex justify-between text-xs text-zinc-600">
                <span>Kasa celkem</span>
                <span>{money} Kč</span>
              </p>
            </>
          )}
          {standings.some(({ id }) => lastBotPayouts[id] !== undefined) && (
            <div className="mt-1.5 border-t border-dotted border-zinc-300 pt-1.5 text-[11px] text-zinc-600">
              <p className="font-bold text-zinc-700">Boti</p>
              {standings.map(({ id }) => {
                const payout = lastBotPayouts[id];
                if (payout === undefined) return null;
                const boughtText = formatBought(id);
                return (
                  <p key={id} className="flex justify-between gap-2">
                    <span className="truncate">{racerName(id)}</span>
                    <span className="shrink-0">
                      +{payout} Kč
                      {boughtText ? ` · 🛒 ${boughtText}` : ''}
                    </span>
                  </p>
                );
              })}
            </div>
          )}
        </div>

        {isNewRecord ? (
          <p className="stamp mx-auto mt-2 -mb-2 w-max rounded-md border-4 border-red-600/85 px-3 py-1 font-sans text-2xl font-black text-red-600/85 low:mb-1">
            Nový rekord
          </p>
        ) : (
          <>
            <p className="mt-2 flex justify-between tabular-nums">
              <span>Rekord na kolo</span>
              <span>{formatTime(bestLapMs ?? 0)}</span>
            </p>
            <p className="mt-2 text-center">Děkujeme, přijeďte zas.</p>
          </>
        )}
      </div>

      <div className="flex flex-col gap-3 portrait:flex-row">
        {isOnline ? (
          <>
            <button
              ref={againRef}
              type="button"
              onClick={() => onlineController.setPostRaceReady(!amPostReady)}
              className={`min-h-12 cursor-pointer rounded-xl px-6 font-bold ${
                amPostReady
                  ? 'bg-sky-400 text-slate-950 active:bg-sky-300'
                  : 'bg-emerald-500 text-slate-950 active:bg-emerald-400'
              }`}
            >
              {totalOnlineHumans <= 1
                ? 'Zpět do pokoje'
                : amPostReady
                  ? `✓ Potvrzeno · čekám (${postReadyCount}/${totalOnlineHumans})`
                  : `Potvrdit další kolo (${postReadyCount}/${totalOnlineHumans})`}
            </button>
            <button
              type="button"
              onClick={() => {
                if (amPostReady) onlineController.setPostRaceReady(false);
                setIsGarageOpen(true);
              }}
              className="min-h-12 cursor-pointer rounded-xl bg-amber-400 px-6 font-bold text-slate-950 active:bg-amber-300"
            >
              {garageLabel}
            </button>
            <button
              type="button"
              onClick={() => void onlineController.leaveRoom()}
              className="min-h-12 cursor-pointer rounded-xl bg-slate-800 px-6 font-semibold text-white active:bg-slate-600"
            >
              Opustit online
            </button>
          </>
        ) : (
          <>
            <button
              ref={againRef}
              type="button"
              onClick={startRace}
              className="min-h-12 cursor-pointer rounded-xl bg-emerald-500 px-6 font-bold text-slate-950 active:bg-emerald-400"
            >
              Jet znovu
            </button>
            <button
              type="button"
              onClick={() => setIsGarageOpen(true)}
              className="min-h-12 cursor-pointer rounded-xl bg-amber-400 px-6 font-bold text-slate-950 active:bg-amber-300"
            >
              {garageLabel}
            </button>
            <button
              type="button"
              onClick={returnToMenu}
              className="min-h-12 cursor-pointer rounded-xl bg-slate-800 px-6 font-semibold text-white active:bg-slate-600"
            >
              Menu
            </button>
          </>
        )}
      </div>

      <FinishLivePanel />

      <GarageModal
        isOpen={isGarageOpen}
        onClose={() => setIsGarageOpen(false)}
      />
    </section>
  );
}
