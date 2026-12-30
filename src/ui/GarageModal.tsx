import { useEffect, useState } from 'react';
import { PAINT_FINISHES } from '../sim/cosmetics';
import { PLAYER_CAR_ID, SECOND_PLAYER_CAR_ID } from '../sim/types';
import {
  DEFAULT_ECONOMY,
  getUpgradeCost,
  getWealthStatus,
  type UpgradeStat,
} from '../sim/upgrades';
import { useGameStore } from '../store/gameStore';

interface GarageModalProps {
  isOpen: boolean;
  onClose: () => void;
  isFairPlay?: boolean;
}

const UPGRADE_ITEMS: readonly {
  stat: UpgradeStat;
  name: string;
  desc: string;
  badge: string;
}[] = [
  {
    stat: 'sturdy',
    name: 'Šroubky & Drát',
    desc: 'Výztuhy, nárazníky a korunka — auto se méně rozpadá',
    badge: '🔩',
  },
  {
    stat: 'spring',
    name: 'Silnější pružina',
    desc: 'Výfuky, cívky a boostery — vyšší maximálka a odpich',
    badge: '⚙️',
  },
  {
    stat: 'wheels',
    name: 'Nová kolečka',
    desc: 'Boční lemy a zadní spoiler — lepší zatáčení a turbo',
    badge: '🛞',
  },
];

