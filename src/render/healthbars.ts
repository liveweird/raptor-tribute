/**
 * Overhead mini health bars: pooled billboard quads that appear over an
 * enemy once it has been hit and slowly fade out when it stops being hit.
 * Pure presentation — reads sim `hp`/`hpBar` state, never writes it.
 */
import * as THREE from 'three';
import type { World } from '../sim/world';

const BAR_CAP = 96;
const BAR_H = 0.16;
/** Seconds of fade-out after the bar's ttl runs down. */
const FADE_WINDOW = 1.0;

interface Bar {
  group: THREE.Group;
  bg: THREE.Mesh;
  bgMat: THREE.MeshBasicMaterial;
  fill: THREE.Mesh;
  fillMat: THREE.MeshBasicMaterial;
}

export class HealthBars {
  private bars: Bar[] = [];

  constructor(
    scene: THREE.Scene,
    private camera: THREE.Camera,
  ) {
    const geo = new THREE.PlaneGeometry(1, 1);
    for (let i = 0; i < BAR_CAP; i++) {
      const group = new THREE.Group();
      const bgMat = new THREE.MeshBasicMaterial({
        color: 0x0a0c10,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
        toneMapped: false,
      });
      const bg = new THREE.Mesh(geo, bgMat);
      const fillMat = new THREE.MeshBasicMaterial({
        color: 0x7cfc7c,
        transparent: true,
        opacity: 1,
        depthWrite: false,
        toneMapped: false,
      });
      const fill = new THREE.Mesh(geo, fillMat);
      fill.position.z = 0.01; // sit just in front of the backdrop
      group.add(bg, fill);
      group.visible = false;
      scene.add(group);
      this.bars.push({ group, bg, bgMat, fill, fillMat });
    }
  }

  sync(world: World): void {
    const q = this.camera.quaternion; // billboard toward the camera
    let used = 0;
    const drawBar = (
      x: number,
      z: number,
      hp: number,
      maxHp: number,
      hpBar: number,
      radius: number,
    ): void => {
      if (hpBar <= 0 || used >= BAR_CAP) return;
      const bar = this.bars[used++];
      const frac = Math.max(0, Math.min(1, hp / maxHp));
      const w = 0.7 + radius * 0.9;
      // Backdrop spans the full width; the fill shrinks from the right.
      bar.bg.scale.set(w, BAR_H, 1);
      bar.fill.scale.set(Math.max(0.001, w * frac), BAR_H * 0.55, 1);
      bar.fill.position.x = -(w * (1 - frac)) / 2;
      bar.fillMat.color.setHSL(frac * 0.33, 0.95, 0.55); // red (low) → green (high)
      const alpha = Math.min(1, hpBar / FADE_WINDOW);
      bar.bgMat.opacity = 0.72 * alpha;
      bar.fillMat.opacity = alpha;
      bar.group.visible = true;
      bar.group.position.set(x, 1.35 + radius * 0.35, z);
      bar.group.quaternion.copy(q);
    };
    for (const e of world.enemies) {
      if (e.dead) continue;
      drawBar(e.x, e.z, e.hp, e.maxHp, e.hpBar, e.def.radius);
      // Segmented mobs bar their pieces, not the (hidden) body.
      for (const s of e.segments) {
        if (s.dead) continue;
        drawBar(s.x, s.z, s.hp, s.maxHp, s.hpBar, s.def.radius);
      }
    }
    // Destructible cover shows the same energy bar once it has been hit.
    for (const pr of world.props) {
      if (pr.dead) continue;
      drawBar(pr.x, pr.z, pr.hp, pr.maxHp, pr.hpBar, pr.def.radius);
    }
    for (let i = used; i < this.bars.length; i++) this.bars[i].group.visible = false;
  }
}
