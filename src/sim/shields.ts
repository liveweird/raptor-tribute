/**
 * Entity-level enemy and boss shields.
 *
 * A shield pool sits in front of hull damage, including damage routed to an
 * individual segment. `shieldPierce` is a flat portion of each hit that goes
 * straight through the pool; it is deliberately unrelated to target
 * penetration (`Bullet.pierceLeft`).
 */
import type { BossEntity, EnemyEntity, World } from './world';

type ShieldedEntity = EnemyEntity | BossEntity;

/** Optional weapon-specific shaping for shield and exposed-hull damage. */
export interface DamageProfile {
  /** Ignore regenerating shield pools while preserving true invulnerability. */
  shieldBypass?: boolean;
  /** Shield points removed per point of raw damage eligible for absorption. */
  shieldDamageMult?: number;
  /** Hull damage dealt per point of raw damage left exposed after absorption. */
  hullDamageMult?: number;
}

export interface ShieldDamageResult {
  shieldDamage: number;
  hullDamage: number;
}

/**
 * Resolve raw damage against a shield pool without mutating game state.
 *
 * Flat piercing is measured in raw damage. Shield multipliers affect how
 * quickly the pool is spent, and overflow is converted back to raw damage
 * before the hull multiplier is applied exactly once.
 */
export function resolveShieldDamage(
  shield: number,
  damage: number,
  shieldPierce = 0,
  profile?: DamageProfile,
): ShieldDamageResult {
  if (damage <= 0) return { shieldDamage: 0, hullDamage: damage };

  const bypass = profile?.shieldBypass ? damage : Math.min(damage, Math.max(0, shieldPierce));
  const eligible = damage - bypass;
  const shieldMult = Math.max(0, profile?.shieldDamageMult ?? 1);
  const hullMult = Math.max(0, profile?.hullDamageMult ?? 1);
  const shieldDamage = Math.min(Math.max(0, shield), eligible * shieldMult);
  const absorbedRaw = shieldMult > 0 ? shieldDamage / shieldMult : 0;
  const exposedRaw = bypass + eligible - absorbedRaw;

  return { shieldDamage, hullDamage: exposedRaw * hullMult };
}

/** Restore a shield after its post-hit quiet period has elapsed. */
export function rechargeShield(target: ShieldedEntity, dt: number): void {
  if (target.maxShield <= 0) return;
  target.shieldDelay = Math.max(0, target.shieldDelay - dt);
  if (target.shieldDelay > 0 || target.shield >= target.maxShield) return;
  target.shield = Math.min(target.maxShield, target.shield + target.shieldRegen * dt);
}

/**
 * Apply a hit to an entity shield and return the damage left for hull/segments.
 * Any damaging hit starts the recharge delay, even when piercing bypasses the
 * pool completely. A fully absorbed hit still returns the original damage from
 * the caller's damage function so it is presented as a shield hit, not armor.
 */
export function absorbShield(
  world: World,
  target: ShieldedEntity,
  damage: number,
  shieldPierce: number,
  targetKind: 'enemy' | 'boss',
  profile?: DamageProfile,
): number {
  if (damage <= 0) return damage;
  if (target.maxShield <= 0) return damage * Math.max(0, profile?.hullDamageMult ?? 1);

  target.shieldDelay = Math.max(target.shieldDelay, target.def.shieldRegenDelay);
  const resolved = resolveShieldDamage(target.shield, damage, shieldPierce, profile);
  if (resolved.shieldDamage <= 0) return resolved.hullDamage;

  target.shield -= resolved.shieldDamage;
  world.events.push({
    t: 'shieldHit',
    x: target.x,
    z: target.z,
    target: targetKind,
    color: '#48dbfb',
  });
  return resolved.hullDamage;
}
