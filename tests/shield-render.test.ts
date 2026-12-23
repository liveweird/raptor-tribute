import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { content } from '../src/content/registry';
import { ActorView } from '../src/render/actors';
import { spawnEnemy } from '../src/sim/director';
import { addPlayer, createWorld } from '../src/sim/world';

describe('shield presentation', () => {
  it('shows translucent blue bubbles for enemy pools and player shields', () => {
    const scene = new THREE.Scene();
    const view = new ActorView(scene);
    const world = createWorld(12);
    const player = addPlayer(world, 'p1', 'allrounder');
    player.shield = 10;
    const enemy = spawnEnemy(world, content.enemies.get('warden')!, 0, 0);
    enemy.shield = 20;
    enemy.maxShield = 20;

    view.sync(world, 0);

    const enemyBubbles = scene.children.filter(
      (child): child is THREE.Mesh =>
        child instanceof THREE.Mesh &&
        child.visible &&
        child.geometry.type === 'IcosahedronGeometry',
    );
    const playerBubbles = scene.children.filter(
      (child): child is THREE.Mesh =>
        child instanceof THREE.Mesh && child.visible && child.geometry.type === 'SphereGeometry',
    );
    expect(enemyBubbles).toHaveLength(1);
    expect(playerBubbles).toHaveLength(1);
    expect((enemyBubbles[0]!.material as THREE.MeshBasicMaterial).color.getHex()).toBe(0x48dbfb);
    expect((playerBubbles[0]!.material as THREE.MeshBasicMaterial).color.getHex()).toBe(0x9fd8ff);
    expect((enemyBubbles[0]!.material as THREE.MeshBasicMaterial).transparent).toBe(true);
    view.reset();
  });
});
