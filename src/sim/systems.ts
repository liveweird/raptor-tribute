/**
 * Actor systems: player control, enemy behaviour, boss phases.
 * Positional movement lives in movement.ts; damage lives in combat.ts.
 */
import { clamp, damp } from '../core/math';
import { content } from '../content/registry';
import { damageBoss, damageEnemyPart, damageProp, hurtPlayer } from './combat';
import { moveBoss, movePatterned, nearestPlayerAngle } from './movement';
import { rechargeShield } from './shields';
import { spawnRing, spawnVolley } from './weapons';
import type { BossPhase, Weapon } from '../content/schemas';
import type { BossEntity, EnemyEntity, InputState, PlayerEntity, World } from './world';
import {
  ALT_COOLDOWN,
  ALT_DURATION,
  ALT_BEAM_WIDEN,
  ALT_FIRE_RATE,
  BOSS_SLOW_MULT,
  BOSS_SLOW_RULES_VERSION,
  BOMB_BOSS_DAMAGE,
  BOMB_CD,
  BOMB_DAMAGE,
  COMPANION_RATE,
  ENGINE_SLOW,
  ERRATIC_JITTER,
  FROST_TICK,
  PHASE_INVULN,
  POISON_TICK,
  SPEED_MULT,
  WEAPON_FIX_RULES_VERSION,
} from './world';

/** Poison tick colour (Venom Rounds draft). */
const POISON_COLOR = '#7cfc00';

