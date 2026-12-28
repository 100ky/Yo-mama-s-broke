import { afterEach, describe, expect, it, vi } from 'vitest';
import { lineUpRacers } from '../sim/racers';
import { LIVING_ROOM_TRACK } from '../sim/tracks';
import { Stage } from './Stage';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Stage', () => {
  it('scatters the pickups elsewhere every time', async () => {
    // Textures are painted on a canvas, which Node does not have
    const canvas = { getContext: () => null };
    vi.stubGlobal('document', { createElement: () => canvas });

    const scatter = async () => {
      const stage = new Stage(LIVING_ROOM_TRACK, lineUpRacers('tin-car'));
      await stage.init();
      const { pickups } = stage.session.getCurrentSnapshot();
      stage.dispose();
      return pickups.map(({ position }) => position);
    };
    expect(await scatter()).not.toEqual(await scatter());
  });
});
