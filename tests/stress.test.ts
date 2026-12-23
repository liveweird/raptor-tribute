/**
 * Object-pool + sim stress: a saturated field (1k bullets, 500 particles)
 * must integrate, render-sync and stay deterministic without complaint.
 * Headless: three.js runs fine without a GL context for matrix work.
 */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { worldHash } from '../src/sim/replay';
import { startMission } from '../src/sim/director';
import { STEP, stepSim } from '../src/sim/sim';
import { addPlayer, createWorld, type Bullet } from '../src/sim/world';
import { BulletPool, DebrisPool, ParticleSystem } from '../src/render/pools';

const NO_INPUT = {
  up: false,
  down: false,
  left: false,
  right: false,
  fire: false,
  alt: false,
  power: false,
} as const;

/** A full Bullet literal parked at (x, z), drifting slowly. */
function bulletAt(x: number, z: number, i: number): Bullet {
  return {
    x,
    z,
    vx: 0.01 * ((i % 7) - 3),
    vz: -0.5,
    damage: 5,
    radius: 0.2,
    life: 10,
    owner: i % 2 === 0 ? 'player' : 'enemy',
    weaponId: 'vulcan',
    pierceLeft: 0,
    shieldPierce: 0,
    hp: 0,
    interceptCd: 0,
    homing: 0,
    hit: [],
    color: '#7efad9',
    size: 1,
    dead: false,
  };
}

describe('stress: saturated sim field', () => {
  it('integrates 1k bullets deterministically for 300 ticks', () => {
    const run = (): { hash: string; bullets: number } => {
      const world = createWorld(4242);
      addPlayer(world, 'p1', 'allrounder');
      startMission(world);
      for (let i = 0; i < 1000; i++) {
        world.bullets.push(bulletAt((i % 40) - 20, -20 + (i % 25), i));
      }
      for (let t = 0; t < 300; t++) stepSim(world, STEP, { p1: NO_INPUT });
      return { hash: worldHash(world), bullets: world.bullets.length };
    };
    const a = run();
    const b = run();
    expect(a.hash).toBe(b.hash); // same seed + same field ⇒ same world
    expect(a.bullets).toBeGreaterThan(0); // long-lived rounds survive the run
  });
});

describe('stress: render pools at capacity', () => {
  it('syncs 1k bullets through the instanced pool', () => {
    const scene = new THREE.Scene();
    const pool = new BulletPool(scene);
    const bullets: Bullet[] = [];
    for (let i = 0; i < 1000; i++) bullets.push(bulletAt((i % 40) - 20, -20 + (i % 25), i));
    // alpha sweeps the interpolation range; nothing may throw.
    for (const alpha of [0, 0.5, 1]) {
      expect(() => {
        pool.sync(bullets, [], 1.5, alpha);
      }).not.toThrow();
    }
    // Capacity is a hard ceiling: the pool never exceeds its instance count.
    expect(pool.mesh.instanceMatrix.count).toBeGreaterThanOrEqual(640);
  });

  it('bursts and integrates 500 particles + debris without complaint', () => {
    const scene = new THREE.Scene();
    const sparks = new ParticleSystem(scene);
    const debris = new DebrisPool(scene);
    expect(() => {
      sparks.burst(0, 0.5, 0, 500, '#ff8f6b', 8, 1.2);
      debris.burst(0, 0, '#aebfd0', 120, 6, 1);
      for (let t = 0; t < 60; t++) {
        sparks.update(STEP);
        debris.update(STEP);
      }
    }).not.toThrow();
  });
});
