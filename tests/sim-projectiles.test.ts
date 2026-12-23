import { describe, expect, it } from 'vitest';
import { content } from '../src/content/registry';
import { hurtPlayer, damageSegment } from '../src/sim/damage';
import { currentMission, directorUpdate, spawnEnemy, startMission } from '../src/sim/director';
import { STEP } from '../src/sim/sim';
import {
  addPlayer,
  createWorld,
  refreshPlayerStats,
  MAX_ENEMIES,
  MAX_PROPS,
  SEGMENT_ROLE_COLOR,
  SIM_RULES_VERSION,
  WEAPON_FIX_RULES_VERSION,
  type World,
} from '../src/sim/world';
import { tick, freshWorld, hasEvent, bulletAt, disarm } from './helpers';

describe('projectile interception', () => {
  /** Parked bullet literals: interception is about hp rules, not ballistics. */
  const shot = (
    owner: 'player' | 'enemy',
    weaponId: string,
    hp: number,
    x: number,
    z: number,
    extra: Partial<World['bullets'][number]> = {},
  ): World['bullets'][number] => ({
    x,
    z,
    vx: 0,
    vz: 0,
    damage: 6,
    radius: 0.16,
    life: 2,
    owner,
    weaponId,
    pierceLeft: 0,
    shieldPierce: 0,
    hp,
    interceptCd: 0,
    homing: 0,
    hit: [],
    color: '#ffffff',
    size: 0.16,
    dead: false,
    ...extra,
  });

  it('energy rounds cannot be shot down; rockets pop in a single hit', () => {
    const world = freshWorld();
    disarm(world);
    const rocket = shot('player', 'rocket', 1, 0, -5);
    const pulse = shot('enemy', 'pulse', 0, 0, -5);
    world.bullets.push(rocket);
    world.eBullets.push(pulse);
    tick(world, STEP);
    expect(rocket.dead).toBe(true); // the ordnance traded its hp and popped
    expect(pulse.dead).toBe(false); // energy carries on
  });

  it('vulcan fire knocks incoming missiles out of the air', () => {
    const world = freshWorld();
    disarm(world);
    const vulcan = shot('player', 'vulcan', 0, 0, -5);
    const stinger = shot('enemy', 'stinger', 1, 0, -5, { homing: 2 });
    world.bullets.push(vulcan);
    world.eBullets.push(stinger);
    tick(world, STEP);
    expect(stinger.dead).toBe(true);
    expect(vulcan.dead).toBe(false); // the energy round shrugs it off
  });

  it('mines soak several intercept hits before dying', () => {
    const world = freshWorld();
    disarm(world);
    const vulcan = shot('player', 'vulcan', 0, 8, -6, { life: 0.8 });
    const mine = shot('enemy', 'mine', 3, 8, -6, { damage: 48, radius: 0.22 });
    world.bullets.push(vulcan);
    world.eBullets.push(mine);
    tick(world, STEP);
    expect(mine.hp).toBe(2); // one exchange: the mine soaks a hit
    expect(mine.dead).toBe(false);
    expect(vulcan.dead).toBe(false);
    // One exchange per 0.25s window: three of them finish the mine.
    tick(world, 1);
    expect(mine.dead).toBe(true);
  });

  it('rounds that survive a trade deflect off each other', () => {
    const world = freshWorld();
    disarm(world);
    // Two destructible rounds with hp to spare: they trade and both live.
    const vulcan = shot('player', 'vulcan', 2, 0, -5);
    const flak = shot('enemy', 'flak', 2, 0, -5, { color: '#ffd166' });
    world.bullets.push(vulcan);
    world.eBullets.push(flak);
    tick(world, STEP);
    expect(hasEvent(world, 'deflect')).toBe(true);
    expect(vulcan.hp).toBe(1);
    expect(flak.hp).toBe(1);
    expect(vulcan.dead).toBe(false);
    expect(flak.dead).toBe(false);
  });
});
describe('cryo freeze', () => {
  it("freezes a target's movement for a beat, then it moves again", () => {
    const world = freshWorld();
    disarm(world);
    const p = world.players[0]!;
    world.run.draftLevels.cryo = 1;
    refreshPlayerStats(world);
    expect(p.stats.freezeChance).toBeCloseTo(0.12);
    p.stats.freezeChance = 1; // force the roll
    const def = content.enemies.get('wasp')!;
    const e = spawnEnemy(world, def, -8, -6, 1);
    bulletAt(world, e.x, e.z, 6, { hp: 0 });
    tick(world, STEP);
    expect(e.freezeT).toBeGreaterThan(0);
    expect(hasEvent(world, 'freeze')).toBe(true); // the freeze took hold
    const z0 = e.z;
    tick(world, 0.5); // frozen: the diver holds station
    expect(e.z).toBe(z0);
    // …and sheds frost while it holds.
    expect(world.events.filter((ev) => ev.t === 'freeze').length).toBeGreaterThanOrEqual(2);
    tick(world, 1.7); // thawed and drifting down-field again
    expect(e.z).toBeGreaterThan(z0);
  });

  it('legacy rules hold the boss for a beat, then its guns open up', () => {
    const world = freshWorld();
    world.rulesVersion = WEAPON_FIX_RULES_VERSION;
    const mission = currentMission(world);
    world.director.waveIndex = mission.waves.length;
    tick(world, 3.5);
    const boss = world.boss!;
    const p = world.players[0]!;
    world.run.draftLevels.cryo = 1;
    refreshPlayerStats(world);
    p.stats.freezeChance = 1; // force the roll
    disarm(world);
    boss.fireTimer = 0.05; // would fire inside the freeze window if unfrozen
    world.props.length = 0; // isolate the boss hit from randomly seeded cover
    bulletAt(world, boss.x, boss.z, 6, { hp: 0 });
    tick(world, STEP);
    expect(boss.freezeT).toBeGreaterThan(0);
    expect(hasEvent(world, 'freeze')).toBe(true);
    const x0 = boss.x;
    const z0 = boss.z;
    tick(world, 0.4); // frozen: movement and guns hold
    expect(boss.x).toBe(x0);
    expect(boss.z).toBe(z0);
    expect(world.events.some((ev) => ev.t === 'shot' && ev.owner === 'enemy')).toBe(false);
    tick(world, 0.5); // thawed: the guns open up again
    expect(world.events.some((ev) => ev.t === 'shot' && ev.owner === 'enemy')).toBe(true);
  });

  it('slows boss movement and guns instead of freezing them in current rules', () => {
    const world = freshWorld();
    expect(world.rulesVersion).toBe(SIM_RULES_VERSION);
    const mission = currentMission(world);
    world.director.waveIndex = mission.waves.length;
    tick(world, 3.5);
    const boss = world.boss!;
    const p = world.players[0]!;
    world.run.draftLevels.cryo = 1;
    refreshPlayerStats(world);
    p.stats.freezeChance = 1;
    disarm(world);
    boss.fireTimer = 0.05;
    world.props.length = 0;
    bulletAt(world, boss.x, boss.z, 6, { hp: 0 });
    tick(world, STEP);
    expect(boss.freezeT).toBeGreaterThan(0);

    const x0 = boss.x;
    const z0 = boss.z;
    const t0 = boss.t;
    const shotsBefore = world.events.filter((ev) => ev.t === 'shot' && ev.owner === 'enemy').length;
    tick(world, 0.4);
    expect(Math.hypot(boss.x - x0, boss.z - z0)).toBeGreaterThan(0);
    expect(boss.t - t0).toBeGreaterThan(0);
    expect(boss.t - t0).toBeLessThan(0.4);
    expect(boss.freezeT).toBeGreaterThan(0);
    const shotsDuringSlow = world.events.filter(
      (ev) => ev.t === 'shot' && ev.owner === 'enemy',
    ).length;
    expect(shotsDuringSlow).toBeGreaterThan(shotsBefore);

    tick(world, 0.5);
    expect(boss.freezeT).toBe(0);
    expect(
      world.events.filter((ev) => ev.t === 'shot' && ev.owner === 'enemy').length,
    ).toBeGreaterThan(shotsDuringSlow);
  });
});
describe('damage reduction', () => {
  it('reduces incoming damage only in current rules', () => {
    const damageTaken = (rulesVersion: number): number => {
      const world = freshWorld();
      world.rulesVersion = rulesVersion;
      const p = world.players[0]!;
      p.invuln = 0;
      p.shield = 0;
      p.shieldT = 0;
      p.stats.damageReduction = 0.25;
      const before = p.hull;
      hurtPlayer(world, p, 40);
      return before - p.hull;
    };
    const difficultyDamage = content.difficulties.get('pilot')!.damage;

    expect(damageTaken(WEAPON_FIX_RULES_VERSION)).toBeCloseTo(40 * difficultyDamage);
    expect(damageTaken(SIM_RULES_VERSION)).toBeCloseTo(40 * difficultyDamage * 0.75);
  });

  it('applies Reactive Armor before Aegis shield absorption', () => {
    const world = freshWorld();
    const p = world.players[0]!;
    p.invuln = 0;
    p.shield = 10;
    p.shieldT = 0;
    p.stats.damageReduction = 0.25;
    const incoming = 40 * world.difficulty.damage * 0.75;
    const absorbed = Math.min(p.shield, incoming);
    const hullBefore = p.hull;

    hurtPlayer(world, p, 40);

    expect(p.shield).toBeCloseTo(10 - absorbed);
    expect(p.hull).toBeCloseTo(hullBefore - (incoming - absorbed));
  });
});
describe('multi-segment mobs', () => {
  it('the Ash Centipede spawns as a train of pieces with aggregate hull', () => {
    const world = freshWorld();
    disarm(world);
    const def = content.enemies.get('centipede')!;
    const e = spawnEnemy(world, def, 0, -14, 1);
    expect(e.segments).toHaveLength(5);
    expect(e.hp).toBe(30 + 24 + 26 + 20 + 30);
    expect(e.maxHp).toBe(e.hp);
    expect(e.def.weapon).toBeUndefined(); // the body carries no gun of its own
  });

  it('destroying a fuel piece detonates it against nearby players', () => {
    const world = freshWorld();
    disarm(world);
    const p = world.players[0]!;
    p.invuln = 0; // spawn protection would swallow the blast
    const def = content.enemies.get('centipede')!;
    const e = spawnEnemy(world, def, p.x, p.z - 2, 1); // close enough to be scorched
    const fuel = e.segments.find((s) => s.def.role === 'fuel')!;
    const hullBefore = p.hull;
    damageSegment(world, e, fuel, 999);
    expect(fuel.dead).toBe(true);
    expect(hasEvent(world, 'blast')).toBe(true);
    expect(p.hull).toBeLessThan(hullBefore);
    expect(e.dead).toBe(false); // the mob lives on
  });

  it('dead engine pods drag the mob down', () => {
    const world = freshWorld();
    disarm(world);
    const def = content.enemies.get('centipede')!;
    const slowed = spawnEnemy(world, def, -4, -14, 1);
    const healthy = spawnEnemy(world, def, 4, -14, 1);
    const engine = slowed.segments.find((s) => s.def.role === 'engine')!;
    damageSegment(world, slowed, engine, 999);
    tick(world, 1);
    expect(slowed.z).toBeLessThan(healthy.z); // same pattern, less speed
  });

  it('a dead radar pod throws the mob into erratic wanderings', () => {
    const world = freshWorld();
    disarm(world);
    const def = content.enemies.get('centipede')!;
    const e = spawnEnemy(world, def, 0, -14, 1);
    const radar = e.segments.find((s) => s.def.role === 'radar')!;
    damageSegment(world, e, radar, 999);
    tick(world, 1);
    expect(e.x).not.toBe(e.baseX); // wandered off its lane
  });

  it('gun pieces loose volleys on their own cadence', () => {
    const world = freshWorld();
    disarm(world);
    const def = content.enemies.get('centipede')!;
    spawnEnemy(world, def, 0, -14, 1);
    tick(world, 2.5);
    expect(world.eBullets.length).toBeGreaterThan(0);
  });

  it('the mob dies only when every piece is gone', () => {
    const world = freshWorld();
    disarm(world);
    const def = content.enemies.get('centipede')!;
    const e = spawnEnemy(world, def, 0, -14, 1);
    const scoreBefore = world.run.score;
    const segs = [...e.segments];
    for (const s of segs.slice(0, -1)) {
      damageSegment(world, e, s, 999);
      expect(e.dead).toBe(false);
    }
    damageSegment(world, e, segs[segs.length - 1]!, 999);
    expect(e.dead).toBe(true);
    expect(world.run.score).toBeGreaterThan(scoreBefore);
  });

  it('tints each piece by role so a train reads at a glance', () => {
    const world = freshWorld();
    disarm(world);
    const def = content.enemies.get('magmarail')!;
    const e = spawnEnemy(world, def, 0, -14, 1);
    for (const s of e.segments) {
      expect(s.color).toBe(SEGMENT_ROLE_COLOR[s.def.role]!);
    }
    // Distinct roles ⇒ distinct tints (no two roles share a colour).
    const byRole = new Map(e.segments.map((s) => [s.def.role, s.color]!));
    expect(new Set(byRole.values()).size).toBe(byRole.size);
  });

  it('the torpedo carrier lobs torpedoes from its gun pods', () => {
    const world = freshWorld();
    disarm(world);
    const def = content.enemies.get('magmarail')!;
    spawnEnemy(world, def, 0, -6, 1);
    tick(world, 4); // the pods have ample time to loose a volley
    // Torpedoes are short-lived, so assert on the shot events rather than
    // surviving rounds: the pods clearly opened fire.
    const shots = world.events.filter((ev) => ev.t === 'shot' && ev.weaponId === 'torpedo');
    expect(shots.length).toBeGreaterThan(0);
  });
});
describe('fire rate rebalance', () => {
  it('the vulcan baseline is modest — Overdrive is the ramp', () => {
    const bare = freshWorld();
    tick(bare, STEP);
    expect(bare.players[0]!.cooldowns.vulcan).toBeCloseTo(1 / 5);

    const amped = freshWorld();
    amped.run.draftLevels.overdrive = 1;
    refreshPlayerStats(amped);
    tick(amped, STEP);
    expect(amped.players[0]!.cooldowns.vulcan).toBeCloseTo(1 / (5 * 1.15));
  });
});
describe('field caps', () => {
  it('waves stop spawning once the difficulty-scaled ceiling is hit', () => {
    const world = createWorld(9, 'recruit');
    addPlayer(world, 'p1', 'raptor');
    startMission(world);
    const cap = Math.round(MAX_ENEMIES * world.difficulty.spawns);
    // Fill the field to the brim with stand-ins, then try to land a wave.
    const def = content.enemies.get('wasp')!;
    for (let i = 0; i < cap; i++) spawnEnemy(world, def, -40, -40, 1);
    directorUpdate(world, 2.5); // wave one is due at t=2
    expect(world.enemies.length).toBe(cap);
  });

  it('cover seeding respects the difficulty-scaled prop ceiling', () => {
    const count = (id: string): number => {
      const world = createWorld(9, id);
      addPlayer(world, 'p1', 'raptor');
      startMission(world);
      return world.props.length;
    };
    expect(count('recruit')).toBeLessThanOrEqual(Math.round(MAX_PROPS * 0.75));
    expect(count('pilot')).toBeLessThanOrEqual(MAX_PROPS);
    expect(count('ace')).toBeLessThanOrEqual(Math.round(MAX_PROPS * 1.35));
  });
});
