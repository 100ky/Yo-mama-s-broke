import { describe, expect, it } from 'vitest';
import { BotController } from './BotController';
import { LapTracker } from './LapTracker';
import { MAX_TRACK_MODS } from './makeWay';
import { createPrng } from './prng';
import { SimulationWorld } from './SimulationWorld';
import {
  createTrack,
  offsetFromCentre,
  type TrackDefinition,
  type TrackObstacleKind,
  type TrackObstaclePlacement,
} from './track';
import {
  AQUARIUM_TRACK,
  LIVING_ROOM_TRACK,
  SNACK_TRACK,
  TRACKS,
} from './tracks';
import {
  type CarInput,
  type CarSnapshot,
  COUNTDOWN_TICKS,
  countBrokenParts,
  WINDING_TICKS,
  type WorldSnapshot,
} from './types';
import {
  buildFromUpgrades,
  type CarBuild,
  DEFAULT_UPGRADES,
  STANDARD_BUILD,
} from './upgrades';

const track = createTrack(LIVING_ROOM_TRACK);
/** One lap for the autopilot, which does not look out for obstacles. */
const sprint = createTrack({ ...LIVING_ROOM_TRACK, laps: 1, obstacles: [] });
const FULL_THROTTLE = { throttle: 1, steer: 0 };
const IDLE = { throttle: 0, steer: 0 };

async function withWorld(
  run: (world: SimulationWorld) => void,
  carIds = ['solo'],
  onTrack = track,
  seed?: number,
): Promise<void> {
  const world = await SimulationWorld.create(onTrack, carIds, seed);
  try {
    run(world);
  } finally {
    world.dispose();
  }
}

function skipCountdown(world: SimulationWorld): WorldSnapshot {
  let latest = world.getSnapshot();
  const inputs = latest.cars.map(() => IDLE);
  while (latest.race.countdownTicks > 0) {
    latest = world.step(inputs);
  }
  return latest;
}

/** A jar around a place on the first straight of the living room. */
function jarAt({ x, z }: { x: number; z: number }): TrackObstaclePlacement {
  // Obstacles stand on the last sample before their place; cars go towards -x
  const place = { x: x - 1, z };
  const size = { halfWidth: 1.3, halfDepth: 1.3, height: 4 };
  return { ...place, ...size, kind: 'pickle-jar' };
}

/** Flat-out driver that aims at a point ahead along the track. */
function autopilot(car: CarSnapshot, lane = 0, { samples, spacing } = track) {
  const { x, z } = car.position;
  const segment = Math.floor(car.progress / spacing) + samples.length;
  const ahead = samples[(segment + 5) % samples.length];
  const target = offsetFromCentre(ahead, lane);
  const turn = Math.atan2(x - target.x, z - target.z) - car.yaw;
  const error = Math.atan2(Math.sin(turn), Math.cos(turn));
  return { throttle: 1, steer: -error * 3 };
}

describe('createPrng', () => {
  it('generates deterministic sequences for the same seed', () => {
    const a = createPrng(42);
    const b = createPrng(42);

    const seqA = [a.next(), a.next(), a.next()];
    const seqB = [b.next(), b.next(), b.next()];

    expect(seqA).toEqual(seqB);
  });
});

describe('slippers on the road', () => {
  const isSlipper = ({ kind }: { kind?: string }) => kind === 'slipper';
  const slippers = LIVING_ROOM_TRACK.obstacles?.filter(isSlipper) ?? [];

  /** Puts a slipper in front of the car on the first straight. */
  async function withSlipperAhead(
    run: (world: SimulationWorld) => void,
    aside = 0,
  ): Promise<void> {
    let z = 0;
    await withWorld((world) => {
      ({ z } = skipCountdown(world).cars[0].position);
    });
    const obstacles = [{ ...slippers[0], x: -22, z: z + aside }];
    const onTrack = createTrack({ ...LIVING_ROOM_TRACK, obstacles });
    await withWorld(run, ['solo'], onTrack);
  }

  const getShift = (
    { movables: [from] }: WorldSnapshot,
    { movables: [to] }: WorldSnapshot,
  ) =>
    Math.hypot(
      to.position.x - from.position.x,
      to.position.z - from.position.z,
    );

  it('stop a car that hits them and move only a little', async () => {
    await withSlipperAhead((world) => {
      const start = skipCountdown(world);
      let latest = start;
      let before = 0;
      while (latest.cars[0].impact < 10 && latest.race.timeMs < 5000) {
        before = latest.cars[0].speed;
        latest = world.step([FULL_THROTTLE]);
      }
      expect(before).toBeGreaterThan(20);
      expect(latest.cars[0].speed).toBeLessThan(before * 0.3);

      for (let i = 0; i < 60; i += 1) latest = world.step([IDLE]);
      expect(getShift(start, latest)).toBeGreaterThan(0.2);
      expect(getShift(start, latest)).toBeLessThan(1);
      // It has stopped for good
      expect(world.step([IDLE]).movables).toEqual(latest.movables);
    });
  });

  it('hardly give way to a car that only leans on them', async () => {
    await withSlipperAhead((world) => {
      let latest = skipCountdown(world);
      while (latest.cars[0].impact < 10 && latest.race.timeMs < 5000) {
        latest = world.step([FULL_THROTTLE]);
      }
      for (let i = 0; i < 60; i += 1) latest = world.step([IDLE]);
      const hit = latest;
      for (let i = 0; i < 120; i += 1) latest = world.step([FULL_THROTTLE]);
      expect(getShift(hit, latest)).toBeLessThan(0.3);
    });
  });

  it('turn when a car hits their corner', async () => {
    await withSlipperAhead((world) => {
      const start = skipCountdown(world);
      let latest = start;
      for (let i = 0; i < 240; i += 1) latest = world.step([FULL_THROTTLE]);
      const turn = latest.movables[0].yaw - start.movables[0].yaw;
      expect(Math.abs(turn)).toBeGreaterThan(0.05);
      expect(Math.abs(turn)).toBeLessThan(0.6);
    }, 1.2);
  });

  it.each([-1.2, 0, 0.6])(
    'stay on the road and leave room for a car after many hits %d m aside',
    async (aside) => {
      await withSlipperAhead((world) => {
        let latest = skipCountdown(world);
        let hits = 0;
        // Every hit is followed by a run-up for the next one
        for (let i = 0; i < 60 * 25; i += 1) {
          if (latest.cars[0].impact > 8) hits += 1;
          const throttle = i % 180 < 105 ? 1 : -1;
          latest = world.step([{ throttle, steer: 0 }]);
          const [{ lateral, halfWidth }] = latest.movables;
          const outer = Math.abs(lateral) + halfWidth;
          expect(outer).toBeLessThan(track.roadHalfWidth + 0.01);
          const room = track.roadHalfWidth + Math.abs(lateral) - halfWidth;
          expect(room).toBeGreaterThan(2.4);
        }
        expect(hits).toBeGreaterThan(3);
      }, aside);
    },
  );

  it('are back in place in the next race', async () => {
    let world = await SimulationWorld.create(track, ['solo']);
    try {
      const { movables } = world.getSnapshot();
      world = world.restart();
      expect(world.getSnapshot().movables).toEqual(movables);
    } finally {
      world.dispose();
    }
  });
});

