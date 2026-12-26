/**
 * Bullet lifecycle: integration, homing/orbit/mine/boomerang/bounce
 * behavior, prop interception, opposing-fire interception and entity
 * compaction. Collision dispatch lives in collision.ts.
 */
import { circlesOverlap } from '../core/math';
import { content } from '../content/registry';
import { damageProp } from './damage';
import { detonateProjectileBomb, flakArmed } from './detonations';
import { steerHoming } from './weapons';
import { waveHitsCircle, waveWeaveOffset } from './wave';
import type { Bullet, PlayerEntity, PropEntity, World } from './world';
import { INTERCEPT_CD, SHOCKWAVE_HALF_WIDTH } from './world';

const ORBIT_RADIUS = 1.6;
const ORBIT_RATE = 2.6;
/** Grind cooldown for orbiting drones (shared with collision.ts). */
export const ORBIT_HIT_CD = 0.35;

export const behaviorOf = (b: Bullet): string =>
  content.weapons.get(b.weaponId)?.behavior ?? 'standard';

/** The seat whose draft stats a hit should use: the bullet's recorded
 *  shooter, or — for a bullet with no shooter — the first living seat.
 *  The shooter need not still be alive: a round already in flight keeps
 *  its firing seat's stats. */
export const shooterOf = (world: World, bullet: Bullet): PlayerEntity | undefined =>
  (bullet.shooterId ? world.players.find((pl) => pl.id === bullet.shooterId) : undefined) ??
  world.players.find((pl) => pl.alive);
export const isProjectileBomb = (b: Bullet): boolean => behaviorOf(b) === 'bomb';
export const bulletHitsCircle = (
  bullet: Bullet,
  target: { x: number; z: number },
  radius: number,
): boolean =>
  behaviorOf(bullet) === 'wave'
    ? waveHitsCircle(bullet, target, radius)
    : circlesOverlap(bullet, bullet.radius, target, radius);

export const bulletExpired = (world: World, bullet: Bullet): boolean => {
  const b = world.bounds;
  return (
    bullet.life <= 0 ||
    bullet.x < b.minX - 4 ||
    bullet.x > b.maxX + 4 ||
    bullet.z < b.minZ - 8 ||
    bullet.z > b.maxZ + 4
  );
};

