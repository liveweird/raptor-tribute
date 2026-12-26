/**
 * Collision dispatch: one pass over both bullet arrays plus body contact.
 * Each bullet behavior gets its own handler so the shared standard path
 * (enemies → boss) stays readable; `collide` only routes.
 */
import { circlesOverlap } from '../core/math';
import {
  ORBIT_HIT_CD,
  behaviorOf,
  bombTouchesTarget,
  bulletExpired,
  hitPropsWithBullet,
  interceptShots,
  isProjectileBomb,
  shooterOf,
} from './bullets';
import { damageBoss, damageEnemy, damageEnemyPart, damageSegment, hurtPlayer } from './damage';
import { bossIsTransitioning } from './movement';
import {
  applyPlayerHitEffects,
  detonateFlak,
  detonateMine,
  detonateProjectileBomb,
  flakArmed,
  mineArmed,
  propagateFlashover,
} from './detonations';
import type { Bullet, SegmentState, World } from './world';
import { BOSS_FREEZE, SHOCKWAVE_HALF_WIDTH } from './world';

const CONTACT_DAMAGE = 14;
const CONTACT_BOSS_DAMAGE = 24;
const CONTACT_ENEMY_DAMAGE = 60;

/** Proximity mines spot a target (or cover) and detonate — never collide. */
function collideMine(world: World, bullet: Bullet): void {
  if (hitPropsWithBullet(world, bullet) || mineArmed(world, bullet)) {
    detonateMine(world, bullet);
  }
}

/** Orbiting drones grind whatever they touch, on a cooldown. */
function collideOrbit(world: World, bullet: Bullet): void {
  if (hitPropsWithBullet(world, bullet)) return;
  if ((bullet.hitCd ?? 0) > 0) return;
  let ground = false;
  for (const e of world.enemies) {
    if (e.dead) continue;
    if (!circlesOverlap(bullet, bullet.radius, e, e.def.radius)) continue;
    const dealt = damageEnemyPart(world, e, bullet.damage, bullet.shieldPierce);
    if (dealt > 0) {
      world.events.push({
        t: 'hit',
        x: bullet.x,
        z: bullet.z,
        color: bullet.color,
        target: 'enemy',
        dealt,
      });
      ground = true;
    }
  }
  const boss = world.boss;
  if (boss && !boss.dead && circlesOverlap(bullet, bullet.radius, boss, boss.def.radius)) {
    const dealt = damageBoss(world, boss, bullet.damage, bullet.shieldPierce);
    if (dealt > 0) {
      world.events.push({
        t: 'hit',
        x: bullet.x,
        z: bullet.z,
        color: bullet.color,
        target: 'boss',
        dealt,
      });
      ground = true;
    }
  }
  if (ground) bullet.hitCd = ORBIT_HIT_CD;
}

/** Timed bombs detonate on expiry, cover, or touching a target. */
function collideBomb(world: World, bullet: Bullet): void {
  if (bulletExpired(world, bullet)) {
    detonateProjectileBomb(world, bullet);
    return;
  }
  // Cover first: a prop hit detonates the bomb from inside hitPropWithBullet.
  if (hitPropsWithBullet(world, bullet)) return;
  if (bombTouchesTarget(world, bullet)) detonateProjectileBomb(world, bullet);
}

/**
 * Flak airbursts when armed (or on cover/expiry). Returns true when the
 * shell is done; false when it should fall through to the standard path.
 */
function collideFlak(world: World, bullet: Bullet): boolean {
  if (hitPropsWithBullet(world, bullet)) return true;
  if (flakArmed(world, bullet)) {
    detonateFlak(world, bullet);
    return true;
  }
  if (bulletExpired(world, bullet)) {
    bullet.dead = true;
    return true;
  }
  return false;
}

