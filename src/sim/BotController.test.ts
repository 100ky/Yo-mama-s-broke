import { describe, expect, it } from 'vitest';
import { BotController } from './BotController';
import { MAX_TRACK_MODS } from './makeWay';
import { SimulationWorld } from './SimulationWorld';
import { createTrack, type TrackDefinition } from './track';
import {
  AQUARIUM_TRACK,
  LIVING_ROOM_TRACK,
  SNACK_TRACK,
  TRACKS,
} from './tracks';
import type { CarInput, WorldSnapshot } from './types';

const track = createTrack({ ...LIVING_ROOM_TRACK, laps: 1 });
const IDLE: CarInput = { throttle: 0, steer: 0 };
const RIVAL = 0;
const BOT = 1;

type Driver = (snapshot: WorldSnapshot) => CarInput;

/** Drives all cars until the callback has seen enough. */
async function race(
  drivers: readonly Driver[],
  isOver: (snapshot: WorldSnapshot) => boolean,
  onTrack = track,
): Promise<WorldSnapshot> {
  const ids = drivers.map((_, i) => `car-${i}`);
  const world = await SimulationWorld.create(onTrack, ids);
  try {
    let latest = world.getSnapshot();
    while (!isOver(latest) && latest.race.timeMs < 90_000) {
      const snapshot = latest;
      latest = world.step(drivers.map((drive) => drive(snapshot)));
    }
    return latest;
  } finally {
    world.dispose();
  }
}

function createBot(index: number, pace: number, lane = 0): Driver {
  const bot = new BotController(track, { pace, lane }, 5, index, RIVAL);
  return (snapshot) => bot.drive(snapshot);
}

