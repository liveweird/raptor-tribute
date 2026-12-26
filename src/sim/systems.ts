/**
 * Actor systems: player control, enemy behaviour, boss phases.
 * Positional movement lives in movement.ts; damage lives in combat.ts.
 */
import { clamp, damp } from '../core/math';
import { content } from '../content/registry';
import { bossModuleProtected, holdBossModule } from './boss-modules';
import { interceptBeamOrdnance } from './bullets';
import { damageBoss, damageEnemyPart, damageProp, hurtPlayer } from './damage';
import { stepPincer } from './encounter-enemies';
import { bossIsTransitioning, moveBoss, movePatterned, nearestPlayerAngle } from './movement';
import { rechargeShield } from './shields';
import { spawnRing, spawnVolley } from './weapons';
import type { BossPhase, Weapon } from '../content/schemas';
import type { BossEntity, EnemyEntity, InputState, PlayerEntity, World } from './world';
import {
  ABILITY_BOMB_CD,
  ABILITY_CLOAK_CD,
  ABILITY_CLOAK_DURATION,
  ABILITY_FREEZE_CD,
  ABILITY_FREEZE_DURATION,
  ABILITY_FREEZE_RADIUS,
  ABILITY_SHIELD_CD,
  ABILITY_SHIELD_DURATION,
  ALT_COOLDOWN,
  ALT_DURATION,
  ALT_BEAM_WIDEN,
  ALT_FIRE_RATE,
  BOSS_SLOW_MULT,
  BURN_TICK,
  BOMB_BOSS_DAMAGE,
  BOMB_CD,
  BOMB_DAMAGE,
  COMPANION_RATE,
  ENGINE_SLOW,
  ERRATIC_JITTER,
  FROST_TICK,
  PHASE_INVULN,
  POISON_TICK,
  shieldCap,
  SPEED_MULT,
  TIMER_EPSILON,
} from './world';

/** Poison tick colour (Venom Rounds draft). */
const POISON_COLOR = '#7cfc00';

/** Damping responsiveness for player movement — high = razor snappy. */
const PLAYER_K = 16;
const BURST_GAP = 0.13;
/** Beam damage chunks land this often (seconds) — keeps events sane. */
const BEAM_TICK = 0.1;
/** Legacy flat bypass carried by the temporary Prism Lance pickup. */
const PRISM_LANCE_SHIELD_PIERCE = 4;
const NAMED_PRIMARY_ALTS = new Set([
  'vulcan',
  'mining_laser',
  'ship_mine',
  'incinerator',
  'seeker',
]);

const NO_INPUT: InputState = {
  up: false,
  down: false,
  left: false,
  right: false,
  fire: false,
  alt: false,
  power: false,
};

