import { describe, expect, it } from 'vitest';
import { content } from '../src/content/registry';
import { collide } from '../src/sim/collision';
import { applyPlayerHitEffects, detonateMine, mineArmed } from '../src/sim/detonations';
import { spawnBoss, spawnEnemy } from '../src/sim/director';
import { STEP } from '../src/sim/sim';
import { stepPlayers } from '../src/sim/systems';
import { ALT_COOLDOWN, ALT_DURATION, SIM_RULES_VERSION } from '../src/sim/world';
import { disarm, freshWorld, NO_INPUT, tick } from './helpers';

function quietWorld() {
  const world = freshWorld();
  world.enemies.length = 0;
  world.props.length = 0;
  world.bullets.length = 0;
  world.eBullets.length = 0;
  world.events.length = 0;
  world.boss = null;
  return world;
}

describe('ship primary alternate fire', () => {
  it('publishes the five named, player-facing modes under rules 15', () => {
    expect(SIM_RULES_VERSION).toBe(15);
    expect(
      ['vulcan', 'mining_laser', 'ship_mine', 'incinerator', 'seeker'].map(
        (id) => content.weapons.get(id)!.alt!.label,
      ),
    ).toEqual(['Shredder Burst', 'Wide Cut', 'Wide Fuse', 'Flashover', 'Double Rack']);
    expect(content.weapons.get('ray')!.alt).toMatchObject({ size: 1.5, rate: 1 });
    expect(content.weapons.get('mine')!.alt).toMatchObject({ rate: 2.4, trigger: 1, blast: 1 });
  });

  it('Shredder Burst adds one penetration to draft penetration and marks only the alt shot', () => {
    const world = quietWorld();
    const player = world.players[0]!;
    player.weapons = ['vulcan'];
    player.stats.vulcanPierce = 2;

    stepPlayers(world, STEP, { p1: { ...NO_INPUT, alt: true } });
    expect(world.bullets[0]!.pierceLeft).toBe(3);
    expect(world.bullets[0]!.radius).toBeCloseTo(content.weapons.get('vulcan')!.size * 1.12);
    expect(world.events.find((event) => event.t === 'shot')).toMatchObject({ alt: true });

    world.bullets.length = 0;
    world.events.length = 0;
    player.cooldowns.vulcan = 0;
    stepPlayers(world, STEP, { p1: NO_INPUT });
    expect(world.bullets[0]!.pierceLeft).toBe(2);
    expect(world.events.find((event) => event.t === 'shot')).not.toHaveProperty('alt');
  });

  it('Wide Cut is 80% wider, deals 40% more beam damage, and drains 35% more energy', () => {
    const run = (alt: boolean) => {
      const world = quietWorld();
      const player = world.players[0]!;
      player.weapons = ['mining_laser'];
      player.beamEnergy.mining_laser = 90;
      const enemy = spawnEnemy(world, content.enemies.get('wasp')!, player.x, player.z - 4, 1);
      enemy.shield = 0;
      const before = enemy.hp;
      stepPlayers(world, 0.1, { p1: { ...NO_INPUT, alt } });
      return { player, dealt: before - enemy.hp };
    };
    const normal = run(false);
    const wide = run(true);
    expect(wide.player.beam!.halfWidth / normal.player.beam!.halfWidth).toBeCloseTo(1.8);
    expect(wide.dealt / normal.dealt).toBeCloseTo(1.4);
    expect(90 - wide.player.beamEnergy.mining_laser!).toBeCloseTo(
      (90 - normal.player.beamEnergy.mining_laser!) * 1.35,
    );
  });

  it('Wide Fuse captures its larger trigger and blast radii on launched mines', () => {
    const world = quietWorld();
    const player = world.players[0]!;
    player.weapons = ['ship_mine'];
    stepPlayers(world, STEP, { p1: { ...NO_INPUT, alt: true } });
    const mine = world.bullets[0]!;
    mine.x = 0;
    mine.z = 0;
    const wasp = content.enemies.get('wasp')!;
    spawnEnemy(world, wasp, 1.7 + wasp.radius + 0.2, 0, 1);
    expect(mineArmed(world, { ...mine, mineTriggerMult: undefined })).toBe(false);
    expect(mineArmed(world, mine)).toBe(true);
    detonateMine(world, mine);
    expect(world.events.find((event) => event.t === 'blast')).toMatchObject({ radius: 4.5 });
  });

  it('Flashover picks the nearest unburned hostile for one weaker hop', () => {
    const world = quietWorld();
    const player = world.players[0]!;
    player.weapons = ['incinerator'];
    stepPlayers(world, STEP, { p1: { ...NO_INPUT, alt: true } });
    world.bullets[0]!.x = 0;
    world.bullets[0]!.z = 0;
    const source = spawnEnemy(world, content.enemies.get('wasp')!, 0, 0, 1);
    const nearest = spawnEnemy(world, content.enemies.get('wasp')!, 1.2, 0, 1);
    const farther = spawnEnemy(world, content.enemies.get('wasp')!, 2.2, 0, 1);
    world.bullets[0]!.vx = 0;
    world.bullets[0]!.vz = 0;
    collide(world);

    expect(source.burnDps).toBe(14);
    expect(nearest.burnDps).toBeCloseTo(14 * 0.6);
    expect(nearest.burnT).toBe(1.5);
    expect(farther.burnT).toBe(0);
    expect(world.events.find((event) => event.t === 'flashover')).toMatchObject({
      x: world.bullets[0]!.x,
      z: world.bullets[0]!.z,
      targetX: nearest.x,
      targetZ: nearest.z,
    });
    disarm(world);
    const hpBeforeBurn = nearest.hp;
    tick(world, 1.5);
    expect(hpBeforeBurn - nearest.hp).toBeCloseTo(12.6);
    expect(nearest.burnT).toBe(0);
    expect(nearest.burnTick).toBeCloseTo(0);
  });

  it('a successful alternate rocket hit on a boss starts Flashover without burning the boss', () => {
    const world = quietWorld();
    const player = world.players[0]!;
    player.weapons = ['incinerator'];
    spawnBoss(world);
    const boss = world.boss!;
    boss.armor = 0;
    boss.shield = 0;
    const target = spawnEnemy(world, content.enemies.get('wasp')!, boss.x + 1, boss.z, 1);
    stepPlayers(world, STEP, { p1: { ...NO_INPUT, alt: true } });
    const rocket = world.bullets[0]!;
    rocket.x = boss.x;
    rocket.z = boss.z;
    rocket.vx = 0;
    rocket.vz = 0;
    const bossHp = boss.hp;

    collide(world);

    expect(boss.hp).toBeLessThan(bossHp);
    expect(target.burnDps).toBeCloseTo(14 * 0.6);
    expect(target.burnT).toBe(1.5);
    expect(world.events.some((event) => event.t === 'flashover')).toBe(true);
  });

  it('a front shield blocks Flashover and repeated direct hits preserve burn cadence', () => {
    const world = quietWorld();
    const player = world.players[0]!;
    const shielded = spawnEnemy(world, content.enemies.get('cruiser')!, 0, 0, 1);
    const shieldBefore = shielded.shield;
    const bystander = spawnEnemy(world, content.enemies.get('wasp')!, 1, 0, 1);
    player.weapons = ['incinerator'];
    stepPlayers(world, STEP, { p1: { ...NO_INPUT, alt: true } });
    world.bullets[0]!.x = shielded.x;
    world.bullets[0]!.z = shielded.z + 0.1;
    world.bullets[0]!.vx = 0;
    world.bullets[0]!.vz = 0;
    collide(world);
    expect(shielded.shield).toBeLessThan(shieldBefore);
    expect(bystander.burnT).toBe(0);
    expect(world.events.some((event) => event.t === 'flashover')).toBe(false);

    const direct = { ...world.bullets[0]!, dead: false, flashover: undefined };
    direct.burnDps = 14;
    direct.burnDuration = 2.5;
    applyPlayerHitEffects(world, player, bystander, direct, true);
    bystander.burnTick = 0.075;
    applyPlayerHitEffects(world, player, bystander, direct, true);
    expect(bystander.burnTick).toBe(0.075);
  });

  it('Double Rack launches four 78%-damage seekers in a wider fan', () => {
    const world = quietWorld();
    const player = world.players[0]!;
    player.weapons = ['seeker'];
    stepPlayers(world, STEP, { p1: { ...NO_INPUT, alt: true } });
    expect(world.bullets).toHaveLength(4);
    expect(world.bullets.every((bullet) => bullet.damage === 18 * 0.78)).toBe(true);
    const angles = world.bullets.map((bullet) => Math.atan2(bullet.vz, bullet.vx));
    expect(Math.max(...angles) - Math.min(...angles)).toBeCloseTo(0.75);
  });

  it('spends exactly three seconds of charge and refreshes after five seconds', () => {
    const world = quietWorld();
    disarm(world);
    const player = world.players[0]!;
    tick(world, ALT_DURATION, { p1: { ...NO_INPUT, alt: true } });
    expect(player.altCharge).toBe(0);
    expect(player.altCd).toBe(ALT_COOLDOWN);
    expect(player.altActive).toBe(false);
    tick(world, ALT_COOLDOWN);
    expect(player.altCd).toBe(0);
    expect(player.altCharge).toBe(ALT_DURATION);
  });
});
