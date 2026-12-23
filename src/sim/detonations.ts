/**
 * Area-of-effect detonations: the shared blast resolver plus the
 * mine/flak/projectile-bomb/vulcan triggers and the hit effects
 * (cryo freeze, poison, explosive rounds) they feed.
 */
import { damageBoss, damageEnemy, damageEnemyPart, damageSegment, hurtPlayer } from './damage';
import type { Bullet, EnemyEntity, PlayerEntity, SegmentState, World } from './world';
import {
  EXPLOSIVE_RADIUS,
  FREEZE_DURATION,
  POISON_DURATION,
  SEGMENTED_AOE_RULES_VERSION,
} from './world';

const MINE_TRIGGER = 1.7;
const MINE_BLAST = 3.6;
const FLAK_TRIGGER = 2.2;
const FLAK_BLAST = 3.0;
const PROJECTILE_BOMB_BLAST = 3.4;

export function aoeReachesEnemy(
  world: World,
  e: EnemyEntity,
  x: number,
  z: number,
  trigger: number,
): boolean {
  if (e.segments.length === 0 || world.rulesVersion < SEGMENTED_AOE_RULES_VERSION) {
    const r = trigger + e.def.radius;
    return (e.x - x) ** 2 + (e.z - z) ** 2 <= r * r;
  }
  return e.segments.some((s) => {
    if (s.dead) return false;
    const r = trigger + s.def.radius;
    return (s.x - x) ** 2 + (s.z - z) ** 2 <= r * r;
  });
}

/**
 * Damage the part of an enemy an AoE blast should land on, or `null` when
 * no part lies inside the blast radius. Rules 9+ pick the nearest living
 * segment in range; older rules keep the head check and first-living-
 * segment fallback of `damageEnemyPart`.
 */

export function damageAoEEnemy(
  world: World,
  e: EnemyEntity,
  x: number,
  z: number,
  radius: number,
  damage: number,
  shieldPierce = 0,
): number | null {
  if (e.segments.length === 0 || world.rulesVersion < SEGMENTED_AOE_RULES_VERSION) {
    const r = radius + e.def.radius;
    if ((e.x - x) ** 2 + (e.z - z) ** 2 > r * r) return null;
    return damageEnemyPart(world, e, damage, shieldPierce);
  }
  let target: SegmentState | null = null;
  let nearest = Number.POSITIVE_INFINITY;
  for (const s of e.segments) {
    if (s.dead) continue;
    const r = radius + s.def.radius;
    const distance = (s.x - x) ** 2 + (s.z - z) ** 2;
    if (distance > r * r || distance >= nearest) continue;
    nearest = distance;
    target = s;
  }
  if (!target) return null;
  return damageSegment(world, e, target, damage, shieldPierce);
}

/**
 * One AoE detonation for mines, flak, projectile bombs and Explosive
 * Rounds. The blasts differ only in parameters: which side takes damage,
 * where the `hit` event is anchored, whether zero-damage hits are
 * reported, whether the boss is in scope, and how segmented enemies are
 * damaged (projectile bombs always take the nearest segment; the others
 * go through the rules-versioned `damageAoEEnemy`). Props are never
 * damaged by any AoE.
 */

