import { describe, expect, it } from 'vitest';
import { content } from '../src/content/registry';
import { spawnEnemy, startMission } from '../src/sim/director';
import { spawnVolley } from '../src/sim/weapons';
import { addPlayer, createWorld } from '../src/sim/world';
import { applyPowerUpOnPickup } from '../src/sim/systems';
import { disarm, tick } from './helpers';

function worldFor() {
  const world = createWorld(99);
  const p = addPlayer(world, 'p1', 'allrounder');
  startMission(world);
  world.props.length = 0;
  disarm(world);
  tick(world, 2);
  return { world, p };
}

describe('new power-ups fire on pickup', () => {
  it('phase grants invulnerability; hyper doubles speed and fire rate', () => {
    const { world, p } = worldFor();
    applyPowerUpOnPickup(world, p, 'phase');
    expect(p.invuln).toBeGreaterThan(0);
    applyPowerUpOnPickup(world, p, 'hyper');
    expect(p.hyperT).toBe(8);
    p.weapons = ['vulcan'];
    tick(world, 0.1);
    expect(world.bullets.length).toBeGreaterThan(0);
  });

  it('emp vaporizes enemy fire into score', () => {
    const { world, p } = worldFor();
    const wasp = content.enemies.get('wasp')!;
    spawnEnemy(world, wasp, 0, -10, 1);
    tick(world, 1);
    expect(world.eBullets.length).toBeGreaterThan(0);
    const score0 = world.run.score;
    applyPowerUpOnPickup(world, p, 'emp');
    expect(world.eBullets.every((b) => b.dead)).toBe(true);
    expect(world.run.score).toBeGreaterThan(score0);
  });

  it('repair heals hull, or scores at full health', () => {
    const { world, p } = worldFor();
    p.hull = 50;
    applyPowerUpOnPickup(world, p, 'repair');
    expect(p.hull).toBe(90);
    p.hull = p.maxHull;
    const score0 = world.run.score;
    applyPowerUpOnPickup(world, p, 'repair');
    expect(world.run.score).toBe(score0 + 500);
  });

  it('bounty doubles kill score and resets on a hit', () => {
    const { world, p } = worldFor();
    applyPowerUpOnPickup(world, p, 'bounty');
    expect(p.bountyT).toBe(15);
    const wasp = content.enemies.get('wasp')!;
    const e = spawnEnemy(world, wasp, 0, -10, 1);
    e.hp = 1;
    const score0 = world.run.score;
    spawnVolley(world, {
      x: 0,
      z: -9,
      angle: -Math.PI / 2,
      weapon: content.weapons.get('vulcan')!,
      owner: 'player',
      shooterId: 'p1',
    });
    tick(world, 0.2);
    expect(world.run.score).toBeGreaterThan(score0 + 100);
  });

  it('regen shield, magnet and scrap shield set their timers', () => {
    const { world, p } = worldFor();
    applyPowerUpOnPickup(world, p, 'regen_shield');
    expect(p.shieldBoostT).toBe(10);
    applyPowerUpOnPickup(world, p, 'magnet');
    expect(p.magnetT).toBe(10);
    applyPowerUpOnPickup(world, p, 'scrap_shield');
    expect(p.scrapShieldT).toBe(10);
  });
});
