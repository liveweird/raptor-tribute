/**
 * Mission director: owns the wave schedule, prop seeding, boss trigger
 * and per-mission field setup. The only module that spawns content.
 */
import { clamp } from '../core/math';
import { content } from '../content/registry';
import type { Biome, Enemy, Mission, Prop, Wave } from '../content/schemas';
import type { EnemyEntity, World } from './world';
import {
  ALT_DURATION,
  FROST_TICK,
  MAX_ENEMIES,
  MAX_PROPS,
  PROP_DRIFT,
  SEGMENT_ROLE_COLOR,
  SEGMENT_SPACING,
} from './world';

export interface DirectorState {
  phase: 'waves' | 'boss' | 'done';
  waveIndex: number;
  /** Seconds since the current mission started. */
  clock: number;
  /** Grace period after the field clears before the boss arrives. */
  bossCountdown: number;
}

export function currentMission(world: World): Mission {
  const missions = [...content.missions.values()];
  // Content validation guarantees at least one mission.
  return missions[world.run.missionIndex % missions.length]!;
}

/** Enemy toughness scales with the sector loop counter. */
export const hpScale = (world: World): number => 1 + 0.4 * (world.run.sector - 1);

export function spawnEnemy(world: World, def: Enemy, x: number, z: number, scale = 1): EnemyEntity {
  // Difficulty toughens or softens every hull, mobs included; challenge
  // modes layer their own multiplier on top.
  const hp = Math.round(def.hull * scale * world.difficulty.hp * world.challenge.enemyHp);
  const shieldScale = scale * world.difficulty.hp * world.challenge.enemyHp;
  const maxShield = Math.round(def.shield * shieldScale);
  const shieldRegen = def.shieldRegen * shieldScale;
  const segments = def.segments.map((seg, i) => {
    const segHp = Math.round(seg.hull * scale * world.difficulty.hp * world.challenge.enemyHp);
    return {
      id: world.nextId++,
      def: seg,
      color: SEGMENT_ROLE_COLOR[seg.role],
      hp: segHp,
      maxHp: segHp,
      dist: (i + 1) * SEGMENT_SPACING,
      x,
      z,
      flash: 0,
      hpBar: 0,
      fireTimer: world.rng.range(0.3, 1), // desync segment volleys
      dead: false,
    };
  });
  const e: EnemyEntity = {
    id: world.nextId++,
    def,
    x,
    z,
    baseX: x,
    baseZ: z,
    t: 0,
    // Segmented mobs: the aggregate hull is the sum of the pieces.
    hp: segments.length > 0 ? segments.reduce((n, s) => n + s.maxHp, 0) : hp,
    maxHp: segments.length > 0 ? segments.reduce((n, s) => n + s.maxHp, 0) : hp,
    shield: maxShield,
    maxShield,
    shieldRegen,
    shieldDelay: 0,
    fireTimer: world.rng.range(0.4, 1.2), // desync volleys
    burstQueue: 0,
    burstTimer: 0,
    flash: 0,
    aimAngle: Math.PI / 2,
    spline: null,
    charging: false,
    cvx: 0,
    cvz: 0,
    armor: def.armor,
    hpBar: 0,
    poisonDps: 0,
    poisonT: 0,
    poisonTick: 0,
    burnDps: 0,
    burnT: 0,
    burnTick: 0,
    freezeT: 0,
    frostTick: FROST_TICK,
    spiralAngle: 0,
    spiralTimer: 0.6,
    laserPhase: 0,
    laserT: 0,
    laserTick: 0,
    segments,
    dead: false,
  };
  world.enemies.push(e);
  return e;
}

/**
 * Release hangar bays only after combat has finished iterating enemies.
 * Launches are deterministic: fixed formation offsets, normal spawn RNG,
 * and the same on-screen cap as director waves.
 */
