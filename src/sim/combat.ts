/**
 * Combat resolution: bullet integration, cylinder-hitbox collisions,
 * damage/kill handling, loot drops and pickup magnetism.
 *
 * All hitboxes are 2D circles in the XZ plane — the 3D meshes are purely
 * presentation, so dodging stays razor-sharp and fair.
 */
import { circlesOverlap } from '../core/math';
import { content } from '../content/registry';
import type { Drop } from '../content/schemas';
import type {
  BossEntity,
  Bullet,
  EnemyEntity,
  PickupEntity,
  PlayerEntity,
  PropEntity,
  SegmentState,
  World,
} from './world';
import {
  BOSS_FREEZE,
  COMBO_WINDOW,
  comboMult,
  DAMAGE_REDUCTION_RULES_VERSION,
  DROP_POOL_RULES_VERSION,
  EXPLOSIVE_RADIUS,
  FUEL_BLAST_DAMAGE,
  FUEL_BLAST_RADIUS,
  FREEZE_DURATION,
  HANGAR_RULES_VERSION,
  MISSILE_RULES_VERSION,
  HP_BAR_DURATION,
  INTERCEPT_CD,
  MAGNET_BASE,
  POISON_DURATION,
  POWERUP_CAP,
  PROJECTILE_BOMB_RULES_VERSION,
  SEGMENTED_AOE_RULES_VERSION,
  SHIELD_PICKUP,
  SHIELD_REGEN_DELAY,
  SPEED_DURATION,
  WEAPON_DROP_CHANCE,
  WEAPON_FIX_RULES_VERSION,
  XP_PICKUP,
  equipBonusWeapon,
  shieldCap,
} from './world';
import { grantXp } from './drafts';
import { absorbShield } from './shields';
import { steerHoming } from './weapons';

const INVULN_ON_HIT = 0.7;
const CONTACT_DAMAGE = 14;
const CONTACT_BOSS_DAMAGE = 24;
const CONTACT_ENEMY_DAMAGE = 60;
const MAGNET_ACCEL = 55;
const MAGNET_CAP = 20;
const REPAIR_VALUE = 25;
/** Mines arm instantly; these shape their fuse and blast. */
const MINE_TRIGGER = 1.7;
const MINE_BLAST = 3.6;
/** Flak shells airburst over the first target they close with. */
const FLAK_TRIGGER = 2.2;
const FLAK_BLAST = 3.0;
/** Timed bomb missiles use the same radius for fuse and shot detonation. */
const PROJECTILE_BOMB_BLAST = 3.4;
/** Orbiting drones: guard radius, angular rate, grind cooldown. */
const ORBIT_RADIUS = 1.6;
const ORBIT_RATE = 2.6;
const ORBIT_HIT_CD = 0.35;

const behaviorOf = (b: Bullet): string => content.weapons.get(b.weaponId)?.behavior ?? 'standard';

/** The seat whose draft stats a hit should use: the bullet's recorded
 *  shooter (rules 8+), or — for legacy bullets with no shooter — the first
 *  living seat, as earlier rules did. The shooter need not still be alive:
 *  a round already in flight keeps its firing seat's stats. */
const shooterOf = (world: World, bullet: Bullet): PlayerEntity | undefined =>
  (bullet.shooterId ? world.players.find((pl) => pl.id === bullet.shooterId) : undefined) ??
  world.players.find((pl) => pl.alive);
const isProjectileBomb = (world: World, b: Bullet): boolean =>
  behaviorOf(b) === 'bomb' && world.rulesVersion >= PROJECTILE_BOMB_RULES_VERSION;

const bulletExpired = (world: World, bullet: Bullet): boolean => {
  const b = world.bounds;
  return (
    bullet.life <= 0 ||
    bullet.x < b.minX - 4 ||
    bullet.x > b.maxX + 4 ||
    bullet.z < b.minZ - 8 ||
    bullet.z > b.maxZ + 4
  );
};

// ---------------------------------------------------------------- bullets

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