export function stepBullets(world: World, dt: number): void {
  const b = world.bounds;
  for (const arr of [world.bullets, world.eBullets]) {
    for (const bullet of arr) {
      if (bullet.dead) continue;
      const behavior = behaviorOf(bullet);
      steerHoming(bullet, world, dt);

      // Orbiting drones: take up a guarding orbit around the nearest ship.
      // They never fly a ballistic path — the orbit owns their position.
      if (behavior === 'orbit') {
        const p = nearestLivingPlayer(world, bullet.x, bullet.z);
        if (!p) {
          bullet.dead = true;
          continue;
        }
        bullet.t = (bullet.t ?? 0) + dt;
        const a = (bullet.phase ?? 0) + bullet.t * ORBIT_RATE;
        bullet.x = p.x + Math.cos(a) * ORBIT_RADIUS;
        bullet.z = p.z + Math.sin(a) * ORBIT_RADIUS;
        bullet.hitCd = Math.max(0, (bullet.hitCd ?? 0) - dt);
        bullet.life -= dt;
        if (bullet.life <= 0) bullet.dead = true;
        continue;
      }

      // Shockwave rings expand in place; the ring front is `size`.
      if (behavior === 'shockwave') {
        bullet.size += dt * 13;
        bullet.radius = bullet.size;
        bullet.life -= dt;
        if (bullet.life <= 0) bullet.dead = true;
        continue;
      }
      // Mines decelerate to a hover once thrown (either side).
      if (behavior === 'mine') {
        const drag = Math.exp(-2.6 * dt);
        bullet.vx *= drag;
        bullet.vz *= drag;
      }
      // Boomerang plasma: turn back at the top of its arc and sweep home,
      // its hit-list cleared so the return leg cuts fresh.
      if (behavior === 'boomerang' && !bullet.turned) {
        const w = content.weapons.get(bullet.weaponId);
        if (bullet.life <= (w?.life ?? 0) / 2) {
          bullet.vx = -bullet.vx;
          bullet.vz = -bullet.vz;
          bullet.hit = [];
          bullet.turned = true;
        }
      }

      if (behavior === 'wave') {
        const elapsed = bullet.t ?? 0;
        bullet.t = elapsed + dt;
        const weave = waveWeaveOffset(bullet.t) - waveWeaveOffset(elapsed);
        const speed = Math.hypot(bullet.vx, bullet.vz);
        const forwardX = speed > 0.0001 ? bullet.vx / speed : 0;
        const forwardZ = speed > 0.0001 ? bullet.vz / speed : -1;
        bullet.x += -forwardZ * weave;
        bullet.z += forwardX * weave;
      }

      bullet.x += bullet.vx * dt;
      bullet.z += bullet.vz * dt;
      // Ricochet lasers rebound off the field's side walls instead of
      // dying on them.
      if (behavior === 'bounce') {
        if (bullet.x < b.minX && bullet.vx < 0) {
          bullet.x = b.minX;
          bullet.vx = -bullet.vx;
        } else if (bullet.x > b.maxX && bullet.vx > 0) {
          bullet.x = b.maxX;
          bullet.vx = -bullet.vx;
        }
      }
      bullet.life -= dt;
      if (bullet.armingDelay !== undefined) {
        bullet.armingDelay = Math.max(0, bullet.armingDelay - dt);
        if (bullet.armingDelay === 0) delete bullet.armingDelay;
      }
      bullet.interceptCd = Math.max(0, bullet.interceptCd - dt);
      if (bulletExpired(world, bullet)) {
        if (isProjectileBomb(bullet)) {
          detonateProjectileBomb(world, bullet);
        } else {
          // An armed flak shell must reach collision resolution so it can
          // airburst on its final lifetime/bounds tick. Unarmed shells still
          // expire immediately.
          if (behavior !== 'flak' || !flakArmed(world, bullet)) bullet.dead = true;
        }
      }
    }
  }
}

// ---------------------------------------------------------------- damage

export function hitPropWithBullet(world: World, bullet: Bullet, prop: PropEntity): boolean {
  if (
    prop.dead ||
    !prop.def.blocksBullets ||
    bullet.hit.includes(prop.id) ||
    !bulletHitsCircle(bullet, prop, prop.def.radius)
  ) {
    return false;
  }
  const dealt = damageProp(world, prop, bullet.damage);
  world.events.push({
    t: 'hit',
    x: bullet.x,
    z: bullet.z,
    color: prop.def.color,
    target: 'prop',
    dealt,
  });
  if (isProjectileBomb(bullet)) {
    detonateProjectileBomb(world, bullet);
    return true;
  }
  if (bullet.pierceLeft > 0) {
    bullet.pierceLeft--;
    bullet.hit.push(prop.id);
    return false;
  }
  bullet.dead = true;
  return true;
}

export function hitPropsWithBullet(world: World, bullet: Bullet): boolean {
  for (const prop of world.props) {
    if (hitPropWithBullet(world, bullet, prop)) return true;
  }
  return false;
}

/** Contact that should trigger a projectile bomb instead of a normal hit. */

export function bombTouchesTarget(world: World, bullet: Bullet): boolean {
  if (bullet.owner === 'enemy') {
    return world.players.some(
      (p) => p.alive && p.invuln <= 0 && circlesOverlap(bullet, bullet.radius, p, p.ship.radius),
    );
  }
  for (const e of world.enemies) {
    if (e.dead) continue;
    if (e.segments.length > 0) {
      // Segmented mobs are hit through their living pieces, not their center.
      for (const s of e.segments) {
        if (!s.dead && circlesOverlap(bullet, bullet.radius, s, s.def.radius)) return true;
      }
      continue;
    }
    if (circlesOverlap(bullet, bullet.radius, e, e.def.radius)) return true;
  }
  const boss = world.boss;
  return !!boss && !boss.dead && circlesOverlap(bullet, bullet.radius, boss, boss.def.radius);
}