/** Damping responsiveness for player movement — high = razor snappy. */
const PLAYER_K = 16;
const BURST_GAP = 0.13;
/** Beam damage chunks land this often (seconds) — keeps events sane. */
const BEAM_TICK = 0.1;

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
    let ix = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
    let iz = (inp.down ? 1 : 0) - (inp.up ? 1 : 0);
    const len = Math.hypot(ix, iz);
    if (len > 0) {
      ix /= len;
      iz /= len;
    }

    p.vx = damp(p.vx, ix * p.stats.speed * (p.speedT > 0 ? SPEED_MULT : 1), PLAYER_K, dt);
    p.vz = damp(p.vz, iz * p.stats.speed * (p.speedT > 0 ? SPEED_MULT : 1), PLAYER_K, dt);
    const r = p.ship.radius;
    p.x = clamp(p.x + p.vx * dt, b.minX + r, b.maxX - r);
    p.z = clamp(p.z + p.vz * dt, b.minZ + 2, b.maxZ - r);
    p.bank = damp(p.bank, ix * 0.45, 10, dt);
    p.invuln = Math.max(0, p.invuln - dt);
    p.flash = Math.max(0, p.flash - dt);
    p.shieldT = Math.max(0, p.shieldT - dt);
    p.speedT = Math.max(0, p.speedT - dt);
    p.rayT = Math.max(0, p.rayT - dt);
    p.cloakT = Math.max(0, p.cloakT - dt);
    p.bombCd = Math.max(0, p.bombCd - dt);

    // Beam lockouts tick even while a corridor is not cutting. Older replay
    // snapshots may not have these records yet; initialize them in place.
    p.beamEnergy ??= {};
    p.beamCooldowns ??= {};
    for (const weapon of content.weapons.values()) {
      if (weapon.kind !== 'beam') continue;
      p.beamEnergy[weapon.id] ??= weapon.energy;
      p.beamCooldowns[weapon.id] = Math.max(0, (p.beamCooldowns[weapon.id] ?? 0) - dt);
    }

    // Power key (edge-triggered per seat): looses the highest-priority
    // charge the ship carries — field → bomb → cloak → ray.
    if (inp.power && !p.powerHeld) activatePowerUp(world, p);
    p.powerHeld = inp.power;

    // Alt fire: hold the alt key to overrun every gun at once. The tank
    // drains while engaged; spending it all forces a cooldown, and when
    // the cooldown ends the tank refills in full.
    if (p.altCd > 0) {
      p.altCd = Math.max(0, p.altCd - dt);
      if (p.altCd === 0) p.altCharge = ALT_DURATION;
    }
    p.altActive = inp.alt && p.altCd <= 0 && p.altCharge > 0;
    if (p.altActive) {
      p.altCharge = Math.max(0, p.altCharge - dt);
      if (p.altCharge === 0) p.altCd = ALT_COOLDOWN;
    }

    // Guns: autofire — cooldowns are the only gate, no trigger needed.
    // Beams use their own energy and lockout state instead of projectile
    // cooldowns. Alt fire overruns every gun in its own flavour.
    p.beam = null;
    const activeBeams = new Set<string>();
    for (const wid of p.weapons) {
      const weapon = content.weapons.get(wid);
      if (!weapon) continue;
      const alt = p.altActive ? weapon.alt : undefined;
      const altRate = alt?.rate ?? (p.altActive ? ALT_FIRE_RATE : 1);
      if (weapon.kind === 'beam') {
        const widthMult = alt?.size ?? (p.altActive ? ALT_BEAM_WIDEN : 1);
        const halfWidth = weapon.size * widthMult;
        if (stepBeam(world, p, weapon, dt, halfWidth)) {
          activeBeams.add(wid);
          p.beam ??= { color: weapon.color, halfWidth };
        }
        continue;
      }
      p.cooldowns[wid] = Math.max(0, (p.cooldowns[wid] ?? 0) - dt);
      if (p.cooldowns[wid] > 0 || weapon.fireRate == null) continue;
      spawnVolley(world, {
        x: p.x,
        z: p.z - 0.6,
        angle: -Math.PI / 2, // up-field
        weapon,
        owner: 'player',
        shooterId: p.id,
        damageMult: p.stats.damageMult,
        rangeMult: p.stats.rangeMult,
        // Piercing Rounds draft: target penetration and shield piercing are
        // separate systems, but share the same tiered upgrade.
        pierceLeft: wid === 'vulcan' ? p.stats.vulcanPierce : undefined,
        shieldPierce: p.stats.shieldPierce,
        // Alt-fire overrun: the gun's own pattern, or nothing.
        countMult: alt?.count,
        spreadAdd: alt?.spread,
        sizeMult: alt?.size,
      });
      p.cooldowns[wid] = 1 / (weapon.fireRate * p.stats.fireRateMult * altRate);
    }

    // Prism Lance power-up: a temporary sustained corridor while it burns.
    // Do not drain or damage twice when the same beam is already equipped.
    if (p.rayT > 0) {
      const ray = content.weapons.get('ray');
      if (
        ray &&
        (world.rulesVersion === 0 || !activeBeams.has(ray.id)) &&
        stepBeam(world, p, ray, dt, ray.size)
      ) {
        activeBeams.add(ray.id);
        p.beam ??= { color: ray.color, halfWidth: ray.size };
      }
    }

    // Energy recharges only while a beam is not cutting. This also refills
    // beams carried by a seat but not currently equipped.
    if (world.rulesVersion > 0) {
      for (const weapon of content.weapons.values()) {
        if (weapon.kind !== 'beam' || activeBeams.has(weapon.id) || weapon.energy <= 0) continue;
        const current = p.beamEnergy[weapon.id] ?? weapon.energy;
        p.beamEnergy[weapon.id] = Math.min(weapon.energy, current + weapon.energyRegen * dt);
      }
      if (activeBeams.size === 0) p.beamTick = 0;
    }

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

    // Aegis pool: regen resumes after a quiet period.
    if (p.stats.shieldMax > 0) {
      p.shieldDelay = Math.max(0, p.shieldDelay - dt);
      if (p.shieldDelay <= 0 && p.shield < p.stats.shieldMax) {
        p.shield = Math.min(p.stats.shieldMax, p.shield + p.stats.shieldRegen * dt);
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
      if (prop.def.ramDamage > 0) {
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
  halfWidth = weapon.size,
): boolean {
  const legacy = world.rulesVersion === 0;
  if (!legacy && (p.beamCooldowns[weapon.id] ?? 0) > 0) return false;
  if (!legacy) {
    const energy = p.beamEnergy[weapon.id] ?? weapon.energy;
    if (weapon.energy > 0 && energy <= 0) {
      p.beamCooldowns[weapon.id] = weapon.cooldown;
      return false;
    }
    if (weapon.energy > 0) {
      p.beamEnergy[weapon.id] = Math.max(0, energy - weapon.energyDrain * dt);
      if (p.beamEnergy[weapon.id] === 0) p.beamCooldowns[weapon.id] = weapon.cooldown;
    }
  }

  p.beamTick += dt;
  if (p.beamTick < BEAM_TICK) return true;
  p.beamTick -= BEAM_TICK;
  // Projectile damage upgrades also scale sustained beams in the corrected
  // ruleset; older traces keep their original unscaled damage chunks.
  const damageMult = world.rulesVersion >= WEAPON_FIX_RULES_VERSION ? p.stats.damageMult : 1;
  const chunk = weapon.damage * BEAM_TICK * damageMult;
  const shieldPierce = legacy ? 0 : weapon.shieldPierce + p.stats.shieldPierce;
  const half = legacy ? weapon.size : halfWidth;
  for (const e of world.enemies) {
    if (e.dead || e.z > p.z) continue; // the beam only cuts up-field
    if (Math.abs(e.x - p.x) > half + e.def.radius) continue;
    const dealt = damageEnemyPart(world, e, chunk, shieldPierce);
    world.events.push({ t: 'hit', x: e.x, z: e.z, color: weapon.color, target: 'enemy', dealt });
  }
  const boss = world.boss;
  if (boss && !boss.dead && boss.z <= p.z && Math.abs(boss.x - p.x) <= half + boss.def.radius) {
    const dealt = damageBoss(world, boss, chunk, shieldPierce);
    world.events.push({
      t: 'hit',
      x: boss.x,
      z: boss.z,
      color: weapon.color,
      target: 'boss',
      dealt,
    });
  }
  return true;
}

/**
 * Power key: spend the highest-priority charge the ship carries (registry
 * order: field → bomb → cloak → ray). A bomb on cooldown is skipped, not
 * wasted — the next charge gets the press.
 */
export function activatePowerUp(world: World, p: PlayerEntity): boolean {
  for (const pu of content.allPowerUps) {
    const carried = p.powerups[pu.id] ?? 0;
    if (carried <= 0) continue;
    if (pu.id === 'bomb' && p.bombCd > 0) continue;
    p.powerups[pu.id] = carried - 1;
    if (pu.id === 'bomb') {
      detonateBomb(world, p);
    } else {
      if (pu.id === 'ray') p.rayT = pu.duration;
      else if (pu.id === 'field') p.shieldT = pu.duration;
      else if (pu.id === 'cloak') p.cloakT = pu.duration;
      world.events.push({ t: 'powerUp', x: p.x, z: p.z, powerUpId: pu.id });
    }
    return true;
  }
  return false;
}

/** Detonate a carried bomb: heavy damage everywhere, enemy fire swept.
 *  The charge itself is spent by activatePowerUp. */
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
 * Burst cadence: a queued burst fires on `BURST_GAP`; a fresh cycle waits
 * for `fireTimer` (and `ready`, e.g. on-screen) then queues `burst - 1`
 * follow-ups. A held volley leaves every timer untouched.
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
  if (shooter.burstQueue > 0) {
    shooter.burstTimer -= dt;
    if (shooter.burstTimer <= 0 && fire()) {
      shooter.burstQueue--;
      shooter.burstTimer = BURST_GAP;
    }
  } else {
    shooter.fireTimer -= dt;
    if (shooter.fireTimer <= 0 && ready && fire()) {
      shooter.burstQueue = burst - 1;
      shooter.burstTimer = BURST_GAP;
      shooter.fireTimer = 1 / (fireRate * world.difficulty.fireRate);
    }
  }
}

export function stepEnemies(world: World, dt: number): void {
  const b = world.bounds;
  for (const e of world.enemies) {
    if (e.dead) continue;
    e.flash = Math.max(0, e.flash - dt);
    e.armor = Math.max(0, e.armor - dt);
    e.hpBar = Math.max(0, e.hpBar - dt);
    if (world.rulesVersion > 0) rechargeShield(e, dt);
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
    // Movement: cryo freeze holds it — pattern clock and all — dead
    // engines slow the mob, a dead radar makes it wander erratically.
    if (e.freezeT > 0) {
      e.freezeT -= dt;
      // While frozen, the target sheds frost puffs.
      e.frostTick -= dt;
      if (e.frostTick <= 0) {
        e.frostTick += FROST_TICK;
        world.events.push({ t: 'freeze', x: e.x, z: e.z });
      }
    } else {
      e.t += dt;
      movePatterned(e, e.def.pattern, mobSpeed(e) * world.difficulty.speed, dt, world);
      if (e.segments.some((s) => s.def.role === 'radar' && s.dead)) {
        e.x += world.rng.range(-1, 1) * ERRATIC_JITTER * dt;
        e.z += world.rng.range(-1, 1) * ERRATIC_JITTER * dt;
      }
    }
    stepSegments(world, e, dt);

    // Segmented mobs shoot from their gun pieces, not a body gun.
    if (e.segments.length > 0) {
      if (e.z > b.maxZ + 6) e.dead = true; // escaped past the player
      continue;
    }

    if (e.def.weapon && e.def.fireRate) {
      stepBurst(
        world,
        e,
        dt,
        e.def.burst,
        e.def.fireRate,
        () => fireEnemyVolley(world, e),
        e.z > b.minZ - 1 && e.z < b.maxZ,
      );
    }
    if (e.z > b.maxZ + 6) e.dead = true; // escaped past the player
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
      if (s.fireTimer <= 0) {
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
  // Rules 0–4 preserve the old full-stop boss freeze. Rules 5+ keep the
  // boss active but slow its pattern clock and firing cadence.
  const cryoSlow = world.rulesVersion >= BOSS_SLOW_RULES_VERSION && boss.freezeT > 0;
  const frozen = boss.freezeT > 0 && !cryoSlow;
  if (boss.freezeT > 0) boss.freezeT = Math.max(0, boss.freezeT - dt);
  const bossDt = cryoSlow ? dt * BOSS_SLOW_MULT : dt;
  boss.t += bossDt;
  boss.flash = Math.max(0, boss.flash - dt);
  boss.armor = Math.max(0, boss.armor - dt);
  if (world.rulesVersion > 0) rechargeShield(boss, dt);

  // Resolve phase transitions before movement and firing so this tick uses
  // one consistent phase for both.
  const frac = boss.hp / boss.maxHp;
  while (boss.phaseIndex + 1 < boss.def.phases.length) {
    const next = boss.def.phases[boss.phaseIndex + 1];
    if (!next || frac > next.at) break;
    boss.phaseIndex++;
    boss.burstQueue = 0;
    boss.fireTimer = Math.min(boss.fireTimer, 0.5); // breathing room between phases
    boss.armor = PHASE_INVULN; // brief ricochet-only window while the phase settles
    world.events.push({ t: 'bossPhase', index: boss.phaseIndex, x: boss.x, z: boss.z });
    world.hitStop = Math.max(world.hitStop, 0.22);
  }
  const phase = boss.def.phases[boss.phaseIndex];
  if (!phase) return;

  if (!frozen) moveBoss(boss, phase.pattern);

  // Guns: bursts + optional radial rings. A frozen boss holds its fire;
  // a Cryo-slowed boss keeps firing at the reduced cadence.
  if (frozen) return;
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
