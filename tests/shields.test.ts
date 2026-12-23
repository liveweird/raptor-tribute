import { describe, expect, it } from 'vitest';
import { content } from '../src/content/registry';
import { damageBoss, damageEnemy, damageSegment } from '../src/sim/combat';
import { spawnBoss, spawnEnemy, startMission } from '../src/sim/director';
import { rechargeShield } from '../src/sim/shields';
import { stepPlayers } from '../src/sim/systems';
import { STEP } from '../src/sim/sim';
import { spawnVolley } from '../src/sim/weapons';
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
  const world = createWorld(991);
  addPlayer(world, 'p1', 'raptor');
  startMission(world);
  world.props.length = 0;
  return world;
}

describe('entity shields', () => {
  it('absorbs damage before hull and emits a shield hit', () => {
    const world = freshWorld();
    const enemy = spawnEnemy(world, content.enemies.get('warden')!, 0, 0);
    enemy.armor = 0;
    enemy.shield = 20;
    enemy.maxShield = 20;
    enemy.shieldRegen = 0;

    const dealt = damageEnemy(world, enemy, 30);

    expect(dealt).toBe(30);
    expect(enemy.shield).toBe(0);
    expect(enemy.hp).toBe(enemy.maxHp - 10);
    expect(enemy.shieldDelay).toBe(enemy.def.shieldRegenDelay);
    expect(world.events).toContainEqual(
      expect.objectContaining({ t: 'shieldHit', target: 'enemy' }),
    );
  });

  it('lets shield piercing bypass part of a hit without changing target pierce', () => {
    const world = freshWorld();
    const enemy = spawnEnemy(world, content.enemies.get('warden')!, 0, 0);
    enemy.armor = 0;
    enemy.shield = 20;
    enemy.maxShield = 20;
    enemy.shieldRegen = 0;

    damageEnemy(world, enemy, 20, 10);

    expect(enemy.shield).toBe(10);
    expect(enemy.hp).toBe(enemy.maxHp - 10);
  });

  it('shares one shield pool across segmented hulls', () => {
    const world = freshWorld();
    const enemy = spawnEnemy(world, content.enemies.get('centipede')!, 0, 0);
    enemy.shield = 10;
    enemy.maxShield = 10;
    enemy.shieldRegen = 0;
    const segment = enemy.segments[0]!;
    const segmentHp = segment.hp;

    damageSegment(world, enemy, segment, 20);

    expect(enemy.shield).toBe(0);
    expect(segment.hp).toBe(segmentHp - 10);
    expect(segment.dead).toBe(false);
    expect(enemy.hp).toBe(enemy.maxHp - 10);
  });

  it('recharges only after the hit delay and caps at the maximum', () => {
    const world = freshWorld();
    const enemy = spawnEnemy(world, content.enemies.get('warden')!, 0, 0);
    enemy.armor = 0;
    enemy.shield = 20;
    enemy.maxShield = 60;
    enemy.shieldRegen = 8;
    enemy.shieldDelay = 3;

    rechargeShield(enemy, 2);
    expect(enemy.shield).toBe(20);
    rechargeShield(enemy, 1);
    expect(enemy.shield).toBe(28);
    rechargeShield(enemy, 100);
    expect(enemy.shield).toBe(60);
  });

  it('applies the same absorption rules to bosses', () => {
    const world = freshWorld();
    spawnBoss(world);
    const boss = world.boss!;
    boss.armor = 0;
    boss.shield = 100;
    boss.maxShield = 100;
    boss.shieldRegen = 10;
    const hull = boss.hp;

    damageBoss(world, boss, 40);
    expect(boss.shield).toBe(60);
    expect(boss.hp).toBe(hull);
    rechargeShield(boss, 4);
    expect(boss.shield).toBe(100);
  });

  it('carries weapon and drafted piercing into player projectiles only', () => {
    const world = freshWorld();
    const railgun = content.weapons.get('railgun')!;
    spawnVolley(world, {
      x: 0,
      z: 0,
      angle: -Math.PI / 2,
      weapon: railgun,
      owner: 'player',
      shieldPierce: 3,
    });
    spawnVolley(world, {
      x: 0,
      z: 0,
      angle: -Math.PI / 2,
      weapon: railgun,
      owner: 'enemy',
      shieldPierce: 3,
    });

    expect(world.bullets[0]!.shieldPierce).toBe(railgun.shieldPierce + 3);
    expect(world.eBullets[0]!.shieldPierce).toBe(railgun.shieldPierce);
  });
});

describe('beam energy', () => {
  it('drains energy, locks out, and recharges without using projectile cooldowns', () => {
    const world = freshWorld();
    const player = world.players[0]!;
    player.weapons = ['ray'];
    player.beamEnergy.ray = 0.1;
    player.beamCooldowns.ray = 0;

    stepPlayers(world, STEP, { p1: NO_INPUT });
    expect(player.beamEnergy.ray).toBe(0);
    expect(player.beamCooldowns.ray).toBe(content.weapons.get('ray')!.cooldown);
    expect(player.beam).not.toBeNull();

    stepPlayers(world, STEP, { p1: NO_INPUT });
    expect(player.beam).toBeNull();
    expect(player.beamCooldowns.ray).toBeLessThan(content.weapons.get('ray')!.cooldown);
    expect(player.beamEnergy.ray).toBeGreaterThan(0);
  });

  it('keeps energy state independent per seat', () => {
    const world = freshWorld();
    const second = addPlayer(world, 'p2', 'raptor');
    const first = world.players[0]!;
    first.weapons = ['ray'];
    second.weapons = ['ray'];
    first.beamEnergy.ray = 10;
    second.beamEnergy.ray = 80;
    first.beamCooldowns.ray = 1;
    second.beamCooldowns.ray = 0;

    stepPlayers(world, STEP, { p1: NO_INPUT, p2: NO_INPUT });

    expect(first.beamEnergy.ray).toBeGreaterThan(10);
    expect(second.beamEnergy.ray).toBeLessThan(80);
    expect(first.beamCooldowns.ray).toBeLessThan(1);
    expect(second.beamCooldowns.ray).toBe(0);
  });

  it('uses legacy unlimited beams when replaying an old trace', () => {
    const world = freshWorld();
    world.rulesVersion = 0;
    const player = world.players[0]!;
    player.weapons = ['ray'];
    player.beamEnergy.ray = 0.1;
    player.beamCooldowns.ray = 0;

    stepPlayers(world, STEP, { p1: NO_INPUT });

    expect(player.beamEnergy.ray).toBe(0.1);
    expect(player.beamCooldowns.ray).toBe(0);
    expect(player.beam).not.toBeNull();
  });
});