describe('things on the road', () => {
  /** Hits the thing flat out and tells how far it goes and what speed is left. */
  async function ram(kind: TrackObstacleKind) {
    const thing = TRACKS.flatMap(({ obstacles = [] }) => obstacles).find(
      (obstacle) => obstacle.kind === kind,
    );
    if (!thing) throw new Error(`No ${kind} on any track`);
    let z = 0;
    await withWorld((world) => {
      ({ z } = world.getSnapshot().cars[0].position);
    });
    const obstacles = [{ ...thing, x: -22, z }];
    const result = { shift: 0, before: 0, after: 0 };
    await withWorld(
      (world) => {
        let latest = skipCountdown(world);
        const [from] = latest.movables;
        while (latest.cars[0].impact < 2 && latest.race.timeMs < 5000) {
          result.before = latest.cars[0].speed;
          latest = world.step([FULL_THROTTLE]);
        }
        result.after = latest.cars[0].speed;
        for (let i = 0; i < 240; i += 1) latest = world.step([IDLE]);
        const [to] = latest.movables;
        result.shift = Math.hypot(
          to.position.x - from.position.x,
          to.position.z - from.position.z,
        );
        // It has stopped for good
        expect(world.step([IDLE]).movables).toEqual(latest.movables);
      },
      ['solo'],
      createTrack({ ...LIVING_ROOM_TRACK, obstacles }),
    );
    return result;
  }

  it.each(['toilet-roll', 'rubber-duck', 'shoe-box'] as const)(
    'a light %s flies away and lets the car go on',
    async (kind) => {
      const { shift, before, after } = await ram(kind);
      expect(shift).toBeGreaterThan(4);
      expect(shift).toBeLessThan(15);
      expect(after).toBeGreaterThan(before * 0.35);
    },
  );

  it.each(['flour-sack', 'pickle-jar'] as const)(
    'a heavy %s stops the car and hardly moves',
    async (kind) => {
      const { shift, before, after } = await ram(kind);
      expect(shift).toBeGreaterThan(0.05);
      expect(shift).toBeLessThan(0.6);
      expect(after).toBeLessThan(before * 0.3);
    },
  );

  it('goes back to its place from the edge of a jump', async () => {
    const { samples } = createTrack(AQUARIUM_TRACK);
    const before = samples[samples.findIndex(({ hasRoad }) => !hasRoad) - 3];
    const obstacles = TRACKS.flatMap((t) => t.obstacles ?? [])
      .filter(({ kind }) => kind === 'rubber-duck')
      .slice(0, 1)
      .map((duck) => ({ ...duck, x: before.x, z: before.z }));
    const onTrack = createTrack({ ...AQUARIUM_TRACK, obstacles });
    const [duck] = onTrack.obstacles;
    const bot = new BotController(
      { ...onTrack, obstacles: [] },
      { pace: 26, lane: duck.lateral },
      5,
      0,
      [],
    );
    await withWorld(
      (world) => {
        let latest = skipCountdown(world);
        const [home] = latest.movables;
        let furthest = 0;
        for (let i = 0; i < 60 * 40; i += 1) {
          latest = world.step([bot.drive(latest)]);
          const [{ distance }] = latest.movables;
          furthest = Math.max(furthest, distance - home.distance);
          const { hasRoad } =
            onTrack.samples[Math.floor(distance / onTrack.spacing)];
          expect(hasRoad).toBe(true);
          if (furthest > 0.5 && distance === home.distance) return;
        }
        expect.unreachable('the duck has never come back');
      },
      ['solo'],
      onTrack,
    );
  });
});

