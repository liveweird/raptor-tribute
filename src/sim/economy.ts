/**
 * Economy — pure math for the between-mission shop.
 *
 * No world access in here: cost curves and stat derivation are plain
 * functions so they are trivially unit-testable (tests/economy.test.ts).
 */
import { content } from '../content/registry';
import type { Ship, Upgrade } from '../content/schemas';

/** Derived player combat/movement stats (ship base + upgrades + drafts). */
export interface PlayerStats {
  maxHull: number;
  speed: number;
  fireRateMult: number;
  damageMult: number;
  /** Projectile lifetime multiplier (Range Finder draft). */
  rangeMult: number;
  /** Orbiting missile drones (Missile Drones draft). */
  companions: number;
  /** Regenerating shield pool size (Aegis Matrix draft). */
  shieldMax: number;
  /** Shield regen rate, points/second once the delay lapses. */
  shieldRegen: number;
  /** Extra targets vulcan rounds pass through (Piercing Rounds). */
  vulcanPierce: number;
  /** Flat shield damage bypassed per hit (Piercing Rounds). */
  shieldPierce: number;
  /** Pickup attraction radius beyond the base (Tractor Magnet). */
  magnet: number;
  /** Poison damage per second applied by vulcan hits (Venom Rounds). */
  poisonDps: number;
  /** Chance a vulcan hit applies its poison (Venom Rounds). */
  poisonChance: number;
  /** Blast damage when a vulcan round kills (Explosive Rounds). */
  explosive: number;
  /** Chance a hit freezes the target's movement (Cryo Rounds). */
  freezeChance: number;
  /** Fraction of incoming damage ignored (Reactive Armor draft). */
  damageReduction: number;
}

/** Cost of the *next* level. Infinity when maxed out. */
export function upgradeCost(def: Upgrade, level: number): number {
  if (level >= def.maxLevel) return Infinity;
  return Math.round(def.baseCost * Math.pow(def.growth, level));
}

/** An upgrade benefits the entire wing and can use any seat's credits. */
export function teamCredits(players: readonly { readonly credits: number }[]): number {
  return players.reduce((total, player) => total + player.credits, 0);
}

/** Ship base stats + shop upgrades + drafted tier upgrades. */
export function computeStats(
  ship: Ship,
  levels: Record<string, number>,
  draftLevels: Record<string, number> = {},
): PlayerStats {
  let maxHull = ship.hull;
  let speed = ship.speed;
  let fireRateMult = 1;
  let damageMult = 1;
  let rangeMult = 1;
  let companions = 0;
  let shieldMax = 0;
  let shieldRegen = 0;
  let vulcanPierce = 0;
  let shieldPierce = 0;
  let magnet = 0;
  let poisonDps = 0;
  let poisonChance = 0;
  let explosive = 0;
  let freezeChance = 0;
  let damageReduction = 0;

  for (const u of content.allUpgrades) {
    if (u.kind !== 'stat' || u.stat === undefined || u.per === undefined) continue;
    const lvl = levels[u.id] ?? 0;
    if (lvl <= 0) continue;
    switch (u.stat) {
      case 'hull':
        maxHull += u.per * lvl;
        break;
      case 'speed':
        speed += u.per * lvl;
        break;
      case 'fireRate':
        fireRateMult += u.per * lvl;
        break;
      case 'damage':
        damageMult += u.per * lvl;
        break;
      default: {
        // Compile-time exhaustiveness: a new UpgradeStat must land here.
        const exhaustive: never = u.stat;
        throw new Error(`unknown upgrade stat: ${String(exhaustive)}`);
      }
    }
  }

  for (const d of content.allDrafts) {
    const lvl = draftLevels[d.id] ?? 0;
    if (lvl <= 0) continue;
    switch (d.stat) {
      case 'fireRate':
        fireRateMult += d.per * lvl;
        break;
      case 'range':
        rangeMult += d.per * lvl;
        break;
      case 'companions':
        companions += Math.round(d.per) * lvl;
        break;
      case 'hull':
        maxHull += d.per * lvl;
        break;
      case 'shield':
        shieldMax += d.per * lvl;
        shieldRegen += (d.per2 ?? 0) * lvl;
        break;
      case 'pierce':
        vulcanPierce += Math.round(d.per) * lvl;
        shieldPierce += (d.per2 ?? 0) * lvl;
        break;
      case 'magnet':
        magnet += d.per * lvl;
        break;
      case 'poison':
        poisonChance += d.per * lvl;
        poisonDps += (d.per2 ?? 0) * lvl;
        break;
      case 'explosive':
        explosive += d.per * lvl;
        break;
      case 'freeze':
        freezeChance += d.per * lvl;
        break;
      case 'damageReduction':
        damageReduction += d.per * lvl;
        break;
      default: {
        // Compile-time exhaustiveness: a new DraftStat must land here.
        const exhaustive: never = d.stat;
        throw new Error(`unknown draft stat: ${String(exhaustive)}`);
      }
    }
  }

  return {
    maxHull: Math.round(maxHull),
    speed,
    fireRateMult,
    damageMult,
    rangeMult,
    companions,
    shieldMax: Math.round(shieldMax),
    shieldRegen,
    vulcanPierce,
    shieldPierce,
    magnet,
    poisonDps,
    poisonChance,
    explosive,
    freezeChance,
    damageReduction,
  };
}

export type PurchaseReason = 'maxed' | 'funds' | 'ok';

export interface PurchaseResult {
  reason: PurchaseReason;
  credits: number;
  level: number;
}

/** Attempt a purchase; returns the new wallet/level or why it failed. */
export function tryPurchase(credits: number, def: Upgrade, level: number): PurchaseResult {
  if (level >= def.maxLevel) {
    return { reason: 'maxed', credits, level };
  }
  const cost = upgradeCost(def, level);
  if (credits < cost) {
    return { reason: 'funds', credits, level };
  }
  return { reason: 'ok', credits: credits - cost, level: level + 1 };
}