export function hurtPlayer(world: World, p: PlayerEntity, damage: number): void {
  if (!p.alive || p.invuln > 0) return;
  // Everything that hurts a player is enemy- or hazard-sourced: the
  // difficulty knob scales it all.
  damage *= world.difficulty.damage;
  if (world.rulesVersion >= DAMAGE_REDUCTION_RULES_VERSION) {
    damage *= Math.max(0, 1 - (p.stats.damageReduction ?? 0));
  }
  if (p.shieldT > 0) {
    // Shield bubble: total absorption, the hull is untouched.
    world.events.push({ t: 'shieldHit', x: p.x, z: p.z });
    return;
  }
  if (p.shield > 0) {
    // Aegis pool: soak what it can, spill the remainder into the hull.
    const absorbed = Math.min(p.shield, damage);
    p.shield -= absorbed;
    damage -= absorbed;
    p.shieldDelay = SHIELD_REGEN_DELAY;
    world.events.push({ t: 'shieldHit', x: p.x, z: p.z });
    if (damage <= 0) return;
  }
  p.hull -= damage;
  p.flash = 0.25;
  p.invuln = INVULN_ON_HIT;
  world.events.push({ t: 'playerHurt', x: p.x, z: p.z });
  world.hitStop = Math.max(world.hitStop, 0.04);
  if (p.hull > 0) return;

  p.hull = 0;
  p.alive = false;
  world.events.push({ t: 'playerDown', x: p.x, z: p.z });
  world.hitStop = Math.max(world.hitStop, 0.3);
  if (world.players.every((pl) => !pl.alive)) {
    world.over = 'gameover';
    world.events.push({ t: 'gameOver' });
  }
}

export function damageEnemy(
  world: World,
  e: EnemyEntity,
  damage: number,
  shieldPierce = 0,
): number {
  if (e.dead) return 0;
  // Keep aggregate hull and segment hull in sync for every damage source.
  if (world.rulesVersion > 0 && e.segments.length > 0) {
    return damageEnemyPart(world, e, damage, shieldPierce);
  }
  // Armor soaks the hit whole: zero damage, the caller renders a ricochet.
  if (e.armor > 0) return 0;
  const remaining = absorbShield(world, e, damage, shieldPierce, 'enemy');
  e.hp -= remaining;
  e.flash = 0.12;
  e.hpBar = HP_BAR_DURATION;
  if (e.hp > 0) return damage;
  killEnemy(world, e);
  return damage;
}

/** The shared kill path: score, XP, boom, loot. */
export function killEnemy(world: World, e: EnemyEntity): void {
  e.dead = true;
  // Kill chain: kills inside the window stack the score multiplier.
  world.run.comboCount = world.run.comboT > 0 ? world.run.comboCount + 1 : 1;
  world.run.comboT = COMBO_WINDOW;
  world.run.score += Math.round(
    e.def.score * comboMult(world.run.comboCount) * world.challenge.score,
  );
  grantXp(world, e.def.score);
  world.events.push({
    t: 'kill',
    x: e.x,
    z: e.z,
    kind: 'enemy',
    color: e.def.color,
    scale: e.def.radius,
  });
  dropLoot(world, e.x, e.z, e.def.credits, e.def.drops);
}

/**
 * Damage one segment of a multi-segment mob. Roles bite on destruction:
 * fuel detonates against nearby players; engines/radars/guns are handled
 * by the movement and firing systems. The mob dies when every piece is
 * gone.
 */
export function damageSegment(
  world: World,
  e: EnemyEntity,
  s: SegmentState,
  damage: number,
  shieldPierce = 0,
): number {
  if (e.dead || s.dead || (world.rulesVersion > 0 && e.armor > 0)) return 0;
  const remaining = absorbShield(world, e, damage, shieldPierce, 'enemy');
  s.hp -= remaining;
  s.flash = 0.12;
  s.hpBar = HP_BAR_DURATION;
  e.hp = e.segments.reduce((n, seg) => n + Math.max(0, seg.hp), 0);
  // A fully absorbed hit still returns the original damage for presentation,
  // but cannot destroy a segment or trigger its destruction effects.
  if ((world.rulesVersion > 0 && remaining <= 0) || s.hp > 0) return damage;
  s.dead = true;
  if (world.rulesVersion >= HANGAR_RULES_VERSION && s.def.role === 'hangar' && s.def.launchEnemy) {
    world.pendingLaunches.push({
      enemy: s.def.launchEnemy,
      x: s.x,
      z: s.z,
      count: s.def.launchCount ?? 1,
    });
  }
  world.events.push({
    t: 'kill',
    x: s.x,
    z: s.z,
    kind: 'enemy',
    color: e.def.color,
    scale: s.def.radius,
  });
  if (s.def.role === 'fuel') {
    // Fuel piece: detonate, scorching any player caught close by.
    world.events.push({ t: 'blast', x: s.x, z: s.z, radius: FUEL_BLAST_RADIUS, color: '#ffa502' });
    // Friendly fire is off in co-op: the blast still lights up, but it
    // never scorches a seat other than its own.
    if (world.players.length === 1) {
      for (const p of world.players) {
        if (!p.alive || p.invuln > 0) continue;
        const r = FUEL_BLAST_RADIUS + p.ship.radius;
        if ((p.x - s.x) ** 2 + (p.z - s.z) ** 2 > r * r) continue;
        hurtPlayer(world, p, FUEL_BLAST_DAMAGE);
      }
    }
  }
  if (e.segments.every((seg) => seg.dead)) killEnemy(world, e);
  return damage;
}

