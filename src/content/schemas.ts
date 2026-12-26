/**
 * Content contracts.
 *
 * Every piece of game content (weapons, ships, enemies, bosses, biomes,
 * props, upgrades, missions) is defined by one of these schemas. The
 * registry validates + cross-references all entries at load time, so bad
 * data fails fast with a readable error instead of exploding mid-flight.
 *
 * Conventions:
 *  - ids are lowercase snake_case, unique per registry
 *  - colors are '#rrggbb'
 *  - world units: 1 unit ≈ 1 meter; the play field is ~26 x 36 units
 */
import { z } from 'zod';

export const Color = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'expected #rrggbb');
export const Id = z.string().regex(/^[a-z][a-z0-9_]*$/, 'expected lowercase_snake_case id');

// ---------------------------------------------------------------- weapons

export const WeaponKind = z.enum(['bullet', 'laser', 'missile', 'beam']);
export const WeaponFamily = z.enum([
  'cannon',
  'rocket',
  'homing',
  'laser',
  'wave',
  'bomb',
  'mine',
  'railgun',
  'torpedo',
  'plasma',
  'drone',
  'flak',
]);

/** Special projectile rules beyond plain ballistic flight. */
export const WeaponBehavior = z.enum([
  'standard',
  'mine',
  'torpedo',
  'wave',
  'flak',
  'bomb',
  'boomerang',
  'bounce',
  'orbit',
  'shockwave',
]);

/**
 * Alt-fire pattern: what the shared alt tank overruns a gun into while it
 * is engaged. Every player weapon carries its own flavour — a combination
 * of rate, volley size, spread and size. Enemy guns carry none.
 */
export const WeaponAltSchema = z.object({
  /** Player-facing name and explanation shown in the loadout/HUD. */
  label: z.string().min(1).optional(),
  desc: z.string().min(1).optional(),
  /** Fire-rate multiplier while engaged. */
  rate: z.number().positive().default(1),
  /** Volley-size multiplier. */
  count: z.number().positive().default(1),
  /** Extra spread added to the base pattern (radians). */
  spread: z.number().min(0).default(0),
  /** Projectile / beam size multiplier. */
  size: z.number().positive().default(1),
  /** Per-projectile damage multiplier. Beam output is controlled by rate. */
  damage: z.number().positive().default(1),
  /** Extra targets a projectile can penetrate. */
  pierce: z.number().int().min(0).default(0),
  /** Sustained-beam energy drain multiplier. */
  energyDrain: z.number().positive().default(1),
  /** Mine proximity-fuse radius multiplier. */
  trigger: z.number().positive().default(1),
  /** Mine blast-radius multiplier. */
  blast: z.number().positive().default(1),
  /** One-hop burn propagated from a successful projectile hit. */
  flashover: z
    .object({
      range: z.number().positive(),
      damage: z.number().positive(),
      duration: z.number().positive(),
    })
    .optional(),
});
export type WeaponAlt = z.infer<typeof WeaponAltSchema>;

