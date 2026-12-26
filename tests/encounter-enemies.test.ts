import { describe, expect, it } from 'vitest';
import { content } from '../src/content/registry';
import { damageEnemy } from '../src/sim/damage';
import { currentMission, directorUpdate, hpScale, spawnEnemy } from '../src/sim/director';
import { pincerHeading, stepDebrisTugs } from '../src/sim/encounter-enemies';
import { worldHash } from '../src/sim/replay';
import { STEP } from '../src/sim/sim';
import { createWorld, type World } from '../src/sim/world';
import { disarm, freshWorld, tick } from './helpers';

function quietField(): World {
  const world = freshWorld();
  disarm(world);
  world.director.phase = 'boss';
  world.props.length = 0;
  return world;
}

describe('new encounter enemy roles', () => {
  it('projects one finite shield, keeps native shields, and releases it on tender death', () => {
    const world = quietField();
    const tender = spawnEnemy(world, content.enemies.get('shield_tender')!, 0, -8);
    const escort = spawnEnemy(world, content.enemies.get('sentry')!, 2, -8);
    const shielded = spawnEnemy(world, content.enemies.get('bulwark')!, 0, -8);
    const nativeShield = shielded.shield;
    tick(world, STEP);

    expect(escort.shieldTenderId).toBe(tender.id);
    expect(escort.shield).toBe(42);
    expect(shielded.shieldTenderId).toBeUndefined();
    expect(shielded.shield).toBe(nativeShield);
    const hull = escort.hp;

    damageEnemy(world, escort, 10, 0, content.weapons.get('ray'));
    expect(escort.shield).toBe(26);
    expect(escort.hp).toBe(hull);
    damageEnemy(world, escort, 10, 0, content.weapons.get('railgun'));
    expect(escort.shield).toBe(26);
    expect(escort.hp).toBe(hull - 10);

    damageEnemy(world, tender, tender.hp);
    expect(escort.shield).toBe(0);
    expect(escort.maxShield).toBe(0);
    expect(shielded.shield).toBe(nativeShield);
  });

  it('scales the projected pool with enemy difficulty, sector and challenge', () => {
    const world = createWorld(5, 'ace', 'iron_wing');
    world.run.sector = 3;
    world.director.phase = 'boss';
    spawnEnemy(world, content.enemies.get('shield_tender')!, 0, -8);
    const escort = spawnEnemy(world, content.enemies.get('sentry')!, 2, -8);

    tick(world, STEP);

    expect(escort.maxShield).toBe(
      Math.round(42 * hpScale(world) * world.difficulty.hp * world.challenge.enemyHp),
    );
  });

  it.each(['recruit', 'pilot', 'ace'])(
    'spawns a synchronized two-wing formation on %s',
    (difficulty) => {
      const world = createWorld(5, difficulty);
      world.run.missionIndex = [...content.missions.keys()].indexOf('ring_run');
      const waves = currentMission(world).waves;
      world.director.waveIndex = waves.findIndex((w) => w.spawns.some((s) => s.enemy === 'pincer'));
      world.director.clock = waves[world.director.waveIndex]!.at;
      directorUpdate(world, STEP);
      const pair = world.enemies.filter((e) => e.def.id === 'pincer');
      expect(pair).toHaveLength(2);
      expect(pair[0]!.x).toBeCloseTo(-pair[1]!.x);
      expect(pair[0]!.z).toBe(pair[1]!.z);
    },
  );

  it('brakes through a readable warning, fires on the displayed heading, and retreats', () => {
    const world = quietField();
    const mirror = quietField();
    const definition = content.enemies.get('pincer')!;
    const place = (field: World) => {
      const z = field.bounds.minZ + 5;
      return [-5.5, 5.5].map((x) => spawnEnemy(field, definition, x, z));
    };
    const pair = place(world);
    place(mirror);
    tick(world, 1);
    tick(mirror, 1);
    expect(pair.map((e) => e.laserPhase)).toEqual([1, 1]);
    expect(pair[0]!.z).toBe(world.bounds.minZ + 5);
    expect(world.eBullets.filter((b) => b.weaponId === 'pincer_dart')).toHaveLength(0);

    tick(world, 0.18);
    tick(mirror, 0.18);
    const volleys = world.eBullets.filter((b) => b.weaponId === 'pincer_dart');
    expect(volleys).toHaveLength(6);
    expect(Math.atan2(volleys[1]!.vz, volleys[1]!.vx)).toBeCloseTo(pincerHeading(pair[0]!));
    expect(Math.atan2(volleys[4]!.vz, volleys[4]!.vx)).toBeCloseTo(pincerHeading(pair[1]!));
    expect(worldHash(world)).toBe(worldHash(mirror));
    tick(world, 4);
    expect(world.enemies).toHaveLength(0);
  });

  it('warns before pulling live rocks and detaches when the tug is destroyed', () => {
    const world = freshWorld();
    const rock = world.props.find((p) => p.def.id === 'rock')!;
    rock.x = -4;
    rock.z = -9;
    world.props = [rock];
    const tug = spawnEnemy(world, content.enemies.get('debris_tug')!, 0, -9);
    tug.fireTimer = 0;
    stepDebrisTugs(world, STEP);
    expect(tug.towTargetId).toBe(rock.id);
    expect(tug.laserT).toBeGreaterThan(0.5);
    stepDebrisTugs(world, 0.4);
    expect(rock.x).toBe(-4);

    stepDebrisTugs(world, 0.3);
    stepDebrisTugs(world, STEP);
    expect(rock.x).toBeGreaterThan(-4);
    damageEnemy(world, tug, tug.hp);
    const x = rock.x;
    stepDebrisTugs(world, STEP);
    expect(rock.x).toBe(x);
  });
});
