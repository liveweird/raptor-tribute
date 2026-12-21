/**
 * Deep-space presentation layer. Stars and haze stay below the action plane,
 * so they read as a backdrop without changing simulation state or hitboxes.
 */
import * as THREE from 'three';
import type { Biome, Space } from '../content/schemas';

const STAR_SPAN = 100;
const STAR_MIN_Z = -75;
const STAR_MAX_Z = 25;

interface BackdropObject {
  object: THREE.Object3D;
  /** Fraction of the starfield's parallax speed. */
  speed: number;
}

/** A disposable, deterministic starfield/nebula/planet backdrop. */
export class SpaceBackground {
  private readonly space: Space;
  private readonly stars: THREE.Points;
  private readonly starPositions: Float32Array;
  private readonly nebulae: BackdropObject[] = [];
  private readonly planet?: BackdropObject;
  private seed: number;
  private readonly random: () => number;

  constructor(scene: THREE.Scene, biome: Biome) {
    const space = biome.space;
    if (!space) throw new Error(`Biome ${biome.id} has no space descriptor`);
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
        size: 0.11,
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    this.stars.frustumCulled = false;
    scene.add(this.stars);

    if (space.nebula) {
      for (let i = 0; i < 3; i++) {
        const material = new THREE.MeshBasicMaterial({
          color: space.nebula,
          transparent: true,
          opacity: space.nebulaOpacity * (1 - i * 0.2),
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
          toneMapped: false,
        });
        const mesh = new THREE.Mesh(new THREE.CircleGeometry(16 + i * 7, 32), material);
        mesh.rotation.x = -Math.PI / 2;
        mesh.position.set((this.random() - 0.5) * 50, 0.018 + i * 0.002, -55 + i * 28);
        scene.add(mesh);
        this.nebulae.push({ object: mesh, speed: 0.18 + i * 0.08 });
      }
    }

    if (space.planet) {
      const group = new THREE.Group();
      const disk = new THREE.Mesh(
        new THREE.CircleGeometry(4.8, 48),
        new THREE.MeshBasicMaterial({
          color: space.planet,
          transparent: true,
          opacity: 0.32,
          depthWrite: false,
          side: THREE.DoubleSide,
          toneMapped: false,
        }),
      );
      disk.rotation.x = -Math.PI / 2;
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(5.4, 5.75, 48),
        new THREE.MeshBasicMaterial({
          color: space.planet,
          transparent: true,
          opacity: 0.2,
          depthWrite: false,
          side: THREE.DoubleSide,
          toneMapped: false,
        }),
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.002;
      group.add(disk, ring);
      group.position.set(-17, 0.027, -38);
      scene.add(group);
      this.planet = { object: group, speed: 0.08 };
    }
  }

  private resetStar(index: number): void {
    this.starPositions[index * 3] = (this.random() - 0.5) * 70;
    this.starPositions[index * 3 + 1] = 0.025 + this.random() * 0.012;
    this.starPositions[index * 3 + 2] = STAR_MIN_Z + this.random() * STAR_SPAN;
  }

  update(dt: number, scrollSpeed: number): void {
    const distance = scrollSpeed * this.space.parallax * dt;
    for (let i = 0; i < this.space.starCount; i++) {
      const zIndex = i * 3 + 2;
      this.starPositions[zIndex] += distance;
      if (this.starPositions[zIndex] > STAR_MAX_Z) {
        this.starPositions[zIndex] -= STAR_SPAN;
        this.starPositions[i * 3] = (this.random() - 0.5) * 70;
      }
    }
    this.stars.geometry.attributes.position.needsUpdate = true;

    for (const backdrop of this.nebulae) {
      backdrop.object.position.z += distance * backdrop.speed;
      if (backdrop.object.position.z > 35) backdrop.object.position.z -= 110;
    }
    if (this.planet) {
      this.planet.object.position.z += distance * this.planet.speed;
      if (this.planet.object.position.z > 35) this.planet.object.position.z -= 110;
    }
  }

  dispose(scene: THREE.Scene): void {
    const disposeObject = (object: THREE.Object3D): void => {
      scene.remove(object);
      object.traverse((child) => {
        if (!(child instanceof THREE.Mesh) && !(child instanceof THREE.Points)) return;
        child.geometry.dispose();
        const materials = Array.isArray(child.material) ? child.material : [child.material];
        for (const material of materials) material.dispose();
      });
    };
    disposeObject(this.stars);
    for (const backdrop of this.nebulae) disposeObject(backdrop.object);
    this.nebulae.length = 0;
    if (this.planet) disposeObject(this.planet.object);
  }
}
