import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { Vfx } from '../src/render/vfx';
import type { GameEvent } from '../src/sim/world';

// Boss kills light a point light and expand a shockwave ring.
const KILL: GameEvent = { t: 'kill', x: 0, z: -5, kind: 'boss', color: '#ff8f6b', scale: 1 };

function makeVfx(): { vfx: Vfx; scene: THREE.Scene } {
  const scene = new THREE.Scene();
  return { vfx: new Vfx(scene), scene };
}

function brightestLight(scene: THREE.Scene): number {
  let max = 0;
  scene.traverse((o) => {
    if (o instanceof THREE.PointLight) max = Math.max(max, o.intensity);
  });
  return max;
}

function visibleRingOpacity(scene: THREE.Scene): number {
  let opacity = 0;
  scene.traverse((o) => {
    if (o instanceof THREE.Mesh && o.visible && o.material instanceof THREE.MeshBasicMaterial) {
      opacity = Math.max(opacity, o.material.opacity);
    }
  });
  return opacity;
}

describe('Vfx accessibility toggles', () => {
  it('shakes by default once trauma accumulates', () => {
    const { vfx } = makeVfx();
    expect(vfx.shakeOffset()).toEqual({ x: 0, y: 0, z: 0 });
    vfx.addTrauma(1);
    // Random offsets: sample until one clearly moves (amp 0.8 at full trauma).
    const moved = Array.from({ length: 10 }, () => vfx.shakeOffset()).some(
      (o) => Math.abs(o.x) > 0.2 || Math.abs(o.y) > 0.1 || Math.abs(o.z) > 0.2,
    );
    expect(moved).toBe(true);
  });

  it('shake off stops trauma from accumulating or offsetting', () => {
    const { vfx } = makeVfx();
    vfx.addTrauma(1);
    vfx.setShakeEnabled(false);
    expect(vfx.shakeOffset()).toEqual({ x: 0, y: 0, z: 0 });
    vfx.addTrauma(1);
    expect(vfx.shakeOffset()).toEqual({ x: 0, y: 0, z: 0 });
    vfx.setShakeEnabled(true);
    vfx.addTrauma(1);
    const moved = Array.from({ length: 10 }, () => vfx.shakeOffset()).some(
      (o) => Math.abs(o.x) > 0.2 || Math.abs(o.y) > 0.1 || Math.abs(o.z) > 0.2,
    );
    expect(moved).toBe(true);
  });

  it('reduced flashes dim kill lights to a quarter and rings to just over a third', () => {
    const full = makeVfx();
    full.vfx.handleEvents([KILL]);
    const reduced = makeVfx();
    reduced.vfx.setFlashReduced(true);
    reduced.vfx.handleEvents([KILL]);

    expect(brightestLight(full.scene)).toBeGreaterThan(0);
    expect(brightestLight(reduced.scene)).toBeCloseTo(brightestLight(full.scene) * 0.25, 6);

    expect(visibleRingOpacity(full.scene)).toBeCloseTo(0.95, 6);
    expect(visibleRingOpacity(reduced.scene)).toBeCloseTo(0.95 * 0.35, 6);
  });
});
