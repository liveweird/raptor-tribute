import { describe, expect, it } from 'vitest';
import { content } from '../src/content/registry';
import { hurtPlayer } from '../src/sim/combat';
import { currentMission, spawnEnemy, startMission } from '../src/sim/director';
import { applyDraft, grantXp, rollDraftOptions, xpNeeded } from '../src/sim/drafts';
import { STEP, stepSim } from '../src/sim/sim';
import { spawnVolley } from '../src/sim/weapons';
import {
  addPlayer, createWorld, refreshPlayerStats,
  COMPANION_RATE, SHIELD_REGEN_DELAY,
  type InputState, type PickupEntity, type World,
} from '../src/sim/world';

const NO_INPUT: InputState = { up: false, down: false, left: false, right: false, fire: false, alt: false, bomb: false };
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

/** A pickup parked at (x, z) — magnetism grabs it on the next tick. */
function pickupAt(world: World, kind: PickupEntity['kind'], x: number, z: number): void {
  world.pickups.push({
    id: world.nextId++, kind, x, z,
    vx: 0, vz: 0, value: 0, t: 0, dead: false,
  });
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

describe('power-ups', () => {
  it('the shield pickup bubbles the player and absorbs hits', () => {
    const world = freshWorld();
    disarm(world);
    const p = world.players[0];
    pickupAt(world, 'shield', p.x, p.z);
    tick(world, STEP);
    expect(p.shieldT).toBeGreaterThan(0);
    p.invuln = 0; // spawn protection would mask the bubble
    const hull = p.hull;
    hurtPlayer(world, p, 30);
    expect(p.hull).toBe(hull); // the bubble ate it whole
    expect(hasEvent(world, 'shieldHit')).toBe(true);
  });

  it('the speed pickup lights the overdrive timer', () => {
    const world = freshWorld();
    disarm(world);
    const p = world.players[0];
    pickupAt(world, 'speed', p.x, p.z);
    tick(world, STEP);
    expect(p.speedT).toBeGreaterThan(0);
  });

  it('a bomb clears the field, sweeps enemy fire and is consumed', () => {
    const world = freshWorld();
    disarm(world);
    const p = world.players[0];
    p.bombs = 1;
    const def = content.enemies.get('wasp')!;
    spawnEnemy(world, def, -4, -6, 1);
    spawnEnemy(world, def, 4, -6, 1);
    world.eBullets.push({
      x: p.x, z: p.z - 3, vx: 0, vz: 6,
      damage: 10, radius: 0.2, life: 5,
      owner: 'enemy', weaponId: 'pulse', pierce: false, homing: 0,
      hit: [], color: '#ff6b6b', size: 0.16, dead: false,
    });
    tick(world, STEP, { p1: { ...NO_INPUT, bomb: true } });
    expect(p.bombs).toBe(0); // one-time use
    expect(world.enemies.length).toBe(0); // 150 damage erased the wasps
    expect(world.eBullets.length).toBe(0); // enemy fire swept
    expect(world.run.score).toBeGreaterThanOrEqual(200);
    expect(hasEvent(world, 'bomb')).toBe(true);
  });

  it('carried bombs cap at three', () => {
    const world = freshWorld();
    disarm(world);
    const p = world.players[0];
    for (let i = 0; i < 5; i++) pickupAt(world, 'bomb', p.x + i * 0.01, p.z);
    tick(world, STEP);
    expect(p.bombs).toBe(3);
  });

  it('a held bomb cannot chain-detonate every tick', () => {
    const world = freshWorld();
    disarm(world);
    const p = world.players[0];
    p.bombs = 2;
    const held = { ...NO_INPUT, bomb: true };
    tick(world, STEP, { p1: held });
    expect(p.bombs).toBe(1);
    expect(p.bombCd).toBeGreaterThan(0);
    tick(world, STEP, { p1: held }); // cooldown holds the second bomb
    expect(p.bombs).toBe(1);
  });
});

describe('rogue-lite drafts', () => {
  it('kills feed XP and level-ups queue a draft', () => {
    const world = freshWorld();
    grantXp(world, xpNeeded(1)); // exactly one level
    expect(world.run.xpLevel).toBe(2);
    expect(world.run.draftPending).toBe(1);
    expect(world.run.xp).toBeCloseTo(0);
  });
  it('offers three distinct non-maxed drafts', () => {
    const world = freshWorld();
    const options = rollDraftOptions(world);
    expect(options.length).toBe(3);
    expect(new Set(options).size).toBe(3);
    for (const id of options) {
      const d = content.drafts.get(id)!;
      expect(world.run.draftLevels[id] ?? 0).toBeLessThan(d.maxTier);
    }
  });

  it('never offers a maxed draft', () => {
    const world = freshWorld();
    for (const d of content.allDrafts) world.run.draftLevels[d.id] = d.maxTier;
    expect(rollDraftOptions(world).length).toBe(0);
  });

  it('drafted tiers stack and re-derive stats', () => {
    const world = freshWorld();
    const level = applyDraft(world, 'overdrive');
    expect(level).toBe(1);
    expect(world.run.draftLevels.overdrive).toBe(1);
    expect(world.players[0].stats.fireRateMult).toBeCloseTo(1.15);
  });

  it('range drafts stretch projectile lifetime', () => {
    const world = freshWorld();
    disarm(world);
    const vulcan = content.weapons.get('vulcan')!;
    spawnVolley(world, {
      x: 0, z: 0, angle: -Math.PI / 2, weapon: vulcan,
      owner: 'player', rangeMult: 1.3,
    });
    expect(world.bullets[0].life).toBeCloseTo(vulcan.life * 1.3);
  });

  it('the aegis pool soaks damage and regenerates after a quiet period', () => {
    const world = freshWorld();
    disarm(world);
    const p = world.players[0];
    world.run.draftLevels.aegis = 1;
    refreshPlayerStats(world);
    expect(p.stats.shieldMax).toBe(15);
    expect(p.shield).toBe(15); // pool tops up on growth
    p.invuln = 0;
    hurtPlayer(world, p, 10);
    expect(p.shield).toBe(5);
    expect(p.hull).toBe(p.maxHull); // the pool ate it whole
    p.invuln = 999; // keep stray wave fire from perturbing the regen wait
    tick(world, SHIELD_REGEN_DELAY + 0.5);
    expect(p.shield).toBeGreaterThan(5); // regen resumed
  });

  it('drafted drones loose homing missiles on a cadence', () => {
    const world = freshWorld();
    disarm(world);
    const p = world.players[0];
    world.run.draftLevels.drone_pair = 1;
    refreshPlayerStats(world);
    expect(p.stats.companions).toBe(1);
    tick(world, COMPANION_RATE + 0.1);
    const missiles = world.bullets.filter((b) => b.weaponId === 'companion');
    expect(missiles.length).toBeGreaterThan(0);
    expect(missiles[0].homing).toBeGreaterThan(0);
  });
});