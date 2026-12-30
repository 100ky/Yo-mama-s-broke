import type { GameStoreState } from '../store/gameStore';
import type { SoundSketch } from './SoundSketch';

/** A bar of accompaniment: the bass note, then the other notes of the chord. */
const CHORDS = {
  C: ['c3', 'e4', 'g4'],
  G: ['g2', 'd4', 'f4'],
  F: ['f2', 'a3', 'c4'],
  Dm: ['d3', 'f4', 'a4'],
  Bm: ['b2', 'd4', 'f#4'],
  'C#': ['c#3', 'f4', 'g#4'],
  D: ['d3', 'f#4', 'a4'],
  'F#': ['f#2', 'a#3', 'c#4'],
} as const;

type Chord = keyof typeof CHORDS;

interface Tune {
  /** Steps of the melody in a bar. */
  steps: number;
  /** [s] */
  stepSeconds: number;
  /** One item per step, a dash where the last note goes on; bars are only for the eye. */
  melody: string;
  /** One chord per bar. */
  chords: readonly Chord[];
  /** Steps of the bar on which the drum and the wooden block sound. */
  drum: readonly number[];
  block: readonly number[];
}

const NOTES = ['c', 'c#', 'd', 'd#', 'e', 'f', 'f#', 'g', 'g#', 'a', 'a#', 'b'];

/** "a4" is 440 Hz. */
export function getPitch(note: string): number {
  const semitone = NOTES.indexOf(note.slice(0, -1));
  const octave = Number(note.slice(-1));
  if (semitone < 0 || Number.isNaN(octave)) {
    throw new Error(`"${note}" is not a note`);
  }
  return 440 * 2 ** (octave - 4 + (semitone - 9) / 12);
}

/** Old tunes that nobody owns any more, arranged for toy instruments. */
const TUNES = {
  /** Pop Goes the Weasel, the tune of every jack-in-the-box. */
  weasel: {
    steps: 6,
    stepSeconds: 0.18,
    melody: `
      c5 - c5 d5 - d5 | e5 g5 e5 c5 - - | c5 - c5 d5 - d5 | e5 - - c5 - -
      c5 - c5 d5 - d5 | e5 g5 e5 c5 - - | a5 - - d5 - f5  | e5 - - c5 - -
      c6 - c6 d6 - d6 | e6 g6 e6 c6 - - | c6 - c6 d6 - d6 | e6 - - c6 - -
      c6 - c6 d6 - d6 | e6 g6 e6 c6 - - | a5 - - d6 - f6  | e6 - - c6 - -`,
    chords: [
      ...(['C', 'C', 'G', 'C', 'C', 'C', 'G', 'C'] as const),
      ...(['C', 'C', 'G', 'C', 'C', 'C', 'G', 'C'] as const),
    ],
    drum: [0],
    block: [3],
  },
  /** Galop from Offenbach's Orpheus in the Underworld (1858). */
  galop: {
    steps: 4,
    stepSeconds: 0.18,
    melody: `
      c5 - - -    | d5 f5 e5 d5 | g5 - g5 -   | g5 a5 e5 f5
      d5 - d5 -   | d5 f5 e5 d5 | c5 c6 b5 a5 | g5 f5 e5 d5
      c5 - - -    | d5 f5 e5 d5 | g5 - g5 -   | g5 a5 e5 f5
      d5 - d5 -   | d5 f5 e5 d5 | c5 g5 d5 e5 | c5 - c5 -
      c6 - - -    | d6 f6 e6 d6 | g6 - g6 -   | g6 a6 e6 f6
      d6 - d6 -   | d6 f6 e6 d6 | c6 c6 b5 a5 | g5 f5 e5 d5
      c6 - - -    | d6 f6 e6 d6 | g6 - g6 -   | g6 a6 e6 f6
      d6 - d6 -   | d6 f6 e6 d6 | c6 g5 d6 e6 | c6 - c6 -`,
    chords: Array.from({ length: 2 }, () => [
      ...(['C', 'G', 'C', 'C', 'G', 'G', 'C', 'G'] as const),
      ...(['C', 'G', 'C', 'C', 'G', 'G', 'G', 'C'] as const),
    ]).flat(),
    drum: [0],
    block: [2],
  },
  /** Drunken Sailor, a sea shanty. */
  sailor: {
    steps: 8,
    stepSeconds: 0.13,
    melody: `
      a5 - a5 a5 a5 - a5 a5 | a5 - d5 - f5 - a5 -
      g5 - g5 g5 g5 - g5 g5 | g5 - c5 - e5 - g5 -
      a5 - a5 a5 a5 - a5 a5 | a5 - b5 - c6 - d6 -
      c6 - a5 - g5 - e5 -   | d5 - - - d5 - - -
      a5 - - - a5 - - -     | a5 - d5 - f5 - a5 -
      g5 - - - g5 - - -     | g5 - c5 - e5 - g5 -
      a5 - - - a5 - - -     | a5 - b5 - c6 - d6 -
      c6 - a5 - g5 - e5 -   | d5 - - - d5 - - -`,
    chords: [
      ...(['Dm', 'Dm', 'C', 'C', 'Dm', 'Dm', 'C', 'Dm'] as const),
      ...(['Dm', 'Dm', 'C', 'C', 'Dm', 'Dm', 'C', 'Dm'] as const),
    ],
    drum: [0, 4],
    block: [2, 6],
  },
  /** In the Hall of the Mountain King from Grieg's Peer Gynt (1875). */
  mountainKing: {
    steps: 4,
    stepSeconds: 0.165,
    melody: `
      b4 c#5 d5 e5 f#5 d5 f#5 -   | f5 c#5 f5 - e5 c5 e5 -
      b4 c#5 d5 e5 f#5 d5 f#5 b5  | a5 f#5 d5 f#5 a5 - - -
      f#5 g#5 a#5 b5 c#6 a#5 c#6 - | d6 a#5 d6 - c#6 a#5 c#6 -
      f#5 g#5 a#5 b5 c#6 a#5 c#6 - | d6 a#5 d6 - c#6 - - -
      b5 c#6 d6 e6 f#6 d6 f#6 -   | f6 c#6 f6 - e6 c6 e6 -
      b5 c#6 d6 e6 f#6 d6 f#6 b6  | a6 f#6 d6 f#6 b6 - - -`,
    chords: [
      ...(['Bm', 'Bm', 'C#', 'C', 'Bm', 'Bm', 'D', 'D'] as const),
      ...(['F#', 'F#', 'F#', 'F#', 'F#', 'F#', 'F#', 'F#'] as const),
      ...(['Bm', 'Bm', 'C#', 'C', 'Bm', 'Bm', 'D', 'Bm'] as const),
    ],
    drum: [0],
    block: [2],
  },
  /** Jaunty attic ragtime in C major, arranged for toy piano. */
  ragtime: {
    steps: 8,
    stepSeconds: 0.135,
    melody: `
      d5 e5 g5 e5 c6 - a5 - | g5 e5 c5 d5 e5 - g5 -
      a5 - g5 f5 e5 - d5 c5 | d5 e5 g5 a5 g5 - - -
      d5 e5 g5 e5 c6 - a5 - | g5 e5 c5 d5 e5 - g5 -
      f5 - a5 g5 f5 - d5 b4 | c5 - e5 g5 c6 - - -
      e6 - d6 c6 a5 - g5 -  | e5 g5 a5 c6 g5 - - -
      f5 a5 c6 a5 g5 - e5 - | d5 f5 a5 g5 d5 - - -
      e6 - d6 c6 a5 - g5 -  | e5 g5 a5 c6 e6 - - -
      d6 - c6 a5 g5 - b5 -  | c6 - g5 e5 c6 - - -`,
    chords: [
      ...(['C', 'C', 'F', 'G', 'C', 'C', 'G', 'C'] as const),
      ...(['C', 'C', 'F', 'G', 'C', 'C', 'G', 'C'] as const),
    ],
    drum: [0, 4],
    block: [2, 6],
  },
} satisfies Record<string, Tune>;

