import { describe, expect, it } from 'vitest';
import { content } from '../src/content/registry';
import { collide } from '../src/sim/collision';
import { hurtPlayer, damageSegment } from '../src/sim/damage';
import { spawnEnemy, startMission } from '../src/sim/director';
import { spawnVolley } from '../src/sim/weapons';
import { addPlayer, createWorld, type World } from '../src/sim/world';
import { NO_INPUT, tick, hasEvent, bulletAt, pickupAt } from './helpers';

describe('two-player co-op', () => {
  /** Two raptors, side by side: the co-op field setup. */
  const coopWorld = (): World => {
    const world = createWorld(1234);
    addPlayer(world, 'p1', 'raptor');
    addPlayer(world, 'p2', 'raptor');
    startMission(world);
    return world;
  };

  it('each seat answers to its own input only', () => {
    const world = coopWorld();
    const p1 = world.players[0]!;
    const p2 = world.players[1]!;
    tick(world, 0.5, { p2: { ...NO_INPUT, right: true } });
    expect(p2.x).toBeGreaterThan(0); // seat two flew right…
    expect(p1.x).toBe(-1.5); // …while seat one held station
    tick(world, 0.5, { p1: { ...NO_INPUT, right: true } });
    expect(p1.x).toBeGreaterThan(-1.5);
    expect(p2.x).toBeGreaterThan(0); // seat two kept its own heading
  });

  it('credits go to the seat that collects them', () => {
    const world = coopWorld();
    const p1 = world.players[0]!;
    const p2 = world.players[1]!;
    // Parked right on seat two: only it is close enough to claim.
    pickupAt(world, 'credit', p2.x + 0.4, p2.z, { value: 7 });
    tick(world, 0.5);
    expect(p2.credits).toBe(7);
    expect(p1.credits).toBe(0);
  });

  it("hit effects use the shooting seat's stats, not the first living seat", () => {
    const world = coopWorld();
    const p1 = world.players[0]!;
    const p2 = world.players[1]!;
    p1.stats.freezeChance = 0;
    p2.stats.freezeChance = 1; // force the roll for seat two only
    const e = spawnEnemy(world, content.enemies.get('wasp')!, 0, -5, 1);

    bulletAt(world, e.x, e.z, 1, { hp: 0, shooterId: 'p2' });
    collide(world);
    expect(e.freezeT).toBeGreaterThan(0);
  });

  it("a seat without cryo does not freeze with another seat's draft", () => {
    const world = coopWorld();
    const p1 = world.players[0]!;
    const p2 = world.players[1]!;
    p1.stats.freezeChance = 0;
    p2.stats.freezeChance = 1;
    const e = spawnEnemy(world, content.enemies.get('wasp')!, 0, -5, 1);

    bulletAt(world, e.x, e.z, 1, { hp: 0, shooterId: 'p1' });
    collide(world);
    expect(e.freezeT).toBe(0);
  });

  it('spawnVolley records the shooter only under current rules', () => {
    const world = coopWorld();
    const weapon = content.weapons.get('vulcan')!;
    spawnVolley(world, {
      x: 0,
      z: 0,
      angle: -Math.PI / 2,
      weapon,
      owner: 'player',
      shooterId: 'p2',
    });
    expect(world.bullets[0]!.shooterId).toBe('p2');

    world.rulesVersion = 7; // pre-shooter rules: legacy fallback must stay
    spawnVolley(world, {
      x: 0,
      z: 0,
      angle: -Math.PI / 2,
      weapon,
      owner: 'player',
      shooterId: 'p2',
    });
    expect(world.bullets.at(-1)!.shooterId).toBeUndefined();
  });

  it('friendly fire is off: a fuel blast never scorches a co-op seat', () => {
    const world = coopWorld();
    for (const p of world.players) p.invuln = 0; // spawn protection would swallow the blast
    const def = content.enemies.get('centipede')!;
    // Midway between the seats — the same setup that scorches seat one
    // in a solo run.
    const e = spawnEnemy(world, def, 0, world.players[0]!.z - 2, 1);
    const fuel = e.segments.find((s) => s.def.role === 'fuel')!;
    const before = world.players.map((p) => p.hull);
    damageSegment(world, e, fuel, 999);
    expect(fuel.dead).toBe(true);
    expect(hasEvent(world, 'blast')).toBe(true); // the blast still lights up
    expect(world.players.map((p) => p.hull)).toEqual(before); // nobody scorched
  });

  it('the run ends only when every seat is down', () => {
    const world = coopWorld();
    for (const p of world.players) p.invuln = 0;
    hurtPlayer(world, world.players[0]!, 99999);
    expect(world.players[0]!.alive).toBe(false);
    expect(world.over).toBe('none'); // seat two is still flying
    hurtPlayer(world, world.players[1]!, 99999);
    expect(world.over).toBe('gameover');
  });
});