export const WeaponSchema = z
  .object({
    id: Id,
    name: z.string().min(1),
    kind: WeaponKind,
    /** Player-facing class, separate from the firing transport and movement behavior. */
    family: WeaponFamily.default('cannon'),
    /** Beam: damage per second. Others: damage per projectile. */
    damage: z.number().positive(),
    /** Volleys per second (beams: damage ticks per second). */
    fireRate: z.number().positive().optional(),
    /** Projectile speed, units/second. */
    speed: z.number().positive().optional(),
    /** Projectiles per volley. */
    count: z.number().int().min(1).max(16).default(1),
    /** Total cone angle in radians; 0 = straight. */
    spread: z.number().min(0).max(Math.PI).default(0),
    /** Piercing rounds pass through the first target they hit. */
    pierce: z.boolean().default(false),
    /** Flat incoming damage that bypasses an enemy/boss shield per hit. */
    shieldPierce: z.number().min(0).default(0),
    /** Pass through ordinary shield pools while still respecting armor and invulnerability. */
    shieldBypass: z.boolean().default(false),
    shieldDamageMult: z.number().positive().default(1),
    hullDamageMult: z.number().positive().default(1),
    /** Missile turn rate in rad/s; 0 = dumbfire. */
    homing: z.number().min(0).default(0),
    /** Missile seeker acquisition range; defaults to the global 16. */
    homingRange: z.number().positive().optional(),
    /** Damage-over-time applied on hit (incinerating rounds). */
    burnDps: z.number().min(0).default(0),
    /** Seconds a weapon-applied burn ticks for. */
    burnDuration: z.number().min(0).default(0),
    /** Projectile lifetime in seconds; bomb behavior uses this as its fuse. */
    life: z.number().positive().default(2.5),
    /**
     * Projectile hit points — how many opposing hits it survives before
     * being shot down. 0 makes the projectile immune to interception.
     */
    hp: z.number().int().min(0).default(1),
    /** Special rules: mine = proximity blast, bomb = timed/shot blast, torpedo/wave = render rules. */
    behavior: WeaponBehavior.default('standard'),
    /** Secondary damage near a successful impact, excluding the direct victim. */
    impactBlast: z
      .object({ radius: z.number().positive(), damageMult: z.number().positive().max(1) })
      .optional(),
    /** Detonation radius for a projectile bomb. */
    blastRadius: z.number().positive().optional(),
    /** Redirects to a nearby unhit target after impact. Wall bounces do not spend this. */
    ricochetHits: z.number().int().min(0).max(4).default(0),
    ricochetRange: z.number().positive().default(7),
    /** A bomb can launch a single bounded fan or ring of child projectiles. */
    split: z
      .object({
        weapon: Id,
        count: z.number().int().min(2).max(16),
        pattern: z.enum(['fan', 'ring']),
        spread: z.number().min(0).max(Math.PI).default(0),
        armingDelay: z.number().min(0).max(1).default(0.15),
      })
      .optional(),
    /** Alt-fire pattern (player weapons only; applied in sim/systems.ts). */
    alt: WeaponAltSchema.optional(),
    color: Color,
    /** Beam: corridor half-width. Others: projectile size. */
    size: z.number().positive().default(0.16),
    /** Beam only: energy pool; 0 = unlimited. */
    energy: z.number().min(0).default(0),
    /** Beam only: energy drained per second while firing. */
    energyDrain: z.number().min(0).default(0),
    /** Beam only: energy regenerated per second while not firing. */
    energyRegen: z.number().min(0).default(0),
    /** Beam only: seconds of lockout after energy is depleted. */
    cooldown: z.number().min(0).default(0),
  })
  .refine((w) => w.kind === 'beam' || (w.fireRate != null && w.speed != null), {
    error: 'non-beam weapons need fireRate and speed',
  });
export type Weapon = z.infer<typeof WeaponSchema>;

// ------------------------------------------------------------------ ships

/** Innate ship ability: fired with the power key, or passive. */
export const ShipAbility = z.enum(['shield', 'debris', 'bomb', 'cloak', 'freeze']);

export const ShipSchema = z.object({
  id: Id,
  name: z.string().min(1),
  /** One-line role description for the hangar picker. */
  desc: z.string().min(1),
  /** Innate ability: shield / bomb / cloak / freeze on the power key,
   *  debris = passive (ramming props never damages the ship). */
  ability: ShipAbility,
  hull: z.number().int().positive(),
  /** Top movement speed, units/second. */
  speed: z.number().positive(),
  /** Cylinder hitbox radius — dodge-critical, keep it honest. */
  radius: z.number().positive(),
  /** Key into the render-side mesh factory. */
  mesh: z.string().min(1),
  defaultWeapons: z.array(Id).min(1),
});
export type Ship = z.infer<typeof ShipSchema>;

// ------------------------------------------------------- movement patterns

/**
 * Parametric movement. Everything an enemy/boss does position-wise is one
 * of these; new patterns are added here and handled in sim/movement.ts.
 * Spline waypoints are [x, z] offsets from the spawn point.
 */
