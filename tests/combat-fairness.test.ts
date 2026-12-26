import { describe, expect, it } from 'vitest';
import { content } from '../src/content/registry';
import { rollDraftOptions } from '../src/sim/drafts';
import { spawnEnemy } from '../src/sim/director';
import { applyPowerUpOnPickup, stepPlayers } from '../src/sim/systems';
import {
  addPlayer,
  createWorld,
  refreshPlayerStats,
  shieldCap,
  SHIELD_PICKUP,
  type InputState,
} from '../src/sim/world';

const IDLE: InputState = {
  up: false,
  down: false,
  left: false,
  right: false,
  fire: false,
  alt: false,
  power: false,
};

describe('loadout-aware draft fairness', () => {
  it('never gives the beam-only Surveyor an unusable initial draft', () => {
    for (let seed = 1; seed <= 100; seed++) {
      const world = createWorld(seed);
      addPlayer(world, 'p1', 'engineering');
      const offered = rollDraftOptions(world);
      expect(offered).toHaveLength(3);
      expect(offered).not.toContain('range_finder');
      expect(offered).not.toContain('venom');
      expect(offered).not.toContain('explosive_rounds');
      expect(offered).not.toContain('cryo');
    }
  });

  it('uses any living co-op loadout, but not a dead seat, for specialized drafts', () => {
    const world = createWorld(9);
    const surveyor = addPlayer(world, 'p1', 'engineering');
    const gunner = addPlayer(world, 'p2', 'allrounder');
    for (const draft of content.allDrafts) {
      if (draft.id !== 'venom') world.run.draftLevels[draft.id] = draft.maxTier;
    }
    expect(rollDraftOptions(world)).toEqual(['venom']);
    gunner.alive = false;
    expect(rollDraftOptions(world)).toEqual([]);
    surveyor.alive = false;
  });
});

function beamDamage(fireRateMult: number, hyper = false): { damage: number; energy: number } {
  const world = createWorld(4);
  const player = addPlayer(world, 'p1', 'allrounder');
  player.weapons = ['ray'];
  player.stats.fireRateMult = fireRateMult;
  player.hyperT = hyper ? 1 : 0;
  const enemy = spawnEnemy(world, content.enemies.get('wasp')!, player.x, player.z - 4);
  enemy.hp = enemy.maxHp = 1000;
  enemy.shield = enemy.maxShield = 0;
  const before = enemy.hp;
  stepPlayers(world, 0.1, { p1: IDLE });
  return { damage: before - enemy.hp, energy: player.beamEnergy.ray! };
}

describe('beam output fairness', () => {
  it('applies fire-rate and Hyper exactly once without scaling energy drain', () => {
    const base = beamDamage(1);
    const upgraded = beamDamage(1.5);
    const hyper = beamDamage(1.5, true);
    expect(upgraded.damage).toBeCloseTo(base.damage * 1.5);
    expect(hyper.damage).toBeCloseTo(base.damage * 3);
    expect(upgraded.energy).toBeCloseTo(base.energy);
    expect(hyper.energy).toBeCloseTo(base.energy);
  });

  it('Prism cuts for all six seconds through an equipped ray lockout without double damage', () => {
    const world = createWorld(5);
    const player = addPlayer(world, 'p1', 'allrounder');
    player.weapons = ['ray'];
    player.beamEnergy.ray = 0;
    player.beamCooldowns.ray = 99;
    applyPowerUpOnPickup(world, player, 'ray');
    const enemy = spawnEnemy(world, content.enemies.get('wasp')!, player.x, player.z - 4);
    enemy.hp = enemy.maxHp = 100_000;
    enemy.shield = enemy.maxShield = 0;
    const before = enemy.hp;
    for (let i = 0; i < 60; i++) stepPlayers(world, 0.1, { p1: IDLE });
    const ray = content.weapons.get('ray')!;
    expect(before - enemy.hp).toBeCloseTo(ray.damage * 6, 5);
    expect(player.rayT).toBeCloseTo(0, 10);
    expect(player.beamEnergy.ray).toBe(ray.energy);
  });

  it('uses the same damage clock for two distinct active beams', () => {
    const world = createWorld(6);
    const player = addPlayer(world, 'p1', 'engineering');
    applyPowerUpOnPickup(world, player, 'ray');
    const enemy = spawnEnemy(world, content.enemies.get('wasp')!, player.x, player.z - 4);
    enemy.hp = enemy.maxHp = 1000;
    enemy.shield = enemy.maxShield = 0;
    const ray = content.weapons.get('ray')!;
    const miningLaser = content.weapons.get('mining_laser')!;
    for (let i = 0; i < 60; i++) stepPlayers(world, 1 / 60, { p1: IDLE });
    expect(1000 - enemy.hp).toBeCloseTo(ray.damage + miningLaser.damage, 5);
    expect(player.beam?.halfWidth).toBe(Math.max(ray.size, miningLaser.size));
  });
});

describe('shield capacity fairness', () => {
  it('adds permanent Aegis capacity without deleting scavenged shield', () => {
    const world = createWorld(6);
    const player = addPlayer(world, 'p1', 'allrounder');
    player.shield = SHIELD_PICKUP;
    world.run.draftLevels.aegis = 1;
    refreshPlayerStats(world);
    expect(shieldCap(player)).toBe(SHIELD_PICKUP + 15);
    expect(player.shield).toBe(SHIELD_PICKUP + 15);
  });

  it('clamps temporary overcharge to the persistent cap on expiry', () => {
    const world = createWorld(7);
    const player = addPlayer(world, 'p1', 'allrounder');
    world.run.draftLevels.aegis = 1;
    refreshPlayerStats(world);
    applyPowerUpOnPickup(world, player, 'regen_shield');
    player.shield = shieldCap(player);
    expect(player.shield).toBe(SHIELD_PICKUP * 2 + 15);
    stepPlayers(world, 10, { p1: IDLE });
    expect(player.shieldBoostT).toBe(0);
    expect(player.shield).toBe(shieldCap(player));
    expect(player.shield).toBe(SHIELD_PICKUP + 15);
  });
});
