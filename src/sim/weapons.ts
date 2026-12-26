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
  /** Player seat firing this volley (recorded on the bullet). */
  shooterId?: string | undefined;
  damageMult?: number | undefined;
  /** Projectile lifetime multiplier (Range Finder draft). */
  rangeMult?: number | undefined;
  /** Extra targets a round may pass through (Piercing Rounds draft). */
  pierceLeft?: number | undefined;
  /** Flat damage that bypasses enemy/boss shields (Piercing Rounds draft). */
  shieldPierce?: number | undefined;
  /** Alt-fire overrun: volley-size / spread / size multipliers. */
  countMult?: number | undefined;
  spreadAdd?: number | undefined;
  sizeMult?: number | undefined;
  /** Marks and captures primary alternate-fire behavior at launch. */
  alt?: boolean | undefined;
  mineTriggerMult?: number | undefined;
  blastRadiusMult?: number | undefined;
  flashover?: { range: number; damage: number; duration: number } | undefined;
  pattern?: 'fan' | 'ring' | undefined;
  armingDelay?: number | undefined;
}

function makeBullet(opts: VolleyOpts, angle: number, w = opts.weapon): Bullet {
  const size = w.size * (opts.sizeMult ?? 1);
  const fixedFuse = w.behavior === 'bomb';
  return {
    x: opts.x,
    z: opts.z,
    vx: Math.cos(angle) * (w.speed ?? 0),
    vz: Math.sin(angle) * (w.speed ?? 0),
    damage: w.damage * (opts.damageMult ?? 1),
    radius: size,
    life: w.life * (fixedFuse ? 1 : (opts.rangeMult ?? 1)),
    owner: opts.owner,
    shooterId: opts.shooterId,
    weaponId: w.id,
    alt: opts.alt || undefined,
    burnDps: w.burnDps > 0 ? w.burnDps * (opts.damageMult ?? 1) : undefined,
    burnDuration: w.burnDuration > 0 ? w.burnDuration : undefined,
    mineTriggerMult: opts.mineTriggerMult,
    blastRadiusMult: opts.blastRadiusMult,
    flashover: opts.flashover ? { ...opts.flashover } : undefined,
    pierceLeft: w.pierce ? Number.POSITIVE_INFINITY : (opts.pierceLeft ?? 0),
    shieldPierce: w.shieldPierce + (opts.owner === 'player' ? (opts.shieldPierce ?? 0) : 0),
    hp: w.hp,
    interceptCd: 0,
    homing: w.kind === 'missile' ? w.homing : 0,
    hit: [],
    ...(w.ricochetHits > 0 ? { ricochetsLeft: w.ricochetHits } : {}),
    ...(opts.armingDelay !== undefined ? { armingDelay: opts.armingDelay } : {}),
    color: w.color,
    size,
    dead: false,
  };
}

export function fanAngle(heading: number, spread: number, index: number, count: number): number {
  return heading + (count === 1 ? 0 : index / (count - 1) - 0.5) * spread;
}

/** Fire one volley: `count` projectiles spread across `spread` radians. */
export function spawnVolley(world: World, opts: VolleyOpts): void {
  const w = opts.weapon;
  if (w.kind === 'beam') return; // beams are sustained corridors, not volleys
  const pool = opts.owner === 'player' ? world.bullets : world.eBullets;
  const count = Math.max(1, Math.round(w.count * (opts.countMult ?? 1)));
  const spread = w.spread + (opts.spreadAdd ?? 0);
  for (let i = 0; i < count; i++) {
    const angle =
      opts.pattern === 'ring'
        ? opts.angle + (i / count) * Math.PI * 2
        : fanAngle(opts.angle, spread, i, count);
    const bullet = makeBullet(opts, angle, w);
    // Orbiting drones space themselves evenly around the ship.
    if (w.behavior === 'orbit') bullet.phase = (i / count) * Math.PI * 2;
    pool.push(bullet);
  }
  world.events.push({
    t: 'shot',
    x: opts.x,
    z: opts.z,
    weaponId: w.id,
    owner: opts.owner,
    ...(opts.alt ? { alt: true } : {}),
  });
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

const HOMING_ACQUIRE_RANGE = 16;
const HOMING_ACQUIRE_CONE = Math.PI / 2;

/** Nearest homing target for a bullet, or null. Only a target in the
 * forward acquisition cone and within range qualifies. */
function homingTarget(world: World, b: Bullet): { x: number; z: number } | null {
  const range = content.weapons.get(b.weaponId)?.homingRange ?? HOMING_ACQUIRE_RANGE;
  let best: { x: number; z: number } | null = null;
  let bestD = Infinity;
  const consider = (target: { x: number; z: number }): void => {
    const d = (target.x - b.x) ** 2 + (target.z - b.z) ** 2;
    if (d > range * range) return;
    const dx = target.x - b.x;
    const dz = target.z - b.z;
    const want = Math.atan2(dz, dx);
    const cur = Math.atan2(b.vz, b.vx);
    let delta = (want - cur) % (Math.PI * 2);
    if (delta > Math.PI) delta -= Math.PI * 2;
    if (delta < -Math.PI) delta += Math.PI * 2;
    if (Math.abs(delta) > HOMING_ACQUIRE_CONE) return;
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
  const difficultyMult = b.owner === 'player' ? 1 : world.difficulty.homing;
  const turnCap = b.homing * difficultyMult * dt;
  const turn = Math.max(-turnCap, Math.min(turnCap, d));
  const a = cur + turn;
  b.vx = Math.cos(a) * speed;
  b.vz = Math.sin(a) * speed;
}
