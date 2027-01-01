import type { PointerEvent } from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { InputManager, TouchAction } from '../input/InputManager';
import {
  computeTiltAngleDeg,
  getScreenOrientationAngle,
  getTiltPermissionState,
  mapTiltAngleToSteer,
  requestTiltPermission,
  smoothTiltSteer,
  type TiltPermissionState,
} from '../input/tiltSteering';
import { useGameStore } from '../store/gameStore';
import { isCoarsePointer } from './mobileFullscreen';

interface TouchControlsProps {
  inputManager: InputManager;
}

export function TouchControls({ inputManager }: TouchControlsProps) {
  const phase = useGameStore((s) => s.phase);
  const heldItem = useGameStore((s) => s.heldItem);
  const isWrongWay = useGameStore((s) => s.isWrongWay);
  const autoGas = useGameStore((s) => s.autoGas);
  const touchSteerMode = useGameStore((s) => s.touchSteerMode);
  const setTouchSteerMode = useGameStore((s) => s.setTouchSteerMode);

  const isShield = heldItem === 'shield';
  const hasItem = heldItem !== null && !isShield;

  const activePointers = useRef<Map<number, TouchAction>>(new Map());
  const steerPointerId = useRef<number | null>(null);
  const steerSideRef = useRef<'left' | 'right' | null>(null);
  const leftPadRef = useRef<HTMLDivElement | null>(null);
  const rightPadRef = useRef<HTMLDivElement | null>(null);
  const smoothedTiltRef = useRef(0);
  const tiltDotRef = useRef<HTMLSpanElement | null>(null);
  const [permissionState, setPermissionState] = useState<TiltPermissionState>(
    () => getTiltPermissionState(),
  );

  const updateSteerPadVisual = useCallback((side: 'left' | 'right' | null) => {
    if (leftPadRef.current) {
      leftPadRef.current.dataset.active = side === 'left' ? 'true' : 'false';
    }
    if (rightPadRef.current) {
      rightPadRef.current.dataset.active = side === 'right' ? 'true' : 'false';
    }
  }, []);

  const clearSteerPad = useCallback(() => {
    steerPointerId.current = null;
    if (steerSideRef.current !== null) {
      steerSideRef.current = null;
      inputManager.setTouchAction('left', false);
      inputManager.setTouchAction('right', false);
    }
    updateSteerPadVisual(null);
  }, [inputManager, updateSteerPadVisual]);

  // Buttons that disappear under a finger never get their pointerup, so let go
  // of them here. Otherwise the car would start the next race on its own.
  useEffect(() => {
    if (phase === 'racing') return;
    for (const action of activePointers.current.values()) {
      inputManager.setTouchAction(action, false);
    }
    activePointers.current.clear();
    clearSteerPad();
  }, [phase, inputManager, clearSteerPad]);

  useEffect(() => {
    return () => {
      for (const action of activePointers.current.values()) {
        inputManager.setTouchAction(action, false);
      }
      activePointers.current.clear();
      clearSteerPad();
    };
  }, [inputManager, clearSteerPad]);

  useEffect(() => {
    if (touchSteerMode !== 'buttons') {
      clearSteerPad();
    }
  }, [touchSteerMode, clearSteerPad]);

  useEffect(() => {
    inputManager.setAutoGas(phase === 'racing' && autoGas && isCoarsePointer());
    return () => inputManager.setAutoGas(false);
  }, [phase, autoGas, inputManager]);

  useEffect(() => {
    if (phase === 'racing' && touchSteerMode === 'tilt') {
      const nextPermission = getTiltPermissionState();
      setPermissionState((prev) =>
        prev === nextPermission ? prev : nextPermission,
      );
    }
  }, [phase, touchSteerMode]);

  useEffect(() => {
    if (
      phase !== 'racing' ||
      touchSteerMode !== 'tilt' ||
      !isCoarsePointer() ||
      permissionState !== 'granted'
    ) {
      smoothedTiltRef.current = 0;
      inputManager.setTiltSteer(0);
      if (tiltDotRef.current) {
        tiltDotRef.current.style.transform = 'translateX(0px)';
      }
      return;
    }

    const handleOrientation = (event: DeviceOrientationEvent) => {
      const angleDeg = computeTiltAngleDeg(
        event.beta,
        event.gamma,
        getScreenOrientationAngle(),
      );
      if (angleDeg === null) return;
      const raw = mapTiltAngleToSteer(angleDeg);
      const smoothed = smoothTiltSteer(smoothedTiltRef.current, raw);
      smoothedTiltRef.current = smoothed;
      inputManager.setTiltSteer(smoothed);
      if (tiltDotRef.current) {
        tiltDotRef.current.style.transform = `translateX(${(smoothed * 52).toFixed(1)}px)`;
      }
    };

    window.addEventListener('deviceorientation', handleOrientation);
    return () => {
      window.removeEventListener('deviceorientation', handleOrientation);
      smoothedTiltRef.current = 0;
      inputManager.setTiltSteer(0);
      if (tiltDotRef.current) {
        tiltDotRef.current.style.transform = 'translateX(0px)';
      }
    };
  }, [phase, touchSteerMode, inputManager, permissionState]);

  if (phase !== 'racing') return null;

  const releaseActionPointer = (pointerId: number) => {
    const prev = activePointers.current.get(pointerId);
    if (prev) {
      activePointers.current.delete(pointerId);
      inputManager.setTouchAction(prev, false);
    }
  };

  const bindAction = (action: TouchAction) => ({
    onPointerDown: (event: PointerEvent<HTMLButtonElement>) => {
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
      activePointers.current.set(event.pointerId, action);
      inputManager.setTouchAction(action, true);
    },
    onPointerUp: (event: PointerEvent<HTMLButtonElement>) => {
      releaseActionPointer(event.pointerId);
    },
    onPointerCancel: (event: PointerEvent<HTMLButtonElement>) => {
      releaseActionPointer(event.pointerId);
    },
    onLostPointerCapture: (event: PointerEvent<HTMLButtonElement>) => {
      releaseActionPointer(event.pointerId);
    },
  });

  const applySteerFromPointer = (element: HTMLDivElement, clientX: number) => {
    const rect = element.getBoundingClientRect();
    const nextSide: 'left' | 'right' =
      clientX < rect.left + rect.width / 2 ? 'left' : 'right';
    if (steerSideRef.current === nextSide) return;
    steerSideRef.current = nextSide;
    inputManager.setTouchAction('left', nextSide === 'left');
    inputManager.setTouchAction('right', nextSide === 'right');
    updateSteerPadVisual(nextSide);
  };

  const handleRequestTilt = async () => {
    const result = await requestTiltPermission();
    setPermissionState(result);
    if (result === 'denied' || result === 'unsupported') {
      setTouchSteerMode('buttons');
    }
  };

  const itemButtonClass = isShield
    ? 'border-sky-300 bg-sky-500/80 text-slate-950 active:bg-sky-400'
    : hasItem
      ? 'border-amber-300 bg-amber-500/85 text-slate-950 active:bg-amber-400'
      : 'border-white/15 bg-slate-900/70 text-slate-300 opacity-55';

  return (
    <div className="touch-pad-safe pointer-events-none absolute inset-x-0 bottom-0 hidden items-end justify-between select-none pointer-coarse:flex">
      <div className="pointer-events-none absolute inset-x-0 bottom-[calc(max(1.25rem,env(safe-area-inset-bottom))+5.1rem)] flex justify-center">
        <button
          type="button"
          className={`pointer-events-auto min-h-10 touch-none rounded-2xl border px-3.5 text-xs font-bold select-none ${
            isWrongWay
              ? 'animate-pulse border-amber-300 bg-rose-600/90 text-white active:bg-rose-500'
              : 'border-white/20 bg-slate-900/55 text-slate-200/80 active:bg-slate-700/90 active:text-white'
          }`}
          {...bindAction('reset')}
        >
          ↺ SROVNAT
        </button>
      </div>
      {touchSteerMode === 'tilt' ? (
        <>
          <div className="pointer-events-auto flex flex-col items-start gap-2.5">
            <button
              type="button"
              className="flex h-13 w-20 touch-none items-center justify-center rounded-2xl border border-rose-400/50 bg-slate-900/80 text-xs font-bold text-rose-100 select-none active:bg-rose-500/85"
              {...bindAction('brake')}
            >
              BRZDA
            </button>
            <button
              type="button"
              className="flex h-16 w-24 touch-none items-center justify-center rounded-2xl border border-amber-400/60 bg-slate-900/85 text-sm font-black text-amber-100 select-none active:bg-amber-500/90 active:text-slate-950"
              {...bindAction('drift')}
            >
              DRIFT
            </button>
          </div>

          <div className="pointer-events-none absolute inset-x-0 bottom-[calc(max(1.25rem,env(safe-area-inset-bottom))+3.6rem)] flex flex-col items-center gap-1.5">
            {permissionState === 'prompt' ? (
              <button
                type="button"
                onClick={() => void handleRequestTilt()}
                className="pointer-events-auto min-h-12 touch-none rounded-2xl border border-sky-300/70 bg-slate-900/90 px-4 text-xs font-bold text-sky-100 active:bg-sky-500/85 active:text-slate-950"
              >
                📱 Povolit naklánění
              </button>
            ) : permissionState === 'denied' ||
              permissionState === 'unsupported' ? (
              <button
                type="button"
                onClick={() => setTouchSteerMode('buttons')}
                className="pointer-events-auto min-h-12 touch-none rounded-2xl border border-amber-300/70 bg-slate-900/90 px-4 text-xs font-bold text-amber-100 active:bg-amber-500/85 active:text-slate-950"
              >
                Senzor nedostupný · Přepnout na tlačítka
              </button>
            ) : (
              <div
                aria-hidden="true"
                className="relative flex h-3 w-32 items-center justify-center rounded-full border border-white/20 bg-slate-900/80"
              >
                <span className="h-2 w-px bg-white/35" />
                <span
                  ref={tiltDotRef}
                  className="absolute h-2.5 w-2.5 rounded-full bg-sky-400"
                  style={{ transform: 'translateX(0px)' }}
                />
              </div>
            )}
          </div>

          <div className="pointer-events-auto flex flex-col items-end gap-2.5">
            <button
              type="button"
              className={`flex h-13 w-24 touch-none items-center justify-center rounded-2xl border text-xs font-bold select-none ${itemButtonClass}`}
              {...bindAction('item')}
            >
              {isShield ? 'ZAHODIT' : 'ZBRAŇ'}
            </button>
            <button
              type="button"
              className="flex h-20 w-28 touch-none items-center justify-center rounded-3xl border-2 border-emerald-300/80 bg-emerald-600/85 text-base font-black tracking-wide text-white select-none active:scale-95 active:bg-emerald-400 active:text-slate-950"
              {...bindAction('gas')}
            >
              {autoGas ? 'AUTO' : 'PLYN'}
            </button>
          </div>
        </>
      ) : (
        <>
          <div
            role="application"
            aria-label="Zatáčení vlevo a vpravo"
            className="pointer-events-auto flex h-18 w-40 touch-none overflow-hidden rounded-2xl border border-white/25 bg-slate-900/80 select-none"
            onPointerDown={(event) => {
              event.preventDefault();
              event.currentTarget.setPointerCapture(event.pointerId);
              steerPointerId.current = event.pointerId;
              applySteerFromPointer(event.currentTarget, event.clientX);
            }}
            onPointerMove={(event) => {
              if (steerPointerId.current !== event.pointerId) return;
              applySteerFromPointer(event.currentTarget, event.clientX);
            }}
            onPointerUp={(event) => {
              if (steerPointerId.current === event.pointerId) clearSteerPad();
            }}
            onPointerCancel={(event) => {
              if (steerPointerId.current === event.pointerId) clearSteerPad();
            }}
            onLostPointerCapture={(event) => {
              if (steerPointerId.current === event.pointerId) clearSteerPad();
            }}
          >
            <div
              ref={leftPadRef}
              data-active="false"
              className="flex flex-1 items-center justify-center border-r border-white/15 text-xl font-black text-white/90 data-[active=true]:bg-sky-500/80"
            >
              ◀
            </div>
            <div
              ref={rightPadRef}
              data-active="false"
              className="flex flex-1 items-center justify-center text-xl font-black text-white/90 data-[active=true]:bg-sky-500/80"
            >
              ▶
            </div>
          </div>

          <div className="pointer-events-auto flex flex-col items-end gap-2.5">
            <div className="flex gap-2.5">
              <button
                type="button"
                className={`flex h-13 w-18 touch-none items-center justify-center rounded-2xl border text-[11px] font-bold select-none ${itemButtonClass}`}
                {...bindAction('item')}
              >
                {isShield ? 'ZAHODIT' : 'ZBRAŇ'}
              </button>
              <button
                type="button"
                className="flex h-13 w-18 touch-none items-center justify-center rounded-2xl border border-amber-400/60 bg-slate-900/85 text-xs font-black text-amber-100 select-none active:bg-amber-500/90 active:text-slate-950"
                {...bindAction('drift')}
              >
                DRIFT
              </button>
            </div>
            <div className="flex gap-2.5">
              <button
                type="button"
                className="flex h-16 w-18 touch-none items-center justify-center rounded-2xl border border-rose-400/50 bg-slate-900/80 text-xs font-bold text-rose-100 select-none active:bg-rose-500/85"
                {...bindAction('brake')}
              >
                BRZDA
              </button>
              <button
                type="button"
                className="flex h-16 w-22 touch-none items-center justify-center rounded-2xl border-2 border-emerald-300/80 bg-emerald-600/85 text-sm font-black text-white select-none active:scale-95 active:bg-emerald-400 active:text-slate-950"
                {...bindAction('gas')}
              >
                {autoGas ? 'AUTO' : 'PLYN'}
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