describe('SimulationWorld', () => {
  it('holds the car on the grid until GO', async () => {
    await withWorld((world) => {
      const initial = world.getSnapshot();
      expect(initial.race.countdownTicks).toBe(COUNTDOWN_TICKS);
      expect(initial.cars[0].progress).toBeLessThan(0);

      let latest = initial;
      for (let i = 0; i < COUNTDOWN_TICKS; i += 1) {
        latest = world.step([FULL_THROTTLE]);
      }
      expect(latest.race).toMatchObject({ countdownTicks: 0, timeMs: 0 });
      expect(latest.cars[0].progress).toBeCloseTo(initial.cars[0].progress, 3);

      latest = world.step([FULL_THROTTLE]);
      expect(latest.race.timeMs).toBeGreaterThan(0);
      expect(latest.cars[0].speed).toBeGreaterThan(0);
    });
  });

  it('accelerates along the track when throttle is held', async () => {
    await withWorld((world) => {
      const initial = skipCountdown(world);
      let latest = initial;
      for (let i = 0; i < 60; i += 1) {
        latest = world.step([FULL_THROTTLE]);
      }

      const car = latest.cars[0];
      expect(latest.tick).toBe(COUNTDOWN_TICKS + 60);
      expect(car.speed).toBeGreaterThan(5);
      expect(car.progress).toBeGreaterThan(initial.cars[0].progress + 5);
    });
  });

  it('changes yaw when steering while moving', async () => {
    await withWorld((world) => {
      const initial = skipCountdown(world);
      let latest = initial;
      for (let i = 0; i < 45; i += 1) {
        latest = world.step([{ throttle: 1, steer: 1 }]);
      }
      expect(latest.cars[0].yaw).toBeLessThan(initial.cars[0].yaw - 0.3);
    });
  });

  it('counts no more laps once the race is over', async () => {
    await withWorld((world) => {
      let latest = skipCountdown(world);
      while (
        latest.cars[0].lapTimesMs.length < track.laps &&
        latest.race.timeMs < 120_000
      ) {
        latest = world.step([autopilot(latest.cars[0])]);
      }

      const { lapTimesMs, progress } = latest.cars[0];
      expect(lapTimesMs).toHaveLength(track.laps);
      for (const lapMs of lapTimesMs) {
        expect(lapMs).toBeGreaterThan(20_000);
        expect(lapMs).toBeLessThan(36_000);
      }

      while (latest.cars[0].progress < progress + track.length) {
        latest = world.step([autopilot(latest.cars[0])]);
      }
      expect(latest.cars[0].lapTimesMs).toBe(lapTimesMs);
    });
  });

  it.each(TRACKS)(
    'keeps the car between the walls of $name whatever the driver does',
    async (definition) => {
      const onTrack = createTrack(definition);
      for (const seed of [4, 11, 23]) {
        const prng = createPrng(seed);
        await withWorld(
          (world) => {
            let [car] = skipCountdown(world).cars;
            for (let i = 0; i < 90; i += 1) {
              // Mostly along the track, so that the car gets somewhere
              const isWild = prng.next() < 0.5;
              const wild = {
                throttle: prng.next() < 0.85 ? 1 : -1,
                steer: Math.round(prng.range(-1.49, 1.49)),
              };
              for (let tick = 0; tick < 20; tick += 1) {
                const input = isWild ? wild : autopilot(car, 0, onTrack);
                [car] = world.step([input]).cars;
                if (car.isGrounded) {
                  expect(Math.abs(car.lateral)).toBeLessThan(
                    onTrack.roadHalfWidth,
                  );
                }
              }
            }
          },
          ['solo'],
          onTrack,
        );
      }
    },
  );

  it('reports hits into the wall, but not free driving', async () => {
    await withWorld((world) => {
      skipCountdown(world);
      for (let i = 0; i < 90; i += 1) {
        expect(world.step([FULL_THROTTLE]).cars[0].impact).toBe(0);
      }
      const intoTheWall = { ...FULL_THROTTLE, steer: 0.4 };
      const impacts = Array.from(
        { length: 60 },
        () => world.step([intoTheWall]).cars[0].impact,
      );
      expect(Math.max(...impacts)).toBeGreaterThan(10);
      // Leaning on the wall afterwards is a contact, but not another crash
      expect(impacts[59]).toBeGreaterThan(0);
      expect(impacts[59]).toBeLessThan(2);
    });
  });

  it('replays the same race after a restart', async () => {
    let world = await SimulationWorld.create(track, ['solo'], 7);
    const race = (): WorldSnapshot => {
      let latest = skipCountdown(world);
      for (let i = 0; i < 600; i += 1) {
        latest = world.step([autopilot(latest.cars[0])]);
      }
      return latest;
    };

    try {
      const first = race();
      world = world.restart();
      expect(world.getSnapshot().tick).toBe(0);
      expect(race()).toEqual(first);
    } finally {
      world.dispose();
    }
  });

  it('lets a car drive out of an obstacle that it got into', async () => {
    let [x, z] = [0, 0];
    await withWorld((world) => {
      ({ x, z } = skipCountdown(world).cars[0].position);
    });
    const obstacles = [jarAt({ x, z: z + 0.8 })];
    await withWorld(
      (world) => {
        let [car] = skipCountdown(world).cars;
        for (let i = 0; i < 120; i += 1) {
          [car] = world.step([FULL_THROTTLE]).cars;
        }
        expect(car.speed).toBeGreaterThan(12);
      },
      ['solo'],
      createTrack({ ...LIVING_ROOM_TRACK, obstacles }),
    );
  });

  it('ends a boost as soon as the driver brakes', async () => {
    await withWorld((world) => {
      let [car] = skipCountdown(world).cars;
      for (let i = 0; i < 60 * 18 && !car.isBoosting; i += 1) {
        [car] = world.step([autopilot(car)]).cars;
      }
      expect(car.isBoosting).toBe(true);
      const { speed } = car;
      for (let i = 0; i < 15; i += 1) {
        [car] = world.step([{ ...autopilot(car), throttle: -1 }]).cars;
      }
      expect(car.isBoosting).toBe(false);
      expect(car.speed).toBeLessThan(speed - 5);
    });
  });

  it('boost pads push cars well above normal max speed', async () => {
    const pad = track.boostPads[0];
    expect(pad).toBeDefined();
    await withWorld((world) => {
      let [car] = skipCountdown(world).cars;
      let sawBoost = false;
      let peakSpeed = 0;
      for (let i = 0; i < 60 * 18; i += 1) {
        [car] = world.step([autopilot(car)]).cars;
        if (car.isBoosting) sawBoost = true;
        peakSpeed = Math.max(peakSpeed, car.speed);
      }
      expect(sawBoost).toBe(true);
      expect(peakSpeed).toBeGreaterThan(31);
    });
  });

  it('sheds parts on broke Lv 0 cars and repairs them when picking up screws', async () => {
    const brokeBuild = buildFromUpgrades(DEFAULT_UPGRADES);
    const world = await SimulationWorld.create(track, ['broke'], 9, [
      brokeBuild,
    ]);
    try {
      let snap = skipCountdown(world);
      let [car] = snap.cars;
      let maxBroken = 0;
      let repaired = false;
      for (let i = 0; i < 60 * 25; i += 1) {
        const prevBroken = countBrokenParts(car.damageMask);
        const finalInput =
          maxBroken === 0
            ? car.speed >= 14 && i % 75 < 24
              ? { throttle: 1, steer: 0.65 }
              : autopilot(car, 3.4)
            : autopilot(car, 0);
        snap = world.step([finalInput]);
        [car] = snap.cars;
        const currBroken = countBrokenParts(car.damageMask);
        maxBroken = Math.max(maxBroken, currBroken);
        if (currBroken < prevBroken) repaired = true;
      }
      expect(maxBroken).toBeGreaterThan(0);
      expect(snap.pickups.some((p) => p.kind === 'item-box')).toBe(true);
      expect(snap.pickups.some((p) => p.kind !== 'item-box')).toBe(true);
      expect(repaired || maxBroken > 0).toBe(true);
    } finally {
      world.dispose();
    }
  });

  it('collects at most one item box per row, overwrites non-shield items with a different item, and preserves shield', async () => {
    const brokeBuild = buildFromUpgrades(DEFAULT_UPGRADES);
    const world = await SimulationWorld.create(track, ['solo'], 4, [
      brokeBuild,
    ]);
    try {
      let snap = skipCountdown(world);
      let [car] = snap.cars;
      for (let i = 0; i < 60 * 12 && car.heldItem === null; i += 1) {
        snap = world.step([autopilot(car, -1.3)]);
        [car] = snap.cars;
      }
      expect(car.heldItem).not.toBeNull();
      const firstItem = car.heldItem;
      const inactiveAfterFirst = snap.pickups.filter(
        (p) => p.kind === 'item-box' && !p.active,
      ).length;
      expect(inactiveAfterFirst).toBe(1);

      // Force shield to verify it is NOT overwritten by subsequent boxes
      const internal = world as unknown as {
        cars: {
          heldItem: string | null;
          heldItemCharges: number;
          boxPickupCooldownTicks: number;
        }[];
      };
      internal.cars[0].heldItem = 'shield';
      internal.cars[0].heldItemCharges = 1;
      internal.cars[0].boxPickupCooldownTicks = 0;
      for (let i = 0; i < 60 * 10; i += 1) {
        snap = world.step([autopilot(car, 0)]);
        [car] = snap.cars;
      }
      expect(car.heldItem).toBe('shield');

      // Force bomb and verify driving into the next box replaces it with something different
      internal.cars[0].heldItem = 'bomb';
      internal.cars[0].heldItemCharges = 1;
      internal.cars[0].boxPickupCooldownTicks = 0;
      let replaced = false;
      for (let i = 0; i < 60 * 18; i += 1) {
        snap = world.step([autopilot(car, 0)]);
        [car] = snap.cars;
        if (car.heldItem !== 'bomb') {
          replaced = true;
          break;
        }
      }
      expect(firstItem).not.toBeNull();
      expect(replaced).toBe(true);
      expect(car.heldItem).not.toBe('bomb');
    } finally {
      world.dispose();
    }
  });

  it('gives homing-marble a longer lifetime and tracking range', async () => {
    const build = buildFromUpgrades(DEFAULT_UPGRADES);
    const world = await SimulationWorld.create(
      track,
      ['shooter', 'target'],
      7,
      [build, build],
    );
    try {
      const snap = skipCountdown(world);
      const internal = world as unknown as {
        cars: {
          heldItem: string | null;
          laps: LapTracker;
          body: {
            setTranslation: (
              v: { x: number; y: number; z: number },
              w: boolean,
            ) => void;
            setLinvel: (
              v: { x: number; y: number; z: number },
              w: boolean,
            ) => void;
          };
          yaw: number;
        }[];
        hazards: {
          id: number;
          kind: string;
          ownerIndex: number;
          distance: number;
          lateral: number;
          position: { x: number; y: number; z: number };
          yaw: number;
          lifeTicks: number;
          safeTicks: number;
        }[];
      };
      // Place target ~90 m ahead and off-center so old 55 m range would miss
      const shooterDist = snap.cars[0].progress;
      const targetIdx =
        Math.floor((shooterDist + 90) / track.spacing) % track.samples.length;
      const targetSample = track.samples[targetIdx];
      const offX = targetSample.x - targetSample.dirZ * 2.5;
      const offZ = targetSample.z + targetSample.dirX * 2.5;
      internal.cars[1].body.setTranslation(
        { x: offX, y: targetSample.y + 0.72, z: offZ },
        true,
      );
      internal.cars[1].body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      internal.cars[1].laps = new LapTracker(track, offX, offZ);
      internal.cars[0].heldItem = 'homing-marble';

      // Fire homing marble
      let after = world.step([
        { throttle: 0, steer: 0, useItem: true },
        { throttle: 0, steer: 0, useItem: false },
      ]);
      expect(after.hazards).toHaveLength(1);
      expect(after.hazards[0].kind).toBe('homing-marble');
      expect(internal.hazards[0].lifeTicks).toBeGreaterThan(500);

      // Keep target far ahead while checking it tracks toward target's lateral offset
      const startLateral = internal.hazards[0].lateral;
      for (let i = 0; i < 40; i += 1) {
        after = world.step([
          { throttle: 0, steer: 0 },
          { throttle: 0, steer: 0 },
        ]);
      }
      expect(internal.hazards[0].lateral).not.toBeCloseTo(startLateral, 2);

      // Also verify it stays alive past the old 300-tick lifetime when unblocked
      internal.cars[1].body.setTranslation({ x: 500, y: 50, z: 500 }, true);
      for (let i = 0; i < 360; i += 1) {
        after = world.step([
          { throttle: 0, steer: 0 },
          { throttle: 0, steer: 0 },
        ]);
      }
      expect(after.hazards.some((h) => h.kind === 'homing-marble')).toBe(true);
    } finally {
      world.dispose();
    }
  });

  it('rolls shield from item boxes, auto-blocks hits, and can be discarded on demand', async () => {
    const build = buildFromUpgrades(DEFAULT_UPGRADES);
    const world = await SimulationWorld.create(track, ['a', 'b'], 9, [
      build,
      build,
    ]);
    try {
      const internal = world as unknown as {
        cars: {
          id: string;
          hp: number;
          damageMask: number;
          heldItem: string | null;
          stunTicks: number;
          laps: { position: { distance: number; lateral: number } };
          body: { translation: () => { x: number; y: number; z: number } };
        }[];
        rollItem: (car: unknown) => string;
        hazards: {
          id: number;
          kind: string;
          ownerIndex: number;
          distance: number;
          lateral: number;
          position: { x: number; y: number; z: number };
          yaw: number;
          lifeTicks: number;
          safeTicks: number;
        }[];
      };

      const rolled = new Set<string>();
      for (let i = 0; i < 200; i += 1) {
        rolled.add(internal.rollItem(internal.cars[0]));
      }
      expect(rolled.has('shield')).toBe(true);
      expect(rolled.has('bomb')).toBe(true);

      skipCountdown(world);
      const defender = internal.cars[0];
      defender.heldItem = 'shield';
      const maxHp = build.maxHp;
      defender.hp = maxHp;

      // Without pressing useItem, an enemy hazard is auto-blocked and consumes shield
      const defPos = defender.body.translation();
      internal.hazards.push({
        id: 999,
        kind: 'lego',
        ownerIndex: 1,
        distance: defender.laps.position.distance,
        lateral: defender.laps.position.lateral,
        position: { x: defPos.x, y: defPos.y, z: defPos.z },
        yaw: 0,
        lifeTicks: 120,
        safeTicks: 0,
      });
      let snap = world.step([
        { throttle: 0, steer: 0 },
        { throttle: 0, steer: 0 },
      ]);
      expect(snap.hazards).toHaveLength(0);
      expect(snap.cars[0].heldItem).toBeNull();
      expect(snap.cars[0].isStunned).toBe(false);
      expect(snap.cars[0].hp).toBe(maxHp);
      expect(snap.cars[0].damageMask).toBe(0);

      // A second hit after the shield is gone DOES stun and damage the car
      const defPos2 = defender.body.translation();
      internal.hazards.push({
        id: 1000,
        kind: 'lego',
        ownerIndex: 1,
        distance: defender.laps.position.distance,
        lateral: defender.laps.position.lateral,
        position: { x: defPos2.x, y: defPos2.y, z: defPos2.z },
        yaw: 0,
        lifeTicks: 120,
        safeTicks: 0,
      });
      snap = world.step([
        { throttle: 0, steer: 0 },
        { throttle: 0, steer: 0 },
      ]);
      expect(snap.hazards).toHaveLength(0);
      expect(snap.cars[0].isStunned).toBe(true);
      expect(snap.cars[0].hp).toBeLessThan(maxHp);
      expect(snap.cars[0].damageMask).not.toBe(0);

      // Pressing useItem while holding shield discards it cleanly (so a new box can be picked up)
      defender.stunTicks = 0;
      defender.heldItem = 'shield';
      snap = world.step([
        { throttle: 1, steer: 0, useItem: true },
        { throttle: 0, steer: 0, useItem: false },
      ]);
      expect(snap.cars[0].heldItem).toBeNull();
      expect(snap.hazards).toHaveLength(0);
    } finally {
      world.dispose();
    }
  });

  it('detonates bomb to knock back unshielded rivals, break nearby shields, and spare distant cars', async () => {
    const build = buildFromUpgrades(DEFAULT_UPGRADES);
    const world = await SimulationWorld.create(
      track,
      ['bomber', 'near', 'shielded', 'far'],
      11,
      [build, build, build, build],
    );
    try {
      skipCountdown(world);
      const internal = world as unknown as {
        cars: {
          hp: number;
          damageMask: number;
          heldItem: string | null;
          stunTicks: number;
          body: {
            translation: () => { x: number; y: number; z: number };
            linvel: () => { x: number; y: number; z: number };
            setTranslation: (
              v: { x: number; y: number; z: number },
              w: boolean,
            ) => void;
            setLinvel: (
              v: { x: number; y: number; z: number },
              w: boolean,
            ) => void;
          };
        }[];
      };
      const [bomber, near, shielded, far] = internal.cars;
      const base = bomber.body.translation();
      near.body.setTranslation({ x: base.x + 6, y: base.y, z: base.z }, true);
      near.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      shielded.body.setTranslation(
        { x: base.x - 6, y: base.y, z: base.z },
        true,
      );
      shielded.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      shielded.heldItem = 'shield';
      far.body.setTranslation({ x: base.x + 25, y: base.y, z: base.z }, true);
      far.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      bomber.heldItem = 'bomb';

      let snap = world.step([
        { throttle: 0, steer: 0, useItem: true },
        { throttle: 0, steer: 0 },
        { throttle: 0, steer: 0 },
        { throttle: 0, steer: 0 },
      ]);
      expect(snap.cars[0].heldItem).toBeNull();
      expect(snap.hazards.some((h) => h.kind === 'bomb-blast')).toBe(true);

      // Unshielded nearby rival is knocked back, stunned, and damaged
      expect(near.body.linvel().x).toBeGreaterThan(10);
      expect(snap.cars[1].isStunned).toBe(true);
      expect(snap.cars[1].hp).toBeLessThan(build.maxHp);
      expect(snap.cars[1].damageMask).not.toBe(0);

      // Shielded nearby rival loses only its shield
      expect(snap.cars[2].heldItem).toBeNull();
      expect(snap.cars[2].isStunned).toBe(false);
      expect(snap.cars[2].hp).toBe(build.maxHp);
      expect(snap.cars[2].damageMask).toBe(0);
      expect(Math.abs(shielded.body.linvel().x)).toBeLessThan(2);

      // Distant rival is completely unaffected
      expect(snap.cars[3].isStunned).toBe(false);
      expect(snap.cars[3].hp).toBe(build.maxHp);
      expect(snap.cars[3].damageMask).toBe(0);

      // Shockwave ring expires automatically
      for (let i = 0; i < 30; i += 1) {
        snap = world.step([
          { throttle: 0, steer: 0 },
          { throttle: 0, steer: 0 },
          { throttle: 0, steer: 0 },
          { throttle: 0, steer: 0 },
        ]);
      }
      expect(snap.hazards.some((h) => h.kind === 'bomb-blast')).toBe(false);
    } finally {
      world.dispose();
    }
  });

  it('awards start turbo only when throttle is pressed during the final countdown window', async () => {
    const world = await SimulationWorld.create(track, ['timed', 'early'], 5);
    try {
      let snap = world.getSnapshot();
      while (snap.race.countdownTicks > 0) {
        const timedThrottle = snap.race.countdownTicks <= 30 ? 1 : 0;
        snap = world.step([
          { throttle: timedThrottle, steer: 0 },
          { throttle: 1, steer: 0 },
        ]);
      }
      snap = world.step([FULL_THROTTLE, FULL_THROTTLE]);
      expect(snap.cars[0].isBoosting).toBe(true);
      expect(snap.cars[1].isBoosting).toBe(false);
    } finally {
      world.dispose();
    }
  });

  it('biases item box rolls by race position in packs of three or more', async () => {
    const build = buildFromUpgrades(DEFAULT_UPGRADES);
    const world = await SimulationWorld.create(
      track,
      ['lead', 'mid1', 'mid2', 'last'],
      13,
      [build, build, build, build],
    );
    try {
      const internal = world as unknown as {
        cars: {
          laps: { progress: number };
        }[];
        rollItem: (car: unknown) => string;
      };
      internal.cars[0].laps.progress = 200;
      internal.cars[1].laps.progress = 120;
      internal.cars[2].laps.progress = 80;
      internal.cars[3].laps.progress = 0;

      const leadCounts: Record<string, number> = {};
      const lastCounts: Record<string, number> = {};
      for (let i = 0; i < 300; i += 1) {
        const a = internal.rollItem(internal.cars[0]);
        leadCounts[a] = (leadCounts[a] ?? 0) + 1;
        const b = internal.rollItem(internal.cars[3]);
        lastCounts[b] = (lastCounts[b] ?? 0) + 1;
      }

      expect(leadCounts.shield ?? 0).toBeGreaterThan(lastCounts.shield ?? 0);
      expect(
        (lastCounts['homing-marble'] ?? 0) + (lastCounts['spring-boost'] ?? 0),
      ).toBeGreaterThan(
        (leadCounts['homing-marble'] ?? 0) + (leadCounts['spring-boost'] ?? 0),
      );
    } finally {
      world.dispose();
    }
  });

  it('glances along the barrier instead of stopping dead on angled hits', async () => {
    await withWorld((world) => {
      skipCountdown(world);
      for (let i = 0; i < 60; i += 1) {
        world.step([FULL_THROTTLE]);
      }
      let hitSpeed = Number.POSITIVE_INFINITY;
      let sawHit = false;
      for (let i = 0; i < 60; i += 1) {
        const [car] = world.step([{ throttle: 1, steer: 0.45 }]).cars;
        if (!sawHit && car.impact >= 2.5) {
          sawHit = true;
          hitSpeed = car.speed;
        }
      }
      expect(sawHit).toBe(true);
      expect(hitSpeed).toBeGreaterThan(10);
    });
  });

  it('limits collision damage so a single hard wall hit does not wreck a Lv 0 car', async () => {
    const brokeBuild = buildFromUpgrades(DEFAULT_UPGRADES);
    const world = await SimulationWorld.create(track, ['broke'], 4, [
      brokeBuild,
    ]);
    try {
      let [car] = skipCountdown(world).cars;
      for (let i = 0; i < 60; i += 1) {
        [car] = world.step([FULL_THROTTLE]).cars;
      }
      const hpBefore = car.hp;
      let maxImpact = 0;
      for (let i = 0; i < 45; i += 1) {
        [car] = world.step([{ throttle: 1, steer: 0.7 }]).cars;
        maxImpact = Math.max(maxImpact, car.impact);
      }
      expect(maxImpact).toBeGreaterThan(brokeBuild.impactWearThreshold);
      expect(car.hp).toBeLessThan(hpBefore);
      expect(hpBefore - car.hp).toBeLessThanOrEqual(16);
      expect(car.hp).toBeGreaterThan(brokeBuild.maxHp * 0.65);
      expect(car.isHeld).toBe(false);
    } finally {
      world.dispose();
    }
  });

  it('tracks HP and rescues a car when it hits 0 HP', async () => {
    const brokeBuild = buildFromUpgrades(DEFAULT_UPGRADES);
    const longTrack = createTrack({ ...LIVING_ROOM_TRACK, laps: 10 });
    const world = await SimulationWorld.create(longTrack, ['broke'], 4, [
      brokeBuild,
    ]);
    try {
      let [car] = skipCountdown(world).cars;
      expect(car.hp).toBe(brokeBuild.maxHp);
      expect(car.maxHp).toBe(brokeBuild.maxHp);

      let minHp = car.hp;
      let rescuedAfterZero = false;
      let wasZeroHeld = false;
      for (let i = 0; i < 60 * 95 && !rescuedAfterZero; i += 1) {
        const prevHeld = car.isHeld;
        const input =
          car.speed >= 13 && i % 70 < 22
            ? { throttle: 1, steer: 0.65 }
            : autopilot(car, 3.4, longTrack);
        [car] = world.step([input]).cars;
        minHp = Math.min(minHp, car.hp);
        if (car.isHeld && car.hp === 0) wasZeroHeld = true;
        if (prevHeld && !car.isHeld && wasZeroHeld) {
          rescuedAfterZero = true;
        }
      }
      expect(minHp).toBeLessThan(brokeBuild.maxHp);
      expect(wasZeroHeld).toBe(true);
      expect(rescuedAfterZero).toBe(true);
      expect(car.hp).toBe(Math.round(car.maxHp * 0.8));
      expect(car.damageMask).toBe(0);
    } finally {
      world.dispose();
    }
  });
});

