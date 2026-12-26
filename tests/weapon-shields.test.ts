import { describe, expect, it } from 'vitest';
import { content } from '../src/content/registry';
import { damageBoss, damageEnemy, damageSegment, hurtPlayer } from '../src/sim/damage';
import { spawnBoss, spawnEnemy } from '../src/sim/director';
import { resolveShieldDamage } from '../src/sim/shields';
import { stepEnemies, stepPlayers } from '../src/sim/systems';
import { addPlayer, createWorld } from '../src/sim/world';
import type { Enemy } from '../src/content/schemas';
import { bulletAt, freshWorld, NO_INPUT } from './helpers';

describe('weapon shield and hull profiles', () => {
  it('converts multiplied shield depletion overflow back to raw damage', () => {
    expect(resolveShieldDamage(20, 10, 0, { shieldDamageMult: 2, hullDamageMult: 0.5 })).toEqual({
      shieldDamage: 20,
      hullDamage: 0,
    });
    expect(resolveShieldDamage(10, 10, 0, { shieldDamageMult: 2, hullDamageMult: 0.5 })).toEqual({
      shieldDamage: 10,
      hullDamage: 2.5,
    });
    expect(resolveShieldDamage(0, 10, 0, { shieldDamageMult: 2, hullDamageMult: 0.5 })).toEqual({
      shieldDamage: 0,
      hullDamage: 5,
    });
  });

  it('combines flat raw piercing with shield and hull multipliers', () => {
    expect(resolveShieldDamage(6, 10, 2, { shieldDamageMult: 2, hullDamageMult: 0.5 })).toEqual({
      shieldDamage: 6,
      hullDamage: 3.5,
    });
  });

  it('lets full bypass ignore an enemy shield but not armor', () => {
    const world = freshWorld();
    const enemy = spawnEnemy(world, content.enemies.get('warden')!, 0, 0);
    enemy.shield = 30;
    enemy.maxShield = 30;
    const hp = enemy.hp;

    enemy.armor = 1;
    expect(damageEnemy(world, enemy, 20, 0, { shieldBypass: true })).toBe(0);
    expect(enemy.hp).toBe(hp);
    expect(enemy.shield).toBe(30);

    enemy.armor = 0;
    damageEnemy(world, enemy, 20, 0, { shieldBypass: true, hullDamageMult: 0.75 });
    expect(enemy.shield).toBe(30);
    expect(enemy.hp).toBe(hp - 15);
    expect(world.events.filter((event) => event.t === 'shieldHit')).toHaveLength(0);
  });

  it('uses the shared profile for segmented enemies and their aggregate hull', () => {
    const world = freshWorld();
    const enemy = spawnEnemy(world, content.enemies.get('centipede')!, 0, 0);
    const segment = enemy.segments[0]!;
    enemy.shield = 10;
    enemy.maxShield = 10;
    const segmentHp = segment.hp;
    const aggregateHp = enemy.hp;

    damageSegment(world, enemy, segment, 10, 0, {
      shieldDamageMult: 2,
      hullDamageMult: 0.5,
    });

    expect(enemy.shield).toBe(0);
    expect(segment.hp).toBe(segmentHp - 2.5);
    expect(enemy.hp).toBe(aggregateHp - 2.5);
  });

  it('applies hull shaping to bosses with an exhausted shield pool', () => {
    const world = freshWorld();
    spawnBoss(world);
    const boss = world.boss!;
    boss.armor = 0;
    boss.shield = 0;
    const hp = boss.hp;

    damageBoss(world, boss, 40, 0, { shieldDamageMult: 2, hullDamageMult: 0.25 });

    expect(boss.hp).toBe(hp - 10);
    expect(boss.shieldDelay).toBe(boss.def.shieldRegenDelay);
  });

  it('keeps player invulnerability and the timed Aegis field absolute', () => {
    const world = freshWorld();
    const player = world.players[0]!;
    const hull = player.hull;
    player.shield = 20;

    player.invuln = 1;
    hurtPlayer(world, player, 50, { shieldBypass: true });
    expect(player.hull).toBe(hull);
    expect(player.shield).toBe(20);

    player.invuln = 0;
    player.shieldT = 1;
    hurtPlayer(world, player, 50, { shieldBypass: true });
    expect(player.hull).toBe(hull);
    expect(player.shield).toBe(20);
    expect(world.events).toContainEqual(
      expect.objectContaining({ t: 'shieldHit', x: player.x, z: player.z }),
    );
  });

  it('applies player defenses before bypassed hull shaping exactly once', () => {
    const world = freshWorld();
    const player = world.players[0]!;
    player.invuln = 0;
    player.shieldT = 0;
    player.shield = 20;
    player.stats.damageReduction = 0.25;
    const hull = player.hull;

    hurtPlayer(world, player, 40, { shieldBypass: true, hullDamageMult: 0.5 });

    const expected = 40 * world.difficulty.damage * 0.75 * 0.5;
    expect(player.hull).toBeCloseTo(hull - expected);
    expect(player.shield).toBe(20);
    expect(player.shieldDelay).toBe(0);
  });

  it('passes the equipped beam profile but keeps Prism Lance legacy piercing', () => {
    const ray = content.weapons.get('ray')!;
    const equippedWorld = freshWorld();
    const equippedPlayer = equippedWorld.players[0]!;
    equippedPlayer.weapons = ['ray'];
    const equippedChunk =
      ray.damage * 0.1 * equippedPlayer.stats.damageMult * equippedPlayer.stats.fireRateMult;
    const startingShield = (equippedChunk * ray.shieldDamageMult) / 2;
    const equippedTarget = spawnEnemy(
      equippedWorld,
      content.enemies.get('warden')!,
      equippedPlayer.x,
      equippedPlayer.z - 3,
    );
    equippedTarget.armor = 0;
    equippedTarget.shield = startingShield;
    equippedTarget.maxShield = startingShield;
    const equippedHull = equippedTarget.hp;
    bulletAt(equippedWorld, equippedPlayer.x, equippedPlayer.z - 1, 1, {
      owner: 'enemy',
      hp: 1,
    });

    stepPlayers(equippedWorld, 0.1, { p1: NO_INPUT });

    expect(equippedTarget.shield).toBe(0);
    expect(equippedTarget.hp).toBeCloseTo(equippedHull - (equippedChunk / 2) * ray.hullDamageMult);
    expect(equippedWorld.eBullets[0]!.dead).toBe(true);

    const prismWorld = freshWorld();
    const prismPlayer = prismWorld.players[0]!;
    prismPlayer.weapons = [];
    prismPlayer.rayT = 1;
    const prismChunk =
      ray.damage * 0.1 * prismPlayer.stats.damageMult * prismPlayer.stats.fireRateMult;
    const prismTarget = spawnEnemy(
      prismWorld,
      content.enemies.get('warden')!,
      prismPlayer.x,
      prismPlayer.z - 3,
    );
    prismTarget.armor = 0;
    prismTarget.shield = startingShield;
    prismTarget.maxShield = startingShield;
    const prismHull = prismTarget.hp;

    stepPlayers(prismWorld, 0.1, { p1: NO_INPUT });

    expect(prismTarget.shield).toBeCloseTo(startingShield - (prismChunk - 4));
    expect(prismTarget.hp).toBe(prismHull - 4);
  });

  it('turns a railgun warning corridor into one straight physical slug', () => {
    const world = freshWorld();
    const sniper = content.enemies.get('sniper')!;
    const railSentry = {
      ...sniper,
      weapon: 'railgun',
      laser: { warn: 0.01, beam: 0.2 },
    } satisfies Enemy;
    const enemy = spawnEnemy(world, railSentry, 0, -8);
    enemy.laserPhase = 1;
    enemy.laserT = 0.01;

    stepEnemies(world, 0.02);

    expect(world.eBullets).toHaveLength(1);
    expect(world.eBullets[0]).toEqual(
      expect.objectContaining({ weaponId: 'railgun', vx: expect.closeTo(0), hp: 1 }),
    );
    expect(world.eBullets[0]!.vz).toBeGreaterThan(0);
    expect(enemy.laserPhase).toBe(0);
  });

  it('lets an active enemy beam destroy physical player ordnance', () => {
    const world = freshWorld();
    const enemy = spawnEnemy(world, content.enemies.get('sniper')!, 0, -8);
    enemy.laserPhase = 2;
    enemy.laserT = 1;
    enemy.laserTick = 0.09;
    bulletAt(world, 0, 0, 1, { owner: 'player', hp: 1 });

    stepEnemies(world, 0.02);

    expect(world.bullets[0]!.dead).toBe(true);
  });

  it.each(['recruit', 'ace'])('scales warned railgun and laser cooldowns on %s', (difficulty) => {
    const world = createWorld(1, difficulty);
    addPlayer(world, 'p1', 'allrounder');
    const rail = spawnEnemy(world, content.enemies.get('rail_sentry')!, 0, -8);
    const laser = spawnEnemy(world, content.enemies.get('sniper')!, 8, -8);
    rail.laserPhase = 1;
    rail.laserT = 0.01;
    laser.laserPhase = 2;
    laser.laserT = 0.01;

    stepEnemies(world, 0.02);

    expect(rail.fireTimer).toBeCloseTo(1 / (rail.def.fireRate! * world.difficulty.fireRate));
    expect(laser.fireTimer).toBeCloseTo(1 / (laser.def.fireRate! * world.difficulty.fireRate));
  });

  it('cancels a rail warning that finishes off-field without starting a beam', () => {
    const world = freshWorld();
    const rail = spawnEnemy(world, content.enemies.get('rail_sentry')!, 0, world.bounds.minZ - 4);
    rail.laserPhase = 1;
    rail.laserT = 0.01;

    stepEnemies(world, 0.02);

    expect(rail.laserPhase).toBe(0);
    expect(world.eBullets).toHaveLength(0);
  });
});
