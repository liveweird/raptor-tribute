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
  BossEntity, Bullet, EnemyEntity, PickupEntity, PlayerEntity, PropEntity, World,
} from './world';
import {
  BOMB_CAP, EXPLOSIVE_RADIUS, HP_BAR_DURATION, MAGNET_BASE, POISON_DURATION,
  SHIELD_REGEN_DELAY, SHIELD_DURATION, SPEED_DURATION, WEAPON_DROP_CHANCE,
  equipBonusWeapon,
} from './world';
import { grantXp } from './drafts';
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

const behaviorOf = (b: Bullet): string =>
  content.weapons.get(b.weaponId)?.behavior ?? 'standard';

// ---------------------------------------------------------------- bullets

export function stepBullets(world: World, dt: number): void {
  const b = world.bounds;
  for (const arr of [world.bullets, world.eBullets]) {
    for (const bullet of arr) {
      if (bullet.dead) continue;
      steerHoming(bullet, world, dt);
      // Mines decelerate to a hover once thrown.
      if (bullet.owner === 'player' && behaviorOf(bullet) === 'mine') {
        const drag = Math.exp(-2.6 * dt);
        bullet.vx *= drag;
        bullet.vz *= drag;
      }
      bullet.x += bullet.vx * dt;
      bullet.z += bullet.vz * dt;
      bullet.life -= dt;
      if (bullet.life <= 0
        || bullet.x < b.minX - 4 || bullet.x > b.maxX + 4
        || bullet.z < b.minZ - 8 || bullet.z > b.maxZ + 4) {
        bullet.dead = true;
      }
    }
  }
}

// ---------------------------------------------------------------- damage

