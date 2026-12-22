import { describe, expect, it } from 'vitest';
import { content } from '../src/content/registry';
import { PropSchema } from '../src/content/schemas';
import { collide, hurtPlayer, damageSegment, stepBullets } from '../src/sim/combat';
import {
  currentMission,
  directorUpdate,
  spawnBoss,
  spawnEnemy,
  startMission,
} from '../src/sim/director';
import { applyDraft, grantXp, rollDraftOptions, xpNeeded } from '../src/sim/drafts';
import { STEP, stepSim } from '../src/sim/sim';
import { spawnVolley } from '../src/sim/weapons';
import { stepBoss } from '../src/sim/systems';
import {
  addPlayer,
  createWorld,
  equipBonusWeapon,
  refreshPlayerStats,
  ALT_COOLDOWN,
  ALT_DURATION,
  COMBO_WINDOW,
  COMPANION_RATE,
  HP_BAR_DURATION,
  MAX_ENEMIES,
  MAX_PROPS,
  SEGMENT_ROLE_COLOR,
  SEGMENTED_AOE_RULES_VERSION,
  SHOOTER_RULES_VERSION,
  SIM_RULES_VERSION,
  SHIELD_PICKUP,
  SHIELD_REGEN_DELAY,
  WEAPON_FIX_RULES_VERSION,
  XP_PICKUP,
  comboMult,
  type Bullet,
  type InputState,
  type PickupEntity,
  type World,
} from '../src/sim/world';

const NO_INPUT: InputState = {
  up: false,
  down: false,
  left: false,
  right: false,
  fire: false,
  alt: false,
  power: false,
};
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

/** A stationary bullet parked at (x, z). */
function bulletAt(
  world: World,
  x: number,
  z: number,
  damage: number,
  opts: {
    weaponId?: string;
    life?: number;
    hp?: number;
    owner?: 'player' | 'enemy';
    shooterId?: string;
    pierceLeft?: number;
    shieldPierce?: number;
  } = {},
): void {
  const owner = opts.owner ?? 'player';
  const bullet: Bullet = {
    x,
    z,
    vx: 0,
    vz: 0,
    damage,
    radius: 0.2,
    life: opts.life ?? 1,
    owner,
    shooterId: opts.shooterId,
    weaponId: opts.weaponId ?? 'vulcan',
    pierceLeft: opts.pierceLeft ?? 0,
    shieldPierce: opts.shieldPierce ?? 0,
    hp: opts.hp ?? 1,
    interceptCd: 0,
    homing: 0,
    hit: [],
    color: '#ffffff',
    size: 0.1,
    dead: false,
  };
  (owner === 'player' ? world.bullets : world.eBullets).push(bullet);
}

/** Isolate a mechanics test from autofire: the player holds no guns. */
function disarm(world: World): void {
  const p = world.players[0];
  p.weapons.length = 0;
  p.cooldowns = {};
}