export function stepPlayers(world: World, dt: number, inputs: Record<string, InputState>): void {
  const b = world.bounds;
  for (const p of world.players) {
    if (!p.alive) continue;
    const inp = inputs[p.id] ?? NO_INPUT;
    // Sample before timers tick so a six-second effect contributes exactly
    // six seconds of simulation, including its final step.
    const prismActive = p.rayT > 0;
    let ix = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
    let iz = (inp.down ? 1 : 0) - (inp.up ? 1 : 0);
    const len = Math.hypot(ix, iz);
    if (len > 0) {
      ix /= len;
      iz /= len;
    }

    p.vx = damp(
      p.vx,
      ix * p.stats.speed * (p.speedT > 0 ? SPEED_MULT : 1) * (p.hyperT > 0 ? 2 : 1),
      PLAYER_K,
      dt,
    );
    p.vz = damp(
      p.vz,
      iz * p.stats.speed * (p.speedT > 0 ? SPEED_MULT : 1) * (p.hyperT > 0 ? 2 : 1),
      PLAYER_K,
      dt,
    );
    const r = p.ship.radius;
    p.x = clamp(p.x + p.vx * dt, b.minX + r, b.maxX - r);
    p.z = clamp(p.z + p.vz * dt, b.minZ + 2, b.maxZ - r);
    p.bank = damp(p.bank, ix * 0.45, 10, dt);
    p.invuln = Math.max(0, p.invuln - dt);
    p.flash = Math.max(0, p.flash - dt);
    p.shieldT = Math.max(0, p.shieldT - dt);
    p.shieldBoostT = Math.max(0, p.shieldBoostT - dt);
    // Temporary overcharge cannot leak into persisted shield state.
    p.shield = Math.min(p.shield, shieldCap(p));
    p.magnetT = Math.max(0, p.magnetT - dt);
    p.hyperT = Math.max(0, p.hyperT - dt);
    p.bountyT = Math.max(0, p.bountyT - dt);
    p.scrapShieldT = Math.max(0, p.scrapShieldT - dt);
    p.speedT = Math.max(0, p.speedT - dt);
    p.rayT = Math.max(0, p.rayT - dt);
    p.cloakT = Math.max(0, p.cloakT - dt);
    p.bombCd = Math.max(0, p.bombCd - dt);
    p.abilityCd = Math.max(0, p.abilityCd - dt);

    // Beam lockouts tick even while a corridor is not cutting.
    for (const weapon of content.weapons.values()) {
      if (weapon.kind !== 'beam') continue;
      p.beamEnergy[weapon.id] ??= weapon.energy;
      p.beamCooldowns[weapon.id] = Math.max(0, (p.beamCooldowns[weapon.id] ?? 0) - dt);
    }

    // Power key (edge-triggered per seat): fires the ship's innate
    // ability when off cooldown. Power-ups fire on pickup instead.
    if (inp.power && !p.powerHeld) activateShipAbility(world, p);
    p.powerHeld = inp.power;

    // Alt fire: hold the alt key to overrun every gun at once. The tank
    // drains while engaged; spending it all forces a cooldown, and when
    // the cooldown ends the tank refills in full.
    if (p.altCd > 0) {
      p.altCd = Math.max(0, p.altCd - dt);
      if (p.altCd <= TIMER_EPSILON) {
        p.altCd = 0;
        p.altCharge = ALT_DURATION;
      }
    }
    const altFiring = inp.alt && p.altCd <= 0 && p.altCharge > 0;
    if (altFiring) {
      p.altCharge = Math.max(0, p.altCharge - dt);
      // Fixed-step subtraction can leave a tiny positive residue and grant an
      // extra overrun tick. Normalize it while still letting this final tick
      // fire in alternate mode.
      if (p.altCharge <= TIMER_EPSILON) {
        p.altCharge = 0;
        p.altCd = ALT_COOLDOWN;
      }
    }
    p.altActive = altFiring && p.altCharge > 0;

    // Guns: autofire — cooldowns are the only gate, no trigger needed.
    // Beams use their own energy and lockout state instead of projectile
    // cooldowns. Alt fire overruns every gun in its own flavour.
    p.beam = null;
    p.beamTick += dt;
    const beamDamageTick = p.beamTick + Number.EPSILON >= BEAM_TICK;
    const activeBeams = new Set<string>();
    for (const wid of p.weapons) {
      const weapon = content.weapons.get(wid);
      if (!weapon) continue;
      const alt = altFiring ? weapon.alt : undefined;
      const altRate = alt?.rate ?? (altFiring ? ALT_FIRE_RATE : 1);
      if (weapon.kind === 'beam') {
        // Prism owns the ray corridor while active: it bypasses normal
        // energy/lockout without stacking a duplicate equipped ray.
        if (weapon.id === 'ray' && prismActive) continue;
        const widthMult = alt?.size ?? (altFiring ? ALT_BEAM_WIDEN : 1);
        const halfWidth = weapon.size * widthMult;
        if (
          stepBeam(world, p, weapon, dt, {
            halfWidth,
            rateMult: altRate,
            energyDrainMult: alt?.energyDrain ?? 1,
            beamDamageTick,
          })
        ) {
          activeBeams.add(wid);
          if (!p.beam || halfWidth > p.beam.halfWidth) {
            p.beam = { color: weapon.color, halfWidth };
          }
        }
        continue;
      }
      p.cooldowns[wid] = Math.max(0, (p.cooldowns[wid] ?? 0) - dt);
      if (p.cooldowns[wid] > 0 || weapon.fireRate == null) continue;
      // Hornet Mines drop a trail behind the ship; every other gun
      // (including the bomber's forward mines) fires up-field.
      const behind = weapon.id === 'mine';
      spawnVolley(world, {
        x: p.x,
        z: p.z + (behind ? 0.6 : -0.6),
        angle: behind ? Math.PI / 2 : -Math.PI / 2,
        weapon,
        owner: 'player',
        shooterId: p.id,
        damageMult: p.stats.damageMult * (alt?.damage ?? 1),
        rangeMult: p.stats.rangeMult,
        // Piercing Rounds draft: target penetration and shield piercing are
        // separate systems, but share the same tiered upgrade.
        pierceLeft:
          wid === 'vulcan' ? p.stats.vulcanPierce + (alt?.pierce ?? 0) : alt?.pierce || undefined,
        shieldPierce: p.stats.shieldPierce,
        // Alt-fire overrun: the gun's own pattern, or nothing.
        countMult: alt?.count,
        spreadAdd: alt?.spread,
        sizeMult: alt?.size,
        alt: altFiring && NAMED_PRIMARY_ALTS.has(weapon.id),
        mineTriggerMult: alt?.trigger,
        blastRadiusMult: alt?.blast,
        flashover: alt?.flashover,
      });
      p.cooldowns[wid] =
        1 / (weapon.fireRate * p.stats.fireRateMult * altRate * (p.hyperT > 0 ? 2 : 1));
    }

    // Prism Lance: an unconditional six-second corridor. It neither consumes
    // the equipped ray's energy nor observes its lockout, and it replaces
    // (rather than doubles) that ray when already carried.
    if (prismActive) {
      const ray = content.weapons.get('ray');
      if (ray) {
        const halfWidth = ray.size * (altFiring ? (ray.alt?.size ?? ALT_BEAM_WIDEN) : 1);
        const rateMult = altFiring ? (ray.alt?.rate ?? ALT_FIRE_RATE) : 1;
        if (
          stepBeam(world, p, ray, dt, {
            prism: true,
            halfWidth,
            rateMult,
            energyDrainMult: altFiring ? (ray.alt?.energyDrain ?? 1) : 1,
            beamDamageTick,
          })
        ) {
          if (!p.beam || halfWidth > p.beam.halfWidth) {
            p.beam = { color: ray.color, halfWidth };
          }
        }
      }
    }

    // Recharge tanks that aren't supplying a corridor. Prism has its own
    // power source, so a carried ray can recover while the pickup is active.
    for (const weapon of content.weapons.values()) {
      if (weapon.kind !== 'beam' || activeBeams.has(weapon.id) || weapon.energy <= 0) continue;
      const current = p.beamEnergy[weapon.id] ?? weapon.energy;
      p.beamEnergy[weapon.id] = Math.min(weapon.energy, current + weapon.energyRegen * dt);
    }
    // Sharing a cadence does not let a second beam advance the same clock.
    if (!p.beam) p.beamTick = 0;
    else if (beamDamageTick) p.beamTick = Math.max(0, p.beamTick - BEAM_TICK);

    // Companion drones: periodic homing salvos from orbit.
    if (p.stats.companions > 0) {
      p.companionTimer -= dt;
      if (p.companionTimer <= 0) {
        p.companionTimer = COMPANION_RATE;
        const drone = content.weapons.get('companion');
        if (drone) {
          const n = p.stats.companions;
          for (let i = 0; i < n; i++) {
            spawnVolley(world, {
              x: p.x + (i - (n - 1) / 2) * 0.9,
              z: p.z - 0.4,
              angle: -Math.PI / 2,
              weapon: drone,
              owner: 'player',
              shooterId: p.id,
              damageMult: p.stats.damageMult,
              rangeMult: p.stats.rangeMult,
              shieldPierce: p.stats.shieldPierce,
            });
          }
        }
      }
    }

    // Aegis pool: regen resumes after a quiet period. The regenerating
    // energy shield power-up grants a temporary 30-point pool at 10/s.
    const shieldMaxEff = shieldCap(p);
    if (shieldMaxEff > 0) {
      p.shieldDelay = Math.max(0, p.shieldDelay - dt);
      if (p.shieldDelay <= 0 && p.shield < shieldMaxEff) {
        p.shield = Math.min(
          shieldMaxEff,
          p.shield + (p.shieldBoostT > 0 ? 10 : p.stats.shieldRegen) * dt,
        );
      }
    }
  }
}