export function releasePendingLaunches(world: World): void {
  const launches = world.pendingLaunches.splice(0);
  if (world.over !== 'none') return;
  const b = world.bounds;
  const cap = Math.round(MAX_ENEMIES * world.difficulty.spawns);
  // Match cullWorld's projected array size before calculating capacity. In
  // particular, a dead hangar still occupies an array slot until this pass;
  // counting only living enemies could overflow direct callers before cull.
  let alive = 0;
  for (const enemy of world.enemies) {
    if (!enemy.dead) world.enemies[alive++] = enemy;
  }
  world.enemies.length = alive;
  for (const launch of launches) {
    const def = content.enemies.get(launch.enemy);
    // Never chain a hangar into another hangar; launched contacts are fighters.
    if (!def || def.segments.some((segment) => segment.role === 'hangar')) continue;
    const count = Math.max(0, Math.min(Math.floor(launch.count), cap - alive));
    for (let i = 0; i < count; i++) {
      const offset = (i - (count - 1) / 2) * 1.4;
      const x = clamp(launch.x + offset, b.minX + 1.5, b.maxX - 1.5);
      const z = launch.z - 1 - Math.abs(offset) * 0.25;
      spawnEnemy(world, def, x, z, hpScale(world));
      alive++;
    }
  }
}

function spawnWave(world: World, wave: Wave, scale: number): void {
  const b = world.bounds;
  const width = b.maxX - b.minX;
  // On-screen ceiling: the difficulty's spawn knob scales it too.
  const cap = Math.round(MAX_ENEMIES * world.difficulty.spawns);
  for (const s of wave.spawns) {
    const def = content.enemies.get(s.enemy);
    if (!def) continue; // registry-validated; belt and braces
    const slots = cap - world.enemies.length;
    if (slots <= 0) break; // the field is full
    if (def.id === 'pincer') {
      // The mirrored run depends on two aligned fighters. Add difficulty
      // pressure through their speed and damage rather than a lone wing.
      if (slots >= 2) {
        const center = (b.minX + b.maxX) / 2;
        const offset = (width - 4) / 4;
        spawnEnemy(world, def, center - offset, b.minZ - 2, scale);
        spawnEnemy(world, def, center + offset, b.minZ - 2, scale);
      }
      continue;
    }
    // Difficulty thickens or thins the wave.
    const count = Math.min(Math.max(1, Math.round(s.count * world.difficulty.spawns)), slots);
    for (let i = 0; i < count; i++) {
      let x: number;
      switch (s.formation) {
        case 'line':
          x = b.minX + 2 + ((i + 0.5) / count) * (width - 4);
          break;
        case 'vee':
          x = clamp((i - (count - 1) / 2) * 2.4, b.minX + 1.5, b.maxX - 1.5);
          break;
        default:
          x = world.rng.range(b.minX + 1.5, b.maxX - 1.5);
      }
      const z = b.minZ - 2 - i * 1.4; // staggered entry off the top edge
      spawnEnemy(world, def, x, z, scale);
    }
  }
}

export function spawnBoss(world: World): void {
  const mission = currentMission(world);
  const def = content.bosses.get(mission.boss);
  if (!def) return;
  const scale = hpScale(world) * world.difficulty.hp * mission.bossDurability;
  const hp = Math.round(def.hull * scale);
  const maxShield = Math.round(def.shield * scale);
  const shieldRegen = def.shieldRegen * scale;
  const z = world.bounds.minZ + 6;
  world.boss = {
    id: world.nextId++,
    def,
    x: 0,
    z,
    baseX: 0,
    baseZ: z,
    t: 0,
    phaseT: 0,
    transitionFromX: 0,
    transitionFromZ: z,
    hp,
    maxHp: hp,
    shield: maxShield,
    maxShield,
    shieldRegen,
    shieldDelay: 0,
    phaseIndex: 0,
    // Held during the entrance blend; then grants a readable half-second
    // before the first volley.
    fireTimer: 0.55,
    burstQueue: 0,
    burstTimer: 0,
    flash: 0,
    freezeT: 0,
    aimAngle: Math.PI / 2,
    spline: null,
    ringOffset: 0,
    armor: 0,
    dead: false,
  };
  const boss = world.boss;
  // spawnEnemy applies difficulty and challenge scaling itself. Remove those
  // factors from the supplied scale so hardpoints match the core's authored
  // mission/sector durability instead of multiplying difficulty twice.
  const moduleScale = scale / (world.difficulty.hp * world.challenge.enemyHp);
  for (const attachment of def.modules) {
    const moduleDef = content.enemies.get(attachment.enemy);
    if (!moduleDef) continue;
    const [offsetX, offsetZ] = attachment.offset;
    const module = spawnEnemy(world, moduleDef, boss.x + offsetX, boss.z + offsetZ, moduleScale);
    module.bossParentId = boss.id;
    module.bossOffsetX = offsetX;
    module.bossOffsetZ = offsetZ;
    // The core entrance protects each hardpoint and resets its warning cycle.
    module.armor = 1;
    module.fireTimer = 0.9;
  }
  // index 0 doubles as the entrance cue for the presentation layer.
  world.events.push({ t: 'bossPhase', index: 0, x: 0, z });
}