const StraightPatternSchema = z.object({ kind: z.literal('straight') });
const SinePatternSchema = z.object({
  kind: z.literal('sine'),
  amp: z.number().positive(),
  freq: z.number().positive(),
  phase: z.number().default(0),
});
const OrbitPatternSchema = z.object({
  kind: z.literal('orbit'),
  radius: z.number().positive(),
  /** Angular velocity, rad/s (sign = direction). */
  omega: z.number(),
  phase: z.number().default(0),
});
const ChargePatternSchema = z.object({
  kind: z.literal('charge'),
  /** Seconds of approach before the dash. */
  delay: z.number().min(0),
  accel: z.number().positive(),
});
const SplinePatternSchema = z.object({
  kind: z.literal('spline'),
  points: z.array(z.tuple([z.number(), z.number()])).min(2),
  speed: z.number().positive(),
  loop: z.boolean().default(false),
});
const ZigzagPatternSchema = z.object({
  kind: z.literal('zigzag'),
  /** Lateral amplitude, units. */
  amp: z.number().positive(),
  /** Seconds for one full left-right cycle. */
  period: z.number().positive(),
});
const StrafePatternSchema = z.object({
  kind: z.literal('strafe'),
  /** Lateral slide amplitude, units. */
  amp: z.number().positive(),
  /** Seconds for one slide across and back. */
  period: z.number().positive(),
});
const Figure8PatternSchema = z.object({
  kind: z.literal('figure8'),
  ampX: z.number().positive(),
  ampZ: z.number().positive(),
  /** Angular frequency, rad/s. */
  freq: z.number().positive(),
});

export const MovePatternSchema = z.discriminatedUnion('kind', [
  StraightPatternSchema,
  SinePatternSchema,
  OrbitPatternSchema,
  ChargePatternSchema,
  SplinePatternSchema,
  ZigzagPatternSchema,
  Figure8PatternSchema,
  StrafePatternSchema,
]);
export type MovePattern = z.infer<typeof MovePatternSchema>;

/** Boss movement currently implements hover, sine and spline patterns. */
export const BossMovePatternSchema = z.discriminatedUnion('kind', [
  SinePatternSchema,
  SplinePatternSchema,
]);
export type BossMovePattern = z.infer<typeof BossMovePatternSchema>;

// ------------------------------------------------------------- segments

/** Role of a multi-segment mob piece; each role changes on destruction. */
export const SegmentRole = z.enum(['gun', 'fuel', 'engine', 'radar', 'hangar']);
export type SegmentRole = z.infer<typeof SegmentRole>;

export const SegmentSchema = z
  .object({
    role: SegmentRole,
    hull: z.number().positive(),
    radius: z.number().positive().default(0.45),
    /** Key into the render-side mesh factory. */
    mesh: z.string().min(1).default('drone'),
    /** gun segments: what they shoot and how often. */
    weapon: Id.optional(),
    fireRate: z.number().positive().optional(),
    /** hangar segments: fighter released when this piece is destroyed. */
    launchEnemy: Id.optional(),
    /** Optional to keep pre-hangar segment definitions byte-for-byte stable. */
    launchCount: z.number().int().min(1).max(8).optional(),
  })
  .refine((s) => s.role !== 'gun' || (s.weapon != null && s.fireRate != null), {
    error: 'gun segments need weapon and fireRate',
  })
  .refine((s) => s.role !== 'hangar' || s.launchEnemy != null, {
    error: 'hangar segments need launchEnemy',
  });
export type Segment = z.infer<typeof SegmentSchema>;

// ---------------------------------------------------------------- enemies

export const DropSchema = z
  .object({
    kind: z.enum(['credit', 'repair', 'shield', 'xp', 'speed', 'powerup']),
    chance: z.number().min(0).max(1),
    /** 'powerup' drops carry one charge of this power-up. */
    powerUp: Id.optional(),
  })
  .refine((d) => d.kind !== 'powerup' || d.powerUp != null, {
    error: 'powerup drops need a powerUp id',
  });
