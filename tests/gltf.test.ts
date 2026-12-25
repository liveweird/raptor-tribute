import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { content } from '../src/content/registry';
import { ActorView } from '../src/render/actors';
import { GltfModelCache, collectMeshEntries, parseGltfBuffer } from '../src/render/gltf';
import { buildActorVisual } from '../src/render/ships';
import { spawnEnemy } from '../src/sim/director';
import { createWorld } from '../src/sim/world';

// GLTFExporter encodes through FileReader, which the node test env lacks.
if (typeof globalThis.FileReader === 'undefined') {
  const FileReaderShim = class {
    onloadend: (() => void) | null = null;
    result: unknown = null;
    async readAsArrayBuffer(blob: Blob): Promise<void> {
      this.result = await blob.arrayBuffer();
      this.onloadend?.();
    }
    async readAsDataURL(blob: Blob): Promise<void> {
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let binary = '';
      for (let i = 0; i < bytes.length; i += 0x8000) {
        binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      }
      this.result = `data:${blob.type || 'application/octet-stream'};base64,${Buffer.from(
        binary,
        'binary',
      ).toString('base64')}`;
      this.onloadend?.();
    }
  };
  globalThis.FileReader = FileReaderShim as unknown as typeof FileReader;
}

function exportGlb(group: THREE.Group): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    new GLTFExporter().parse(
      group,
      (buffer) => {
        if (buffer instanceof ArrayBuffer) resolve(buffer);
        else reject(new Error('expected binary .glb output'));
      },
      (error) => {
        reject(error instanceof Error ? error : new Error('glTF export failed'));
      },
      { binary: true },
    );
  });
}

function bboxOf(root: THREE.Object3D): { size: THREE.Vector3; center: THREE.Vector3 } {
  const box = new THREE.Box3().setFromObject(root);
  return { size: box.getSize(new THREE.Vector3()), center: box.getCenter(new THREE.Vector3()) };
}

function meshCount(root: THREE.Object3D): number {
  let count = 0;
  root.traverse((o) => {
    if (o instanceof THREE.Mesh) count++;
  });
  return count;
}

