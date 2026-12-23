import { describe, expect, it } from 'vitest';
import { content } from '../src/content/registry';
import { collide } from '../src/sim/collision';
import { spawnEnemy } from '../src/sim/director';
import { spawnVolley, steerHoming } from '../src/sim/weapons';
import {
  addPlayer,
  createWorld,
  HANGAR_RULES_VERSION,
  SIM_RULES_VERSION,
  type Bullet,
  type World,
} from '../src/sim/world';

function worldAt(rulesVersion = SIM_RULES_VERSION): World {
  const world = createWorld(9182);
  world.rulesVersion = rulesVersion;
  return world;
}

function volley(
  world: World,
  weaponId: string,
  owner: 'player' | 'enemy' = 'player',
  angle = 0,
): Bullet[] {
  const pool = owner === 'player' ? world.bullets : world.eBullets;
  const start = pool.length;
  spawnVolley(world, {
    x: 0,
    z: 0,
    angle,
    weapon: content.weapons.get(weaponId)!,
    owner,
  });
  return pool.slice(start);
}

function parkTogether(a: Bullet, b: Bullet): void {
  for (const bullet of [a, b]!) {
    bullet.x = 0;
    bullet.z = 0;
    bullet.vx = 0;
    bullet.vz = 0;
  }
}

describe('missile and rocket tuning', () => {
  it('makes player and drone missiles energy rounds and tunes their seekers', () => {
    const world = worldAt();

    expect(volley(world, 'swarm')[0]!).toMatchObject({ hp: 0, homing: 2.8 });
    expect(volley(world, 'hunter')[0]!).toMatchObject({ hp: 0, homing: 3.6 });
    expect(volley(world, 'companion')[0]!).toMatchObject({ hp: 0, homing: 3.2 });
    expect(volley(world, 'stinger', 'enemy')[0]!).toMatchObject({ hp: 1, homing: 1.8 });

    const rockets = volley(world, 'rocket');
    expect(rockets).toHaveLength(6);
    expect(rockets.every((rocket) => rocket.hp === 1 && rocket.homing === 0)).toBe(true);
    expect(rockets.every((rocket) => rocket.life === 1.3)).toBe(true);
    expect(content.weapons.get('rocket')!.kind).toBe('bullet');
    expect(content.weapons.get('rocket')!.spread).toBe(0.85);
  });

  it('retains pre-tuning projectile stats for older replay rules', () => {
    const world = worldAt(HANGAR_RULES_VERSION);

    expect(volley(world, 'swarm')[0]!).toMatchObject({ hp: 1, homing: 3.4 });
    expect(volley(world, 'hunter')[0]!).toMatchObject({ hp: 1, homing: 4.5 });
    expect(volley(world, 'companion')[0]!).toMatchObject({ hp: 1, homing: 4.2 });
    expect(volley(world, 'stinger', 'enemy')[0]!).toMatchObject({ hp: 1, homing: 2 });
    expect(volley(world, 'rocket').every((rocket) => rocket.life === 1.8)).toBe(true);
  });

  it('does not acquire targets behind tuned missiles but preserves legacy homing', () => {
    const current = worldAt();
    spawnEnemy(current, content.enemies.get('wasp')!, -5, 0);
    const currentBullet = volley(current, 'hunter')[0]!;
    steerHoming(currentBullet, current, 1);
    expect(currentBullet.vx).toBeGreaterThan(0);

    const legacy = worldAt(HANGAR_RULES_VERSION);
    spawnEnemy(legacy, content.enemies.get('wasp')!, -5, 0);
    const legacyBullet = volley(legacy, 'hunter')[0]!;
    steerHoming(legacyBullet, legacy, 1);
    expect(legacyBullet.vx).toBeLessThan(0);
  });

  it('applies difficulty homing only to enemy missiles in tuned rules', () => {
    const playerWorld = worldAt();
    playerWorld.difficulty = { ...playerWorld.difficulty, homing: 0.5 };
    spawnEnemy(playerWorld, content.enemies.get('wasp')!, 5, 5);
    const playerBullet = volley(playerWorld, 'hunter')[0]!;
    steerHoming(playerBullet, playerWorld, 0.1);
    expect(Math.atan2(playerBullet.vz, playerBullet.vx)).toBeCloseTo(0.36, 6);

    const enemyWorld = worldAt();
    enemyWorld.difficulty = { ...enemyWorld.difficulty, homing: 0.5 };
    const player = addPlayer(enemyWorld, 'p1', 'raptor');
    player.x = 5;
    player.z = 5;
    const enemyBullet = volley(enemyWorld, 'stinger', 'enemy')[0]!;
    steerHoming(enemyBullet, enemyWorld, 0.1);
    expect(Math.atan2(enemyBullet.vz, enemyBullet.vx)).toBeCloseTo(0.09, 6);
  });

  it('skips energy-versus-energy interception only in tuned rules', () => {
    const current = worldAt();
    const currentEnergy = volley(current, 'vulcan')[0]!;
    const currentEnemyEnergy = volley(current, 'pulse', 'enemy')[0]!;
    parkTogether(currentEnergy, currentEnemyEnergy);
    collide(current);
    expect(currentEnergy.dead).toBe(false);
    expect(currentEnemyEnergy.dead).toBe(false);
    expect(currentEnergy.interceptCd).toBe(0);
    expect(currentEnemyEnergy.interceptCd).toBe(0);
    expect(current.events.some((event) => event.t === 'deflect')).toBe(false);

    const legacy = worldAt(HANGAR_RULES_VERSION);
    const legacyEnergy = volley(legacy, 'vulcan')[0]!;
    const legacyEnemyEnergy = volley(legacy, 'pulse', 'enemy')[0]!;
    parkTogether(legacyEnergy, legacyEnemyEnergy);
    collide(legacy);
    expect(legacyEnergy.interceptCd).toBeGreaterThan(0);
    expect(legacyEnemyEnergy.interceptCd).toBeGreaterThan(0);
    expect(legacy.events.some((event) => event.t === 'deflect')).toBe(true);
  });
});
