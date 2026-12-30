import { describe, expect, it } from 'vitest';
import { AdaptiveQuality } from './AdaptiveQuality';

/** Plays on a display with this refresh rate [Hz], which a fast GPU waits for. */
function createPlayer(quality: AdaptiveQuality, hz: number) {
  let nowMs = 0;
  return (seconds: number, getDrawMs: () => number) => {
    const endMs = nowMs + seconds * 1000;
    let changes = 0;
    let slowMs = 0;
    while (nowMs < endMs) {
      const frameMs = Math.max(1000 / hz, getDrawMs());
      nowMs += frameMs;
      if (frameMs > 20) slowMs += frameMs;
      if (quality.addFrame(frameMs, nowMs)) changes += 1;
    }
    return { changes, slowMs };
  };
}

describe('AdaptiveQuality', () => {
  it.each([60, 75, 144, 240])(
    'gets sharp again after a hiccup on a %i Hz display',
    (hz) => {
      const quality = new AdaptiveQuality(2, false);
      const play = createPlayer(quality, hz);
      expect(play(10, () => 4).changes).toBe(0);
      play(3, () => 38);
      expect(quality.dpr).toBeLessThan(1.5);
      play(20, () => 4);
      expect(quality).toMatchObject({ dpr: 2, tier: 0 });
    },
  );

  it('does not mind single hiccups', () => {
    const quality = new AdaptiveQuality(2, false);
    const play = createPlayer(quality, 240);
    play(10, () => 4);
    for (let i = 0; i < 5; i += 1) {
      expect(quality.addFrame(190, 10_500 + i * 1000)).toBe(false);
      play(1, () => 4);
    }
    expect(quality).toMatchObject({ dpr: 2, tier: 0 });
  });

  it('gives up shadows rather than sharpness', () => {
    const quality = new AdaptiveQuality(1, false);
    const drawMs = () => [16, 10, 4][quality.tier] + 14 * quality.dpr ** 2;
    createPlayer(quality, 60)(8, drawMs);
    expect(quality.tier).toBe(1);
    expect(quality.dpr).toBeGreaterThan(0.8);
  });

  // Zooming the page out makes the pixel ratio of the display smaller
  it.each([0.5, 1, 1.5])(
    'gets everything back after a long slowdown with a pixel ratio of %d',
    (maxDpr) => {
      const quality = new AdaptiveQuality(maxDpr, false);
      const play = createPlayer(quality, 60);
      play(20, () => 60);
      expect(quality).toMatchObject({ dpr: Math.min(maxDpr, 0.6), tier: 2 });
      play(40, () => 4);
      expect(quality).toMatchObject({ dpr: maxDpr, tier: 0 });
    },
  );

  it('hardly ever tries what turned out to be too much for the GPU', () => {
    const quality = new AdaptiveQuality(2, false);
    const play = createPlayer(quality, 60);
    const drawMs = () => 1 + 7 * quality.dpr ** 2;
    play(10, drawMs);
    const { changes, slowMs } = play(600, drawMs);
    expect(quality.dpr).toBe(1.5);
    expect(changes).toBeLessThan(6);
    expect(slowMs).toBeLessThan(5000);
  });

  it('takes shadows back when they make the game slow', () => {
    const quality = new AdaptiveQuality(1, false);
    const play = createPlayer(quality, 60);
    play(20, () => 60);
    expect(quality.hasShadows).toBe(false);
    // Not slow enough to give the shadows up, if they were there all the time
    const { slowMs } = play(120, () => (quality.hasShadows ? 26 : 12));
    expect(quality.hasShadows).toBe(false);
    expect(slowMs).toBeLessThan(5000);
  });

  it('stays low on a software GPU', () => {
    const quality = new AdaptiveQuality(2, true);
    expect(createPlayer(quality, 60)(60, () => 4).changes).toBe(0);
    expect(quality).toMatchObject({ dpr: 0.7, tier: 2 });
  });

  it('waits until the game has warmed up', () => {
    const quality = new AdaptiveQuality(2, false);
    const play = createPlayer(quality, 60);
    quality.warmUp(0);
    expect(play(1.4, () => 60).changes).toBe(0);
    expect(play(1, () => 60).changes).toBe(1);
  });

  it('follows the window to another monitor only in full quality', () => {
    const quality = new AdaptiveQuality(1, false);
    quality.setMaxDpr(2);
    expect(quality.dpr).toBe(2);
    createPlayer(quality, 60)(3, () => 38);
    const { dpr } = quality;
    expect(dpr).toBeLessThan(2);
    quality.setMaxDpr(1.75);
    expect(quality.dpr).toBe(dpr);
    quality.setMaxDpr(0.9);
    expect(quality.dpr).toBe(0.9);
  });
});
