import { describe, expect, it } from 'vitest';
import { content } from '../src/content/registry';
import { spawnEnemy } from '../src/sim/director';
import { STEP } from '../src/sim/sim';
import { spawnVolley } from '../src/sim/weapons';
import { startMission } from '../src/sim/director';
import { addPlayer, createWorld } from '../src/sim/world';
import { bulletAt, disarm, hasEvent, NO_INPUT, tick } from './helpers';

function worldFor(shipId: string) {
  const world = createWorld(1234);
  addPlayer(world, 'p1', shipId);
  startMission(world);
  return world;
}

const pressPower = (world: ReturnType<typeof worldFor>): void => {
  tick(world, STEP, { p1: { ...NO_INPUT, power: true } });
  tick(world, STEP); // release the edge
};

describe('ship roster', () => {
  it('offers five distinct ships, each with its own weapon and ability', () => {
    expect(content.allShips.map((s) => s.id).sort()).toEqual([
      'allrounder',
      'bomber',
      'engineering',
      'interceptor',
      'prototype',
    ]);
    const abilities = new Set(content.allShips.map((s) => s.ability));
    expect(abilities.size).toBe(5);
    for (const ship of content.allShips) {
      expect(ship.defaultWeapons).toHaveLength(1);
      expect(content.weapons.has(ship.defaultWeapons[0]!)).toBe(true);
    }
    expect(new Set(content.allShips.map((s) => s.mesh)).size).toBe(5);
  });
});

describe('allrounder', () => {
  it('flies the vulcan cannon: undestroyable energy rounds', () => {
    const world = worldFor('allrounder');
    expect(world.players[0]!.weapons).toEqual(['vulcan']);
    const venom = content.weapons.get('vulcan')!;
    expect(venom.hp).toBe(0); // energy round: cannot be shot down
    world.props.length = 0;
    tick(world, 0.5);
    expect(world.bullets.length).toBeGreaterThan(0);
  });

  it('power key raises a shield and cools down', () => {
    const world = worldFor('allrounder');
    const p = world.players[0]!;
    pressPower(world);
    expect(p.shieldT).toBeGreaterThan(0);
    expect(p.abilityCd).toBeGreaterThan(0);
    const cd = p.abilityCd;
    pressPower(world); // still cooling: no refresh
    expect(p.abilityCd).toBeLessThan(cd);
  });
});

describe('engineering', () => {
  it('mining laser drains energy and chews through props in its lane', () => {
    const world = worldFor('engineering');
    const p = world.players[0]!;
    world.props.length = 0; // drop seeded cover; use one rock of our own
    const rock = content.props.get('rock')!;
    const mine = {
      id: world.nextId++,
      def: rock,
      x: p.x,
      z: p.z - 4,
      hp: rock.hull,
      maxHp: rock.hull,
      flash: 0,
      hpBar: 0,
      dead: false,
    };
    world.props.push(mine);
    tick(world, 1.0);
    expect(p.beamEnergy.mining_laser).toBeLessThan(90); // pool is draining
    expect(mine.hp).toBeLessThan(rock.hull); // debris mined
  });

  it('passive: ramming debris never damages the ship', () => {
    const world = worldFor('engineering');
    disarm(world);
    const p = world.players[0]!;
    world.props.length = 0;
    const rock = content.props.get('rock')!;
    const mine = {
      id: world.nextId++,
      def: rock,
      x: p.x,
      z: p.z,
      hp: rock.hull,
      maxHp: rock.hull,
      flash: 0,
      hpBar: 0,
      dead: false,
    };
    world.props.push(mine);
    tick(world, STEP);
    expect(p.hull).toBe(p.maxHull);
    expect(mine.dead).toBe(true); // the rock still shatters
  });
});

