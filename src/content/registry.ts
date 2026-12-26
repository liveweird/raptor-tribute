/**
 * The content registry: one validated, cross-referenced view over every
 * data file. Import `content` — never the data files directly — so that
 * every consumer gets the same validated contract.
 *
 * Validation happens at module load: a bad entry throws immediately with
 * the offending id, in dev and in CI (the contract test exercises this).
 */
import { BIOMES, biomeById } from './data/biomes';
import { bossModuleById } from './data/boss-modules';
import { BOSSES, bossById } from './data/bosses';
import { DIFFICULTIES, difficultyById } from './data/difficulties';
import { DRAFTS, draftById } from './data/drafts';
import { ENEMIES, enemyById } from './data/enemies';
import { MISSIONS, missionById } from './data/missions';
import { POWERUPS, powerUpById } from './data/powerups';
import { PROPS, propById } from './data/props';
import { SHIPS, shipById } from './data/ships';
import { UPGRADES, upgradeById } from './data/upgrades';
import { WEAPONS, weaponById } from './data/weapons';
import { ChallengeSchema } from './schemas';
import type {
  Biome,
  Boss,
  Challenge,
  Difficulty,
  Draft,
  Enemy,
  Mission,
  PowerUp,
  Prop,
  Ship,
  Upgrade,
  Weapon,
} from './schemas';
export type { Challenge } from './schemas';

export interface Content {
  weapons: ReadonlyMap<string, Weapon>;
  ships: ReadonlyMap<string, Ship>;
  enemies: ReadonlyMap<string, Enemy>;
  bosses: ReadonlyMap<string, Boss>;
  props: ReadonlyMap<string, Prop>;
  biomes: ReadonlyMap<string, Biome>;
  upgrades: ReadonlyMap<string, Upgrade>;
  missions: ReadonlyMap<string, Mission>;
  /** Rogue-lite draft pool (pick-1-of-3 on XP level-up). */
  drafts: ReadonlyMap<string, Draft>;
  /** Triggerable power-ups; array order is the Space-key activation priority. */
  powerUps: ReadonlyMap<string, PowerUp>;
  /** Difficulty levels; array order is the title-screen selector order. */
  difficulties: ReadonlyMap<string, Difficulty>;
  /** Flat lists, handy for iteration/spawning. */
  allUpgrades: readonly Upgrade[];
  allEnemies: readonly Enemy[];
  allDrafts: readonly Draft[];
  allPowerUps: readonly PowerUp[];
  allDifficulties: readonly Difficulty[];
  allShips: readonly Ship[];
  challenges: ReadonlyMap<string, Challenge>;
  allChallenges: readonly Challenge[];
}

/** Challenge modes, in title-screen cycle order. */
export const CHALLENGES: Challenge[] = [
  { id: 'standard', name: 'Standard', desc: 'The rules as written.', enemyHp: 1, score: 1 },
  {
    id: 'iron_wing',
    name: 'Iron Wing',
    desc: 'Enemies hold +30% hull; every kill pays ×1.5.',
    enemyHp: 1.3,
    score: 1.5,
  },
  {
    id: 'bounty',
    name: 'Bounty Run',
    desc: 'Tougher hulls, double the pay.',
    enemyHp: 1.15,
    score: 2,
  },
].map((challenge) => ChallengeSchema.parse(challenge));

function fail(what: string, detail: string): never {
  throw new Error(`[content] ${what}: ${detail}`);
}

function uniqueIds(kind: string, ids: string[]): void {
  const seen = new Set<string>();
  for (const id of ids) {
    if (seen.has(id)) fail(kind, `duplicate id "${id}"`);
    seen.add(id);
  }
}

function requireRef(
  kind: string,
  what: string,
  ref: string | undefined,
  map: ReadonlyMap<string, unknown>,
): void {
  if (ref === undefined) return;
  if (!map.has(ref)) fail(kind, `references unknown "${ref}" (${what})`);
}

/** Enemy-side volleys go through spawnVolley, which drops beam weapons —
 *  a beam gun on an enemy/segment/boss phase would silently never fire. */
function noBeam(kind: string, what: string, ref: string | undefined): void {
  if (ref !== undefined && weaponById.get(ref)?.kind === 'beam') {
    fail(kind, `${ref} is a beam weapon and cannot arm ${what}`);
  }
}

function validateWeaponFamilies(): void {
  const physical = new Set(['rocket', 'homing', 'bomb', 'mine', 'railgun', 'flak', 'drone']);
  const energy = new Set(['laser', 'wave', 'torpedo', 'plasma']);
  for (const weapon of WEAPONS) {
    if (physical.has(weapon.family) && weapon.hp === 0)
      fail('weapon', `${weapon.id} is physical and needs projectile HP`);
    if (energy.has(weapon.family) && weapon.hp !== 0)
      fail('weapon', `${weapon.id} is energy and cannot have projectile HP`);
    if (weapon.family === 'homing' && (weapon.kind !== 'missile' || weapon.homing <= 0))
      fail('weapon', `${weapon.id} needs missile steering`);
    if (weapon.split) {
      const child = weaponById.get(weapon.split.weapon);
      if (weapon.behavior !== 'bomb' || !child || child.kind === 'beam' || child.split)
        fail('weapon', `${weapon.id} needs a non-splitting projectile as its bomb payload`);
    }
  }
}