/** Place one prop piece at a random, uncrowded spot inside the field. */
function spawnProp(world: World, def: Prop, z?: number): boolean {
  const inset = def.radius + 0.6;
  for (let attempt = 0; attempt < 8; attempt++) {
    const x = world.rng.range(world.bounds.minX + inset, world.bounds.maxX - inset);
    const pz = z ?? world.rng.range(world.bounds.minZ + 4, world.bounds.maxZ - 9);
    const crowded = world.props.some(
      (p) => !p.dead && (p.x - x) ** 2 + (p.z - pz) ** 2 < (p.def.radius + inset) ** 2,
    );
    if (crowded) continue;
    world.props.push({
      id: world.nextId++,
      def,
      x,
      z: pz,
      hp: def.hull,
      maxHp: def.hull,
      flash: 0,
      hpBar: 0,
      dead: false,
    });
    return true;
  }
  return false;
}

/** Scatter destructible cover according to the biome's prop mix. */
function seedProps(world: World, biome: Biome): void {
  const depth = world.bounds.maxZ - world.bounds.minZ;
  const cap = Math.round(MAX_PROPS * world.difficulty.spawns);
  for (const entry of biome.props) {
    const def = content.props.get(entry.prop);
    if (!def) continue;
    const count = Math.round(entry.density * depth);
    for (let i = 0; i < count && world.props.length < cap; i++) {
      spawnProp(world, def);
    }
  }
}

function driftProp(p: World['props'][number], world: World, dt: number): void {
  const drift = p.def.drift;
  const { x, z } = p;
  p.z += PROP_DRIFT * (drift?.speed ?? 1) * dt;
  if (drift) {
    const phase = p.id * 2.4;
    const tempo = 0.53 + (p.id % 5) * 0.09;
    const t = world.time * tempo + phase;
    const offset = drift.sway * (Math.sin(t) - Math.sin(t - dt * tempo));
    p.x = clamp(p.x + offset, world.bounds.minX + p.def.radius, world.bounds.maxX - p.def.radius);
  }
  // Process in spawn order so fast debris can slide laterally past slower pieces
  // or match their pace without creating hidden, overlapping hitboxes.
  const blocked = () =>
    world.props.some(
      (other) =>
        p !== other &&
        !other.dead &&
        (other.x - p.x) ** 2 + (other.z - p.z) ** 2 < (other.def.radius + p.def.radius) ** 2,
    );
  if (blocked()) {
    p.z = z;
    if (blocked()) p.x = x;
  }
}

/**
 * Cover drifts slowly down-field and is replenished from the top edge, so
 * the field keeps its cover density for the whole sortie.
 */
