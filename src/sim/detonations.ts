/**
 * Area-of-effect detonations: the shared blast resolver plus the
 * mine/flak/projectile-bomb/vulcan triggers and the hit effects
 * (cryo freeze, poison, explosive rounds) they feed.
 */
import { content } from '../content/registry';
import { spawnVolley } from './weapons';
import { damageBoss, damageEnemyPart, damageSegment, hurtPlayer } from './damage';
import type { DamageProfile } from './shields';
import type { Bullet, EnemyEntity, PlayerEntity, SegmentState, World } from './world';
import { EXPLOSIVE_RADIUS, FREEZE_DURATION, POISON_DURATION } from './world';

const MINE_TRIGGER = 1.7;
const MINE_BLAST = 3.6;
const FLAK_TRIGGER = 2.2;
const FLAK_BLAST = 3.0;
const PROJECTILE_BOMB_BLAST = 3.4;

export function aoeReachesEnemy(e: EnemyEntity, x: number, z: number, trigger: number): boolean {
  if (e.segments.length === 0) {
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
 * no part lies inside the blast radius. Segmented enemies take the hit on
 * their nearest living segment in range.
 */

export function damageAoEEnemy(
  world: World,
  e: EnemyEntity,
  x: number,
  z: number,
  radius: number,
  damage: number,
  shieldPierce = 0,
  profile?: DamageProfile,
): number | null {
  if (e.segments.length === 0) {
    const r = radius + e.def.radius;
    if ((e.x - x) ** 2 + (e.z - z) ** 2 > r * r) return null;
    return damageEnemyPart(world, e, damage, shieldPierce, profile);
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
  return damageSegment(world, e, target, damage, shieldPierce, profile);
}

/**
 * One AoE detonation for mines, flak, projectile bombs and Explosive
 * Rounds. The blasts differ only in parameters: which side takes damage,
 * where the `hit` event is anchored, whether zero-damage hits are
 * reported, and whether the boss is in scope. All go through
 * `damageAoEEnemy`, which takes the nearest living segment. Props are
 * never damaged by any AoE.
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
    profile?: DamageProfile;
    /** Direct-impact victim that must not receive the secondary blast again. */
    excludeId?: number | string;
    /** 'player' blasts damage enemies and the boss; 'enemy' blasts scorch players. */
    side: 'player' | 'enemy';
    /** Anchor for enemy `hit` events: the blast centre or the enemy itself. */
    hitAt: 'blast' | 'enemy';
    /** Report enemy hits only when they dealt damage (vulcan/flak). */
    positiveOnly: boolean;
    hitsBoss: boolean;
  },
): void {
  const { x, z, radius, color, damage, shieldPierce = 0 } = opts;
  world.events.push({ t: 'blast', x, z, radius, color });
  if (opts.side === 'enemy') {
    for (const p of world.players) {
      if (!p.alive || p.id === opts.excludeId) continue;
      const r = radius + p.ship.radius;
      if ((p.x - x) ** 2 + (p.z - z) ** 2 > r * r) continue;
      hurtPlayer(world, p, damage, opts.profile);
    }
    return;
  }
  for (const e of world.enemies) {
    if (e.dead || e.id === opts.excludeId) continue;
    const dealt = damageAoEEnemy(world, e, x, z, radius, damage, shieldPierce, opts.profile);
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
  if (!boss || boss.dead || boss.id === opts.excludeId) return;
  const r = radius + boss.def.radius;
  if ((boss.x - x) ** 2 + (boss.z - z) ** 2 > r * r) return;
  const dealt = damageBoss(world, boss, damage, shieldPierce, opts.profile);
  world.events.push({ t: 'hit', x: boss.x, z: boss.z, color, target: 'boss', dealt });
}

export function vulcanBlast(
  world: World,
  x: number,
  z: number,
  damage: number,
  shieldPierce = 0,
): void {
  // Explosive blasts reach the boss, like every other AoE.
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
    hitsBoss: true,
  });
}

/** Apply weapon burns and the firing pilot's draft effects to a direct hit. */
export function applyPlayerHitEffects(
  world: World,
  shooter: PlayerEntity,
  e: EnemyEntity,
  bullet: Bullet,
  includeVulcan: boolean,
): void {
  // Cryo Rounds: any hit may freeze the target's movement.
  tryFreeze(world, shooter, e);
  // Weapon burns (incinerating rockets): apply from the weapon itself.
  const weapon = content.weapons.get(bullet.weaponId);
  const burnDps = bullet.burnDps ?? (weapon?.burnDps ?? 0) * shooter.stats.damageMult;
  const burnDuration = bullet.burnDuration ?? weapon?.burnDuration ?? 0;
  if (burnDps > 0 && burnDuration > 0 && !e.dead) {
    // Refreshing a live burn preserves its partial tick. Rapid impacts must
    // not keep resetting the accumulator and suppress all damage-over-time.
    if (e.burnT <= 0) e.burnTick = 0;
    e.burnDps = burnDps;
    e.burnT = burnDuration;
  }
  propagateFlashover(world, bullet, e);
  if (!includeVulcan || bullet.weaponId !== 'vulcan') return;
  // Vulcan specializations (drafts): poison on hit, blasts on kill. Segmented
  if (shooter.stats.poisonDps > 0 && !e.dead && world.rng.chance(shooter.stats.poisonChance)) {
    e.poisonDps = shooter.stats.poisonDps;
    e.poisonT = POISON_DURATION;
    e.poisonTick = 0;
  }
  if (e.dead && shooter.stats.explosive > 0) {
    vulcanBlast(world, e.x, e.z, shooter.stats.explosive, bullet.shieldPierce);
  }
}