/**
 * Ramming cover: props with ramDamage bite the hull (and shatter);
 * the rest burst harmlessly and spill their contents. One prop per
 * seat per tick.
 */
export function stepPropCollisions(world: World): void {
  for (const p of world.players) {
    if (!p.alive) continue;
    for (const prop of world.props) {
      if (prop.dead) continue;
      const r = p.ship.radius + prop.def.radius;
      if ((p.x - prop.x) ** 2 + (p.z - prop.z) ** 2 > r * r) continue;
      if (prop.def.ramDamage > 0 && p.ship.ability !== 'debris') {
        hurtPlayer(world, p, prop.def.ramDamage);
        // A short grace window so one ram cannot chain into the next.
        p.invuln = Math.max(p.invuln, 0.6);
      }
      damageProp(world, prop, prop.hp); // the prop shatters either way
      break;
    }
  }
}

/** Sustained beam: drain energy and chunk damage into the up-field corridor. */
function stepBeam(
  world: World,
  p: PlayerEntity,
  weapon: Weapon,
  dt: number,
  options: {
    halfWidth: number;
    rateMult: number;
    energyDrainMult: number;
    beamDamageTick: boolean;
    prism?: boolean;
  },
): boolean {
  const { halfWidth, rateMult, energyDrainMult, beamDamageTick, prism = false } = options;
  if (!prism && (p.beamCooldowns[weapon.id] ?? 0) > 0) return false;
  const energy = p.beamEnergy[weapon.id] ?? weapon.energy;
  if (!prism && weapon.energy > 0 && energy <= 0) {
    p.beamCooldowns[weapon.id] = weapon.cooldown;
    return false;
  }
  if (!prism && weapon.energy > 0) {
    p.beamEnergy[weapon.id] = Math.max(0, energy - weapon.energyDrain * energyDrainMult * dt);
    if (p.beamEnergy[weapon.id] === 0) p.beamCooldowns[weapon.id] = weapon.cooldown;
  }

  if (!beamDamageTick) return true;
  // `damage` is authored as DPS. Fire-rate effects multiply output once;
  // energy remains an authored per-second drain and is never rate-scaled.
  const outputRate = p.stats.fireRateMult * rateMult * (p.hyperT > 0 ? 2 : 1);
  const chunk = weapon.damage * BEAM_TICK * p.stats.damageMult * outputRate;
  const shieldPierce =
    (prism ? PRISM_LANCE_SHIELD_PIERCE : weapon.shieldPierce) + p.stats.shieldPierce;
  // The Prism Lance pickup borrows the ray corridor but not the equipped
  // Prism Laser's authored shield/hull profile.
  const damageProfile = prism ? undefined : weapon;
  const half = halfWidth;
  interceptBeamOrdnance(world, 'player', p.x, world.bounds.minZ, p.z, half);
  for (const e of world.enemies) {
    if (e.dead || e.z > p.z) continue; // the beam only cuts up-field
    if (Math.abs(e.x - p.x) > half + e.def.radius) continue;
    const dealt = damageEnemyPart(world, e, chunk, shieldPierce, damageProfile);
    world.events.push({ t: 'hit', x: e.x, z: e.z, color: weapon.color, target: 'enemy', dealt });
  }
  const boss = world.boss;
  if (boss && !boss.dead && boss.z <= p.z && Math.abs(boss.x - p.x) <= half + boss.def.radius) {
    const dealt = damageBoss(world, boss, chunk, shieldPierce, damageProfile);
    world.events.push({
      t: 'hit',
      x: boss.x,
      z: boss.z,
      color: weapon.color,
      target: 'boss',
      dealt,
    });
  }
  // The mining laser chews through debris and cover in its lane.
  if (weapon.id === 'mining_laser') {
    for (const prop of world.props) {
      if (prop.dead || prop.z > p.z) continue;
      if (Math.abs(prop.x - p.x) > half + prop.def.radius) continue;
      const dealt = damageProp(world, prop, chunk);
      if (dealt > 0) {
        world.events.push({
          t: 'hit',
          x: prop.x,
          z: prop.z,
          color: weapon.color,
          target: 'prop',
          dealt,
        });
      }
    }
  }
  return true;
}

