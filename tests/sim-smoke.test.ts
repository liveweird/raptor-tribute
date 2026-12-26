import { describe, expect, it } from 'vitest';
import { content } from '../src/content/registry';
import { hurtPlayer } from '../src/sim/damage';
import { currentMission, spawnEnemy, startMission } from '../src/sim/director';
import { STEP } from '../src/sim/sim';
import { stepBoss } from '../src/sim/systems';
import { FIRING, tick, freshWorld, hasEvent, bulletAt, disarm } from './helpers';

describe('simulation smoke', () => {
  it('spawns the first wave on schedule and keeps state finite', () => {
    const world = freshWorld();
    tick(world, 2.5, { p1: FIRING });
    expect(world.enemies.length).toBeGreaterThan(0);
    expect(world.bullets.length).toBeGreaterThan(0); // vulcan is firing
    for (const e of world.enemies) {
      expect(Number.isFinite(e.x)).toBe(true);
      expect(Number.isFinite(e.z)).toBe(true);
    }
    const p = world.players[0]!;
    expect(Number.isFinite(p.x)).toBe(true);
    expect(p.x).toBeGreaterThan(0); // moved right under input
  });

  it('brings the boss in once the field is clear', () => {
    const world = freshWorld();
    const mission = currentMission(world);
    world.director.waveIndex = mission.waves.length; // skip the schedule
    tick(world, 3.5); // bossCountdown is 2.5s
    expect(world.boss).not.toBeNull();
    expect(world.director.phase).toBe('boss');
    expect(hasEvent(world, 'bossPhase')).toBe(true);
  });

  it('switches boss phases at HP thresholds', () => {
    const world = freshWorld();
    const mission = currentMission(world);
    world.director.waveIndex = mission.waves.length;
    tick(world, 3.5);
    const boss = world.boss!;
    boss.hp = boss.maxHp * 0.55; // below the 0.6 phase-2 threshold
    tick(world, STEP);
    expect(boss.phaseIndex).toBe(1);
    boss.hp = boss.maxHp * 0.2; // below the 0.25 phase-3 threshold
    world.hitStop = 0; // isolate the threshold check from the transition freeze
    tick(world, STEP);
    expect(boss.phaseIndex).toBe(2);
  });

  it('holds fire during a boss transition before firing the new phase weapon', () => {
    const world = freshWorld();
    const mission = currentMission(world);
    world.director.waveIndex = mission.waves.length;
    tick(world, 3.5);
    const boss = world.boss!;
    boss.hp = boss.maxHp * 0.55;
    boss.fireTimer = 0;
    boss.burstQueue = 0;
    world.eBullets.length = 0;
    world.events.length = 0;

    stepBoss(world, STEP);

    expect(boss.phaseIndex).toBe(1);
    expect(world.events.some((event) => event.t === 'shot')).toBe(false);
    // Let the reposition and fixed windup finish without advancing player fire.
    for (let i = 0; i < 120; i++) stepBoss(world, STEP);
    expect(world.events.some((event) => event.t === 'shot' && event.weaponId === 'fan')).toBe(true);
    expect(world.events.some((event) => event.t === 'shot' && event.weaponId === 'pulse')).toBe(
      false,
    );
  });

  it('hive_assault fields the Spore Matriarch, and her phases cycle', () => {
    const world = freshWorld();
    world.run.missionIndex = 3; // hive_assault
    const mission = currentMission(world);
    expect(mission.boss).toBe('vesper_crown');
    world.director.waveIndex = mission.waves.length; // skip the schedule
    tick(world, 5.5); // 2.5s countdown, then her guns open fire
    const boss = world.boss!;
    expect(boss.def.id).toBe('vesper_crown');
    expect(world.events.some((ev) => ev.t === 'shot' && ev.owner === 'enemy')).toBe(true);
    boss.hp = boss.maxHp * 0.5; // below her 0.55 phase-2 threshold
    tick(world, STEP);
    expect(boss.phaseIndex).toBe(1);
  });

  it('void_vigil fields the Siege Monolith, tankier and heavier-armed', () => {
    const world = freshWorld();
    world.run.missionIndex = 4; // void_vigil
    const mission = currentMission(world);
    expect(mission.boss).toBe('obsidian_pinnacle');
    world.director.waveIndex = mission.waves.length;
    tick(world, 5.5);
    const boss = world.boss!;
    expect(boss.def.id).toBe('obsidian_pinnacle');
    expect(boss.def.hull).toBeGreaterThan(content.bosses.get('iron_talon')!.hull); // a heavier frame than the carrier
    boss.hp = boss.maxHp * 0.4; // below his 0.5 torpedo threshold
    tick(world, STEP);
    expect(boss.phaseIndex).toBe(1);
  });

  it('completes the mission when the boss dies', () => {
    const world = freshWorld();
    const mission = currentMission(world);
    world.director.waveIndex = mission.waves.length;
    tick(world, 3.5);
    const boss = world.boss!;
    // Isolate the boss hit from randomly seeded cover.
    world.props.length = 0;
    // Land a killing bullet on the boss through the real collision path.
    world.bullets.push({
      x: boss.x,
      z: boss.z,
      vx: 0,
      vz: 0,
      damage: 1e9,
      radius: 0.2,
      life: 1,
      owner: 'player',
      weaponId: 'vulcan',
      pierceLeft: 0,
      shieldPierce: 0,
      hp: 1,
      interceptCd: 0,
      homing: 0,
      hit: [],
      color: '#ffffff',
      size: 0.1,
      dead: false,
    });
    tick(world, STEP);
    expect(world.over).toBe('mission_complete');
    expect(hasEvent(world, 'missionComplete')).toBe(true);
    expect(world.run.score).toBeGreaterThanOrEqual(boss.def.score - 1);
  });

  it('ends the run when the last player dies', () => {
    const world = freshWorld();
    const p = world.players[0]!;
    p.invuln = 0;
    hurtPlayer(world, p, 1e9);
    expect(p.alive).toBe(false);
    expect(world.over).toBe('gameover');
    expect(hasEvent(world, 'gameOver')).toBe(true);
  });

  it('clears terminal hit-stop when the next mission starts', () => {
    const world = freshWorld();
    world.over = 'gameover';
    world.hitStop = 1;
    startMission(world);
    expect(world.hitStop).toBe(0);
  });

  it('is deterministic for a fixed seed and inputs', () => {
    const run = () => {
      const world = freshWorld();
      tick(world, 8, { p1: FIRING });
      const p = world.players[0]!;
      return [
        p.x,
        p.z,
        world.players.map((pl) => pl.credits).join('+'),
        world.run.score,
        world.enemies.length,
      ].join(',');
    };
    expect(run()).toBe(run());
  });

  it('sim stops stepping once the run is over', () => {
    const world = freshWorld();
    world.over = 'gameover';
    const t = world.time;
    tick(world, 2);
    expect(world.time).toBe(t);
  });
});
describe('armor & health bars', () => {
  it('ricochets shots off an armored enemy without damaging it', () => {
    const world = freshWorld();
    disarm(world);
    const def = content.enemies.get('warden')!;
    const e = spawnEnemy(world, def, 0, 0, 1);
    expect(e.armor).toBeGreaterThan(0);
    bulletAt(world, e.x, e.z, 50);
    tick(world, STEP);
    expect(e.hp).toBe(e.maxHp); // armor absorbed everything
    expect(world.bullets.length).toBe(0); // the round was deflected
    const hits = world.events.filter((ev) => ev.t === 'hit');
    expect(hits.length).toBe(1);
    expect(hits[0]!).toMatchObject({ t: 'hit', target: 'enemy', dealt: 0 });
  });

  it('damages the enemy once its spawn armor expires', () => {
    const world = freshWorld();
    disarm(world);
    const def = content.enemies.get('warden')!;
    const e = spawnEnemy(world, def, 0, 0, 1);
    e.shield = 0;
    e.maxShield = 0; // isolate spawn armor from the new shield pool
    tick(world, def.armor + 0.2); // wait out the deploy armor
    expect(e.armor).toBe(0);
    world.props.length = 0; // isolate the direct enemy hit from cover
    bulletAt(world, e.x, e.z, 50);
    tick(world, STEP);
    expect(e.hp).toBe(e.maxHp - 50);
    expect(
      world.events.some((ev) => ev.t === 'hit' && ev.target === 'enemy' && ev.dealt === 50),
    ).toBe(true);
  });

  it('lights the health bar on hit and lets it fade when untouched', () => {
    const world = freshWorld();
    disarm(world);
    const def = content.enemies.get('bulwark')!; // anchored spline — never escapes
    const e = spawnEnemy(world, def, 0, 0, 1);
    expect(e.hpBar).toBe(0);
    bulletAt(world, e.x, e.z, 5);
    tick(world, STEP);
    expect(e.hpBar).toBeGreaterThan(0); // bar lit by the hit
    tick(world, 3.5); // no further hits — the bar expires
    expect(e.hpBar).toBe(0);
  });

  it('armors the boss briefly on phase transitions', () => {
    const world = freshWorld();
    const mission = currentMission(world);
    world.director.waveIndex = mission.waves.length;
    tick(world, 3.5);
    const boss = world.boss!;
    expect(boss.armor).toBe(0);
    boss.hp = boss.maxHp * 0.55; // below the 0.6 phase-2 threshold
    tick(world, STEP);
    expect(boss.phaseIndex).toBe(1);
    expect(boss.armor).toBeGreaterThan(0); // ricochet-only window opened
  });
});
