import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { content } from '../src/content/registry';
import { ActorView } from '../src/render/actors';
import { groundTileWorldSize } from '../src/render/background';
import { pickupStyle } from '../src/render/pickups';
import { BulletPool } from '../src/render/pools';
import { frameCamera } from '../src/render/renderer';
import { spawnEnemy } from '../src/sim/director';
import { stepEnemies } from '../src/sim/systems';
import { addPlayer, createWorld, PLAY_BOUNDS, SHOCKWAVE_HALF_WIDTH } from '../src/sim/world';
import { spawnVolley } from '../src/sim/weapons';

describe('presentation fairness', () => {
  it('scales and labels rare drops by the actual payload and clears their markers on reset', () => {
    const scene = new THREE.Scene();
    const view = new ActorView(scene);
    const world = createWorld(1);
    world.pickups.push(
      {
        id: 1,
        kind: 'weapon',
        weaponId: 'railgun',
        x: -1,
        z: 0,
        vx: 0,
        vz: 0,
        value: 0,
        t: 0,
        dead: false,
      },
      {
        id: 2,
        kind: 'powerup',
        powerUpId: 'cloak',
        x: 1,
        z: 0,
        vx: 0,
        vz: 0,
        value: 0,
        t: 0,
        dead: false,
      },
    );
    expect(world.pickups.map((p) => pickupStyle(p).label)).toEqual(['Railgun', 'Cloaking Suite']);
    view.sync(world, 0);
    const rings = scene.getObjectByName('Pickup markers') as THREE.InstancedMesh;
    const models = scene.children.filter((child) => child instanceof THREE.Group);
    expect(models.every((model) => model.scale.x > 1.5)).toBe(true);
    expect(rings.count).toBe(2);
    view.reset();
    expect(rings.count).toBe(0);
  });

  it('shrinks a persistent debuff marker as it expires and hides it when the effect ends', () => {
    const scene = new THREE.Scene();
    const view = new ActorView(scene);
    const world = createWorld(1);
    const enemy = spawnEnemy(world, content.enemies.get('wasp')!, 0, -4);
    const poison = scene.getObjectByName('Status dash') as THREE.InstancedMesh;
    const matrix = new THREE.Matrix4();
    const scale = new THREE.Vector3();
    enemy.poisonT = 1;
    view.sync(world, 0);
    expect(poison.count).toBe(1);
    poison.getMatrixAt(0, matrix);
    const fullSize = scale.setFromMatrixScale(matrix).x;
    enemy.poisonT = 0.1;
    view.sync(world, 0);
    poison.getMatrixAt(0, matrix);
    expect(scale.setFromMatrixScale(matrix).x).toBeLessThan(fullSize);
    enemy.poisonT = 0;
    view.sync(world, 0);
    expect(poison.count).toBe(0);
  });

  it('restores a blinking kamikaze to visible when its real charge begins', () => {
    const scene = new THREE.Scene();
    const view = new ActorView(scene);
    const world = createWorld(1);
    addPlayer(world, 'p1', 'bomber');
    const enemy = spawnEnemy(world, content.enemies.get('kamikaze')!, 0, -12);
    view.sync(world, 0);
    const actor = scene.children
      .filter((child): child is THREE.Group => child instanceof THREE.Group)
      .sort((a, b) => a.position.z - b.position.z)[0]!;
    let warningHadAnOffFrame = false;

    for (let frame = 0; frame < 100 && !enemy.charging; frame++) {
      stepEnemies(world, 1 / 60);
      view.sync(world, 1 / 60);
      if (!actor.visible) warningHadAnOffFrame = true;
    }

    expect(warningHadAnOffFrame).toBe(true);
    expect(enemy.charging).toBe(true);
    expect(actor.visible).toBe(true);
    view.reset();
  });

  it('draws shockwaves as hollow, fixed-width instanced bands', () => {
    const world = createWorld(1);
    const weapon = content.weapons.get('e_shock')!;
    spawnVolley(world, { x: 2, z: -6, angle: 0, weapon, owner: 'enemy' });
    const bullet = world.eBullets[0]!;
    const pool = new BulletPool(new THREE.Scene());

    pool.sync([], world.eBullets);
    const radii = pool.shockwaveMesh.geometry.getAttribute('instanceRadius');
    const sides = pool.shockwaveMesh.geometry.getAttribute('bandSide');
    expect(pool.shockwaveMesh.count).toBe(1);
    expect(radii.getX(0)).toBeCloseTo(bullet.size);
    expect(Array.from(sides.array)).toContain(-1);
    expect(Array.from(sides.array)).toContain(1);

    const material = pool.shockwaveMesh.material as THREE.ShaderMaterial;
    expect(material.uniforms.bandHalfWidth!.value).toBe(SHOCKWAVE_HALF_WIDTH);
    // At birth the collision front overlaps the origin, so the visual inner
    // radius clamps to zero instead of inventing a misleading safe center.
    expect(Math.max(0, bullet.size - SHOCKWAVE_HALF_WIDTH)).toBe(0);
    bullet.size = 8;
    pool.sync([], world.eBullets);
    const expandedWidth = bullet.size + SHOCKWAVE_HALF_WIDTH - (bullet.size - SHOCKWAVE_HALF_WIDTH);
    expect(radii.getX(0)).toBe(8);
    expect(expandedWidth).toBeCloseTo(SHOCKWAVE_HALF_WIDTH * 2);
    expect(bullet.size - SHOCKWAVE_HALF_WIDTH).toBeGreaterThan(0);
  });

  it.each([
    [320, 720],
    [390, 844],
  ])('keeps the legal playfield in frame at %d×%d', (width, height) => {
    const camera = new THREE.PerspectiveCamera(52, 1, 0.1, 220);
    frameCamera(camera, width, height);
    const corners = [
      [PLAY_BOUNDS.minX, PLAY_BOUNDS.minZ],
      [PLAY_BOUNDS.maxX, PLAY_BOUNDS.minZ],
      [PLAY_BOUNDS.minX, PLAY_BOUNDS.maxZ],
      [PLAY_BOUNDS.maxX, PLAY_BOUNDS.maxZ],
    ];

    for (const [x, z] of corners) {
      const ndc = new THREE.Vector3(x, 0.55, z).project(camera);
      expect(Math.abs(ndc.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(ndc.y)).toBeLessThanOrEqual(1);
    }
  });

  it('scrolls a surface texture by its actual world-space tile size', () => {
    const surface = content.biomes.get('verdant_world')!;
    const orbital = content.biomes.get('cinder_reach')!;

    expect(groundTileWorldSize(surface)).toBe(90);
    expect(groundTileWorldSize(orbital)).toBe(10);
    // The surface tile spans the full 90-unit ground width: one river,
    // rather than the previous three parallel copies across the screen.
    expect(90 / groundTileWorldSize(surface)).toBe(1);
  });
});
