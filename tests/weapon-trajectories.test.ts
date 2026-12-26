import { describe, expect, it } from 'vitest';
import { content } from '../src/content/registry';
import { interceptBeamOrdnance, interceptShots } from '../src/sim/bullets';
import { collide } from '../src/sim/collision';
import { detonateProjectileBomb } from '../src/sim/detonations';
import { spawnEnemy } from '../src/sim/director';
import { waveHitsCircle } from '../src/sim/wave';
import { spawnVolley } from '../src/sim/weapons';
import type { Bullet, World } from '../src/sim/world';
import { disarm, freshWorld } from './helpers';

function cleanWorld(): World {
  const world = freshWorld();
  disarm(world);
  world.enemies.length = 0;
  world.props.length = 0;
  world.bullets.length = 0;
  world.eBullets.length = 0;
  world.boss = null;
  return world;
}

function sturdyTarget(world: World, x: number, z: number) {
  const target = spawnEnemy(world, content.enemies.get('wasp')!, x, z, 1);
  target.hp = target.maxHp = 1_000;
  target.shield = target.maxShield = 0;
  target.armor = 0;
  return target;
}

function park(bullet: Bullet, x = 0, z = 0): void {
  bullet.x = x;
  bullet.z = z;
  bullet.vx = 0;
  bullet.vz = 0;
}