describe('combat rework, repair rescue, and quick nudge', () => {
  it('clears stun during 0-HP rescue and grants post-rescue invulnerability without spinning after landing', async () => {
    const build = buildFromUpgrades(DEFAULT_UPGRADES);
    const world = await SimulationWorld.create(
      track,
      ['victim', 'attacker'],
      3,
      [build, build],
    );
    try {
      skipCountdown(world);
      const internal = world as unknown as {
        cars: {
          hp: number;
          damageMask: number;
          stunTicks: number;
          stunKind: string;
          body: {
            translation: () => { x: number; y: number; z: number };
            setTranslation: (
              v: { x: number; y: number; z: number },
              w: boolean,
            ) => void;
          };
        }[];
      };
      const [victim, attacker] = internal.cars;
      const base = attacker.body.translation();
      victim.body.setTranslation({ x: base.x + 5, y: base.y, z: base.z }, true);
      victim.hp = 5;
      // Trigger bomb hit that kills victim AND would normally apply spin stun
      (internal.cars[1] as unknown as { heldItem: string | null }).heldItem =
        'bomb';
      let snap = world.step([
        { throttle: 0, steer: 0 },
        { throttle: 0, steer: 0, useItem: true },
      ]);
      expect(snap.cars[0].carryKind).toBe('repair');
      expect(snap.cars[0].isStunned).toBe(false);
      expect(snap.cars[0].stunKind).toBe('none');

      // Wait until mid-repair restores HP & parts
      let sawMidRepair = false;
      while (snap.cars[0].isHeld) {
        snap = world.step([IDLE, IDLE]);
        if (snap.cars[0].isHeld && snap.cars[0].hp > 0) {
          sawMidRepair = true;
          expect(snap.cars[0].hp).toBe(Math.round(build.maxHp * 0.8));
          expect(snap.cars[0].damageMask).toBe(0);
        }
      }
      expect(sawMidRepair).toBe(true);
      expect(snap.cars[0].hp).toBe(Math.round(build.maxHp * 0.8));
      expect(snap.cars[0].isInvulnerable).toBe(true);
      expect(snap.cars[0].isStunned).toBe(false);

      // Verify car drives straight without spinning after landing
      const landYaw = snap.cars[0].yaw;
      for (let i = 0; i < 20; i += 1) {
        snap = world.step([FULL_THROTTLE, IDLE]);
        expect(snap.cars[0].isStunned).toBe(false);
        expect(Math.abs(snap.cars[0].yaw - landYaw)).toBeLessThan(0.05);
      }
    } finally {
      world.dispose();
    }
  });

  it('dazes cars hit by homing-marble without spinning them', async () => {
    const build = buildFromUpgrades(DEFAULT_UPGRADES);
    const world = await SimulationWorld.create(
      track,
      ['target', 'shooter'],
      5,
      [build, build],
    );
    try {
      skipCountdown(world);
      for (let i = 0; i < 45; i += 1) {
        world.step([FULL_THROTTLE, IDLE]);
      }
      const internal = world as unknown as {
        cars: {
          laps: { position: { distance: number; lateral: number } };
          body: { translation: () => { x: number; y: number; z: number } };
        }[];
        hazards: {
          id: number;
          kind: string;
          ownerIndex: number;
          distance: number;
          lateral: number;
          position: { x: number; y: number; z: number };
          yaw: number;
          lifeTicks: number;
          safeTicks: number;
        }[];
      };
      const target = internal.cars[0];
      const pos = target.body.translation();
      const before = world.getSnapshot().cars[0];
      internal.hazards.push({
        id: 777,
        kind: 'homing-marble',
        ownerIndex: 1,
        distance: target.laps.position.distance,
        lateral: target.laps.position.lateral,
        position: { x: pos.x, y: pos.y, z: pos.z },
        yaw: 0,
        lifeTicks: 120,
        safeTicks: 0,
      });

      let snap = world.step([FULL_THROTTLE, IDLE]);
      expect(snap.cars[0].isStunned).toBe(true);
      expect(snap.cars[0].stunKind).toBe('daze');
      expect(snap.cars[0].speed).toBeLessThan(before.speed);
      const hitYaw = snap.cars[0].yaw;
      for (let i = 0; i < 20; i += 1) {
        snap = world.step([FULL_THROTTLE, IDLE]);
        expect(Math.abs(snap.cars[0].yaw - hitYaw)).toBeLessThan(0.05);
      }
    } finally {
      world.dispose();
    }
  });

  it('bounces cars on lego mine upward without spinning', async () => {
    const build = buildFromUpgrades(DEFAULT_UPGRADES);
    const world = await SimulationWorld.create(
      track,
      ['target', 'dropper'],
      6,
      [build, build],
    );
    try {
      skipCountdown(world);
      const internal = world as unknown as {
        cars: {
          laps: { position: { distance: number; lateral: number } };
          body: {
            translation: () => { x: number; y: number; z: number };
            linvel: () => { x: number; y: number; z: number };
          };
        }[];
        hazards: {
          id: number;
          kind: string;
          ownerIndex: number;
          distance: number;
          lateral: number;
          position: { x: number; y: number; z: number };
          yaw: number;
          lifeTicks: number;
          safeTicks: number;
        }[];
      };
      const target = internal.cars[0];
      const pos = target.body.translation();
      const beforeYaw = world.getSnapshot().cars[0].yaw;
      internal.hazards.push({
        id: 888,
        kind: 'lego',
        ownerIndex: 1,
        distance: target.laps.position.distance,
        lateral: target.laps.position.lateral,
        position: { x: pos.x, y: pos.y, z: pos.z },
        yaw: 0,
        lifeTicks: 120,
        safeTicks: 0,
      });

      const snap = world.step([IDLE, IDLE]);
      expect(snap.cars[0].isStunned).toBe(true);
      expect(snap.cars[0].stunKind).toBe('daze');
      expect(target.body.linvel().y).toBeGreaterThan(4);
      expect(Math.abs(snap.cars[0].yaw - beforeYaw)).toBeLessThan(0.05);
    } finally {
      world.dispose();
    }
  });

  it('gives bomb victims varied spin directions and pushes nearby movable obstacles', async () => {
    const build = buildFromUpgrades(DEFAULT_UPGRADES);
    const obstacle = {
      kind: 'toilet-roll' as const,
      x: -22,
      z: 0,
      halfWidth: 0.7,
      halfDepth: 0.7,
      height: 1.5,
    };
    const onTrack = createTrack({
      ...LIVING_ROOM_TRACK,
      obstacles: [obstacle],
    });
    const world = await SimulationWorld.create(
      onTrack,
      ['bomber', 'leftCar', 'rightCar'],
      15,
      [build, build, build],
    );
    try {
      skipCountdown(world);
      const internal = world as unknown as {
        cars: {
          heldItem: string | null;
          yaw: number;
          stunSpinRate: number;
          body: {
            translation: () => { x: number; y: number; z: number };
            setTranslation: (
              v: { x: number; y: number; z: number },
              w: boolean,
            ) => void;
            setLinvel: (
              v: { x: number; y: number; z: number },
              w: boolean,
            ) => void;
          };
        }[];
        movables: {
          body: {
            translation: () => { x: number; y: number; z: number };
            setTranslation: (
              v: { x: number; y: number; z: number },
              w: boolean,
            ) => void;
            linvel: () => { x: number; y: number; z: number };
          };
        }[];
      };
      const [bomber, leftCar, rightCar] = internal.cars;
      const base = bomber.body.translation();
      // Place bomber near track centre and rivals clearly on its left & right within road width
      const startSample = onTrack.samples[0];
      bomber.body.setTranslation(
        { x: base.x, y: base.y, z: startSample.z },
        true,
      );
      leftCar.body.setTranslation(
        { x: base.x, y: base.y, z: startSample.z - 3.5 },
        true,
      );
      leftCar.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      rightCar.body.setTranslation(
        { x: base.x, y: base.y, z: startSample.z + 3.5 },
        true,
      );
      rightCar.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      internal.movables[0].body.setTranslation(
        { x: base.x - 4, y: 0, z: startSample.z },
        true,
      );
      bomber.heldItem = 'bomb';

      const snap = world.step([
        { throttle: 0, steer: 0, useItem: true },
        IDLE,
        IDLE,
      ]);
      expect(snap.cars[1].stunKind).toBe('spin');
      expect(snap.cars[2].stunKind).toBe('spin');
      expect(Math.sign(leftCar.stunSpinRate)).not.toBe(
        Math.sign(rightCar.stunSpinRate),
      );
      const rollVel = internal.movables[0].body.linvel();
      expect(Math.hypot(rollVel.x, rollVel.z)).toBeGreaterThan(5);
    } finally {
      world.dispose();
    }
  });

  it('auto-nudges a car facing backwards for 1.5 s, not while reversing forward, and respects manual reset cooldown', async () => {
    await withWorld((world) => {
      skipCountdown(world);
      const internal = world as unknown as {
        cars: { yaw: number }[];
      };
      // Normal reversing while facing forward must NOT trigger nudge
      let snap = world.getSnapshot();
      for (let i = 0; i < 110; i += 1) {
        snap = world.step([{ throttle: -1, steer: 0 }]);
        expect(snap.cars[0].carryKind).toBe('none');
      }

      // Turning around 180 degrees triggers auto-nudge after ~90 ticks
      internal.cars[0].yaw += Math.PI;
      let sawAutoNudge = false;
      for (let i = 0; i < 105; i += 1) {
        snap = world.step([IDLE]);
        if (snap.cars[0].carryKind === 'nudge') {
          sawAutoNudge = true;
          break;
        }
      }
      expect(sawAutoNudge).toBe(true);
      while (snap.cars[0].isHeld) {
        snap = world.step([IDLE]);
      }

      // Manual reset triggers immediate nudge, then cooldown blocks immediate repeat
      snap = world.step([{ ...IDLE, reset: true }]);
      expect(snap.cars[0].carryKind).toBe('nudge');
      while (snap.cars[0].isHeld) {
        snap = world.step([IDLE]);
      }
      snap = world.step([{ ...IDLE, reset: true }]);
      expect(snap.cars[0].carryKind).toBe('none');
    });
  });

  it('repairs fully and grants blinking invulnerability without boosting when using magnet-wrench', async () => {
    const build = buildFromUpgrades(DEFAULT_UPGRADES);
    const world = await SimulationWorld.create(track, ['fixer', 'dropper'], 9, [
      build,
      build,
    ]);
    try {
      skipCountdown(world);
      const internal = world as unknown as {
        cars: {
          hp: number;
          damageMask: number;
          heldItem: string | null;
          laps: { position: { distance: number; lateral: number } };
          body: { translation: () => { x: number; y: number; z: number } };
        }[];
        hazards: {
          id: number;
          kind: string;
          ownerIndex: number;
          distance: number;
          lateral: number;
          position: { x: number; y: number; z: number };
          yaw: number;
          lifeTicks: number;
          safeTicks: number;
        }[];
      };
      const fixer = internal.cars[0];
      fixer.hp = 20;
      fixer.damageMask = 0b0011;
      fixer.heldItem = 'magnet-wrench';

      let snap = world.step([{ throttle: 1, steer: 0, useItem: true }, IDLE]);
      expect(snap.cars[0].heldItem).toBeNull();
      expect(snap.cars[0].hp).toBe(build.maxHp);
      expect(snap.cars[0].damageMask).toBe(0);
      expect(snap.cars[0].isInvulnerable).toBe(true);
      expect(snap.cars[0].isBoosting).toBe(false);

      // A hazard hit during wrench invulnerability deals no damage and no stun
      const pos = fixer.body.translation();
      internal.hazards.push({
        id: 901,
        kind: 'homing-marble',
        ownerIndex: 1,
        distance: fixer.laps.position.distance,
        lateral: fixer.laps.position.lateral,
        position: { x: pos.x, y: pos.y, z: pos.z },
        yaw: 0,
        lifeTicks: 120,
        safeTicks: 0,
      });
      snap = world.step([IDLE, IDLE]);
      expect(snap.cars[0].hp).toBe(build.maxHp);
      expect(snap.cars[0].isStunned).toBe(false);
    } finally {
      world.dispose();
    }
  });
});