/** A pickup parked at (x, z) — magnetism grabs it on the next tick. */
function pickupAt(
  world: World,
  kind: PickupEntity['kind'],
  x: number,
  z: number,
  opts: { powerUpId?: string; weaponId?: string; value?: number } = {},
): void {
  world.pickups.push({
    id: world.nextId++,
    kind,
    x,
    z,
    vx: 0,
    vz: 0,
    value: opts.value ?? 0,
    powerUpId: opts.powerUpId,
    weaponId: opts.weaponId,
    t: 0,
    dead: false,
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
    world.hitStop = 0; // isolate the threshold check from the transition freeze
    tick(world, STEP);
    expect(boss.phaseIndex).toBe(2);
  });

  it('uses the new phase weapon on a boss transition tick', () => {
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
    const p = world.players[0];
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
      const p = world.players[0];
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
    expect(hits[0]).toMatchObject({ t: 'hit', target: 'enemy', dealt: 0 });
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
    expect(w.pierceLeft).toBe(Number.POSITIVE_INFINITY); // pierces by definition
    expect(w.radius).toBe(wave.size); // wide wall hitbox
    // The vulcan does not pierce unless the draft says so.
    const vulcan = content.weapons.get('vulcan')!;
    spawnVolley(world, { ...fire, weapon: vulcan });
    const v = world.bullets[world.bullets.length - 1];
    expect(v.pierceLeft).toBe(0);
    expect(v.life).toBe(vulcan.life); // finite range by default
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
  it('the shield cell tops up the Aegis pool, capped at the drafted max', () => {
    const world = freshWorld();
    disarm(world);
    const p = world.players[0];
    // Without the draft the cell still grants a flat scrap allowance.
    pickupAt(world, 'shield', p.x, p.z);
    tick(world, STEP);
    expect(p.shield).toBe(SHIELD_PICKUP);
    expect(p.shieldT).toBe(0); // the bubble mechanic is gone
    // With the Aegis draft the pool grows and the cell tops it up.
    world.run.draftLevels.aegis = 1;
    refreshPlayerStats(world);
    const cap = p.stats.shieldMax;
    p.shield = Math.max(0, cap - 10);
    pickupAt(world, 'shield', p.x + 0.02, p.z);
    tick(world, STEP);
    expect(p.shield).toBe(cap); // +30 capped at the drafted max
  });

  it('an xp cell grants draft XP', () => {
    const world = freshWorld();
    disarm(world);
    const p = world.players[0];
    const before = world.run.xp;
    pickupAt(world, 'xp', p.x, p.z);
    tick(world, STEP);
    expect(world.run.xp).toBe(before + XP_PICKUP);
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
    p.powerups.bomb = 1;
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
    tick(world, STEP, { p1: { ...NO_INPUT, power: true } });
    expect(p.powerups.bomb).toBe(0); // one-time use
    expect(world.enemies.length).toBe(0); // 150 damage erased the wasps
    expect(world.eBullets.length).toBe(0); // enemy fire swept
    expect(world.run.score).toBeGreaterThanOrEqual(200);
    expect(hasEvent(world, 'bomb')).toBe(true);
  });

  it('power-up charges cap at three per type', () => {
    const world = freshWorld();
    disarm(world);
    const p = world.players[0];
    for (let i = 0; i < 5; i++) {
      pickupAt(world, 'powerup', p.x + i * 0.01, p.z, { powerUpId: 'bomb' });
    }
    tick(world, STEP);
    expect(p.powerups.bomb).toBe(3);
  });

  it('a held power key triggers once per press, not every tick', () => {
    const world = freshWorld();
    disarm(world);
    const p = world.players[0];
    p.powerups.bomb = 2;
    const held = { ...NO_INPUT, power: true };
    tick(world, STEP, { p1: held });
    expect(p.powerups.bomb).toBe(1); // edge-triggered: one charge spent
    expect(p.bombCd).toBeGreaterThan(0);
    tick(world, STEP, { p1: held }); // still held: nothing more fires
    expect(p.powerups.bomb).toBe(1);
  });

  it('a bomb on cooldown lets the press fall through to the next charge', () => {
    const world = freshWorld();
    disarm(world);
    const p = world.players[0];
    p.powerups.bomb = 1;
    p.powerups.field = 1;
    p.bombCd = 1; // mid-cooldown
    tick(world, STEP, { p1: { ...NO_INPUT, power: true } });
    // Priority is field → bomb → cloak → ray: the field goes first…
    expect(p.powerups.field).toBe(0);
    expect(p.shieldT).toBeGreaterThan(0);
    // …and the bomb charge is untouched while the cooldown runs.
    expect(p.powerups.bomb).toBe(1);
  });

  it('the field power-up raises the force field', () => {
    const world = freshWorld();
    disarm(world);
    const p = world.players[0];
    p.powerups.field = 1;
    tick(world, STEP, { p1: { ...NO_INPUT, power: true } });
    expect(p.shieldT).toBeGreaterThan(0);
    expect(hasEvent(world, 'powerUp')).toBe(true);
    // Total absorption while the field burns: the hull is untouched.
    const hullBefore = p.hull;
    hurtPlayer(world, p, 50);
    expect(p.hull).toBe(hullBefore);
  });

  it('the ray power-up cuts a temporary laser corridor', () => {
    const world = freshWorld();
    disarm(world);
    const p = world.players[0];
    p.powerups.ray = 1;
    const def = content.enemies.get('wasp')!;
    const e = spawnEnemy(world, def, p.x, p.z - 6, 1); // straight up-field
    tick(world, STEP, { p1: { ...NO_INPUT, power: true } });
    expect(p.rayT).toBeGreaterThan(0);
    tick(world, 0.5); // the corridor chunks the wasp
    expect(e.hp).toBeLessThan(e.maxHp);
  });

  it('the cloak power-up holds aimed fire and loses missile lock', () => {
    const world = freshWorld();
    disarm(world);
    const p = world.players[0];
    p.powerups.cloak = 1;
    tick(world, STEP, { p1: { ...NO_INPUT, power: true } });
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
    const p = world.players[0];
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

describe('rogue-lite drafts', () => {
  it('kills feed XP and level-ups queue a draft', () => {
    const world = freshWorld();
    grantXp(world, xpNeeded(1)); // exactly one level
    expect(world.run.xpLevel).toBe(2);
    expect(world.run.draftPending).toBe(1);
    expect(world.run.xp).toBeCloseTo(0);
  });
  it('paces drafts evenly after the early hook', () => {
    // First draft is the early hook; after that the ladder steps a smooth
    // +250 per level instead of spiking mid-run.
    expect(xpNeeded(1)).toBe(300);
    expect(xpNeeded(2)).toBe(500);
    expect(xpNeeded(3) - xpNeeded(2)).toBe(250);
    expect(xpNeeded(4) - xpNeeded(3)).toBe(250);
    expect(xpNeeded(5) - xpNeeded(4)).toBe(250);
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

  it('locks Reactive Armor out of legacy draft rolls', () => {
    const world = freshWorld();
    for (const d of content.allDrafts) {
      if (d.stat !== 'damageReduction') world.run.draftLevels[d.id] = d.maxTier;
    }
    world.rulesVersion = WEAPON_FIX_RULES_VERSION;
    expect(rollDraftOptions(world)).toEqual([]);
    world.rulesVersion = SIM_RULES_VERSION;
    expect(rollDraftOptions(world)).toEqual(['reactive_armor']);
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
      x: 0,
      z: 0,
      angle: -Math.PI / 2,
      weapon: vulcan,
      owner: 'player',
      rangeMult: 1.3,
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

describe('destructible cover', () => {
  it('cover drifts down-field and is replenished from the top', () => {
    const world = freshWorld();
    disarm(world);
    const before = world.props.map((p) => p.z);
    tick(world, 2);
    // Survivors have all drifted down-field.
    for (const [i, p] of world.props.entries()) {
      if (before[i] !== undefined) expect(p.z).toBeGreaterThan(before[i]);
    }
    // Push one piece off the bottom edge: it is culled and replaced.
    const count = world.props.length;
    world.props[0].z = world.bounds.maxZ + 5;
    tick(world, 1);
    expect(world.props.length).toBe(count);
    expect(world.props.some((p) => p.z < world.bounds.minZ)).toBe(true);
  });

  it('cover lights an energy bar when hit and lets it fade', () => {
    const world = freshWorld();
    disarm(world);
    const prop = world.props[0];
    bulletAt(world, prop.x, prop.z, 10);
    tick(world, STEP);
    expect(prop.hp).toBe(prop.maxHp - 10);
    expect(prop.hpBar).toBeGreaterThan(0);
    tick(world, HP_BAR_DURATION + 0.5);
    expect(prop.hpBar).toBe(0);
  });

  it('non-blocking cover ignores bullets from both sides', () => {
    for (const owner of ['player', 'enemy'] as const) {
      const world = freshWorld();
      disarm(world);
      world.enemies.length = 0;
      world.boss = null;
      world.bullets.length = 0;
      world.eBullets.length = 0;
      const prop = world.props[0];
      world.props.splice(1);
      prop.def = { ...prop.def, blocksBullets: false };
      prop.x = 0;
      prop.z = 0;
      const player = world.players[0];
      player.x = 10;
      player.z = 10;
      player.invuln = 999;

      bulletAt(world, 0, 0, 10, { owner });
      collide(world);

      const bullets = owner === 'player' ? world.bullets : world.eBullets;
      expect(prop.hp, owner).toBe(prop.maxHp);
      expect(bullets[0].dead, owner).toBe(false);
    }
  });

  it('piercing rounds record cover hits instead of damaging them repeatedly', () => {
    const world = freshWorld();
    disarm(world);
    world.enemies.length = 0;
    world.boss = null;
    world.bullets.length = 0;
    world.eBullets.length = 0;
    const prop = world.props[0];
    world.props.splice(1);
    prop.x = 0;
    prop.z = 0;

    bulletAt(world, 0, 0, 10, { pierceLeft: Number.POSITIVE_INFINITY });
    collide(world);

    const bullet = world.bullets[0];
    expect(prop.hp).toBe(prop.maxHp - 10);
    expect(bullet.hit).toContain(prop.id);
    const hpAfterFirstHit = prop.hp;
    collide(world);
    expect(prop.hp).toBe(hpAfterFirstHit);
    expect(bullet.dead).toBe(false);
  });

  it('applies cover blocking to mines and orbiting drones', () => {
    for (const weaponId of ['mine', 'orbiters']) {
      const world = freshWorld();
      disarm(world);
      world.enemies.length = 0;
      world.boss = null;
      world.bullets.length = 0;
      world.eBullets.length = 0;
      const prop = world.props[0];
      world.props.splice(1);
      prop.x = 0;
      prop.z = 0;

      bulletAt(world, 0, 0, 10, { weaponId });
      collide(world);

      expect(prop.hp, weaponId).toBe(prop.maxHp - 10);
      expect(world.bullets[0].dead, weaponId).toBe(true);
    }
  });

  it('cover intercepts flak before it airbursts', () => {
    const world = freshWorld();
    disarm(world);
    world.enemies.length = 0;
    world.boss = null;
    world.bullets.length = 0;
    world.eBullets.length = 0;
    const prop = world.props[0];
    world.props.splice(1);
    prop.x = 0;
    prop.z = 0;
    const enemy = spawnEnemy(world, content.enemies.get('wasp')!, 0, 1, 1);
    const enemyHp = enemy.hp;
    bulletAt(world, 0, 0, 10, { weaponId: 'flak' });
    world.events.length = 0;

    stepBullets(world, STEP);
    collide(world);

    expect(prop.hp).toBe(prop.maxHp - 10);
    expect(enemy.hp).toBe(enemyHp);
    expect(world.bullets[0].dead).toBe(true);
    expect(hasEvent(world, 'blast')).toBe(false);
  });

  it('flak airbursts exactly once when cover is absent', () => {
    const world = freshWorld();
    disarm(world);
    world.enemies.length = 0;
    world.boss = null;
    world.bullets.length = 0;
    world.eBullets.length = 0;
    world.props.length = 0;
    const enemy = spawnEnemy(world, content.enemies.get('wasp')!, 0, 0, 1);
    bulletAt(world, 0, 0, 10, { weaponId: 'flak' });
    world.events.length = 0;

    stepBullets(world, STEP);
    collide(world);

    expect(enemy.hp).toBe(enemy.maxHp - 10);
    expect(world.events.filter((event) => event.t === 'blast')).toHaveLength(1);
    expect(
      world.events.filter((event) => event.t === 'hit' && event.target === 'enemy'),
    ).toHaveLength(1);
  });

  it('cover intercepts player fire before an overlapping enemy', () => {
    const world = freshWorld();
    disarm(world);
    world.enemies.length = 0;
    world.boss = null;
    world.bullets.length = 0;
    world.eBullets.length = 0;
    const prop = world.props[0];
    world.props.splice(1);
    prop.x = 0;
    prop.z = 0;
    const enemy = spawnEnemy(world, content.enemies.get('wasp')!, 0, 0, 1);
    bulletAt(world, 0, 0, 10);

    collide(world);

    expect(prop.hp).toBe(prop.maxHp - 10);
    expect(enemy.hp).toBe(enemy.maxHp);
    expect(world.bullets[0].dead).toBe(true);
  });

  it('airbursts an armed flak shell on its final lifetime tick', () => {
    const world = freshWorld();
    disarm(world);
    world.enemies.length = 0;
    world.boss = null;
    world.bullets.length = 0;
    world.eBullets.length = 0;
    world.props.length = 0;
    const enemy = spawnEnemy(world, content.enemies.get('wasp')!, 0, 0, 1);
    bulletAt(world, 0, 0, 10, { weaponId: 'flak', life: STEP });
    world.events.length = 0;

    stepBullets(world, STEP);
    collide(world);

    expect(hasEvent(world, 'blast')).toBe(true);
    expect(enemy.hp).toBeLessThan(enemy.maxHp);
  });

  it('enemy cover intercepts fire before player hits', () => {
    for (const blocksBullets of [true, false]) {
      const world = freshWorld();
      disarm(world);
      world.enemies.length = 0;
      world.boss = null;
      world.bullets.length = 0;
      world.eBullets.length = 0;
      const prop = world.props[0];
      world.props.splice(1);
      prop.x = 0;
      prop.z = 0;
      prop.def = { ...prop.def, blocksBullets };
      const player = world.players[0];
      player.x = 0;
      player.z = 0;
      player.invuln = 0;
      player.hull = player.maxHull;
      player.shield = 0;
      player.shieldT = 0;
      const hull = player.hull;

      bulletAt(world, 0, 0, 10, { owner: 'enemy', weaponId: 'pulse' });
      collide(world);

      expect(world.eBullets[0].dead).toBe(true);
      if (blocksBullets) {
        expect(prop.hp).toBe(prop.maxHp - 10);
        expect(player.hull).toBe(hull);
      } else {
        expect(prop.hp).toBe(prop.maxHp);
        expect(player.hull).toBeCloseTo(hull - 10 * world.difficulty.damage);
      }
    }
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
    const p = world.players[0];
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
    const p = world.players[0];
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
    const p = world.players[0];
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

    expect(world.bullets[0].dead).toBe(true);
    expect(hasEvent(world, 'blast')).toBe(true);
    expect(e.segments.at(-1)!.hp).toBeLessThan(before.at(-1)!);
    expect(e.segments[0].hp).toBe(before[0]); // head was 4.25 away: untouched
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

    expect(world.bullets[0].dead).toBe(false);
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

    expect(world.bullets[0].dead).toBe(true);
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

    expect(world.bullets[0].dead).toBe(false);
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
    expect(e.segments[0].hp).toBe(before[0]);
  });
});

describe('weapon unlocks and drops', () => {
  it('unlocked weapons never auto-equip at launch', () => {
    const world = createWorld(7);
    world.run.unlockedWeapons.push('scatter');
    addPlayer(world, 'p1', 'raptor');
    expect(world.players[0].weapons).toEqual(['vulcan']);
  });

  it('a weapon pickup swaps the single bonus slot', () => {
    const world = freshWorld();
    disarm(world);
    const p = world.players[0];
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
    const [p1, p2] = world.players;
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
    const [p1, p2] = world.players;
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
    const p = world.players[0];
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
    const p = world.players[0];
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
    const p = world.players[0];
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
      const p = world.players[0];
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
    const p = world.players[0];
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
    const p = world.players[0];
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
    damageSegment(world, e, segs[segs.length - 1], 999);
    expect(e.dead).toBe(true);
    expect(world.run.score).toBeGreaterThan(scoreBefore);
  });

  it('tints each piece by role so a train reads at a glance', () => {
    const world = freshWorld();
    disarm(world);
    const def = content.enemies.get('magmarail')!;
    const e = spawnEnemy(world, def, 0, -14, 1);
    for (const s of e.segments) {
      expect(s.color).toBe(SEGMENT_ROLE_COLOR[s.def.role]);
    }
    // Distinct roles ⇒ distinct tints (no two roles share a colour).
    const byRole = new Map(e.segments.map((s) => [s.def.role, s.color]));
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
    expect(bare.players[0].cooldowns.vulcan).toBeCloseTo(1 / 5);

    const amped = freshWorld();
    amped.run.draftLevels.overdrive = 1;
    refreshPlayerStats(amped);
    tick(amped, STEP);
    expect(amped.players[0].cooldowns.vulcan).toBeCloseTo(1 / (5 * 1.15));
  });
});

describe('difficulty levels', () => {
  it('the world defaults to pilot and accepts a chosen difficulty', () => {
    expect(createWorld(9).difficulty.id).toBe('pilot');
    expect(createWorld(9, 'ace').difficulty.id).toBe('ace');
    expect(content.allDifficulties.map((d) => d.id)).toEqual(['recruit', 'pilot', 'ace']);
  });

  it('waves spawn thicker on Ace and thinner on Recruit', () => {
    const countEnemies = (id: string): number => {
      const world = createWorld(9, id);
      addPlayer(world, 'p1', 'raptor');
      startMission(world);
      tick(world, 3); // wave one lands at t=2
      return world.enemies.length;
    };
    expect(countEnemies('recruit')).toBeLessThan(countEnemies('pilot'));
    expect(countEnemies('pilot')).toBeLessThan(countEnemies('ace'));
  });

  it('difficulty scales the damage enemies deal', () => {
    const hullLost = (id: string): number => {
      const world = createWorld(9, id);
      addPlayer(world, 'p1', 'raptor');
      const p = world.players[0];
      p.invuln = 0;
      hurtPlayer(world, p, 10);
      return p.maxHull - p.hull;
    };
    expect(hullLost('recruit')).toBeCloseTo(7);
    expect(hullLost('pilot')).toBeCloseTo(10);
    expect(hullLost('ace')).toBeCloseTo(13.5);
  });

  it('difficulty scales enemy and boss hulls', () => {
    const hullOf = (id: string): number => {
      const world = createWorld(9, id);
      addPlayer(world, 'p1', 'raptor');
      const def = content.enemies.get('wasp')!;
      return spawnEnemy(world, def, 0, 0, 1).maxHp;
    };
    const base = content.enemies.get('wasp')!.hull;
    expect(hullOf('recruit')).toBe(Math.round(base * 0.8));
    expect(hullOf('pilot')).toBe(base);
    expect(hullOf('ace')).toBe(Math.round(base * 1.3));
  });

  it('segmented mobs scale piece by piece with difficulty', () => {
    const world = createWorld(9, 'ace');
    addPlayer(world, 'p1', 'raptor');
    const def = content.enemies.get('centipede')!;
    const mob = spawnEnemy(world, def, 0, 0, 1);
    for (const s of mob.segments) {
      expect(s.maxHp).toBe(Math.round(s.def.hull * 1.3));
    }
  });

  it('the boss hull scales with difficulty too', () => {
    const bossHp = (id: string): number => {
      const world = createWorld(9, id);
      addPlayer(world, 'p1', 'raptor');
      startMission(world);
      spawnBoss(world);
      return world.boss!.maxHp;
    };
    const base = content.bosses.get(currentMission(createWorld(9)).boss)!.hull;
    expect(bossHp('pilot')).toBe(base);
    expect(bossHp('ace')).toBe(Math.round(base * 1.3));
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

describe('rock collisions', () => {
  it('ramming a rock hurts the hull and shatters it', () => {
    const world = freshWorld();
    disarm(world);
    const p = world.players[0];
    p.invuln = 0; // spawn protection would mask the collision
    const rock = content.props.get('rock')!;
    world.props.push({
      id: world.nextId++,
      def: rock,
      x: p.x,
      z: p.z,
      hp: rock.hull,
      maxHp: rock.hull,
      flash: 0,
      hpBar: 0,
      dead: false,
    });
    const hull = p.hull;
    tick(world, STEP);
    expect(p.hull).toBe(hull - rock.ramDamage);
    expect(hasEvent(world, 'propBreak')).toBe(true); // the rock shattered
    expect(p.invuln).toBeGreaterThan(0); // grace window after the ram
  });

  it('a crate bursts harmlessly when rammed', () => {
    const world = freshWorld();
    disarm(world);
    const p = world.players[0];
    p.invuln = 0;
    const crate = content.props.get('crate')!;
    world.props.push({
      id: world.nextId++,
      def: crate,
      x: p.x,
      z: p.z,
      hp: crate.hull,
      maxHp: crate.hull,
      flash: 0,
      hpBar: 0,
      dead: false,
    });
    const hull = p.hull;
    tick(world, STEP);
    expect(p.hull).toBe(hull); // no damage from a supply crate
    expect(hasEvent(world, 'propBreak')).toBe(true); // …but it burst anyway
  });

  it('rock damage scales with the difficulty knob', () => {
    const lost = (id: string): number => {
      const world = createWorld(9, id);
      addPlayer(world, 'p1', 'raptor');
      const p = world.players[0];
      p.invuln = 0;
      const rock = content.props.get('rock')!;
      world.props.push({
        id: world.nextId++,
        def: rock,
        x: p.x,
        z: p.z,
        hp: rock.hull,
        maxHp: rock.hull,
        flash: 0,
        hpBar: 0,
        dead: false,
      });
      const hull = p.hull;
      tick(world, STEP);
      return hull - p.hull;
    };
    const base = content.props.get('rock')!.ramDamage;
    expect(lost('recruit')).toBeCloseTo(base * 0.7);
    expect(lost('ace')).toBeCloseTo(base * 1.35);
  });

  it('ram damage comes from the prop def, not its id', () => {
    const world = freshWorld();
    disarm(world);
    const p = world.players[0];
    p.invuln = 0;
    // An id the game has never shipped, carrying ram damage purely in data.
    const spike = PropSchema.parse({
      id: 'spike',
      name: 'Spike',
      hull: 50,
      radius: 1,
      mesh: 'pillar',
      color: '#888888',
      ramDamage: 11,
    });
    world.props.push({
      id: world.nextId++,
      def: spike,
      x: p.x,
      z: p.z,
      hp: spike.hull,
      maxHp: spike.hull,
      flash: 0,
      hpBar: 0,
      dead: false,
    });
    const hull = p.hull;
    tick(world, STEP);
    expect(p.hull).toBe(hull - 11);
    expect(hasEvent(world, 'propBreak')).toBe(true);
  });
});

describe('wild weapons', () => {
  it('the railgun is an unshootable-down piercing round', () => {
    const world = freshWorld();
    disarm(world);
    const rail = content.weapons.get('railgun')!;
    spawnVolley(world, { x: 0, z: 0, angle: -Math.PI / 2, weapon: rail, owner: 'player' });
    const b = world.bullets[0];
    expect(b.pierceLeft).toBe(Number.POSITIVE_INFINITY); // punches through
    expect(b.hp).toBe(0); // energy round: cannot be intercepted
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
    const bullet = world.bullets[0];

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
    const bullet = world.bullets[0];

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
    const b = world.bullets[0];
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
    const b = world.bullets[0];
    expect(b.vx).toBeGreaterThan(0); // reflected: now heading right
    expect(b.x).toBeGreaterThanOrEqual(world.bounds.minX); // stayed inside
  });

  it('orbiting drones take up a guard orbit and grind contacts', () => {
    const world = freshWorld();
    disarm(world);
    const p = world.players[0];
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
    const p = world.players[0];
    tick(world, STEP);
    expect(p.altActive).toBe(false);
    tick(world, STEP, { p1: { ...NO_INPUT, alt: true } });
    expect(p.altActive).toBe(true);
    tick(world, STEP); // released
    expect(p.altActive).toBe(false);
  });

  it('alt fire overruns every gun in its own flavour — vulcan and the bonus weapon', () => {
    const world = freshWorld(); // guns stay equipped: both must overrun
    const p = world.players[0];
    equipBonusWeapon(p, 'scatter');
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
    const p = world.players[0];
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
    const p = world.players[0];
    equipBonusWeapon(p, 'ray'); // Prism Laser: a sustained beam
    const ray = content.weapons.get('ray')!;
    tick(world, STEP, { p1: { ...NO_INPUT, alt: true } });
    expect(p.beam).not.toBeNull();
    expect(p.beam!.halfWidth).toBeCloseTo(ray.size * ray.alt!.size);
  });

  it('swarm alt doubles the rack: four missiles per volley', () => {
    const world = freshWorld();
    disarm(world); // only the swarm fires
    const p = world.players[0];
    equipBonusWeapon(p, 'swarm');
    tick(world, STEP, { p1: { ...NO_INPUT, alt: true } });
    expect(world.bullets.length).toBe(4); // 2 missiles × alt count 2
  });

  it('vulcan alt shreds: markedly more rounds per second than baseline', () => {
    const plain = freshWorld(); // vulcan stays equipped: the baseline gun
    tick(plain, 1);
    const base = plain.events.filter((e) => e.t === 'shot' && e.weaponId === 'vulcan').length;
    const over = freshWorld();
    tick(over, 1, { p1: { ...NO_INPUT, alt: true } });
    const shred = over.events.filter((e) => e.t === 'shot' && e.weaponId === 'vulcan').length;
    expect(shred).toBeGreaterThan(base * 1.5); // rate 5 → 11 per second
  });
});

describe('kill chains', () => {
  it('chained kills inside the window stack the score multiplier', () => {
    const world = freshWorld();
    disarm(world);
    const def = content.enemies.get('wasp')!;
    const s0 = world.run.score;
    const a = spawnEnemy(world, def, -4, -14, 1);
    bulletAt(world, a.x, a.z, 100, { hp: 0 });
    tick(world, STEP);
    expect(world.run.score - s0).toBe(100); // first kill: no multiplier
    expect(world.run.comboCount).toBe(1);
    const b = spawnEnemy(world, def, 4, -14, 1);
    bulletAt(world, b.x, b.z, 100, { hp: 0 });
    tick(world, STEP);
    expect(world.run.comboCount).toBe(2);
    expect(world.run.score - s0).toBe(250); // 100 + 150 (×1.5 chain)
  });

  it('an expired window resets the chain', () => {
    const world = freshWorld();
    disarm(world);
    const def = content.enemies.get('wasp')!;
    const s0 = world.run.score;
    const a = spawnEnemy(world, def, -4, -14, 1);
    bulletAt(world, a.x, a.z, 100, { hp: 0 });
    tick(world, STEP);
    tick(world, COMBO_WINDOW + 0.2); // the window lapses
    expect(world.run.comboCount).toBe(0);
    const b = spawnEnemy(world, def, 4, -14, 1);
    bulletAt(world, b.x, b.z, 100, { hp: 0 });
    tick(world, STEP);
    expect(world.run.comboCount).toBe(1); // the chain starts over
    expect(world.run.score - s0).toBe(200); // 100 + 100: no multiplier
  });

  it('the multiplier ladder caps at ×4', () => {
    expect(comboMult(1)).toBe(1);
    expect(comboMult(2)).toBe(1.5);
    expect(comboMult(3)).toBe(2);
    expect(comboMult(9)).toBe(4);
    expect(comboMult(50)).toBe(4);
  });

  it('the chain dies with the sortie', () => {
    const world = freshWorld();
    disarm(world);
    const def = content.enemies.get('wasp')!;
    const e = spawnEnemy(world, def, -4, -14, 1);
    bulletAt(world, e.x, e.z, 100, { hp: 0 });
    tick(world, STEP);
    expect(world.run.comboCount).toBe(1);
    startMission(world); // the next sortie begins
    expect(world.run.comboCount).toBe(0);
    expect(world.run.comboT).toBe(0);
  });
});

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
    const [p1, p2] = world.players;
    tick(world, 0.5, { p2: { ...NO_INPUT, right: true } });
    expect(p2.x).toBeGreaterThan(0); // seat two flew right…
    expect(p1.x).toBe(-1.5); // …while seat one held station
    tick(world, 0.5, { p1: { ...NO_INPUT, right: true } });
    expect(p1.x).toBeGreaterThan(-1.5);
    expect(p2.x).toBeGreaterThan(0); // seat two kept its own heading
  });

  it('credits go to the seat that collects them', () => {
    const world = coopWorld();
    const [p1, p2] = world.players;
    // Parked right on seat two: only it is close enough to claim.
    pickupAt(world, 'credit', p2.x + 0.4, p2.z, { value: 7 });
    tick(world, 0.5);
    expect(p2.credits).toBe(7);
    expect(p1.credits).toBe(0);
  });

  it("hit effects use the shooting seat's stats, not the first living seat", () => {
    const world = coopWorld();
    const [p1, p2] = world.players;
    p1.stats.freezeChance = 0;
    p2.stats.freezeChance = 1; // force the roll for seat two only
    const e = spawnEnemy(world, content.enemies.get('wasp')!, 0, -5, 1);

    bulletAt(world, e.x, e.z, 1, { hp: 0, shooterId: 'p2' });
    collide(world);
    expect(e.freezeT).toBeGreaterThan(0);
  });

  it("a seat without cryo does not freeze with another seat's draft", () => {
    const world = coopWorld();
    const [p1, p2] = world.players;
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
    expect(world.bullets[0].shooterId).toBe('p2');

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
    const e = spawnEnemy(world, def, 0, world.players[0].z - 2, 1);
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
    hurtPlayer(world, world.players[0], 99999);
    expect(world.players[0].alive).toBe(false);
    expect(world.over).toBe('none'); // seat two is still flying
    hurtPlayer(world, world.players[1], 99999);
    expect(world.over).toBe('gameover');
  });
});

describe('hangar loadouts', () => {
  it('the Ironhide plating rides on the hull and survives a refresh', () => {
    const world = createWorld(1234);
    const p = addPlayer(world, 'p1', 'raptor', 30);
    expect(p.maxHull).toBe(p.stats.maxHull + 30);
    expect(p.hull).toBe(p.maxHull);
    // A shop purchase re-derives stats: the plating must not evaporate.
    world.run.upgradeLevels.armor = 1;
    refreshPlayerStats(world);
    expect(p.maxHull).toBe(p.stats.maxHull + 30);
    expect(p.hull).toBe(p.maxHull); // grew with the plating, never healed
  });

  it('a plain launch carries no plating', () => {
    const world = createWorld(1234);
    const p = addPlayer(world, 'p1', 'raptor');
    expect(p.metaHull).toBe(0);
    expect(p.maxHull).toBe(p.stats.maxHull);
  });
});

describe('challenge modes', () => {
  it('Iron Wing toughens hulls and fattens the purse', () => {
    const world = createWorld(1234, 'pilot', 'iron_wing');
    addPlayer(world, 'p1', 'raptor');
    startMission(world);
    const def = content.enemies.get('wasp')!;
    const e = spawnEnemy(world, def, -4, -14, 1);
    expect(e.maxHp).toBe(Math.round(def.hull * 1.3));
    const s0 = world.run.score;
    bulletAt(world, e.x, e.z, 999, { hp: 0 });
    tick(world, STEP);
    expect(e.dead).toBe(true);
    expect(world.run.score - s0).toBe(Math.round(def.score * 1.5));
  });

  it('Standard flies by the book', () => {
    const world = createWorld(1234);
    addPlayer(world, 'p1', 'raptor');
    startMission(world);
    const def = content.enemies.get('wasp')!;
    const e = spawnEnemy(world, def, -4, -14, 1);
    expect(e.maxHp).toBe(def.hull);
    const s0 = world.run.score;
    bulletAt(world, e.x, e.z, 999, { hp: 0 });
    tick(world, STEP);
    expect(world.run.score - s0).toBe(def.score);
  });
});
