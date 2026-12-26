/**
 * Direct damage application: player/enemy/segment/prop/boss hits,
 * kills and the loot hooks they trigger. AoE blasts live in
 * detonations.ts; bullet lifecycle in bullets.ts.
 */
import { grantXp } from './drafts';
import { removeBossModules } from './boss-modules';
import { releaseEscortShields } from './encounter-enemies';
import { absorbShield, resolveShieldDamage, type DamageProfile } from './shields';
import { dropLoot, spawnPickup } from './loot';
import type {
  BossEntity,
  EnemyEntity,
  PlayerEntity,
  PropEntity,
  SegmentState,
  World,
} from './world';
import {
  COMBO_WINDOW,
  comboMult,
  FUEL_BLAST_DAMAGE,
  FUEL_BLAST_RADIUS,
  HP_BAR_DURATION,
  SHIELD_REGEN_DELAY,
} from './world';

const INVULN_ON_HIT = 0.7;
const REPAIR_VALUE = 25;

export function hurtPlayer(
  world: World,
  p: PlayerEntity,
  damage: number,
  profile?: DamageProfile,
): void {
  if (!p.alive || p.invuln > 0) return;
  // Everything that hurts a player is enemy- or hazard-sourced: the
  // difficulty knob scales it all.
  damage *= world.difficulty.damage;
  damage *= Math.max(0, 1 - p.stats.damageReduction);
  if (p.shieldT > 0) {
    // Shield bubble: total absorption, the hull is untouched.
    world.events.push({ t: 'shieldHit', x: p.x, z: p.z });
    return;
  }
  if (p.shield > 0) {
    // Aegis pool: soak what it can, spill the remainder into the hull.
    const resolved = resolveShieldDamage(p.shield, damage, 0, profile);
    if (resolved.shieldDamage > 0) {
      p.shield -= resolved.shieldDamage;
      p.shieldDelay = SHIELD_REGEN_DELAY;
      world.events.push({ t: 'shieldHit', x: p.x, z: p.z });
    }
    damage = resolved.hullDamage;
  } else {
    damage *= Math.max(0, profile?.hullDamageMult ?? 1);
  }
  if (damage <= 0) return;
  p.hull -= damage;
  p.bountyT = 0; // taking a hit breaks the bounty multiplier
  p.flash = 0.25;
  p.invuln = INVULN_ON_HIT;
  world.events.push({ t: 'playerHurt', x: p.x, z: p.z });
  world.hitStop = Math.max(world.hitStop, 0.04);
  if (p.hull > 0) return;

  p.hull = 0;
  p.alive = false;
  world.events.push({ t: 'playerDown', x: p.x, z: p.z });
  world.hitStop = Math.max(world.hitStop, 0.3);
  if (world.players.every((pl) => !pl.alive)) {
    world.over = 'gameover';
    world.events.push({ t: 'gameOver' });
  }
}

export function damageEnemy(
  world: World,
  e: EnemyEntity,
  damage: number,
  shieldPierce = 0,
  profile?: DamageProfile,
): number {
  if (e.dead) return 0;
  // Keep aggregate hull and segment hull in sync for every damage source.
  if (e.segments.length > 0) {
    return damageEnemyPart(world, e, damage, shieldPierce, profile);
  }
  // Armor soaks the hit whole: zero damage, the caller renders a ricochet.
  if (e.armor > 0) return 0;
  const remaining = absorbShield(world, e, damage, shieldPierce, 'enemy', profile);
  e.hp -= remaining;
  e.flash = 0.12;
  e.hpBar = HP_BAR_DURATION;
  if (e.hp > 0) return damage;
  killEnemy(world, e);
  return damage;
}

/** The shared kill path: score, XP, boom, loot. */

export function killEnemy(world: World, e: EnemyEntity): void {
  e.dead = true;
  if (e.def.id === 'shield_tender') releaseEscortShields(world, e.id);
  if (e.bossParentId !== undefined) {
    world.events.push({
      t: 'kill',
      x: e.x,
      z: e.z,
      kind: 'enemy',
      color: e.def.color,
      scale: e.def.radius,
    });
    return;
  }
  // Kill chain: kills inside the window stack the score multiplier.
  world.run.comboCount = world.run.comboT > 0 ? world.run.comboCount + 1 : 1;
  world.run.comboT = COMBO_WINDOW;
  const bounty = world.players.some((pl) => pl.bountyT > 0) ? 2 : 1;
  world.run.score += Math.round(
    e.def.score * comboMult(world.run.comboCount) * world.challenge.score * bounty,
  );
  grantXp(world, e.def.score);
  world.events.push({
    t: 'kill',
    x: e.x,
    z: e.z,
    kind: 'enemy',
    color: e.def.color,
    scale: e.def.radius,
  });
  dropLoot(world, e.x, e.z, e.def.credits, e.def.drops);
}

/**
 * Damage one segment of a multi-segment mob. Roles bite on destruction:
 * fuel detonates against nearby players; engines/radars/guns are handled
 * by the movement and firing systems. The mob dies when every piece is
 * gone.
 */

