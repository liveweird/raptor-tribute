import { describe, expect, it } from 'vitest';
import { ReplayRecorder, replayMission, type ReplayData } from '../src/sim/replay';
import { startMission } from '../src/sim/director';
import { STEP, stepSim } from '../src/sim/sim';
import {
  addPlayer,
  createWorld,
  SIM_RULES_VERSION,
  type InputState,
  type World,
} from '../src/sim/world';

const NO_INPUT: InputState = {
  up: false,
  down: false,
  left: false,
  right: false,
  fire: false,
  alt: false,
  power: false,
};

function recordBeamMission(): { world: World; data: ReplayData } {
  const world = createWorld(4242);
  const player = addPlayer(world, 'p1', 'allrounder');
  player.weapons = ['ray'];
  player.cooldowns.ray = 0;
  const recorder = ReplayRecorder.begin(world, 4242, 'pilot');
  startMission(world);
  recorder.recordSpawn('centipede', 0, -4);
  for (let i = 0; i < 120; i++) {
    const inputs = { p1: NO_INPUT };
    recorder.capture(inputs);
    stepSim(world, STEP, inputs);
  }
  return { world, data: recorder.data() };
}

function recordMissileMission(): ReplayData {
  const world = createWorld(8129);
  const player = addPlayer(world, 'p1', 'allrounder');
  player.weapons = ['swarm', 'hunter', 'rocket'];
  player.cooldowns.swarm = 0;
  player.cooldowns.hunter = 0;
  player.cooldowns.rocket = 0;
  player.maxHull = 100000;
  player.hull = 100000;
  world.run.xpLevel = 1000000;
  const recorder = ReplayRecorder.begin(world, 8129, 'pilot');
  startMission(world);
  recorder.recordSpawn('hellstorm', 0, -4);
  recorder.recordSpawn('wasp', 3, -8);
  for (let i = 0; i < 120; i++) {
    const inputs = { p1: { ...NO_INPUT, fire: true } };
    recorder.capture(inputs);
    stepSim(world, STEP, inputs);
  }
  return recorder.data();
}

describe('replay rules compatibility (current-only sunset)', () => {
  it('round-trips shield and beam state at the current rules version', () => {
    const { data } = recordBeamMission();
    expect(data.rulesVersion).toBe(SIM_RULES_VERSION);

    const result = replayMission(data);

    expect(result.ok).toBe(true);
    expect(result.hash).toBe(data.hash);
    expect(result.world.rulesVersion).toBe(SIM_RULES_VERSION);
  });

  it('round-trips hangar destruction and its launched fighters', () => {
    const world = createWorld(2024);
    const player = addPlayer(world, 'p1', 'allrounder');
    player.weapons = ['vulcan'];
    player.stats.damageMult = 1000;
    player.stats.fireRateMult = 50;
    player.maxHull = 100000;
    player.hull = 100000;
    world.run.xpLevel = 1000000;
    const recorder = ReplayRecorder.begin(world, 2024, 'pilot');
    startMission(world);
    recorder.recordSpawn('hangar', 0, 4);
    let launched = false;
    for (let i = 0; i < 180; i++) {
      const inputs = { p1: NO_INPUT };
      recorder.capture(inputs);
      stepSim(world, STEP, inputs);
      launched ||= world.enemies.some((enemy) => enemy.def.id === 'wasp');
    }
    expect(launched).toBe(true);

    const data = recorder.data();
    const result = replayMission(data);

    expect(result.ok).toBe(true);
    expect(result.hash).toBe(data.hash);
    expect(result.world.enemies.some((enemy) => enemy.def.id === 'wasp')).toBe(true);
  });

  it('round-trips a missile mission at the current rules version', () => {
    const data = recordMissileMission();
    const result = replayMission(data);

    expect(result.ok).toBe(true);
    expect(result.world.rulesVersion).toBe(SIM_RULES_VERSION);
  });

  it.each(Array.from({ length: SIM_RULES_VERSION }, (_, version) => version))(
    'rejects traces recorded at superseded rules version %i',
    (rulesVersion) => {
      const { data } = recordBeamMission();
      const stale = { ...data, rulesVersion };
      expect(replayMission(stale).ok).toBe(false);
    },
  );

  it('rejects unknown future rules versions instead of silently mis-replaying', () => {
    const { data } = recordBeamMission();
    expect(replayMission({ ...data, rulesVersion: SIM_RULES_VERSION + 1 }).ok).toBe(false);
  });

  it('rejects traces with no rules version, no journal, or a v1 format', () => {
    const { data } = recordBeamMission();
    const withoutVersion = { ...data } as Partial<ReplayData>;
    delete withoutVersion.rulesVersion;
    expect(replayMission(withoutVersion as ReplayData).ok).toBe(false);
    const withoutJournal = { ...data } as Partial<ReplayData>;
    delete withoutJournal.events;
    expect(replayMission(withoutJournal as ReplayData).ok).toBe(false);
    const v1 = { ...data, version: 1 } as unknown as ReplayData;
    expect(replayMission(v1).ok).toBe(false);
  });
});
