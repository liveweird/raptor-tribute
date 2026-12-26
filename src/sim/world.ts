/**
 * World state — the single source of truth for the simulation.
 *
 * This module (and everything under sim/) is pure TypeScript: no DOM, no
 * three.js, no timers. The presentation layers read this state and drain
 * `events` once per rendered frame.
 */
import type { RNG } from '../core/rng';
import { makeRng } from '../core/rng';
import { content } from '../content/registry';
import type { Challenge } from '../content/registry';
import type { Boss, Difficulty, Enemy, Prop, Segment, SegmentRole, Ship } from '../content/schemas';
import type { DirectorState } from './director';
import { computeStats, type PlayerStats } from './economy';

/** Per-player input snapshot, produced by game/input.ts. */
export interface InputState {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
  fire: boolean;
  alt: boolean;
  /** Power-up trigger (held snapshot; the sim edges it per seat). */
  power: boolean;
}

export interface Bounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/** The play field. Enemies enter from minZ (top of screen). */
export const PLAY_BOUNDS: Bounds = { minX: -13, maxX: 13, minZ: -24, maxZ: 11 };

/** Overhead health bar: seconds it stays lit after the last hit taken. */
export const HP_BAR_DURATION = 3;
/** World-space half-width of an expanding shockwave's dangerous front. */
export const SHOCKWAVE_HALF_WIDTH = 0.7;
/** Boss phase-transition armor window (seconds of ricochet-only hits). */
export const PHASE_INVULN = 0.9;
/** Speed boost: seconds and multiplier. */
export const SPEED_DURATION = 6;
export const SPEED_MULT = 1.45;
/** Bombs: inter-detonation cooldown, damage dealt. */
export const BOMB_CD = 0.6;
export const BOMB_DAMAGE = 150;
export const BOMB_BOSS_DAMAGE = 80;
/** Shield cell pickup: pool points gained (capped at the Aegis max). */
export const SHIELD_PICKUP = 30;
/** XP pickup: draft XP granted per cell. */
export const XP_PICKUP = 100;
/** Kill chain: kills inside this window stack the score multiplier. */
export const COMBO_WINDOW = 2.5;
/** Chain multiplier: +0.5× per chained kill, capped at ×4. */
export const comboMult = (count: number): number =>
  count <= 1 ? 1 : Math.min(1 + (count - 1) * 0.5, 4);
/** Shield pool: seconds without being hit before regen resumes. */
export const SHIELD_REGEN_DELAY = 3;
/** Companion drones: seconds between missile salvos. */
export const COMPANION_RATE = 1.3;
/** Destructible cover drifts down-field this fast (units/second). */
export const PROP_DRIFT = 1.1;
/** Vulcan poison: damage window and tick chunk. */
export const POISON_DURATION = 3;
export const POISON_TICK = 0.5;
export const BURN_TICK = 0.5;
/** Floating-point tolerance for fixed-step countdowns and periodic ticks. */
export const TIMER_EPSILON = 1e-9;
/** Ship ability durations and cooldowns (seconds). */
export const ABILITY_SHIELD_DURATION = 4;
export const ABILITY_SHIELD_CD = 14;
export const ABILITY_BOMB_CD = 8;
export const ABILITY_CLOAK_DURATION = 4;
export const ABILITY_CLOAK_CD = 12;
export const ABILITY_FREEZE_DURATION = 2.5;
export const ABILITY_FREEZE_CD = 12;
export const ABILITY_FREEZE_RADIUS = 9;
/** Explosive rounds: blast radius on a vulcan kill. */
export const EXPLOSIVE_RADIUS = 2.6;
/** Cryo Rounds: seconds a frozen target's movement is held. */
export const FREEZE_DURATION = 1.5;
/** Boss Cryo duration; rules 5+ use it as a slow window instead of a freeze. */
export const BOSS_FREEZE = 0.7;
/** Boss movement and firing cadence while Cryo-slowed (rules 5+). */
export const BOSS_SLOW_MULT = 0.35;
/** While frozen, targets shed a frost puff this often. */
export const FROST_TICK = 0.25;
/** Seconds between projectile-vs-projectile hit exchanges. */
export const INTERCEPT_CD = 0.25;
/** Multi-segment mobs: trail spacing, fuel blast, engine slow, radar jitter. */
export const SEGMENT_SPACING = 0.85;
export const FUEL_BLAST_RADIUS = 3.2;
export const FUEL_BLAST_DAMAGE = 40;
export const ENGINE_SLOW = 0.6; // speed multiplier per destroyed engine
export const ERRATIC_JITTER = 6; // rad/s-equivalent wander once radar dies
/** Role tint for a mob's pieces, so a train reads at a glance: what each
 *  piece does is legible from its colour before a single shot is fired. */
