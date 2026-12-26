import { describe, expect, it } from 'vitest';
import { content } from '../src/content/registry';
import { damageSegment } from '../src/sim/damage';
import {
  currentMission,
  directorUpdate,
  releasePendingLaunches,
  spawnEnemy,
  startMission,
} from '../src/sim/director';
import { STEP, stepSim } from '../src/sim/sim';
import { stepEnemies } from '../src/sim/systems';
import { addPlayer, createWorld, type InputState, type World } from '../src/sim/world';

const NO_INPUT: InputState = {
  up: false,
  down: false,
  left: false,
  right: false,
  fire: false,
  alt: false,
  power: false,
};

function freshWorld(): World {
  const world = createWorld(7331);
  const player = addPlayer(world, 'p1', 'allrounder');
  player.weapons.length = 0;
  startMission(world);
  world.props.length = 0;
  return world;
}

function spawnHangar(world: World) {
  const hangar = spawnEnemy(world, content.enemies.get('hangar')!, 0, -4);
  hangar.armor = 0;
  hangar.shield = 0;
  hangar.maxShield = 0;
  hangar.shieldRegen = 0;
  return hangar;
}

describe('hangar bays', () => {
  it('docks at the spline endpoint and then remains stationary', () => {
    const world = freshWorld();
    const hangar = spawnEnemy(world, content.enemies.get('hangar')!, 0, -20);
    hangar.t = 10;
    stepEnemies(world, STEP);
    expect(hangar.z).toBeCloseTo(0, 3);
    const dockedZ = hangar.z;
    stepEnemies(world, 1);
    expect(hangar.z).toBeCloseTo(dockedZ, 6);
  });

  it('queues a launch without mutating the enemy array during damage', () => {
    const world = freshWorld();
    const hangar = spawnHangar(world);
    const segment = hangar.segments[0]!;
    const hull = segment.hp;
    const before = world.enemies.length;

    damageSegment(world, hangar, segment, hull);

    expect(segment.dead).toBe(true);
    expect(world.enemies).toHaveLength(before);
    expect(world.pendingLaunches).toEqual([
      expect.objectContaining({ enemy: 'wasp', count: 3, x: segment.x, z: segment.z }),
    ]);

    releasePendingLaunches(world);

    expect(world.pendingLaunches).toHaveLength(0);
    expect(world.enemies).toHaveLength(before + 3);
    expect(world.enemies.slice(before).every((enemy) => enemy.def.id === 'wasp')).toBe(true);
  });

  it('does not launch beyond the on-screen enemy cap', () => {
    const world = freshWorld();
    const hangar = spawnHangar(world);
    const segment = hangar.segments[0]!;
    damageSegment(world, hangar, segment, segment.hp);
    for (let i = 1; i < 32; i++) {
      spawnEnemy(world, content.enemies.get('wasp')!, i % 2 === 0 ? -2 : 2, -10);
    }
    expect(world.enemies).toHaveLength(32);

    releasePendingLaunches(world);

    expect(world.enemies).toHaveLength(32);
    expect(world.pendingLaunches).toHaveLength(0);
  });

  it('culls dead entries before launch capacity accounting', () => {
    const world = freshWorld();
    const hangar = spawnHangar(world);
    for (const segment of hangar.segments) damageSegment(world, hangar, segment, segment.hp);
    expect(hangar.dead).toBe(true);
    for (let i = 0; i < 31; i++) {
      spawnEnemy(world, content.enemies.get('wasp')!, i % 2 === 0 ? -2 : 2, -10);
    }
    expect(world.enemies).toHaveLength(32);

    releasePendingLaunches(world);

    expect(world.enemies).toHaveLength(32);
    expect(world.enemies.filter((enemy) => enemy.def.id === 'wasp')).toHaveLength(32);
  });

  it('drains queued launches in the simulation after collision', () => {
    const world = freshWorld();
    const hangar = spawnHangar(world);
    const segment = hangar.segments[0]!;
    damageSegment(world, hangar, segment, segment.hp);
    expect(world.pendingLaunches).toHaveLength(1);

    stepSim(world, STEP, { p1: NO_INPUT });

    expect(world.pendingLaunches).toHaveLength(0);
    expect(world.enemies.some((enemy) => enemy.def.id === 'wasp')).toBe(true);
  });

  it('spawns hangars in wave schedule', () => {
    const world = freshWorld();
    const waves = currentMission(world).waves;
    const index = waves.findIndex((wave) => wave.spawns.some((spawn) => spawn.enemy === 'hangar'));
    expect(index).toBeGreaterThanOrEqual(0);
    world.director.waveIndex = index;
    world.director.clock = waves[index]!.at;
    directorUpdate(world, 0);
    expect(world.enemies.some((enemy) => enemy.def.id === 'hangar')).toBe(true);
  });
});
