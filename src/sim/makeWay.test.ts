import { describe, expect, it } from 'vitest';
import { BotController } from './BotController';
import {
  appendTrackMod,
  buildModdedClassicTrack,
  cycleModZone,
  MAX_TRACK_MODS,
  rollModDraftOptions,
  scoreMakeWayRound,
  TRACK_MODS,
} from './makeWay';
import { SimulationWorld } from './SimulationWorld';
import { createTrack, type TrackDefinition, type TrackMod } from './track';
import { LIVING_ROOM_TRACK, TRACKS } from './tracks';

function verifyModdedTrack(
  base: TrackDefinition,
  mods: readonly TrackMod[],
  previewMod?: TrackMod,
) {
  const def = buildModdedClassicTrack(base, mods, 2, previewMod);
  const track = createTrack(def);
  const { samples, spacing } = track;
  for (let i = 0; i < samples.length; i += 1) {
    const next = samples[(i + 1) % samples.length];
    expect(Math.abs(next.y - samples[i].y) / spacing).toBeLessThan(0.6);
  }
  return track;
}

describe('makeWay classic track mods', () => {
  it.each(TRACKS)('supports every mod on $name safely', (base) => {
    const baseObstacleCount = createTrack(base).obstacles.length;
    for (const [idx, { kind }] of TRACK_MODS.entries()) {
      const mod: TrackMod = { kind, zoneIndex: idx % MAX_TRACK_MODS };
      const track = verifyModdedTrack(base, [mod]);
      if (kind === 'open-edge') {
        expect(track.samples.some((s) => s.hasRoad && !s.hasWalls)).toBe(true);
      } else if (kind === 'chicane-blocks') {
        expect(track.obstacles.length).toBe(baseObstacleCount + 2);
      } else if (kind === 'milk-slick') {
        expect(track.slicks.length).toBe(1);
      } else if (kind === 'turbo-strip' || kind === 'jump-bump') {
        expect(track.boostPads.length).toBeGreaterThanOrEqual(2);
      } else if (kind === 'extra-boxes') {
        expect(track.extraItemBoxDistances.length).toBe(1);
      } else if (kind === 'gold-checkpoint') {
        expect(track.checkpoints.length).toBeGreaterThanOrEqual(2);
      }
    }
  });

  it.each(TRACKS)('combines all 7 mods on $name cleanly', (base) => {
    const baseObstacleCount = createTrack(base).obstacles.length;
    const all: TrackMod[] = TRACK_MODS.map(({ kind }, zoneIndex) => ({
      kind,
      zoneIndex,
    }));
    const preview: TrackMod = { kind: 'open-edge', zoneIndex: 7 };
    const track = verifyModdedTrack(base, all, preview);
    expect(track.modMarkers).toHaveLength(all.length + 1);
    expect(track.modMarkers.some((m) => m.isPreview)).toBe(true);
    expect(track.obstacles.length).toBe(baseObstacleCount + 2);
    expect(track.slicks.length).toBe(1);
  });

  it.each(TRACKS)('staggers the blocks of every chicane on $name', (base) => {
    const { length, obstacles: builtIn } = createTrack(base);
    const zones = Array.from({ length: MAX_TRACK_MODS }, (_, i) => i);
    const chicane = (zoneIndex: number): TrackMod => ({
      kind: 'chicane-blocks',
      zoneIndex,
    });
    for (const mods of [
      ...zones.map((i) => [chicane(i)]),
      zones.map(chicane),
    ]) {
      const { obstacles } = createTrack(buildModdedClassicTrack(base, mods));
      const blocks = obstacles.slice(builtIn.length);
      expect(blocks).toHaveLength(2 * mods.length);
      for (const block of blocks) {
        for (const other of obstacles) {
          if (other === block) continue;
          const diff = Math.abs(block.distance - other.distance);
          // Side by side they would leave a gap narrower than a car
          expect(Math.min(diff, length - diff)).toBeGreaterThanOrEqual(6);
        }
      }
    }
  });

  it('replaces existing mod on the same zone and cycles free zones', () => {
    let mods: readonly TrackMod[] = [];
    mods = appendTrackMod(mods, { kind: 'milk-slick', zoneIndex: 2 });
    mods = appendTrackMod(mods, { kind: 'turbo-strip', zoneIndex: 2 });
    expect(mods).toEqual([{ kind: 'turbo-strip', zoneIndex: 2 }]);

    const cycled = cycleModZone({ kind: 'open-edge', zoneIndex: 1 }, mods);
    expect(cycled.zoneIndex).not.toBe(2);

    const options = rollModDraftOptions(LIVING_ROOM_TRACK, 7, mods, 3);
    expect(options).toHaveLength(3);
    expect(new Set(options.map((o) => o.kind)).size).toBe(3);
  });

  it('lets bots dodge chicane blocks and finish 1 lap on modded Obývák', async () => {
    const mods: TrackMod[] = [
      { kind: 'turbo-strip', zoneIndex: 0 },
      { kind: 'chicane-blocks', zoneIndex: 1 },
      { kind: 'milk-slick', zoneIndex: 2 },
      { kind: 'open-edge', zoneIndex: 3 },
      { kind: 'jump-bump', zoneIndex: 4 },
      { kind: 'extra-boxes', zoneIndex: 5 },
      { kind: 'gold-checkpoint', zoneIndex: 6 },
    ];
    const track = createTrack(
      buildModdedClassicTrack(LIVING_ROOM_TRACK, mods, 7),
    );
    const ids = ['a', 'b'];
    const world = await SimulationWorld.create(track, ids, 3);
    try {
      const bots = ids.map(
        (_, i) =>
          new BotController(
            track,
            { pace: 26, lane: i === 0 ? -1.4 : 1.4 },
            i + 1,
            i,
            1 - i,
          ),
      );
      let snap = world.getSnapshot();
      for (
        let i = 0;
        i < 60 * 50 && snap.cars.some((c) => c.lapTimesMs.length < 1);
        i += 1
      ) {
        snap = world.step(bots.map((bot) => bot.drive(snap)));
      }
      for (const car of snap.cars) {
        expect(car.lapTimesMs.length).toBe(1);
      }
    } finally {
      world.dispose();
    }
  });
});

