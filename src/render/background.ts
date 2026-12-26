/**
 * Scrolling background: procedural ground texture, recycled instanced
 * scenery and a drifting ember/dust layer. All presentation — the sim
 * never sees any of this.
 */
import * as THREE from 'three';
import type { Biome } from '../content/schemas';
import { SpaceBackground } from './space';

const GROUND_W = 90;
/** Extra lateral bleed prevents perspective-camera sky wedges at the far edge. */
const GROUND_RENDER_W = 120;
const GROUND_H = 320;
const TILE = 10; // world units per texture repeat
const DECOR_SPAN = 110; // recycling window depth
const EMBER_COUNT = 260;
/** Semi-transparent atmosphere layer — the one layer allowed above action. */
const CLOUD_COUNT = 8;
/** Ambient dust lives BELOW the action plane (ships hover at y≈0.55). */
const DUST_Y_MIN = 0.08;
const DUST_Y_MAX = 0.5;
/** Scenery rocks stay low ground features: their tops never cross the
 *  action plane (ship y≈0.55). Dodecahedron vertex tops sit ≈ 0.22s up. */
const DECOR_SCALE_MIN = 0.5;
const DECOR_SCALE_MAX = 1.6;

/** Local, authored plates. The procedural canvas remains the loading/error fallback. */
export const BACKDROP_ASSET_BY_BIOME: Readonly<Record<string, string>> = {
  cinder_reach: 'art/cinder-deep.webp',
  ice_ring: 'art/ice-orbit.webp',
  toxic_hive: 'art/toxic-nebula.webp',
  void_sector: 'art/close-orbit.webp',
  verdant_world: 'art/verdant-terrain.webp',
  ember_world: 'art/ember-terrain.webp',
  acid_moor: 'art/acid-terrain.webp',
  frost_world: 'art/frost-terrain.webp',
};

export function backdropAssetUrl(biome: Biome): string | undefined {
  const asset = BACKDROP_ASSET_BY_BIOME[biome.id];
  return asset ? `${import.meta.env.BASE_URL}${asset}` : undefined;
}

/** World-space size of one UV tile; used by both tiling and scroll speed. */
export function groundTileWorldSize(biome: Biome): number {
  return biome.surface ? GROUND_W : TILE;
}

