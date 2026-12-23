/**
 * Scene rig: renderer, camera, global lights and the bloom post chain.
 * Everything else under render/ hangs off this.
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import type { Biome } from '../content/schemas';

const CAM_POS = new THREE.Vector3(0, 33, 17);
const CAM_TARGET = new THREE.Vector3(0, 0, -5);

export class SceneRig {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  private composer: EffectComposer;
  private shake = new THREE.Vector3();

  constructor(container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    container.appendChild(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(52, 1, 0.1, 220);
    this.camera.position.copy(CAM_POS);
    this.camera.lookAt(CAM_TARGET);

    // Base lighting: cool sky fill + warm key. Explosions add dynamic
    // point lights via render/vfx.ts.
    const hemi = new THREE.HemisphereLight(0x93a7cc, 0x241a16, 0.6);
    const key = new THREE.DirectionalLight(0xfff1de, 1.5);
    key.position.set(14, 26, 12);
    this.scene.add(hemi, key);

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.composer.addPass(new UnrealBloomPass(new THREE.Vector2(1, 1), 0.85, 0.55, 0.32));
    this.composer.addPass(new OutputPass());

    this.resize();
    window.addEventListener('resize', () => {
      this.resize();
    });
  }

  /** Fog/background per biome palette. */
  applyBiome(biome: Biome): void {
    this.scene.background = new THREE.Color(biome.palette.sky);
    this.scene.fog = new THREE.Fog(biome.palette.fog, 48, 120);
  }

  /** Screen-shake offset (units), applied on top of the base camera pose. */
  setShake(x: number, y: number, z: number): void {
    this.shake.set(x, y, z);
  }

  resize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
  }

  render(): void {
    this.camera.position.set(
      CAM_POS.x + this.shake.x,
      CAM_POS.y + this.shake.y,
      CAM_POS.z + this.shake.z,
    );
    this.camera.lookAt(CAM_TARGET);
    this.composer.render();
  }
}