/**
 * Power-up pickup: the effect fires immediately on collection (field,
 * bomb, cloak, ray — see content/data/powerups.ts). Returns false for
 * unknown ids.
 */
export function applyPowerUpOnPickup(world: World, p: PlayerEntity, id: string): boolean {
  const pu = content.powerUps.get(id);
  if (!pu) return false;
  switch (pu.id) {
    case 'bomb':
      detonateBomb(world, p);
      break;
    case 'emp': {
      let cleared = 0;
      for (const b of world.eBullets) {
        if (b.dead) continue;
        b.dead = true;
        cleared++;
      }
      world.run.score += cleared * 25;
      world.hitStop = Math.max(world.hitStop, 0.2);
      break;
    }
    case 'repair':
      if (p.hull >= p.maxHull) world.run.score += 500;
      else p.hull = Math.min(p.maxHull, p.hull + Math.round(p.maxHull * 0.4));
      break;
    case 'phase':
      p.invuln = Math.max(p.invuln, pu.duration);
      break;
    case 'regen_shield':
      p.shieldBoostT = pu.duration;
      break;
    case 'magnet':
      p.magnetT = pu.duration;
      break;
    case 'hyper':
      p.hyperT = pu.duration;
      break;
    case 'bounty':
      p.bountyT = pu.duration;
      break;
    case 'scrap_shield':
      p.scrapShieldT = pu.duration;
      break;
    case 'ray':
      p.rayT = pu.duration;
      break;
    case 'field':
      p.shieldT = pu.duration;
      break;
    case 'cloak':
      p.cloakT = pu.duration;
      break;
    default:
      break;
  }
  world.events.push({ t: 'powerUp', x: p.x, z: p.z, powerUpId: pu.id });
  return true;
}