export function hurtPlayer(world: World, p: PlayerEntity, damage: number): void {
  if (!p.alive || p.invuln > 0) return;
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

export function damageEnemy(world: World, e: EnemyEntity, damage: number): number {
  if (e.dead) return 0;
  // Armor soaks the hit whole: zero damage, the caller renders a ricochet.
  if (e.armor > 0) return 0;
  e.hp -= damage;
  e.flash = 0.12;
  e.hpBar = HP_BAR_DURATION;
  if (e.hp > 0) return damage;
  e.dead = true;
  world.run.score += e.def.score;
  grantXp(world, e.def.score); // kills feed the rogue-lite draft
  world.events.push({ t: 'kill', x: e.x, z: e.z, kind: 'enemy', color: e.def.color, scale: e.def.radius });
  dropLoot(world, e.x, e.z, e.def.credits, e.def.drops);
  return damage;
}

export function damageProp(world: World, p: PropEntity, damage: number): number {
  if (p.dead) return 0;
  p.hp -= damage;
  p.flash = 0.12;
  p.hpBar = HP_BAR_DURATION;
  if (p.hp > 0) return damage;
  p.dead = true;
  world.events.push({ t: 'propBreak', x: p.x, z: p.z, color: p.def.color });
  world.events.push({ t: 'kill', x: p.x, z: p.z, kind: 'prop', color: p.def.color, scale: p.def.radius });
  for (const d of p.def.drops) {
    if (!world.rng.chance(d.chance)) continue;
    const value = d.kind === 'repair' ? REPAIR_VALUE
      : d.kind === 'credit' ? world.rng.int(3, 9)
        : 0; // power-up pickups carry no value
    spawnPickup(world, d.kind, p.x, p.z, value);
  }
  return damage;
}

export function damageBoss(world: World, boss: BossEntity, damage: number): number {
  if (boss.dead) return 0;
  // Phase-transition armor: brief ricochet-only window (see stepBoss).
  if (boss.armor > 0) return 0;
  boss.hp -= damage;
  boss.flash = 0.1;
  if (boss.hp > 0) return damage;
  boss.dead = true;
  world.run.score += boss.def.score;
  world.events.push({ t: 'bossDown', x: boss.x, z: boss.z });
  world.events.push({ t: 'kill', x: boss.x, z: boss.z, kind: 'boss', color: boss.def.color, scale: boss.def.radius * 2 });
  world.events.push({ t: 'missionComplete', x: boss.x, z: boss.z });
  dropLoot(world, boss.x, boss.z, boss.def.credits, []);
  world.hitStop = Math.max(world.hitStop, 0.35);
  world.over = 'mission_complete';
  return damage;
}

// ----------------------------------------------------------------- loot

function spawnPickup(world: World, kind: PickupEntity['kind'], x: number, z: number, value: number): void {
  const a = world.rng.range(0, Math.PI * 2);
  const s = world.rng.range(1.5, 4);
  world.pickups.push({
    id: world.nextId++,
    kind, x, z,
    vx: Math.cos(a) * s,
    vz: Math.sin(a) * s,
    value,
    t: 0,
    dead: false,
  });
}

/** Kills always drop their credit purse; extra drops roll per-table. */
function dropLoot(world: World, x: number, z: number, credits: [number, number], drops: readonly Drop[]): void {
  const purse = world.rng.int(credits[0], credits[1]);
  if (purse > 0) spawnPickup(world, 'credit', x, z, purse);
  for (const d of drops) {
    if (!world.rng.chance(d.chance)) continue;
    const value = d.kind === 'repair' ? REPAIR_VALUE
      : d.kind === 'credit' ? Math.max(1, Math.round(purse / 2))
        : 0; // power-up pickups carry no value
    spawnPickup(world, d.kind, x, z, value);
  }
  maybeDropWeapon(world, x, z);
}

/**
 * Unlocked shop weapons enter the field as rare drops. The drop pool skips
 * whatever the player already carries, so a drop is never pure waste.
 */
function maybeDropWeapon(world: World, x: number, z: number): void {
  if (world.run.unlockedWeapons.length === 0) return;
  if (!world.rng.chance(WEAPON_DROP_CHANCE)) return;
  const p = world.players.find((pl) => pl.alive);
  if (!p) return;
  const equipped = new Set(p.weapons);
  const pool = world.run.unlockedWeapons.filter((w) => !equipped.has(w));
  if (pool.length === 0) return;
  const weaponId = pool[world.rng.int(0, pool.length - 1)];
  const a = world.rng.range(0, Math.PI * 2);
  const s = world.rng.range(1.5, 4);
  world.pickups.push({
    id: world.nextId++,
    kind: 'weapon', x, z,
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
      if (d < rSq && d < bestD) { bestD = d; target = p; }
    }
    if (target) {
      const d = Math.sqrt(bestD) || 1;
      pk.vx += ((target.x - pk.x) / d) * MAGNET_ACCEL * dt;
      pk.vz += ((target.z - pk.z) / d) * MAGNET_ACCEL * dt;
      const v = Math.hypot(pk.vx, pk.vz);
      if (v > MAGNET_CAP) { pk.vx *= MAGNET_CAP / v; pk.vz *= MAGNET_CAP / v; }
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
          world.run.credits += pk.value;
          break;
        case 'repair':
          p.hull = Math.min(p.maxHull, p.hull + pk.value);
          break;
        case 'shield':
          p.shieldT = SHIELD_DURATION;
          break;
        case 'speed':
          p.speedT = SPEED_DURATION;
          break;
        case 'bomb':
          p.bombs = Math.min(BOMB_CAP, p.bombs + 1);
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

export function collide(world: World): void {
  // Player bullets → enemies → boss → cover.
  for (const bullet of world.bullets) {
    if (bullet.dead) continue;

    // Proximity mines: spot a target, detonate, done — they never use the
    // normal collision path.
    if (behaviorOf(bullet) === 'mine') {
      if (mineArmed(world, bullet)) detonateMine(world, bullet);
      continue;
    }

    for (const e of world.enemies) {
      if (e.dead || bullet.hit.includes(e.id)) continue;
      if (!circlesOverlap(bullet, bullet.radius, e, e.def.radius)) continue;
      const dealt = damageEnemy(world, e, bullet.damage);
      world.events.push({ t: 'hit', x: bullet.x, z: bullet.z, color: bullet.color, target: 'enemy', dealt });
      if (dealt === 0) { bullet.dead = true; break; } // armor deflects the round
      // Vulcan specializations (drafts): poison on hit, blasts on kill.
      if (bullet.owner === 'player' && bullet.weaponId === 'vulcan') {
        const shooter = world.players.find((pl) => pl.alive);
        if (shooter) {
          if (shooter.stats.poisonDps > 0 && !e.dead) {
            e.poisonDps = shooter.stats.poisonDps;
            e.poisonT = POISON_DURATION;
            e.poisonTick = 0;
          }
          if (e.dead && shooter.stats.explosive > 0) {
            vulcanBlast(world, e.x, e.z, shooter.stats.explosive);
          }
        }
      }
      if (bullet.pierceLeft > 0) { bullet.pierceLeft--; bullet.hit.push(e.id); }
      else { bullet.dead = true; break; }
    }
    if (bullet.dead) continue;

    const boss = world.boss;
    if (boss && !boss.dead && !bullet.hit.includes(boss.id)
      && circlesOverlap(bullet, bullet.radius, boss, boss.def.radius)) {
      const dealt = damageBoss(world, boss, bullet.damage);
      world.events.push({ t: 'hit', x: bullet.x, z: bullet.z, color: bullet.color, target: 'boss', dealt });
      if (dealt === 0 || bullet.pierceLeft <= 0) bullet.dead = true;
      continue;
    }

    for (const prop of world.props) {
      if (prop.dead) continue;
      if (!circlesOverlap(bullet, bullet.radius, prop, prop.def.radius)) continue;
      const dealt = damageProp(world, prop, bullet.damage);
      world.events.push({ t: 'hit', x: bullet.x, z: bullet.z, color: prop.def.color, target: 'prop', dealt });
      if (bullet.pierceLeft <= 0) { bullet.dead = true; break; }
    }
  }

  // Enemy bullets → players → cover (cover works both ways).
  for (const bullet of world.eBullets) {
    if (bullet.dead) continue;
    for (const p of world.players) {
      if (!p.alive || p.invuln > 0) continue;
      if (!circlesOverlap(bullet, bullet.radius, p, p.ship.radius)) continue;
      bullet.dead = true;
      hurtPlayer(world, p, bullet.damage);
      break;
    }
    if (bullet.dead) continue;
    for (const prop of world.props) {
      if (prop.dead) continue;
      if (!circlesOverlap(bullet, bullet.radius, prop, prop.def.radius)) continue;
      const dealt = damageProp(world, prop, bullet.damage);
      world.events.push({ t: 'hit', x: bullet.x, z: bullet.z, color: prop.def.color, target: 'prop', dealt });
      bullet.dead = true;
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
      const dealt = damageEnemy(world, e, CONTACT_ENEMY_DAMAGE);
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
function vulcanBlast(world: World, x: number, z: number, damage: number): void {
  world.events.push({ t: 'blast', x, z, radius: EXPLOSIVE_RADIUS, color: '#ffa502' });
  for (const e of world.enemies) {
    if (e.dead) continue;
    const r = EXPLOSIVE_RADIUS + e.def.radius;
    if ((e.x - x) ** 2 + (e.z - z) ** 2 > r * r) continue;
    const dealt = damageEnemy(world, e, damage);
    if (dealt > 0) {
      world.events.push({ t: 'hit', x, z, color: '#ffa502', target: 'enemy', dealt });
    }
  }
}

/** True when an enemy or the boss has drifted into the mine's fuse. */
function mineArmed(world: World, mine: Bullet): boolean {
  for (const e of world.enemies) {
    if (e.dead) continue;
    const r = MINE_TRIGGER + e.def.radius;
    if ((e.x - mine.x) ** 2 + (e.z - mine.z) ** 2 <= r * r) return true;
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
  for (const e of world.enemies) {
    if (e.dead) continue;
    const r = MINE_BLAST + e.def.radius;
    if ((e.x - mine.x) ** 2 + (e.z - mine.z) ** 2 > r * r) continue;
    const dealt = damageEnemy(world, e, mine.damage);
    world.events.push({ t: 'hit', x: e.x, z: e.z, color: mine.color, target: 'enemy', dealt });
  }
  const boss = world.boss;
  if (boss && !boss.dead) {
    const r = MINE_BLAST + boss.def.radius;
    if ((boss.x - mine.x) ** 2 + (boss.z - mine.z) ** 2 <= r * r) {
      const dealt = damageBoss(world, boss, mine.damage);
      world.events.push({ t: 'hit', x: boss.x, z: boss.z, color: mine.color, target: 'boss', dealt });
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