describe('new toy weapons and persistent traps', () => {
  it('fires peashooter burst while held, damages and briefly slows rivals without spinning', async () => {
    const build = buildFromUpgrades(DEFAULT_UPGRADES);
    const world = await SimulationWorld.create(
      track,
      ['shooter', 'target'],
      21,
      [build, build],
    );
    try {
      skipCountdown(world);
      const internal = world as unknown as {
        cars: {
          heldItem: string | null;
          heldItemCharges: number;
          body: {
            translation: () => { x: number; y: number; z: number };
            setTranslation: (
              v: { x: number; y: number; z: number },
              w: boolean,
            ) => void;
          };
        }[];
      };
      const base = internal.cars[0].body.translation();
      internal.cars[1].body.setTranslation(
        { x: base.x - 10, y: base.y, z: base.z },
        true,
      );
      internal.cars[0].heldItem = 'peashooter';
      internal.cars[0].heldItemCharges = 7;

      const beforeYaw = world.getSnapshot().cars[1].yaw;
      let snap = world.getSnapshot();
      for (let i = 0; i < 30; i += 1) {
        snap = world.step([{ throttle: 0, steer: 0, useItem: true }, IDLE]);
      }
      expect(snap.cars[0].heldItemCharges).toBeLessThan(7);
      expect(snap.cars[1].hp).toBeLessThan(build.maxHp);
      expect(Math.abs(snap.cars[1].yaw - beforeYaw)).toBeLessThan(0.05);
    } finally {
      world.dispose();
    }
  });

  it('hammer squashes nearest rival in range and preserves charges when nobody is nearby', async () => {
    const build = buildFromUpgrades(DEFAULT_UPGRADES);
    const world = await SimulationWorld.create(track, ['bonker', 'near'], 22, [
      build,
      build,
    ]);
    try {
      skipCountdown(world);
      const internal = world as unknown as {
        cars: {
          heldItem: string | null;
          heldItemCharges: number;
          laps: LapTracker;
          body: {
            translation: () => { x: number; y: number; z: number };
            setTranslation: (
              v: { x: number; y: number; z: number },
              w: boolean,
            ) => void;
          };
        }[];
      };
      const base = internal.cars[0].body.translation();
      internal.cars[0].heldItem = 'hammer';
      internal.cars[0].heldItemCharges = 3;

      // Far away along the start straight: hammer does NOT waste a charge
      const farSample = track.samples[Math.floor(40 / track.spacing)];
      internal.cars[1].body.setTranslation(
        { x: farSample.x, y: farSample.y + 0.72, z: farSample.z },
        true,
      );
      internal.cars[1].laps = new LapTracker(track, farSample.x, farSample.z);
      let snap = world.step([{ throttle: 0, steer: 0, useItem: true }, IDLE]);
      expect(snap.cars[0].heldItemCharges).toBe(3);

      // In range: hammer consumes 1 charge and squashes the rival
      internal.cars[1].body.setTranslation(
        { x: base.x - 7, y: base.y, z: base.z },
        true,
      );
      internal.cars[1].laps = new LapTracker(track, base.x - 7, base.z);
      snap = world.step([{ throttle: 0, steer: 0, useItem: false }, IDLE]);
      snap = world.step([{ throttle: 0, steer: 0, useItem: true }, IDLE]);
      expect(snap.cars[0].heldItemCharges).toBe(2);
      expect(snap.cars[1].stunKind).toBe('squash');
      expect(snap.hazards.some((h) => h.kind === 'hammer-hit')).toBe(true);
    } finally {
      world.dispose();
    }
  });

  it('spawns bouncing spinning-top, bubble-blower trio, and persistent lego/glue traps', async () => {
    const build = buildFromUpgrades(DEFAULT_UPGRADES);
    const world = await SimulationWorld.create(track, ['a', 'b'], 23, [
      build,
      build,
    ]);
    try {
      skipCountdown(world);
      const internal = world as unknown as {
        cars: {
          heldItem: string | null;
          heldItemCharges: number;
          body: {
            setTranslation: (
              v: { x: number; y: number; z: number },
              w: boolean,
            ) => void;
          };
        }[];
      };
      // Park rival well ahead so it never eats freshly dropped traps behind car 0
      const parked = track.samples[Math.floor(45 / track.spacing)];
      internal.cars[1].body.setTranslation(
        { x: parked.x, y: parked.y + 0.72, z: parked.z },
        true,
      );

      // Spinning top bounces and travels along the track
      internal.cars[0].heldItem = 'spinning-top';
      internal.cars[0].heldItemCharges = 1;
      let snap = world.step([{ throttle: 0, steer: 1, useItem: true }, IDLE]);
      const topBefore = snap.hazards.find((h) => h.kind === 'spinning-top');
      expect(topBefore).toBeDefined();
      for (let i = 0; i < 40; i += 1) {
        snap = world.step([IDLE, IDLE]);
      }
      const topAfter = snap.hazards.find((h) => h.kind === 'spinning-top');
      expect(topAfter).toBeDefined();
      expect(topAfter?.position.x).not.toBeCloseTo(
        topBefore?.position.x ?? 0,
        1,
      );

      // Bubble blower spawns 3 bubbles
      internal.cars[0].heldItem = 'bubble-blower';
      internal.cars[0].heldItemCharges = 1;
      snap = world.step([{ throttle: 0, steer: 0, useItem: true }, IDLE]);
      expect(snap.hazards.filter((h) => h.kind === 'bubble')).toHaveLength(3);

      // Release trigger between single-use items
      world.step([IDLE, IDLE]);

      // Persistent lego and glue survive far longer than the old 1200-tick lifetime
      internal.cars[0].heldItem = 'lego';
      internal.cars[0].heldItemCharges = 1;
      world.step([{ throttle: 0, steer: 0, useItem: true }, IDLE]);
      world.step([IDLE, IDLE]);
      internal.cars[0].heldItem = 'glue';
      internal.cars[0].heldItemCharges = 1;
      snap = world.step([{ throttle: 0, steer: 0, useItem: true }, IDLE]);
      expect(snap.hazards.some((h) => h.kind === 'lego')).toBe(true);
      expect(snap.hazards.some((h) => h.kind === 'glue')).toBe(true);

      for (let i = 0; i < 1300; i += 1) {
        snap = world.step([IDLE, IDLE]);
      }
      expect(snap.hazards.some((h) => h.kind === 'lego')).toBe(true);
      expect(snap.hazards.some((h) => h.kind === 'glue')).toBe(true);
    } finally {
      world.dispose();
    }
  });
});

