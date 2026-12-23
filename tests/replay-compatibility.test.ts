import { describe, expect, it } from 'vitest';
import { ReplayRecorder, replayMission, type ReplayData } from '../src/sim/replay';
import { startMission } from '../src/sim/director';
import { STEP, stepSim } from '../src/sim/sim';
import {
  addPlayer,
  createWorld,
  BOSS_SLOW_RULES_VERSION,
  DAMAGE_REDUCTION_RULES_VERSION,
  HANGAR_RULES_VERSION,
  MISSILE_RULES_VERSION,
  PROJECTILE_BOMB_RULES_VERSION,
  SEGMENTED_AOE_RULES_VERSION,
  SHOOTER_RULES_VERSION,
  SIM_RULES_VERSION,
  WEAPON_FIX_RULES_VERSION,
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

function recordBeamMission(rulesVersion: number): { world: World; data: ReplayData } {
  const world = createWorld(4242);
  world.rulesVersion = rulesVersion;
  const player = addPlayer(world, 'p1', 'raptor');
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

function recordMissileMission(rulesVersion: number): ReplayData {
  const world = createWorld(8129);
  world.rulesVersion = rulesVersion;
  const player = addPlayer(world, 'p1', 'raptor');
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

function makeLegacyTrace(data: ReplayData): ReplayData {
  const legacy = JSON.parse(JSON.stringify(data)) as ReplayData;
  delete legacy.rulesVersion;
  for (const seat of legacy.seats) {
    if (!seat.state) continue;
    const state = seat.state as unknown as Record<string, unknown>;
    delete state.beamEnergy;
    delete state.beamCooldowns;
    const stats = state.stats as Record<string, unknown>;
    delete stats.shieldPierce;
  }
  return legacy;
}

describe('replay rules compatibility', () => {
  it('round-trips new shield and beam state with an explicit rules version', () => {
    const { data } = recordBeamMission(SIM_RULES_VERSION);
    expect(data.rulesVersion).toBe(SIM_RULES_VERSION);

    const result = replayMission(data);

    expect(result.ok).toBe(true);
    expect(result.hash).toBe(data.hash);
  });

  it('round-trips shield-era rules version 1 without the hangar queue', () => {
    const { data } = recordBeamMission(1);

    const result = replayMission(data);

    expect(result.ok).toBe(true);
    expect(result.world.rulesVersion).toBe(1);
    expect(result.world.pendingLaunches).toHaveLength(0);
  });

  it('replays an old v2 trace with legacy beam and shield behavior', () => {
    const { data } = recordBeamMission(0);
    const legacy = makeLegacyTrace(data);

    const result = replayMission(legacy);

    expect(result.ok).toBe(true);
    expect(result.hash).toBe(legacy.hash);
    expect(result.world.rulesVersion).toBe(0);
  });

  it('accepts an explicit legacy rules version', () => {
    const { data } = recordBeamMission(0);

    const result = replayMission(data);

    expect(result.ok).toBe(true);
    expect(result.world.rulesVersion).toBe(0);
  });

  it('round-trips hangar destruction and its launched fighters', () => {
    const world = createWorld(2024);
    const player = addPlayer(world, 'p1', 'raptor');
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

  it('round-trips every released simulation rules version', () => {
    for (const rulesVersion of [
      HANGAR_RULES_VERSION,
      MISSILE_RULES_VERSION,
      WEAPON_FIX_RULES_VERSION,
      BOSS_SLOW_RULES_VERSION,
      DAMAGE_REDUCTION_RULES_VERSION,
      PROJECTILE_BOMB_RULES_VERSION,
      SHOOTER_RULES_VERSION,
      SEGMENTED_AOE_RULES_VERSION,
      SIM_RULES_VERSION,
    ]) {
      const data = recordMissileMission(rulesVersion);
      const result = replayMission(data);

      expect(result.ok).toBe(true);
      expect(result.world.rulesVersion).toBe(rulesVersion);
    }
  });

  it('rejects unknown future rules versions instead of silently mis replaying', () => {
    const { data } = recordBeamMission(SIM_RULES_VERSION);
    const future = JSON.parse(JSON.stringify(data)) as ReplayData;
    future.rulesVersion = SIM_RULES_VERSION + 1;

    expect(replayMission(future).ok).toBe(false);
  });
});
