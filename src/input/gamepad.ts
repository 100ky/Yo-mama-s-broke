export interface GamepadSlice {
  throttle: number;
  steer: number;
  drift: boolean;
  useItem: boolean;
  reset: boolean;
}

export interface GamepadLike {
  connected: boolean;
  axes: readonly number[];
  buttons: readonly { pressed: boolean; value: number }[];
}

const STICK_DEADZONE = 0.18;
const TRIGGER_DEADZONE = 0.1;

function applyStickDeadzone(raw: number): number {
  const abs = Math.abs(raw);
  if (abs <= STICK_DEADZONE) return 0;
  return (
    Math.sign(raw) * Math.min(1, (abs - STICK_DEADZONE) / (1 - STICK_DEADZONE))
  );
}

function triggerValue(button: { value: number } | undefined): number {
  if (!button || button.value <= TRIGGER_DEADZONE) return 0;
  return Math.min(1, button.value);
}

/** Reads a standard-mapping gamepad into normalized driving controls. */
export function readGamepadSlice(
  pad: GamepadLike | null | undefined,
): GamepadSlice | null {
  if (!pad?.connected) return null;

  const { axes, buttons } = pad;
  let steer = applyStickDeadzone(axes[0] ?? 0);
  const dpadLeft = Boolean(buttons[14]?.pressed);
  const dpadRight = Boolean(buttons[15]?.pressed);
  if (dpadLeft || dpadRight) {
    steer = (dpadRight ? 1 : 0) - (dpadLeft ? 1 : 0);
  }

  const gas = Math.max(
    triggerValue(buttons[7]),
    buttons[0]?.pressed ? 1 : 0,
    buttons[12]?.pressed ? 1 : 0,
  );
  const brake = Math.max(
    triggerValue(buttons[6]),
    buttons[1]?.pressed ? 1 : 0,
    buttons[13]?.pressed ? 1 : 0,
  );
  const throttle = Math.max(-1, Math.min(1, gas - brake));
  const drift = Boolean(buttons[5]?.pressed || buttons[2]?.pressed);
  const useItem = Boolean(buttons[4]?.pressed || buttons[3]?.pressed);
  const reset = Boolean(buttons[8]?.pressed || buttons[10]?.pressed);

  return { throttle, steer, drift, useItem, reset };
}

/** Returns currently connected gamepads in slot order, or [] when unsupported. */
export function getConnectedGamepads(): GamepadLike[] {
  if (typeof navigator === 'undefined' || !navigator.getGamepads) return [];
  try {
    const pads = navigator.getGamepads();
    const connected: GamepadLike[] = [];
    for (const pad of pads) {
      if (pad?.connected) connected.push(pad);
    }
    return connected;
  } catch {
    return [];
  }
}