describe('makeWay scoring', () => {
  it('awards place, multiple checkpoint bonuses, and no-fall bonus', () => {
    const result = scoreMakeWayRound(
      [
        { id: 'p1', totalMs: 12000 },
        { id: 'b1', totalMs: 12500 },
        { id: 'b2', totalMs: 13000 },
        { id: 'b3', totalMs: 14000 },
      ],
      { p1: 8, b1: 8, b2: 6, b3: 4 },
      { checkpointLeaders: ['p1', 'p1'], rescuedCarIds: ['b2'] },
      15,
    );
    expect(result.breakdown[0]).toMatchObject({
      id: 'p1',
      place: 1,
      placePoints: 4,
      checkpointBonus: 2,
      noFallBonus: 1,
      roundTotal: 7,
      prevScore: 8,
      newScore: 15,
    });
    expect(result.breakdown[2].noFallBonus).toBe(0);
    expect(result.winnerId).toBe('p1');
    expect(result.isTieBreak).toBe(false);
  });

  it('triggers tie-break when top racers tie at or above target score', () => {
    const result = scoreMakeWayRound(
      [
        { id: 'p1', totalMs: 12000 },
        { id: 'b1', totalMs: 12500 },
        { id: 'b2', totalMs: 13000 },
        { id: 'b3', totalMs: 14000 },
      ],
      { p1: 10, b1: 11, b2: 6, b3: 4 },
      { checkpointLeaders: ['p1'], rescuedCarIds: ['p1'] },
      15,
    );
    expect(result.scores.p1).toBe(15);
    expect(result.scores.b1).toBe(15);
    expect(result.winnerId).toBeNull();
    expect(result.isTieBreak).toBe(true);
  });
});
