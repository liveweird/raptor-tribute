import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { content } from '../src/content/registry';
import { ActorView } from '../src/render/actors';
import { BulletPool } from '../src/render/pools';
import { buildActorVisual } from '../src/render/ships';
import { SpaceBackground } from '../src/render/space';
import { spawnVolley } from '../src/sim/weapons';
import { addPlayer, createWorld } from '../src/sim/world';

describe('render contracts', () => {
  it('uses the selected ship mesh for player views', () => {
    const scene = new THREE.Scene();
    const view = new ActorView(scene);
    const world = createWorld(1);
    addPlayer(world, 'p1', 'bastion');

    view.sync(world, 0);

    const playerGroup = scene.children.find(
      (child): child is THREE.Group => child instanceof THREE.Group,
    );
    const expected = buildActorVisual('gunship', '#aebfd0');
    expect(playerGroup).toBeDefined();
    expect(playerGroup!.children).toHaveLength(expected.group.children.length);
    view.reset();
  });

  it('builds layered models for every hangar and enemy spacecraft', () => {
    const keys = new Set([
      ...content.allShips.map((ship) => ship.mesh),
      'fighter',
      'carrier',
      'drone',
    ]);
    for (const key of keys) {
      const visual = buildActorVisual(key, '#aebfd0');
      expect(visual.group.children.length, key).toBeGreaterThanOrEqual(8);
      expect(visual.flashMats.length, key).toBeGreaterThan(0);
      expect(
        visual.group.children.some(
          (child) => child instanceof THREE.Mesh && child.geometry.type === 'TetrahedronGeometry',
        ),
        key,
      ).toBe(false);
    }
  });

  it('uses distinct models and labels for every power-up drop', () => {
    const scene = new THREE.Scene();
    const view = new ActorView(scene);
    const world = createWorld(1);
    for (const [index, powerUp] of content.allPowerUps.entries()) {
      world.pickups.push({
        id: index + 1,
        kind: 'powerup',
        x: index,
        z: 0,
        vx: 0,
        vz: 0,
        value: 0,
        powerUpId: powerUp.id,
        t: 0,
        dead: false,
      });
    }

    view.sync(world, 0);

    const groups = scene.children.filter(
      (child): child is THREE.Group => child instanceof THREE.Group,
    );
    expect(groups).toHaveLength(content.allPowerUps.length);
    const silhouettes = groups.map((group) =>
      group.children.map((child) => (child as THREE.Mesh).geometry.type).join(','),
    );
    expect(new Set(silhouettes).size).toBe(content.allPowerUps.length);
    expect(new Set(content.allPowerUps.map((powerUp) => powerUp.abbr)).size).toBe(
      content.allPowerUps.length,
    );
    view.reset();
  });

  it('builds deterministic space backdrops and disposes them cleanly', () => {
    const biome = content.biomes.get('void_sector')!;
    const firstScene = new THREE.Scene();
    const secondScene = new THREE.Scene();
    const first = new SpaceBackground(firstScene, biome);
    const second = new SpaceBackground(secondScene, biome);
    const stars = (scene: THREE.Scene): THREE.Points =>
      scene.children.find((child): child is THREE.Points => child instanceof THREE.Points)!;
    const initial = Array.from(stars(firstScene).geometry.attributes.position.array);

    expect(initial).toEqual(Array.from(stars(secondScene).geometry.attributes.position.array));
    expect(firstScene.children.length).toBeGreaterThan(1);
    const sprites: THREE.Sprite[] = [];
    firstScene.traverse((child) => {
      if (child instanceof THREE.Sprite) sprites.push(child);
    });
    expect(sprites.length).toBeGreaterThan(1);
    expect(sprites.every((sprite) => sprite.material.map instanceof THREE.DataTexture)).toBe(true);
    expect(firstScene.children.some((child) => child instanceof THREE.Mesh)).toBe(false);
    first.update(0.5, biome.scrollSpeed);
    second.update(0.5, biome.scrollSpeed);
    expect(Array.from(stars(firstScene).geometry.attributes.position.array)).toEqual(
      Array.from(stars(secondScene).geometry.attributes.position.array),
    );
    expect(Array.from(stars(firstScene).geometry.attributes.position.array)).not.toEqual(initial);

    first.dispose(firstScene);
    second.dispose(secondScene);
    expect(firstScene.children).toHaveLength(0);
    expect(secondScene.children).toHaveLength(0);
  });

  it('uses weapon behavior for enemy projectiles too', () => {
    const world = createWorld(1);
    const wave = content.weapons.get('wave')!;
    spawnVolley(world, { x: 0, z: 0, angle: 0, weapon: wave, owner: 'player' });
    spawnVolley(world, { x: 0, z: 0, angle: 0, weapon: wave, owner: 'enemy' });
    const pool = new BulletPool(new THREE.Scene());

    pool.sync(world.bullets, world.eBullets);

    const playerFirst = new THREE.Matrix4();
    const enemyFirst = new THREE.Matrix4();
    pool.mesh.getMatrixAt(0, playerFirst);
    pool.mesh.getMatrixAt(7, enemyFirst); // seven instances per wave
    expect(enemyFirst.equals(playerFirst)).toBe(true);
  });
});