export function interceptShots(world: World): void {
  for (const a of world.bullets) {
    if (a.dead || a.interceptCd > 0) continue;
    for (const b of world.eBullets) {
      if (b.dead || b.interceptCd > 0) continue;
      // Two energy rounds pass through one another without a fake deflection.
      if (a.hp === 0 && b.hp === 0) continue;
      if (!projectilesOverlap(a, b)) continue;
      let bDestroyed = false;
      if (b.hp > 0) {
        b.hp--;
        if (b.hp <= 0) {
          destroyInterceptedBullet(world, b);
          bDestroyed = true;
        }
      }
      // The attacker trades hits back unless it is an energy round.
      let aDestroyed = false;
      if (a.hp > 0) {
        a.hp--;
        if (a.hp <= 0) {
          destroyInterceptedBullet(world, a);
          aDestroyed = true;
        }
      }
      // One exchange per round-pair window: no shred-over-many-ticks.
      a.interceptCd = INTERCEPT_CD;
      b.interceptCd = INTERCEPT_CD;
      // A round that survives the trade deflects the other mid-air.
      if (!aDestroyed || !bDestroyed) {
        world.events.push({
          t: 'deflect',
          x: (a.x + b.x) / 2,
          z: (a.z + b.z) / 2,
          color: aDestroyed ? b.color : a.color,
        });
      }
      if (aDestroyed) break;
    }
  }
}

function projectilesOverlap(a: Bullet, b: Bullet): boolean {
  const aBehavior = behaviorOf(a);
  const bBehavior = behaviorOf(b);
  if (aBehavior === 'shockwave') {
    return Math.abs(Math.hypot(b.x - a.x, b.z - a.z) - a.size) <= SHOCKWAVE_HALF_WIDTH + b.radius;
  }
  if (bBehavior === 'shockwave') {
    return Math.abs(Math.hypot(a.x - b.x, a.z - b.z) - b.size) <= SHOCKWAVE_HALF_WIDTH + a.radius;
  }
  if (aBehavior === 'wave') return waveHitsCircle(a, b, b.radius);
  if (bBehavior === 'wave') return waveHitsCircle(b, a, a.radius);
  return circlesOverlap(a, a.radius, b, b.radius);
}

function destroyInterceptedBullet(world: World, bullet: Bullet): void {
  if (isProjectileBomb(bullet)) {
    detonateProjectileBomb(world, bullet);
    return;
  }
  bullet.dead = true;
  world.events.push({
    t: 'kill',
    x: bullet.x,
    z: bullet.z,
    kind: 'bullet',
    color: bullet.color,
    scale: 0.3,
  });
}

/** Damage destructible opposing ordnance intersecting a sustained beam corridor. */
export function interceptBeamOrdnance(
  world: World,
  owner: 'player' | 'enemy',
  x: number,
  minZ: number,
  maxZ: number,
  halfWidth: number,
): void {
  const pool = owner === 'player' ? world.eBullets : world.bullets;
  for (const bullet of pool) {
    if (bullet.dead || bullet.hp <= 0 || bullet.interceptCd > 0) continue;
    if (Math.abs(bullet.x - x) > halfWidth + bullet.radius) continue;
    if (bullet.z + bullet.radius < minZ || bullet.z - bullet.radius > maxZ) continue;
    bullet.hp--;
    bullet.interceptCd = INTERCEPT_CD;
    if (bullet.hp <= 0) destroyInterceptedBullet(world, bullet);
  }
}

/** Apply the player-hit effects shared by body and segment collisions. */

export function nearestLivingPlayer(world: World, x: number, z: number): PlayerEntity | null {
  let best: PlayerEntity | null = null;
  let bestD = Infinity;
  for (const p of world.players) {
    if (!p.alive) continue;
    const d = (p.x - x) ** 2 + (p.z - z) ** 2;
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  return best;
}

/** True when a flak shell has closed with a target: time to airburst. */

export function cull(arr: Array<{ dead: boolean }>): void {
  let w = 0;
  for (let i = 0; i < arr.length; i++) {
    const entry = arr[i]!;
    if (!entry.dead) arr[w++] = entry;
  }
  arr.length = w;
}

export function cullWorld(world: World): void {
  cull(world.enemies);
  cull(world.bullets);
  cull(world.eBullets);
  cull(world.props);
  cull(world.pickups);
}