/** Spread a launched alternate rocket's snapshotted burn to one nearby enemy. */
export function propagateFlashover(
  world: World,
  bullet: Bullet,
  impactedEnemy?: EnemyEntity,
): void {
  const { flashover, burnDps = 0, x, z, color } = bullet;
  if (!flashover || burnDps <= 0) return;
  let target: EnemyEntity | null = null;
  const maxDistance = flashover.range ** 2;
  let nearest = Number.POSITIVE_INFINITY;
  for (const candidate of world.enemies) {
    if (candidate === impactedEnemy || candidate.dead || candidate.armor > 0 || candidate.burnT > 0)
      continue;
    const distance = (candidate.x - x) ** 2 + (candidate.z - z) ** 2;
    // Strict comparison preserves spawn order for deterministic ties.
    if (distance > maxDistance || distance >= nearest) continue;
    nearest = distance;
    target = candidate;
  }
  if (!target) return;
  target.burnDps = burnDps * flashover.damage;
  target.burnT = flashover.duration;
  target.burnTick = 0;
  world.events.push({ t: 'flashover', x, z, targetX: target.x, targetZ: target.z, color });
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
      const r = MINE_TRIGGER * (mine.mineTriggerMult ?? 1) + p.ship.radius;
      if ((p.x - mine.x) ** 2 + (p.z - mine.z) ** 2 <= r * r) return true;
    }
    return false;
  }
  for (const e of world.enemies) {
    if (e.dead) continue;
    if (aoeReachesEnemy(e, mine.x, mine.z, MINE_TRIGGER * (mine.mineTriggerMult ?? 1))) return true;
  }
  const boss = world.boss;
  if (boss && !boss.dead) {
    const r = MINE_TRIGGER * (mine.mineTriggerMult ?? 1) + boss.def.radius;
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
    radius: MINE_BLAST * (mine.blastRadiusMult ?? 1),
    color: mine.color,
    damage: mine.damage,
    shieldPierce: mine.shieldPierce,
    side: mine.owner === 'enemy' ? 'enemy' : 'player',
    hitAt: 'enemy',
    positiveOnly: false,
    hitsBoss: true,
  });
}

/** Detonate a timed bomb exactly once, with the same full blast for every trigger. */

export function detonateProjectileBomb(world: World, bomb: Bullet): void {
  if (bomb.dead) return;
  bomb.dead = true;
  const parent = content.weapons.get(bomb.weaponId);
  const split = parent?.split;
  if (parent && split) {
    const child = content.weapons.get(split.weapon);
    if (child) {
      spawnVolley(world, {
        x: bomb.x,
        z: bomb.z,
        angle: Math.atan2(bomb.vz, bomb.vx),
        weapon: child,
        owner: bomb.owner,
        shooterId: bomb.shooterId,
        damageMult: bomb.damage / parent.damage,
        shieldPierce: Math.max(0, bomb.shieldPierce - parent.shieldPierce),
        countMult: split.count / child.count,
        spreadAdd: split.spread - child.spread,
        pattern: split.pattern,
        armingDelay: split.armingDelay,
      });
    }
  }
  detonateBlast(world, {
    x: bomb.x,
    z: bomb.z,
    radius: parent?.blastRadius ?? PROJECTILE_BOMB_BLAST,
    color: bomb.color,
    damage: bomb.damage,
    shieldPierce: bomb.shieldPierce,
    side: bomb.owner === 'enemy' ? 'enemy' : 'player',
    hitAt: 'enemy',
    positiveOnly: false,
    hitsBoss: true,
    ...(parent ? { profile: parent } : {}),
  });
}

// ------------------------------------------------------------- wild arms

/** The nearest living ship to a point — orbiting drones tether to it. */

export function flakArmed(world: World, flak: Bullet): boolean {
  if (flak.owner === 'enemy') {
    // Enemy flak arms on proximity to a living player.
    return world.players.some(
      (p) =>
        p.alive && (p.x - flak.x) ** 2 + (p.z - flak.z) ** 2 <= (FLAK_TRIGGER + p.ship.radius) ** 2,
    );
  }
  for (const e of world.enemies) {
    if (e.dead) continue;
    if (aoeReachesEnemy(e, flak.x, flak.z, FLAK_TRIGGER)) return true;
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
    side: flak.owner === 'enemy' ? 'enemy' : 'player',
    hitAt: 'blast',
    positiveOnly: true,
    hitsBoss: true,
  });
}

// ----------------------------------------------------------------- cull

/** Compact an entity array in place, dropping dead entries. */
