import { describe, expect, it } from 'vitest';
import { content } from '../src/content/registry';
import { spawnEnemy, startMission } from '../src/sim/director';
import { STEP } from '../src/sim/sim';
import { spawnVolley } from '../src/sim/weapons';
import { addPlayer, createWorld } from '../src/sim/world';
import { disarm, tick } from './helpers';

function worldFor() {
  const world = createWorld(42);
  const p = addPlayer(world, 'p1', 'allrounder');
  startMission(world);
  world.props.length = 0;
  return { world, p };
}

describe('enemy weapons', () => {
  it('enemy flak arms on the player and bursts for damage', () => {
    const { world, p } = worldFor();
    disarm(world); // otherwise the player's own fire shoots the shell down
    const shell = content.weapons.get('e_flak')!;
    tick(world, 2); // spawn invulnerability wears off first
    const before = p.hull;
    spawnVolley(world, { x: p.x, z: p.z - 3, angle: Math.PI / 2, weapon: shell, owner: 'enemy' });
    tick(world, 0.5);
    expect(p.hull).toBeLessThan(before);
  });

  it('pinwheel fires rotating rings', () => {
    const { world } = worldFor();
    const def = content.enemies.get('pinwheel')!;
    const e = spawnEnemy(world, def, 0, -10, 1);
    e.spiralTimer = 0;
    tick(world, STEP);
    expect(world.eBullets.filter((b) => b.weaponId === 'e_orb').length).toBe(6);
  });

  it('shockwave ring scorches a player standing on its front', () => {
    const { world, p } = worldFor();
    const def = content.enemies.get('bulwark_ring')!;
    const e = spawnEnemy(world, def, p.x, p.z - 6, 1);
    e.spiralTimer = 0;
    const before = p.hull;
    tick(world, 3); // ring expands out to the player
    expect(p.hull).toBeLessThan(before);
  });

  it('sniper warns, then its beam damages a player in the corridor', () => {
    const { world, p } = worldFor();
    const def = content.enemies.get('sniper')!;
    const e = spawnEnemy(world, def, p.x, -10, 1);
    e.fireTimer = 0;
    tick(world, 0.7);
    expect(e.laserPhase).toBe(1); // warning line showing
    const before = p.hull;
    tick(world, 1.0);
    expect(e.laserPhase).toBe(2);
    expect(p.hull).toBeLessThan(before);
  });

  it('flakship and orbweaver use enemy flak and bounce guns', () => {
    expect(content.enemies.get('flakship')!.weapon).toBe('e_flak');
    expect(content.enemies.get('orbweaver')!.weapon).toBe('e_bounce');
    expect(content.weapons.get('e_bounce')!.behavior).toBe('bounce');
  });
});