describe('authored weapon trajectories', () => {
  it('applies rocket impact splash around, but not twice to, the direct victim', () => {
    const world = cleanWorld();
    const direct = sturdyTarget(world, 0, 0);
    const nearby = sturdyTarget(world, 1, 0);
    const rocket = content.weapons.get('rocket')!;
    spawnVolley(world, { x: 0, z: 0, angle: 0, weapon: rocket, owner: 'player' });
    const round = world.bullets[0]!;
    world.bullets = [round];
    park(round);

    collide(world);

    expect(direct.maxHp - direct.hp).toBe(rocket.damage);
    expect(nearby.maxHp - nearby.hp).toBeCloseTo(rocket.damage * rocket.impactBlast!.damageMult);
    expect(world.events.filter((event) => event.t === 'blast')).toHaveLength(1);
  });

  it('redirects a ricochet laser to the nearest unhit hostile with retained damage', () => {
    const world = cleanWorld();
    const first = sturdyTarget(world, 0, 0);
    const nearest = sturdyTarget(world, 2, 0);
    sturdyTarget(world, 4, 0);
    const weapon = content.weapons.get('ricochet')!;
    spawnVolley(world, { x: 0, z: 0, angle: 0, weapon, owner: 'player' });
    const round = world.bullets[1]!;
    world.bullets = [round];
    round.x = round.z = 0;
    round.vx = weapon.speed!;
    round.vz = 0;

    collide(world);

    expect(first.maxHp - first.hp).toBe(weapon.damage);
    expect(round.dead).toBe(false);
    expect(round.hit).toEqual([first.id]);
    expect(round.ricochetsLeft).toBe(1);
    expect(round.damage).toBe(weapon.damage * 0.75);
    expect(round.vx).toBeGreaterThan(0);
    expect(world.events).toContainEqual({
      t: 'ricochet',
      x: 0,
      z: 0,
      targetX: nearest.x,
      targetZ: nearest.z,
      color: weapon.color,
    });
  });

  it('spawns cluster children from data with contact grace and inherited launch damage', () => {
    const world = cleanWorld();
    const target = sturdyTarget(world, 0, 0);
    const weapon = content.weapons.get('cluster_bomb')!;
    spawnVolley(world, {
      x: 0,
      z: 0,
      angle: 0,
      weapon,
      owner: 'player',
      damageMult: 2,
    });
    park(world.bullets[0]!);

    collide(world);

    const children = world.bullets.filter((bullet) => bullet.weaponId === 'clusterlet');
    expect(children).toHaveLength(weapon.split!.count);
    expect(children.every((bullet) => !bullet.dead && (bullet.armingDelay ?? 0) > 0)).toBe(true);
    expect(children.every((bullet) => bullet.damage === 50)).toBe(true);
    expect(target.maxHp - target.hp).toBe(weapon.damage * 2);
  });

  it('launches firework children as an evenly spaced radial energy ring', () => {
    const world = cleanWorld();
    const weapon = content.weapons.get('firework_bomb')!;
    spawnVolley(world, { x: 0, z: 0, angle: 0, weapon, owner: 'player' });
    detonateProjectileBomb(world, world.bullets[0]!);

    const sparks = world.bullets.filter((bullet) => bullet.weaponId === 'firework_spark');
    expect(sparks).toHaveLength(8);
    expect(sparks.every((spark) => spark.hp === 0 && (spark.armingDelay ?? 0) > 0)).toBe(true);
    expect(
      new Set(sparks.map((spark) => `${spark.vx.toFixed(3)},${spark.vz.toFixed(3)}`)).size,
    ).toBe(8);
  });

  it('uses the curved bow band instead of the legacy circular wave hitbox', () => {
    const world = cleanWorld();
    const onBow = sturdyTarget(world, 0, -0.75);
    const behind = sturdyTarget(world, 0, 2.2);
    const weapon = content.weapons.get('wave')!;
    spawnVolley(world, { x: 0, z: 0, angle: -Math.PI / 2, weapon, owner: 'player' });

    collide(world);

    expect(onBow.hp).toBeLessThan(onBow.maxHp);
    expect(behind.hp).toBe(behind.maxHp);

    const angled = cleanWorld();
    const angledBow = sturdyTarget(angled, 0.75, 0);
    const angledBehind = sturdyTarget(angled, -2.2, 0);
    spawnVolley(angled, { x: 0, z: 0, angle: 0, weapon, owner: 'player' });
    collide(angled);
    expect(angledBow.hp).toBeLessThan(angledBow.maxHp);
    expect(angledBehind.hp).toBe(angledBehind.maxHp);
  });

  it('matches the sloped wave edges and end caps', () => {
    const world = cleanWorld();
    spawnVolley(world, {
      x: 0,
      z: 0,
      angle: -Math.PI / 2,
      weapon: content.weapons.get('wave')!,
      owner: 'player',
    });
    const wave = world.bullets[0]!;

    expect(waveHitsCircle(wave, { x: -2.66, z: 0.74 }, 0.45)).toBe(true);
    expect(waveHitsCircle(wave, { x: 3.43, z: -0.68 }, 0.45)).toBe(false);
    expect(waveHitsCircle(wave, { x: 3.43, z: -0.52 }, 0.45)).toBe(true);
  });

  it('lets beams shoot down physical ordnance while energy rounds pass through', () => {
    const world = cleanWorld();
    spawnVolley(world, {
      x: 0,
      z: -2,
      angle: 0,
      weapon: content.weapons.get('rocket')!,
      owner: 'enemy',
    });
    spawnVolley(world, {
      x: 0,
      z: -2,
      angle: 0,
      weapon: content.weapons.get('firework_spark')!,
      owner: 'enemy',
    });

    interceptBeamOrdnance(world, 'player', 0, -4, 0, 0.2);

    expect(
      world.eBullets.filter((bullet) => bullet.weaponId === 'rocket').every((b) => b.dead),
    ).toBe(true);
    expect(world.eBullets.find((bullet) => bullet.weaponId === 'firework_spark')!.dead).toBe(false);
    expect(world.events.some((event) => event.t === 'blast')).toBe(false);
  });

  it('intercepts at a shockwave rim without treating its safe interior as a disc', () => {
    const world = cleanWorld();
    const shock = content.weapons.get('e_shock')!;
    const rocket = content.weapons.get('rocket')!;
    spawnVolley(world, { x: 0, z: 0, angle: 0, weapon: shock, owner: 'enemy' });
    const ring = world.eBullets[0]!;
    ring.size = ring.radius = 3;
    spawnVolley(world, { x: 0, z: 0, angle: 0, weapon: rocket, owner: 'player' });
    const inside = world.bullets[0]!;
    world.bullets = [inside];
    park(inside, 0, 0);

    interceptShots(world);
    expect(inside.dead).toBe(false);

    park(inside, 3, 0);
    inside.interceptCd = 0;
    ring.interceptCd = 0;
    interceptShots(world);
    expect(inside.dead).toBe(true);
  });
});