/**
 * Ship ability: the power key fires the hull's innate ability when its
 * cooldown has run out. Engineering's ability is passive (debris-proof),
 * so the key does nothing for it. Returns false while on cooldown.
 */
export function activateShipAbility(world: World, p: PlayerEntity): boolean {
  if (p.abilityCd > 0) return false;
  switch (p.ship.ability) {
    case 'shield':
      p.shieldT = ABILITY_SHIELD_DURATION;
      p.abilityCd = ABILITY_SHIELD_CD;
      world.events.push({ t: 'powerUp', x: p.x, z: p.z, powerUpId: 'field' });
      break;
    case 'bomb': {
      p.abilityCd = ABILITY_BOMB_CD;
      const bomb = content.weapons.get('cluster_bomb');
      if (bomb) {
        spawnVolley(world, {
          x: p.x,
          z: p.z - 0.6,
          angle: -Math.PI / 2,
          weapon: bomb,
          owner: 'player',
          shooterId: p.id,
          damageMult: p.stats.damageMult,
          rangeMult: p.stats.rangeMult,
        });
      }
      break;
    }
    case 'cloak':
      p.cloakT = ABILITY_CLOAK_DURATION;
      p.abilityCd = ABILITY_CLOAK_CD;
      world.events.push({ t: 'powerUp', x: p.x, z: p.z, powerUpId: 'cloak' });
      break;
    case 'freeze': {
      p.abilityCd = ABILITY_FREEZE_CD;
      for (const e of world.enemies) {
        if (e.dead) continue;
        const r = ABILITY_FREEZE_RADIUS + e.def.radius;
        if ((e.x - p.x) ** 2 + (e.z - p.z) ** 2 > r * r) continue;
        e.freezeT = ABILITY_FREEZE_DURATION;
        world.events.push({ t: 'freeze', x: e.x, z: e.z });
      }
      const boss = world.boss;
      if (boss && !boss.dead) {
        const r = ABILITY_FREEZE_RADIUS + boss.def.radius;
        if ((boss.x - p.x) ** 2 + (boss.z - p.z) ** 2 <= r * r) {
          boss.freezeT = ABILITY_FREEZE_DURATION;
          world.events.push({ t: 'freeze', x: boss.x, z: boss.z });
        }
      }
      break;
    }
    case 'debris':
      return false;
  }
  return true;
}

/** Detonate a bomb: heavy damage everywhere, enemy fire swept. */
function detonateBomb(world: World, p: PlayerEntity): void {
  p.bombCd = BOMB_CD;
  world.events.push({ t: 'bomb', x: p.x, z: p.z });
  for (const e of world.enemies) {
    if (e.dead) continue;
    const dealt = damageEnemyPart(world, e, BOMB_DAMAGE, p.stats.shieldPierce);
    world.events.push({ t: 'hit', x: e.x, z: e.z, color: '#ffd166', target: 'enemy', dealt });
  }
  const boss = world.boss;
  if (boss && !boss.dead) {
    const dealt = damageBoss(world, boss, BOMB_BOSS_DAMAGE, p.stats.shieldPierce);
    world.events.push({ t: 'hit', x: boss.x, z: boss.z, color: '#ffd166', target: 'boss', dealt });
  }
  for (const b of world.eBullets) b.dead = true;
  world.hitStop = Math.max(world.hitStop, 0.25);
}

/** Angular spread added to aimed shots (difficulty knob); 0 = laser-true. */
function aimJitter(world: World): number {
  const aim = world.difficulty.aim;
  return aim > 0 ? world.rng.range(-aim, aim) : 0;
}

/**
 * Loose one aimed (or straight) enemy volley. Returns false when an aimed
 * shot was held — no living target (everyone cloaked) keeps the volley
 * loaded instead of firing into empty space.
 */
function fireAimedVolley(
  world: World,
  x: number,
  z: number,
  aimAngle: number,
  weapon: Weapon,
  aimed: boolean,
): boolean {
  let angle = aimAngle;
  if (aimed) {
    const a = nearestPlayerAngle(world, x, z);
    if (a === null) return false; // cloaked: hold fire
    angle = a + aimJitter(world);
  }
  spawnVolley(world, { x, z, angle, weapon, owner: 'enemy' });
  return true;
}

/** Loose one body-gun volley for an enemy (weapon lookup + aimed check). */
function fireEnemyVolley(world: World, e: EnemyEntity): boolean {
  if (!e.def.weapon || !e.def.fireRate) return false;
  const weapon = content.weapons.get(e.def.weapon);
  if (!weapon) return false;
  return fireAimedVolley(world, e.x, e.z, e.aimAngle, weapon, e.def.aimed);
}