export type Drop = z.infer<typeof DropSchema>;

// --------------------------------------------------------------- power-ups

/**
 * Triggerable power-ups: collected as charges, loosed with the power key.
 * `duration` is seconds of effect (0 = instant detonation).
 */
export const PowerUpSchema = z.object({
  id: Id,
  name: z.string().min(1),
  desc: z.string().min(1),
  duration: z.number().min(0),
  /** Renderer key for the pickup mesh tint. */
  color: Color,
  /** Distinct pickup silhouette in the render-side mesh factory. */
  mesh: z.string().min(1),
  /** Compact, unique HUD charge label. */
  abbr: z.string().min(1).max(3),
});
export type PowerUp = z.infer<typeof PowerUpSchema>;

// -------------------------------------------------------------- difficulty

/**
 * Difficulty knobs. Every multiplier is applied by the sim where the
 * behaviour happens; 1.0 is the baseline (Pilot).
 */
export const DifficultySchema = z.object({
  id: Id,
  name: z.string().min(1),
  /** Enemy movement speed multiplier. */
  speed: z.number().positive(),
  /** Enemy firing-rate multiplier. */
  fireRate: z.number().positive(),
  /** Damage-taken multiplier (everything enemies deal to players). */
  damage: z.number().positive(),
  /** Wave enemy-count multiplier. */
  spawns: z.number().positive(),
  /** Enemy/boss hull multiplier (mobs scale piece by piece). */
  hp: z.number().positive(),
  /** Angular jitter (radians) added to aimed shots; 0 = laser-true. */
  aim: z.number().min(0),
  /** Homing-missile turn-rate multiplier. */
  homing: z.number().positive(),
  /** Drop-chance multiplier (loot tables and weapon drops). */
  drops: z.number().positive(),
});
export type Difficulty = z.infer<typeof DifficultySchema>;

// ------------------------------------------------------------- hangar/run

export const ChallengeSchema = z.object({
  id: Id,
  name: z.string().min(1),
  desc: z.string().min(1),
  enemyHp: z.number().positive(),
  score: z.number().positive(),
});
export type Challenge = z.infer<typeof ChallengeSchema>;

export const EnemySchema = z.object({
  id: Id,
  name: z.string().min(1),
  hull: z.number().positive(),
  /** Entity-level shield pool; segmented mobs share one pool. */
  shield: z.number().min(0).default(0),
  /** Shield recharge rate, points/second. */
  shieldRegen: z.number().min(0).default(0),
  /** Seconds after a hit before shield recharge resumes. */
  shieldRegenDelay: z.number().min(0).default(3),
  speed: z.number().positive(),
  radius: z.number().positive(),
  score: z.number().int().positive(),
  /** Credit pickup value range on kill, [min, max]. */
  credits: z
    .tuple([z.number().min(0), z.number().min(0)])
    .refine(([lo, hi]) => lo <= hi, { error: 'credits min must not exceed max' }),
  pattern: MovePatternSchema,
  /** Optional gun: id from the weapon registry. */
  weapon: Id.optional(),
  fireRate: z.number().positive().optional(),
  /** Shots per volley when firing. */
  burst: z.number().int().min(1).max(16).default(1),
  /** Aim volleys at the nearest living player instead of straight ahead. */
  aimed: z.boolean().default(false),
  /** Seconds of spawn armor: hits ricochet (no damage) until it expires. */
  armor: z.number().min(0).default(0),
  /** Directional front energy shield: frontal hits hit the shield pool,
   *  flank/rear hits bypass it entirely. */
  frontShield: z.boolean().default(false),
  /** Repair drone: tether to a damaged neighbour and restore its hull. */
  repair: z.object({ range: z.number().positive(), rate: z.number().positive() }).optional(),
  /** Rotating pinwheel: fire `arms` bullets in a ring whose offset spins. */
  spiral: z.object({ arms: z.number().int().min(3).max(12), spin: z.number() }).optional(),
  /** Telegraphed laser: warning line, then a deadly corridor. */
  laser: z.object({ warn: z.number().positive(), beam: z.number().positive() }).optional(),
  mesh: z.string().min(1),
  color: Color,
  drops: z.array(DropSchema).default([]),
  /**
   * Multi-segment mob: pieces attached to one hull. Empty = plain enemy.
   * The mob dies only when every segment is destroyed.
   */
  segments: z.array(SegmentSchema).default([]),
});
export type Enemy = z.infer<typeof EnemySchema>;

