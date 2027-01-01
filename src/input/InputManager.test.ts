import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type GamepadLike, readGamepadSlice } from './gamepad';
import { InputManager } from './InputManager';

function makePad(overrides?: {
  connected?: boolean;
  axes?: number[];
  buttons?: Record<number, { pressed?: boolean; value?: number }>;
}): GamepadLike {
  const buttons = Array.from({ length: 16 }, () => ({
    pressed: false,
    value: 0,
  }));
  for (const [index, state] of Object.entries(overrides?.buttons ?? {})) {
    const i = Number(index);
    buttons[i] = {
      pressed: state.pressed ?? (state.value ?? 0) > 0,
      value: state.value ?? (state.pressed ? 1 : 0),
    };
  }
  return {
    connected: overrides?.connected ?? true,
    axes: overrides?.axes ?? [0, 0],
    buttons,
  };
}

describe('readGamepadSlice', () => {
  it('returns null for disconnected or missing pads', () => {
    expect(readGamepadSlice(null)).toBeNull();
    expect(readGamepadSlice(makePad({ connected: false }))).toBeNull();
  });

  it('applies stick deadzone, D-pad override, triggers, and action buttons', () => {
    expect(readGamepadSlice(makePad({ axes: [0.1] }))?.steer).toBe(0);

    const analog = readGamepadSlice(
      makePad({
        axes: [0.59],
        buttons: {
          7: { value: 0.8 }, // RT gas
          5: { pressed: true }, // RB drift
          4: { pressed: true }, // LB item
          8: { pressed: true }, // Back/Select reset
        },
      }),
    );
    expect(analog?.steer).toBeCloseTo(0.5, 2);
    expect(analog?.throttle).toBeCloseTo(0.8, 2);
    expect(analog?.drift).toBe(true);
    expect(analog?.useItem).toBe(true);
    expect(analog?.reset).toBe(true);

    const dpad = readGamepadSlice(
      makePad({
        axes: [0.9],
        buttons: {
          14: { pressed: true }, // D-pad left overrides stick
          1: { pressed: true }, // B brake
        },
      }),
    );
    expect(dpad?.steer).toBe(-1);
    expect(dpad?.throttle).toBe(-1);
  });
});

describe('InputManager', () => {
  let pads: (GamepadLike | null)[];

  beforeEach(() => {
    pads = [];
    vi.stubGlobal('window', {
      addEventListener: () => {},
      removeEventListener: () => {},
    });
    vi.stubGlobal('navigator', {
      getGamepads: () => pads,
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('applies autoGas when idle and yields to brake', () => {
    const input = new InputManager();
    input.setAutoGas(true);

    expect(input.sampleCommand(1).throttle).toBe(1);
    input.setTouchAction('brake', true);
    expect(input.sampleCommand(2).throttle).toBe(-1);
    input.dispose();
  });

  it('maps two connected gamepads independently to P1 and P2', () => {
    pads = [
      makePad({
        axes: [-1],
        buttons: { 0: { pressed: true } }, // A gas
      }),
      makePad({
        axes: [1],
        buttons: { 6: { value: 1 }, 2: { pressed: true } }, // LT brake + X drift
      }),
    ];
    const input = new InputManager();
    const [p1, p2] = input.sampleCommands(10, 2);
    expect(p1).toMatchObject({ throttle: 1, steer: -1, drift: false });
    expect(p2).toMatchObject({ throttle: -1, steer: 1, drift: true });
    input.dispose();
  });

  it('applies analog tiltSteer to P1 only, clamps values, yields to digital steer, and clears on reset', () => {
    const input = new InputManager();
    input.setTiltSteer(0.45);
    expect(input.sampleCommand(1).steer).toBeCloseTo(0.45, 5);

    input.setTiltSteer(2);
    expect(input.sampleCommand(2).steer).toBe(1);

    input.setTiltSteer(-3);
    expect(input.sampleCommand(3).steer).toBe(-1);

    input.setTiltSteer(Number.NaN);
    expect(input.sampleCommand(4).steer).toBe(0);

    input.setTiltSteer(0.6);
    const [p1, p2] = input.sampleCommands(5, 2);
    expect(p1.steer).toBeCloseTo(0.6, 5);
    expect(p2.steer).toBe(0);

    input.setTouchAction('left', true);
    expect(input.sampleCommand(6).steer).toBe(-1);
    input.setTouchAction('left', false);

    input.reset();
    expect(input.sampleCommand(7).steer).toBe(0);
    input.dispose();
  });
});
