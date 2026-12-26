import { describe, expect, it } from 'vitest';
import { content } from '../src/content/registry';
import { collide } from '../src/sim/collision';
import { spawnEnemy } from '../src/sim/director';
import { spawnVolley, steerHoming } from '../src/sim/weapons';
import { addPlayer, createWorld, type Bullet, type World } from '../src/sim/world';

function worldAt(): World {
  return createWorld(9182);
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
  for (const bullet of [a, b]) {
    bullet.x = 0;
    bullet.z = 0;
    bullet.vx = 0;
    bullet.vz = 0;
  }
}

describe('missile and rocket tuning', () => {
  it('makes player and drone missiles interceptable physical rounds and tunes their seekers', () => {
    const world = worldAt();

    expect(volley(world, 'swarm')[0]!).toMatchObject({ hp: 1, homing: 2.8 });
    expect(volley(world, 'hunter')[0]!).toMatchObject({ hp: 1, homing: 3.6 });
    expect(volley(world, 'companion')[0]!).toMatchObject({ hp: 1, homing: 3.2 });
    expect(volley(world, 'stinger', 'enemy')[0]!).toMatchObject({ hp: 1, homing: 1.8 });

    const rockets = volley(world, 'rocket');
    expect(rockets).toHaveLength(6);
    expect(rockets.every((rocket) => rocket.hp === 1 && rocket.homing === 0)).toBe(true);
    expect(rockets.every((rocket) => rocket.life === 1.3)).toBe(true);
    expect(content.weapons.get('rocket')!.kind).toBe('bullet');
    expect(content.weapons.get('rocket')!.spread).toBe(0.85);
  });

  it('does not acquire targets behind a missile', () => {
    const world = worldAt();
    spawnEnemy(world, content.enemies.get('wasp')!, -5, 0);
    const bullet = volley(world, 'hunter')[0]!;
    steerHoming(bullet, world, 1);
    expect(bullet.vx).toBeGreaterThan(0);
  });

  it('applies difficulty homing only to enemy missiles', () => {
    const playerWorld = worldAt();
    playerWorld.difficulty = { ...playerWorld.difficulty, homing: 0.5 };
    spawnEnemy(playerWorld, content.enemies.get('wasp')!, 5, 5);
    const playerBullet = volley(playerWorld, 'hunter')[0]!;
    steerHoming(playerBullet, playerWorld, 0.1);
    expect(Math.atan2(playerBullet.vz, playerBullet.vx)).toBeCloseTo(0.36, 6);

    const enemyWorld = worldAt();
    enemyWorld.difficulty = { ...enemyWorld.difficulty, homing: 0.5 };
    const player = addPlayer(enemyWorld, 'p1', 'allrounder');
    player.x = 5;
    player.z = 5;
    const enemyBullet = volley(enemyWorld, 'stinger', 'enemy')[0]!;
    steerHoming(enemyBullet, enemyWorld, 0.1);
    expect(Math.atan2(enemyBullet.vz, enemyBullet.vx)).toBeCloseTo(0.09, 6);
  });

  it('skips energy-versus-energy interception', () => {
    const world = worldAt();
    const energy = volley(world, 'vulcan')[0]!;
    const enemyEnergy = volley(world, 'pulse', 'enemy')[0]!;
    parkTogether(energy, enemyEnergy);
    collide(world);
    expect(energy.dead).toBe(false);
    expect(enemyEnergy.dead).toBe(false);
    expect(energy.interceptCd).toBe(0);
    expect(enemyEnergy.interceptCd).toBe(0);
    expect(world.events.some((event) => event.t === 'deflect')).toBe(false);
  });
});
