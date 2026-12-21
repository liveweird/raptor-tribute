/**
 * Weapons runtime: turning a weapon definition into projectiles.
 * Player and enemy guns share this code path — only `owner` differs.
 */
import { content } from '../content/registry';
import type { Weapon } from '../content/schemas';
import type { Bullet, World } from './world';

export interface VolleyOpts {
  x: number;
  z: number;
  /** Firing direction in radians (atan2(dz, dx)). */
  angle: number;
  weapon: Weapon;
  owner: 'player' | 'enemy';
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

function makeBullet(opts: VolleyOpts, angle: number): Bullet {
  const w = opts.weapon;
  const size = w.size * (opts.sizeMult ?? 1);
  return {
    x: opts.x,
    z: opts.z,
    vx: Math.cos(angle) * (w.speed ?? 0),
    vz: Math.sin(angle) * (w.speed ?? 0),
    damage: w.damage * (opts.damageMult ?? 1),
    radius: size,
    life: w.life * (opts.rangeMult ?? 1),
    owner: opts.owner,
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
  const w = opts.weapon;
  if (w.kind === 'beam') return; // beams are sustained corridors, not volleys
  const pool = opts.owner === 'player' ? world.bullets : world.eBullets;
  const count = Math.max(1, Math.round(w.count * (opts.countMult ?? 1)));
  const spread = w.spread + (opts.spreadAdd ?? 0);
  for (let i = 0; i < count; i++) {
    const frac = count === 1 ? 0 : i / (count - 1) - 0.5;
    const bullet = makeBullet(opts, opts.angle + frac * spread);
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
    pool.push(makeBullet({ x, z, angle: a, weapon, owner }, a));
  }
  world.events.push({ t: 'shot', x, z, weaponId: weapon.id, owner });
}

/** Nearest homing target for a bullet, or null. */
function homingTarget(world: World, b: Bullet): { x: number; z: number } | null {
  if (b.owner === 'player') {
    let best: { x: number; z: number } | null = null;
    let bestD = Infinity;
    for (const e of world.enemies) {
      if (e.dead) continue;
      const d = (e.x - b.x) ** 2 + (e.z - b.z) ** 2;
      if (d < bestD) {
        bestD = d;
        best = e;
      }
    }
    const boss = world.boss;
    if (boss && !boss.dead) {
      const d = (boss.x - b.x) ** 2 + (boss.z - b.z) ** 2;
      if (d < bestD) best = boss;
    }
    return best;
  }
  let best: { x: number; z: number } | null = null;
  let bestD = Infinity;
  for (const p of world.players) {
    // Cloaked ships are off the missile seekers.
    if (!p.alive || p.cloakT > 0) continue;
    const d = (p.x - b.x) ** 2 + (p.z - b.z) ** 2;
    if (d < bestD) {
      bestD = d;
      best = p;
    }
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
  // Difficulty sharpens or blunts the seeker.
  const turnCap = b.homing * world.difficulty.homing * dt;
  const turn = Math.max(-turnCap, Math.min(turnCap, d));
  const a = cur + turn;
  b.vx = Math.cos(a) * speed;
  b.vz = Math.sin(a) * speed;
}

/** Look up a weapon by id (registry-validated, so this never misses in practice). */
export const getWeapon = (id: string) => content.weapons.get(id);