/** Soft radial puff used by the atmosphere sprites. */
function smokeTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,0.5)');
  g.addColorStop(0.55, 'rgba(255,255,255,0.16)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

function groundTexture(biome: Biome): THREE.CanvasTexture {
  // Planet surfaces paint craters + a winding river on a larger tile so
  // the river reads as one meandering channel, not a repeated pattern.
  const surface = biome.surface;
  const size = surface ? 512 : 256;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = biome.palette.ground;
  ctx.fillRect(0, 0, size, size);
  if (surface) {
    // Craters: dark bowl, bright rim.
    for (let i = 0; i < 26; i++) {
      const r = 8 + Math.random() * 30;
      // Keep bowls clear of texture edges: clipped circles made the tile
      // boundary and its repeated columns conspicuous in motion.
      const x = r + Math.random() * (size - r * 2);
      const y = r + Math.random() * (size - r * 2);
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.14)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(x, y, r, Math.PI * 0.9, Math.PI * 2.1);
      ctx.stroke();
    }
    // River: two cycles per tile keeps vertical tiling seamless.
    const riverX = (y: number): number =>
      size / 2 +
      Math.sin((y / size) * Math.PI * 4) * size * 0.17 +
      Math.sin((y / size) * Math.PI * 8) * size * 0.05;
    const drawRiver = (width: number, color: string): void => {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      // Extend past both tile edges so the periodic curve is clipped mid-line,
      // never at a visible stroke cap when adjacent repeats meet.
      for (let y = -8; y <= size + 8; y += 8) {
        const x = riverX(y);
        if (y === -8) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    };
    drawRiver(38, 'rgba(0,0,0,0.25)');
    drawRiver(32, surface.river);
    if (surface.riverGlow) drawRiver(11, 'rgba(255,255,255,0.3)');
    else drawRiver(9, 'rgba(255,255,255,0.2)');
  }
  // Speckle + strata so the scroll reads as motion.
  for (let i = 0; i < 900; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const r = Math.random() * 2.2 + 0.4;
    ctx.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.16)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.03)';
  for (let i = 0; i < 7; i++) {
    ctx.beginPath();
    const y = Math.random() * size;
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(size / 3, y + 14, (size * 2) / 3, y - 14, size, y + 6);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  const worldTile = groundTileWorldSize(biome);
  tex.repeat.set(GROUND_W / worldTile, GROUND_H / worldTile);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function decorGeometry(kind: Biome['decorKind']): THREE.BufferGeometry {
  switch (kind) {
    case 'dune':
      return new THREE.SphereGeometry(1, 7, 5);
    case 'crystal':
      return new THREE.OctahedronGeometry(1, 0);
    case 'wreck':
      return new THREE.BoxGeometry(1.6, 0.7, 1);
    case 'tree':
      return new THREE.ConeGeometry(1, 2.4, 7);
    default:
      return new THREE.DodecahedronGeometry(1, 0);
  }
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _up = new THREE.Vector3(0, 1, 0);
const _pos = new THREE.Vector3();
const _scl = new THREE.Vector3();

export class Background {
  private ground: THREE.Mesh;
  private groundMaterial: THREE.MeshBasicMaterial;
  private tex: THREE.Texture;
  private pendingTex?: THREE.Texture | undefined;
  private usingAuthoredTexture = false;
  private disposed = false;
  private decor: THREE.InstancedMesh;
  private decorState: { x: number; z: number; s: number; rot: number }[] = [];
  private embers: THREE.Points;
  private emberPos: Float32Array;
  /** Semi-transparent smoke/cloud sprites drifting above the action. */
  private clouds: THREE.Sprite[] = [];
  private cloudTex: THREE.CanvasTexture;
  private biome: Biome;
  private space?: SpaceBackground | undefined;

  constructor(scene: THREE.Scene, biome: Biome) {
    this.biome = biome;

    this.tex = groundTexture(biome);
    this.groundMaterial = new THREE.MeshBasicMaterial({
      map: this.tex,
      fog: false,
      toneMapped: false,
    });
    this.ground = new THREE.Mesh(
      new THREE.PlaneGeometry(GROUND_RENDER_W, GROUND_H),
      this.groundMaterial,
    );
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.position.z = -40; // centered on the long scroll span
    scene.add(this.ground);

    if (biome.space) this.space = new SpaceBackground(scene, biome);

    this.decor = new THREE.InstancedMesh(
      decorGeometry(biome.decorKind),
      new THREE.MeshStandardMaterial({
        color: biome.palette.prop,
        flatShading: true,
        roughness: 0.95,
        metalness: 0.05,
      }),
      biome.decorCount,
    );
    this.decor.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.decor.frustumCulled = false;
    for (let i = 0; i < biome.decorCount; i++) {
      this.decorState.push({
        x: THREE.MathUtils.randFloat(-GROUND_W / 2 + 3, GROUND_W / 2 - 3),
        z: THREE.MathUtils.randFloat(-DECOR_SPAN / 2, DECOR_SPAN / 2),
        s: THREE.MathUtils.randFloat(DECOR_SCALE_MIN, DECOR_SCALE_MAX),
        rot: Math.random() * Math.PI * 2,
      });
    }
    // Forest biomes tint each tree from the surface palette.
    if (biome.surface) {
      const colors = biome.surface.trees.map((t) => new THREE.Color(t));
      for (let i = 0; i < biome.decorCount; i++) {
        this.decor.setColorAt(i, colors[i % colors.length]!);
      }
      if (this.decor.instanceColor) this.decor.instanceColor.needsUpdate = true;
    }
    scene.add(this.decor);

    this.emberPos = new Float32Array(EMBER_COUNT * 3);
    for (let i = 0; i < EMBER_COUNT; i++) {
      this.emberPos[i * 3] = THREE.MathUtils.randFloat(-30, 30);
      // Ground-hugging dust: strictly below the action plane (ships ~0.55).
      this.emberPos[i * 3 + 1] = THREE.MathUtils.randFloat(DUST_Y_MIN, DUST_Y_MAX);
      this.emberPos[i * 3 + 2] = THREE.MathUtils.randFloat(-60, 25);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.emberPos, 3));
    this.embers = new THREE.Points(
      geo,
      new THREE.PointsMaterial({
        color: biome.palette.accent,
        size: 0.14,
        transparent: true,
        opacity: 0.5,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    this.embers.frustumCulled = false;
    scene.add(this.embers);

    // Atmosphere: a few large semi-transparent smoke/cloud puffs drifting
    // above the action — the deliberate exception to "background stays low".
    this.cloudTex = smokeTexture();
    const smoke = biome.surface
      ? new THREE.Color(biome.surface.cloud)
      : new THREE.Color(biome.palette.fog).lerp(new THREE.Color('#cdd6e0'), 0.7);
    const cloudCount = biome.surface ? CLOUD_COUNT : 0;
    for (let i = 0; i < cloudCount; i++) {
      const mat = new THREE.SpriteMaterial({
        map: this.cloudTex,
        color: smoke,
        transparent: true,
        opacity: THREE.MathUtils.randFloat(0.08, 0.15),
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(mat);
      const s = THREE.MathUtils.randFloat(7, 16);
      sprite.scale.set(s, s * 0.7, 1);
      sprite.position.set(
        THREE.MathUtils.randFloat(-34, 34),
        THREE.MathUtils.randFloat(2.6, 6),
        THREE.MathUtils.randFloat(-70, 25),
      );
      scene.add(sprite);
      this.clouds.push(sprite);
    }

    const authoredUrl = backdropAssetUrl(biome);
    if (authoredUrl) this.loadAuthoredTexture(authoredUrl);
  }

  private loadAuthoredTexture(url: string): void {
    const authored = new THREE.TextureLoader().load(
      url,
      (texture) => {
        if (this.disposed) {
          texture.dispose();
          return;
        }
        const previous = this.tex;
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.minFilter = THREE.LinearMipmapLinearFilter;
        texture.magFilter = THREE.LinearFilter;
        texture.generateMipmaps = true;
        if (this.space) {
          this.space.setAuthoredPlate(texture);
          this.ground.visible = this.decor.visible = this.embers.visible = false;
        } else {
          texture.wrapS = texture.wrapT = THREE.MirroredRepeatWrapping;
          texture.offset.copy(previous.offset);
          texture.repeat.set(1, GROUND_H / GROUND_W);
          this.groundMaterial.map = texture;
          this.groundMaterial.needsUpdate = true;
        }
        texture.needsUpdate = true;
        this.tex = texture;
        this.pendingTex = undefined;
        this.usingAuthoredTexture = true;
        previous.dispose();
      },
      undefined,
      () => {
        authored.dispose();
        if (!this.disposed) this.pendingTex = undefined;
      },
    );
    this.pendingTex = authored;
  }

  update(dt: number): void {
    const speed = this.biome.scrollSpeed;

    // Ground streams toward +z (past the player). UV v runs toward -z,
    // so raising offset.y moves painted features down-field.
    this.space?.update(dt, speed);
    if (this.usingAuthoredTexture && this.space) return;
    this.tex.offset.y += (speed * dt) / groundTileWorldSize(this.biome);

    // Scenery recycling: low ground rocks streaming past below the ships.
    for (let i = 0; i < this.decorState.length; i++) {
      const d = this.decorState[i]!;
      d.z += speed * dt;
      if (d.z > DECOR_SPAN / 2 + 15) {
        d.z -= DECOR_SPAN;
        d.x = THREE.MathUtils.randFloat(-GROUND_W / 2 + 3, GROUND_W / 2 - 3);
        d.s = THREE.MathUtils.randFloat(DECOR_SCALE_MIN, DECOR_SCALE_MAX);
      }
      _q.setFromAxisAngle(_up, d.rot);
      if (this.biome.decorKind === 'tree') {
        // Trees stand upright but stay below the action plane (ship y≈0.55).
        _pos.set(d.x, d.s * 0.1, d.z - 40);
        _scl.set(d.s * 0.55, d.s * 0.18, d.s * 0.55);
      } else {
        _pos.set(d.x, d.s * 0.1, d.z - 40);
        _scl.set(d.s, d.s * 0.2, d.s);
      }
      _m.compose(_pos, _q, _scl);
      this.decor.setMatrixAt(i, _m);
    }
    this.decor.instanceMatrix.needsUpdate = true;

    // Embers drift a touch faster than the ground for parallax.
    for (let i = 0; i < EMBER_COUNT; i++) {
      this.emberPos[i * 3 + 2]! += speed * 1.25 * dt;
      if (this.emberPos[i * 3 + 2]! > 25) {
        this.emberPos[i * 3 + 2]! -= 85;
        this.emberPos[i * 3] = THREE.MathUtils.randFloat(-30, 30);
      }
    }
    this.embers.geometry.attributes.position!.needsUpdate = true;

    // Atmosphere drifts slower than the ground (it reads as distant haze).
    for (const cloud of this.clouds) {
      cloud.position.z += speed * 0.55 * dt;
      if (cloud.position.z > 30) {
        cloud.position.z -= 100;
        cloud.position.x = THREE.MathUtils.randFloat(-34, 34);
        cloud.position.y = THREE.MathUtils.randFloat(2.6, 6);
      }
    }
  }

  dispose(scene: THREE.Scene): void {
    this.disposed = true;
    this.space?.dispose(scene);
    this.space = undefined;
    scene.remove(this.ground, this.decor, this.embers);
    this.ground.geometry.dispose();
    this.tex.dispose();
    if (this.pendingTex && this.pendingTex !== this.tex) this.pendingTex.dispose();
    this.pendingTex = undefined;
    this.groundMaterial.dispose();
    this.decor.geometry.dispose();
    const decorMaterials = Array.isArray(this.decor.material)
      ? this.decor.material
      : [this.decor.material];
    for (const material of decorMaterials) material.dispose();
    this.embers.geometry.dispose();
    const emberMaterials = Array.isArray(this.embers.material)
      ? this.embers.material
      : [this.embers.material];
    for (const material of emberMaterials) material.dispose();
    for (const cloud of this.clouds) {
      scene.remove(cloud);
      cloud.material.dispose();
    }
    this.clouds = [];
    this.cloudTex.dispose();
  }
}
