import { describe, expect, it } from 'vitest';
import { content } from '../src/content/registry';
import { collide } from '../src/sim/collision';
import { spawnBoss, spawnEnemy } from '../src/sim/director';
import { STEP } from '../src/sim/sim';
import { spawnVolley } from '../src/sim/weapons';
import { equipBonusWeapon, refreshPlayerStats, ALT_COOLDOWN, ALT_DURATION } from '../src/sim/world';
import { NO_INPUT, tick, freshWorld, hasEvent, bulletAt, disarm } from './helpers';

describe('weapons', () => {
  it('mines hover, spot a target and detonate for blast damage', () => {
    const world = freshWorld();
    disarm(world);
    const def = content.enemies.get('wasp')!;
    const e = spawnEnemy(world, def, 0, 0.4, 1);
    bulletAt(world, 0, 0, 48, { weaponId: 'mine', life: 5 });
    tick(world, STEP);
    expect(world.bullets.length).toBe(0); // the mine was consumed
    expect(hasEvent(world, 'blast')).toBe(true);
    expect(e.dead).toBe(true); // 48 blast >= wasp hull
  });

  it('mines ignore targets outside the fuse radius', () => {
    const world = freshWorld();
    disarm(world);
    const def = content.enemies.get('wasp')!;
    const e = spawnEnemy(world, def, 6, 0, 1); // well clear of the mine
    bulletAt(world, 0, 0, 48, { weaponId: 'mine', life: 5 });
    tick(world, STEP);
    expect(e.hp).toBe(e.maxHp);
    expect(hasEvent(world, 'blast')).toBe(false);
    expect(world.bullets.length).toBe(1); // the mine is still hovering
  });

  it('the prism laser cuts everything in its corridor', () => {
    const world = freshWorld();
    disarm(world);
    const p = world.players[0]!;
    p.weapons.push('ray');
    p.cooldowns.ray = 0;
    const def = content.enemies.get('wasp')!;
    const ahead = spawnEnemy(world, def, p.x, p.z - 4, 1); // in the corridor
    const behind = spawnEnemy(world, def, p.x, p.z + 2, 1); // behind — safe
    tick(world, 0.25);
    expect(ahead.hp).toBeLessThan(ahead.maxHp);
    expect(behind.hp).toBe(behind.maxHp);
    expect(p.beam).not.toBeNull();
  });

  it('volley shapes match their weapon definitions', () => {
    const world = freshWorld();
    disarm(world);
    const fire = { x: 0, z: 0, angle: -Math.PI / 2, owner: 'player' } as const;
    const rocket = content.weapons.get('rocket')!;
    spawnVolley(world, { ...fire, weapon: rocket });
    expect(world.bullets.length).toBe(6); // a wave of rockets
    const wave = content.weapons.get('wave')!;
    spawnVolley(world, { ...fire, weapon: wave });
    const w = world.bullets[world.bullets.length - 1]!;
    expect(w.pierceLeft).toBe(Number.POSITIVE_INFINITY); // pierces by definition
    expect(w.radius).toBe(wave.size); // wide wall hitbox
    // The vulcan does not pierce unless the draft says so.
    const vulcan = content.weapons.get('vulcan')!;
    spawnVolley(world, { ...fire, weapon: vulcan });
    const v = world.bullets[world.bullets.length - 1]!;
    expect(v.pierceLeft).toBe(0);
    expect(v.life).toBe(vulcan.life); // finite range by default
    const hunter = content.weapons.get('hunter')!;
    spawnVolley(world, { ...fire, weapon: hunter });
    const h = world.bullets[world.bullets.length - 1]!;
    expect(h.homing).toBeGreaterThan(0);
    // Beams never produce projectiles.
    const ray = content.weapons.get('ray')!;
    const before = world.bullets.length;
    spawnVolley(world, { ...fire, weapon: ray });
    expect(world.bullets.length).toBe(before);
  });
});
describe('vulcan specializations', () => {
  it('vulcan rounds do not pierce by default', () => {
    const world = freshWorld();
    disarm(world);
    const def = content.enemies.get('wasp')!;
    const first = spawnEnemy(world, def, -0.5, -6, 1);
    const second = spawnEnemy(world, def, 0.5, -6, 1);
    world.bullets.push({
      x: 0,
      z: -4,
      vx: 0,
      vz: -36,
      damage: 6,
      radius: 0.14,
      life: 1,
      owner: 'player',
      weaponId: 'vulcan',
      pierceLeft: 0,
      shieldPierce: 0,
      hp: 1,
      interceptCd: 0,
      homing: 0,
      hit: [],
      color: '#7df9ff',
      size: 0.14,
      dead: false,
    });
    tick(world, 0.5);
    expect(first.hp).toBeLessThan(first.maxHp);
    expect(second.hp).toBe(second.maxHp); // the round died on the first target
  });

  it('piercing vulcan rounds punch through extra targets', () => {
    const world = freshWorld();
    disarm(world);
    const p = world.players[0]!;
    world.run.draftLevels.pierce_rounds = 1;
    refreshPlayerStats(world);
    expect(p.stats.vulcanPierce).toBe(1);
    const def = content.enemies.get('wasp')!;
    const first = spawnEnemy(world, def, -0.5, -6, 1);
    const second = spawnEnemy(world, def, 0.5, -6, 1);
    world.bullets.push({
      x: 0,
      z: -4,
      vx: 0,
      vz: -36,
      damage: 6,
      radius: 0.14,
      life: 1,
      owner: 'player',
      weaponId: 'vulcan',
      pierceLeft: p.stats.vulcanPierce,
      shieldPierce: p.stats.shieldPierce,
      hp: 0,
      interceptCd: 0,
      homing: 0,
      hit: [],
      color: '#7df9ff',
      size: 0.14,
      dead: false,
    });
    tick(world, 0.5);
    expect(first.hp).toBeLessThan(first.maxHp);
    expect(second.hp).toBeLessThan(second.maxHp); // both punched through
  });

  it('venom rounds poison targets for damage over time', () => {
    const world = freshWorld();
    disarm(world);
    const p = world.players[0]!;
    world.run.draftLevels.venom = 1;
    refreshPlayerStats(world);
    expect(p.stats.poisonDps).toBe(10);
    expect(p.stats.poisonChance).toBeCloseTo(0.25);
    p.stats.poisonChance = 1; // force the roll: this test pins the DoT, not the odds
    const def = content.enemies.get('wasp')!;
    // Off to the side: the diver must not reach the player mid-test.
    const e = spawnEnemy(world, def, -8, -6, 1);
    bulletAt(world, e.x, e.z, 6, { hp: 0 }); // vulcan rounds are energy: hp 0
    tick(world, STEP);
    expect(e.poisonT).toBeGreaterThan(0);
    const hpAfterHit = e.hp;
    tick(world, 1.6); // poison ticks; the bullet expired long ago
    expect(e.hp).toBeLessThan(hpAfterHit);
    expect(e.dead).toBe(false);
  });

  it('explosive rounds detonate vulcan kills and hurt the vicinity', () => {
    const world = freshWorld();
    disarm(world);
    const p = world.players[0]!;
    world.run.draftLevels.explosive_rounds = 1;
    refreshPlayerStats(world);
    expect(p.stats.explosive).toBe(16);
    const def = content.enemies.get('wasp')!;
    const kill = spawnEnemy(world, def, 0, -8, 1);
    kill.hp = 1; // one hit finishes it
    const bystander = spawnEnemy(world, def, 1.8, -8, 1);
    const bystanderHp = bystander.hp;
    bulletAt(world, kill.x, kill.z, 50);
    tick(world, STEP);
    expect(kill.dead).toBe(true);
    expect(bystander.hp).toBeLessThan(bystanderHp); // caught in the blast
    expect(hasEvent(world, 'blast')).toBe(true);
  });
});
describe('wild weapons', () => {
  it('the railgun is a destructible physical piercing round', () => {
    const world = freshWorld();
    disarm(world);
    const rail = content.weapons.get('railgun')!;
    spawnVolley(world, { x: 0, z: 0, angle: -Math.PI / 2, weapon: rail, owner: 'player' });
    const b = world.bullets[0]!;
    expect(b.pierceLeft).toBe(Number.POSITIVE_INFINITY); // punches through
    expect(b.hp).toBe(1); // physical slug: opposing fire can intercept it
  });

  it('a piercing round damages the boss only once while overlapping', () => {
    const world = freshWorld();
    disarm(world);
    spawnBoss(world);
    const boss = world.boss!;
    boss.x = 0;
    boss.z = 0;
    boss.armor = 0;
    boss.shield = 0;
    boss.hp = boss.maxHp = 100_000;
    bulletAt(world, 0, 0, 10, {
      weaponId: 'railgun',
      hp: 0,
      pierceLeft: Number.POSITIVE_INFINITY,
    });
    const bullet = world.bullets[0]!;

    collide(world);
    expect(boss.hp).toBe(99_990);
    expect(bullet.dead).toBe(false); // piercing rounds pass through
    expect(bullet.hit).toContain(boss.id);

    // Still parked inside the boss: the second pass must not re-damage it.
    collide(world);
    expect(boss.hp).toBe(99_990);
  });

  it('a finite-pierce round spends its pierce charge on the boss', () => {
    const world = freshWorld();
    disarm(world);
    spawnBoss(world);
    const boss = world.boss!;
    boss.x = 0;
    boss.z = 0;
    boss.armor = 0;
    boss.shield = 0;
    boss.hp = boss.maxHp = 100_000;
    bulletAt(world, 0, 0, 10, { pierceLeft: 1 });
    const bullet = world.bullets[0]!;

    collide(world);
    expect(boss.hp).toBe(99_990);
    expect(bullet.pierceLeft).toBe(0);
    expect(bullet.dead).toBe(false);

    collide(world);
    expect(boss.hp).toBe(99_990); // recorded hit: no second bite
  });

  it('flak shells airburst over a target and scorch the vicinity', () => {
    const world = freshWorld();
    disarm(world);
    const def = content.enemies.get('wasp')!;
    const e = spawnEnemy(world, def, 0, -5, 1); // right in the flight path
    spawnVolley(world, {
      x: 0,
      z: 0,
      angle: -Math.PI / 2,
      weapon: content.weapons.get('flak')!,
      owner: 'player',
    });
    tick(world, 0.5);
    expect(hasEvent(world, 'blast')).toBe(true); // the shells airburst
    expect(e.hp).toBeLessThan(e.maxHp); // and the blast bites
  });

  it('boomerang plasma turns at the top of its arc and sweeps home', () => {
    const world = freshWorld();
    disarm(world);
    spawnVolley(world, {
      x: 0,
      z: 0,
      angle: -Math.PI / 2,
      weapon: content.weapons.get('boomerang')!,
      owner: 'player',
    });
    const b = world.bullets[0]!;
    tick(world, 0.5); // outbound leg: up-field
    expect(b.z).toBeLessThan(0);
    const vzOut = b.vz;
    expect(vzOut).toBeLessThan(0);
    tick(world, 1.0); // past the halfway turn
    expect(b.vz).toBeGreaterThan(0); // reversed: sweeping back down-field
  });

  it('ricochet lasers rebound off the field walls', () => {
    const world = freshWorld();
    disarm(world);
    // One round angled straight at the left wall.
    world.bullets.push({
      x: world.bounds.minX + 1,
      z: 0,
      vx: -20,
      vz: 0,
      damage: 16,
      radius: 0.14,
      life: 2,
      owner: 'player',
      weaponId: 'ricochet',
      pierceLeft: 0,
      shieldPierce: 0,
      hp: 0,
      interceptCd: 0,
      homing: 0,
      hit: [],
      color: '#00d2ff',
      size: 0.14,
      dead: false,
    });
    tick(world, 0.1); // reaches the wall and rebounds (stays clear of cover)
    const b = world.bullets[0]!;
    expect(b.vx).toBeGreaterThan(0); // reflected: now heading right
    expect(b.x).toBeGreaterThanOrEqual(world.bounds.minX); // stayed inside
  });

  it('orbiting drones take up a guard orbit and grind contacts', () => {
    const world = freshWorld();
    disarm(world);
    const p = world.players[0]!;
    spawnVolley(world, {
      x: p.x,
      z: p.z,
      angle: -Math.PI / 2,
      weapon: content.weapons.get('orbiters')!,
      owner: 'player',
    });
    expect(world.bullets.length).toBe(3); // a guarding trio
    // A wasp parked right on the guard orbit gets ground.
    const wasp = spawnEnemy(world, content.enemies.get('wasp')!, p.x + 1.6, p.z, 1);
    const hp0 = wasp.hp;
    tick(world, 0.5);
    expect(wasp.hp).toBeLessThan(hp0); // ground by the orbiting drones
    // The drones hold their orbit around the ship.
    for (const b of world.bullets) {
      expect(Math.hypot(b.x - p.x, b.z - p.z)).toBeCloseTo(1.6, 0);
    }
  });

  it('the wild weapons are all unlockable in the shop', () => {
    for (const id of ['railgun', 'flak', 'boomerang', 'ricochet', 'orbiters']) {
      const unlock = [...content.upgrades.values()].find((u) => u.weapon === id);
      expect(unlock, `${id} unlock`).toBeDefined();
      expect(unlock!.maxLevel).toBe(1);
    }
  });
});
describe('alt fire', () => {
  it('alt fire is off by default and engages while the key is held', () => {
    const world = freshWorld();
    disarm(world);
    const p = world.players[0]!;
    tick(world, STEP);
    expect(p.altActive).toBe(false);
    tick(world, STEP, { p1: { ...NO_INPUT, alt: true } });
    expect(p.altActive).toBe(true);
    tick(world, STEP); // released
    expect(p.altActive).toBe(false);
  });

  it('alt fire overruns every gun in its own flavour — vulcan and the bonus weapon', () => {
    const world = freshWorld();
    const p = world.players[0]!;
    equipBonusWeapon(p, 'scatter');
    // Overrun vulcan + the bonus weapon, not the ship's own default.
    p.weapons = ['vulcan', 'scatter'];
    p.cooldowns = { vulcan: 0, scatter: 0 };
    const vulcan = content.weapons.get('vulcan')!;
    const scatter = content.weapons.get('scatter')!;
    tick(world, STEP, { p1: { ...NO_INPUT, alt: true } });
    // Each gun reloads at its own alt rate: vulcan shreds faster, scatter
    // keeps its cadence — its flavour is the wider cone.
    expect(p.cooldowns.vulcan).toBeCloseTo(1 / (vulcan.fireRate! * vulcan.alt!.rate));
    expect(p.cooldowns.scatter).toBeCloseTo(1 / (scatter.fireRate! * scatter.alt!.rate));
  });

  it('the tank drains while engaged, then a cooldown refreshes it', () => {
    const world = freshWorld();
    disarm(world);
    const p = world.players[0]!;
    const held = { ...NO_INPUT, alt: true };
    tick(world, 1, { p1: held });
    expect(p.altCharge).toBeCloseTo(ALT_DURATION - 1);
    // Burn the rest: the tank empties and the cooldown starts.
    tick(world, ALT_DURATION, { p1: held });
    expect(p.altCharge).toBe(0);
    expect(p.altCd).toBeGreaterThan(0);
    expect(p.altActive).toBe(false);
    // After the cooldown the tank is refreshed in full.
    tick(world, ALT_COOLDOWN + 0.1);
    expect(p.altCd).toBe(0);
    expect(p.altCharge).toBe(ALT_DURATION);
  });

  it('a beam corridor widens while alt fire is engaged', () => {
    const world = freshWorld();
    disarm(world);
    const p = world.players[0]!;
    equipBonusWeapon(p, 'ray'); // Prism Laser: a sustained beam
    const ray = content.weapons.get('ray')!;
    tick(world, STEP, { p1: { ...NO_INPUT, alt: true } });
    expect(p.beam).not.toBeNull();
    expect(p.beam!.halfWidth).toBeCloseTo(ray.size * ray.alt!.size);
  });

  it('swarm alt doubles the rack: four missiles per volley', () => {
    const world = freshWorld();
    disarm(world); // only the swarm fires
    const p = world.players[0]!;
    equipBonusWeapon(p, 'swarm');
    tick(world, STEP, { p1: { ...NO_INPUT, alt: true } });
    expect(world.bullets.length).toBe(4); // 2 missiles × alt count 2
  });

  it('vulcan alt shreds: markedly more rounds per second than baseline', () => {
    const plain = freshWorld();
    plain.players[0]!.weapons = ['vulcan']; // the baseline gun under test
    tick(plain, 1);
    const base = plain.events.filter((e) => e.t === 'shot' && e.weaponId === 'vulcan').length;
    const over = freshWorld();
    over.players[0]!.weapons = ['vulcan'];
    tick(over, 1, { p1: { ...NO_INPUT, alt: true } });
    const shred = over.events.filter((e) => e.t === 'shot' && e.weaponId === 'vulcan').length;
    expect(shred).toBeGreaterThan(base * 1.5); // rate 5 → 11 per second
  });
});