/**
 * Damage whatever part of an enemy a sourceless hit should land on:
 * a segmented mob's first living piece, or the body itself.
 */
export function damageEnemyPart(
  world: World,
  e: EnemyEntity,
  damage: number,
  shieldPierce = 0,
): number {
  if (e.segments.length === 0) return damageEnemy(world, e, damage, shieldPierce);
  const s = e.segments.find((seg) => !seg.dead);
  if (!s) return 0;
  return damageSegment(world, e, s, damage, shieldPierce);
}

/**
 * True when a blast trigger radius reaches an enemy. Rules 9+ test each
 * living segment (as projectile bombs do); older rules test the head only.
 */
function aoeReachesEnemy(
  world: World,
  e: EnemyEntity,
  x: number,
  z: number,
  trigger: number,
): boolean {
  if (e.segments.length === 0 || world.rulesVersion < SEGMENTED_AOE_RULES_VERSION) {
    const r = trigger + e.def.radius;
    return (e.x - x) ** 2 + (e.z - z) ** 2 <= r * r;
  }
  return e.segments.some((s) => {
    if (s.dead) return false;
    const r = trigger + s.def.radius;
    return (s.x - x) ** 2 + (s.z - z) ** 2 <= r * r;
  });
}

/**
 * Damage the part of an enemy an AoE blast should land on, or `null` when
 * no part lies inside the blast radius. Rules 9+ pick the nearest living
 * segment in range; older rules keep the head check and first-living-
 * segment fallback of `damageEnemyPart`.
 */
function damageAoEEnemy(
  world: World,
  e: EnemyEntity,
  x: number,
  z: number,
  radius: number,
  damage: number,
  shieldPierce = 0,
): number | null {
  if (e.segments.length === 0 || world.rulesVersion < SEGMENTED_AOE_RULES_VERSION) {
    const r = radius + e.def.radius;
    if ((e.x - x) ** 2 + (e.z - z) ** 2 > r * r) return null;
    return damageEnemyPart(world, e, damage, shieldPierce);
  }
  let target: SegmentState | null = null;
  let nearest = Number.POSITIVE_INFINITY;
  for (const s of e.segments) {
    if (s.dead) continue;
    const r = radius + s.def.radius;
    const distance = (s.x - x) ** 2 + (s.z - z) ** 2;
    if (distance > r * r || distance >= nearest) continue;
    nearest = distance;
    target = s;
  }
  if (!target) return null;
  return damageSegment(world, e, target, damage, shieldPierce);
}

export function damageProp(world: World, p: PropEntity, damage: number): number {
  if (p.dead) return 0;
  p.hp -= damage;
  p.flash = 0.12;
  p.hpBar = HP_BAR_DURATION;
  if (p.hp > 0) return damage;
  p.dead = true;
  world.events.push({ t: 'propBreak', x: p.x, z: p.z, color: p.def.color });
  world.events.push({
    t: 'kill',
    x: p.x,
    z: p.z,
    kind: 'prop',
    color: p.def.color,
    scale: p.def.radius,
  });
  for (const d of p.def.drops) {
    if (!world.rng.chance(d.chance)) continue;
    const value =
      d.kind === 'repair' ? REPAIR_VALUE : d.kind === 'credit' ? world.rng.int(3, 9) : 0; // power-up pickups carry no value
    spawnPickup(world, d.kind, p.x, p.z, value, d.powerUp);
  }
  return damage;
}