describe('glTF model bridge', () => {
  it('collects every renderable mesh key exactly once, with a hex color', () => {
    const entries = collectMeshEntries();
    const kinds = entries.map((e) => e.kind);
    expect(new Set(kinds).size).toBe(kinds.length);
    for (const entry of entries) expect(entry.color).toMatch(/^#[0-9a-f]{6}$/i);
    // Same reachable set the procedural fallback test enumerates.
    const expected = new Set<string>([
      ...content.allShips.map((s) => s.mesh),
      ...content.allEnemies.flatMap((e) => [e.mesh, ...e.segments.map((s) => s.mesh)]),
      ...[...content.bosses.values()].map((b) => b.mesh),
      ...[...content.props.values()].map((p) => p.mesh),
      ...content.allPowerUps.map((p) => p.mesh),
      'credit',
      'repair',
      'shield',
      'speed',
      'xp',
      'powerup',
      'weapon',
    ]);
    expect(new Set(kinds)).toEqual(expected);
  });

  it('round-trips a procedural model through .glb without losing shape or orientation', async () => {
    const cache = new GltfModelCache();
    const procedural = buildActorVisual('bomber', '#aebfd0');
    expect(await cache.loadFromBuffer('bomber', await exportGlb(procedural.group))).toBe(true);

    const imported = cache.get('bomber');
    expect(imported).toBeDefined();
    expect(imported!.flashMats.length).toBeGreaterThan(0);
    expect(meshCount(imported!.group)).toBe(meshCount(procedural.group));
    const a = bboxOf(procedural.group);
    const b = bboxOf(imported!.group);
    expect(b.size.x).toBeCloseTo(a.size.x, 3);
    expect(b.size.y).toBeCloseTo(a.size.y, 3);
    expect(b.size.z).toBeCloseTo(a.size.z, 3);
    expect(b.center.x).toBeCloseTo(a.center.x, 3);
    expect(b.center.y).toBeCloseTo(a.center.y, 3);
    expect(b.center.z).toBeCloseTo(a.center.z, 3);
  });

  it('hands out independent clones: flash fades never leak between views', async () => {
    const cache = new GltfModelCache();
    expect(
      await cache.loadFromBuffer(
        'credit',
        await exportGlb(buildActorVisual('credit', '#ffffff').group),
      ),
    ).toBe(true);
    const first = cache.get('credit')!;
    const second = cache.get('credit')!;
    expect(first.group).not.toBe(second.group);
    expect(first.flashMats[0]).not.toBe(second.flashMats[0]);
    first.flashMats[0]!.emissiveIntensity = 99;
    first.group.position.set(5, 5, 5);
    expect(second.flashMats[0]!.emissiveIntensity).not.toBe(99);
    expect(second.group.position.toArray()).toEqual([0, 0, 0]);
  });

  it('applies actor colors only to materials that opt in', async () => {
    const accent = new THREE.MeshStandardMaterial({ color: '#ff00ff', emissive: '#ff00ff' });
    accent.userData.actorTint = true;
    const hull = new THREE.MeshStandardMaterial({ color: '#404040' });
    const geometry = new THREE.BoxGeometry();
    const group = new THREE.Group().add(
      new THREE.Mesh(geometry, accent),
      new THREE.Mesh(geometry, hull),
    );
    const cache = new GltfModelCache();
    expect(await cache.loadFromBuffer('fighter', await exportGlb(group))).toBe(true);

    const [paintedAccent, paintedHull] = cache.get('fighter', '#9be8ff')!.flashMats;
    expect(paintedAccent!.color.getHexString()).toBe('9be8ff');
    expect(paintedAccent!.emissive.getHexString()).toBe('9be8ff');
    expect(paintedHull!.color.getHexString()).toBe('404040');
    expect(cache.get('fighter')!.flashMats[0]!.color.getHexString()).toBe('ff00ff');
  });

  it('rejects garbage buffers and bad URLs without throwing', async () => {
    const cache = new GltfModelCache();
    expect(await cache.loadFromBuffer('bomber', new ArrayBuffer(8))).toBe(false);
    expect(cache.has('bomber')).toBe(false);
    expect(cache.get('bomber')).toBeUndefined();
    await expect(parseGltfBuffer(new ArrayBuffer(8))).rejects.toThrow();

    const notFound: typeof fetch = () => Promise.resolve(new Response(null, { status: 404 }));
    expect(await cache.loadFromUrl('bomber', 'models/bomber.glb', notFound)).toBe(false);
    const down: typeof fetch = () => Promise.reject(new Error('offline'));
    expect(await cache.loadFromUrl('credit', 'models/credit.glb', down)).toBe(false);
  });

  it('loads a manifest, resolving entries relative to the manifest URL', async () => {
    const cache = new GltfModelCache();
    const glb = await exportGlb(buildActorVisual('credit', '#ffffff').group);
    const stub: typeof fetch = (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url === 'models/manifest.json') {
        return Promise.resolve(
          new Response(JSON.stringify({ credit: 'credit.glb' }), { status: 200 }),
        );
      }
      if (url === 'models/credit.glb') {
        return Promise.resolve(new Response(glb, { status: 200 }));
      }
      return Promise.resolve(new Response(null, { status: 404 }));
    };
    expect(await cache.loadManifest('models/manifest.json', stub)).toBe(1);
    expect(cache.has('credit')).toBe(true);
    expect(cache.has('bomber')).toBe(false);
  });

  it('treats a missing or malformed manifest as a silent no-op', async () => {
    const cache = new GltfModelCache();
    const notFound: typeof fetch = () => Promise.resolve(new Response(null, { status: 404 }));
    await expect(cache.loadManifest('models/manifest.json', notFound)).resolves.toBe(0);
    const malformed: typeof fetch = () =>
      Promise.resolve(new Response('not json', { status: 200 }));
    await expect(cache.loadManifest('models/manifest.json', malformed)).resolves.toBe(0);
    const wrongShape: typeof fetch = () =>
      Promise.resolve(new Response('["credit"]', { status: 200 }));
    await expect(cache.loadManifest('models/manifest.json', wrongShape)).resolves.toBe(0);
  });

  it('ActorView prefers an imported model over the procedural build', async () => {
    const marker = new THREE.Mesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshStandardMaterial({ color: '#ff00ff' }),
    );
    const cache = new GltfModelCache();
    const scene = new THREE.Scene();
    const view = new ActorView(scene, cache);
    const world = createWorld(1);
    world.pickups.push({
      id: 1,
      kind: 'credit',
      x: 0,
      z: 0,
      vx: 0,
      vz: 0,
      value: 0,
      t: 0,
      dead: false,
    });
    view.sync(world, 0);
    const fallback = scene.children.find((child) => child instanceof THREE.Group);
    expect(fallback?.visible).toBe(true);
    expect(
      await cache.loadFromBuffer('credit', await exportGlb(new THREE.Group().add(marker))),
    ).toBe(true);
    view.sync(world, 0);
    expect(fallback?.visible).toBe(false);
    const group = scene.children.find(
      (child): child is THREE.Group => child instanceof THREE.Group && child.visible,
    );
    expect(group).toBeDefined();
    // glTF loads under a root node group; the marker mesh must be the
    // only mesh inside, proving the procedural icosahedron was not used.
    const meshes: THREE.Mesh[] = [];
    group!.traverse((o) => {
      if (o instanceof THREE.Mesh) meshes.push(o);
    });
    expect(meshes).toHaveLength(1);
    // glTF geometry arrives as BufferGeometry; a unit box has 24 verts.
    expect(meshes[0]!.geometry.attributes.position!.count).toBe(24);
    view.reset();
  });

  it('restores imported enemy emission when its hit flash ends', async () => {
    const material = new THREE.MeshStandardMaterial({
      emissive: '#ff592b',
      emissiveIntensity: 0.15,
    });
    const model = new THREE.Group().add(new THREE.Mesh(new THREE.BoxGeometry(), material));
    const cache = new GltfModelCache();
    const world = createWorld(1);
    const enemy = spawnEnemy(world, content.enemies.get('wasp')!, 0, 0);
    await cache.loadFromBuffer(enemy.def.mesh, await exportGlb(model));

    const scene = new THREE.Scene();
    const view = new ActorView(scene, cache);
    enemy.flash = 0.2;
    view.sync(world, 0);
    const group = scene.children.find((child) => child instanceof THREE.Group)!;
    const liveMesh = group.children[0]!.children[0] as THREE.Mesh<
      THREE.BufferGeometry,
      THREE.MeshStandardMaterial
    >;
    expect(liveMesh.material.emissiveIntensity).toBeCloseTo(1.95);
    enemy.flash = 0;
    view.sync(world, 0);
    expect(liveMesh.material.emissiveIntensity).toBeCloseTo(0.15);
  });
});
