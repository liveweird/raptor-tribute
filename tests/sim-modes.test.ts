import { describe, expect, it } from 'vitest';
import { content } from '../src/content/registry';
import { hurtPlayer } from '../src/sim/damage';
import { currentMission, spawnBoss, spawnEnemy, startMission } from '../src/sim/director';
import { STEP } from '../src/sim/sim';
import { addPlayer, createWorld, refreshPlayerStats } from '../src/sim/world';
import { tick, bulletAt } from './helpers';

describe('difficulty levels', () => {
  it('the world defaults to pilot and accepts a chosen difficulty', () => {
    expect(createWorld(9).difficulty.id).toBe('pilot');
    expect(createWorld(9, 'ace').difficulty.id).toBe('ace');
    expect(content.allDifficulties.map((d) => d.id)).toEqual(['recruit', 'pilot', 'ace']);
  });

  it('waves spawn thicker on Ace and thinner on Recruit', () => {
    const countEnemies = (id: string): number => {
      const world = createWorld(9, id);
      addPlayer(world, 'p1', 'allrounder');
      startMission(world);
      tick(world, 3); // wave one lands at t=2
      return world.enemies.length;
    };
    expect(countEnemies('recruit')).toBeLessThan(countEnemies('pilot'));
    expect(countEnemies('pilot')).toBeLessThan(countEnemies('ace'));
  });

  it('difficulty scales the damage enemies deal', () => {
    const hullLost = (id: string): number => {
      const world = createWorld(9, id);
      addPlayer(world, 'p1', 'allrounder');
      const p = world.players[0]!;
      p.invuln = 0;
      hurtPlayer(world, p, 10);
      return p.maxHull - p.hull;
    };
    expect(hullLost('recruit')).toBeCloseTo(7);
    expect(hullLost('pilot')).toBeCloseTo(10);
    expect(hullLost('ace')).toBeCloseTo(13.5);
  });

  it('difficulty scales enemy and boss hulls', () => {
    const hullOf = (id: string): number => {
      const world = createWorld(9, id);
      addPlayer(world, 'p1', 'allrounder');
      const def = content.enemies.get('wasp')!;
      return spawnEnemy(world, def, 0, 0, 1).maxHp;
    };
    const base = content.enemies.get('wasp')!.hull;
    expect(hullOf('recruit')).toBe(Math.round(base * 0.8));
    expect(hullOf('pilot')).toBe(base);
    expect(hullOf('ace')).toBe(Math.round(base * 1.3));
  });

  it('segmented mobs scale piece by piece with difficulty', () => {
    const world = createWorld(9, 'ace');
    addPlayer(world, 'p1', 'allrounder');
    const def = content.enemies.get('centipede')!;
    const mob = spawnEnemy(world, def, 0, 0, 1);
    for (const s of mob.segments) {
      expect(s.maxHp).toBe(Math.round(s.def.hull * 1.3));
    }
  });

  it('the boss hull scales with difficulty too', () => {
    const bossHp = (id: string): number => {
      const world = createWorld(9, id);
      addPlayer(world, 'p1', 'allrounder');
      startMission(world);
      spawnBoss(world);
      return world.boss!.maxHp;
    };
    const base = content.bosses.get(currentMission(createWorld(9)).boss)!.hull;
    expect(bossHp('pilot')).toBe(base);
    expect(bossHp('ace')).toBe(Math.round(base * 1.3));
  });
});
describe('hangar loadouts', () => {
  it('the Ironhide plating rides on the hull and survives a refresh', () => {
    const world = createWorld(1234);
    const p = addPlayer(world, 'p1', 'allrounder', 30);
    expect(p.maxHull).toBe(p.stats.maxHull + 30);
    expect(p.hull).toBe(p.maxHull);
    // A shop purchase re-derives stats: the plating must not evaporate.
    world.run.upgradeLevels.armor = 1;
    refreshPlayerStats(world);
    expect(p.maxHull).toBe(p.stats.maxHull + 30);
    expect(p.hull).toBe(p.maxHull); // grew with the plating, never healed
  });

  it('a plain launch carries no plating', () => {
    const world = createWorld(1234);
    const p = addPlayer(world, 'p1', 'allrounder');
    expect(p.metaHull).toBe(0);
    expect(p.maxHull).toBe(p.stats.maxHull);
  });
});
describe('challenge modes', () => {
  it('Iron Wing toughens hulls and fattens the purse', () => {
    const world = createWorld(1234, 'pilot', 'iron_wing');
    addPlayer(world, 'p1', 'allrounder');
    startMission(world);
    const def = content.enemies.get('wasp')!;
    const e = spawnEnemy(world, def, -4, -14, 1);
    expect(e.maxHp).toBe(Math.round(def.hull * 1.3));
    const s0 = world.run.score;
    bulletAt(world, e.x, e.z, 999, { hp: 0 });
    tick(world, STEP);
    expect(e.dead).toBe(true);
    expect(world.run.score - s0).toBe(Math.round(def.score * 1.5));
  });

  it('Standard flies by the book', () => {
    const world = createWorld(1234);
    addPlayer(world, 'p1', 'allrounder');
    startMission(world);
    const def = content.enemies.get('wasp')!;
    const e = spawnEnemy(world, def, -4, -14, 1);
    expect(e.maxHp).toBe(def.hull);
    const s0 = world.run.score;
    bulletAt(world, e.x, e.z, 999, { hp: 0 });
    tick(world, STEP);
    expect(world.run.score - s0).toBe(def.score);
  });
});