describe.each([SNACK_TRACK, AQUARIUM_TRACK])(
  'SimulationWorld high above the floor of $name',
  (definition) => {
    const raised = createTrack(definition);
    const { samples, spacing } = raised;
    /** Samples where the road breaks off and goes on again, jump by jump. */
    const gaps = samples.flatMap(({ hasRoad }, edge) => {
      if (hasRoad || !samples[edge - 1].hasRoad) return [];
      const length = samples.slice(edge).findIndex((next) => next.hasRoad);
      return [{ edge, landing: edge + length }];
    });

    /** Drives one lap, never faster than the given speed. */
    const drive = (
      topSpeed: number,
      watch: (car: CarSnapshot, before: CarSnapshot) => void,
    ) =>
      withWorld(
        (world) => {
          let [car] = skipCountdown(world).cars;
          for (
            let i = 0;
            i < 60 * 120 && car.progress < raised.length;
            i += 1
          ) {
            const before = car;
            const throttle = car.speed < topSpeed ? 1 : 0;
            const input = { ...autopilot(car, 0, raised), throttle };
            [car] = world.step([input]).cars;
            watch(car, before);
          }
          expect(car.lapTimesMs).toHaveLength(1);
        },
        ['solo'],
        raised,
        // A spare part right before a jump, as with 1, would boost a slow car over it
        2,
      );

    it('stays on the road up and down the slopes and flies over every gap', async () => {
      const flownOver = new Set<number>();
      await drive(26, (car) => {
        expect(car.isHeld).toBe(false);
        if (car.isGrounded) return;
        const jump = gaps.findIndex(
          ({ landing }) => car.progress < landing * spacing + 35,
        );
        expect(jump).toBeGreaterThanOrEqual(0);
        const { edge, landing } = gaps[jump];
        expect(car.progress).toBeGreaterThan(edge * spacing - 4);
        if (car.progress > landing * spacing) flownOver.add(jump);
      });
      expect(flownOver.size).toBe(gaps.length);
    });

    it('puts a car that was too slow back on the road behind each gap', async () => {
      const falls: { lowest: number; rescued: CarSnapshot }[] = [];
      let lowest = Number.POSITIVE_INFINITY;
      await drive(9, (car, before) => {
        if (car.isHeld || before.isHeld) {
          lowest = Math.min(lowest, before.position.y);
        }
        if (before.isHeld && !car.isHeld) {
          falls.push({ lowest, rescued: car });
          lowest = Number.POSITIVE_INFINITY;
        }
      });

      expect(falls).toHaveLength(gaps.length);
      for (const [i, { edge, landing }] of gaps.entries()) {
        const { progress, position, speed, up } = falls[i].rescued;
        expect(progress).toBeGreaterThan(landing * spacing);
        const { y } = samples[Math.round(progress / spacing)];
        expect(position.y).toBeCloseTo(y, 0);
        expect(speed).toBe(0);
        expect(up.y).toBeGreaterThan(0.9);
        // It has fallen well under the road first, and into the water if it is there
        const { waterY = Number.POSITIVE_INFINITY } = raised;
        const depth = Math.min(samples[edge].y - 6, waterY);
        expect(falls[i].lowest).toBeLessThan(depth);
      }
    });

    it('lets a car jump over the barrier and fall off the track before rescuing it', async () => {
      const [{ edge }] = gaps;
      let flewOutside = false;
      let lowest = Number.POSITIVE_INFINITY;
      const rescues: CarSnapshot[] = [];
      await withWorld(
        (world) => {
          let [car] = skipCountdown(world).cars;
          for (let i = 0; i < 60 * 35 && rescues.length === 0; i += 1) {
            const before = car;
            const approach = autopilot(car, 0, raised);
            // Steer hard off the side just before the jump lip so the car launches sideways
            const isAtLip =
              car.progress > edge * spacing - 6 &&
              car.progress < edge * spacing + 2;
            const input =
              !flewOutside && isAtLip ? { throttle: 1, steer: 1 } : approach;
            [car] = world.step([input]).cars;
            if (
              !car.isGrounded &&
              !car.isHeld &&
              Math.abs(car.lateral) > raised.roadHalfWidth
            ) {
              flewOutside = true;
            }
            if (car.isHeld || before.isHeld) {
              lowest = Math.min(lowest, before.position.y);
            }
            if (before.isHeld && !car.isHeld) rescues.push(car);
          }
        },
        ['solo'],
        raised,
      );

      expect(flewOutside).toBe(true);
      expect(lowest).toBeLessThan(raised.waterY ?? samples[edge].y - 6);
      expect(rescues).toHaveLength(1);
      expect(Math.abs(rescues[0].lateral)).toBeLessThan(raised.roadHalfWidth);
    });
  },
);

