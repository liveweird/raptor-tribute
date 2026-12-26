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

function activeParticles(scene: THREE.Scene): number {
  const points = scene.children.find(
    (child): child is THREE.Points => child instanceof THREE.Points,
  );
  if (!points) return 0;
  const positions = points.geometry.attributes.position!.array as ArrayLike<number>;
  let active = 0;
  for (let i = 1; i < positions.length; i += 3) if (positions[i]! > -900) active++;
  return active;
}

function visibleRings(scene: THREE.Scene): number {
  return scene.children.filter(
    (child) =>
      child instanceof THREE.Mesh && child.geometry.type === 'RingGeometry' && child.visible,
  ).length;
}

function maxParticleEnergy(scene: THREE.Scene): number {
  const points = scene.children.find(
    (child): child is THREE.Points => child instanceof THREE.Points,
  );
  if (!points) return 0;
  const colors = points.geometry.attributes.color!.array as ArrayLike<number>;
  let max = 0;
  for (let i = 0; i < colors.length; i += 3) {
    max = Math.max(max, colors[i]! + colors[i + 1]! + colors[i + 2]!);
  }
  return max;
}

function activeParticleCentroid(scene: THREE.Scene): { x: number; z: number } {
  const points = scene.children.find(
    (child): child is THREE.Points => child instanceof THREE.Points,
  );
  if (!points) return { x: 0, z: 0 };
  const positions = points.geometry.attributes.position!.array as ArrayLike<number>;
  let x = 0;
  let z = 0;
  let count = 0;
  for (let i = 0; i < positions.length; i += 3) {
    if (positions[i + 1]! <= -900) continue;
    x += positions[i]!;
    z += positions[i + 2]!;
    count++;
  }
  return count > 0 ? { x: x / count, z: z / count } : { x: 0, z: 0 };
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

    // Populate the particle color attribute from the freshly spawned bases.
    full.vfx.update(0.001);
    reduced.vfx.update(0.001);
    expect(activeParticles(reduced.scene)).toBe(activeParticles(full.scene));
    expect(maxParticleEnergy(reduced.scene)).toBeLessThan(maxParticleEnergy(full.scene) * 0.4);
  });
});

describe('Vfx identity language', () => {
  it('shows flashover at both ends while reducing its brightness on request', () => {
    const full = makeVfx();
    const reduced = makeVfx();
    reduced.vfx.setFlashReduced(true);
    const event: GameEvent = {
      t: 'flashover',
      x: 0,
      z: -6,
      targetX: 2,
      targetZ: -6,
      color: '#ff8b42',
    };
    full.vfx.handleEvents([event]);
    reduced.vfx.handleEvents([event]);
    full.vfx.update(0.001);
    reduced.vfx.update(0.001);

    expect(activeParticles(full.scene)).toBe(17);
    expect(activeParticles(reduced.scene)).toBe(17);
    expect(maxParticleEnergy(reduced.scene)).toBeLessThan(maxParticleEnergy(full.scene) * 0.4);
  });

  it('expands a blast ring to its damage radius', () => {
    const { vfx, scene } = makeVfx();
    const radius = 4.5;
    vfx.handleEvents([{ t: 'blast', x: 0, z: 0, radius, color: '#ffad53' }]);
    vfx.update(0.319);
    const ring = scene.children.find(
      (child) =>
        child instanceof THREE.Mesh && child.geometry.type === 'RingGeometry' && child.visible,
    );
    expect(ring?.scale.x).toBeLessThan(radius);
    expect(ring?.scale.x).toBeCloseTo(radius, 1);
  });

  it('gives missiles a denser exhaust burst than ordinary cannon fire', () => {
    const cannon = makeVfx();
    cannon.vfx.handleEvents([{ t: 'shot', x: 0, z: 0, weaponId: 'vulcan', owner: 'player' }]);
    const shredder = makeVfx();
    shredder.vfx.handleEvents([
      { t: 'shot', x: 0, z: 0, weaponId: 'vulcan', owner: 'player', alt: true },
    ]);
    const missile = makeVfx();
    missile.vfx.handleEvents([{ t: 'shot', x: 0, z: 0, weaponId: 'swarm', owner: 'player' }]);

    expect(activeParticles(cannon.scene)).toBe(4);
    expect(activeParticles(shredder.scene)).toBe(7);
    expect(activeParticles(missile.scene)).toBe(10);
  });

  it('marks a ricochet with a local spark directed toward the next target', () => {
    const { vfx, scene } = makeVfx();
    vfx.handleEvents([
      {
        t: 'ricochet',
        x: 1,
        z: -4,
        targetX: 8,
        targetZ: -4,
        color: '#00d2ff',
      },
    ]);
    expect(activeParticles(scene)).toBe(11);
    vfx.update(0.05);
    const centroid = activeParticleCentroid(scene);
    expect(centroid.x).toBeGreaterThan(1);
    expect(Math.abs(centroid.z + 4)).toBeLessThan(0.2);
  });

  it('gives plasma fireworks a soft corona distinct from cannon fire', () => {
    const cannon = makeVfx();
    cannon.vfx.handleEvents([{ t: 'shot', x: 0, z: 0, weaponId: 'vulcan', owner: 'player' }]);
    const firework = makeVfx();
    firework.vfx.handleEvents([
      { t: 'shot', x: 0, z: 0, weaponId: 'firework_spark', owner: 'enemy' },
    ]);

    expect(activeParticles(cannon.scene)).toBe(4);
    expect(activeParticles(firework.scene)).toBe(11);
  });

  it('uses layered shield activation rings while leaving other buffs concise', () => {
    const shield = makeVfx();
    shield.vfx.handleEvents([{ t: 'powerUp', x: 0, z: 0, powerUpId: 'field' }]);
    const magnet = makeVfx();
    magnet.vfx.handleEvents([{ t: 'powerUp', x: 0, z: 0, powerUpId: 'magnet' }]);

    expect(visibleRings(shield.scene)).toBe(2);
    expect(visibleRings(magnet.scene)).toBe(1);
    expect(activeParticles(shield.scene)).toBeGreaterThan(activeParticles(magnet.scene));
  });
});
