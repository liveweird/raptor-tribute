import { describe, expect, it } from 'vitest';
import { content } from '../src/content/registry';
import { hurtPlayer } from '../src/sim/damage';
import { spawnEnemy } from '../src/sim/director';
import { STEP } from '../src/sim/sim';
import { spawnVolley } from '../src/sim/weapons';
import { refreshPlayerStats, shieldCap, SHIELD_PICKUP, XP_PICKUP } from '../src/sim/world';
import { tick, freshWorld, hasEvent, disarm, pickupAt } from './helpers';

describe('power-ups', () => {
  it('the shield cell tops up the Aegis pool, capped at the drafted max', () => {
    const world = freshWorld();
    disarm(world);
    const p = world.players[0]!;
    // Without the draft the cell still grants a flat scrap allowance.
    pickupAt(world, 'shield', p.x, p.z);
    tick(world, STEP);
    expect(p.shield).toBe(SHIELD_PICKUP);
    expect(p.shieldT).toBe(0); // the bubble mechanic is gone
    // With the Aegis draft the pool grows and the cell tops it up.
    world.run.draftLevels.aegis = 1;
    refreshPlayerStats(world);
    const cap = shieldCap(p);
    p.shield = Math.max(0, cap - 10);
    pickupAt(world, 'shield', p.x + 0.02, p.z);
    tick(world, STEP);
    expect(p.shield).toBe(cap); // +30 capped at the drafted max
  });

  it('an xp cell grants draft XP', () => {
    const world = freshWorld();
    disarm(world);
    const p = world.players[0]!;
    const before = world.run.xp;
    pickupAt(world, 'xp', p.x, p.z);
    tick(world, STEP);
    expect(world.run.xp).toBe(before + XP_PICKUP);
  });

  it('the speed pickup lights the overdrive timer', () => {
    const world = freshWorld();
    disarm(world);
    const p = world.players[0]!;
    pickupAt(world, 'speed', p.x, p.z);
    tick(world, STEP);
    expect(p.speedT).toBeGreaterThan(0);
  });

  it('a bomb pickup clears the field and sweeps enemy fire immediately', () => {
    const world = freshWorld();
    disarm(world);
    const p = world.players[0]!;
    const def = content.enemies.get('wasp')!;
    spawnEnemy(world, def, -4, -6, 1);
    spawnEnemy(world, def, 4, -6, 1);
    world.eBullets.push({
      x: p.x,
      z: p.z - 3,
      vx: 0,
      vz: 6,
      damage: 10,
      radius: 0.2,
      life: 5,
      owner: 'enemy',
      weaponId: 'pulse',
      pierceLeft: 0,
      shieldPierce: 0,
      hp: 1,
      interceptCd: 0,
      homing: 0,
      hit: [],
      color: '#ff6b6b',
      size: 0.16,
      dead: false,
    });
    pickupAt(world, 'powerup', p.x, p.z, { powerUpId: 'bomb' });
    tick(world, STEP);
    expect(world.enemies.length).toBe(0); // 150 damage erased the wasps
    expect(world.eBullets.length).toBe(0); // enemy fire swept
    expect(world.run.score).toBeGreaterThanOrEqual(200);
    expect(hasEvent(world, 'bomb')).toBe(true);
  });

  it('the field pickup raises the force field', () => {
    const world = freshWorld();
    disarm(world);
    const p = world.players[0]!;
    pickupAt(world, 'powerup', p.x, p.z, { powerUpId: 'field' });
    tick(world, STEP);
    expect(p.shieldT).toBeGreaterThan(0);
    expect(hasEvent(world, 'powerUp')).toBe(true);
    // Total absorption while the field burns: the hull is untouched.
    const hullBefore = p.hull;
    hurtPlayer(world, p, 50);
    expect(p.hull).toBe(hullBefore);
  });

  it('the ray pickup cuts a temporary laser corridor', () => {
    const world = freshWorld();
    disarm(world);
    const p = world.players[0]!;
    const def = content.enemies.get('wasp')!;
    const e = spawnEnemy(world, def, p.x, p.z - 6, 1); // straight up-field
    pickupAt(world, 'powerup', p.x, p.z, { powerUpId: 'ray' });
    tick(world, STEP);
    expect(p.rayT).toBeGreaterThan(0);
    tick(world, 0.5); // the corridor chunks the wasp
    expect(e.hp).toBeLessThan(e.maxHp);
  });

  it('the cloak pickup holds aimed fire and loses missile lock', () => {
    const world = freshWorld();
    disarm(world);
    const p = world.players[0]!;
    pickupAt(world, 'powerup', p.x, p.z, { powerUpId: 'cloak' });
    tick(world, STEP);
    expect(p.cloakT).toBeGreaterThan(0);
    // An aimed enemy right next to the player holds its volley…
    const def = content.enemies.get('sidewinder')!;
    spawnEnemy(world, def, p.x + 2, p.z - 4, 1);
    // …and a stinger missile loses its seeker.
    const missile = content.weapons.get('stinger')!;
    spawnVolley(world, {
      x: p.x + 3,
      z: p.z - 5,
      angle: Math.PI / 2,
      weapon: missile,
      owner: 'enemy',
    });
    tick(world, 1.5);
    // The stinger flew straight past: with the seat cloaked it never
    // regained a seeker (a locked missile would curve toward the ship).
    const stingers = world.eBullets.filter((b) => !b.dead && b.weaponId === 'stinger');
    expect(stingers.every((b) => b.vx === 0)).toBe(true);
    // The aimed sidewinder never loosed: no spit volleys at all.
    expect(world.eBullets.filter((b) => !b.dead && b.weaponId === 'spit').length).toBe(0);
  });

  it('the tractor magnet pulls pickups from further away', () => {
    const world = freshWorld();
    disarm(world);
    const p = world.players[0]!;
    // Just outside the base 5.5-unit radius: left alone…
    pickupAt(world, 'credit', p.x + 7, p.z);
    tick(world, 0.5);
    expect(world.pickups.length).toBe(1);
    // …until a magnet tier reaches it.
    world.run.draftLevels.tractor_magnet = 1;
    refreshPlayerStats(world);
    expect(p.stats.magnet).toBeCloseTo(2.5);
    tick(world, 1);
    expect(world.pickups.length).toBe(0); // magnetised and collected
  });
});
