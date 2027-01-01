import type { InputCommand } from '../sim/types';
import {
  type GamepadSlice,
  getConnectedGamepads,
  readGamepadSlice,
} from './gamepad';
import {
  CONTROL_ACTIONS,
  DEFAULT_KEY_BINDINGS,
  type KeyBindings,
  type PlayerKeyBindings,
} from './keyBindings';

export type TouchAction =
  'left' | 'right' | 'gas' | 'brake' | 'drift' | 'item' | 'reset';

export class InputManager {
  private readonly keys = new Set<string>();
  private readonly touch = new Set<TouchAction>();
  private readonly boundKeys = new Set<string>();
  private bindings: PlayerKeyBindings = DEFAULT_KEY_BINDINGS;
  private autoGas = false;
  private tiltSteer = 0;
  private readonly handleKeyDown: (event: KeyboardEvent) => void;
  private readonly handleKeyUp: (event: KeyboardEvent) => void;
  private readonly handleBlur: () => void;

  constructor() {
    this.rebuildBoundKeys();

    this.handleKeyDown = (event: KeyboardEvent) => {
      // Arrows also pick the track in the menu
      const isInteractive =
        event.target instanceof HTMLInputElement ||
        event.target instanceof HTMLButtonElement;
      if (
        !isInteractive &&
        (this.boundKeys.has(event.code) ||
          event.code.startsWith('Arrow') ||
          event.code === 'Space')
      ) {
        event.preventDefault();
      }
      this.keys.add(event.code);
    };

    this.handleKeyUp = (event: KeyboardEvent) => {
      this.keys.delete(event.code);
    };

    this.handleBlur = () => {
      this.reset();
    };

    window.addEventListener('keydown', this.handleKeyDown, { passive: false });
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
  }

  setBindings(bindings: PlayerKeyBindings): void {
    if (this.bindings === bindings) return;
    this.bindings = bindings;
    this.rebuildBoundKeys();
  }

  private rebuildBoundKeys(): void {
    this.boundKeys.clear();
    for (const player of this.bindings) {
      for (const { action } of CONTROL_ACTIONS) {
        this.boundKeys.add(player[action]);
      }
    }
  }

  setTouchAction(action: TouchAction, active: boolean): void {
    if (active) {
      this.touch.add(action);
    } else {
      this.touch.delete(action);
    }
  }

  setAutoGas(active: boolean): void {
    this.autoGas = active;
  }

  setTiltSteer(steer: number): void {
    this.tiltSteer = Number.isFinite(steer)
      ? Math.max(-1, Math.min(1, steer))
      : 0;
  }

  sampleCommand(
    tick: number,
    bindings: KeyBindings = this.bindings[0],
    includeTouch = true,
    gamepad?: GamepadSlice | null,
  ): InputCommand {
    const brake =
      this.keys.has(bindings.brake) ||
      (includeTouch && this.touch.has('brake'));
    const gas =
      this.keys.has(bindings.gas) ||
      (includeTouch && (this.touch.has('gas') || (this.autoGas && !brake)));
    const left =
      this.keys.has(bindings.left) || (includeTouch && this.touch.has('left'));
    const right =
      this.keys.has(bindings.right) ||
      (includeTouch && this.touch.has('right'));
    const drift =
      this.keys.has(bindings.drift) ||
      (includeTouch && this.touch.has('drift')) ||
      Boolean(gamepad?.drift);
    const useItem =
      this.keys.has(bindings.item) ||
      (includeTouch && this.touch.has('item')) ||
      Boolean(gamepad?.useItem);
    const reset =
      this.keys.has(bindings.reset) ||
      (includeTouch && this.touch.has('reset')) ||
      Boolean(gamepad?.reset);

    const kbThrottle = (gas ? 1 : 0) - (brake ? 1 : 0);
    const digitalSteer = (right ? 1 : 0) - (left ? 1 : 0);
    const steer =
      digitalSteer !== 0
        ? digitalSteer
        : includeTouch && this.tiltSteer !== 0
          ? this.tiltSteer
          : (gamepad?.steer ?? 0);

    return {
      tick,
      throttle: kbThrottle !== 0 ? kbThrottle : (gamepad?.throttle ?? 0),
      steer,
      drift,
      useItem,
      reset,
    };
  }

  sampleCommands(tick: number, playerCount: 1 | 2): readonly InputCommand[] {
    const pads = getConnectedGamepads();
    if (playerCount === 1) {
      return [
        this.sampleCommand(
          tick,
          this.bindings[0],
          true,
          readGamepadSlice(pads[0]),
        ),
      ];
    }
    return [
      this.sampleCommand(
        tick,
        this.bindings[0],
        true,
        readGamepadSlice(pads[0]),
      ),
      this.sampleCommand(
        tick,
        this.bindings[1],
        false,
        readGamepadSlice(pads[1]),
      ),
    ];
  }

  reset(): void {
    this.keys.clear();
    this.touch.clear();
    this.tiltSteer = 0;
  }

  dispose(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    this.reset();
  }
}