describe('bomber', () => {
  it('mines decelerate toward a hover', () => {
    const world = worldFor('bomber');
    const mine = content.weapons.get('ship_mine')!;
    spawnVolley(world, {
      x: 0,
      z: 5,
      angle: -Math.PI / 2,
      weapon: mine,
      owner: 'player',
      shooterId: 'p1',
    });
    const speed0 = Math.hypot(world.bullets[0]!.vx, world.bullets[0]!.vz);
    tick(world, 0.5);
    const speed1 = Math.hypot(world.bullets[0]!.vx, world.bullets[0]!.vz);
    expect(speed1).toBeLessThan(speed0);
  });

  it('power key launches a cluster bomb that bursts into smaller bombs', () => {
    const world = worldFor('bomber');
    disarm(world);
    world.props.length = 0; // no cover to detonate on early
    const p = world.players[0]!;
    // Enemy far off-axis: the cluster bomb expires mid-field, not on contact.
    const def = content.enemies.get('wasp')!;
    spawnEnemy(world, def, p.x + 8, p.z - 20, 1);
    pressPower(world);
    expect(p.abilityCd).toBeGreaterThan(0);
    expect(world.bullets.some((b) => b.weaponId === 'cluster_bomb')).toBe(true);
    tick(world, 1.3); // mother bomb fuse runs out
    expect(world.bullets.filter((b) => b.weaponId === 'clusterlet').length).toBeGreaterThan(0);
  });
});

describe('interceptor', () => {
  it('power key cloaks the ship', () => {
    const world = worldFor('interceptor');
    const p = world.players[0]!;
    pressPower(world);
    expect(p.cloakT).toBeGreaterThan(0);
    expect(p.abilityCd).toBeGreaterThan(0);
  });

  it('incinerating rockets leave a burn that ticks down', () => {
    const world = worldFor('interceptor');
    disarm(world);
    const p = world.players[0]!;
    const def = content.enemies.get('wasp')!;
    const e = spawnEnemy(world, def, p.x, p.z - 3, 1);
    bulletAt(world, e.x, e.z, 8, { weaponId: 'incinerator', shooterId: 'p1' });
    tick(world, STEP);
    expect(e.burnT).toBeGreaterThan(0);
    const hp = e.hp;
    tick(world, 1.0);
    expect(e.hp).toBeLessThan(hp); // burn ticks damage the enemy
  });
});

describe('prototype', () => {
  it('power key freezes nearby enemies so they stop moving and shooting', () => {
    const world = worldFor('prototype');
    disarm(world);
    const p = world.players[0]!;
    const def = content.enemies.get('wasp')!;
    const e = spawnEnemy(world, def, p.x, p.z - 4, 1);
    const t0 = e.t;
    pressPower(world);
    expect(e.freezeT).toBeGreaterThan(0);
    expect(hasEvent(world, 'freeze')).toBe(true);
    const bulletsBefore = world.eBullets.length;
    tick(world, 0.5);
    expect(e.t).toBe(t0); // pattern clock held
    expect(world.eBullets.length).toBe(bulletsBefore); // volley held
  });

  it('seeker missiles only acquire targets inside their short range', () => {
    const world = worldFor('prototype');
    const p = world.players[0]!;
    const seeker = content.weapons.get('seeker')!;
    expect(seeker.homingRange).toBe(10);
    world.props.length = 0;
    const def = content.enemies.get('wasp')!;
    // 12 units up-field and off-axis: inside the global 16, outside 10.
    spawnEnemy(world, def, p.x + 2, p.z - 12, 1);
    spawnVolley(world, {
      x: p.x,
      z: p.z - 0.6,
      angle: -Math.PI / 2,
      weapon: seeker,
      owner: 'player',
      shooterId: 'p1',
    });
    const missiles = world.bullets.filter((b) => b.weaponId === 'seeker');
    const before = missiles.map((b) => b.vx);
    tick(world, STEP); // one step: still outside seeker range
    expect(missiles.map((b) => b.vx)).toEqual(before); // no steering without acquisition
  });
});
