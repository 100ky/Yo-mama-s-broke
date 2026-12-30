import { describe, expect, it } from 'vitest';
import { AQUARIUM_TRACK, SNACK_TRACK, TRACKS } from '../sim/tracks';
import { SOUNDS } from './toySounds';
import {
  countSteps,
  getPitch,
  getTune,
  getTuneSeconds,
  readMelody,
  TUNE_NAMES,
} from './tunes';

const ON = { isMusicOff: false };

describe('tunes', () => {
  it.each(TUNE_NAMES)('%s has a melody as long as its chords', (name) => {
    const melody = readMelody(name);
    for (const note of melody) {
      if (note !== '-') expect(getPitch(note)).toBeGreaterThan(200);
    }
    const seconds = getTuneSeconds(name);
    expect(seconds).toBeGreaterThan(9);
    expect(melody).toHaveLength(countSteps(name));
    expect(SOUNDS[name].seconds).toBe(seconds);
  });

  it('knows its notes', () => {
    expect(getPitch('a4')).toBe(440);
    expect(getPitch('c5')).toBeCloseTo(523.25, 1);
    expect(() => getPitch('h4')).toThrow();
  });

  it('plays another tune on every track, but not in the countdown', () => {
    const tunes = TRACKS.map((track) =>
      getTune({ ...ON, phase: 'racing', countdown: 0, track }),
    );
    expect(tunes).not.toContain(null);
    expect(new Set(tunes).size).toBe(TRACKS.length);
    const track = SNACK_TRACK;
    expect(getTune({ ...ON, phase: 'racing', countdown: 3, track })).toBeNull();
    expect(getTune({ ...ON, phase: 'paused', countdown: 0, track })).toBeNull();
    expect(
      getTune({ ...ON, phase: 'finished', countdown: 0, track }),
    ).toBeNull();
  });

  it('stays silent after the player has turned the music off', () => {
    const track = SNACK_TRACK;
    for (const phase of ['menu', 'racing'] as const) {
      const state = { phase, countdown: 0, track };
      expect(getTune({ ...state, isMusicOff: false })).not.toBeNull();
      expect(getTune({ ...state, isMusicOff: true })).toBeNull();
    }
  });

  it('keeps the tune of the menu when the player picks a track', () => {
    const [here, there] = [SNACK_TRACK, AQUARIUM_TRACK].map((track) =>
      getTune({ ...ON, phase: 'menu', countdown: 0, track }),
    );
    expect(here).not.toBeNull();
    expect(there).toBe(here);
  });
});