/** Burst timers shared by enemy bodies and bosses. */
interface BurstState {
  fireTimer: number;
  burstQueue: number;
  burstTimer: number;
}

/**
 * A fresh cycle waits for `fireTimer`, then queues `burst - 1`
 * follow-ups at `BURST_GAP`. Leaving the field cancels any follow-ups.
 */
function stepBurst(
  world: World,
  shooter: BurstState,
  dt: number,
  burst: number,
  fireRate: number,
  fire: () => boolean,
  ready = true,
): void {
  if (!ready) {
    shooter.burstQueue = 0;
    shooter.fireTimer = Math.max(0, shooter.fireTimer - dt);
    return;
  }
  if (shooter.burstQueue > 0) {
    shooter.burstTimer -= dt;
    if (shooter.burstTimer <= 0 && fire()) {
      shooter.burstQueue--;
      shooter.burstTimer = BURST_GAP;
    }
  } else {
    shooter.fireTimer -= dt;
    if (shooter.fireTimer <= 0 && fire()) {
      shooter.burstQueue = burst - 1;
      shooter.burstTimer = BURST_GAP;
      shooter.fireTimer = 1 / (fireRate * world.difficulty.fireRate);
    }
  }
}

function canAttackFrom(bounds: World['bounds'], x: number, z: number): boolean {
  return x >= bounds.minX && x <= bounds.maxX && z >= bounds.minZ && z <= bounds.maxZ;
}