export const SEGMENT_ROLE_COLOR: Record<SegmentRole, string> = {
  gun: '#ff6b6b', // red — looses volleys
  fuel: '#ffa502', // amber — detonates when it falls
  engine: '#48dbfb', // cyan — thrust
  radar: '#a29bfe', // violet — guidance
  hangar: '#ffd166', // amber — launches fighter waves
};
/** Pickup magnetism: base attraction radius (drafts widen it). */
export const MAGNET_BASE = 5.5;
/** Chance a kill drops an unlocked bonus weapon. */
export const WEAPON_DROP_CHANCE = 0.08;
/** Alt fire: budget seconds, cooldown seconds, rate and beam multipliers. */
export const ALT_DURATION = 3;
export const ALT_COOLDOWN = 5;
export const ALT_FIRE_RATE = 1.8;
export const ALT_BEAM_WIDEN = 1.5;
/** On-screen ceilings, scaled by the difficulty's spawn knob. */
export const MAX_ENEMIES = 32;
export const MAX_PROPS = 16;
/** The only replayable simulation rules version. A bump drops the
 *  previous ruleset: older traces are rejected, never mis-replayed. */
export const SIM_RULES_VERSION = 15;

export interface Bullet {
  x: number;
  z: number;
  vx: number;
  vz: number;
  damage: number;
  radius: number;
  life: number;
  owner: 'player' | 'enemy';
  /** Firing seat ('p1'/'p2') for player rounds, rules 8+. Enemy rounds and
   *  legacy traces leave this unset; hit effects then fall back to the first
   *  living seat, as earlier rules did. */
  shooterId?: string | undefined;
  weaponId: string;
  /** True when this projectile was launched by a primary's alternate mode. */
  alt?: boolean | undefined;
  /** Weapon-authored burn captured at launch (already includes damage stats). */
  burnDps?: number | undefined;
  burnDuration?: number | undefined;
  /** Alternate mine geometry captured at launch. */
  mineTriggerMult?: number | undefined;
  blastRadiusMult?: number | undefined;
  /** One-hop secondary burn captured at launch. */
  flashover?: { range: number; damage: number; duration: number } | undefined;
  /** Extra targets this round may pass through; 0 = dies on first hit,
   *  Infinity for weapons that pierce by definition. */
  pierceLeft: number;
  /** Flat damage that bypasses an enemy/boss shield before hull damage. */
  shieldPierce: number;
  /** Hits this projectile survives before being shot down; 0 = energy
   *  round, immune to interception. */
  hp: number;
  /** Seconds until this round may trade hits with another projectile
   *  again — keeps one round from shredding its target over many ticks. */
  interceptCd: number;
  /** Missile turn rate (rad/s); 0 = dumbfire. */
  homing: number;
  /** Ids already damaged by a piercing round. */
  hit: number[];
  /** Remaining entity redirects for an authored ricochet projectile. */
  ricochetsLeft?: number;
  /** Seconds before a newly split projectile may contact ships or cover. */
  armingDelay?: number;
  color: string;
  size: number;
  /** Position at the previous tick boundary — the renderer lerps px→x
   *  between fixed steps. Snapshotted by stepSim; unset until first step. */
  px?: number;
  pz?: number;
  /** Boomerang rounds: true once the out-bound leg has turned back. */
  turned?: boolean;
  /** Orbit drones: seconds since launch (drives the orbit angle). */
  t?: number;
  /** Orbit drones: angular offset so a volley spaces itself around the ship. */
  phase?: number;
  /** Orbit drones: seconds until they may grind another target. */
  hitCd?: number;
  dead: boolean;
}

/** Spline follower state shared by enemies and bosses. */
export interface SplineState {
  /** Distance travelled along the path, units. */
  dist: number;
}

