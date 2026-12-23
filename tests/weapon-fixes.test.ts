import { describe, expect, it } from 'vitest';
import { content } from '../src/content/registry';
import { collide } from '../src/sim/collision';
import { spawnEnemy } from '../src/sim/director';
import { stepPlayers } from '../src/sim/systems';
import {
  addPlayer,
  createWorld,
  MISSILE_RULES_VERSION,
  SIM_RULES_VERSION,
  type Bullet,
  type InputState,
  type World,
} from '../src/sim/world';

const NO_INPUT: InputState = {
  up: false,
  down: false,
  left: false,
  right: false,
  fire: false,
  alt: false,
  power: false,
};

function freshWorld(rulesVersion: number): World {
  const world = createWorld(991);
  world.rulesVersion = rulesVersion;
  const player = addPlayer(world, 'p1', 'raptor');
  player.weapons.length = 0;
  return world;
}

function spawnSegmented(world: World) {
  const enemy = spawnEnemy(world, content.enemies.get('centipede')!, 0, -8);
  enemy.shield = 0;
  enemy.maxShield = 0;
  enemy.shieldRegen = 0;
  enemy.armor = 0;
  return enemy;
}

function parkedVulcan(world: World, x: number, z: number, damage: number): void {
  const bullet: Bullet = {
    x,
    z,
    vx: 0,
    vz: 0,
    damage,
    radius: 0.2,
    life: 1,
    owner: 'player',
    weaponId: 'vulcan',
    pierceLeft: 0,
    shieldPierce: 0,
    hp: 0,
    interceptCd: 0,
    homing: 0,
    hit: [],
    color: '#ffffff',
    size: 0.1,
    dead: false,
  };
  world.bullets.push(bullet);
}

function segmentedPoisonT(rulesVersion: number): number {
  const world = freshWorld(rulesVersion);
  const shooter = world.players[0]!;
  shooter.stats.poisonDps = 10;
  shooter.stats.poisonChance = 1;
  const enemy = spawnSegmented(world);
  parkedVulcan(world, enemy.x, enemy.z, 1);
  collide(world);
  return enemy.poisonT;
}

function finalSegmentBlast(rulesVersion: number): {
  dead: boolean;
  bystanderHp: number;
  before: number;
  blast: boolean;
} {
  const world = freshWorld(rulesVersion);
  world.players[0]!.stats.explosive = 16;
  const enemy = spawnSegmented(world);
  const bystander = spawnEnemy(world, content.enemies.get('wasp')!, 1, -8);
  bystander.shield = 0;
  bystander.maxShield = 0;
  bystander.shieldRegen = 0;
  for (const segment of enemy.segments.slice(0, -1)) segment.dead = true;
  enemy.segments[enemy.segments.length - 1]!.hp = 1;
  const before = bystander.hp;
  parkedVulcan(world, enemy.x, enemy.z, 50);
  collide(world);
  return {
    dead: enemy.dead,
    bystanderHp: bystander.hp,
    before,
    blast: world.events.some((event) => event.t === 'blast'),
  };
}

function beamDamage(rulesVersion: number, damageMult: number, prism = false): number {
  const world = freshWorld(rulesVersion);
  const player = world.players[0]!;
  player.weapons = prism ? [] : ['ray'];
  player.stats.damageMult = damageMult;
  player.beamEnergy.ray = 100;
  player.beamCooldowns.ray = 0;
  player.beamTick = 0;
  if (prism) player.rayT = 1;
  const enemy = spawnEnemy(world, content.enemies.get('wasp')!, player.x, player.z - 4);
  enemy.shield = 0;
  enemy.maxShield = 0;
  enemy.shieldRegen = 0;
  const before = enemy.hp;
  stepPlayers(world, 0.1, { p1: NO_INPUT });
  return before - enemy.hp;
}

describe('segmented Vulcan hit effects', () => {
  it('applies poison to a segmented target in the corrected rules', () => {
    expect(segmentedPoisonT(SIM_RULES_VERSION)).toBeGreaterThan(0);
  });

  it('retains the legacy segmented poison behavior for older replays', () => {
    expect(segmentedPoisonT(MISSILE_RULES_VERSION)).toBe(0);
  });

  it('detonates an explosive Vulcan kill of the final segment', () => {
    const result = finalSegmentBlast(SIM_RULES_VERSION);

    expect(result.dead).toBe(true);
    expect(result.bystanderHp).toBeLessThan(result.before);
    expect(result.blast).toBe(true);
  });

  it('retains the legacy final-segment blast behavior for older replays', () => {
    const result = finalSegmentBlast(MISSILE_RULES_VERSION);

    expect(result.dead).toBe(true);
    expect(result.bystanderHp).toBe(result.before);
    expect(result.blast).toBe(false);
  });
});

describe('beam damage scaling', () => {
  it('applies player damage upgrades to an equipped beam in the corrected rules', () => {
    expect(beamDamage(SIM_RULES_VERSION, 2)).toBeCloseTo(12.4, 6);
  });

  it('applies player damage upgrades to the Prism Lance power-up beam', () => {
    expect(beamDamage(SIM_RULES_VERSION, 2, true)).toBeCloseTo(12.4, 6);
  });

  it('retains unscaled beam damage for older replays', () => {
    expect(beamDamage(MISSILE_RULES_VERSION, 2)).toBeCloseTo(6.2, 6);
  });
});