export function GarageModal({
  isOpen,
  onClose,
  isFairPlay = false,
}: GarageModalProps) {
  const playerCount = useGameStore((s) => s.playerCount);
  const online = useGameStore((s) => s.online);
  const isOnlineContext = useGameStore(
    (s) => s.online !== null || s.isOnlineLobbyOpen,
  );
  const isOnlineFairPlay =
    isFairPlay || (online !== null && !online.allowUpgrades);
  const money = useGameStore((s) => s.money);
  const upgrades = useGameStore((s) => s.upgrades);
  const p2Money = useGameStore((s) => s.p2Money);
  const p2Upgrades = useGameStore((s) => s.p2Upgrades);
  const racers = useGameStore((s) => s.racers);
  const botEconomies = useGameStore((s) => s.botEconomies);
  const buyUpgrade = useGameStore((s) => s.buyUpgrade);
  const paint = useGameStore((s) => s.paint);
  const p2Paint = useGameStore((s) => s.p2Paint);
  const unlockedPaints = useGameStore((s) => s.unlockedPaints);
  const stats = useGameStore((s) => s.stats);
  const selectOrBuyPaint = useGameStore((s) => s.selectOrBuyPaint);
  const resetProgress = useGameStore((s) => s.resetProgress);
  const exportSave = useGameStore((s) => s.exportSave);
  const importSave = useGameStore((s) => s.importSave);
  const [selectedPlayer, setSelectedPlayer] = useState<1 | 2>(1);
  const [isBackupOpen, setIsBackupOpen] = useState(false);
  const [backupCode, setBackupCode] = useState('');
  const [backupFeedback, setBackupFeedback] = useState<{
    kind: 'ok' | 'error';
    text: string;
  } | null>(null);

  const activePlayer: 1 | 2 =
    !isOnlineContext && playerCount === 2 ? selectedPlayer : 1;
  const activeMoney = activePlayer === 2 ? p2Money : money;
  const activeUpgrades = activePlayer === 2 ? p2Upgrades : upgrades;
  const activePaint = activePlayer === 2 ? p2Paint : paint;

  const p1Name = racers.find(({ id }) => id === PLAYER_CAR_ID)?.name ?? '1P';
  const p2Name =
    racers.find(({ id }) => id === SECOND_PLAYER_CAR_ID)?.name ?? '2P';
  const bots = racers.filter(({ bot }) => bot !== undefined);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.code === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown, { capture: true });
    return () => {
      window.removeEventListener('keydown', handleKeyDown, { capture: true });
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const status = getWealthStatus(activeUpgrades);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Dílna"
      className="pointer-events-auto fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/82 p-4"
    >
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-700 bg-slate-900 p-5 text-slate-100 shadow-2xl">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-white">Dílna</h2>
            <p className="text-sm font-semibold text-amber-300">
              {status.title}
            </p>
            <p className="text-xs text-slate-400">{status.note}</p>
          </div>
          <div className="rounded-xl border border-amber-400/40 bg-amber-500/15 px-3 py-1.5 text-right">
            <span className="block text-[10px] font-semibold tracking-wide text-amber-200 uppercase">
              {!isOnlineContext && playerCount === 2
                ? `Kasa · ${activePlayer}. hráč`
                : 'Kasa'}
            </span>
            <span className="font-sans text-lg font-black text-amber-300 tabular-nums">
              {activeMoney} Kč
            </span>
          </div>
        </div>

        {!isOnlineContext && playerCount === 2 && (
          <div className="mb-4 grid grid-cols-2 gap-2">
            <button
              type="button"
              aria-pressed={activePlayer === 1}
              onClick={() => setSelectedPlayer(1)}
              className={`min-h-11 cursor-pointer rounded-xl border px-3 py-2 text-left text-xs font-bold transition-colors ${
                activePlayer === 1
                  ? 'border-rose-400 bg-rose-500/20 text-white'
                  : 'border-slate-700 bg-slate-950/60 text-slate-300 hover:bg-slate-800'
              }`}
            >
              <span className="block truncate">1. hráč · {p1Name}</span>
              <span className="font-sans text-sm font-black text-amber-300 tabular-nums">
                {money} Kč
              </span>
            </button>
            <button
              type="button"
              aria-pressed={activePlayer === 2}
              onClick={() => setSelectedPlayer(2)}
              className={`min-h-11 cursor-pointer rounded-xl border px-3 py-2 text-left text-xs font-bold transition-colors ${
                activePlayer === 2
                  ? 'border-sky-400 bg-sky-500/20 text-white'
                  : 'border-slate-700 bg-slate-950/60 text-slate-300 hover:bg-slate-800'
              }`}
            >
              <span className="block truncate">2. hráč · {p2Name}</span>
              <span className="font-sans text-sm font-black text-amber-300 tabular-nums">
                {p2Money} Kč
              </span>
            </button>
          </div>
        )}

        {isOnlineFairPlay && (
          <p className="mb-3 rounded-xl border border-emerald-500/40 bg-emerald-950/50 px-3 py-2 text-xs text-emerald-100">
            Režim <strong>Férovka</strong>: všichni jedou se základním autem
            (0/0/0). Výkonnostní vylepšení fungují jen v režimu{' '}
            <strong>Vlastní dílna</strong> nebo offline — Lakovna funguje i
            tady.
          </p>
        )}

        <div className="flex flex-col gap-3">
          {UPGRADE_ITEMS.map(({ stat, name, desc, badge }) => {
            const level = activeUpgrades[stat];
            const cost = getUpgradeCost(level);
            const canAfford = cost !== null && activeMoney >= cost;
            const isLockedByFairPlay = isOnlineFairPlay && cost !== null;
            return (
              <div
                key={stat}
                className="flex items-center justify-between gap-3 rounded-xl border border-slate-700/80 bg-slate-950/60 p-3"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span
                    aria-hidden="true"
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-800 text-xl"
                  >
                    {badge}
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-white">{name}</p>
                    <p className="text-xs text-slate-400">{desc}</p>
                    <div className="mt-1.5 flex gap-1.5">
                      {[1, 2, 3, 4].map((pip) => (
                        <span
                          key={pip}
                          className={`h-2 w-6 rounded-full ${
                            pip <= level ? 'bg-emerald-400' : 'bg-slate-700'
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={isOnlineFairPlay || !canAfford}
                  onClick={() => buyUpgrade(stat, activePlayer)}
                  className={`min-h-11 min-w-24 shrink-0 rounded-xl px-3 font-sans text-sm font-bold tabular-nums transition-colors ${
                    cost === null
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : isLockedByFairPlay
                        ? 'cursor-not-allowed bg-slate-800 text-slate-400'
                        : canAfford
                          ? 'cursor-pointer bg-amber-400 text-slate-950 hover:bg-amber-300'
                          : 'cursor-not-allowed bg-slate-800 text-slate-500'
                  }`}
                >
                  {cost === null
                    ? 'MAX'
                    : isLockedByFairPlay
                      ? 'Férovka'
                      : `${cost} Kč`}
                </button>
              </div>
            );
          })}
        </div>

        <div className="mt-4 rounded-xl border border-slate-700/70 bg-slate-950/45 p-3">
          <div className="mb-2 flex flex-wrap items-baseline justify-between gap-1">
            <h3 className="text-[11px] font-bold tracking-wide text-slate-300 uppercase">
              Lakovna
            </h3>
            <span className="text-[11px] text-slate-400">
              Pro plechové a dřevěné hračky
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {PAINT_FINISHES.map((finish) => {
              const unlocked = unlockedPaints.includes(finish.id);
              const equipped = activePaint === finish.id;
              const canAfford = unlocked || activeMoney >= finish.cost;
              return (
                <button
                  key={finish.id}
                  type="button"
                  disabled={!canAfford}
                  aria-pressed={equipped}
                  onClick={() => selectOrBuyPaint(finish.id, activePlayer)}
                  className={`flex min-h-11 items-center gap-2 rounded-xl border px-2.5 py-2 text-left text-xs transition-colors ${
                    equipped
                      ? 'border-amber-400 bg-amber-500/20 text-white'
                      : unlocked
                        ? 'cursor-pointer border-slate-700 bg-slate-900 text-slate-200 hover:border-slate-500'
                        : canAfford
                          ? 'cursor-pointer border-slate-700 bg-slate-950/60 text-amber-200 hover:border-amber-400/70'
                          : 'cursor-not-allowed border-slate-800 bg-slate-950/40 text-slate-500'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className="h-5 w-5 shrink-0 rounded-full border border-white/30"
                    style={{ backgroundColor: finish.swatch }}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-bold">
                      {finish.name}
                    </span>
                    <span className="block font-sans text-[10px] tabular-nums opacity-85">
                      {equipped
                        ? 'Nasazeno'
                        : unlocked
                          ? 'Použít'
                          : `${finish.cost} Kč`}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {stats.races > 0 && (
          <p className="mt-3 rounded-xl border border-slate-700/60 bg-slate-950/40 px-3 py-2 text-center font-sans text-xs font-semibold text-slate-300 tabular-nums">
            Kariéra: Závodů {stats.races} · Výher {stats.wins} · Pohárů{' '}
            {stats.cupsWon}
          </p>
        )}

        {!isOnlineContext && bots.length > 0 && (
          <div className="mt-4 rounded-xl border border-slate-700/70 bg-slate-950/40 p-3">
            <h3 className="mb-2 text-[11px] font-bold tracking-wide text-slate-400 uppercase">
              Soupeři (boti nakupují sami)
            </h3>
            <div className="flex flex-col gap-1.5">
              {bots.map((bot) => {
                const eco = botEconomies[bot.id] ?? DEFAULT_ECONOMY;
                const botWealth = getWealthStatus(eco.upgrades);
                return (
                  <div
                    key={bot.id}
                    className="flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <span className="font-bold text-slate-200">
                        {bot.name}
                      </span>{' '}
                      <span className="text-slate-400">
                        · {botWealth.title}
                      </span>
                    </div>
                    <div className="flex shrink-0 items-center gap-2 font-sans tabular-nums">
                      <span className="text-slate-300">
                        🔩{eco.upgrades.sturdy} ⚙️{eco.upgrades.spring} 🛞
                        {eco.upgrades.wheels}
                      </span>
                      <span className="font-bold text-amber-300">
                        {eco.money} Kč
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {isBackupOpen && (
          <div className="mt-4 rounded-xl border border-slate-700/70 bg-slate-950/50 p-3">
            <h3 className="mb-2 text-[11px] font-bold tracking-wide text-slate-400 uppercase">
              Záloha uložení
            </h3>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                value={backupCode}
                onChange={(event) => {
                  setBackupCode(event.target.value);
                  setBackupFeedback(null);
                }}
                placeholder="Vlož kód zálohy..."
                aria-label="Kód zálohy"
                className="min-h-11 min-w-0 flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3 font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  const code = exportSave();
                  setBackupCode(code);
                  if (navigator.clipboard?.writeText) {
                    void navigator.clipboard.writeText(code).then(
                      () =>
                        setBackupFeedback({
                          kind: 'ok',
                          text: 'Kód zkopírován!',
                        }),
                      () =>
                        setBackupFeedback({
                          kind: 'ok',
                          text: 'Kód připraven k zkopírování.',
                        }),
                    );
                  } else {
                    setBackupFeedback({
                      kind: 'ok',
                      text: 'Kód připraven k zkopírování.',
                    });
                  }
                }}
                className="min-h-11 shrink-0 cursor-pointer rounded-xl border border-amber-400/40 bg-amber-500/15 px-3 text-xs font-bold text-amber-200 hover:bg-amber-500/25"
              >
                Zkopírovat kód
              </button>
              <button
                type="button"
                disabled={backupCode.trim().length === 0}
                onClick={() => {
                  const ok = importSave(backupCode);
                  setBackupFeedback(
                    ok
                      ? { kind: 'ok', text: 'Záloha načtena!' }
                      : { kind: 'error', text: 'Neplatný kód zálohy.' },
                  );
                }}
                className="min-h-11 shrink-0 cursor-pointer rounded-xl bg-sky-500 px-3 text-xs font-bold text-slate-950 hover:bg-sky-400 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500"
              >
                Načíst
              </button>
            </div>
            {backupFeedback && (
              <p
                className={`mt-2 text-xs font-semibold ${
                  backupFeedback.kind === 'ok'
                    ? 'text-emerald-300'
                    : 'text-rose-300'
                }`}
              >
                {backupFeedback.text}
              </p>
            )}
          </div>
        )}

        <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={resetProgress}
              className="min-h-11 cursor-pointer rounded-xl bg-slate-800 px-4 text-xs font-semibold text-slate-300 hover:bg-slate-700"
            >
              Začít na mizině
            </button>
            <button
              type="button"
              aria-expanded={isBackupOpen}
              onClick={() => setIsBackupOpen((open) => !open)}
              className="min-h-11 cursor-pointer rounded-xl border border-slate-700 bg-slate-800/80 px-4 text-xs font-semibold text-slate-200 hover:bg-slate-700"
            >
              Záloha
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-11 cursor-pointer rounded-xl bg-emerald-500 px-5 text-sm font-bold text-slate-950 hover:bg-emerald-400"
          >
            Hotovo
          </button>
        </div>
      </div>
    </div>
  );
}
