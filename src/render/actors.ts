/**
 * ActorView: mirrors sim entities into pooled scene meshes once per frame.
 * Reads simulation state only — never writes to it.
 */
import * as THREE from 'three';
import type { World } from '../sim/world';
import { buildActorVisual, yawForAngle, type ActorVisual } from './ships';

const SHIP_Y = 0.55;

interface Slot {
  key: string;
  visual: ActorVisual;
}

export class ActorView {
  private scene: THREE.Scene;
  /** Pooled visuals by "kind|color". */
  private free = new Map<string, ActorVisual[]>();
  /** Live views keyed by sim entity id. */
  private live = new Map<number, Slot>();
  private playerViews = new Map<string, ActorVisual>();
  private t = 0;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
  }

  private acquire(kind: string, color: string): ActorVisual {
    const key = `${kind}|${color}`;
    const list = this.free.get(key);
    const visual = list?.pop() ?? (() => {
      const v = buildActorVisual(kind, color);
      this.scene.add(v.group);
      return v;
    })();
    visual.group.visible = true;
    return visual;
  }

  private release(slot: Slot): void {
    slot.visual.group.visible = false;
    slot.visual.group.position.set(0, -999, 0);
    slot.visual.group.rotation.set(0, 0, 0);
    slot.visual.group.scale.setScalar(1);
    const list = this.free.get(slot.key) ?? [];
    list.push(slot.visual);
    this.free.set(slot.key, list);
  }

  private place(visual: ActorVisual, x: number, y: number, z: number, yaw: number, flash: number): void {
    visual.group.position.set(x, y, z);
    visual.group.rotation.set(0, yaw, 0);
    if (flash > 0) {
      for (const mat of visual.flashMats) {
        mat.emissiveIntensity = (mat.userData.baseEmissive as number) + flash * 9;
      }
    }
  }

  private calm(visual: ActorVisual): void {
    for (const mat of visual.flashMats) {
      mat.emissiveIntensity = mat.userData.baseEmissive as number;
    }
  }

  sync(world: World, dt: number): void {
    this.t += dt;
    const seen = new Set<number>();

    // Players: face up-field, bank into strafe, blink while invulnerable.
    for (const p of world.players) {
      let visual = this.playerViews.get(p.id);
      if (!visual) {
        visual = this.acquire('interceptor', '#aebfd0');
        this.playerViews.set(p.id, visual);
      }
      visual.group.visible = p.alive && !(p.invuln > 0 && Math.floor(this.t * 14) % 2 === 0);
      visual.group.position.set(p.x, SHIP_Y, p.z);
      visual.group.rotation.set(0, 0, -p.bank);
      this.calm(visual);
      if (p.flash > 0) {
        for (const mat of visual.flashMats) mat.emissiveIntensity += p.flash * 7;
      }
    }

    const track = <T extends { id: number }>(
      list: readonly T[],
      kindOf: (t: T) => string,
      colorOf: (t: T) => string,
      xOf: (t: T) => number,
      zOf: (t: T) => number,
      yawOf: (t: T) => number,
      flashOf: (t: T) => number,
      yOf: number | ((t: T) => number) = SHIP_Y,
      scaleOf?: (t: T) => number,
    ): void => {
      const y = typeof yOf === 'number' ? () => yOf : yOf;
      for (const e of list) {
        seen.add(e.id);
        let slot = this.live.get(e.id);
        const kind = kindOf(e);
        const color = colorOf(e);
        if (!slot || slot.key !== `${kind}|${color}`) {
          if (slot) this.release(slot);
          slot = { key: `${kind}|${color}`, visual: this.acquire(kind, color) };
          this.live.set(e.id, slot);
        }
        this.place(slot.visual, xOf(e), y(e), zOf(e), yawOf(e), flashOf(e));
        if (scaleOf) slot.visual.group.scale.setScalar(scaleOf(e));
      }
    };

    track(world.enemies,
      (e) => e.def.mesh, (e) => e.def.color,
      (e) => e.x, (e) => e.z,
      (e) => yawForAngle(e.aimAngle), (e) => e.flash);

    if (world.boss) {
      const b = world.boss;
      track([b],
        () => b.def.mesh, () => b.def.color,
        () => b.x, () => b.z,
        () => yawForAngle(b.aimAngle), () => b.flash);
    }

    track(world.props,
      (p) => p.def.mesh, (p) => p.def.color,
      (p) => p.x, (p) => p.z,
      () => 0, (p) => p.flash,
      0,
      (p) => p.def.radius * (p.def.mesh === 'rock' ? 1.15 : 1));

    track(world.pickups,
      (k) => k.kind, () => '#ffffff',
      (k) => k.x, (k) => k.z,
      () => this.t * 2.4, () => 0,
      0.55);
    // Bobbing pickups.
    for (const k of world.pickups) {
      const slot = this.live.get(k.id);
      if (slot) slot.visual.group.position.y = 0.55 + Math.sin(this.t * 3 + k.id) * 0.14;
    }

    // Release views whose entities are gone.
    for (const [id, slot] of this.live) {
      if (!seen.has(id)) {
        this.release(slot);
        this.live.delete(id);
      }
    }
  }

  /** Clear all views (mission restart). */
  reset(): void {
    for (const slot of this.live.values()) this.release(slot);
    this.live.clear();
    for (const visual of this.playerViews.values()) this.release({ key: 'interceptor|#aebfd0', visual });
    this.playerViews.clear();
  }
}