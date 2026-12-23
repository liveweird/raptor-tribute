import { describe, expect, it } from 'vitest';
import { content } from '../src/content/registry';
import { collide } from '../src/sim/collision';
import { spawnBoss, spawnEnemy, startMission } from '../src/sim/director';
import { STEP } from '../src/sim/sim';
import {
  addPlayer,
  createWorld,
  refreshPlayerStats,
  SEGMENTED_AOE_RULES_VERSION,
  SHOOTER_RULES_VERSION,
  type World,
} from '../src/sim/world';
import { tick, freshWorld, hasEvent, bulletAt, disarm } from './helpers';

describe('segment-aware AoE (rules 9+)', () => {
  /** A centipede parked head-up-field, tail at z = -dist, shields off. */
  function parkedCentipede(world: World) {
    const e = spawnEnemy(world, content.enemies.get('centipede')!, 0, 0, 1);
    e.shield = 0;
    e.maxShield = 0;
    e.shieldRegen = 0;
    e.armor = 0;
    for (const s of e.segments) {
      s.x = 0;
      s.z = -s.dist;
    }
    world.props.length = 0;
    return e;
  }

  it('mines arm on a rear segment, not just the head', () => {
    const world = freshWorld();
    disarm(world);
    world.enemies.length = 0;
    const e = parkedCentipede(world);
    const before = e.segments.map((s) => s.hp);
    bulletAt(world, 0, -4.25, 10, { weaponId: 'mine', life: 5 });

    collide(world);

    expect(world.bullets[0]!.dead).toBe(true);
    expect(hasEvent(world, 'blast')).toBe(true);
    expect(e.segments.at(-1)!.hp).toBeLessThan(before.at(-1)!);
    expect(e.segments[0]!.hp).toBe(before[0]!); // head was 4.25 away: untouched
  });

  it('mines keep head-only arming under rules 8', () => {
    const world = freshWorld();
    disarm(world);
    world.enemies.length = 0;
    const e = parkedCentipede(world);
    const before = e.segments.map((s) => s.hp);
    world.rulesVersion = SHOOTER_RULES_VERSION;
    bulletAt(world, 0, -4.25, 10, { weaponId: 'mine', life: 5 });

    collide(world);

    expect(world.bullets[0]!.dead).toBe(false);
    expect(hasEvent(world, 'blast')).toBe(false);
    expect(e.segments.map((s) => s.hp)).toEqual(before);
  });

  // Only the tail is alive: segments sit 0.85 apart, so a live train would
  // always put some piece inside direct-hit range of the shell.
  function tailOnly(e: ReturnType<typeof parkedCentipede>): void {
    for (const s of e.segments.slice(0, -1)) {
      s.dead = true;
      s.hp = 0;
    }
    e.hp = e.segments.at(-1)!.hp;
  }

  it('flak airbursts on a rear segment, not just the head', () => {
    const world = freshWorld();
    disarm(world);
    world.enemies.length = 0;
    const e = parkedCentipede(world);
    tailOnly(e);
    const rear = e.segments.at(-1)!;
    const rearHp = rear.hp;
    // 1.0 from the tail (inside its 2.2 + 0.45 trigger, outside direct-hit
    // range) and 3.25 from the head (outside the head's trigger).
    bulletAt(world, 0, -3.25, 10, { weaponId: 'flak' });

    collide(world);

    expect(world.bullets[0]!.dead).toBe(true);
    expect(hasEvent(world, 'blast')).toBe(true);
    expect(rear.hp).toBeLessThan(rearHp);
  });

  it('flak keeps head-only arming under rules 8', () => {
    const world = freshWorld();
    disarm(world);
    world.enemies.length = 0;
    const e = parkedCentipede(world);
    tailOnly(e);
    const rear = e.segments.at(-1)!;
    const rearHp = rear.hp;
    world.rulesVersion = SHOOTER_RULES_VERSION;
    bulletAt(world, 0, -3.25, 10, { weaponId: 'flak' });

    collide(world);

    expect(world.bullets[0]!.dead).toBe(false);
    expect(hasEvent(world, 'blast')).toBe(false);
    expect(rear.hp).toBe(rearHp);
  });

  it('explosive vulcan blasts damage the boss', () => {
    const world = freshWorld();
    disarm(world);
    world.run.draftLevels.explosive_rounds = 1;
    refreshPlayerStats(world);
    spawnBoss(world);
    const boss = world.boss!;
    boss.x = 0;
    boss.z = -8;
    boss.armor = 0;
    boss.shield = 0;
    boss.hp = boss.maxHp = 100_000;
    const kill = spawnEnemy(world, content.enemies.get('wasp')!, 0, -8, 1);
    kill.hp = 1;
    bulletAt(world, kill.x, kill.z, 50);

    // collide(), not tick(): stepBoss repositions the boss before collide.
    collide(world);

    expect(kill.dead).toBe(true);
    expect(boss.hp).toBeLessThan(100_000);
  });

  it('explosive vulcan blasts spare the boss under rules 8', () => {
    const world = freshWorld();
    disarm(world);
    world.run.draftLevels.explosive_rounds = 1;
    refreshPlayerStats(world);
    spawnBoss(world);
    const boss = world.boss!;
    boss.x = 0;
    boss.z = -8;
    boss.armor = 0;
    boss.shield = 0;
    boss.hp = boss.maxHp = 100_000;
    const kill = spawnEnemy(world, content.enemies.get('wasp')!, 0, -8, 1);
    kill.hp = 1;
    world.rulesVersion = SHOOTER_RULES_VERSION;
    bulletAt(world, kill.x, kill.z, 50);

    collide(world);

    expect(kill.dead).toBe(true);
    expect(boss.hp).toBe(100_000);
  });

  it('explosive vulcan blasts damage the nearest segment, not the first living one', () => {
    const world = freshWorld();
    disarm(world);
    world.run.draftLevels.explosive_rounds = 1;
    refreshPlayerStats(world);
    // The wasp must come first: the bullet dies on it, so the blast — not a
    // direct hit — is what reaches the centipede's tail.
    const kill = spawnEnemy(world, content.enemies.get('wasp')!, 0, -4.25, 1);
    kill.hp = 1;
    const e = parkedCentipede(world);
    const before = e.segments.map((s) => s.hp);
    bulletAt(world, 0, -4.25, 50);

    tick(world, STEP);

    expect(kill.dead).toBe(true);
    expect(e.segments.at(-1)!.hp).toBeLessThan(before.at(-1)!);
    expect(e.segments[0]!.hp).toBe(before[0]!);
  });
});
describe('weapon unlocks and drops', () => {
  it('unlocked weapons never auto-equip at launch', () => {
    const world = createWorld(7);
    world.run.unlockedWeapons.push('scatter');
    addPlayer(world, 'p1', 'raptor');
    expect(world.players[0]!.weapons).toEqual(['vulcan']);
  });

  it('a weapon pickup swaps the single bonus slot', () => {
    const world = freshWorld();
    disarm(world);
    const p = world.players[0]!;
    p.weapons = ['vulcan']; // disarm stripped the guns; keep the default
    const drop = (weaponId: string): void => {
      world.pickups.push({
        id: world.nextId++,
        kind: 'weapon',
        x: p.x,
        z: p.z - 1,
        vx: 0,
        vz: 0,
        value: 0,
        weaponId,
        t: 0,
        dead: false,
      });
    };
    drop('scatter');
    tick(world, 0.5);
    expect(p.weapons).toEqual(['vulcan', 'scatter']);
    drop('lance');
    tick(world, 0.5);
    // One bonus slot: the new gun replaced the old one.
    expect(p.weapons).toEqual(['vulcan', 'lance']);
  });

  it('the co-op drop pool skips only weapons every seat carries (rules 10+)', () => {
    const world = createWorld(1234);
    addPlayer(world, 'p1', 'raptor');
    addPlayer(world, 'p2', 'raptor');
    startMission(world);
    const p1 = world.players[0]!;
    const p2 = world.players[1]!;
    p1.weapons = ['vulcan', 'scatter'];
    p2.weapons = ['vulcan', 'railgun'];
    world.run.unlockedWeapons = ['scatter', 'railgun', 'flak'];
    // Force every roll: drop fires, pool pick is the first entry.
    world.rng.chance = () => true;
    world.rng.int = (min: number) => min;
    const e = spawnEnemy(world, content.enemies.get('wasp')!, 0, -8, 1);
    e.hp = 1;
    bulletAt(world, e.x, e.z, 50);

    collide(world);

    const drop = world.pickups.find((pk) => pk.kind === 'weapon');
    // 'scatter' is in the pool: P1 carries it, but P2 does not.
    expect(drop?.weaponId).toBe('scatter');
  });

  it('the drop pool filters against the first seat only under rules 9', () => {
    const world = createWorld(1234);
    addPlayer(world, 'p1', 'raptor');
    addPlayer(world, 'p2', 'raptor');
    startMission(world);
    const p1 = world.players[0]!;
    const p2 = world.players[1]!;
    p1.weapons = ['vulcan', 'scatter'];
    p2.weapons = ['vulcan', 'railgun'];
    world.run.unlockedWeapons = ['scatter', 'railgun', 'flak'];
    world.rulesVersion = SEGMENTED_AOE_RULES_VERSION;
    world.rng.chance = () => true;
    world.rng.int = (min: number) => min;
    const e = spawnEnemy(world, content.enemies.get('wasp')!, 0, -8, 1);
    e.hp = 1;
    bulletAt(world, e.x, e.z, 50);

    collide(world);

    const drop = world.pickups.find((pk) => pk.kind === 'weapon');
    // Legacy: P1's scatter is excluded even though P2 could use it.
    expect(drop?.weaponId).toBe('railgun');
  });

  it('unlocked weapons start dropping from kills', () => {
    const world = freshWorld();
    disarm(world);
    world.run.unlockedWeapons.push('scatter');
    const def = content.enemies.get('wasp')!;
    for (let i = 0; i < 40; i++) {
      const e = spawnEnemy(world, def, (i % 5) - 2, -8, 1);
      e.hp = 1;
      bulletAt(world, e.x, e.z, 50);
      tick(world, STEP);
    }
    expect(world.pickups.some((pk) => pk.kind === 'weapon' && pk.weaponId === 'scatter')).toBe(
      true,
    );
  });
});