// ------------------------------------------------------------------ bosses

export const BossPhaseSchema = z.object({
  /** HP fraction (0..1] at which this phase starts; phases run descending. */
  at: z.number().min(0).max(1),
  pattern: BossMovePatternSchema,
  weapon: Id,
  fireRate: z.number().positive(),
  burst: z.number().int().min(1).max(16).default(1),
  aimed: z.boolean().default(false),
  /** Extra radial ring of `ring` bullets fired with each volley. */
  ring: z.number().int().min(0).max(48).default(0),
});

export const BossSchema = z.object({
  id: Id,
  name: z.string().min(1),
  hull: z.number().positive(),
  /** Entity-level shield pool and recharge tuning. */
  shield: z.number().min(0).default(0),
  shieldRegen: z.number().min(0).default(0),
  shieldRegenDelay: z.number().min(0).default(3),
  radius: z.number().positive(),
  mesh: z.string().min(1),
  color: Color,
  score: z.number().int().positive(),
  credits: z
    .tuple([z.number().min(0), z.number().min(0)])
    .refine(([lo, hi]) => lo <= hi, { error: 'credits min must not exceed max' }),
  /** Destructible hardpoints fixed to the boss in local X/Z coordinates. */
  modules: z
    .array(
      z.object({
        enemy: Id,
        offset: z.tuple([z.number(), z.number()]),
      }),
    )
    .default([]),
  phases: z.array(BossPhaseSchema).min(1),
});
export type Boss = z.infer<typeof BossSchema>;
export type BossPhase = z.infer<typeof BossPhaseSchema>;

// ------------------------------------------------------------------- props

export const PropSchema = z.object({
  id: Id,
  name: z.string().min(1),
  hull: z.number().positive(),
  radius: z.number().positive(),
  mesh: z.enum(['rock', 'rock_shard', 'rock_boulder', 'crate', 'pillar']),
  color: Color,
  drift: z
    .object({
      speed: z.number().positive(),
      sway: z.number().nonnegative(),
    })
    .optional(),
  /** Hull damage dealt when a player rams the prop; 0 bursts harmlessly. */
  ramDamage: z.number().min(0).default(0),
  /** Cover: blocks ballistic bullets (including mines/drones) from both sides. */
  blocksBullets: z.boolean().default(true),
  drops: z.array(DropSchema).default([]),
});
export type Prop = z.infer<typeof PropSchema>;

// ------------------------------------------------------------------ biome

export const SpaceSchema = z.object({
  /** Number of deterministic parallax stars. */
  starCount: z.number().int().min(0).max(2000),
  /** Optional colored nebula haze. */
  nebula: Color.optional(),
  nebulaOpacity: z.number().min(0).max(1).default(0.12),
  /** Starfield speed as a fraction of the biome's ground scroll. */
  parallax: z.number().min(0).default(0.25),
  /** Optional procedural planet backdrop. */
  planet: Color.optional(),
});
export type Space = z.infer<typeof SpaceSchema>;

export const SurfaceSchema = z.object({
  /** River colour (water, lava, acid, plasma…). */
  river: Color,
  /** River glow for lava/plasma (additive-ish bright inner channel). */
  riverGlow: z.boolean().default(false),
  /** Forest palette — decor trees pick one per instance. */
  trees: z.array(Color).min(2),
  /** Cloud tint for the atmosphere sprites. */
  cloud: Color,
});
export type Surface = z.infer<typeof SurfaceSchema>;