/** The standard path: cover, then enemies (segment by segment), then boss. */
function collideStandard(world: World, bullet: Bullet): void {
  // Cover intercepts player fire before ships and structures, just as it
  // does for enemy fire below.
  if (hitPropsWithBullet(world, bullet)) return;

  for (const e of world.enemies) {
    if (e.dead || bullet.hit.includes(e.id)) continue;

    // Segmented mobs: rounds land on the piece they intersect.
    if (e.segments.length > 0) {
      let seg: SegmentState | null = null;
      for (const s of e.segments) {
        if (s.dead) continue;
        if (circlesOverlap(bullet, bullet.radius, s, s.def.radius)) {
          seg = s;
          break;
        }
      }
      if (!seg) continue;
      const segDealt = damageSegment(world, e, seg, bullet.damage, bullet.shieldPierce);
      world.events.push({
        t: 'hit',
        x: bullet.x,
        z: bullet.z,
        color: bullet.color,
        target: 'enemy',
        dealt: segDealt,
      });
      if (segDealt === 0) {
        bullet.dead = true;
        break;
      }
      if (bullet.owner === 'player') {
        const shooter = shooterOf(world, bullet);
        if (shooter) {
          applyPlayerHitEffects(world, shooter, e, bullet, true);
        }
      }
      if (bullet.pierceLeft > 0) {
        bullet.pierceLeft--;
        bullet.hit.push(e.id);
      } else {
        bullet.dead = true;
        break;
      }
      continue;
    }

    if (!circlesOverlap(bullet, bullet.radius, e, e.def.radius)) continue;
    // Directional front shield: rounds arriving from the player side
    // (bullet below the enemy) chew the shield pool while it is up;
    // flank/rear rounds bypass it entirely.
    if (e.def.frontShield && e.shield > 0 && bullet.z > e.z && bullet.shieldPierce <= 0) {
      e.shield = Math.max(0, e.shield - bullet.damage);
      e.shieldDelay = e.def.shieldRegenDelay;
      e.flash = 0.12;
      world.events.push({ t: 'shieldHit', x: e.x, z: e.z, color: bullet.color });
      bullet.dead = true;
      break;
    }
    const dealt = damageEnemy(
      world,
      e,
      bullet.damage,
      e.def.frontShield && bullet.z <= e.z ? bullet.damage : bullet.shieldPierce,
    );
    world.events.push({
      t: 'hit',
      x: bullet.x,
      z: bullet.z,
      color: bullet.color,
      target: 'enemy',
      dealt,
    });
    if (dealt === 0) {
      bullet.dead = true;
      break;
    } // armor deflects the round
    if (bullet.owner === 'player') {
      const shooter = shooterOf(world, bullet);
      // Unsegmented hits already had Vulcan effects in every ruleset.
      if (shooter) applyPlayerHitEffects(world, shooter, e, bullet, true);
    }
    if (bullet.pierceLeft > 0) {
      bullet.pierceLeft--;
      bullet.hit.push(e.id);
    } else {
      bullet.dead = true;
      break;
    }
  }
  if (bullet.dead) return;

  const boss = world.boss;
  if (
    boss &&
    !boss.dead &&
    !bullet.hit.includes(boss.id) &&
    circlesOverlap(bullet, bullet.radius, boss, boss.def.radius)
  ) {
    const dealt = damageBoss(world, boss, bullet.damage, bullet.shieldPierce);
    world.events.push({
      t: 'hit',
      x: boss.x,
      z: boss.z,
      color: bullet.color,
      target: 'boss',
      dealt,
    });
    // Cryo Rounds hold the boss for a beat: heavy frames, short grip.
    const shooter = shooterOf(world, bullet);
    if (shooter && shooter.stats.freezeChance > 0 && world.rng.chance(shooter.stats.freezeChance)) {
      boss.freezeT = BOSS_FREEZE;
      world.events.push({ t: 'freeze', x: boss.x, z: boss.z });
    }
    if (dealt > 0) propagateFlashover(world, bullet);
    if (dealt === 0 || bullet.pierceLeft <= 0) {
      bullet.dead = true;
    } else {
      // Record the hit and spend one pierce charge, as the enemy branches
      // do — otherwise a piercing round re-damages the boss every tick
      // while it overlaps the boss's hitbox.
      bullet.pierceLeft--;
      bullet.hit.push(boss.id);
    }
  }
}

