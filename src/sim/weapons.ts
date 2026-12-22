/**
 * Weapons runtime: turning a weapon definition into projectiles.
 * Player and enemy guns share this code path — only `owner` differs.
 */
import { content } from '../content/registry';
import type { Weapon } from '../content/schemas';
import {
  MISSILE_RULES_VERSION,
  PROJECTILE_BOMB_RULES_VERSION,
  SHOOTER_RULES_VERSION,
  type Bullet,
  type World,
} from './world';

export interface VolleyOpts {
  x: number;
  z: number;
  /** Firing direction in radians (atan2(dz, dx)). */
  angle: number;
  weapon: Weapon;
  owner: 'player' | 'enemy';
  /** Player seat firing this volley (recorded on the bullet, rules 8+). */
  shooterId?: string;
  damageMult?: number;
  /** Projectile lifetime multiplier (Range Finder draft). */
  rangeMult?: number;
  /** Extra targets a round may pass through (Piercing Rounds draft). */
  pierceLeft?: number;
  /** Flat damage that bypasses enemy/boss shields (Piercing Rounds draft). */
  shieldPierce?: number;
  /** Alt-fire overrun: volley-size / spread / size multipliers. */
  countMult?: number;
  spreadAdd?: number;
  sizeMult?: number;
}

/** Weapon values used by traces recorded before the missile tuning rules. */
const LEGACY_WEAPON_STATS: Record<string, Partial<Weapon>> = {
  swarm: { hp: 1, homing: 3.4 },
  hunter: { hp: 1, homing: 4.5 },
  rocket: { hp: 1, spread: 1.05, life: 1.8 },
  companion: { hp: 1, homing: 4.2 },
  stinger: { hp: 1, homing: 2.0 },
};

function weaponForRules(weapon: Weapon, rulesVersion: number): Weapon {
  if (rulesVersion >= MISSILE_RULES_VERSION) return weapon;
  const legacy = LEGACY_WEAPON_STATS[weapon.id];
  return legacy ? { ...weapon, ...legacy } : weapon;
}

function makeBullet(
  world: World,
  opts: VolleyOpts,
  angle: number,
  w = weaponForRules(opts.weapon, world.rulesVersion),
): Bullet {
  const size = w.size * (opts.sizeMult ?? 1);
  const fixedFuse = w.behavior === 'bomb' && world.rulesVersion >= PROJECTILE_BOMB_RULES_VERSION;
  return {
    x: opts.x,
    z: opts.z,
    vx: Math.cos(angle) * (w.speed ?? 0),
    vz: Math.sin(angle) * (w.speed ?? 0),
    damage: w.damage * (opts.damageMult ?? 1),
    radius: size,
    life: w.life * (fixedFuse ? 1 : (opts.rangeMult ?? 1)),
    owner: opts.owner,
    // Only rules 8+ record the shooter: earlier traces must keep the
    // first-living-seat fallback in collide() to replay identically.
    shooterId: world.rulesVersion >= SHOOTER_RULES_VERSION ? opts.shooterId : undefined,
    weaponId: w.id,
    pierceLeft: w.pierce ? Number.POSITIVE_INFINITY : (opts.pierceLeft ?? 0),
    shieldPierce: w.shieldPierce + (opts.owner === 'player' ? (opts.shieldPierce ?? 0) : 0),
    hp: w.hp,
    interceptCd: 0,
    homing: w.kind === 'missile' ? w.homing : 0,
    hit: [],
    color: w.color,
    size,
    dead: false,
  };
}