/** One piece of a multi-segment mob. Roles bite differently when destroyed:
 *  gun stops firing, fuel detonates, engine slows the mob, radar makes it
 *  move erratically. */
export interface SegmentState {
  id: number;
  def: Segment;
  /** Role tint for this piece (see SEGMENT_ROLE_COLOR), for the renderer. */
  color: string;
  hp: number;
  maxHp: number;
  /** Trail distance behind the head, units. */
  dist: number;
  x: number;
  z: number;
  /** Previous-tick position for render interpolation (see Bullet). */
  px?: number;
  pz?: number;
  flash: number;
  /** Seconds until the segment's overhead bar fades; refreshed on hit. */
  hpBar: number;
  /** Gun segments: countdown to the next volley. */
  fireTimer: number;
  dead: boolean;
}

export interface EnemyEntity {
  id: number;
  def: Enemy;
  x: number;
  z: number;
  /** Previous-tick position for render interpolation (see Bullet). */
  px?: number;
  pz?: number;
  /** Pattern anchor (spawn point). */
  baseX: number;
  baseZ: number;
  /** Boss attachment identity and authored local offset. */
  bossParentId?: number;
  bossOffsetX?: number;
  bossOffsetZ?: number;
  /** Escort/towing relationships used by specialist encounter enemies. */
  shieldTenderId?: number;
  towTargetId?: number;
  t: number;
  hp: number;
  maxHp: number;
  /** Entity-level shield pool; segmented hulls share this pool. */
  shield: number;
  maxShield: number;
  /** Shield recharge rate and hit delay, in points/second and seconds. */
  shieldRegen: number;
  shieldDelay: number;
  fireTimer: number;
  /** Pending burst shots + inter-shot timer (bursty guns). */
  burstQueue: number;
  burstTimer: number;
  /** Hit-flash timer consumed by the renderer. */
  flash: number;
  aimAngle: number;
  spline: SplineState | null;
  /** 'charge' pattern state. */
  charging: boolean;
  cvx: number;
  cvz: number;
  /** Seconds of remaining spawn armor: >0 ⇒ hits ricochet, deal no damage. */
  armor: number;
  /** Seconds until the overhead health bar fades; refreshed on every hit. */
  hpBar: number;
  /** Spiral emitter: ring offset and fire countdown. */
  spiralAngle: number;
  spiralTimer: number;
  /** Telegraphed laser: 0 idle, 1 warning, 2 beam; laserT counts down. */
  laserPhase: number;
  laserT: number;
  laserTick: number;
  /** Active poison (Venom Rounds draft): dps and seconds remaining. */
  poisonDps: number;
  poisonT: number;
  /** Accumulator for poison damage chunks. */
  poisonTick: number;
  /** Active burn (incinerating rockets): dps and seconds remaining. */
  burnDps: number;
  burnT: number;
  /** Accumulator for burn damage chunks. */
  burnTick: number;
  /** Seconds of remaining cryo freeze: >0 ⇒ movement is held. */
  freezeT: number;
  /** Accumulator for frost puffs shed while frozen. */
  frostTick: number;
  /** Multi-segment mob pieces; empty for plain enemies. */
  segments: SegmentState[];
  dead: boolean;
}

export interface BossEntity {
  id: number;
  def: Boss;
  x: number;
  z: number;
  /** Previous-tick position for render interpolation (see Bullet). */
  px?: number;
  pz?: number;
  baseX: number;
  baseZ: number;
  t: number;
  phaseT: number;
  transitionFromX: number;
  transitionFromZ: number;
  hp: number;
  maxHp: number;
  /** Entity-level shield pool and recharge state. */
  shield: number;
  maxShield: number;
  shieldRegen: number;
  shieldDelay: number;
  phaseIndex: number;
  fireTimer: number;
  burstQueue: number;
  burstTimer: number;
  flash: number;
  /** Cryo timer: legacy rules hold the boss; rules 5+ slow it. */
  freezeT: number;
  aimAngle: number;
  spline: SplineState | null;
  /** Slowly rotating offset so radial rings don't repeat verbatim. */
  ringOffset: number;
  /** Seconds of remaining phase-transition armor: >0 ⇒ hits ricochet. */
  armor: number;
  dead: boolean;
}

