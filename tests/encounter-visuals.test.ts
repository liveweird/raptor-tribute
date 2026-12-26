import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { buildActorVisual } from '../src/render/ships';

const ENCOUNTER_MESHES = [
  'shield_tender',
  'pincer',
  'debris_tug',
  'orbital_platform',
  'grid_emitter',
  'foundry_ship',
  'cluster_bay',
  'firework_bay',
] as const;

function dimensions(kind: string): THREE.Vector3 {
  const visual = buildActorVisual(kind, '#aebfd0');
  visual.group.updateMatrixWorld(true);
  return new THREE.Box3().setFromObject(visual.group).getSize(new THREE.Vector3());
}

describe('encounter visual silhouettes', () => {
  it.each(ENCOUNTER_MESHES)('builds a layered %s model instead of the fallback prism', (kind) => {
    const visual = buildActorVisual(kind, '#aebfd0');
    let fallback = false;
    visual.group.traverse((object) => {
      if (object instanceof THREE.Mesh && object.geometry.type === 'TetrahedronGeometry')
        fallback = true;
    });

    expect(fallback).toBe(false);
    expect(visual.group.children.length).toBeGreaterThanOrEqual(3);
    expect(visual.flashMats.length).toBeGreaterThanOrEqual(3);
  });

  it('keeps boss hulls broad and their detachable hardpoints compact', () => {
    const platform = dimensions('orbital_platform');
    const foundry = dimensions('foundry_ship');
    const gridEmitter = dimensions('grid_emitter');
    const clusterBay = dimensions('cluster_bay');
    const fireworkBay = dimensions('firework_bay');

    expect(platform.x).toBeGreaterThan(4.5);
    expect(foundry.x).toBeGreaterThan(4.5);
    expect(gridEmitter.x).toBeLessThan(1.5);
    expect(clusterBay.x).toBeLessThan(1.5);
    expect(fireworkBay.x).toBeLessThan(1.5);
  });

  it('gives the cluster drum and firework rack different geometric signatures', () => {
    const signature = (kind: string): string[] => {
      const types: string[] = [];
      buildActorVisual(kind, '#aebfd0').group.traverse((object) => {
        if (object instanceof THREE.Mesh) types.push(object.geometry.type);
      });
      return types.sort();
    };

    expect(signature('cluster_bay')).not.toEqual(signature('firework_bay'));
  });
});
