import { describe, expect, it } from 'vitest';
import { getRaceFov } from './ChaseCamera';
import { splitScreen, type Viewport } from './splitScreen';

function split(width: number, height: number) {
  const views: [Viewport, Viewport] = [
    { x: 0, y: 0, width: 0, height: 0 },
    { x: 0, y: 0, width: 0, height: 0 },
  ];
  splitScreen(width, height, views);
  return views;
}

describe('splitScreen', () => {
  it('puts the second player to the left on a wide screen', () => {
    const [first, second] = split(1921, 1080);
    expect(second).toEqual({ x: 0, y: 0, width: 960, height: 1080 });
    expect(first).toEqual({ x: 960, y: 0, width: 961, height: 1080 });
  });

  it('puts the first player to the top on a tall screen', () => {
    const [first, second] = split(800, 1201);
    expect(second).toEqual({ x: 0, y: 0, width: 800, height: 600 });
    expect(first).toEqual({ x: 0, y: 600, width: 800, height: 601 });
  });

  it.each([
    [2560, 1440],
    [1920, 1080],
    [812, 375],
    [1024, 1366],
  ])('never stretches the picture on a display of %i x %i', (width, height) => {
    for (const view of split(width, height)) {
      const aspect = view.width / view.height;
      const halfHeight = Math.tan((getRaceFov(aspect) * Math.PI) / 360);
      const across = (2 * Math.atan(halfHeight * aspect) * 180) / Math.PI;
      expect(across).toBeGreaterThan(55);
      expect(across).toBeLessThan(95);
    }
  });
});
