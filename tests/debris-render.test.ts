import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { content } from '../src/content/registry';
import { ActorView } from '../src/render/actors';
import { currentBiomeId, DEBRIS_PALETTE_BY_BIOME, debrisColorFor } from '../src/render/debris';
import { GltfModelCache } from '../src/render/gltf';
import { createWorld } from '../src/sim/world';

const ROCK_IDS = ['rock', 'rock_shard', 'rock_boulder'] as const;

function visibleActor(scene: THREE.Scene): THREE.Group {
  return scene.children.find(
    (child): child is THREE.Group => child instanceof THREE.Group && child.visible,
  )!;
}

function materialColors(root: THREE.Object3D): string[] {
  const colors: string[] = [];
  root.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    const material = child.material;
    for (const mat of Array.isArray(material) ? material : [material]) {
      if (mat instanceof THREE.MeshStandardMaterial) colors.push(`#${mat.color.getHexString()}`);
    }
  });
  return colors;
}

describe('biome debris presentation', () => {
  it('uses a distinct three-rock mineral palette in every biome', () => {
    for (const biome of content.biomes.values()) {
      const palette = DEBRIS_PALETTE_BY_BIOME[biome.id];
      expect(palette, biome.id).toBeDefined();
      expect(new Set(Object.values(palette!)).size, biome.id).toBe(ROCK_IDS.length);
      for (const id of ROCK_IDS) {
        expect(debrisColorFor(biome.id, content.props.get(id)!), `${biome.id}/${id}`).toBe(
          palette![id],
        );
      }
    }
  });

  it('re-pools a procedural asteroid in the next mission color', () => {
    const scene = new THREE.Scene();
    const view = new ActorView(scene);
    const world = createWorld(1);
    const def = content.props.get('rock')!;
    world.props.push({
      id: 1,
      def,
      x: 0,
      z: 0,
      hp: def.hull,
      maxHp: def.hull,
      flash: 0,
      hpBar: 0,
      dead: false,
    });

    const cinder = debrisColorFor('cinder_reach', def);
    const ice = debrisColorFor('ice_ring', def);
    const iceMission = [...content.missions.values()].findIndex(
      ({ biome }) => biome === 'ice_ring',
    );

    expect(currentBiomeId(0)).toBe('cinder_reach');
    expect(currentBiomeId(iceMission)).toBe('ice_ring');
    expect(cinder).not.toBe(ice);

    view.sync(world, 0);
    expect(materialColors(visibleActor(scene))).toContain(cinder);
    world.run.missionIndex = iceMission;
    view.sync(world, 0);
    expect(materialColors(visibleActor(scene))).toContain(ice);
    view.reset();
  });

  it.each(ROCK_IDS)('ships %s with selectively tintable rock material', async (kind) => {
    const cache = new GltfModelCache();
    const data = await readFile(new URL(`../public/models/${kind}.glb`, import.meta.url));
    expect(await cache.loadFromBuffer(kind, data.buffer)).toBe(true);

    const warm = cache.get(kind, '#c08452')!;
    const ice = cache.get(kind, '#a5d6e0')!;
    const warmColors = materialColors(warm.group);
    const iceColors = materialColors(ice.group);
    expect(warmColors).toContain('#c08452');
    expect(iceColors).toContain('#a5d6e0');
    expect(warmColors.some((color, index) => color === iceColors[index])).toBe(true);
  });
});