export function damageSegment(
  world: World,
  e: EnemyEntity,
  s: SegmentState,
  damage: number,
  shieldPierce = 0,
  profile?: DamageProfile,
): number {
  if (e.dead || s.dead || e.armor > 0) return 0;
  const remaining = absorbShield(world, e, damage, shieldPierce, 'enemy', profile);
  s.hp -= remaining;
  s.flash = 0.12;
  s.hpBar = HP_BAR_DURATION;
  e.hp = e.segments.reduce((n, seg) => n + Math.max(0, seg.hp), 0);
  // A fully absorbed hit still returns the original damage for presentation,
  // but cannot destroy a segment or trigger its destruction effects.
  if (remaining <= 0 || s.hp > 0) return damage;
  s.dead = true;
  if (s.def.role === 'hangar' && s.def.launchEnemy) {
    world.pendingLaunches.push({
      enemy: s.def.launchEnemy,
      x: s.x,
      z: s.z,
      count: s.def.launchCount ?? 1,
    });
  }
  world.events.push({
    t: 'kill',
    x: s.x,
    z: s.z,
    kind: 'enemy',
    color: e.def.color,
    scale: s.def.radius,
  });
  if (s.def.role === 'fuel') {
    // Fuel piece: detonate, scorching any player caught close by.
    world.events.push({ t: 'blast', x: s.x, z: s.z, radius: FUEL_BLAST_RADIUS, color: '#ffa502' });
    // Friendly fire is off in co-op: the blast still lights up, but it
    // never scorches a seat other than its own.
    if (world.players.length === 1) {
      for (const p of world.players) {
        if (!p.alive || p.invuln > 0) continue;
        const r = FUEL_BLAST_RADIUS + p.ship.radius;
        if ((p.x - s.x) ** 2 + (p.z - s.z) ** 2 > r * r) continue;
        hurtPlayer(world, p, FUEL_BLAST_DAMAGE);
      }
    }
  }
  if (e.segments.every((seg) => seg.dead)) killEnemy(world, e);
  return damage;
}

/**
 * Damage whatever part of an enemy a sourceless hit should land on:
 * a segmented mob's first living piece, or the body itself.
 */

export function damageEnemyPart(
  world: World,
  e: EnemyEntity,
  damage: number,
  shieldPierce = 0,
  profile?: DamageProfile,
): number {
  if (e.segments.length === 0) return damageEnemy(world, e, damage, shieldPierce, profile);
  const s = e.segments.find((seg) => !seg.dead);
  if (!s) return 0;
  return damageSegment(world, e, s, damage, shieldPierce, profile);
}

/**
 * True when a blast trigger radius reaches an enemy: each living
 * segment is tested (as projectile bombs do).
 */

export function damageProp(world: World, p: PropEntity, damage: number): number {
  if (p.dead) return 0;
  p.hp -= damage;
  p.flash = 0.12;
  p.hpBar = HP_BAR_DURATION;
  if (p.hp > 0) return damage;
  p.dead = true;
  world.events.push({ t: 'propBreak', x: p.x, z: p.z, color: p.def.color });
  world.events.push({
    t: 'kill',
    x: p.x,
    z: p.z,
    kind: 'prop',
    color: p.def.color,
    scale: p.def.radius,
  });
  for (const d of p.def.drops) {
    if (!world.rng.chance(d.chance)) continue;
    const value =
      d.kind === 'repair' ? REPAIR_VALUE : d.kind === 'credit' ? world.rng.int(3, 9) : 0; // power-up pickups carry no value
    spawnPickup(world, d.kind, p.x, p.z, value, d.powerUp);
  }
  return damage;
}

export function damageBoss(
  world: World,
  boss: BossEntity,
  damage: number,
  shieldPierce = 0,
  profile?: DamageProfile,
): number {
  if (boss.dead) return 0;
  // Phase-transition armor: brief ricochet-only window (see stepBoss).
  if (boss.armor > 0) return 0;
  const remaining = absorbShield(world, boss, damage, shieldPierce, 'boss', profile);
  boss.hp -= remaining;
  boss.flash = 0.1;
  if (boss.hp > 0) return damage;
  boss.dead = true;
  removeBossModules(world, boss.id);
  world.run.score += Math.round(boss.def.score * world.challenge.score);
  world.events.push({ t: 'bossDown', x: boss.x, z: boss.z });
  world.events.push({
    t: 'kill',
    x: boss.x,
    z: boss.z,
    kind: 'boss',
    color: boss.def.color,
    scale: boss.def.radius * 2,
  });
  world.events.push({ t: 'missionComplete', x: boss.x, z: boss.z });
  // Mission completion freezes the simulation immediately, so a physical
  // purse can never be collected. Settle the bounded bounty directly into
  // the existing team wallet before entering the terminal state.
  const bounty = world.rng.int(boss.def.credits[0], boss.def.credits[1]);
  const ledger = world.players.find((player) => player.alive) ?? world.players[0];
  if (ledger) ledger.credits += bounty;
  world.hitStop = Math.max(world.hitStop, 0.35);
  world.over = 'mission_complete';
  return damage;
}

// ----------------------------------------------------------------- loot
