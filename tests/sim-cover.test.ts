import { describe, expect, it } from 'vitest';
import { content } from '../src/content/registry';
import { PropSchema } from '../src/content/schemas';
import { collide } from '../src/sim/collision';
import { stepBullets } from '../src/sim/bullets';
import { spawnEnemy, stepProps } from '../src/sim/director';
import { STEP } from '../src/sim/sim';
import { addPlayer, createWorld, HP_BAR_DURATION } from '../src/sim/world';
import { tick, freshWorld, hasEvent, bulletAt, disarm } from './helpers';

describe('destructible cover', () => {
  it('seeds three collider sizes with space between them and distinct drift profiles', () => {
    const world = freshWorld();
    const mirror = freshWorld();
    const seeded = world.props.map(({ def, x, z }) => ({ def, x, z }));
    const rocks = seeded.filter((p) => p.def.drift);
    expect(new Set(rocks.map((p) => p.def.radius)).size).toBe(3);
    expect(rocks).toHaveLength(5);
    for (let i = 0; i < seeded.length; i++) {
      const { x, z, def } = seeded[i]!;
      expect(x - def.radius).toBeGreaterThan(world.bounds.minX);
      expect(x + def.radius).toBeLessThan(world.bounds.maxX);
      for (const other of seeded.slice(i + 1)) {
        expect(Math.hypot(x - other.x, z - other.z)).toBeGreaterThan(def.radius + other.def.radius);
      }
    }

    for (let i = 0; i < 60; i++) {
      world.time += STEP;
      mirror.time += STEP;
      stepProps(world, STEP);
      stepProps(mirror, STEP);
    }
    expect(world.props).toEqual(mirror.props);
    const travel = (id: string) => {
      const index = seeded.findIndex((p) => p.def.id === id);
      expect(world.props[index]!.x).not.toBe(seeded[index]!.x);
      return world.props[index]!.z - seeded[index]!.z;
    };
    expect(travel('rock_shard')).toBeGreaterThan(travel('rock'));
    expect(travel('rock')).toBeGreaterThan(travel('rock_boulder'));
  });

  it('cover drifts down-field and is replenished from the top', () => {
    const world = freshWorld();
    disarm(world);
    const before = world.props.map((p) => p.z);
    tick(world, 2);
    // Survivors have all drifted down-field.
    for (const [i, p] of world.props.entries()) {
      if (before[i] !== undefined) expect(p.z).toBeGreaterThan(before[i]);
    }
    // Push one piece off the bottom edge: it is culled and replaced.
    const count = world.props.length;
    world.props[0]!.z = world.bounds.maxZ + 5;
    tick(world, 1);
    expect(world.props.length).toBe(count);
    expect(world.props.some((p) => p.z < world.bounds.minZ)).toBe(true);
  });

  it('keeps drifting colliders separate when a shard catches a boulder', () => {
    const world = freshWorld();
    const shard = world.props.find((p) => p.def.id === 'rock_shard')!;
    const boulder = world.props.find((p) => p.def.id === 'rock_boulder')!;
    shard.x = boulder.x = 0;
    boulder.z = -5;
    const separation = shard.def.radius + boulder.def.radius;
    shard.z = boulder.z - separation - 0.1;
    world.props = [boulder, shard];
    for (let i = 0; i < 180; i++) {
      world.time += STEP;
      stepProps(world, STEP);
      expect(Math.hypot(shard.x - boulder.x, shard.z - boulder.z)).toBeGreaterThanOrEqual(
        separation - 1e-8,
      );
    }
  });

  it('cover lights an energy bar when hit and lets it fade', () => {
    const world = freshWorld();
    disarm(world);
    const prop = world.props[0]!;
    bulletAt(world, prop.x, prop.z, 10);
    tick(world, STEP);
    expect(prop.hp).toBe(prop.maxHp - 10);
    expect(prop.hpBar).toBeGreaterThan(0);
    tick(world, HP_BAR_DURATION + 0.5);
    expect(prop.hpBar).toBe(0);
  });

  it('non-blocking cover ignores bullets from both sides', () => {
    for (const owner of ['player', 'enemy'] as const) {
      const world = freshWorld();
      disarm(world);
      world.enemies.length = 0;
      world.boss = null;
      world.bullets.length = 0;
      world.eBullets.length = 0;
      const prop = world.props[0]!;
      world.props.splice(1);
      prop.def = { ...prop.def, blocksBullets: false };
      prop.x = 0;
      prop.z = 0;
      const player = world.players[0]!;
      player.x = 10;
      player.z = 10;
      player.invuln = 999;

      bulletAt(world, 0, 0, 10, { owner });
      collide(world);

      const bullets = owner === 'player' ? world.bullets : world.eBullets;
      expect(prop.hp, owner).toBe(prop.maxHp);
      expect(bullets[0]!.dead, owner).toBe(false);
    }
  });

  it('piercing rounds record cover hits instead of damaging them repeatedly', () => {
    const world = freshWorld();
    disarm(world);
    world.enemies.length = 0;
    world.boss = null;
    world.bullets.length = 0;
    world.eBullets.length = 0;
    const prop = world.props[0]!;
    world.props.splice(1);
    prop.x = 0;
    prop.z = 0;

    bulletAt(world, 0, 0, 10, { pierceLeft: Number.POSITIVE_INFINITY });
    collide(world);

    const bullet = world.bullets[0]!;
    expect(prop.hp).toBe(prop.maxHp - 10);
    expect(bullet.hit).toContain(prop.id);
    const hpAfterFirstHit = prop.hp;
    collide(world);
    expect(prop.hp).toBe(hpAfterFirstHit);
    expect(bullet.dead).toBe(false);
  });

  it('applies cover blocking to mines and orbiting drones', () => {
    for (const weaponId of ['mine', 'orbiters']) {
      const world = freshWorld();
      disarm(world);
      world.enemies.length = 0;
      world.boss = null;
      world.bullets.length = 0;
      world.eBullets.length = 0;
      const prop = world.props[0]!;
      world.props.splice(1);
      prop.x = 0;
      prop.z = 0;

      bulletAt(world, 0, 0, 10, { weaponId });
      collide(world);

      expect(prop.hp, weaponId).toBe(prop.maxHp - 10);
      expect(world.bullets[0]!.dead, weaponId).toBe(true);
    }
  });

  it('cover intercepts flak before it airbursts', () => {
    const world = freshWorld();
    disarm(world);
    world.enemies.length = 0;
    world.boss = null;
    world.bullets.length = 0;
    world.eBullets.length = 0;
    const prop = world.props[0]!;
    world.props.splice(1);
    prop.x = 0;
    prop.z = 0;
    const enemy = spawnEnemy(world, content.enemies.get('wasp')!, 0, 1, 1);
    const enemyHp = enemy.hp;
    bulletAt(world, 0, 0, 10, { weaponId: 'flak' });
    world.events.length = 0;

    stepBullets(world, STEP);
    collide(world);

    expect(prop.hp).toBe(prop.maxHp - 10);
    expect(enemy.hp).toBe(enemyHp);
    expect(world.bullets[0]!.dead).toBe(true);
    expect(hasEvent(world, 'blast')).toBe(false);
  });

  it('flak airbursts exactly once when cover is absent', () => {
    const world = freshWorld();
    disarm(world);
    world.enemies.length = 0;
    world.boss = null;
    world.bullets.length = 0;
    world.eBullets.length = 0;
    world.props.length = 0;
    const enemy = spawnEnemy(world, content.enemies.get('wasp')!, 0, 0, 1);
    bulletAt(world, 0, 0, 10, { weaponId: 'flak' });
    world.events.length = 0;

    stepBullets(world, STEP);
    collide(world);

    expect(enemy.hp).toBe(enemy.maxHp - 10);
    expect(world.events.filter((event) => event.t === 'blast')).toHaveLength(1);
    expect(
      world.events.filter((event) => event.t === 'hit' && event.target === 'enemy'),
    ).toHaveLength(1);
  });

  it('cover intercepts player fire before an overlapping enemy', () => {
    const world = freshWorld();
    disarm(world);
    world.enemies.length = 0;
    world.boss = null;
    world.bullets.length = 0;
    world.eBullets.length = 0;
    const prop = world.props[0]!;
    world.props.splice(1);
    prop.x = 0;
    prop.z = 0;
    const enemy = spawnEnemy(world, content.enemies.get('wasp')!, 0, 0, 1);
    bulletAt(world, 0, 0, 10);

    collide(world);

    expect(prop.hp).toBe(prop.maxHp - 10);
    expect(enemy.hp).toBe(enemy.maxHp);
    expect(world.bullets[0]!.dead).toBe(true);
  });

  it('airbursts an armed flak shell on its final lifetime tick', () => {
    const world = freshWorld();
    disarm(world);
    world.enemies.length = 0;
    world.boss = null;
    world.bullets.length = 0;
    world.eBullets.length = 0;
    world.props.length = 0;
    const enemy = spawnEnemy(world, content.enemies.get('wasp')!, 0, 0, 1);
    bulletAt(world, 0, 0, 10, { weaponId: 'flak', life: STEP });
    world.events.length = 0;

    stepBullets(world, STEP);
    collide(world);

    expect(hasEvent(world, 'blast')).toBe(true);
    expect(enemy.hp).toBeLessThan(enemy.maxHp);
  });

  it('enemy cover intercepts fire before player hits', () => {
    for (const blocksBullets of [true, false]) {
      const world = freshWorld();
      disarm(world);
      world.enemies.length = 0;
      world.boss = null;
      world.bullets.length = 0;
      world.eBullets.length = 0;
      const prop = world.props[0]!;
      world.props.splice(1);
      prop.x = 0;
      prop.z = 0;
      prop.def = { ...prop.def, blocksBullets };
      const player = world.players[0]!;
      player.x = 0;
      player.z = 0;
      player.invuln = 0;
      player.hull = player.maxHull;
      player.shield = 0;
      player.shieldT = 0;
      const hull = player.hull;

      bulletAt(world, 0, 0, 10, { owner: 'enemy', weaponId: 'pulse' });
      collide(world);

      expect(world.eBullets[0]!.dead).toBe(true);
      if (blocksBullets) {
        expect(prop.hp).toBe(prop.maxHp - 10);
        expect(player.hull).toBe(hull);
      } else {
        expect(prop.hp).toBe(prop.maxHp);
        expect(player.hull).toBeCloseTo(hull - 10 * world.difficulty.damage);
      }
    }
  });
});
describe('rock collisions', () => {
  it('ramming a rock hurts the hull and shatters it', () => {
    const world = freshWorld();
    disarm(world);
    const p = world.players[0]!;
    p.invuln = 0; // spawn protection would mask the collision
    const rock = content.props.get('rock')!;
    world.props.push({
      id: world.nextId++,
      def: rock,
      x: p.x,
      z: p.z,
      hp: rock.hull,
      maxHp: rock.hull,
      flash: 0,
      hpBar: 0,
      dead: false,
    });
    const hull = p.hull;
    tick(world, STEP);
    expect(p.hull).toBe(hull - rock.ramDamage);
    expect(hasEvent(world, 'propBreak')).toBe(true); // the rock shattered
    expect(p.invuln).toBeGreaterThan(0); // grace window after the ram
  });

  it('a crate bursts harmlessly when rammed', () => {
    const world = freshWorld();
    disarm(world);
    const p = world.players[0]!;
    p.invuln = 0;
    const crate = content.props.get('crate')!;
    world.props.push({
      id: world.nextId++,
      def: crate,
      x: p.x,
      z: p.z,
      hp: crate.hull,
      maxHp: crate.hull,
      flash: 0,
      hpBar: 0,
      dead: false,
    });
    const hull = p.hull;
    tick(world, STEP);
    expect(p.hull).toBe(hull); // no damage from a supply crate
    expect(hasEvent(world, 'propBreak')).toBe(true); // …but it burst anyway
  });

  it('rock damage scales with the difficulty knob', () => {
    const lost = (id: string): number => {
      const world = createWorld(9, id);
      addPlayer(world, 'p1', 'allrounder');
      const p = world.players[0]!;
      p.invuln = 0;
      const rock = content.props.get('rock')!;
      world.props.push({
        id: world.nextId++,
        def: rock,
        x: p.x,
        z: p.z,
        hp: rock.hull,
        maxHp: rock.hull,
        flash: 0,
        hpBar: 0,
        dead: false,
      });
      const hull = p.hull;
      tick(world, STEP);
      return hull - p.hull;
    };
    const base = content.props.get('rock')!.ramDamage;
    expect(lost('recruit')).toBeCloseTo(base * 0.7);
    expect(lost('ace')).toBeCloseTo(base * 1.35);
  });

  it('ram damage comes from the prop def, not its id', () => {
    const world = freshWorld();
    disarm(world);
    const p = world.players[0]!;
    p.invuln = 0;
    // An id the game has never shipped, carrying ram damage purely in data.
    const spike = PropSchema.parse({
      id: 'spike',
      name: 'Spike',
      hull: 50,
      radius: 1,
      mesh: 'pillar',
      color: '#888888',
      ramDamage: 11,
    });
    world.props.push({
      id: world.nextId++,
      def: spike,
      x: p.x,
      z: p.z,
      hp: spike.hull,
      maxHp: spike.hull,
      flash: 0,
      hpBar: 0,
      dead: false,
    });
    const hull = p.hull;
    tick(world, STEP);
    expect(p.hull).toBe(hull - 11);
    expect(hasEvent(world, 'propBreak')).toBe(true);
  });
});
