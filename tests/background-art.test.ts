import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { content } from '../src/content/registry';
import { BACKDROP_ASSET_BY_BIOME, backdropAssetUrl } from '../src/render/background';
import { SpaceBackground, spacePlateScale } from '../src/render/space';

describe('authored background art', () => {
  it('covers both wide and tall displays without stretching the image', () => {
    for (const aspect of [0.46, 1, 1.5, 1.78, 2.4]) {
      const crop = spacePlateScale(aspect);
      expect((1.5 * crop.x) / crop.y).toBeCloseTo(aspect);
      expect(Math.max(crop.x, crop.y)).toBeCloseTo(0.94);
    }
  });

  it('maps every biome to a local WebP plate', () => {
    for (const biome of content.biomes.values()) {
      expect(BACKDROP_ASSET_BY_BIOME[biome.id]).toMatch(/^art\/[a-z-]+\.webp$/);
      expect(backdropAssetUrl(biome)).toContain(BACKDROP_ASSET_BY_BIOME[biome.id]);
    }
  });

  it('keeps multiple space parallax layers below the action plane', () => {
    const scene = new THREE.Scene();
    const biome = content.biomes.get('void_sector')!;
    const background = new SpaceBackground(scene, biome);
    const starLayers = scene.children.filter(
      (child): child is THREE.Points => child instanceof THREE.Points,
    );

    expect(starLayers).toHaveLength(2);
    expect(starLayers[1]!.geometry.attributes.position!.count).toBeLessThan(
      starLayers[0]!.geometry.attributes.position!.count,
    );
    for (const layer of starLayers) {
      const positions = layer.geometry.attributes.position!;
      for (let i = 0; i < positions.count; i++) expect(positions.getY(i)).toBeLessThan(0.06);
    }
    const sprites: THREE.Sprite[] = [];
    scene.traverse((child) => {
      if (child instanceof THREE.Sprite) sprites.push(child);
    });
    expect(sprites.every((sprite) => sprite.getWorldPosition(new THREE.Vector3()).y <= 0.1)).toBe(
      true,
    );

    const before = starLayers.map((layer) => layer.geometry.attributes.position!.getZ(0));
    background.update(1, biome.scrollSpeed);
    const distance = starLayers.map(
      (layer, index) => layer.geometry.attributes.position!.getZ(0) - before[index]!,
    );
    expect(distance[1]).toBeGreaterThan(distance[0]!);

    const texture = new THREE.Texture();
    background.setAuthoredPlate(texture);
    const plate = scene.getObjectByName('Celestial backdrop') as THREE.Mesh<
      THREE.PlaneGeometry,
      THREE.ShaderMaterial
    >;
    expect(plate.material.depthWrite).toBe(false);
    expect(plate.renderOrder).toBeLessThan(starLayers[0]!.renderOrder);
    expect(sprites.every((sprite) => !sprite.visible || sprite.parent?.visible === false)).toBe(
      true,
    );

    background.dispose(scene);
    texture.dispose();
    expect(scene.children).toHaveLength(0);
  });
});
