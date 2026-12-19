import { describe, expect, it } from 'vitest';
import { content } from '../src/content/registry';
import { hurtPlayer } from '../src/sim/combat';
import { currentMission, spawnEnemy, startMission } from '../src/sim/director';
import { STEP, stepSim } from '../src/sim/sim';
import { spawnVolley } from '../src/sim/weapons';
import { addPlayer, createWorld, type InputState, type World } from '../src/sim/world';

const NO_INPUT: InputState = { up: false, down: false, left: false, right: false, fire: false, alt: false };
const FIRING: InputState = { ...NO_INPUT, fire: true, right: true };

function tick(world: World, seconds: number, inputs: Record<string, InputState> = {}): void {
  const n = Math.round(seconds / STEP);
  for (let i = 0; i < n; i++) stepSim(world, STEP, inputs);
}

function freshWorld(): World {
  const world = createWorld(1234);
  addPlayer(world, 'p1', 'raptor');
  startMission(world);
  return world;
}

const hasEvent = (world: World, t: string) => world.events.some((e) => e.t === t);

/** A stationary player bullet parked at (x, z). */
function bulletAt(
  world: World, x: number, z: number, damage: number,
  opts: { weaponId?: string; life?: number } = {},
): void {
  world.bullets.push({
    x, z, vx: 0, vz: 0,
    damage, radius: 0.2, life: opts.life ?? 1,
    owner: 'player', weaponId: opts.weaponId ?? 'vulcan', pierce: false, homing: 0,
    hit: [], color: '#ffffff', size: 0.1, dead: false,
  });
}

/** Isolate a mechanics test from autofire: the player holds no guns. */
function disarm(world: World): void {
  const p = world.players[0];
  p.weapons.length = 0;
  p.cooldowns = {};
}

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
    const p = world.players[0];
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
    tick(world, STEP);
    expect(boss.phaseIndex).toBe(2);
  });

  it('completes the mission when the boss dies', () => {
    const world = freshWorld();
    const mission = currentMission(world);
    world.director.waveIndex = mission.waves.length;
    tick(world, 3.5);
    const boss = world.boss!;
    // Land a killing bullet on the boss through the real collision path.
    world.bullets.push({
      x: boss.x, z: boss.z, vx: 0, vz: 0,
      damage: 1e9, radius: 0.2, life: 1,
      owner: 'player', weaponId: 'vulcan', pierce: false, homing: 0,
      hit: [], color: '#ffffff', size: 0.1, dead: false,
    });
    tick(world, STEP);
    expect(world.over).toBe('mission_complete');
    expect(hasEvent(world, 'missionComplete')).toBe(true);
    expect(world.run.score).toBeGreaterThanOrEqual(boss.def.score - 1);
  });

  it('ends the run when the last player dies', () => {
    const world = freshWorld();
    const p = world.players[0];
    p.invuln = 0;
    hurtPlayer(world, p, 1e9);
    expect(p.alive).toBe(false);
    expect(world.over).toBe('gameover');
    expect(hasEvent(world, 'gameOver')).toBe(true);
  });

  it('is deterministic for a fixed seed and inputs', () => {
    const run = () => {
      const world = freshWorld();
      tick(world, 8, { p1: FIRING });
      const p = world.players[0];
      return [p.x, p.z, world.run.credits, world.run.score, world.enemies.length].join(',');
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
    expect(hits[0]).toMatchObject({ t: 'hit', target: 'enemy', dealt: 0 });
  });

  it('damages the enemy once its spawn armor expires', () => {
    const world = freshWorld();
    disarm(world);
    const def = content.enemies.get('warden')!;
    const e = spawnEnemy(world, def, 0, 0, 1);
    tick(world, def.armor + 0.2); // wait out the deploy armor
    expect(e.armor).toBe(0);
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
    const p = world.players[0];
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
    const w = world.bullets[world.bullets.length - 1];
    expect(w.pierce).toBe(true);
    expect(w.radius).toBe(wave.size); // wide wall hitbox
    const hunter = content.weapons.get('hunter')!;
    spawnVolley(world, { ...fire, weapon: hunter });
    const h = world.bullets[world.bullets.length - 1];
    expect(h.homing).toBeGreaterThan(0);
    // Beams never produce projectiles.
    const ray = content.weapons.get('ray')!;
    const before = world.bullets.length;
    spawnVolley(world, { ...fire, weapon: ray });
    expect(world.bullets.length).toBe(before);
  });
});