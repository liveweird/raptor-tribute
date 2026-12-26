/**
 * Deep-space presentation layer. Stars stay below the action plane, while
 * camera-facing procedural planets and nebulas provide a distant, atmospheric
 * backdrop without changing simulation state or hitboxes.
 */
import * as THREE from 'three';
import type { Biome, Space } from '../content/schemas';

const STAR_SPAN = 100;
const STAR_MIN_Z = -75;
const STAR_MAX_Z = 25;
const TEXTURE_SIZE = 256;
const PLATE_ASPECT = 1.5;
const PLATE_FRAMING: Record<string, { focus: [number, number]; exposure: number }> = {
  cinder_reach: { focus: [0.8, 0.94], exposure: 2.5 },
  ice_ring: { focus: [0.84, 0.82], exposure: 0.9 },
  toxic_hive: { focus: [0.28, 0.77], exposure: 0.92 },
  void_sector: { focus: [0.68, 0.17], exposure: 1.26 },
};

/** Leave room for perpetual slow drift while retaining the main subject on narrow screens. */
export function spacePlateScale(aspect: number): THREE.Vector2 {
  const ratio = aspect / PLATE_ASPECT;
  return new THREE.Vector2(Math.min(1, ratio) * 0.94, Math.min(1, 1 / ratio) * 0.94);
}

