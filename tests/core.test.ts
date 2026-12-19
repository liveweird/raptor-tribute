import { describe, expect, it } from 'vitest';
import { makeRng } from '../src/core/rng';
import { angleDiff, circlesOverlap, clamp, damp, dist } from '../src/core/math';

describe('rng', () => {
  it('is deterministic for a given seed', () => {
    const a = makeRng(42);
    const b = makeRng(42);
    const seqA = Array.from({ length: 50 }, () => a.next());
    const seqB = Array.from({ length: 50 }, () => b.next());
    expect(seqA).toEqual(seqB);
  });

  it('different seeds diverge', () => {
    const a = makeRng(1).next();
    const b = makeRng(2).next();
    expect(a).not.toBe(b);
  });

  it('respects range/int/chance bounds', () => {
    const rng = makeRng(7);
    for (let i = 0; i < 200; i++) {
      const v = rng.range(-3, 5);
      expect(v).toBeGreaterThanOrEqual(-3);
      expect(v).toBeLessThan(5);
      const n = rng.int(2, 4);
      expect(Number.isInteger(n)).toBe(true);
      expect(n).toBeGreaterThanOrEqual(2);
      expect(n).toBeLessThanOrEqual(4);
      expect(typeof rng.chance(0.5)).toBe('boolean');
      expect(rng.pick([1, 2, 3])).toBeGreaterThan(0);
    }
  });
});

describe('math', () => {
  it('clamps', () => {
    expect(clamp(-5, 0, 10)).toBe(0);
    expect(clamp(15, 0, 10)).toBe(10);
    expect(clamp(3, 0, 10)).toBe(3);
  });

  it('damp converges toward target and is dt-stable', () => {
    let v = 0;
    const dt = 1 / 60;
    for (let i = 0; i < 240; i++) v = damp(v, 10, 8, dt);
    expect(v).toBeCloseTo(10, 1);
    // A big step approaches the target asymptotically and never overshoots.
    expect(damp(0, 10, 8, 0.5)).toBeLessThan(10);
    expect(damp(0, 10, 8, 100)).toBeLessThanOrEqual(10);
  });

  it('measures distances', () => {
    expect(dist({ x: 0, z: 0 }, { x: 3, z: 4 })).toBeCloseTo(5);
  });

  it('does cylinder overlap correctly', () => {
    const a = { x: 0, z: 0 };
    const b = { x: 2.9, z: 0 };
    expect(circlesOverlap(a, 1.5, b, 1.5)).toBe(true); // touching radii
    expect(circlesOverlap(a, 1.4, b, 1.4)).toBe(false);
  });

  it('wraps angle differences to [-PI, PI]', () => {
    // 3.0 → -3.0 wraps forward over +π: +0.283 rad, the short way.
    expect(angleDiff(3.0, -3.0)).toBeCloseTo(0.283, 2);
    expect(Math.abs(angleDiff(0.1, 6.2))).toBeLessThanOrEqual(Math.PI);
  });
});
