import type { TrackDefinition } from './track';

/**
 * One lap around the floor of the flat: the living room, kitchen, hallway and the
 * bedroom, where the track turns around in the dark under the parents' bed.
 */
export const LIVING_ROOM_TRACK: TrackDefinition = {
  id: 'living-room',
  layout: 2,
  name: 'Obývák',
  note: 'Celým bytem až pod postel k rodičům',
  laps: 3,
  roadHalfWidth: 5.5,
  corners: [
    { x: -66, z: 48, radius: 20 },
    { x: -76, z: 2, radius: 15 },
    { x: -40, z: -4, radius: 11 },
    { x: -46, z: -50, radius: 14 },
    { x: 6, z: -52, radius: 12 },
    { x: 6, z: -22, boost: true },
    { x: 6, z: 2, radius: 7.5 },
    { x: 21.5, z: 2, radius: 7.5 },
    { x: 24, z: -52, radius: 12 },
    { x: 54, z: -51, boost: true },
    { x: 144, z: -48, radius: 14 },
    // Into the bedroom, around under the bed and back through the same door
    { x: 144, z: -14, radius: 14 },
    { x: 264, z: -15, radius: 15 },
    { x: 264, z: 16, radius: 15 },
    { x: 222, z: 15, boost: true },
    { x: 96, z: 12, radius: 14 },
    { x: 96, z: 48, radius: 16 },
    { x: 68, z: 48 },
  ],
  obstacles: [
    {
      x: 129.8,
      z: -45.9,
      halfWidth: 1.3,
      halfDepth: 1.15,
      height: 2.4,
      kind: 'shoe-box',
    },
    {
      x: 209.5,
      z: -17.2,
      halfWidth: 1.35,
      halfDepth: 2.3,
      height: 2.2,
      kind: 'slipper',
    },
    {
      x: 241.6,
      z: -12.2,
      halfWidth: 1.5,
      halfDepth: 1,
      height: 3.6,
      kind: 'alarm-clock',
    },
    {
      x: 244.2,
      z: 12.8,
      halfWidth: 1.35,
      halfDepth: 2.3,
      height: 2.2,
      kind: 'slipper',
    },
    {
      x: 128.1,
      z: 15.4,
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
    // Only a few of them, the pantry is dark and narrow enough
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
      z: -16,
      halfWidth: 1.3,
      halfDepth: 1.3,
      height: 5.2,
      kind: 'pickle-jar',
    },
    {
      x: 189.6,
      z: 13,
      halfWidth: 1.15,
      halfDepth: 1.15,
      height: 3.4,
      kind: 'tin-can',
    },
    {
      x: 150,
      z: 34.4,
      halfWidth: 1.1,
      halfDepth: 1.1,
      height: 4.8,
      kind: 'milk-bottle',
    },
  ],
};

export const AQUARIUM_WATER_Y = 22.5;

/**
 * Through a glass tunnel under the water, over it by a jump, through a blanket fort
 * and up into the steamy bathroom, where another jump leads over the bathtub.
 */
export const AQUARIUM_TRACK: TrackDefinition = {
  id: 'aquarium',
  layout: 2,
  name: 'Akvárium',
  note: 'Pod vodou, bunkrem a skokem přes vanu',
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
    // The ramp begins behind the blanket fort and goes on in the bathroom
    { x: -104, z: 92, y: 0 },
    { x: -230, z: 92, y: 20.5, radius: 15 },
    // Along the bathtub and over the foam in it
    { x: -230, z: 66, y: 21.6 },
    { x: -230, z: 52, y: 24, jump: true },
    { x: -230, z: 38, y: 22.3 },
    { x: -230, z: 27, y: 21.4 },
    { x: -230, z: -2, y: 19.5, radius: 15 },
    // Back down on the floor of the children's room
    { x: -134, z: -2, y: 0 },
    { x: -116, z: -2, y: 0, radius: 13 },
    { x: -116, z: 36, y: 0, radius: 13 },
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
      x: -128,
      z: 89.6,
      halfWidth: 1.2,
      halfDepth: 1.2,
      height: 3.6,
      kind: 'toy-tower',
    },
    {
      x: -158,
      z: 94.3,
      halfWidth: 1.3,
      halfDepth: 1.4,
      height: 3,
      kind: 'rubber-duck',
    },
    {
      x: -189,
      z: -4.4,
      halfWidth: 1.3,
      halfDepth: 1.3,
      height: 3,
      kind: 'toilet-roll',
    },
    {
      x: -135,
      z: 0.3,
      halfWidth: 1.3,
      halfDepth: 1.4,
      height: 3,
      kind: 'rubber-duck',
    },
  ],
};

/**
 * Up a plank ramp onto grandpa's workbench, leaping over dusty steamer trunks
 * onto a high wooden catwalk and diving down into the dark eaves of the attic.
 */
export const ATTIC_TRACK: TrackDefinition = {
  id: 'attic',
  name: 'Půda',
  note: 'Přes dědův ponk, skokem přes kufry a pod tmavý krov',
  laps: 3,
  roadHalfWidth: 5.5,
  corners: [
    { x: 24, z: 54 },
    { x: -78, z: 54, radius: 16 },
    // Reach full workbench height right before crossing its front edge (z = -36)
    { x: -78, z: -32, y: 18 },
    { x: -78, z: -52, y: 18, radius: 15 },
    { x: -34, z: -52, y: 18 },
    { x: -16, z: -52, y: 18 },
    { x: -2, z: -52, y: 20.5, jump: true },
    { x: 10, z: -52, y: 18.8 },
    { x: 24, z: -52, y: 18 },
    { x: 64, z: -52, y: 18, boost: true },
    { x: 132, z: -52, y: 18, radius: 16 },
    { x: 132, z: 14, y: 0, radius: 15 },
    { x: 74, z: 14, y: 0, radius: 14 },
    { x: 74, z: 54, y: 0, radius: 15 },
    { x: 50, z: 54, y: 0 },
  ],
  obstacles: [
    {
      x: -50,
      z: -54.4,
      halfWidth: 1.3,
      halfDepth: 1.15,
      height: 2.4,
      kind: 'shoe-box',
    },
    {
      x: 92,
      z: -49.6,
      halfWidth: 1.15,
      halfDepth: 1.15,
      height: 3.4,
      kind: 'tin-can',
    },
    {
      x: 106,
      z: 16.4,
      halfWidth: 1.35,
      halfDepth: 1.45,
      height: 3.2,
      kind: 'flour-sack',
    },
    {
      x: -24,
      z: 51.6,
      halfWidth: 1.5,
      halfDepth: 1,
      height: 3.6,
      kind: 'alarm-clock',
    },
  ],
};

/** In the order of the menu; the first one is picked at the beginning. */
export const TRACKS: readonly TrackDefinition[] = [
  SNACK_TRACK,
  AQUARIUM_TRACK,
  LIVING_ROOM_TRACK,
  ATTIC_TRACK,
];
