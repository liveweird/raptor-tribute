import { describe, expect, it } from 'vitest';
import { BIOMES } from '../src/content/data/biomes';
import { BOSSES } from '../src/content/data/bosses';
import { MISSIONS } from '../src/content/data/missions';
import { content } from '../src/content/registry';
import type { MovePattern } from '../src/content/schemas';
import { collide } from '../src/sim/collision';
import { damageBoss } from '../src/sim/damage';
import { currentMission, spawnBoss, spawnEnemy } from '../src/sim/director';
import {
  BOSS_ENTRY_DURATION,
  bossIsTransitioning,
  moveBoss,
  sampleSpline,
  type SplineSample,
} from '../src/sim/movement';
import { STEP, stepSim } from '../src/sim/sim';
import { stepBoss } from '../src/sim/systems';
import { addPlayer, createWorld } from '../src/sim/world';

const spline: Extract<MovePattern, { kind: 'spline' }> = {
  kind: 'spline',
  points: [
    [-7, 0],
    [7, 0],
    [7, 3],
    [-7, 3],
  ],
  speed: 4.5,
  loop: true,
};

describe('encounter movement fairness', () => {
  it('arc-length spline samples advance at a nearly constant speed', () => {
    const previous: SplineSample = { x: 0, z: 0, angle: 0 };
    const current: SplineSample = { x: 0, z: 0, angle: 0 };
    sampleSpline(spline, 0, previous);
    const steps: number[] = [];
    for (let distance = 0.25; distance <= 20; distance += 0.25) {
      sampleSpline(spline, distance, current);
      steps.push(Math.hypot(current.x - previous.x, current.z - previous.z));
      previous.x = current.x;
      previous.z = current.z;
    }
    expect(Math.max(...steps) / Math.min(...steps)).toBeLessThan(1.08);
  });

  it('starts the Ring Run boss after an undamaged strafer retreats without kill rewards', () => {
    const world = createWorld(41);
    world.run.missionIndex = MISSIONS.findIndex((mission) => mission.id === 'ring_run');
    world.director.waveIndex = currentMission(world).waves.length;
    const def = content.enemies.get('strafer')!;
    const enemy = spawnEnemy(world, def, 0, world.bounds.minZ - 2);
    for (let frame = 0; frame < 600; frame++) stepSim(world, STEP, {});
    expect(enemy.dead).toBe(true);
    expect(enemy.hp).toBe(enemy.maxHp);
    expect(world.enemies).toHaveLength(2);
    expect(world.enemies.every((e) => e.bossParentId === world.boss?.id)).toBe(true);
    expect(world.boss?.def.id).toBe(currentMission(world).boss);
    expect(world.run.score).toBe(0);
    expect(world.pickups).toHaveLength(0);
  });

  it('begins every boss phase at the captured position and glides into its arena anchor', () => {
    const world = createWorld(42);
    spawnBoss(world);
    const boss = world.boss!;
    const firstPhase = boss.def.phases[0]!;
    boss.phaseT = BOSS_ENTRY_DURATION;
    moveBoss(boss, firstPhase.pattern);
    expect(boss.z).toBeGreaterThan(boss.baseZ + 4);

    const x = boss.x;
    const z = boss.z;
    boss.phaseIndex = 1;
    boss.phaseT = 0;
    boss.transitionFromX = x;
    boss.transitionFromZ = z;
    moveBoss(boss, boss.def.phases[1]!.pattern);
    expect(boss.x).toBe(x);
    expect(boss.z).toBe(z);

    boss.phaseT = 1 / 60;
    moveBoss(boss, boss.def.phases[1]!.pattern);
    expect(Math.hypot(boss.x - x, boss.z - z)).toBeLessThan(0.7);
  });

  it('does not apply boss body contact during an entrance or armored phase', () => {
    const world = createWorld(43);
    const player = addPlayer(world, 'p1', 'allrounder');
    spawnBoss(world);
    const boss = world.boss!;
    player.invuln = 0;
    player.x = boss.x;
    player.z = boss.z;
    const hull = player.hull;
    collide(world);
    expect(player.hull).toBe(hull);

    boss.phaseT = BOSS_ENTRY_DURATION;
    boss.armor = 0.5;
    collide(world);
    expect(player.hull).toBe(hull);
  });
});

describe('encounter rewards and content calibration', () => {
  it('scales the opening carrier without reducing its strength in later missions', () => {
    const world = createWorld(46);
    spawnBoss(world);
    const opening = world.boss!;
    expect(opening.maxHp).toBeLessThan(opening.def.hull * 0.6);
    expect(opening.maxShield).toBeLessThan(opening.def.shield * 0.6);
    world.run.missionIndex++;
    spawnBoss(world);
    const later = world.boss!;
    expect(later.def.id).toBe(opening.def.id);
    expect(later.maxHp).toBe(later.def.hull);
    expect(later.maxShield).toBe(later.def.shield);
  });

  it('keeps phase armor through a Cryo-slowed transition', () => {
    const world = createWorld(45);
    spawnBoss(world);
    const boss = world.boss!;
    boss.phaseT = BOSS_ENTRY_DURATION;
    boss.hp = boss.maxHp * 0.6;
    boss.freezeT = 0.7;
    stepBoss(world, STEP);
    expect(boss.phaseIndex).toBe(1);
    for (let frame = 0; frame < 60; frame++) stepBoss(world, STEP);
    expect(bossIsTransitioning(boss)).toBe(true);
    expect(damageBoss(world, boss, 10)).toBe(0);
    for (let frame = 0; frame < 40; frame++) stepBoss(world, STEP);
    expect(bossIsTransitioning(boss)).toBe(false);
    expect(damageBoss(world, boss, 10)).toBe(10);
  });

  it('settles the boss bounty once before mission completion', () => {
    const world = createWorld(44);
    const player = addPlayer(world, 'p1', 'allrounder');
    spawnBoss(world);
    const boss = world.boss!;
    boss.shield = 0;
    const [minimum, maximum] = boss.def.credits;
    damageBoss(world, boss, boss.hp + 1);
    expect(world.over).toBe('mission_complete');
    expect(player.credits).toBeGreaterThanOrEqual(minimum);
    expect(player.credits).toBeLessThanOrEqual(maximum);
    expect(world.pickups.filter((pickup) => pickup.kind === 'credit')).toHaveLength(0);
    const settled = player.credits;
    damageBoss(world, boss, 1);
    expect(player.credits).toBe(settled);
  });

  it('keeps representative mission budgets modest and matches boss bodies', () => {
    const cinder = MISSIONS.find((mission) => mission.id === 'cinder_run')!;
    const verdant = MISSIONS.find((mission) => mission.id === 'verdant_sweep')!;
    const count = (mission: typeof cinder) =>
      mission.waves.flatMap((wave) => wave.spawns).reduce((sum, spawn) => sum + spawn.count, 0);
    expect(count(cinder)).toBe(35);
    expect(count(verdant)).toBe(32);
    expect(cinder.waves[1]!.at - cinder.waves[0]!.at).toBeGreaterThanOrEqual(8);

    const cinderBiome = BIOMES.find((biome) => biome.id === 'cinder_reach')!;
    expect(cinderBiome.space).toBeDefined();
    expect(cinderBiome.props.reduce((sum, prop) => sum + prop.density, 0)).toBeLessThan(0.25);
    expect(BOSSES.find((boss) => boss.id === 'iron_talon')!.radius).toBe(2);
    expect(BOSSES.find((boss) => boss.id === 'obsidian_pinnacle')!.radius).toBe(1.05);
  });
});