/** Enemy fire: special behaviors, then cover, then the players. */
function collideEnemyBullet(world: World, bullet: Bullet): void {
  // Shockwave rings scorch players standing on the expanding front.
  if (behaviorOf(bullet) === 'shockwave') {
    for (const [seat, p] of world.players.entries()) {
      if (!p.alive || p.invuln > 0 || bullet.hit.includes(seat)) continue;
      const d = Math.hypot(p.x - bullet.x, p.z - bullet.z);
      if (Math.abs(d - bullet.size) <= SHOCKWAVE_HALF_WIDTH + p.ship.radius * 0.5) {
        bullet.hit.push(seat);
        hurtPlayer(world, p, bullet.damage);
      }
    }
    return;
  }
  // CPU mines fuse on the players exactly like the player's fuse on enemies.
  if (behaviorOf(bullet) === 'mine') {
    collideMine(world, bullet);
    return;
  }
  if (isProjectileBomb(bullet)) {
    collideBomb(world, bullet);
    return;
  }
  if (behaviorOf(bullet) === 'flak' && collideFlak(world, bullet)) return;
  // Cover intercepts enemy fire before it can damage a player.
  if (hitPropsWithBullet(world, bullet)) return;
  for (const p of world.players) {
    if (!p.alive || p.invuln > 0) continue;
    if (!circlesOverlap(bullet, bullet.radius, p, p.ship.radius)) continue;
    bullet.dead = true;
    hurtPlayer(world, p, bullet.damage);
    break;
  }
}

/** Body contact: ramming hurts both sides. */
function collideContact(world: World): void {
  for (const e of world.enemies) {
    if (e.dead) continue;
    for (const p of world.players) {
      if (!p.alive || p.invuln > 0) continue;
      if (!circlesOverlap(e, e.def.radius, p, p.ship.radius)) continue;
      hurtPlayer(world, p, CONTACT_DAMAGE);
      const dealt = damageEnemyPart(world, e, CONTACT_ENEMY_DAMAGE);
      world.events.push({ t: 'hit', x: e.x, z: e.z, color: e.def.color, target: 'enemy', dealt });
      break;
    }
  }
  const boss = world.boss;
  if (boss && !boss.dead && boss.armor <= 0 && !bossIsTransitioning(boss)) {
    for (const p of world.players) {
      if (!p.alive || p.invuln > 0) continue;
      if (!circlesOverlap(boss, boss.def.radius, p, p.ship.radius)) continue;
      hurtPlayer(world, p, CONTACT_BOSS_DAMAGE);
      break;
    }
  }
}

export function collide(world: World): void {
  // Opposing fire intercepts destructible projectiles first.
  interceptShots(world);

  // Player bullets → enemies → boss → cover.
  for (const bullet of world.bullets) {
    if (bullet.dead) continue;
    if (behaviorOf(bullet) === 'mine') {
      collideMine(world, bullet);
      continue;
    }
    if (behaviorOf(bullet) === 'orbit') {
      collideOrbit(world, bullet);
      continue;
    }
    if (isProjectileBomb(bullet)) {
      collideBomb(world, bullet);
      continue;
    }
    if (behaviorOf(bullet) === 'flak' && collideFlak(world, bullet)) continue;
    collideStandard(world, bullet);
  }

  // Enemy bullets → players → cover (cover works both ways).
  for (const bullet of world.eBullets) {
    if (bullet.dead) continue;
    collideEnemyBullet(world, bullet);
  }

  collideContact(world);
}
