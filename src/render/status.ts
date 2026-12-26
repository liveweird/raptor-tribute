import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { interpPos } from '../core/math';
import { MAX_ENEMIES, type PlayerEntity, type World } from '../sim/world';

type Pattern = 'arc' | 'dash' | 'point';

/** A shrinking perimeter cues the last quarter-second of an effect. */
const endFactor = (seconds: number) => 0.82 + 0.18 * Math.min(1, seconds / 0.25);

function markerGeometry(pattern: Pattern): THREE.BufferGeometry {
  const count = { arc: 2, dash: 6, point: 8 }[pattern];
  const span = { arc: 0.72, dash: 0.45, point: 0.14 }[pattern];
  const step = (Math.PI * 2) / count;
  const parts = [];
  for (let i = 0; i < count; i++) {
    parts.push(
      new THREE.RingGeometry(
        pattern === 'point' ? 0.75 : 0.9,
        1,
        10,
        1,
        step * i,
        step * span,
      ).rotateX(-Math.PI / 2),
    );
  }
  const combined = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  return combined;
}

/** Persistent, non-flashing status cues under actors. Hulls stay readable above the markers. */
export class StatusMarkers {
  private readonly patterns: Record<Pattern, THREE.InstancedMesh>;
  private readonly transform = new THREE.Object3D();
  private readonly color = new THREE.Color();

  constructor(scene: THREE.Scene) {
    const material = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0.59,
      depthWrite: false,
    });
    const mesh = (pattern: Pattern) => {
      const m = new THREE.InstancedMesh(markerGeometry(pattern), material, MAX_ENEMIES * 2);
      m.name = `Status ${pattern}`;
      m.frustumCulled = false;
      m.count = 0;
      scene.add(m);
      return m;
    };
    this.patterns = { arc: mesh('arc'), dash: mesh('dash'), point: mesh('point') };
  }

  private mark(
    pattern: Pattern,
    x: number,
    z: number,
    radius: number,
    color: number,
    rotation: number,
  ): void {
    const mesh = this.patterns[pattern];
    if (mesh.count === mesh.instanceMatrix.count) return;
    this.transform.position.set(x, 0.31, z);
    this.transform.rotation.y = rotation;
    this.transform.scale.setScalar(radius);
    this.transform.updateMatrix();
    mesh.setMatrixAt(mesh.count, this.transform.matrix);
    mesh.setColorAt(mesh.count++, this.color.setHex(color));
  }

  private player(p: PlayerEntity, t: number, alpha: number): void {
    if (!p.alive) return;
    const x = interpPos(p.px, p.x, alpha);
    const z = interpPos(p.pz, p.z, alpha);
    const r = p.ship.radius;
    if (p.shieldT > 0) this.mark('arc', x, z, r * 2.15 * endFactor(p.shieldT), 0x55dfff, t * 0.7);
    if (p.cloakT > 0) this.mark('dash', x, z, r * 1.65 * endFactor(p.cloakT), 0xada7ff, t * 0.34);
    if (p.hyperT > 0) this.mark('point', x, z, r * 1.88 * endFactor(p.hyperT), 0xffae59, -t * 1.5);
    else if (p.speedT > 0)
      this.mark('point', x, z, r * 1.88 * endFactor(p.speedT), 0xffec8d, -t * 0.9);
    if (p.magnetT > 0) this.mark('arc', x, z, r * 2.5 * endFactor(p.magnetT), 0x7affdd, -t * 1.1);
    else if (p.bountyT > 0)
      this.mark('dash', x, z, r * 2.5 * endFactor(p.bountyT), 0xec8ee1, t * 0.8);
    else if (p.scrapShieldT > 0)
      this.mark('dash', x, z, r * 2.5 * endFactor(p.scrapShieldT), 0xa2ceff, -t * 0.8);
  }

  sync(world: World, t: number, alpha: number): void {
    this.reset();
    for (const p of world.players) this.player(p, t, alpha);
    for (const e of world.enemies) {
      if (e.dead || (e.freezeT <= 0 && e.burnT <= 0 && e.poisonT <= 0)) continue;
      const x = interpPos(e.px, e.x, alpha);
      const z = interpPos(e.pz, e.z, alpha);
      const r = e.def.radius;
      if (e.freezeT > 0) this.mark('point', x, z, r * 1.4 * endFactor(e.freezeT), 0x8ddcfe, e.id);
      if (e.poisonT > 0)
        this.mark('dash', x, z, r * 1.52 * endFactor(e.poisonT), 0xa5df66, t * 0.9 + e.id);
      if (e.burnT > 0)
        this.mark('arc', x, z, r * 1.65 * endFactor(e.burnT), 0xff8e45, -t * 1.7 + e.id);
    }
    const boss = world.boss;
    if (boss && !boss.dead && boss.freezeT > 0) {
      this.mark(
        'point',
        interpPos(boss.px, boss.x, alpha),
        interpPos(boss.pz, boss.z, alpha),
        boss.def.radius * 1.35 * endFactor(boss.freezeT),
        0x8ddcfe,
        boss.id,
      );
    }
    for (const mesh of Object.values(this.patterns)) {
      mesh.instanceMatrix.needsUpdate = mesh.count > 0;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = mesh.count > 0;
    }
  }

  reset(): void {
    for (const mesh of Object.values(this.patterns)) mesh.count = 0;
  }
}