export function damageBoss(
  world: World,
  boss: BossEntity,
  damage: number,
  shieldPierce = 0,
): number {
  if (boss.dead) return 0;
  // Phase-transition armor: brief ricochet-only window (see stepBoss).
  if (boss.armor > 0) return 0;
  const remaining = absorbShield(world, boss, damage, shieldPierce, 'boss');
  boss.hp -= remaining;
  boss.flash = 0.1;
  if (boss.hp > 0) return damage;
  boss.dead = true;
  world.run.score += Math.round(boss.def.score * world.challenge.score);
  world.events.push({ t: 'bossDown', x: boss.x, z: boss.z });
  world.events.push({
    t: 'kill',
    x: boss.x,
    z: boss.z,
    kind: 'boss',
    color: boss.def.color,
    scale: boss.def.radius * 2,
  });
  world.events.push({ t: 'missionComplete', x: boss.x, z: boss.z });
  dropLoot(world, boss.x, boss.z, boss.def.credits, []);
  world.hitStop = Math.max(world.hitStop, 0.35);
  world.over = 'mission_complete';
  return damage;
}

// ----------------------------------------------------------------- loot

function spawnPickup(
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
function dropLoot(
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
      : world.run.unlockedWeapons.filter((w) => !alive[0].weapons.includes(w));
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
function hitPropWithBullet(world: World, bullet: Bullet, prop: PropEntity): boolean {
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

function hitPropsWithBullet(world: World, bullet: Bullet): boolean {
  for (const prop of world.props) {
    if (hitPropWithBullet(world, bullet, prop)) return true;
  }
  return false;
}

/** Contact that should trigger a projectile bomb instead of a normal hit. */
function bombTouchesTarget(world: World, bullet: Bullet): boolean {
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

export function collide(world: World): void {
  // Opposing fire intercepts destructible projectiles first.
  interceptShots(world);

  // Player bullets → enemies → boss → cover.
  for (const bullet of world.bullets) {
    if (bullet.dead) continue;

    // Proximity mines: spot a target, detonate, done — they never use the
    // normal collision path.
    if (behaviorOf(bullet) === 'mine') {
      if (hitPropsWithBullet(world, bullet)) detonateMine(world, bullet);
      else if (mineArmed(world, bullet)) detonateMine(world, bullet);
      continue;
    }

    // Orbiting drones: grind whatever they are touching on a cooldown —
    // they never die on an enemy hit, but cover can intercept them.
    if (behaviorOf(bullet) === 'orbit') {
      if (hitPropsWithBullet(world, bullet)) continue;
      if ((bullet.hitCd ?? 0) <= 0) {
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
      continue;
    }

    if (isProjectileBomb(world, bullet)) {
      if (bulletExpired(world, bullet)) {
        detonateProjectileBomb(world, bullet);
        continue;
      }
      if (hitPropsWithBullet(world, bullet)) continue;
      if (bombTouchesTarget(world, bullet)) detonateProjectileBomb(world, bullet);
      continue;
    }

    if (behaviorOf(bullet) === 'flak') {
      if (hitPropsWithBullet(world, bullet)) continue;
      if (flakArmed(world, bullet)) {
        detonateFlak(world, bullet);
        continue;
      }
      if (bulletExpired(world, bullet)) {
        bullet.dead = true;
        continue;
      }
    }

    // Cover intercepts player fire before ships and structures, just as it
    // does for enemy fire below.
    if (hitPropsWithBullet(world, bullet)) continue;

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
            applyPlayerHitEffects(
              world,
              shooter,
              e,
              bullet,
              world.rulesVersion >= WEAPON_FIX_RULES_VERSION,
            );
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
      const dealt = damageEnemy(world, e, bullet.damage, bullet.shieldPierce);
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
    if (bullet.dead) continue;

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
        x: bullet.x,
        z: bullet.z,
        color: bullet.color,
        target: 'boss',
        dealt,
      });
      // Cryo Rounds hold the boss for a beat: heavy frames, short grip.
      const shooter = shooterOf(world, bullet);
      if (
        shooter &&
        shooter.stats.freezeChance > 0 &&
        world.rng.chance(shooter.stats.freezeChance)
      ) {
        boss.freezeT = BOSS_FREEZE;
        world.events.push({ t: 'freeze', x: boss.x, z: boss.z });
      }
      if (dealt === 0 || bullet.pierceLeft <= 0) {
        bullet.dead = true;
      } else {
        // Record the hit and spend one pierce charge, as the enemy branches
        // do — otherwise a piercing round re-damages the boss every tick
        // while it overlaps the boss's hitbox.
        bullet.pierceLeft--;
        bullet.hit.push(boss.id);
      }
      continue;
    }
  }

  // Enemy bullets → players → cover (cover works both ways).
  for (const bullet of world.eBullets) {
    if (bullet.dead) continue;
    // CPU mines fuse on the players exactly like the player's fuse on enemies.
    if (behaviorOf(bullet) === 'mine') {
      if (hitPropsWithBullet(world, bullet)) detonateMine(world, bullet);
      else if (mineArmed(world, bullet)) detonateMine(world, bullet);
      continue;
    }
    if (isProjectileBomb(world, bullet)) {
      if (bulletExpired(world, bullet)) {
        detonateProjectileBomb(world, bullet);
        continue;
      }
      if (hitPropsWithBullet(world, bullet)) continue;
      if (bombTouchesTarget(world, bullet)) detonateProjectileBomb(world, bullet);
      continue;
    }
    if (behaviorOf(bullet) === 'flak') {
      if (hitPropsWithBullet(world, bullet)) continue;
      if (flakArmed(world, bullet)) {
        detonateFlak(world, bullet);
        continue;
      }
      if (bulletExpired(world, bullet)) {
        bullet.dead = true;
        continue;
      }
    }
    // Cover intercepts enemy fire before it can damage a player.
    if (hitPropsWithBullet(world, bullet)) continue;
    for (const p of world.players) {
      if (!p.alive || p.invuln > 0) continue;
      if (!circlesOverlap(bullet, bullet.radius, p, p.ship.radius)) continue;
      bullet.dead = true;
      hurtPlayer(world, p, bullet.damage);
      break;
    }
  }

  // Body contact: ramming hurts both sides.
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
  if (boss && !boss.dead) {
    for (const p of world.players) {
      if (!p.alive || p.invuln > 0) continue;
      if (!circlesOverlap(boss, boss.def.radius, p, p.ship.radius)) continue;
      hurtPlayer(world, p, CONTACT_BOSS_DAMAGE);
      break;
    }
  }
}

// ------------------------------------------------------------- mine blast

/**
 * Explosive Rounds: a vulcan kill detonates, hurting everything nearby.
 * Blast kills do not chain (the blast is not a vulcan round).
 */
function vulcanBlast(world: World, x: number, z: number, damage: number, shieldPierce = 0): void {
  world.events.push({ t: 'blast', x, z, radius: EXPLOSIVE_RADIUS, color: '#ffa502' });
  for (const e of world.enemies) {
    if (e.dead) continue;
    const dealt = damageAoEEnemy(world, e, x, z, EXPLOSIVE_RADIUS, damage, shieldPierce);
    if (dealt !== null && dealt > 0) {
      world.events.push({ t: 'hit', x, z, color: '#ffa502', target: 'enemy', dealt });
    }
  }
  // Rules 9+: explosive blasts reach the boss, like every other AoE.
  // Props stay excluded — no AoE damages cover.
  if (world.rulesVersion >= SEGMENTED_AOE_RULES_VERSION) {
    const boss = world.boss;
    if (boss && !boss.dead) {
      const r = EXPLOSIVE_RADIUS + boss.def.radius;
      if ((boss.x - x) ** 2 + (boss.z - z) ** 2 <= r * r) {
        const dealt = damageBoss(world, boss, damage, shieldPierce);
        world.events.push({
          t: 'hit',
          x: boss.x,
          z: boss.z,
          color: '#ffa502',
          target: 'boss',
          dealt,
        });
      }
    }
  }
}

/**
 * Opposing fire intercepts destructible projectiles. Energy rounds (hp 0)
 * are immune and simply carry on; ordnance trades hp with whatever it
 * intersects — rockets and torpedoes pop in a single hit, timed bombs
 * detonate their full blast, and mines soak a few. Works both ways: the CPU
 * shoots down the player's rockets, and the player can knock enemy missiles
 * out of the air.
 */
function interceptShots(world: World): void {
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
function applyPlayerHitEffects(
  world: World,
  shooter: PlayerEntity,
  e: EnemyEntity,
  bullet: Bullet,
  includeVulcan: boolean,
): void {
  // Cryo Rounds: any hit may freeze the target's movement.
  tryFreeze(world, shooter, e);
  if (!includeVulcan || bullet.weaponId !== 'vulcan') return;
  // Vulcan specializations (drafts): poison on hit, blasts on kill. Segmented
  // hits used to skip these effects; rules 0–3 retain that legacy behavior.
  if (shooter.stats.poisonDps > 0 && !e.dead && world.rng.chance(shooter.stats.poisonChance)) {
    e.poisonDps = shooter.stats.poisonDps;
    e.poisonT = POISON_DURATION;
    e.poisonTick = 0;
  }
  if (e.dead && shooter.stats.explosive > 0) {
    vulcanBlast(world, e.x, e.z, shooter.stats.explosive, bullet.shieldPierce);
  }
}

/** Cryo Rounds: a hit may freeze the target's movement for a beat. */
function tryFreeze(world: World, shooter: PlayerEntity, e: EnemyEntity): void {
  if (shooter.stats.freezeChance <= 0) return;
  if (world.rng.chance(shooter.stats.freezeChance)) {
    e.freezeT = FREEZE_DURATION;
    world.events.push({ t: 'freeze', x: e.x, z: e.z });
  }
}

/** True when an enemy or the boss has drifted into the mine's fuse. */
function mineArmed(world: World, mine: Bullet): boolean {
  if (mine.owner === 'enemy') {
    // CPU mines fuse on the players instead.
    for (const p of world.players) {
      if (!p.alive || p.invuln > 0) continue;
      const r = MINE_TRIGGER + p.ship.radius;
      if ((p.x - mine.x) ** 2 + (p.z - mine.z) ** 2 <= r * r) return true;
    }
    return false;
  }
  for (const e of world.enemies) {
    if (e.dead) continue;
    if (aoeReachesEnemy(world, e, mine.x, mine.z, MINE_TRIGGER)) return true;
  }
  const boss = world.boss;
  if (boss && !boss.dead) {
    const r = MINE_TRIGGER + boss.def.radius;
    if ((boss.x - mine.x) ** 2 + (boss.z - mine.z) ** 2 <= r * r) return true;
  }
  return false;
}

/** Detonate: full damage to everything inside the blast radius. */
function detonateMine(world: World, mine: Bullet): void {
  mine.dead = true;
  world.events.push({ t: 'blast', x: mine.x, z: mine.z, radius: MINE_BLAST, color: mine.color });
  if (mine.owner === 'enemy') {
    // CPU mines scorch the players.
    for (const p of world.players) {
      if (!p.alive) continue;
      const r = MINE_BLAST + p.ship.radius;
      if ((p.x - mine.x) ** 2 + (p.z - mine.z) ** 2 > r * r) continue;
      hurtPlayer(world, p, mine.damage);
    }
    return;
  }
  for (const e of world.enemies) {
    if (e.dead) continue;
    const dealt = damageAoEEnemy(
      world,
      e,
      mine.x,
      mine.z,
      MINE_BLAST,
      mine.damage,
      mine.shieldPierce,
    );
    if (dealt === null) continue;
    world.events.push({ t: 'hit', x: e.x, z: e.z, color: mine.color, target: 'enemy', dealt });
  }
  const boss = world.boss;
  if (boss && !boss.dead) {
    const r = MINE_BLAST + boss.def.radius;
    if ((boss.x - mine.x) ** 2 + (boss.z - mine.z) ** 2 <= r * r) {
      const dealt = damageBoss(world, boss, mine.damage, mine.shieldPierce);
      world.events.push({
        t: 'hit',
        x: boss.x,
        z: boss.z,
        color: mine.color,
        target: 'boss',
        dealt,
      });
    }
  }
}

/** Damage the body or the living segment nearest a projectile bomb's blast. */
function damageProjectileBombEnemy(world: World, enemy: EnemyEntity, bomb: Bullet): number | null {
  if (enemy.segments.length === 0) {
    const r = PROJECTILE_BOMB_BLAST + enemy.def.radius;
    if ((enemy.x - bomb.x) ** 2 + (enemy.z - bomb.z) ** 2 > r * r) return null;
    return damageEnemy(world, enemy, bomb.damage, bomb.shieldPierce);
  }

  let target: SegmentState | null = null;
  let nearest = Number.POSITIVE_INFINITY;
  for (const segment of enemy.segments) {
    if (segment.dead) continue;
    const r = PROJECTILE_BOMB_BLAST + segment.def.radius;
    const distance = (segment.x - bomb.x) ** 2 + (segment.z - bomb.z) ** 2;
    if (distance > r * r || distance >= nearest) continue;
    nearest = distance;
    target = segment;
  }
  if (!target) return null;
  return damageSegment(world, enemy, target, bomb.damage, bomb.shieldPierce);
}

/** Detonate a timed bomb exactly once, with the same full blast for every trigger. */
function detonateProjectileBomb(world: World, bomb: Bullet): void {
  if (bomb.dead) return;
  bomb.dead = true;
  world.events.push({
    t: 'blast',
    x: bomb.x,
    z: bomb.z,
    radius: PROJECTILE_BOMB_BLAST,
    color: bomb.color,
  });
  if (bomb.owner === 'enemy') {
    for (const p of world.players) {
      if (!p.alive) continue;
      const r = PROJECTILE_BOMB_BLAST + p.ship.radius;
      if ((p.x - bomb.x) ** 2 + (p.z - bomb.z) ** 2 > r * r) continue;
      hurtPlayer(world, p, bomb.damage);
    }
    return;
  }
  for (const e of world.enemies) {
    if (e.dead) continue;
    const dealt = damageProjectileBombEnemy(world, e, bomb);
    if (dealt === null) continue;
    world.events.push({ t: 'hit', x: e.x, z: e.z, color: bomb.color, target: 'enemy', dealt });
  }
  const boss = world.boss;
  if (boss && !boss.dead) {
    const r = PROJECTILE_BOMB_BLAST + boss.def.radius;
    if ((boss.x - bomb.x) ** 2 + (boss.z - bomb.z) ** 2 <= r * r) {
      const dealt = damageBoss(world, boss, bomb.damage, bomb.shieldPierce);
      world.events.push({
        t: 'hit',
        x: boss.x,
        z: boss.z,
        color: bomb.color,
        target: 'boss',
        dealt,
      });
    }
  }
}

// ------------------------------------------------------------- wild arms

/** The nearest living ship to a point — orbiting drones tether to it. */
function nearestLivingPlayer(world: World, x: number, z: number): PlayerEntity | null {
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
function flakArmed(world: World, flak: Bullet): boolean {
  for (const e of world.enemies) {
    if (e.dead) continue;
    if (aoeReachesEnemy(world, e, flak.x, flak.z, FLAK_TRIGGER)) return true;
  }
  const boss = world.boss;
  if (boss && !boss.dead) {
    const r = FLAK_TRIGGER + boss.def.radius;
    if ((boss.x - flak.x) ** 2 + (boss.z - flak.z) ** 2 <= r * r) return true;
  }
  return false;
}

/** Flak airburst: full damage to everything inside the blast radius. */
function detonateFlak(world: World, flak: Bullet): void {
  flak.dead = true;
  world.events.push({ t: 'blast', x: flak.x, z: flak.z, radius: FLAK_BLAST, color: flak.color });
  for (const e of world.enemies) {
    if (e.dead) continue;
    const dealt = damageAoEEnemy(
      world,
      e,
      flak.x,
      flak.z,
      FLAK_BLAST,
      flak.damage,
      flak.shieldPierce,
    );
    if (dealt !== null && dealt > 0) {
      world.events.push({
        t: 'hit',
        x: flak.x,
        z: flak.z,
        color: flak.color,
        target: 'enemy',
        dealt,
      });
    }
  }
  const boss = world.boss;
  if (boss && !boss.dead) {
    const r = FLAK_BLAST + boss.def.radius;
    if ((boss.x - flak.x) ** 2 + (boss.z - flak.z) ** 2 <= r * r) {
      const dealt = damageBoss(world, boss, flak.damage, flak.shieldPierce);
      world.events.push({
        t: 'hit',
        x: flak.x,
        z: flak.z,
        color: flak.color,
        target: 'boss',
        dealt,
      });
    }
  }
}

// ----------------------------------------------------------------- cull

/** Compact an entity array in place, dropping dead entries. */
export function cull<T extends { dead: boolean }>(arr: T[]): void {
  let w = 0;
  for (let i = 0; i < arr.length; i++) {
    if (!arr[i].dead) arr[w++] = arr[i];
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
