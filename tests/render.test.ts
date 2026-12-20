import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { content } from '../src/content/registry';
import { ActorView } from '../src/render/actors';
import { BulletPool } from '../src/render/pools';
import { buildActorVisual } from '../src/render/ships';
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
