/** Part of the canvas in CSS pixels; `y` goes up from the bottom, as in WebGL. */
export interface Viewport {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Divides the screen between two players. On a wide one they sit next to each
 * other, because two wide strips would stretch the picture at their ends. The
 * second player has the keys on the left side of the keyboard, so also the left
 * half. HudOverlay.tsx does the same with the `landscape` variant.
 */
export function splitScreen(
  width: number,
  height: number,
  [first, second]: readonly [Viewport, Viewport],
): void {
  if (width >= height) {
    const left = Math.floor(width / 2);
    Object.assign(second, { x: 0, y: 0, width: left, height });
    Object.assign(first, { x: left, y: 0, width: width - left, height });
  } else {
    const bottom = Math.floor(height / 2);
    Object.assign(second, { x: 0, y: 0, width, height: bottom });
    Object.assign(first, { x: 0, y: bottom, width, height: height - bottom });
  }
}