describe('BotController', () => {
  it('catches up to a fast rival', async () => {
    const drive = (index: number, pace: number, lane: number): Driver => {
      const bot = createBot(index, pace, lane);
      return (snapshot) => ({ ...bot(snapshot), useItem: false });
    };
    const { cars } = await race(
      [drive(RIVAL, 27, -2), drive(BOT, 24, 2)],
      ({ cars: [rival] }) => rival.lapTimesMs.length === track.laps,
    );
    expect(cars[RIVAL].lapTimesMs).toHaveLength(track.laps);
    const gap = Math.abs(cars[BOT].progress - cars[RIVAL].progress);
    expect(gap).toBeLessThan(50);
  });

  it('drives right on without waiting for a slow rival', async () => {
    const { cars } = await race(
      [createBot(RIVAL, 14, -2), createBot(BOT, 24, 2)],
      ({ cars: [, bot] }) => bot.lapTimesMs.length === track.laps,
    );
    expect(cars[BOT].lapTimesMs).toHaveLength(track.laps);
    expect(cars[BOT].progress - cars[RIVAL].progress).toBeGreaterThan(100);
  });

  it('chases whichever human rival is leading', async () => {
    const world = await SimulationWorld.create(track, ['p1', 'p2', 'bot'], 4);
    try {
      const bot = new BotController(track, { pace: 24, lane: 0 }, 5, 2, [0, 1]);
      let latest = world.getSnapshot();
      const driveP1 = createBot(0, 14, -2);
      const driveP2 = createBot(1, 27, 2);
      while (
        latest.cars[1].lapTimesMs.length < track.laps &&
        latest.race.timeMs < 60_000
      ) {
        const snapshot = latest;
        latest = world.step([
          driveP1(snapshot),
          driveP2(snapshot),
          bot.drive(snapshot),
        ]);
      }
      expect(latest.cars[1].lapTimesMs).toHaveLength(track.laps);
      const gapToLeader = Math.abs(
        latest.cars[2].progress - latest.cars[1].progress,
      );
      expect(gapToLeader).toBeLessThan(50);
      expect(latest.cars[2].progress - latest.cars[0].progress).toBeGreaterThan(
        100,
      );
    } finally {
      world.dispose();
    }
  });

  it('drives around a car that has stopped in its lane', async () => {
    const lane = -2.3;
    const drive = createBot(BOT, 23, lane);
    let parkedAt = 0;
    const { cars } = await race(
      [
        ({ race: { timeMs } }) => ({
          ...IDLE,
          throttle: timeMs < 1000 ? 1 : 0,
        }),
        (snapshot) => {
          if (snapshot.race.timeMs > 5000) return drive(snapshot);
          parkedAt = snapshot.cars[RIVAL].progress;
          return IDLE;
        },
      ],
      ({ cars: [, bot] }) => bot.progress > parkedAt + 15,
    );
    expect(cars[RIVAL].lateral).toBeCloseTo(lane, 1);
    expect(cars[BOT].progress).toBeGreaterThan(parkedAt + 15);
    // Nobody has pushed it away
    expect(cars[RIVAL].progress).toBeCloseTo(parkedAt, 1);
  });

  it('gets going again after it has ended up nose against a wall', async () => {
    const drive = createBot(BOT, 23);
    let crashedAt = Number.POSITIVE_INFINITY;
    const { cars, race: result } = await race(
      [
        () => IDLE,
        (snapshot) => {
          const { race: now, cars: all } = snapshot;
          const bot = all[BOT];
          if (now.timeMs > 2000 && bot.speed < 1) {
            crashedAt = Math.min(crashedAt, now.timeMs);
          }
          return now.timeMs > crashedAt
            ? drive(snapshot)
            : { throttle: 1, steer: -1 };
        },
      ],
      ({ cars: all }) => all[BOT].progress > 60,
    );
    expect(crashedAt).toBeLessThan(10_000);
    expect(cars[BOT].progress).toBeGreaterThan(60);
    expect(result.timeMs - crashedAt).toBeLessThan(10_000);
  });

  it('an aggressive bot shoves into a nearby moving rival', async () => {
    const world = await SimulationWorld.create(track, ['rival', 'bot'], 3);
    let maxRivalImpact = 0;
    try {
      const rival = new BotController(
        track,
        { pace: 24, lane: 0 },
        1,
        RIVAL,
        RIVAL,
      );
      const bot = new BotController(
        track,
        { pace: 25, lane: 0, aggression: 1 },
        5,
        BOT,
        RIVAL,
      );
      let latest = world.getSnapshot();
      while (
        latest.cars[RIVAL].lapTimesMs.length < track.laps &&
        latest.race.timeMs < 60_000
      ) {
        const snapshot = latest;
        latest = world.step([
          { ...rival.drive(snapshot), useItem: false },
          { ...bot.drive(snapshot), useItem: false },
        ]);
        maxRivalImpact = Math.max(maxRivalImpact, latest.cars[RIVAL].impact);
      }
      expect(latest.cars[RIVAL].lapTimesMs).toHaveLength(track.laps);
      expect(maxRivalImpact).toBeGreaterThan(1.5);
    } finally {
      world.dispose();
    }
  });

  it('a clumsy bot makes mistakes while still finishing the lap', async () => {
    const runSolo = async (clumsiness: number) => {
      const world = await SimulationWorld.create(track, ['bot']);
      let maxImpact = 0;
      try {
        const bot = new BotController(
          track,
          { pace: 26, lane: 0, aggression: 0, clumsiness },
          7,
          0,
          0,
        );
        let latest = world.getSnapshot();
        while (
          latest.cars[0].lapTimesMs.length < track.laps &&
          latest.race.timeMs < 60_000
        ) {
          latest = world.step([bot.drive(latest)]);
          maxImpact = Math.max(maxImpact, latest.cars[0].impact);
        }
        return {
          lapMs: latest.cars[0].lapTimesMs[0],
          maxImpact,
        };
      } finally {
        world.dispose();
      }
    };

    const clean = await runSolo(0);
    const clumsy = await runSolo(0.95);
    expect(clumsy.lapMs).toBeGreaterThan(0);
    expect(clumsy.maxImpact).toBeGreaterThan(0.5);
    expect(clumsy.lapMs).toBeGreaterThan(clean.lapMs);
  });
});

describe('BotController in tight bends', () => {
  it.each(TRACKS)('slows down after a boost on $name', async (definition) => {
    const onTrack = createTrack({ ...definition, laps: 1 });
    for (const pace of [20.5, 24.5]) {
      const bot = new BotController(onTrack, { pace, lane: 0 }, 5, 0, []);
      let hardest = 0;
      let boosts = 0;
      const { cars } = await race(
        [
          (snapshot) => {
            const [{ impact, progress, isBoosting }] = snapshot.cars;
            if (progress > 0) hardest = Math.max(hardest, impact);
            if (isBoosting) boosts += 1;
            return bot.drive(snapshot);
          },
        ],
        ({ cars: [car] }) => car.lapTimesMs.length === 1,
        onTrack,
      );
      expect(cars[0].lapTimesMs).toHaveLength(1);
      expect(boosts).toBeGreaterThan(0);
      expect(hardest).toBeLessThan(3);
    }
  });
});