export function detonateBlast(
  world: World,
  opts: {
    x: number;
    z: number;
    radius: number;
    color: string;
    damage: number;
    shieldPierce?: number;
    /** 'player' blasts damage enemies and the boss; 'enemy' blasts scorch players. */
    side: 'player' | 'enemy';
    /** Anchor for enemy `hit` events: the blast centre or the enemy itself. */
    hitAt: 'blast' | 'enemy';
    /** Report enemy hits only when they dealt damage (vulcan/flak). */
    positiveOnly: boolean;
    hitsBoss: boolean;
    /** Damage segmented enemies by nearest segment regardless of rules version. */
    bombDamage?: boolean;
  },
): void {
  const { x, z, radius, color, damage, shieldPierce = 0 } = opts;
  world.events.push({ t: 'blast', x, z, radius, color });
  if (opts.side === 'enemy') {
    for (const p of world.players) {
      if (!p.alive) continue;
      const r = radius + p.ship.radius;
      if ((p.x - x) ** 2 + (p.z - z) ** 2 > r * r) continue;
      hurtPlayer(world, p, damage);
    }
    return;
  }
  for (const e of world.enemies) {
    if (e.dead) continue;
    const dealt = opts.bombDamage
      ? damageProjectileBombEnemy(world, e, x, z, radius, damage, shieldPierce)
      : damageAoEEnemy(world, e, x, z, radius, damage, shieldPierce);
    if (dealt === null || (opts.positiveOnly && dealt <= 0)) continue;
    world.events.push({
      t: 'hit',
      x: opts.hitAt === 'blast' ? x : e.x,
      z: opts.hitAt === 'blast' ? z : e.z,
      color,
      target: 'enemy',
      dealt,
    });
  }
  if (!opts.hitsBoss) return;
  const boss = world.boss;
  if (!boss || boss.dead) return;
  const r = radius + boss.def.radius;
  if ((boss.x - x) ** 2 + (boss.z - z) ** 2 > r * r) return;
  const dealt = damageBoss(world, boss, damage, shieldPierce);
  world.events.push({ t: 'hit', x: boss.x, z: boss.z, color, target: 'boss', dealt });
}

export function vulcanBlast(
  world: World,
  x: number,
  z: number,
  damage: number,
  shieldPierce = 0,
): void {
  // Rules 9+: explosive blasts reach the boss, like every other AoE.
  detonateBlast(world, {
    x,
    z,
    radius: EXPLOSIVE_RADIUS,
    color: '#ffa502',
    damage,
    shieldPierce,
    side: 'player',
    hitAt: 'blast',
    positiveOnly: true,
    hitsBoss: world.rulesVersion >= SEGMENTED_AOE_RULES_VERSION,
  });
}

/**
 * Opposing fire intercepts destructible projectiles. Energy rounds (hp 0)
 * are immune and simply carry on; ordnance trades hp with whatever it
 * intersects — rockets and torpedoes pop in a single hit, timed bombs
 * detonate their full blast, and mines soak a few. Works both ways: the CPU
 * shoots down the player's rockets, and the player can knock enemy missiles
 * out of the air.
 */

export function applyPlayerHitEffects(
  world: World,
  shooter: PlayerEntity,
  e: EnemyEntity,
  bullet: Bullet,
  includeVulcan: boolean,
): void {
  // Cryo Rounds: any hit may freeze the target's movement.
  tryFreeze(world, shooter, e);
  if (!includeVulcan || bullet.weaponId !== 'vulcan') return;
  // Vulcan specializations (drafts): poison on hit, blasts on kill. Segmented
  // hits used to skip these effects; rules 0–3 retain that legacy behavior.
  if (shooter.stats.poisonDps > 0 && !e.dead && world.rng.chance(shooter.stats.poisonChance)) {
    e.poisonDps = shooter.stats.poisonDps;
    e.poisonT = POISON_DURATION;
    e.poisonTick = 0;
  }
  if (e.dead && shooter.stats.explosive > 0) {
    vulcanBlast(world, e.x, e.z, shooter.stats.explosive, bullet.shieldPierce);
  }
}

/** Cryo Rounds: a hit may freeze the target's movement for a beat. */

export function tryFreeze(world: World, shooter: PlayerEntity, e: EnemyEntity): void {
  if (shooter.stats.freezeChance <= 0) return;
  if (world.rng.chance(shooter.stats.freezeChance)) {
    e.freezeT = FREEZE_DURATION;
    world.events.push({ t: 'freeze', x: e.x, z: e.z });
  }
}

/** True when an enemy or the boss has drifted into the mine's fuse. */