export interface PropEntity {
  id: number;
  def: Prop;
  x: number;
  z: number;
  /** Previous-tick position for render interpolation (see Bullet). */
  px?: number;
  pz?: number;
  hp: number;
  maxHp: number;
  flash: number;
  /** Seconds until the overhead health bar fades; refreshed on every hit. */
  hpBar: number;
  dead: boolean;
}

export interface PickupEntity {
  id: number;
  kind: 'credit' | 'repair' | 'shield' | 'xp' | 'speed' | 'powerup' | 'weapon';
  x: number;
  z: number;
  /** Previous-tick position for render interpolation (see Bullet). */
  px?: number;
  pz?: number;
  vx: number;
  vz: number;
  value: number;
  /** For 'weapon' pickups: the gun id this drop equips. */
  weaponId?: string | undefined;
  /** For 'powerup' pickups: the charge this drop carries. */
  powerUpId?: string | undefined;
  t: number;
  dead: boolean;
}

export interface PlayerEntity {
  /** Structured by player_id so local co-op can add seats later. */
  id: string;
  ship: Ship;
  x: number;
  z: number;
  /** Previous-tick position for render interpolation (see Bullet). */
  px?: number;
  pz?: number;
  vx: number;
  vz: number;
  hull: number;
  maxHull: number;
  stats: PlayerStats;
  /** Equipped weapon ids; all fire simultaneously (Raptor-style). */
  weapons: string[];
  cooldowns: Record<string, number>;
  alive: boolean;
  invuln: number;
  flash: number;
  /** Visual bank angle from strafing, consumed by the renderer. */
  bank: number;
  /** Active sustained-beam weapon, or null. Renderer draws the corridor. */
  beam: { color: string; halfWidth: number } | null;
  /** Seconds until the ship ability may fire again (0 = ready). */
  abilityCd: number;
  /** Accumulator for beam damage ticks (beams chunk, not per-frame). */
  beamTick: number;
  /** Per-seat beam energy and lockout, keyed by weapon id. */
  beamEnergy: Record<string, number>;
  beamCooldowns: Record<string, number>;
  /** Seconds of remaining Aegis Field (total damage absorption). */
  shieldT: number;
  /** Seconds of remaining speed boost. */
  speedT: number;
  /** Seconds of remaining Prism Lance (temporary sustained beam). */
  rayT: number;
  /** Seconds of remaining Cloaking Suite (enemies hold aimed fire). */
  cloakT: number;
  /** Power key held state, for per-seat edge detection. */
  powerHeld: boolean;
  /** Inter-detonation cooldown. */
  bombCd: number;
  /** Alt-fire budget: seconds of alternate fire left in the tank. */
  altCharge: number;
  /** Alt-fire cooldown: seconds until the budget refreshes (0 = ready). */
  altCd: number;
  /** True while alternate fire is engaged this tick (renderer/HUD). */
  altActive: boolean;
  /** Regenerating shield pool (Aegis Matrix draft); 0 without the draft. */
  shield: number;
  /** Timed power-up timers (seconds remaining). */
  shieldBoostT: number;
  magnetT: number;
  hyperT: number;
  bountyT: number;
  scrapShieldT: number;
  /** Countdown to shield regen resuming after the last hit. */
  shieldDelay: number;
  /** Companion-dron missile salvo timer. */
  companionTimer: number;
  /** Per-seat credit wallet: the collector keeps what it picks up. */
  credits: number;
}