describe('BotController around obstacles', () => {
  const withChicanes = (definition: TrackDefinition, zones: number[]) =>
    createTrack({
      ...definition,
      laps: 1,
      mods: zones.map((zoneIndex) => ({ kind: 'chicane-blocks', zoneIndex })),
    });

  it.each(TRACKS)(
    'weaves through a chicane in every zone of $name',
    async (definition) => {
      const zones = Array.from({ length: MAX_TRACK_MODS }, (_, i) => i);
      const onTrack = withChicanes(definition, zones);
      const bot = new BotController(onTrack, { pace: 24, lane: 0 }, 5, 0, []);
      let hardest = 0;
      const { cars } = await race(
        [
          (snapshot) => {
            const [{ impact, progress }] = snapshot.cars;
            const isBeside = onTrack.obstacles.some(
              ({ distance }) => Math.abs(distance - progress) < 5,
            );
            if (isBeside) hardest = Math.max(hardest, impact);
            return bot.drive(snapshot);
          },
        ],
        ({ cars: [car] }) => car.lapTimesMs.length === 1,
        onTrack,
      );
      expect(cars[0].lapTimesMs).toHaveLength(1);
      expect(hardest).toBeLessThan(1);
    },
  );

  it.each([
    { name: 'Svačina', definition: SNACK_TRACK, zone: 4 },
    { name: 'Akvárium', definition: AQUARIUM_TRACK, zone: 3 },
    { name: 'Obývák', definition: LIVING_ROOM_TRACK, zone: 1 },
  ])(
    'soon gets past a block on $name that it has run into',
    async ({ definition, zone }) => {
      const onTrack = withChicanes(definition, [zone]);
      const block = onTrack.obstacles[onTrack.obstacles.length - 1];
      const bot = new BotController(onTrack, { pace: 22, lane: 0 }, 5, 0, []);
      const blind = new BotController(
        { ...onTrack, obstacles: [] },
        { pace: 20, lane: block.lateral },
        5,
        0,
        [],
      );
      let crashedAt = Number.POSITIVE_INFINITY;
      const { cars, race: result } = await race(
        [
          (snapshot) => {
            const { timeMs } = snapshot.race;
            const [{ impact, progress }] = snapshot.cars;
            if (impact > 8 && Math.abs(block.distance - progress) < 6) {
              crashedAt = Math.min(crashedAt, timeMs);
            }
            return (timeMs < crashedAt ? blind : bot).drive(snapshot);
          },
        ],
        ({ cars: [car] }) => car.progress > block.distance + 3,
        onTrack,
      );
      expect(cars[0].progress).toBeGreaterThan(block.distance + 3);
      expect(result.timeMs - crashedAt).toBeGreaterThan(0);
      expect(result.timeMs - crashedAt).toBeLessThan(4000);
    },
  );

  it('drives around a slipper where it is now, not where it was', async () => {
    const onTrack = createTrack({ ...LIVING_ROOM_TRACK, laps: 1 });
    const slipper = onTrack.obstacles.findIndex((o) => o.kind === 'slipper');
    const { distance } = onTrack.obstacles[slipper];
    /** On which side the bot goes by if it believes that the slipper is there. */
    const pass = async (lateral: number) => {
      const bot = new BotController(onTrack, { pace: 22, lane: 0 }, 5, 0, []);
      const { cars } = await race(
        [
          (snapshot) =>
            bot.drive({
              ...snapshot,
              movables: snapshot.movables.map((movable) =>
                movable.index === slipper ? { ...movable, lateral } : movable,
              ),
            }),
        ],
        ({ cars: [car] }) => car.progress > distance - 5,
        onTrack,
      );
      return cars[0].lateral;
    };
    expect(await pass(-1.5)).toBeGreaterThan(1);
    expect(await pass(1.5)).toBeLessThan(-1);
  });

  it('still drives around them after the finish', async () => {
    const onTrack = createTrack({ ...AQUARIUM_TRACK, laps: 1 });
    const bot = new BotController(onTrack, { pace: 24, lane: -2 }, 5, 0, []);
    const lastOne = Math.max(...onTrack.obstacles.map((o) => o.distance));
    const secondTime = onTrack.length + lastOne + 3;
    const { cars } = await race(
      [(snapshot) => bot.drive(snapshot)],
      ({ cars: [car] }) => car.progress > secondTime,
      onTrack,
    );
    expect(cars[0].lapTimesMs).toHaveLength(1);
    expect(cars[0].progress).toBeGreaterThan(secondTime);
  });
});