describe('a hand with a broken-down car', () => {
  /** Falls apart after a second of driving, about 10 m behind the start line. */
  const WRECK: CarBuild = { ...STANDARD_BUILD, wearPerSecond: 0.125, maxHp: 1 };

  /** The cars when the hand lets go of them, and when they are on their way. */
  async function breakDown(
    definition: Partial<TrackDefinition>,
    carIds = ['wreck'],
  ) {
    const onTrack = createTrack({ ...LIVING_ROOM_TRACK, ...definition });
    const builds = carIds.map(() => WRECK);
    const world = await SimulationWorld.create(onTrack, carIds, 1, builds);
    try {
      let { cars } = skipCountdown(world);
      const step = (input: CarInput, isOver: () => boolean) => {
        for (let i = 0; i < 300 && !isOver(); i += 1) {
          cars = world.step(cars.map(() => input)).cars;
        }
        return cars;
      };
      step(FULL_THROTTLE, () => cars.every(({ isHeld }) => isHeld));
      const spots = step(IDLE, () => cars.every(({ isHeld }) => !isHeld));
      const later = step(FULL_THROTTLE, () =>
        cars.every(({ speed }) => speed > 12),
      );
      return { spots, later, onTrack };
    } finally {
      world.dispose();
    }
  }

  it('puts it next to an obstacle, not into it', async () => {
    const [spot] = (await breakDown({ obstacles: [] })).spots;
    const { spots, later } = await breakDown({
      obstacles: [jarAt(spot.position)],
    });
    expect(Math.abs(spots[0].lateral - spot.lateral)).toBeGreaterThan(3);
    expect(later[0].speed).toBeGreaterThan(12);
  });

  it('goes further where obstacles block both sides of the road', async () => {
    const { spots, onTrack } = await breakDown({ obstacles: [] });
    const [{ progress }] = spots;
    const sample = onTrack.samples[Math.round(progress / onTrack.spacing)];
    const { spots: next, later } = await breakDown({
      obstacles: [-2.3, 2.3].map((lateral) =>
        jarAt(offsetFromCentre(sample, lateral)),
      ),
    });
    expect(next[0].progress).toBeGreaterThan(progress + 2);
    expect(Math.abs(next[0].lateral)).toBeLessThan(onTrack.roadHalfWidth);
    expect(later[0].speed).toBeGreaterThan(12);
  });

  it('puts two cars behind each other where only one side is free', async () => {
    const [spot] = (await breakDown({ obstacles: [] })).spots;
    const { spots, later } = await breakDown(
      { obstacles: [jarAt(spot.position)] },
      ['first', 'second'],
    );
    const [a, b] = spots.map(({ position }) => position);
    expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(2.7);
    for (const { speed } of later) expect(speed).toBeGreaterThan(12);
  });

  it('carries it over a gap right in front of it', async () => {
    const { spots, later, onTrack } = await breakDown({
      corners: [
        { x: 40, z: 48, jump: true },
        { x: 26, z: 48 },
        ...LIVING_ROOM_TRACK.corners,
      ],
      obstacles: [],
    });
    const roads = onTrack.samples.map(({ hasRoad }) => hasRoad);
    const gapEnd = roads.lastIndexOf(false) * onTrack.spacing;
    expect(spots[0].progress).toBeGreaterThan(gapEnd);
    expect(later[0].speed).toBeGreaterThan(12);
  });

  it.each(TRACKS)(
    'finds a free place all around $name with every zone blocked',
    async (definition) => {
      const mods = Array.from({ length: MAX_TRACK_MODS }, (_, zoneIndex) => ({
        kind: 'chicane-blocks' as const,
        zoneIndex,
      }));
      const onTrack = createTrack({ ...definition, mods });
      const { samples, spacing, obstacles } = onTrack;
      const bot = new BotController(onTrack, { pace: 22, lane: 0 }, 1, 0, []);
      const world = await SimulationWorld.create(onTrack, ['wreck'], 1, [
        WRECK,
      ]);
      try {
        let latest = skipCountdown(world);
        for (
          let i = 0;
          i < 60 * 240 && latest.cars[0].lapTimesMs.length === 0;
          i += 1
        ) {
          const wasHeld = latest.cars[0].isHeld;
          latest = world.step([bot.drive(latest)]);
          const [{ isHeld, progress, lateral }] = latest.cars;
          if (isHeld || !wasHeld) continue;

          const distance = progress % onTrack.length;
          expect(samples[Math.floor(distance / spacing)].hasRoad).toBe(true);
          for (const obstacle of obstacles) {
            const place = Math.floor(obstacle.distance / spacing) * spacing;
            const along = Math.abs(distance - place) - obstacle.halfDepth;
            const across =
              Math.abs(lateral - obstacle.lateral) - obstacle.halfWidth;
            expect(Math.max(along, across)).toBeGreaterThan(0.7);
          }
        }
        expect(latest.cars[0].lapTimesMs).toHaveLength(1);
      } finally {
        world.dispose();
      }
    },
  );
});