export type GameEvent =
  | {
      t: 'shot';
      x: number;
      z: number;
      weaponId: string;
      owner: 'player' | 'enemy';
      /** Present only for an alternate primary volley. */
      alt?: boolean;
    }
  | {
      t: 'hit';
      x: number;
      z: number;
      color: string;
      /** What was hit — picks the impact VFX language. */
      target: 'enemy' | 'boss' | 'prop';
      /** Damage actually applied; 0 ⇒ ricocheted off armor / i-frames. */
      dealt: number;
    }
  | {
      /** Two destructible rounds trading hits mid-air. */
      t: 'deflect';
      x: number;
      z: number;
      color: string;
    }
  | {
      /** A projectile redirected from one victim toward another. */
      t: 'ricochet';
      x: number;
      z: number;
      targetX: number;
      targetZ: number;
      color: string;
    }
  | {
      /** A cryo freeze took hold (or a frozen target is shedding frost). */
      t: 'freeze';
      x: number;
      z: number;
    }
  | {
      t: 'kill';
      x: number;
      z: number;
      kind: 'enemy' | 'boss' | 'prop' | 'bullet';
      color: string;
      scale: number;
    }
  | { t: 'propBreak'; x: number; z: number; color: string }
  | {
      t: 'pickup';
      x: number;
      z: number;
      kind: 'credit' | 'repair' | 'shield' | 'xp' | 'speed' | 'powerup' | 'weapon';
      value: number;
    }
  | { t: 'powerUp'; x: number; z: number; powerUpId: string }
  | { t: 'blast'; x: number; z: number; radius: number; color: string }
  | {
      t: 'flashover';
      x: number;
      z: number;
      targetX: number;
      targetZ: number;
      color: string;
    }
  | {
      t: 'shieldHit';
      x: number;
      z: number;
      target?: 'player' | 'enemy' | 'boss';
      color?: string;
    }
  | { t: 'bomb'; x: number; z: number }
  | { t: 'playerHurt'; x: number; z: number }
  | { t: 'playerDown'; x: number; z: number }
  | { t: 'bossPhase'; index: number; x: number; z: number }
  | { t: 'bossDown'; x: number; z: number }
  | { t: 'missionComplete'; x: number; z: number }
  | { t: 'gameOver' };

export interface RunState {
  missionIndex: number;
  /** Loop counter: each full mission cycle scales enemies up. */
  sector: number;
  score: number;
  upgradeLevels: Record<string, number>;
  /** Weapons unlocked in the shop; they drop as pickups, never auto-equip. */
  unlockedWeapons: string[];
  /** Rogue-lite progression: XP, level and drafted tier upgrades. */
  xp: number;
  xpLevel: number;
  draftLevels: Record<string, number>;
  /** Level-ups waiting to be drafted (the sim pauses for each). */
  draftPending: number;
  /** The current pick-1-of-3 offer. */
  draftOptions: string[];
  /** Kill chain: streak count + seconds left in the window. */
  comboCount: number;
  comboT: number;
}

/** A fighter volley waiting until collision iteration has finished. */
export interface PendingLaunch {
  enemy: string;
  x: number;
  z: number;
  count: number;
}

export interface World {
  /** Simulation rules version; zero selects legacy replay behavior. */
  rulesVersion: number;
  time: number;
  rng: RNG;
  bounds: Bounds;
  /** Difficulty knobs applied across the sim (title-screen choice). */
  difficulty: Difficulty;
  /** Challenge-mode rule modifiers layered on the run (title-screen pick). */
  challenge: Challenge;
  players: PlayerEntity[];
  enemies: EnemyEntity[];
  /** Destroyed hangar bays waiting for a mutation-safe launch pass. */
  pendingLaunches: PendingLaunch[];
  /** Player-owned bullets. */
  bullets: Bullet[];
  /** Enemy-owned bullets. */
  eBullets: Bullet[];
  props: PropEntity[];
  pickups: PickupEntity[];
  boss: BossEntity | null;
  director: DirectorState;
  run: RunState;
  /** Presentation drains this once per frame. */
  events: GameEvent[];
  /** Seconds of frozen simulation requested by big moments. */
  hitStop: number;
  over: 'none' | 'gameover' | 'mission_complete';
  nextId: number;
}

export function createWorld(seed = 1337, difficultyId = 'pilot', challengeId = 'standard'): World {
  const difficulty = content.difficulties.get(difficultyId);
  if (!difficulty) throw new Error(`[sim] unknown difficulty "${difficultyId}"`);
  const challenge = content.challenges.get(challengeId);
  if (!challenge) throw new Error(`[sim] unknown challenge "${challengeId}"`);
  return {
    rulesVersion: SIM_RULES_VERSION,
    time: 0,
    rng: makeRng(seed),
    bounds: { ...PLAY_BOUNDS },
    difficulty,
    challenge,
    players: [],
    enemies: [],
    pendingLaunches: [],
    bullets: [],
    eBullets: [],
    props: [],
    pickups: [],
    boss: null,
    director: { phase: 'waves', waveIndex: 0, clock: 0, bossCountdown: 2.5 },
    run: {
      missionIndex: 0,
      sector: 1,
      score: 0,
      upgradeLevels: {},
      unlockedWeapons: [],
      xp: 0,
      xpLevel: 1,
      draftLevels: {},
      draftPending: 0,
      draftOptions: [],
      comboCount: 0,
      comboT: 0,
    },
    events: [],
    hitStop: 0,
    over: 'none',
    nextId: 1,
  };
}