export function stepEnemies(world: World, dt: number): void {
  const b = world.bounds;
  for (const e of world.enemies) {
    if (e.dead) continue;
    const attachedToBoss = e.bossParentId !== undefined;
    e.flash = Math.max(0, e.flash - dt);
    e.hpBar = Math.max(0, e.hpBar - dt);
    if (attachedToBoss && bossModuleProtected(world, e)) {
      e.armor = 1;
      holdBossModule(e);
      continue;
    }
    e.armor = attachedToBoss ? 0 : Math.max(0, e.armor - dt);
    rechargeShield(e, dt);
    // Venom Rounds: poison ticks in chunks so kills/loot stay routable.
    if (e.poisonT > 0) {
      e.poisonT -= dt;
      e.poisonTick += dt;
      while (e.poisonTick >= POISON_TICK) {
        e.poisonTick -= POISON_TICK;
        const dealt = damageEnemyPart(world, e, e.poisonDps * POISON_TICK);
        if (dealt > 0) {
          world.events.push({
            t: 'hit',
            x: e.x,
            z: e.z,
            color: POISON_COLOR,
            target: 'enemy',
            dealt,
          });
        }
      }
    }
    // Incinerating rockets: burn ticks in chunks like poison.
    if (e.burnT > 0) {
      // Only accrue time that remains on the effect. The epsilon makes the
      // exact 30th/60th/90th fixed steps land despite float representation.
      e.burnTick += Math.min(dt, e.burnT);
      e.burnT = Math.max(0, e.burnT - dt);
      if (e.burnT <= TIMER_EPSILON) e.burnT = 0;
      while (e.burnTick + TIMER_EPSILON >= BURN_TICK) {
        e.burnTick = Math.max(0, e.burnTick - BURN_TICK);
        const dealt = damageEnemyPart(world, e, e.burnDps * BURN_TICK);
        if (dealt > 0) {
          world.events.push({
            t: 'hit',
            x: e.x,
            z: e.z,
            color: '#ffa502',
            target: 'enemy',
            dealt,
          });
        }
      }
    }
    if (e.hp <= 0) continue;
    // Movement: cryo freeze holds it — pattern clock and all — dead
    // engines slow the mob, a dead radar makes it wander erratically.
    const frozen = e.freezeT > 0;
    if (frozen) {
      e.freezeT -= dt;
      // While frozen, the target sheds frost puffs.
      e.frostTick -= dt;
      if (e.frostTick <= 0) {
        e.frostTick += FROST_TICK;
        world.events.push({ t: 'freeze', x: e.x, z: e.z });
      }
    }
    if (e.def.id === 'pincer') {
      if (!frozen) stepPincer(world, e, dt);
      continue;
    }
    if (!frozen) {
      e.t += dt;
      if (
        !attachedToBoss &&
        movePatterned(e, e.def.pattern, mobSpeed(e) * world.difficulty.speed, dt, world)
      ) {
        e.dead = true;
        continue;
      }
      if (e.segments.some((s) => s.def.role === 'radar' && s.dead)) {
        e.x += world.rng.range(-1, 1) * ERRATIC_JITTER * dt;
        e.z += world.rng.range(-1, 1) * ERRATIC_JITTER * dt;
      }
    }
    const onField = canAttackFrom(b, e.x, e.z);
    if (!onField && e.laserPhase !== 0) {
      // Re-entry always requires a fresh warning before the corridor can hurt.
      e.laserPhase = 0;
      e.laserT = 0;
      e.laserTick = 0;
      e.fireTimer = 1 / (e.def.fireRate ?? 0.35);
    }
    if (e.freezeT > 0) {
      // Frozen: no movement (above) and no firing, segmented or not.
      if (e.z > b.maxZ + 6) e.dead = true;
      continue;
    }
    // Repair drones tether to the nearest damaged neighbour and heal it.
    if (e.def.repair) {
      let best: EnemyEntity | null = null;
      let bestD = e.def.repair.range ** 2;
      for (const other of world.enemies) {
        if (other === e || other.dead || other.hp >= other.maxHp) continue;
        const d = (other.x - e.x) ** 2 + (other.z - e.z) ** 2;
        if (d < bestD) {
          bestD = d;
          best = other;
        }
      }
      if (best) best.hp = Math.min(best.maxHp, best.hp + e.def.repair.rate * dt);
    }
    stepSegments(world, e, dt);

    // Segmented mobs shoot from their gun pieces, not a body gun.
    if (e.segments.length > 0) {
      if (!attachedToBoss && e.z > b.maxZ + 6) e.dead = true; // escaped past the player
      continue;
    }

    if (e.def.spiral && e.def.weapon && e.def.fireRate) {
      // Pinwheel: a rotating ring of slow orbs — rhythmic dodging corridors.
      const weapon = content.weapons.get(e.def.weapon);
      e.spiralAngle += e.def.spiral.spin * dt;
      e.spiralTimer -= dt;
      if (weapon && e.spiralTimer <= 0 && onField) {
        spawnRing(world, e.x, e.z, e.def.spiral.arms, e.spiralAngle, weapon, 'enemy');
        e.spiralTimer = 1 / (e.def.fireRate * world.difficulty.fireRate);
      }
    } else if (e.def.laser && e.def.weapon) {
      // Telegraphed beams and rail slugs share a vertical warning corridor.
      const weapon = content.weapons.get(e.def.weapon);
      const fireDelay = 1 / ((e.def.fireRate ?? 0.35) * world.difficulty.fireRate);
      if (e.laserPhase === 0) {
        e.fireTimer -= dt;
        if (weapon && onField && e.fireTimer <= 0) {
          e.laserPhase = 1;
          e.laserT = e.def.laser.warn;
        }
      } else if (e.laserPhase === 1) {
        e.laserT -= dt;
        if (e.laserT <= 0) {
          if (weapon?.family === 'railgun') {
            // Rail sentries use the same readable vertical warning corridor,
            // but release one physical slug instead of a sustained beam.
            if (onField) {
              spawnVolley(world, {
                x: e.x,
                z: e.z,
                angle: Math.PI / 2,
                weapon,
                owner: 'enemy',
              });
            }
            e.laserPhase = 0;
            e.fireTimer = fireDelay;
          } else {
            e.laserPhase = 2;
            e.laserT = e.def.laser.beam;
            e.laserTick = 0;
          }
        }
      } else {
        e.laserT -= dt;
        if (weapon?.kind === 'beam') {
          e.laserTick += dt;
          const half = weapon.size + 0.3;
          while (e.laserTick >= 0.1) {
            e.laserTick -= 0.1;
            interceptBeamOrdnance(world, 'enemy', e.x, e.z - 1, b.maxZ + 2, half);
            for (const p of world.players) {
              if (!p.alive || p.invuln > 0) continue;
              if (
                Math.abs(p.x - e.x) <= half + p.ship.radius &&
                p.z > e.z - 1 &&
                p.z < b.maxZ + 2
              ) {
                hurtPlayer(world, p, weapon.damage * (weapon.fireRate ?? 10) * 0.1, weapon);
              }
            }
          }
        }
        if (e.laserT <= 0) {
          e.laserPhase = 0;
          e.fireTimer = fireDelay;
        }
      }
    } else if (e.def.weapon && e.def.fireRate) {
      stepBurst(
        world,
        e,
        dt,
        e.def.burst,
        e.def.fireRate,
        () => fireEnemyVolley(world, e),
        onField,
      );
    }
    if (!attachedToBoss && e.z > b.maxZ + 6) e.dead = true; // escaped past the player
  }
}

