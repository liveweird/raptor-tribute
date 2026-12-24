import { describe, expect, it } from 'vitest';
import { content } from '../src/content/registry';
import { spawnEnemy, startMission } from '../src/sim/director';
import { STEP } from '../src/sim/sim';
import { addPlayer, createWorld } from '../src/sim/world';
import { disarm, tick } from './helpers';
import { bulletAt } from './helpers';

function worldFor() {
  const world = createWorld(7);
  const p = addPlayer(world, 'p1', 'allrounder');
  startMission(world);
  world.props.length = 0;
  disarm(world);
  tick(world, 2); // spawn invulnerability
  return { world, p };
}

describe('enemy taxonomy', () => {
  it('popcorn is weak and sine-weaving', () => {
    const d = content.enemies.get('popcorn')!;
    expect(d.hull).toBeLessThan(20);
    expect(d.pattern.kind).toBe('sine');
  });

  it('strafer slides horizontally and retreats', () => {
    const { world } = worldFor();
    const e = spawnEnemy(world, content.enemies.get('strafer')!, 0, -10, 1);
    const x0 = e.x;
    tick(world, 1);
    expect(Math.abs(e.x - x0)).toBeGreaterThan(2);
    const zAtSlide = e.z;
    tick(world, 6); // past one full period: retreating
    expect(e.z).toBeLessThan(zAtSlide + 2);
  });

  it('cruiser front shield blocks frontal fire, flank fire bypasses', () => {
    const { world } = worldFor();
    const e = spawnEnemy(world, content.enemies.get('cruiser')!, 0, -10, 1);
    const hp0 = e.hp;
    bulletAt(world, 0, -10.9, 10, {}); // just above the cruiser: rear approach, bypasses
    tick(world, STEP);
    expect(e.hp).toBeLessThan(hp0);
    // Frontal: bullet below the cruiser (player side) hits the shield.
    const shield0 = e.shield;
    const hp1 = e.hp;
    bulletAt(world, 0, -9.1, 10, {});
    tick(world, STEP);
    expect(e.shield).toBeLessThan(shield0);
    expect(e.hp).toBe(hp1);
  });

  it('repair drone heals a damaged neighbour', () => {
    const { world } = worldFor();
    const heavy = spawnEnemy(world, content.enemies.get('bulwark')!, 0, -10, 1);
    heavy.hp = 50;
    spawnEnemy(world, content.enemies.get('repair_drone')!, 2, -10, 1);
    tick(world, 1);
    expect(heavy.hp).toBeGreaterThan(50);
  });

  it('barge has four destructible gun segments; carrier has hangars', () => {
    expect(content.enemies.get('barge')!.segments.filter((s) => s.role === 'gun').length).toBe(4);
    expect(content.enemies.get('carrier')!.segments.filter((s) => s.role === 'hangar').length).toBe(
      2,
    );
  });
});