export function mineArmed(world: World, mine: Bullet): boolean {
  if (mine.owner === 'enemy') {
    // CPU mines fuse on the players instead.
    for (const p of world.players) {
      if (!p.alive || p.invuln > 0) continue;
      const r = MINE_TRIGGER + p.ship.radius;
      if ((p.x - mine.x) ** 2 + (p.z - mine.z) ** 2 <= r * r) return true;
    }
    return false;
  }
  for (const e of world.enemies) {
    if (e.dead) continue;
    if (aoeReachesEnemy(world, e, mine.x, mine.z, MINE_TRIGGER)) return true;
  }
  const boss = world.boss;
  if (boss && !boss.dead) {
    const r = MINE_TRIGGER + boss.def.radius;
    if ((boss.x - mine.x) ** 2 + (boss.z - mine.z) ** 2 <= r * r) return true;
  }
  return false;
}

/** Detonate: full damage to everything inside the blast radius. */

export function detonateMine(world: World, mine: Bullet): void {
  mine.dead = true;
  detonateBlast(world, {
    x: mine.x,
    z: mine.z,
    radius: MINE_BLAST,
    color: mine.color,
    damage: mine.damage,
    shieldPierce: mine.shieldPierce,
    side: mine.owner === 'enemy' ? 'enemy' : 'player',
    hitAt: 'enemy',
    positiveOnly: false,
    hitsBoss: true,
  });
}

/**
 * Damage the body or the living segment nearest a projectile bomb's blast.
 * Unlike `damageAoEEnemy`, this always takes the nearest segment, at any
 * rules version — projectile bombs were segment-aware before rules 9.
 */

export function damageProjectileBombEnemy(
  world: World,
  enemy: EnemyEntity,
  x: number,
  z: number,
  radius: number,
  damage: number,
  shieldPierce = 0,
): number | null {
  if (enemy.segments.length === 0) {
    const r = radius + enemy.def.radius;
    if ((enemy.x - x) ** 2 + (enemy.z - z) ** 2 > r * r) return null;
    return damageEnemy(world, enemy, damage, shieldPierce);
  }

  let target: SegmentState | null = null;
  let nearest = Number.POSITIVE_INFINITY;
  for (const segment of enemy.segments) {
    if (segment.dead) continue;
    const r = radius + segment.def.radius;
    const distance = (segment.x - x) ** 2 + (segment.z - z) ** 2;
    if (distance > r * r || distance >= nearest) continue;
    nearest = distance;
    target = segment;
  }
  if (!target) return null;
  return damageSegment(world, enemy, target, damage, shieldPierce);
}

/** Detonate a timed bomb exactly once, with the same full blast for every trigger. */

export function detonateProjectileBomb(world: World, bomb: Bullet): void {
  if (bomb.dead) return;
  bomb.dead = true;
  detonateBlast(world, {
    x: bomb.x,
    z: bomb.z,
    radius: PROJECTILE_BOMB_BLAST,
    color: bomb.color,
    damage: bomb.damage,
    shieldPierce: bomb.shieldPierce,
    side: bomb.owner === 'enemy' ? 'enemy' : 'player',
    hitAt: 'enemy',
    positiveOnly: false,
    hitsBoss: true,
    bombDamage: true,
  });
}

// ------------------------------------------------------------- wild arms

/** The nearest living ship to a point — orbiting drones tether to it. */

export function flakArmed(world: World, flak: Bullet): boolean {
  for (const e of world.enemies) {
    if (e.dead) continue;
    if (aoeReachesEnemy(world, e, flak.x, flak.z, FLAK_TRIGGER)) return true;
  }
  const boss = world.boss;
  if (boss && !boss.dead) {
    const r = FLAK_TRIGGER + boss.def.radius;
    if ((boss.x - flak.x) ** 2 + (boss.z - flak.z) ** 2 <= r * r) return true;
  }
  return false;
}

/** Flak airburst: full damage to everything inside the blast radius. */

export function detonateFlak(world: World, flak: Bullet): void {
  flak.dead = true;
  detonateBlast(world, {
    x: flak.x,
    z: flak.z,
    radius: FLAK_BLAST,
    color: flak.color,
    damage: flak.damage,
    shieldPierce: flak.shieldPierce,
    side: 'player',
    hitAt: 'blast',
    positiveOnly: true,
    hitsBoss: true,
  });
}

// ----------------------------------------------------------------- cull

/** Compact an entity array in place, dropping dead entries. */