export const BiomeSchema = z.object({
  id: Id,
  name: z.string().min(1),
  palette: z.object({
    ground: Color,
    fog: Color,
    sky: Color,
    accent: Color,
    prop: Color,
  }),
  /** Background scroll speed, units/second. */
  scrollSpeed: z.number().positive(),
  /** Number of instanced scenery pieces recycled through the camera. */
  decorCount: z.number().int().min(0).default(120),
  decorKind: z.enum(['rock', 'dune', 'crystal', 'wreck', 'tree']),
  /** Destructible cover placement: density = props per 100 units of depth. */
  props: z.array(z.object({ prop: Id, density: z.number().min(0) })).default([]),
  /** Optional deep-space backdrop; existing missions keep their indices. */
  space: SpaceSchema.optional(),
  /** Optional planet-surface painting (craters, river, forests). */
  surface: SurfaceSchema.optional(),
  music: z.object({
    bpm: z.number().positive().default(132),
    /** MIDI root note for the generative music engine. */
    root: z.number().int().min(24).max(72).default(45),
  }),
});
export type Biome = z.infer<typeof BiomeSchema>;

// --------------------------------------------------------------- upgrades

export const UpgradeStat = z.enum(['hull', 'speed', 'fireRate', 'damage']);

export const UpgradeSchema = z
  .object({
    id: Id,
    name: z.string().min(1),
    desc: z.string().min(1),
    kind: z.enum(['stat', 'weapon']),
    /** For 'stat': which player stat it boosts. */
    stat: UpgradeStat.optional(),
    /**
     * Effect per level. hull/speed are additive units;
     * fireRate/damage are fractional (0.1 = +10% per level).
     */
    per: z.number().optional(),
    baseCost: z.number().positive(),
    /** Cost multiplier per level already bought. */
    growth: z.number().min(1).default(1.6),
    maxLevel: z.number().int().min(1).default(5),
    /** For 'weapon': weapon id unlocked (one-time purchase). */
    weapon: Id.optional(),
  })
  .refine((u) => (u.kind === 'stat' ? u.stat != null && u.per != null : u.weapon != null), {
    error: 'stat upgrades need stat+per; weapon upgrades need weapon',
  });
export type Upgrade = z.infer<typeof UpgradeSchema>;

// ----------------------------------------------------------------- drafts

/** In-run tiered upgrades, drafted pick-1-of-3 on XP level-up. */
export const DraftStat = z.enum([
  'fireRate',
  'range',
  'companions',
  'hull',
  'shield',
  'pierce',
  'magnet',
  'poison',
  'explosive',
  'freeze',
  'damageReduction',
]);

export const DraftSchema = z
  .object({
    id: Id,
    name: z.string().min(1),
    desc: z.string().min(1),
    stat: DraftStat,
    /** Effect per tier: fireRate/range/damageReduction fractional,
     *  hull/shield points, companions = drone count. */
    per: z.number().positive(),
    /** Secondary effect per tier (shield regen, shield piercing, or poison DPS). */
    per2: z.number().min(0).optional(),
    maxTier: z.number().int().min(1).max(5).default(3),
  })
  .refine((d) => !['shield', 'pierce', 'poison'].includes(d.stat) || d.per2 !== undefined, {
    error: 'shield/pierce/poison drafts need per2',
  });
export type Draft = z.infer<typeof DraftSchema>;

// ---------------------------------------------------------------- missions

export const WaveSchema = z.object({
  /** Mission clock (seconds) at which the wave spawns. */
  at: z.number().min(0),
  spawns: z
    .array(
      z.object({
        enemy: Id,
        count: z.number().int().min(1).max(24),
        formation: z.enum(['line', 'vee', 'random']).default('random'),
      }),
    )
    .min(1),
});

export const MissionSchema = z.object({
  id: Id,
  name: z.string().min(1),
  biome: Id,
  boss: Id,
  /** Multiplier for boss hull, shield capacity and shield regeneration. */
  bossDurability: z.number().positive().default(1),
  waves: z.array(WaveSchema).min(1),
});
export type Mission = z.infer<typeof MissionSchema>;
export type Wave = z.infer<typeof WaveSchema>;
