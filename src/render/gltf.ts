/**
 * glTF 2.0 models with procedural fallbacks from ships.ts.
 *
 * When a `<kind>.glb` is present under the served `models/` directory (see
 * docs/ASSETS.md and `npm run export:assets`), it replaces the procedural
 * build for that mesh key. Anything missing, corrupt, or not yet loaded
 * falls back to the procedural model, so the game never depends on these
 * files. Presentation only: sim state, hitboxes, and determinism are
 * untouched.
 *
 * Imported models face -Z at yaw 0 in world units, exactly like the
 * procedural ones (ActorView applies yaw/position/banking itself).
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { content } from '../content/registry';
import type { ActorVisual } from './ships';

/** One mesh key reachable from content or pickup kinds, with a representative color. */
export interface MeshEntry {
  kind: string;
  color: string;
}

/**
 * Every mesh key the game can render, de-duplicated in first-seen order.
 * Player ships use the fixed tint ActorView paints them with; segment
 * meshes inherit their parent enemy's color (segments carry no color of
 * their own in the registry). Shared by the exporter and its tests so the
 * exported set cannot drift from the rendered set.
 */
export function collectMeshEntries(): MeshEntry[] {
  const seen = new Set<string>();
  const entries: MeshEntry[] = [];
  const add = (kind: string, color: string): void => {
    if (seen.has(kind)) return;
    seen.add(kind);
    entries.push({ kind, color });
  };
  for (const ship of content.allShips) add(ship.mesh, '#aebfd0');
  for (const enemy of content.allEnemies) {
    add(enemy.mesh, enemy.color);
    for (const segment of enemy.segments) add(segment.mesh, enemy.color);
  }
  for (const boss of content.bosses.values()) add(boss.mesh, boss.color);
  for (const prop of content.props.values()) add(prop.mesh, prop.color);
  for (const powerUp of content.allPowerUps) add(powerUp.mesh, powerUp.color);
  // PickupEntity.kind values (see src/sim/world.ts) without a registry row.
  for (const kind of ['credit', 'repair', 'shield', 'speed', 'xp', 'powerup', 'weapon']) {
    add(kind, '#ffffff');
  }
  return entries;
}

/** Collect standard materials for hit-flash, seeding baseEmissive like ships.ts does. */
function collectFlashMats(root: THREE.Object3D): THREE.MeshStandardMaterial[] {
  const mats: THREE.MeshStandardMaterial[] = [];
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const materials = Array.isArray(o.material) ? o.material : [o.material];
    for (const mat of materials) {
      if (!(mat instanceof THREE.MeshStandardMaterial)) continue;
      if (mat.userData.baseEmissive === undefined)
        mat.userData.baseEmissive = mat.emissiveIntensity;
      mats.push(mat);
    }
  });
  return mats;
}

/** Re-root a loaded glTF scene under a plain Group (ActorView positions Groups). */
function visualFromRoot(root: THREE.Object3D): ActorVisual {
  const group = new THREE.Group();
  while (root.children.length > 0) {
    const child = root.children[0]!;
    root.remove(child);
    group.add(child);
  }
  return { group, flashMats: collectFlashMats(group) };
}

/** Parse a .glb/.gltf ArrayBuffer into a template ActorVisual. Throws on invalid data. */
export async function parseGltfBuffer(data: ArrayBuffer): Promise<ActorVisual> {
  const gltf = await new GLTFLoader().parseAsync(data, '');
  return visualFromRoot(gltf.scene);
}

/**
 * Deep-clone a template for pooling: meshes and materials are cloned (so
 * hit-flash / cloak fades never leak between live views), geometry is
 * shared read-only.
 */
/** Structural material access: Mesh's generic defaults resolve to any in traverse. */
const isMaterial = (value: unknown): value is THREE.Material =>
  typeof value === 'object' && value !== null && 'isMaterial' in value && value.isMaterial === true;

function readMaterials(node: THREE.Object3D): THREE.Material[] {
  const material: unknown = (node as { material?: unknown }).material;
  if (isMaterial(material)) return [material];
  if (Array.isArray(material)) return material.filter(isMaterial);
  return [];
}

export function cloneActorVisual(template: ActorVisual, tint?: string): ActorVisual {
  const group = template.group.clone(true);
  const flashMats: THREE.MeshStandardMaterial[] = [];
  group.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    const originals = readMaterials(node);
    const cloned = originals.map((mat) => {
      if (!(mat instanceof THREE.MeshStandardMaterial)) return mat;
      const copy = mat.clone();
      if (tint && copy.userData.actorTint === true) {
        copy.color.set(tint);
        copy.emissive.set(tint);
      }
      if (typeof mat.userData.baseEmissive === 'number') {
        copy.userData.baseEmissive = mat.userData.baseEmissive;
      }
      flashMats.push(copy);
      return copy;
    });
    (node as { material: unknown }).material = originals.length > 1 ? cloned : cloned[0];
  });
  return { group, flashMats };
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Cache of imported glTF templates keyed by mesh kind. Loads are async and
 * best-effort: failures are remembered per kind so a broken file is not
 * retried every frame, and get() simply returns undefined (procedural
 * fallback) until a template exists.
 */
export class GltfModelCache {
  private templates = new Map<string, ActorVisual>();
  private failed = new Set<string>();

  has(kind: string): boolean {
    return this.templates.has(kind);
  }

  /** Fresh clone for a live view, or undefined when no imported model is cached. */
  get(kind: string, tint?: string): ActorVisual | undefined {
    const template = this.templates.get(kind);
    return template ? cloneActorVisual(template, tint) : undefined;
  }

  /** Parse and cache a .glb buffer. Returns false instead of throwing on bad data. */
  async loadFromBuffer(kind: string, data: ArrayBuffer): Promise<boolean> {
    try {
      this.templates.set(kind, await parseGltfBuffer(data));
      this.failed.delete(kind);
      return true;
    } catch {
      this.failed.add(kind);
      return false;
    }
  }

  /** Fetch and cache one model. Returns false on HTTP error, bad data, or network failure. */
  async loadFromUrl(kind: string, url: string, fetchImpl: typeof fetch = fetch): Promise<boolean> {
    if (this.failed.has(kind)) return false;
    try {
      const response = await fetchImpl(url);
      if (!response.ok) {
        this.failed.add(kind);
        return false;
      }
      return await this.loadFromBuffer(kind, await response.arrayBuffer());
    } catch {
      this.failed.add(kind);
      return false;
    }
  }

  /**
   * Load every entry of a manifest mapping mesh kind → file name (e.g.
   * `{ "bomber": "bomber.glb" }`) located next to the manifest URL.
   * Never throws; returns how many models loaded. A missing manifest
   * (the default, pre-export state) is a silent no-op.
   */
  async loadManifest(url: string, fetchImpl: typeof fetch = fetch): Promise<number> {
    let manifest: unknown;
    try {
      const response = await fetchImpl(url);
      if (!response.ok) return 0;
      manifest = await response.json();
    } catch {
      return 0;
    }
    if (!isRecord(manifest)) return 0;
    const base = url.slice(0, url.lastIndexOf('/') + 1);
    const loads = Object.entries(manifest).flatMap(([kind, file]) =>
      typeof file === 'string' && file.length > 0
        ? [this.loadFromUrl(kind, `${base}${file}`, fetchImpl)]
        : [],
    );
    const results = await Promise.all(loads);
    return results.filter(Boolean).length;
  }
}
