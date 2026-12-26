import { describe, expect, it } from 'vitest';
import { content } from '../src/content/registry';
import { syncBossModules } from '../src/sim/boss-modules';
import { damageBoss, damageEnemy } from '../src/sim/damage';
import { currentMission, hpScale, spawnBoss } from '../src/sim/director';
import { BOSS_ENTRY_DURATION } from '../src/sim/movement';
import { STEP, stepSim } from '../src/sim/sim';
import { stepEnemies } from '../src/sim/systems';
import { addPlayer, createWorld, type EnemyEntity, type World } from '../src/sim/world';

function bossWorld(id: 'orbital_platform' | 'foundry_ship'): World {
  const world = createWorld(371);
  const missions = [...content.missions.values()];
  world.run.missionIndex = missions.findIndex((mission) => mission.boss === id);
  if (world.run.missionIndex < 0) throw new Error(`missing mission for ${id}`);
  addPlayer(world, 'p1', 'allrounder');
  spawnBoss(world);
  return world;
}

function moduleOf(world: World, id: string): EnemyEntity {
  const module = world.enemies.find((enemy) => enemy.def.id === id && !enemy.dead);
  if (!module) throw new Error(`missing boss module ${id}`);
  return module;
}

function finishEntrance(world: World): void {
  const boss = world.boss!;
  boss.phaseT = BOSS_ENTRY_DURATION;
  boss.armor = 0;
  syncBossModules(world);
}

describe('modular boss encounters', () => {
  it('spawns the orbital grid emitters at their authored hardpoints', () => {
    const world = bossWorld('orbital_platform');
    const boss = world.boss!;
    const emitters = world.enemies.filter((enemy) => enemy.def.id === 'grid_emitter');

    expect(emitters).toHaveLength(2);
    expect(emitters.map((emitter) => emitter.bossOffsetX).sort((a, b) => a! - b!)).toEqual([
      -2.55, 2.55,
    ]);
    expect(emitters.every((emitter) => emitter.bossParentId === boss.id)).toBe(true);
    expect(emitters.every((emitter) => emitter.armor > 0)).toBe(true);

    finishEntrance(world);
    boss.x = 3;
    boss.z = -12;
    syncBossModules(world);
    const [leftX, rightX] = emitters.map((emitter) => emitter.x).sort((a, b) => a - b);
    expect(leftX).toBeCloseTo(0.45);
    expect(rightX).toBeCloseTo(5.55);
    expect(emitters.every((emitter) => Math.abs(emitter.z + 11.95) < 1e-9)).toBe(true);
  });

  it('scales hardpoint durability once with the boss difficulty', () => {
    const world = createWorld(372, 'ace');
    const missions = [...content.missions.values()];
    world.run.missionIndex = missions.findIndex((mission) => mission.boss === 'orbital_platform');
    spawnBoss(world);
    const emitter = moduleOf(world, 'grid_emitter');
    const mission = currentMission(world);
    const expected = Math.round(
      emitter.def.hull * hpScale(world) * world.difficulty.hp * mission.bossDurability,
    );

    expect(emitter.maxHp).toBe(expected);
  });

  it('lets each grid emitter be destroyed independently without rewards', () => {
    const world = bossWorld('orbital_platform');
    finishEntrance(world);
    const emitters = world.enemies.filter((enemy) => enemy.def.id === 'grid_emitter');
    const [left, right] = emitters;
    const score = world.run.score;
    const xp = world.run.xp;

    damageEnemy(world, left!, left!.hp + 1);

    expect(left!.dead).toBe(true);
    expect(right!.dead).toBe(false);
    expect(world.run.score).toBe(score);
    expect(world.run.xp).toBe(xp);
    expect(world.run.comboCount).toBe(0);

    right!.fireTimer = 0;
    stepEnemies(world, 0.02);
    expect(right!.laserPhase).toBe(1);
  });

  it('protects and disarms hardpoints throughout a core transition', () => {
    const world = bossWorld('orbital_platform');
    finishEntrance(world);
    const boss = world.boss!;
    const emitter = moduleOf(world, 'grid_emitter');
    emitter.laserPhase = 1;
    emitter.laserT = 0.2;
    boss.phaseIndex = 1;
    boss.phaseT = 0;
    syncBossModules(world);
    const hp = emitter.hp;

    damageEnemy(world, emitter, 100);
    stepEnemies(world, 0.1);

    expect(emitter.hp).toBe(hp);
    expect(emitter.laserPhase).toBe(0);
    expect(emitter.laserT).toBe(0);
    expect(emitter.armor).toBeGreaterThan(0);
  });

  it('fires distinct cluster and firework payloads from the foundry bays', () => {
    const world = bossWorld('foundry_ship');
    finishEntrance(world);
    const cluster = moduleOf(world, 'cluster_bay');
    const firework = moduleOf(world, 'firework_bay');
    cluster.fireTimer = 0;
    firework.fireTimer = 0;

    stepEnemies(world, 0.02);

    expect(world.eBullets.some((bullet) => bullet.weaponId === 'cluster_bomb')).toBe(true);
    expect(world.eBullets.some((bullet) => bullet.weaponId === 'firework_bomb')).toBe(true);
    damageEnemy(world, cluster, cluster.hp + 1);
    firework.fireTimer = 0;
    stepEnemies(world, 0.02);
    expect(firework.dead).toBe(false);
    expect(world.eBullets.filter((bullet) => bullet.weaponId === 'firework_bomb')).toHaveLength(2);
  });

  it('holds a ready payload on the same tick the core enters a new phase', () => {
    const world = bossWorld('foundry_ship');
    finishEntrance(world);
    const boss = world.boss!;
    boss.hp = boss.maxHp * 0.57;
    for (const bay of world.enemies) bay.fireTimer = 0;

    stepSim(world, STEP, {});

    expect(boss.phaseIndex).toBe(1);
    expect(world.eBullets).toHaveLength(0);
    expect(world.enemies.every((bay) => bay.armor > 0)).toBe(true);
  });

  it('removes surviving bays when the foundry core is destroyed', () => {
    const world = bossWorld('foundry_ship');
    finishEntrance(world);
    const boss = world.boss!;
    boss.shield = 0;

    damageBoss(world, boss, boss.hp + 1);

    expect(
      world.enemies.filter((enemy) => enemy.bossParentId === boss.id).every((e) => e.dead),
    ).toBe(true);
    expect(world.events.filter((event) => event.t === 'missionComplete')).toHaveLength(1);
    expect(world.events.filter((event) => event.t === 'bossDown')).toHaveLength(1);
    expect(world.over).toBe('mission_complete');
  });
});
