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
import type { Bullet, PlayerEntity, PropEntity, World } from './world';
import { INTERCEPT_CD, MISSILE_RULES_VERSION, PROJECTILE_BOMB_RULES_VERSION } from './world';

const ORBIT_RADIUS = 1.6;
const ORBIT_RATE = 2.6;
/** Grind cooldown for orbiting drones (shared with collision.ts). */
export const ORBIT_HIT_CD = 0.35;

export const behaviorOf = (b: Bullet): string =>
  content.weapons.get(b.weaponId)?.behavior ?? 'standard';

/** The seat whose draft stats a hit should use: the bullet's recorded
 *  shooter (rules 8+), or — for legacy bullets with no shooter — the first
 *  living seat, as earlier rules did. The shooter need not still be alive:
 *  a round already in flight keeps its firing seat's stats. */
export const shooterOf = (world: World, bullet: Bullet): PlayerEntity | undefined =>
  (bullet.shooterId ? world.players.find((pl) => pl.id === bullet.shooterId) : undefined) ??
  world.players.find((pl) => pl.alive);
export const isProjectileBomb = (world: World, b: Bullet): boolean =>
  behaviorOf(b) === 'bomb' && world.rulesVersion >= PROJECTILE_BOMB_RULES_VERSION;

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
      bullet.interceptCd = Math.max(0, bullet.interceptCd - dt);
      if (bulletExpired(world, bullet)) {
        if (isProjectileBomb(world, bullet)) {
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
    !circlesOverlap(bullet, bullet.radius, prop, prop.def.radius)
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
  if (isProjectileBomb(world, bullet)) {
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
      if (!circlesOverlap(a, a.radius, b, b.radius)) continue;
      // Two energy rounds pass through one another without a fake deflection.
      // Older rules retained their old interception-cooldown/event behavior.
      if (world.rulesVersion >= MISSILE_RULES_VERSION && a.hp === 0 && b.hp === 0) continue;
      if (b.hp > 0) {
        b.hp--;
        if (b.hp <= 0) {
          if (isProjectileBomb(world, b)) {
            detonateProjectileBomb(world, b);
          } else {
            b.dead = true;
            world.events.push({
              t: 'kill',
              x: b.x,
              z: b.z,
              kind: 'bullet',
              color: b.color,
              scale: 0.3,
            });
          }
        }
      }
      // The attacker trades hits back unless it is an energy round.
      if (a.hp > 0) {
        a.hp--;
        if (a.hp <= 0) {
          if (isProjectileBomb(world, a)) {
            detonateProjectileBomb(world, a);
          } else {
            a.dead = true;
            world.events.push({
              t: 'kill',
              x: a.x,
              z: a.z,
              kind: 'bullet',
              color: a.color,
              scale: 0.3,
            });
          }
        }
      }
      // One exchange per round-pair window: no shred-over-many-ticks.
      a.interceptCd = INTERCEPT_CD;
      b.interceptCd = INTERCEPT_CD;
      // A round that survives the trade deflects the other mid-air.
      if (!a.dead || !b.dead) {
        world.events.push({
          t: 'deflect',
          x: (a.x + b.x) / 2,
          z: (a.z + b.z) / 2,
          color: a.dead ? b.color : a.color,
        });
      }
      if (a.dead) break;
    }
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

export function cull<T extends { dead: boolean }>(arr: T[]): void {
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