/** Mob speed: every destroyed engine piece drags it down. */
function mobSpeed(e: EnemyEntity): number {
  let speed = e.def.speed;
  const deadEngines = e.segments.filter((s) => s.def.role === 'engine' && s.dead).length;
  for (let i = 0; i < deadEngines; i++) speed *= ENGINE_SLOW;
  return speed;
}

/**
 * Segments trail the head along its facing; gun pieces loose volleys at
 * the nearest player on their own cadence. The mob-death check lives in
 * damageSegment (the only way a piece dies).
 */
function stepSegments(world: World, e: EnemyEntity, dt: number): void {
  if (e.segments.length === 0) return;
  const dirX = Math.cos(e.aimAngle);
  const dirZ = Math.sin(e.aimAngle);
  for (const s of e.segments) {
    s.flash = Math.max(0, s.flash - dt);
    s.hpBar = Math.max(0, s.hpBar - dt);
    if (s.dead) continue;
    s.x = e.x - dirX * s.dist;
    s.z = e.z - dirZ * s.dist;
    if (s.def.role === 'gun' && s.def.weapon && s.def.fireRate) {
      s.fireTimer -= dt;
      if (s.fireTimer <= 0 && canAttackFrom(world.bounds, s.x, s.z)) {
        const weapon = content.weapons.get(s.def.weapon);
        // Cloaked: the pod keeps its volley loaded instead of firing wide.
        if (weapon && fireAimedVolley(world, s.x, s.z, 0, weapon, true)) {
          s.fireTimer = 1 / (s.def.fireRate * world.difficulty.fireRate);
        }
      }
    }
  }
}

/** Kill-chain window: ticks down; an expired chain resets to zero. */
export function stepCombo(world: World, dt: number): void {
  if (world.run.comboT <= 0) return;
  world.run.comboT = Math.max(0, world.run.comboT - dt);
  if (world.run.comboT === 0) world.run.comboCount = 0;
}

export function stepBoss(world: World, dt: number): void {
  const boss = world.boss;
  if (!boss || boss.dead) return;
  // A frozen boss stays active but slows its pattern clock and firing
  // cadence instead of stopping outright.
  const cryoSlow = boss.freezeT > 0;
  if (boss.freezeT > 0) boss.freezeT = Math.max(0, boss.freezeT - dt);
  const bossDt = cryoSlow ? dt * BOSS_SLOW_MULT : dt;
  boss.t += bossDt;
  boss.flash = Math.max(0, boss.flash - dt);
  boss.armor = Math.max(0, boss.armor - bossDt);
  rechargeShield(boss, dt);

  // Resolve phase transitions before movement and firing so this tick uses
  // one consistent phase for both.
  const frac = boss.hp / boss.maxHp;
  const previousPhase = boss.phaseIndex;
  while (boss.phaseIndex + 1 < boss.def.phases.length) {
    const next = boss.def.phases[boss.phaseIndex + 1];
    if (!next || frac > next.at) break;
    boss.phaseIndex++;
  }
  if (boss.phaseIndex !== previousPhase) {
    boss.transitionFromX = boss.x;
    boss.transitionFromZ = boss.z;
    boss.phaseT = 0;
    boss.burstQueue = 0;
    boss.burstTimer = 0;
    boss.fireTimer = 0.5; // a fresh windup begins after the reposition
    boss.armor = PHASE_INVULN; // brief ricochet-only window while the phase settles
    world.events.push({ t: 'bossPhase', index: boss.phaseIndex, x: boss.x, z: boss.z });
    world.hitStop = Math.max(world.hitStop, 0.22);
  } else {
    boss.phaseT += bossDt;
  }
  const phase = boss.def.phases[boss.phaseIndex];
  if (!phase) return;

  moveBoss(boss, phase.pattern);
  if (bossIsTransitioning(boss) || boss.armor > 0) return;
  const weapon = content.weapons.get(phase.weapon);
  if (!weapon) return;
  stepBurst(world, boss, bossDt, phase.burst, phase.fireRate, () =>
    fireBossVolley(world, boss, phase, weapon),
  );
}

/** Returns false when an aimed phase is held (everyone cloaked). */
function fireBossVolley(world: World, boss: BossEntity, phase: BossPhase, weapon: Weapon): boolean {
  if (!fireAimedVolley(world, boss.x, boss.z, boss.aimAngle, weapon, phase.aimed)) return false;
  if (phase.ring > 0) {
    boss.ringOffset += 0.35;
    spawnRing(world, boss.x, boss.z, phase.ring, boss.ringOffset, weapon, 'enemy');
  }
  return true;
}