export function stepProps(world: World, dt: number): void {
  const b = world.bounds;
  for (const p of world.props) {
    if (p.dead) continue;
    driftProp(p, world, dt);
    p.flash = Math.max(0, p.flash - dt);
    p.hpBar = Math.max(0, p.hpBar - dt);
    if (p.z > b.maxZ + 4) p.dead = true;
  }
  const biome = content.biomes.get(currentMission(world).biome);
  if (!biome) return;
  // Keep the biome's mix proportional while topping up (max 2 per tick),
  // never past the difficulty-scaled on-screen ceiling.
  const depth = b.maxZ - b.minZ;
  const cap = Math.round(MAX_PROPS * world.difficulty.spawns);
  let alive = 0;
  for (const p of world.props) if (!p.dead) alive++;
  let replenished = 0;
  for (const entry of biome.props) {
    const def = content.props.get(entry.prop);
    if (!def) continue;
    const want = Math.round(entry.density * depth);
    const have = world.props.filter((p) => !p.dead && p.def.id === def.id).length;
    for (let i = have; i < want && replenished < 2 && alive < cap; i++) {
      if (!spawnProp(world, def, b.minZ - def.radius - 0.6)) break;
      replenished++;
      alive++;
    }
  }
}

/** Fresh field for the current mission: clear, seed cover, reposition players. */
export function startMission(world: World): void {
  const restartingTerminalMission = world.over !== 'none';
  const mission = currentMission(world);
  const biome = content.biomes.get(mission.biome);
  if (!biome) throw new Error(`[director] mission "${mission.id}" references unknown biome`);

  world.enemies.length = 0;
  world.pendingLaunches.length = 0;
  world.bullets.length = 0;
  world.eBullets.length = 0;
  world.pickups.length = 0;
  world.props.length = 0;
  world.boss = null;
  world.director = { phase: 'waves', waveIndex: 0, clock: 0, bossCountdown: 2.5 };
  world.time = 0;
  world.over = 'none';
  if (restartingTerminalMission) {
    world.hitStop = 0; // never carry a terminal freeze into the next sortie
  }
  world.run.comboCount = 0; // the chain dies with the sortie
  world.run.comboT = 0;

  seedProps(world, biome);

  const n = world.players.length;
  world.players.forEach((p, i) => {
    p.x = (i - (n - 1) / 2) * 3;
    p.z = world.bounds.maxZ - 3.5;
    p.vx = 0;
    p.vz = 0;
    p.hull = p.maxHull;
    p.alive = true;
    p.invuln = 1.5;
    p.flash = 0;
    p.bank = 0;
    p.beam = null;
    p.beamTick = 0;
    for (const weapon of content.weapons.values()) {
      if (weapon.kind !== 'beam') continue;
      p.beamEnergy[weapon.id] = weapon.energy;
      p.beamCooldowns[weapon.id] = 0;
    }
    p.shieldT = 0; // temporary buffs do not carry between missions
    p.shieldBoostT = 0;
    p.magnetT = 0;
    p.hyperT = 0;
    p.bountyT = 0;
    p.scrapShieldT = 0;
    p.speedT = 0;
    p.rayT = 0;
    p.cloakT = 0;
    p.abilityCd = 0;
    p.bombCd = 0; // carried power-up charges survive the sortie break
    p.altCharge = ALT_DURATION; // the alt-fire tank refills between missions
    p.altCd = 0;
    p.altActive = false;
  });
}

export function directorUpdate(world: World, dt: number): void {
  const d = world.director;
  if (world.over !== 'none') return;
  const mission = currentMission(world);
  d.clock += dt;

  if (d.phase !== 'waves') return;

  while (d.waveIndex < mission.waves.length) {
    const wave = mission.waves[d.waveIndex];
    if (!wave || d.clock < wave.at) break;
    spawnWave(world, wave, hpScale(world));
    d.waveIndex++;
  }

  // All waves spent and the field is clear → bring out the boss.
  if (d.waveIndex >= mission.waves.length && world.enemies.length === 0 && !world.boss) {
    d.bossCountdown -= dt;
    if (d.bossCountdown <= 0) {
      spawnBoss(world);
      d.phase = 'boss';
    }
  }
}