export type TuneName = keyof typeof TUNES;

export const TUNE_NAMES = Object.keys(TUNES) as TuneName[];

const MENU_TUNE: TuneName = 'weasel';
const TRACK_TUNES: Readonly<Record<string, TuneName>> = {
  snack: 'galop',
  aquarium: 'sailor',
  'living-room': 'mountainKing',
  attic: 'ragtime',
};

/** What plays at the moment; the countdown and the results have their own sounds. */
export function getTune({
  phase,
  countdown,
  track,
  isMusicOff,
}: Pick<
  GameStoreState,
  'phase' | 'countdown' | 'track' | 'isMusicOff'
>): TuneName | null {
  if (isMusicOff) return null;
  if (phase === 'menu' || phase === 'building') return MENU_TUNE;
  if (phase === 'racing' && countdown === 0) {
    return TRACK_TUNES[track.id] ?? null;
  }
  return null;
}

/** Steps of the melody: a note, or a dash. */
export function readMelody(name: TuneName): string[] {
  return TUNES[name].melody.split(/[\s|]+/).filter(Boolean);
}

/** Steps that the chords last; the melody must have as many. */
export function countSteps(name: TuneName): number {
  const { chords, steps } = TUNES[name];
  return chords.length * steps;
}

export function getTuneSeconds(name: TuneName): number {
  return countSteps(name) * TUNES[name].stepSeconds;
}

/** A tin toy piano over a plucked bass, a little drum and a wooden block. */
export function drawTune(sketch: SoundSketch, name: TuneName): void {
  const { chords, steps, stepSeconds, drum, block }: Tune = TUNES[name];
  readMelody(name).forEach((note, i) => {
    if (note === '-') return;
    const hz = getPitch(note);
    const at = i * stepSeconds;
    sketch.ring(at, hz, 0.5, 0.17);
    sketch.ring(at, hz * 2, 0.12, 0.09);
    sketch.ring(at, hz * 4.1, 0.05, 0.03);
  });
  chords.forEach((chord, bar) => {
    const start = bar * steps * stepSeconds;
    const [bass, ...others] = CHORDS[chord].map(getPitch);
    for (const step of drum) {
      const at = start + step * stepSeconds;
      sketch.ring(at, bass, 0.34, 0.12);
      // Little speakers only play the overtones of the bass
      sketch.ring(at, bass * 2, 0.2, 0.08);
      sketch.ring(at, bass * 3, 0.08, 0.04);
      sketch.ring(at, 120, 0.2, 0.03);
    }
    for (const step of block) {
      const at = start + step * stepSeconds;
      for (const hz of others) sketch.ring(at, hz, 0.13, 0.06);
      sketch.ring(at, 1150, 0.1, 0.012);
      sketch.hiss(at, 5200, 0.8, 0.035, 0.012);
    }
  });
}
