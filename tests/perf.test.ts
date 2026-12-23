import { describe, expect, it } from 'vitest';
import { content } from '../src/content/registry';
import { collide } from '../src/sim/collision';
import { interceptShots } from '../src/sim/bullets';
import { spawnEnemy, startMission } from '../src/sim/director';
import { addPlayer, createWorld, type World } from '../src/sim/world';

/**
 * Perf regression guard (not a microbenchmark): build a dense field near
 * the game's ceilings — MAX_ENEMIES enemies and a full bullet screen —
 * and time collide()/interceptShots() with `performance.now()`. The
 * minimum over several runs is the least runner-noise-sensitive stat.
 * Budgets sit far above local medians so slow CI runners don't flake;
 * they catch algorithmic regressions (e.g. a quadratic blowup), not
 * 10% noise.
 */
// Local baselines (M-series, min of 20): collide ≈ 0.05 ms,
// interceptShots ≈ 0.13 ms. Shared CI runners measure ~11× slower
// (interceptShots ≈ 1.4 ms), so budgets are set from CI, not local:
// ~40× over the CI baseline still catches algorithmic blowups
// (a 4× regression would already fail).
const BUDGETS = {
  collideMs: 2,
  interceptMs: 5,
};

function denseWorld(): World {
  const world = createWorld(99);
  addPlayer(world, 'p1', 'allrounder');
  startMission(world);
  const defs = [...content.enemies.values()];
  // 32 enemies (the MAX_ENEMIES ceiling), spread across the field.
  for (let i = 0; i < 32; i++) {
    spawnEnemy(world, defs[i % defs.length]!, -20 + (i % 8) * 6, -40 + Math.floor(i / 8) * 12, 1);
  }
  // 128 player bullets + 128 enemy bullets parked mid-field.
  for (let i = 0; i < 128; i++) {
    world.bullets.push({
      x: -20 + (i % 8) * 6,
      z: -30 + Math.floor(i / 8) * 4,
      vx: 0,
      vz: 0,
      damage: 1,
      radius: 0.2,
      life: 10,
      owner: 'player',
      weaponId: 'vulcan',
      pierceLeft: 0,
      shieldPierce: 0,
      hp: 1,
      interceptCd: 0,
      homing: 0,
      hit: [],
      color: '#ffffff',
      size: 0.1,
      dead: false,
    });
  }
  for (let i = 0; i < 128; i++) {
    world.eBullets.push({
      x: -20 + (i % 8) * 6,
      z: -30 + Math.floor(i / 8) * 4,
      vx: 0,
      vz: 0,
      damage: 1,
      radius: 0.2,
      life: 10,
      owner: 'enemy',
      weaponId: 'pulse',
      pierceLeft: 0,
      shieldPierce: 0,
      hp: 1,
      interceptCd: 0,
      homing: 0,
      hit: [],
      color: '#ff0000',
      size: 0.1,
      dead: false,
    });
  }
  return world;
}

/**
 * Time `fn` on a freshly built world each iteration — collide() mutates
 * (kills enemies, spends bullets), so reusing one world would measure
 * an ever-emptier field. Setup cost stays outside the timing.
 */
function minMs(factory: () => World, fn: (world: World) => void, iterations: number): number {
  let best = Infinity;
  for (let i = 0; i < iterations; i++) {
    const world = factory();
    const t0 = performance.now();
    fn(world);
    best = Math.min(best, performance.now() - t0);
  }
  return best;
}

describe('perf budgets (dense field)', () => {
  it(`collide() stays under ${BUDGETS.collideMs} ms`, () => {
    const ms = minMs(denseWorld, collide, 20);
    console.log('collide min ms:', ms.toFixed(3));
    expect(ms).toBeLessThan(BUDGETS.collideMs);
  });

  it(`interceptShots() stays under ${BUDGETS.interceptMs} ms`, () => {
    // Energy rounds (hp 0) never die on interception, so every pair is
    // scanned on every run — the O(bullets × eBullets) worst case.
    const ms = minMs(
      () => {
        const world = denseWorld();
        for (const b of [...world.bullets, ...world.eBullets]) b.hp = 0;
        return world;
      },
      interceptShots,
      20,
    );
    console.log('interceptShots min ms:', ms.toFixed(3));
    expect(ms).toBeLessThan(BUDGETS.interceptMs);
  });
});
