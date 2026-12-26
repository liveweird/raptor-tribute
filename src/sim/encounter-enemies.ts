import { content } from '../content/registry';
import { circlesOverlap, clamp, dist2 } from '../core/math';
import { hpScale } from './director';
import { spawnVolley } from './weapons';
import type { EnemyEntity, PropEntity, World } from './world';

const TENDER_RANGE = 6.8;
const PROJECTED_SHIELD = 42;
const TOW_RANGE = 7.5;
const TOW_WARNING = 0.65;
const TOW_SPEED = 2.8;
const TOW_COOLDOWN = 1.1;
const PINCER_WARNING = 1.15;
const PINCER_DIVE_SPEED = 10.5;

function onField(world: World, entity: { x: number; z: number }): boolean {
  const { minX, maxX, minZ, maxZ } = world.bounds;
  return entity.x >= minX && entity.x <= maxX && entity.z >= minZ && entity.z <= maxZ;
}

function clearProjectedShield(escort: EnemyEntity): void {
  delete escort.shieldTenderId;
  escort.shield = 0;
  escort.maxShield = 0;
  escort.shieldDelay = 0;
  escort.shieldRegen = 0;
}

export function releaseEscortShields(world: World, tenderId: number): void {
  for (const escort of world.enemies) {
    if (escort.shieldTenderId === tenderId) clearProjectedShield(escort);
  }
}

/** Project one ordinary shield onto each tender's nearest eligible escort. */
export function updateEscortShields(world: World): void {
  const activeTenders = new Set<number>();
  for (const escort of world.enemies) {
    if (escort.shieldTenderId === undefined) continue;
    const tender = world.enemies.find(({ id }) => id === escort.shieldTenderId);
    if (
      !tender ||
      tender.dead ||
      tender.freezeT > 0 ||
      escort.dead ||
      !onField(world, tender) ||
      !onField(world, escort) ||
      dist2(tender, escort) > TENDER_RANGE ** 2
    ) {
      clearProjectedShield(escort);
    } else {
      activeTenders.add(tender.id);
    }
  }
  for (const tender of world.enemies) {
    if (
      tender.def.id !== 'shield_tender' ||
      tender.dead ||
      tender.freezeT > 0 ||
      activeTenders.has(tender.id) ||
      !onField(world, tender)
    ) {
      continue;
    }
    let target: EnemyEntity | undefined;
    let nearest = TENDER_RANGE ** 2;
    for (const escort of world.enemies) {
      if (
        escort.dead ||
        escort.maxShield > 0 ||
        escort.def.id === 'shield_tender' ||
        escort.bossParentId !== undefined ||
        !onField(world, escort)
      ) {
        continue;
      }
      const distance = dist2(tender, escort);
      if (distance < nearest) {
        nearest = distance;
        target = escort;
      }
    }
    if (target) {
      target.shieldTenderId = tender.id;
      target.maxShield = Math.round(
        PROJECTED_SHIELD * hpScale(world) * world.difficulty.hp * world.challenge.enemyHp,
      );
      target.shield = target.maxShield;
      target.shieldRegen = 0;
    }
  }
}

/** The warning and the dive both use this fixed heading from the spawn wing. */
export function pincerHeading(fighter: EnemyEntity): number {
  return Math.atan2(1, fighter.baseX < 0 ? 0.82 : -0.82);
}

export function stepPincer(world: World, fighter: EnemyEntity, dt: number): void {
  const speed = world.difficulty.speed;
  fighter.t += dt;
  if (fighter.laserPhase === 0) {
    fighter.z = Math.min(world.bounds.minZ + 5, fighter.z + fighter.def.speed * speed * dt);
    if (fighter.z >= world.bounds.minZ + 5) {
      fighter.aimAngle = pincerHeading(fighter);
      fighter.laserPhase = 1;
      fighter.laserT = PINCER_WARNING;
    }
    return;
  }
  if (fighter.laserPhase === 1) {
    fighter.laserT = Math.max(0, fighter.laserT - dt);
    if (fighter.laserT > 1e-9) return;
    fighter.laserPhase = 2;
    const weapon = content.weapons.get(fighter.def.weapon ?? '');
    if (weapon) {
      spawnVolley(world, {
        x: fighter.x,
        z: fighter.z,
        angle: fighter.aimAngle,
        weapon,
        owner: 'enemy',
      });
    }
    return;
  }
  fighter.x += Math.cos(fighter.aimAngle) * PINCER_DIVE_SPEED * speed * dt;
  fighter.z += Math.sin(fighter.aimAngle) * PINCER_DIVE_SPEED * speed * dt;
  const { minX, maxX, maxZ } = world.bounds;
  if (fighter.x < minX - 2 || fighter.x > maxX + 2 || fighter.z > maxZ + 4) {
    fighter.dead = true;
  }
}

function nearestTowableRock(world: World, tug: EnemyEntity): PropEntity | undefined {
  let rock: PropEntity | undefined;
  let nearest = TOW_RANGE ** 2;
  for (const prop of world.props) {
    if (prop.dead || prop.def.ramDamage <= 0 || !onField(world, prop)) continue;
    if (Math.abs(tug.x - prop.x) < 1.8) continue;
    if (world.enemies.some((other) => !other.dead && other.towTargetId === prop.id)) continue;
    const distance = dist2(tug, prop);
    if (distance < nearest) {
      rock = prop;
      nearest = distance;
    }
  }
  return rock;
}

function detachRock(tug: EnemyEntity): void {
  delete tug.towTargetId;
  tug.fireTimer = TOW_COOLDOWN;
  tug.laserT = 0;
}

/** Apply lateral tow force to live cover before the player contact pass. */
export function stepDebrisTugs(world: World, dt: number): void {
  for (const tug of world.enemies) {
    if (tug.def.id !== 'debris_tug' || tug.dead) continue;
    if (!onField(world, tug) || tug.freezeT > 0 || tug.z > world.bounds.maxZ - 6) {
      if (tug.towTargetId !== undefined) detachRock(tug);
      continue;
    }
    if (tug.towTargetId === undefined) {
      tug.fireTimer -= dt;
      if (tug.fireTimer > 0) continue;
      const rock = nearestTowableRock(world, tug);
      if (rock) {
        tug.towTargetId = rock.id;
        tug.laserT = TOW_WARNING;
      }
      continue;
    }
    const rock = world.props.find((prop) => prop.id === tug.towTargetId);
    if (!rock || rock.dead || dist2(tug, rock) > (TOW_RANGE + 1) ** 2) {
      detachRock(tug);
      continue;
    }
    if (tug.laserT > 0) {
      tug.laserT = Math.max(0, tug.laserT - dt);
      continue;
    }
    const offset = tug.x - rock.x;
    if (Math.abs(offset) <= 0.35) {
      detachRock(tug);
      continue;
    }
    const candidate = { x: rock.x + clamp(offset, -TOW_SPEED * dt, TOW_SPEED * dt), z: rock.z };
    const radius = rock.def.radius;
    const blocked =
      world.props.some(
        (p) => p !== rock && !p.dead && circlesOverlap(candidate, radius, p, p.def.radius),
      ) ||
      world.players.some(
        (p) => p.alive && circlesOverlap(candidate, radius + 0.35, p, p.ship.radius),
      );
    if (blocked) detachRock(tug);
    else rock.x = candidate.x;
  }
}