/** Cross-reference + invariant checks beyond per-entry schemas. */
function validateCrossReferences(): void {
  uniqueIds(
    'challenge',
    CHALLENGES.map((challenge) => challenge.id),
  );
  uniqueIds(
    'weapon',
    WEAPONS.map((w) => w.id),
  );
  uniqueIds(
    'ship',
    SHIPS.map((s) => s.id),
  );
  uniqueIds(
    'enemy',
    ENEMIES.map((e) => e.id),
  );
  uniqueIds(
    'boss',
    BOSSES.map((b) => b.id),
  );
  uniqueIds(
    'prop',
    PROPS.map((p) => p.id),
  );
  uniqueIds(
    'biome',
    BIOMES.map((b) => b.id),
  );
  uniqueIds(
    'upgrade',
    UPGRADES.map((u) => u.id),
  );
  uniqueIds(
    'mission',
    MISSIONS.map((m) => m.id),
  );
  uniqueIds(
    'draft',
    DRAFTS.map((d) => d.id),
  );
  uniqueIds(
    'powerup',
    POWERUPS.map((p) => p.id),
  );
  uniqueIds(
    'difficulty',
    DIFFICULTIES.map((d) => d.id),
  );

  for (const s of SHIPS) {
    for (const w of s.defaultWeapons)
      requireRef('ship', `defaultWeapons of ${s.id}`, w, weaponById);
  }
  for (const e of ENEMIES) {
    requireRef('enemy', `weapon of ${e.id}`, e.weapon, weaponById);
    // A beam weapon is legal on an enemy only via the telegraphed-laser state.
    if (!e.laser) noBeam('enemy', `weapon of ${e.id}`, e.weapon);
    if (e.weapon && e.fireRate === undefined) fail('enemy', `${e.id} has a weapon but no fireRate`);
    for (const s of e.segments) {
      requireRef('enemy', `segment weapon of ${e.id}`, s.weapon, weaponById);
      noBeam('enemy', `segment weapon of ${e.id}`, s.weapon);
      requireRef('enemy', `hangar launch of ${e.id}`, s.launchEnemy, enemyById);
      if (s.launchEnemy === e.id) fail('enemy', `${e.id} cannot launch itself`);
      if (s.launchEnemy && bossModuleById.has(s.launchEnemy))
        fail('enemy', `${e.id} cannot launch a boss module`);
    }
    for (const d of e.drops) {
      requireRef('enemy', `powerup drop of ${e.id}`, d.powerUp, powerUpById);
    }
  }
  for (const b of BOSSES) {
    for (const module of b.modules) {
      requireRef('boss', `module of ${b.id}`, module.enemy, bossModuleById);
    }
    let prev = 2;
    for (const [i, ph] of b.phases.entries()) {
      requireRef('boss', `phase ${i} weapon of ${b.id}`, ph.weapon, weaponById);
      noBeam('boss', `phase ${i} weapon of ${b.id}`, ph.weapon);
      if (i === 0 && ph.at !== 1) fail('boss', `${b.id}: first phase must start at at=1`);
      if (ph.at >= prev) fail('boss', `${b.id}: phase thresholds must descend (phase ${i})`);
      prev = ph.at;
    }
  }
  for (const p of PROPS) {
    for (const d of p.drops) {
      if (d.kind === 'credit' && d.chance <= 0) fail('prop', `${p.id}: useless credit drop`);
    }
  }
  for (const u of UPGRADES) {
    requireRef('upgrade', `weapon of ${u.id}`, u.weapon, weaponById);
    if (u.kind === 'weapon' && u.maxLevel !== 1)
      fail('upgrade', `${u.id}: weapon unlocks are one-time`);
  }
  for (const b of BIOMES) {
    for (const p of b.props) requireRef('biome', `prop of ${b.id}`, p.prop, propById);
  }
  for (const m of MISSIONS) {
    requireRef('mission', `biome of ${m.id}`, m.biome, biomeById);
    requireRef('mission', `boss of ${m.id}`, m.boss, bossById);
    for (const w of m.waves) {
      for (const s of w.spawns) {
        requireRef('mission', `enemy of wave in ${m.id}`, s.enemy, enemyById);
        if (bossModuleById.has(s.enemy))
          fail('mission', `${m.id} cannot spawn a boss module in a wave`);
        if (s.enemy === 'pincer' && (s.count !== 2 || s.formation !== 'line'))
          fail('mission', `${m.id} must spawn Pincer Fighters in a line of two`);
      }
    }
    // Waves should be scheduled in ascending order.
    for (let i = 1; i < m.waves.length; i++) {
      const wave = m.waves[i];
      const prev = m.waves[i - 1];
      if (wave && prev && wave.at < prev.at)
        fail('mission', `${m.id}: waves must be time-ascending`);
    }
  }
}

validateCrossReferences();
validateWeaponFamilies();

const challengeById = new Map(CHALLENGES.map((c) => [c.id, c]));

export const content: Content = {
  weapons: weaponById,
  ships: shipById,
  enemies: enemyById,
  bosses: bossById,
  props: propById,
  biomes: biomeById,
  upgrades: upgradeById,
  missions: missionById,
  drafts: draftById,
  powerUps: powerUpById,
  difficulties: difficultyById,
  allUpgrades: UPGRADES,
  allEnemies: ENEMIES,
  allDrafts: DRAFTS,
  allPowerUps: POWERUPS,
  allDifficulties: DIFFICULTIES,
  allShips: SHIPS,
  challenges: challengeById,
  allChallenges: CHALLENGES,
};
