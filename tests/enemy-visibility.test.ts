import { describe, expect, it } from 'vitest';
import { content } from '../src/content/registry';
import { spawnEnemy } from '../src/sim/director';
import { STEP } from '../src/sim/sim';
import { stepEnemies } from '../src/sim/systems';
import { addPlayer, createWorld } from '../src/sim/world';

function setup(enemyId: string) {
  const world = createWorld();
  const player = addPlayer(world, 'p1', 'allrounder');
  player.x = world.bounds.maxX - player.ship.radius;
  player.z = 5;
  player.invuln = 0;
  const enemy = spawnEnemy(world, content.enemies.get(enemyId)!, world.bounds.maxX + 0.1, 0);
  enemy.fireTimer = 0;
  return { world, player, enemy };
}

describe('enemy firing boundaries', () => {
  it('cancels a queued volley when its shooter exits the playfield', () => {
    const { world, enemy } = setup('wasp');
    enemy.burstQueue = 2;
    enemy.burstTimer = 0;
    stepEnemies(world, STEP);
    expect(world.eBullets).toHaveLength(0);
    expect(enemy.burstQueue).toBe(0);

    enemy.x = 0;
    stepEnemies(world, STEP);
    expect(world.eBullets).toHaveLength(1);
  });

  it('cancels an active laser at the edge and requires a fresh warning on re-entry', () => {
    const { world, player, enemy } = setup('sniper');
    enemy.laserPhase = 2;
    enemy.laserT = 0.5;
    enemy.laserTick = 0.1;
    const hull = player.hull;
    stepEnemies(world, STEP);
    expect(player.hull).toBe(hull);
    expect(enemy.laserPhase).toBe(0);
    expect(enemy.laserTick).toBe(0);

    enemy.x = player.x;
    enemy.fireTimer = 0;
    stepEnemies(world, STEP);
    expect(enemy.laserPhase).toBe(1);
    expect(player.hull).toBe(hull);
  });

  it('holds a spiral volley and segmented guns until their emitters enter', () => {
    const spiral = setup('pinwheel');
    spiral.enemy.baseX = spiral.world.bounds.maxX + 40;
    spiral.enemy.spiralTimer = 0;
    stepEnemies(spiral.world, STEP);
    expect(spiral.world.eBullets).toHaveLength(0);
    spiral.enemy.baseX = 0;
    stepEnemies(spiral.world, STEP);
    expect(spiral.world.eBullets.length).toBeGreaterThan(0);

    const train = setup('twinfang');
    const guns = train.enemy.segments.filter((segment) => segment.def.role === 'gun');
    expect(guns).not.toHaveLength(0);
    for (const gun of guns) gun.fireTimer = 0;
    stepEnemies(train.world, STEP);
    expect(train.world.eBullets).toHaveLength(0);
    train.enemy.x = 0;
    stepEnemies(train.world, STEP);
    expect(train.world.eBullets.length).toBeGreaterThan(0);
  });
});
