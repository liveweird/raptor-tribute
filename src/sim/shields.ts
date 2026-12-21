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
): number {
  if (damage <= 0 || world.rulesVersion === 0) return damage;
  if (target.maxShield <= 0) return damage;

  target.shieldDelay = Math.max(target.shieldDelay, target.def.shieldRegenDelay);
  if (target.shield <= 0) return damage;

  const bypass = Math.min(damage, Math.max(0, shieldPierce));
  const absorbed = Math.min(target.shield, damage - bypass);
  if (absorbed <= 0) return damage;

  target.shield -= absorbed;
  world.events.push({
    t: 'shieldHit',
    x: target.x,
    z: target.z,
    target: targetKind,
    color: '#48dbfb',
  });
  return damage - absorbed;
}