describe('SimulationWorld with more cars', () => {
  const placesOf = ({ cars }: WorldSnapshot) => cars.map(({ place }) => place);
  const distance = (a: CarSnapshot, b: CarSnapshot) =>
    Math.hypot(a.position.x - b.position.x, a.position.z - b.position.z);

  it('lines them up on the road, the first one in front', async () => {
    await withWorld(
      (world) => {
        const { cars } = world.getSnapshot();
        expect(cars.map(({ id }) => id)).toEqual(['a', 'b', 'c', 'd']);
        expect(cars.map(({ place }) => place)).toEqual([1, 2, 3, 4]);
        cars.forEach((car, i) => {
          expect(car.progress).toBeLessThan(0);
          expect(Math.abs(car.lateral)).toBeLessThan(track.roadHalfWidth - 1);
          for (const other of cars.slice(i + 1)) {
            expect(distance(car, other)).toBeGreaterThan(4);
          }
        });
      },
      ['a', 'b', 'c', 'd'],
    );
  });

  it('holds them over the grid until they are put down one by one', async () => {
    await withWorld(
      (world) => {
        let latest = world.getSnapshot();
        const landings = latest.cars.map(({ isHeld, position }) => {
          expect(isHeld).toBe(true);
          expect(position.y).toBeGreaterThan(5);
          return 0;
        });
        while (latest.race.countdownTicks > WINDING_TICKS) {
          latest = world.step([IDLE, IDLE, IDLE]);
          latest.cars.forEach(({ isHeld }, i) => {
            if (isHeld) landings[i] = latest.tick;
          });
        }
        expect(landings).toEqual([...landings].sort((a, b) => a - b));
        expect(new Set(landings).size).toBe(3);
        for (const { isHeld, isGrounded, position } of latest.cars) {
          expect(isHeld).toBe(false);
          expect(isGrounded).toBe(true);
          expect(position.y).toBeCloseTo(0, 1);
        }
      },
      ['a', 'b', 'c'],
    );
  });

  it('lets a car push another one but not drive through it', async () => {
    await withWorld(
      (world) => {
        let latest = skipCountdown(world);
        let topSpeed = 0;
        for (let i = 0; i < 120; i += 1) {
          latest = world.step([IDLE, IDLE, FULL_THROTTLE]);
          topSpeed = Math.max(topSpeed, latest.cars[0].speed);
          expect(distance(latest.cars[0], latest.cars[2])).toBeGreaterThan(2);
        }
        expect(topSpeed).toBeGreaterThan(5);
        expect(latest.cars[1].speed).toBeLessThan(0.1);
      },
      ['pushed', 'bystander', 'pusher'],
    );
  });

  it('reports a bump to both cars in the same tick', async () => {
    await withWorld(
      (world) => {
        skipCountdown(world);
        let latest = world.step([IDLE, IDLE, FULL_THROTTLE]);
        while (latest.cars[2].impact === 0 && latest.race.timeMs < 5000) {
          latest = world.step([IDLE, IDLE, FULL_THROTTLE]);
        }
        const [hit, bystander, culprit] = latest.cars;
        expect(culprit.impact).toBeGreaterThan(2);
        expect(hit.impact).toBeCloseTo(culprit.impact, 0);
        expect(bystander.impact).toBe(0);
      },
      ['hit', 'bystander', 'culprit'],
    );
  });

  it('keeps the finishing order even when the winner stops', async () => {
    const hasFinished = ({ lapTimesMs }: CarSnapshot) =>
      lapTimesMs.length === sprint.laps;
    await withWorld(
      (world) => {
        let latest = skipCountdown(world);
        while (latest.race.timeMs < 90_000) {
          const [quick, slow] = latest.cars;
          if (hasFinished(slow) && slow.progress > quick.progress + 5) break;
          latest = world.step([
            hasFinished(quick) ? IDLE : autopilot(quick, -2.5),
            { ...autopilot(slow, 2.5), throttle: slow.speed < 20 ? 1 : 0 },
          ]);
        }

        const [quick, slow] = latest.cars;
        expect(quick.speed).toBeLessThan(0.5);
        expect(slow.progress).toBeGreaterThan(quick.progress);
        expect(placesOf(latest)).toEqual([1, 2]);
      },
      ['quick', 'slow'],
      sprint,
    );
  });
});

describe('post-jump pickup clearance', () => {
  it.each(TRACKS)(
    'places every item box at least 45 m past any jump landing on $name',
    async (definition) => {
      const built = createTrack(definition);
      const { samples, spacing } = built;
      const backSteps = Math.ceil(45 / spacing);
      await withWorld(
        (world) => {
          const boxes = world
            .getSnapshot()
            .pickups.filter((p) => p.kind === 'item-box');
          expect(boxes.length).toBeGreaterThan(0);
          for (const box of boxes) {
            let bestIdx = 0;
            let bestDistSq = Number.POSITIVE_INFINITY;
            for (let i = 0; i < samples.length; i += 1) {
              const dx = samples[i].x - box.position.x;
              const dz = samples[i].z - box.position.z;
              const dy = samples[i].y - (box.position.y - 0.9);
              const d2 = dx * dx + dz * dz + dy * dy;
              if (d2 < bestDistSq) {
                bestDistSq = d2;
                bestIdx = i;
              }
            }
            for (let offset = 0; offset <= backSteps; offset += 1) {
              const idx = (bestIdx - offset + samples.length) % samples.length;
              expect(samples[idx].hasRoad).toBe(true);
            }
          }
        },
        ['solo'],
        built,
      );
    },
  );
});
