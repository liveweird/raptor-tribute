/**
 * Loot: pickup spawning, kill drop tables, weapon drops and pickup
 * magnetism/collection.
 */
import { circlesOverlap } from '../core/math';
import type { Drop } from '../content/schemas';
import { grantXp } from './drafts';
import type { PickupEntity, PlayerEntity, World } from './world';
import {
  DROP_POOL_RULES_VERSION,
  MAGNET_BASE,
  POWERUP_CAP,
  SHIELD_PICKUP,
  SPEED_DURATION,
  WEAPON_DROP_CHANCE,
  XP_PICKUP,
  equipBonusWeapon,
  shieldCap,
} from './world';

const MAGNET_ACCEL = 55;
const MAGNET_CAP = 20;
const REPAIR_VALUE = 25;

export function spawnPickup(
  world: World,
  kind: PickupEntity['kind'],
  x: number,
  z: number,
  value: number,
  powerUpId?: string,
): void {
  const a = world.rng.range(0, Math.PI * 2);
  const s = world.rng.range(1.5, 4);
  world.pickups.push({
    id: world.nextId++,
    kind,
    x,
    z,
    vx: Math.cos(a) * s,
    vz: Math.sin(a) * s,
    value,
    powerUpId,
    t: 0,
    dead: false,
  });
}

/** Kills always drop their credit purse; extra drops roll per-table.
 *  Drop odds scale with the difficulty's drop multiplier. */

export function dropLoot(
  world: World,
  x: number,
  z: number,
  credits: [number, number],
  drops: readonly Drop[],
): void {
  const purse = world.rng.int(credits[0], credits[1]);
  if (purse > 0) spawnPickup(world, 'credit', x, z, purse);
  for (const d of drops) {
    if (!world.rng.chance(d.chance * world.difficulty.drops)) continue;
    const value =
      d.kind === 'repair'
        ? REPAIR_VALUE
        : d.kind === 'credit'
          ? Math.max(1, Math.round(purse / 2))
          : 0; // power-up/xp pickups carry no value
    spawnPickup(world, d.kind, x, z, value, d.powerUp);
  }
  maybeDropWeapon(world, x, z);
}

/**
 * Unlocked shop weapons enter the field as rare drops. The drop pool
 * skips weapons every living seat already carries, so a drop is never
 * pure waste for the whole party. Rules < 10 filtered against the
 * first living seat only.
 */

function maybeDropWeapon(world: World, x: number, z: number): void {
  if (world.run.unlockedWeapons.length === 0) return;
  if (!world.rng.chance(WEAPON_DROP_CHANCE * world.difficulty.drops)) return;
  const alive = world.players.filter((pl) => pl.alive);
  if (alive.length === 0) return;
  const pool =
    world.rulesVersion >= DROP_POOL_RULES_VERSION
      ? world.run.unlockedWeapons.filter((w) => !alive.every((pl) => pl.weapons.includes(w)))
      : world.run.unlockedWeapons.filter((w) => !alive[0]!.weapons.includes(w));
  if (pool.length === 0) return;
  const weaponId = pool[world.rng.int(0, pool.length - 1)];
  const a = world.rng.range(0, Math.PI * 2);
  const s = world.rng.range(1.5, 4);
  world.pickups.push({
    id: world.nextId++,
    kind: 'weapon',
    x,
    z,
    vx: Math.cos(a) * s,
    vz: Math.sin(a) * s,
    value: 0,
    weaponId,
    t: 0,
    dead: false,
  });
}

export function stepPickups(world: World, dt: number): void {
  for (const pk of world.pickups) {
    if (pk.dead) continue;
    pk.t += dt;

    // Magnetism: pull toward the nearest living player within range.
    // Tractor Magnet drafts widen the radius per seat.
    let target: PlayerEntity | null = null;
    let bestD = Infinity;
    for (const p of world.players) {
      if (!p.alive) continue;
      const reach = MAGNET_BASE + p.stats.magnet;
      const rSq = reach * reach;
      const d = (p.x - pk.x) ** 2 + (p.z - pk.z) ** 2;
      if (d < rSq && d < bestD) {
        bestD = d;
        target = p;
      }
    }
    if (target) {
      const d = Math.sqrt(bestD) || 1;
      pk.vx += ((target.x - pk.x) / d) * MAGNET_ACCEL * dt;
      pk.vz += ((target.z - pk.z) / d) * MAGNET_ACCEL * dt;
      const v = Math.hypot(pk.vx, pk.vz);
      if (v > MAGNET_CAP) {
        pk.vx *= MAGNET_CAP / v;
        pk.vz *= MAGNET_CAP / v;
      }
    }
    const drag = Math.exp(-1.2 * dt);
    pk.vx *= drag;
    pk.vz *= drag;
    pk.x += pk.vx * dt;
    pk.z += pk.vz * dt;

    for (const p of world.players) {
      if (!p.alive) continue;
      if (!circlesOverlap(pk, 0.5, p, p.ship.radius + 0.6)) continue;
      pk.dead = true;
      switch (pk.kind) {
        case 'credit':
          // Split wallets: the seat that collects keeps the credits.
          p.credits += pk.value;
          break;
        case 'repair':
          p.hull = Math.min(p.maxHull, p.hull + pk.value);
          break;
        case 'shield':
          // Shield cell: tops up the Aegis pool (capped at the drafted
          // max, or the flat cell allowance without the draft).
          p.shield = Math.min(shieldCap(p), p.shield + SHIELD_PICKUP);
          break;
        case 'xp':
          grantXp(world, XP_PICKUP);
          break;
        case 'speed':
          p.speedT = SPEED_DURATION;
          break;
        case 'powerup':
          // One charge of the carried power-up type.
          if (pk.powerUpId) {
            const carried = p.powerups[pk.powerUpId] ?? 0;
            p.powerups[pk.powerUpId] = Math.min(POWERUP_CAP, carried + 1);
          }
          break;
        case 'weapon':
          // One bonus slot: the drop replaces any previous bonus weapon.
          if (pk.weaponId) equipBonusWeapon(p, pk.weaponId);
          break;
      }
      world.events.push({ t: 'pickup', x: pk.x, z: pk.z, kind: pk.kind, value: pk.value });
      break;
    }
    if (pk.t > 14) pk.dead = true; // stale loot expires
  }
}

// ----------------------------------------------------------- collisions

/** Resolve one ballistic bullet/cover interaction. Returns true when the
 *  bullet is stopped by the prop. */
