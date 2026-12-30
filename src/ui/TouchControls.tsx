import type { PointerEvent } from 'react';
import { useEffect, useRef } from 'react';
import type { InputManager, TouchAction } from '../input/InputManager';
import { useGameStore } from '../store/gameStore';

interface TouchControlsProps {
  inputManager: InputManager;
}

export function TouchControls({ inputManager }: TouchControlsProps) {
  const phase = useGameStore((s) => s.phase);
  const heldItem = useGameStore((s) => s.heldItem);
  const autoGas = useGameStore((s) => s.autoGas);
  const toggleAutoGas = useGameStore((s) => s.toggleAutoGas);
  const isShield = heldItem === 'shield';
  const hasItem = heldItem !== null && !isShield;
  const activePointers = useRef<Map<number, TouchAction>>(new Map());

  // Buttons that disappear under a finger never get their pointerup, so let go
  // of them here. Otherwise the car would start the next race on its own.
  useEffect(() => {
    if (phase === 'racing') return;
    for (const action of activePointers.current.values()) {
      inputManager.setTouchAction(action, false);
    }
    activePointers.current.clear();
  }, [phase, inputManager]);

  useEffect(() => {
    const isTouch = window.matchMedia('(pointer: coarse)').matches;
    inputManager.setAutoGas(phase === 'racing' && autoGas && isTouch);
    return () => inputManager.setAutoGas(false);
  }, [phase, autoGas, inputManager]);

  if (phase !== 'racing') return null;

  const bindAction = (action: TouchAction) => ({
    onPointerDown: (event: PointerEvent<HTMLButtonElement>) => {
      event.currentTarget.setPointerCapture(event.pointerId);
      activePointers.current.set(event.pointerId, action);
      inputManager.setTouchAction(action, true);
    },
    onPointerUp: (event: PointerEvent<HTMLButtonElement>) => {
      const prev = activePointers.current.get(event.pointerId);
      if (prev) {
        activePointers.current.delete(event.pointerId);
        inputManager.setTouchAction(prev, false);
      }
    },
    onPointerCancel: (event: PointerEvent<HTMLButtonElement>) => {
      const prev = activePointers.current.get(event.pointerId);
      if (prev) {
        activePointers.current.delete(event.pointerId);
        inputManager.setTouchAction(prev, false);
      }
    },
  });

  const baseButton =
    'flex h-14 w-14 select-none items-center justify-center rounded-2xl border border-white/20 bg-slate-900/80 text-sm font-bold text-white active:bg-sky-500/80';

  return (
    <div className="p-safe pointer-events-none absolute inset-x-0 bottom-0 hidden items-end justify-between pointer-coarse:flex">
      <div className="pointer-events-auto flex gap-3">
        <button type="button" className={baseButton} {...bindAction('left')}>
          ◀
        </button>
        <button type="button" className={baseButton} {...bindAction('right')}>
          ▶
        </button>
      </div>

      <div className="pointer-events-auto flex flex-col items-end gap-2">
        <button
          type="button"
          aria-pressed={autoGas}
          onClick={toggleAutoGas}
          className={`min-h-11 select-none rounded-xl border px-3 text-[11px] font-bold ${
            autoGas
              ? 'border-emerald-300 bg-emerald-500/85 text-slate-950'
              : 'border-white/20 bg-slate-900/80 text-slate-200'
          }`}
        >
          {autoGas ? 'AUTO PLYN: ZAP' : 'AUTO PLYN'}
        </button>

        <div className="flex gap-3">
          <button
            type="button"
            className={`${baseButton} text-[11px] ${
              isShield
                ? 'border-sky-300 bg-sky-500/75 text-slate-950'
                : hasItem
                  ? 'border-amber-300 bg-amber-500/80 text-slate-950'
                  : 'border-white/15 opacity-55'
            }`}
            {...bindAction('item')}
          >
            {isShield ? 'ZAHODIT' : 'ZBRAŇ'}
          </button>
          <button
            type="button"
            className={`${baseButton} border-amber-400/40 text-xs`}
            {...bindAction('drift')}
          >
            DRIFT
          </button>
          <button
            type="button"
            className={`${baseButton} border-rose-400/40 text-xs`}
            {...bindAction('brake')}
          >
            BRZ
          </button>
          <button
            type="button"
            className={`${baseButton} text-xs ${
              autoGas
                ? 'border-emerald-300 bg-emerald-600/75 text-white'
                : 'border-emerald-400/40'
            }`}
            {...bindAction('gas')}
          >
            {autoGas ? 'AUTO' : 'PLYN'}
          </button>
        </div>
      </div>
    </div>
  );
}