function authoredPlate(texture: THREE.Texture, biome: Biome) {
  const { focus, exposure } = PLATE_FRAMING[biome.id] ?? { focus: [0.5, 0.5], exposure: 1 };
  const uniforms = {
    plateMap: { value: texture },
    crop: { value: new THREE.Vector2() },
    focus: { value: new THREE.Vector2(...focus) },
    drift: { value: new THREE.Vector2() },
    exposure: { value: exposure },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    depthWrite: false,
    depthTest: false,
    toneMapped: false,
    vertexShader: `
      varying vec2 plateUv;
      void main() {
        plateUv = uv;
        gl_Position = vec4(position.xy, 0.999, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D plateMap;
      uniform vec2 crop;
      uniform vec2 focus;
      uniform vec2 drift;
      uniform float exposure;
      varying vec2 plateUv;
      void main() {
        vec2 sampleUv = plateUv * crop + focus * (1.0 - crop) + drift;
        vec3 color = texture2D(plateMap, sampleUv).rgb * exposure;
        gl_FragColor = vec4(color, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  mesh.name = 'Celestial backdrop';
  mesh.frustumCulled = false;
  mesh.renderOrder = -100;
  const viewport = new THREE.Vector2();
  let aspect = 0;
  mesh.onBeforeRender = (renderer) => {
    renderer.getSize(viewport);
    const ratio = viewport.x / Math.max(1, viewport.y);
    if (ratio !== aspect) {
      aspect = ratio;
      uniforms.crop.value.copy(spacePlateScale(aspect));
    }
  };
  return { mesh, drift: uniforms.drift.value };
}

interface BackdropObject {
  object: THREE.Object3D;
  /** Fraction of the starfield's parallax speed. */
  speed: number;
}

interface StarLayer {
  points: THREE.Points;
  positions: Float32Array;
  speed: number;
}

const clamp01 = (value: number): number => Math.max(0, Math.min(1, value));
const smoothEdge = (radius: number): number => clamp01((1 - radius) / 0.055);

function srgbComponents(hex: string): [number, number, number] {
  const color = new THREE.Color(hex).convertLinearToSRGB();
  return [color.r, color.g, color.b];
}

function textureFromPixels(pixels: Uint8Array): THREE.DataTexture {
  const texture = new THREE.DataTexture(
    pixels,
    TEXTURE_SIZE,
    TEXTURE_SIZE,
    THREE.RGBAFormat,
    THREE.UnsignedByteType,
  );
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/** A shaded sphere with subtle cloud bands and an elliptical ring system. */
function planetTexture(baseHex: string): THREE.DataTexture {
  const pixels = new Uint8Array(TEXTURE_SIZE * TEXTURE_SIZE * 4);
  const [br, bg, bb] = srgbComponents(baseHex);
  const [rr, rg, rb] = srgbComponents('#d9c7a3');
  for (let py = 0; py < TEXTURE_SIZE; py++) {
    for (let px = 0; px < TEXTURE_SIZE; px++) {
      const x = ((px + 0.5) / TEXTURE_SIZE) * 2 - 1;
      const y = ((py + 0.5) / TEXTURE_SIZE) * 2 - 1;
      const radius = Math.hypot(x, y);
      const ringRadius = Math.hypot(x, y / 0.34);
      const index = (py * TEXTURE_SIZE + px) * 4;
      let r = 0;
      let g = 0;
      let b = 0;
      let alpha = 0;

      // The ring is drawn only outside the sphere; the planet occludes its
      // far side, which gives the sprite a readable three-dimensional form.
      if (ringRadius >= 1.18 && ringRadius <= 1.43 && radius > 1.01) {
        const band = 0.55 + 0.45 * Math.sin(ringRadius * 38);
        const ringAlpha = (1 - Math.abs(ringRadius - 1.3) / 0.13) * (0.32 + band * 0.28);
        r = rr;
        g = rg;
        b = rb;
        alpha = clamp01(ringAlpha);
      }

      if (radius <= 1.04) {
        const sphere = Math.sqrt(Math.max(0, 1 - radius * radius));
        const light = clamp01(0.28 + sphere * 0.42 - x * 0.22 - y * 0.18);
        const bands = 0.5 + 0.5 * Math.sin(y * 19 + Math.sin(x * 5) * 1.7);
        const cloud = 0.5 + 0.5 * Math.sin(x * 13 + y * 8 + bands * 2.4);
        const shade = 0.72 + bands * 0.2 + cloud * 0.08;
        r = br * light * shade + 0.08 * cloud;
        g = bg * light * shade + 0.06 * cloud;
        b = bb * light * shade + 0.04 * cloud;
        alpha = smoothEdge(radius);
      } else if (radius < 1.14) {
        // A faint atmosphere softens the limb instead of a hard polygon edge.
        r = br;
        g = bg;
        b = bb;
        alpha = (1 - (radius - 1.04) / 0.1) * 0.18;
      }

      pixels[index] = Math.round(clamp01(r) * 255);
      pixels[index + 1] = Math.round(clamp01(g) * 255);
      pixels[index + 2] = Math.round(clamp01(b) * 255);
      pixels[index + 3] = Math.round(clamp01(alpha) * 255);
    }
  }
  return textureFromPixels(pixels);
}

/** Layered Gaussian clouds with wispy modulation for a volumetric nebula. */
function nebulaTexture(
  firstHex: string,
  secondHex: string,
  random: () => number,
): THREE.DataTexture {
  const pixels = new Uint8Array(TEXTURE_SIZE * TEXTURE_SIZE * 4);
  const first = srgbComponents(firstHex);
  const second = srgbComponents(secondHex);
  const blobs = Array.from({ length: 9 }, () => ({
    x: random() * 1.5 - 0.75,
    y: random() * 1.5 - 0.75,
    radius: 0.18 + random() * 0.42,
    strength: 0.35 + random() * 0.65,
  }));
  const phase = random() * Math.PI * 2;
  for (let py = 0; py < TEXTURE_SIZE; py++) {
    for (let px = 0; px < TEXTURE_SIZE; px++) {
      const x = ((px + 0.5) / TEXTURE_SIZE) * 2 - 1;
      const y = ((py + 0.5) / TEXTURE_SIZE) * 2 - 1;
      let density = 0;
      for (const blob of blobs) {
        const dx = x - blob.x;
        const dy = y - blob.y;
        density += blob.strength * Math.exp(-(dx * dx + dy * dy) / (blob.radius * blob.radius));
      }
      const wisps =
        0.68 +
        0.18 * Math.sin(x * 11 + Math.sin(y * 7 + phase) * 2) +
        0.14 * Math.sin(y * 15 + x * 4 + phase);
      density *= wisps;
      const edge = clamp01(1 - Math.hypot(x, y) * 0.72);
      const alpha = clamp01(density * edge * 0.52);
      const mix = clamp01(0.25 + density * 0.35 + 0.2 * Math.sin(x * 5 + y * 6 + phase));
      const index = (py * TEXTURE_SIZE + px) * 4;
      pixels[index] = Math.round((first[0] * (1 - mix) + second[0] * mix) * 255);
      pixels[index + 1] = Math.round((first[1] * (1 - mix) + second[1] * mix) * 255);
      pixels[index + 2] = Math.round((first[2] * (1 - mix) + second[2] * mix) * 255);
      pixels[index + 3] = Math.round(alpha * 255);
    }
  }
  return textureFromPixels(pixels);
}

/** A disposable, deterministic starfield/nebula/planet backdrop. */
export class SpaceBackground {
  private readonly space: Space;
  private readonly stars: THREE.Points;
  private readonly starPositions: Float32Array;
  private readonly starLayers: StarLayer[] = [];
  private readonly nebulae: BackdropObject[] = [];
  private readonly planet?: BackdropObject;
  private readonly textures: THREE.Texture[] = [];
  private readonly scene: THREE.Scene;
  private readonly biome: Biome;
  private plate?: ReturnType<typeof authoredPlate> | undefined;
  private distance = 0;
  private seed: number;
  private readonly random: () => number;

  constructor(scene: THREE.Scene, biome: Biome) {
    const space = biome.space;
    if (!space) throw new Error(`Biome ${biome.id} has no space descriptor`);
    this.scene = scene;
    this.biome = biome;
    this.space = space;
    this.seed = 2166136261;
    for (let i = 0; i < biome.id.length; i++) {
      this.seed = Math.imul(this.seed ^ biome.id.charCodeAt(i), 16777619) >>> 0;
    }
    this.seed ||= 1;
    this.random = () => {
      this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
      return this.seed / 4294967296;
    };

    this.starPositions = new Float32Array(space.starCount * 3);
    for (let i = 0; i < space.starCount; i++) this.resetStar(i);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(this.starPositions, 3));
    const starColor = new THREE.Color(biome.palette.accent).lerp(new THREE.Color('#ffffff'), 0.72);
    this.stars = new THREE.Points(
      geometry,
      new THREE.PointsMaterial({
        color: starColor,
        size: 0.13,
        transparent: true,
        opacity: 0.82,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    this.stars.frustumCulled = false;
    scene.add(this.stars);
    this.starLayers.push({ points: this.stars, positions: this.starPositions, speed: 1 });

    // A sparse, brighter near field moves faster than the distant stars. Both
    // layers remain below ships, bullets and their warning corridors.
    const nearCount = Math.max(24, Math.round(space.starCount * 0.3));
    const nearPositions = new Float32Array(nearCount * 3);
    for (let i = 0; i < nearCount; i++) {
      nearPositions[i * 3] = (this.random() - 0.5) * 70;
      nearPositions[i * 3 + 1] = 0.045 + this.random() * 0.01;
      nearPositions[i * 3 + 2] = STAR_MIN_Z + this.random() * STAR_SPAN;
    }
    const nearGeometry = new THREE.BufferGeometry();
    nearGeometry.setAttribute('position', new THREE.BufferAttribute(nearPositions, 3));
    const nearStars = new THREE.Points(
      nearGeometry,
      new THREE.PointsMaterial({
        color: starColor,
        size: 0.19,
        transparent: true,
        opacity: 0.46,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    nearStars.frustumCulled = false;
    scene.add(nearStars);
    this.starLayers.push({ points: nearStars, positions: nearPositions, speed: 1.8 });

    if (space.nebula) {
      const texture = nebulaTexture(space.nebula, '#8fd8ff', this.random);
      this.textures.push(texture);
      for (let i = 0; i < 3; i++) {
        const material = new THREE.SpriteMaterial({
          map: texture,
          transparent: true,
          opacity: space.nebulaOpacity * (0.32 - i * 0.05),
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          toneMapped: false,
          fog: false,
        });
        const sprite = new THREE.Sprite(material);
        const scale = 34 + i * 9;
        sprite.scale.set(scale, scale * 0.72, 1);
        sprite.position.set((this.random() - 0.5) * 54, 0.08, -72 + i * 22);
        scene.add(sprite);
        this.nebulae.push({ object: sprite, speed: 0.12 + i * 0.05 });
      }
    }

    if (space.planet) {
      const texture = planetTexture(space.planet);
      this.textures.push(texture);
      const group = new THREE.Group();
      const planet = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: texture,
          transparent: true,
          opacity: 0.9,
          depthWrite: false,
          toneMapped: false,
          fog: false,
        }),
      );
      planet.scale.set(19, 19, 1);
      const moon = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: texture,
          transparent: true,
          opacity: 0.42,
          depthWrite: false,
          toneMapped: false,
          fog: false,
        }),
      );
      moon.scale.set(4.5, 4.5, 1);
      moon.position.set(14, 0, -3);
      group.add(planet, moon);
      group.position.set(-17, 0.1, -62);
      scene.add(group);
      this.planet = { object: group, speed: 0.06 };
    }
  }

  private resetStar(index: number): void {
    this.starPositions[index * 3] = (this.random() - 0.5) * 70;
    this.starPositions[index * 3 + 1] = 0.025 + this.random() * 0.012;
    this.starPositions[index * 3 + 2] = STAR_MIN_Z + this.random() * STAR_SPAN;
  }

  /** Draw the plate behind the world rather than cropping its subjects into a ground tile. */
  setAuthoredPlate(texture: THREE.Texture): void {
    if (this.plate) this.releasePlate();
    this.plate = authoredPlate(texture, this.biome);
    this.scene.add(this.plate.mesh);
    for (const backdrop of this.nebulae) backdrop.object.visible = false;
    if (this.planet) this.planet.object.visible = false;
  }

  update(dt: number, scrollSpeed: number): void {
    const distance = scrollSpeed * this.space.parallax * dt;
    for (const layer of this.starLayers) {
      const count = layer.positions.length / 3;
      for (let i = 0; i < count; i++) {
        const zIndex = i * 3 + 2;
        layer.positions[zIndex]! += distance * layer.speed;
        if (layer.positions[zIndex]! > STAR_MAX_Z) {
          layer.positions[zIndex]! -= STAR_SPAN;
          layer.positions[i * 3] = (this.random() - 0.5) * 70;
        }
      }
      layer.points.geometry.attributes.position!.needsUpdate = true;
    }

    if (this.plate) {
      this.distance += distance;
      this.plate.drift.set(
        Math.sin(this.distance * 0.023) * 0.017,
        Math.sin(this.distance * 0.034) * 0.026,
      );
      return;
    }

    for (const backdrop of this.nebulae) {
      backdrop.object.position.z += distance * backdrop.speed;
      if (backdrop.object.position.z > 35) backdrop.object.position.z -= 110;
    }
    if (this.planet) {
      this.planet.object.position.z += distance * this.planet.speed;
      if (this.planet.object.position.z > 35) this.planet.object.position.z -= 110;
    }
  }

  private releasePlate(): void {
    if (!this.plate) return;
    const { mesh } = this.plate;
    this.scene.remove(mesh);
    mesh.geometry.dispose();
    mesh.material.dispose();
    this.plate = undefined;
  }

  dispose(scene: THREE.Scene): void {
    this.releasePlate();
    const disposeObject = (object: THREE.Object3D): void => {
      scene.remove(object);
      object.traverse((child) => {
        if (
          !(child instanceof THREE.Mesh) &&
          !(child instanceof THREE.Points) &&
          !(child instanceof THREE.Sprite)
        ) {
          return;
        }
        (child.geometry as THREE.BufferGeometry).dispose();
        const materials: readonly THREE.Material[] = Array.isArray(child.material)
          ? child.material
          : [child.material];
        for (const material of materials) material.dispose();
      });
    };
    for (const layer of this.starLayers) disposeObject(layer.points);
    this.starLayers.length = 0;
    for (const backdrop of this.nebulae) disposeObject(backdrop.object);
    this.nebulae.length = 0;
    if (this.planet) disposeObject(this.planet.object);
    for (const texture of this.textures) texture.dispose();
    this.textures.length = 0;
  }
}