/** Fire one volley: `count` projectiles spread across `spread` radians. */
export function spawnVolley(world: World, opts: VolleyOpts): void {
  const w = weaponForRules(opts.weapon, world.rulesVersion);
  if (w.kind === 'beam') return; // beams are sustained corridors, not volleys
  const pool = opts.owner === 'player' ? world.bullets : world.eBullets;
  const count = Math.max(1, Math.round(w.count * (opts.countMult ?? 1)));
  const spread = w.spread + (opts.spreadAdd ?? 0);
  for (let i = 0; i < count; i++) {
    const frac = count === 1 ? 0 : i / (count - 1) - 0.5;
    const bullet = makeBullet(world, opts, opts.angle + frac * spread, w);
    // Orbiting drones space themselves evenly around the ship.
    if (w.behavior === 'orbit') bullet.phase = (i / count) * Math.PI * 2;
    pool.push(bullet);
  }
  world.events.push({ t: 'shot', x: opts.x, z: opts.z, weaponId: w.id, owner: opts.owner });
}

/** Fire a radial ring of `count` bullets (boss phases). */
export function spawnRing(
  world: World,
  x: number,
  z: number,
  count: number,
  offset: number,
  weapon: Weapon,
  owner: 'enemy',
): void {
  const pool = world.eBullets;
  for (let i = 0; i < count; i++) {
    const a = offset + (i / count) * Math.PI * 2;
    pool.push(makeBullet(world, { x, z, angle: a, weapon, owner }, a));
  }
  world.events.push({ t: 'shot', x, z, weaponId: weapon.id, owner });
}

const HOMING_ACQUIRE_RANGE = 16;
const HOMING_ACQUIRE_CONE = Math.PI / 2;

/** Nearest homing target for a bullet, or null. New rules require a target
 * in the forward acquisition cone and within range; old traces retain the
 * original unrestricted nearest-target search. */
function homingTarget(world: World, b: Bullet): { x: number; z: number } | null {
  const tuned = world.rulesVersion >= MISSILE_RULES_VERSION;
  let best: { x: number; z: number } | null = null;
  let bestD = Infinity;
  const consider = (target: { x: number; z: number }): void => {
    const d = (target.x - b.x) ** 2 + (target.z - b.z) ** 2;
    if (tuned) {
      if (d > HOMING_ACQUIRE_RANGE * HOMING_ACQUIRE_RANGE) return;
      const dx = target.x - b.x;
      const dz = target.z - b.z;
      const want = Math.atan2(dz, dx);
      const cur = Math.atan2(b.vz, b.vx);
      let delta = (want - cur) % (Math.PI * 2);
      if (delta > Math.PI) delta -= Math.PI * 2;
      if (delta < -Math.PI) delta += Math.PI * 2;
      if (Math.abs(delta) > HOMING_ACQUIRE_CONE) return;
    }
    if (d < bestD) {
      bestD = d;
      best = target;
    }
  };
  if (b.owner === 'player') {
    for (const e of world.enemies) {
      if (!e.dead) consider(e);
    }
    const boss = world.boss;
    if (boss && !boss.dead) consider(boss);
    return best;
  }
  for (const p of world.players) {
    // Cloaked ships are off the missile seekers.
    if (!p.alive || p.cloakT > 0) continue;
    consider(p);
  }
  return best;
}

/** Steer a homing bullet toward its target (missiles only). */
export function steerHoming(b: Bullet, world: World, dt: number): void {
  if (b.homing <= 0) return;
  const target = homingTarget(world, b);
  if (!target) return;
  const speed = Math.hypot(b.vx, b.vz);
  const want = Math.atan2(target.z - b.z, target.x - b.x);
  const cur = Math.atan2(b.vz, b.vx);
  let d = (want - cur) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  // Difficulty sharpens or blunts enemy seekers. Player missiles keep their
  // authored turn rate so Recruit/Ace do not change their handling.
  const difficultyMult =
    world.rulesVersion >= MISSILE_RULES_VERSION && b.owner === 'player'
      ? 1
      : world.difficulty.homing;
  const turnCap = b.homing * difficultyMult * dt;
  const turn = Math.max(-turnCap, Math.min(turnCap, d));
  const a = cur + turn;
  b.vx = Math.cos(a) * speed;
  b.vz = Math.sin(a) * speed;
}

/** Look up a weapon by id (registry-validated, so this never misses in practice). */
export const getWeapon = (id: string) => content.weapons.get(id);
