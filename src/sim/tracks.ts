import type { TrackDefinition } from './track';

/** One lap around the floor of the living room, kitchen and hallway. */
export const LIVING_ROOM_TRACK: TrackDefinition = {
  id: 'living-room',
  name: 'Obývák',
  note: 'Okruh obývákem, kuchyní i předsíní',
  laps: 3,
  roadHalfWidth: 5.5,
  corners: [
    { x: -66, z: 48, radius: 20 },
    { x: -76, z: 2, radius: 15 },
    { x: -40, z: -4, radius: 11 },
    { x: -46, z: -50, radius: 14 },
    { x: 6, z: -52, radius: 12 },
    { x: 6, z: 2, radius: 7.5 },
    { x: 21.5, z: 2, radius: 7.5 },
    { x: 24, z: -52, radius: 12 },
    { x: 152, z: -46, radius: 18 },
    { x: 152, z: 12, radius: 15 },
    { x: 96, z: 12, radius: 14 },
    { x: 96, z: 48, radius: 16 },
    { x: 68, z: 48 },
  ],
  obstacles: [
    {
      x: 156.1,
      z: -20,
      halfWidth: 1.3,
      halfDepth: 1.15,
      height: 2.4,
      kind: 'shoe-box',
    },
    {
      x: 147.9,
      z: -4,
      halfWidth: 1.3,
      halfDepth: 1.15,
      height: 2.4,
      kind: 'shoe-box',
    },
    {
      x: 126,
      z: 16.1,
      halfWidth: 1.3,
      halfDepth: 1.15,
      height: 2.4,
      kind: 'shoe-box',
    },
  ],
};

/**
 * Up the ramp to the kitchen counter, around the cake on the table, off its
 * edge down to the floor and through the dark pantry full of pickle jars.
 */
export const SNACK_TRACK: TrackDefinition = {
  id: 'snack',
  name: 'Svačina',
  note: 'Na stůl, skokem dolů a temnou spíží',
  laps: 3,
  roadHalfWidth: 5,
  corners: [
    { x: 24, z: 32 },
    // The ramp has to end before the edge of the counter, not in the bend on it
    { x: -56, z: 32, y: 24.3 },
    { x: -73, z: 32, y: 24.3, radius: 16 },
    { x: -73, z: 0, y: 24.3, radius: 16 },
    { x: -42, z: 0, y: 24.3, radius: 16 },
    { x: -24, z: -8, y: 24.3, radius: 16 },
    { x: -6, z: 0, y: 24.3, radius: 16 },
    { x: 7, z: 0, y: 24.3 },
    { x: 22, z: 0, y: 27.3, jump: true },
    { x: 40, z: 0, y: 17.5 },
    { x: 62, z: 0, y: 14.7 },
    // Down to the floor and into the dark pantry (špízka)
    { x: 112, z: 0, y: 0 },
    { x: 144, z: 0, y: 0, radius: 14 },
    { x: 144, z: -42, y: 0, radius: 14 },
    { x: 192, z: -42, y: 0, radius: 16 },
    { x: 192, z: 32, y: 0, radius: 16 },
    { x: 54, z: 32, y: 0 },
  ],
  obstacles: [
    {
      x: 141.5,
      z: -21,
      halfWidth: 1.25,
      halfDepth: 1.25,
      height: 4.8,
      kind: 'pickle-jar',
    },
    {
      x: 167,
      z: -44.4,
      halfWidth: 1.35,
      halfDepth: 1.45,
      height: 3.2,
      kind: 'flour-sack',
    },
    {
      x: 194.5,
      z: -18,
      halfWidth: 1.3,
      halfDepth: 1.3,
      height: 5.2,
      kind: 'pickle-jar',
    },
    {
      x: 189.6,
      z: -2,
      halfWidth: 1.2,
      halfDepth: 1.2,
      height: 4.0,
      kind: 'jam-jar',
    },
    {
      x: 194.6,
      z: 12,
      halfWidth: 1.15,
      halfDepth: 1.15,
      height: 3.4,
      kind: 'tin-can',
    },
    {
      x: 168,
      z: 34.4,
      halfWidth: 1.3,
      halfDepth: 1.3,
      height: 5.4,
      kind: 'pickle-jar',
    },
    {
      x: 168,
      z: 28.9,
      halfWidth: 1.1,
      halfDepth: 1.1,
      height: 4.4,
      kind: 'pickle-jar',
    },
    {
      x: 150,
      z: 29.6,
      halfWidth: 1.35,
      halfDepth: 1.4,
      height: 3.0,
      kind: 'milk-crate',
    },
    {
      x: 134,
      z: 34.5,
      halfWidth: 1.2,
      halfDepth: 1.2,
      height: 4.6,
      kind: 'pickle-jar',
    },
  ],
};

export const AQUARIUM_WATER_Y = 22.5;

/** Through a glass tunnel under the water, over it by a jump, and through a blanket fort. */
export const AQUARIUM_TRACK: TrackDefinition = {
  id: 'aquarium',
  name: 'Akvárium',
  note: 'Pod vodou, skokem a bunkrem z dek',
  laps: 3,
  roadHalfWidth: 5,
  waterY: AQUARIUM_WATER_Y,
  corners: [
    { x: -28, z: 0, y: 1.5 },
    { x: 28, z: 0, y: 1.5 },
    { x: 47, z: 0, y: 4, radius: 13 },
    { x: 47, z: -46, y: 13, radius: 13 },
    { x: 0, z: -46, y: 23, radius: 13 },
    { x: 0, z: -21, y: 26.8 },
    { x: 0, z: -7, y: 29.8, jump: true },
    { x: 0, z: 7, y: 28 },
    { x: 0, z: 19, y: 26.5 },
    { x: 0, z: 46, y: 21, radius: 13 },
    { x: -50, z: 46, y: 8.5, radius: 13 },
    { x: -50, z: 92, y: 0, radius: 15 },
    { x: -116, z: 92, y: 0, radius: 16 },
    { x: -116, z: 36, y: 0, radius: 15 },
    { x: -78, z: 36, y: 0, radius: 13 },
    { x: -78, z: 0, y: 0, radius: 9 },
  ],
  obstacles: [
    {
      x: -74,
      z: 94.4,
      halfWidth: 1.2,
      halfDepth: 1.2,
      height: 3.4,
      kind: 'toy-tower',
    },
    {
      x: -94,
      z: 89.6,
      halfWidth: 1.2,
      halfDepth: 1.2,
      height: 3.6,
      kind: 'toy-tower',
    },
    {
      x: -118.4,
      z: 64,
      halfWidth: 1.2,
      halfDepth: 1.2,
      height: 3.2,
      kind: 'toy-tower',
    },
  ],
};

/** In the order of the menu; the first one is picked at the beginning. */
export const TRACKS: readonly TrackDefinition[] = [
  SNACK_TRACK,
  AQUARIUM_TRACK,
  LIVING_ROOM_TRACK,
];