/** Add a player seat. Ids are stable ('p1', 'p2', ...). */
export function addPlayer(world: World, playerId: string, shipId: string): PlayerEntity {
  const ship = content.ships.get(shipId);
  if (!ship) throw new Error(`[sim] unknown ship "${shipId}"`);
  const stats = computeStats(ship, world.run.upgradeLevels, world.run.draftLevels);
  // Unlocked weapons do NOT auto-equip: they enter the field as drops.
  const weapons = [...ship.defaultWeapons];
  const beamWeapons = [...content.weapons.values()].filter((weapon) => weapon.kind === 'beam');
  const player: PlayerEntity = {
    id: playerId,
    ship,
    x: 0,
    z: world.bounds.maxZ - 3.5,
    vx: 0,
    vz: 0,
    hull: stats.maxHull,
    maxHull: stats.maxHull,
    stats,
    weapons,
    cooldowns: Object.fromEntries(weapons.map((w) => [w, 0])),
    alive: true,
    invuln: 1.5, // brief spawn protection
    flash: 0,
    bank: 0,
    beam: null,
    beamTick: 0,
    beamEnergy: Object.fromEntries(beamWeapons.map((weapon) => [weapon.id, weapon.energy])),
    beamCooldowns: Object.fromEntries(beamWeapons.map((weapon) => [weapon.id, 0])),
    shieldT: 0,
    speedT: 0,
    rayT: 0,
    cloakT: 0,
    abilityCd: 0,
    powerHeld: false,
    bombCd: 0,
    altCharge: ALT_DURATION,
    altCd: 0,
    altActive: false,
    shield: 0,
    shieldDelay: 0,
    shieldBoostT: 0,
    magnetT: 0,
    hyperT: 0,
    bountyT: 0,
    scrapShieldT: 0,
    companionTimer: 0,
    credits: 0,
  };
  world.players.push(player);
  return player;
}

/** Effective shield capacity: the scavenged base pool, permanent Aegis
 * expansion, and (while active) the regenerating shield's overcharge. */
export const shieldCap = (p: PlayerEntity): number =>
  SHIELD_PICKUP + p.stats.shieldMax + (p.shieldBoostT > 0 ? SHIELD_PICKUP : 0);

/** Re-derive player stats after an upgrade purchase (mid-run safe). */
export function refreshPlayerStats(world: World): void {
  for (const p of world.players) {
    const prevMax = p.maxHull;
    const prevShieldMax = p.stats.shieldMax;
    p.stats = computeStats(p.ship, world.run.upgradeLevels, world.run.draftLevels);
    p.maxHull = p.stats.maxHull;
    // Keep the hull delta when max hull grows; never heal on purchase.
    if (p.maxHull > prevMax) p.hull += p.maxHull - prevMax;
    p.hull = Math.min(p.hull, p.maxHull);
    // Growing the shield pool tops the pool up by the same delta.
    if (p.stats.shieldMax > prevShieldMax) p.shield += p.stats.shieldMax - prevShieldMax;
    p.shield = Math.min(p.shield, shieldCap(p));
  }
}

/**
 * Equip a bonus weapon from a drop: the ship keeps its default guns and
 * carries at most ONE additional weapon — the new gun replaces the old.
 */
export function equipBonusWeapon(p: PlayerEntity, weaponId: string): void {
  if (p.ship.defaultWeapons.includes(weaponId)) return;
  p.weapons = p.weapons.filter((w) => p.ship.defaultWeapons.includes(w));
  if (!p.weapons.includes(weaponId)) p.weapons.push(weaponId);
  p.cooldowns[weaponId] = 0;
  const weapon = content.weapons.get(weaponId);
  if (weapon?.kind === 'beam') {
    p.beamEnergy[weaponId] ??= weapon.energy;
    p.beamCooldowns[weaponId] ??= 0;
  }
}
