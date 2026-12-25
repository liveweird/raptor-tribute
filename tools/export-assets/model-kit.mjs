import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

export function surface(
  name,
  color,
  metalness = 0.32,
  roughness = 0.48,
  emissive = color,
  emissiveIntensity = 0.08,
) {
  return new THREE.MeshStandardMaterial({
    name,
    color,
    metalness,
    roughness,
    emissive,
    emissiveIntensity,
  });
}

export function tintedSurface(
  name,
  color,
  metalness = 0.32,
  roughness = 0.48,
  emissiveIntensity = 0.22,
) {
  const material = surface(name, color, metalness, roughness, color, emissiveIntensity);
  material.userData.actorTint = true;
  return material;
}

/** Assemble a static model with one mesh per material. Coordinates are Y-up, nose -Z. */
export function createModel(name) {
  const batches = new Map();

  function add(material, geometry) {
    const part = geometry.index ? geometry.toNonIndexed() : geometry;
    for (const attribute of Object.keys(part.attributes)) {
      if (attribute !== 'position' && attribute !== 'normal') part.deleteAttribute(attribute);
    }
    const parts = batches.get(material);
    if (parts) parts.push(part);
    else batches.set(material, [part]);
  }

  /** Beveled plate defined by its silhouette in the X/Z plane. */
  function plate(material, points, y, depth, bevel = 0.012) {
    const shape = new THREE.Shape(points.map(([x, z]) => new THREE.Vector2(x, -z)));
    const geometry = new THREE.ExtrudeGeometry(shape, {
      depth,
      steps: 1,
      bevelEnabled: bevel > 0,
      bevelSize: bevel,
      bevelThickness: bevel,
      bevelSegments: 1,
    });
    add(material, geometry.rotateX(-Math.PI / 2).translate(0, y, 0));
  }

  /** Join six-sided cross sections listed from nose to tail. */
  function loft(material, x, stations) {
    const rings = stations.map(([z, width, bottom, top]) => [
      [x - width * 0.74, bottom, z],
      [x + width * 0.74, bottom, z],
      [x + width, bottom + (top - bottom) * 0.43, z],
      [x + width * 0.68, top, z],
      [x - width * 0.68, top, z],
      [x - width, bottom + (top - bottom) * 0.43, z],
    ]);
    const positions = [];
    const triangle = (a, b, c) => positions.push(...a, ...b, ...c);
    for (let section = 1; section < rings.length; section++) {
      const before = rings[section - 1];
      const after = rings[section];
      for (let side = 0; side < before.length; side++) {
        const next = (side + 1) % before.length;
        triangle(before[side], before[next], after[next]);
        triangle(before[side], after[next], after[side]);
      }
    }
    const front = rings[0];
    const tail = rings.at(-1);
    for (let index = 1; index < front.length - 1; index++) {
      triangle(front[0], front[index + 1], front[index]);
      triangle(tail[0], tail[index], tail[index + 1]);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.computeVertexNormals();
    add(material, geometry);
  }

  function finish() {
    const group = new THREE.Group();
    group.name = name;
    for (const [material, parts] of batches) {
      // Welding shares coplanar vertices while preserving faceted normals.
      const geometry = mergeVertices(mergeGeometries(parts));
      const mesh = new THREE.Mesh(geometry, material);
      mesh.name = material.name;
      group.add(mesh);
    }
    return group;
  }

  return { add, plate, loft, finish };
}
