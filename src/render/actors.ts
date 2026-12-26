/**
 * ActorView: mirrors sim entities into pooled scene meshes once per frame.
 * Reads simulation state only — never writes to it.
 */
import * as THREE from 'three';
import { content } from '../content/registry';
import { interpPos } from '../core/math';
import { fanAngle } from '../sim/weapons';
import type { EnemyEntity, World } from '../sim/world';
import { currentBiomeId, debrisColorFor } from './debris';
import { GltfModelCache } from './gltf';
import { PickupMarkers, pickupStyle } from './pickups';
import { buildActorVisual, yawForAngle, type ActorVisual } from './ships';
import { StatusMarkers } from './status';

const SHIP_Y = 0.55;
// Enough for every enemy plus the boss and spawn-armor telegraphs.
const SHIELD_CAP = 48;
const BEAM_CAP = 4;
const ENEMY_BEAM_CAP = 12;
const DRONE_CAP = 8;

interface Slot {
  key: string;
  visual: ActorVisual;
}

interface ShieldSlot {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
}

interface BeamSlot {
  /** Faint wide glow — the full damage corridor. */
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  /** Thin bright core riding the same corridor. */
  core: THREE.Mesh;
  coreMat: THREE.MeshBasicMaterial;
}

export class ActorView {
  private scene: THREE.Scene;
  /** Imported glTF models (Blender edits); procedural build is the fallback. */
  private models?: GltfModelCache | undefined;
  /** Pooled visuals by kind, color, and source. */
  private free = new Map<string, ActorVisual[]>();
  /** Live views keyed by sim entity id. */
  private live = new Map<number, Slot>();
  private playerViews = new Map<string, Slot>();
  /** Translucent shells shown while an entity's armor is up. */
  private shields: (ShieldSlot & {
    rim: THREE.Mesh<THREE.TorusGeometry, THREE.MeshBasicMaterial>;
  })[] = [];
  /** Aegis Field bubbles — one per player seat (force-field super-shield). */
  private fields: ShieldSlot[] = [];
  /** Sustained-beam corridors, one per player seat. */
  private beams: BeamSlot[] = [];
  /** Telegraphed enemy laser corridors (warning line, then beam). */
  private enemyBeams: BeamSlot[] = [];
  private tethers: THREE.Line<THREE.BufferGeometry, THREE.LineBasicMaterial>[] = [];
  /** Orbiting companion drones (Missile Drones draft). */
  private drones: THREE.Mesh[] = [];
  private readonly pickupMarkers: PickupMarkers;
  private readonly statusMarkers: StatusMarkers;
  private flashScale = 1;
  private t = 0;

  constructor(scene: THREE.Scene, models?: GltfModelCache) {
    this.scene = scene;
    this.models = models;
    this.pickupMarkers = new PickupMarkers(scene);
    this.statusMarkers = new StatusMarkers(scene);
    const geo = new THREE.IcosahedronGeometry(1, 1);
    const rimGeo = new THREE.TorusGeometry(1, 0.016, 6, 48);
    for (let i = 0; i < SHIELD_CAP; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x9fd8ff,
        transparent: true,
        opacity: 0.2,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      const rim = new THREE.Mesh(rimGeo, mat.clone());
      rim.rotation.x = -Math.PI / 2;
      rim.visible = false;
      scene.add(mesh, rim);
      this.shields.push({ mesh, mat, rim });
    }
    const beamGeo = new THREE.PlaneGeometry(1, 1);
    const makeBeamSlot = (): BeamSlot => {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.5,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      });
      const mesh = new THREE.Mesh(beamGeo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.visible = false;
      scene.add(mesh);
      const coreMat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      });
      const core = new THREE.Mesh(beamGeo, coreMat);
      core.rotation.x = -Math.PI / 2;
      core.visible = false;
      scene.add(core);
      return { mesh, mat, core, coreMat };
    };
    for (let i = 0; i < BEAM_CAP; i++) this.beams.push(makeBeamSlot());
    for (let i = 0; i < ENEMY_BEAM_CAP; i++) this.enemyBeams.push(makeBeamSlot());
    for (let i = 0; i < 10; i++) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
      const line = new THREE.Line(
        geo,
        new THREE.LineBasicMaterial({ color: 0x3ddc84, transparent: true, opacity: 0.8 }),
      );
      line.visible = false;
      line.frustumCulled = false;
      scene.add(line);
      this.tethers.push(line);
    }
    const droneGeo = new THREE.OctahedronGeometry(0.16, 0);
    for (let i = 0; i < DRONE_CAP; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0x7efad9, toneMapped: false });
      const mesh = new THREE.Mesh(droneGeo, mat);
      mesh.visible = false;
      scene.add(mesh);
      this.drones.push(mesh);
    }
    // Force-field bubbles: roomy spheres around the fighter while the
    // Aegis Field power-up burns.
    const fieldGeo = new THREE.SphereGeometry(1, 20, 14);
    for (let i = 0; i < 4; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x48dbfb,
        transparent: true,
        opacity: 0.18,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      });
      const mesh = new THREE.Mesh(fieldGeo, mat);
      mesh.visible = false;
      scene.add(mesh);
      this.fields.push({ mesh, mat });
    }
  }

  private visualKey(kind: string, color: string): string {
    // Keep procedural views in a separate pool so a late import can replace them.
    return `${kind}|${color}|${this.models?.has(kind) ? 'gltf' : 'procedural'}`;
  }

  private acquire(key: string, kind: string, color: string): ActorVisual {
    const list = this.free.get(key);
    const visual =
      list?.pop() ??
      (() => {
        const v = this.models?.get(kind, color) ?? buildActorVisual(kind, color);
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

  private place(
    visual: ActorVisual,
    x: number,
    y: number,
    z: number,
    yaw: number,
    flash: number,
  ): void {
    visual.group.position.set(x, y, z);
    visual.group.rotation.set(0, yaw, 0);
    for (const mat of visual.flashMats) {
      mat.emissiveIntensity = (mat.userData.baseEmissive as number) + flash * 9 * this.flashScale;
    }
  }

  private calm(visual: ActorVisual): void {
    for (const mat of visual.flashMats) {
      mat.emissiveIntensity = mat.userData.baseEmissive as number;
    }
  }

  /** `alpha` is the fraction between the last two fixed steps; positions
   *  are interpolated px→x so motion stays smooth at any refresh rate. */
  sync(world: World, dt: number, alpha = 1): void {
    this.t += dt;
    const seen = new Set<number>();
    const biomeId = currentBiomeId(world.run.missionIndex);

    // Players: face up-field, bank into strafe, blink while invulnerable.
    for (const [i, p] of world.players.entries()) {
      const px = interpPos(p.px, p.x, alpha);
      const pz = interpPos(p.pz, p.z, alpha);
      const key = this.visualKey(p.ship.mesh, '#aebfd0');
      let slot = this.playerViews.get(p.id);
      if (!slot || slot.key !== key) {
        if (slot) this.release(slot);
        slot = { key, visual: this.acquire(key, p.ship.mesh, '#aebfd0') };
        this.playerViews.set(p.id, slot);
      }
      const visual = slot.visual;
      const steadyInvulnerability = this.flashScale < 1 && p.invuln > 0;
      const blink = !steadyInvulnerability && p.invuln > 0 && Math.floor(this.t * 14) % 2 === 0;
      visual.group.visible = p.alive && !blink;
      visual.group.position.set(px, SHIP_Y, pz);
      visual.group.rotation.set(0, 0, -p.bank);
      // Cloak: fade the hull so the player can see the cloak state.
      for (const mat of visual.flashMats) {
        mat.opacity = p.cloakT > 0 ? 0.35 : steadyInvulnerability ? 0.68 : 1;
        mat.transparent = mat.opacity < 1;
        mat.depthWrite = !mat.transparent;
      }
      this.calm(visual);
      if (p.flash > 0) {
        for (const mat of visual.flashMats) mat.emissiveIntensity += p.flash * 7 * this.flashScale;
      }
      // Aegis Field and the regenerating pool share a blue bubble. The
      // temporary field remains total immunity; the pool can spill to hull.
      const field = this.fields[i];
      if (field) {
        field.mesh.visible = p.alive && (p.shieldT > 0 || p.shield > 0);
        if (field.mesh.visible) {
          const pulse = 1 + 0.06 * this.flashScale * Math.sin(this.t * 7);
          field.mesh.position.set(px, SHIP_Y, pz);
          field.mesh.scale.setScalar(p.ship.radius * 2.2 * pulse);
          field.mat.color.set(p.shieldT > 0 ? 0x48dbfb : 0x9fd8ff);
          field.mat.opacity = 0.11 + 0.09 * this.flashScale * (0.5 + 0.5 * Math.sin(this.t * 9));
          field.mesh.rotation.y = this.t * 0.8;
        }
      }
    }
    for (let i = world.players.length; i < this.fields.length; i++) {
      this.fields[i]!.mesh.visible = false;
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
        const key = this.visualKey(kind, color);
        if (!slot || slot.key !== key) {
          if (slot) this.release(slot);
          slot = { key, visual: this.acquire(key, kind, color) };
          this.live.set(e.id, slot);
        }
        this.place(slot.visual, xOf(e), y(e), zOf(e), yawOf(e), flashOf(e));
        if (scaleOf) slot.visual.group.scale.setScalar(scaleOf(e));
      }
    };

    this.syncTethers(world, alpha);
    // Frozen enemies flash an icy tint (Cryo Rounds draft).
    const ICE = '#9be8ff';
    track(
      world.enemies,
      (e) => e.def.mesh,
      (e) => (e.freezeT > 0 ? ICE : e.def.color),
      (e) => interpPos(e.px, e.x, alpha),
      (e) => interpPos(e.pz, e.z, alpha),
      (e) => (e.bossParentId === undefined ? yawForAngle(e.aimAngle) : 0),
      (e) => e.flash,
    );

    // Kamikaze telegraph: blink while still in the approach delay, then
    // become steadily visible for the charge. Explicitly restoring visibility
    // matters when the last warning blink happened to be an "off" frame.
    for (const e of world.enemies) {
      if (e.def.pattern.kind !== 'charge') continue;
      const slot = this.live.get(e.id);
      if (slot) {
        slot.visual.group.visible = e.charging || Math.floor(this.t * 6) % 2 === 0;
      }
    }

    // Segmented mobs: every living piece gets its own pooled visual.
    track(
      world.enemies.flatMap((e) => e.segments.filter((s) => !s.dead)),
      (s) => s.def.mesh,
      (s) => s.color,
      (s) => interpPos(s.px, s.x, alpha),
      (s) => interpPos(s.pz, s.z, alpha),
      () => 0,
      (s) => s.flash,
      SHIP_Y,
      (s) => s.def.radius * 1.5,
    );

    if (world.boss) {
      const b = world.boss;
      track(
        [b],
        () => b.def.mesh,
        () => b.def.color,
        () => interpPos(b.px, b.x, alpha),
        () => interpPos(b.pz, b.z, alpha),
        () => (b.def.modules.length > 0 ? 0 : yawForAngle(b.aimAngle)),
        () => b.flash,
      );
    }

    track(
      world.props.filter((p) => !p.dead),
      (p) => p.def.mesh,
      (p) => debrisColorFor(biomeId, p.def),
      (p) => interpPos(p.px, p.x, alpha),
      (p) => interpPos(p.pz, p.z, alpha),
      () => 0,
      (p) => p.flash,
      (p) => Math.min(p.def.radius * 0.6, 0.82),
      (p) => p.def.radius,
    );
    // Shards spin quickly, larger rocks precess, and crates stay nearly upright.
    for (const pr of world.props) {
      const slot = this.live.get(pr.id);
      if (!slot) continue;
      const phase = pr.id * 2.4;
      const direction = pr.id % 2 === 0 ? 1 : -1;
      if (!pr.def.drift) {
        const rock = 0.21 * Math.sin(this.t * 0.8 + phase);
        slot.visual.group.rotation.set(rock, phase + direction * this.t * 0.23, -rock);
        continue;
      }
      const spin = pr.def.drift.speed;
      slot.visual.group.rotation.set(
        phase + this.t * spin * 0.58,
        phase * 0.7 + direction * this.t * spin * 0.82,
        phase * 0.4 + this.t * spin * 0.24,
      );
    }

    track(
      world.pickups.filter((k) => !k.dead),
      (k) => pickupStyle(k).mesh,
      (k) => pickupStyle(k).color,
      (k) => interpPos(k.px, k.x, alpha),
      (k) => interpPos(k.pz, k.z, alpha),
      (k) => Math.sin(this.t * 1.65 + k.id) * 0.38,
      () => 0,
      (k) => 0.63 + Math.sin(this.t * 2.8 + k.id) * 0.11,
      (k) => pickupStyle(k).scale,
    );
    for (const pickup of world.pickups) {
      const visual = this.live.get(pickup.id)?.visual;
      if (!visual) continue;
      // Keep the 3D symbols legible at the larger scale under the combat bloom.
      for (const mat of visual.flashMats) mat.emissiveIntensity *= 0.45;
    }
    this.pickupMarkers.sync(world.pickups, alpha);

    // Release views whose entities are gone.
    for (const [id, slot] of this.live) {
      if (!seen.has(id)) {
        this.release(slot);
        this.live.delete(id);
      }
    }

    this.syncShields(world, alpha);
    this.syncBeams(world, alpha);
    this.syncDrones(world, alpha);
    this.statusMarkers.sync(world, this.t, alpha);
  }

  setFlashReduced(on: boolean): void {
    this.flashScale = on ? 0.3 : 1;
  }

  private syncTethers(world: World, alpha: number): void {
    type Endpoint = { x: number; z: number; px?: number; pz?: number };
    let used = 0;
    const place = (from: Endpoint, to: Endpoint, color: string, opacity: number): void => {
      const line = this.tethers[used];
      if (!line) return;
      used++;
      const pos = line.geometry.attributes.position as THREE.BufferAttribute;
      pos.setXYZ(
        0,
        interpPos(from.px, from.x, alpha),
        SHIP_Y + 0.15,
        interpPos(from.pz, from.z, alpha),
      );
      pos.setXYZ(1, interpPos(to.px, to.x, alpha), SHIP_Y + 0.15, interpPos(to.pz, to.z, alpha));
      pos.needsUpdate = true;
      line.material.color.set(color);
      line.material.opacity = opacity;
      line.visible = true;
    };
    for (const enemy of world.enemies) {
      if (enemy.dead) continue;
      if (enemy.shieldTenderId !== undefined && enemy.shield > 0) {
        const tender = world.enemies.find((e) => e.id === enemy.shieldTenderId && !e.dead);
        if (tender) place(tender, enemy, '#91e6ff', 0.95);
      }
      if (enemy.towTargetId !== undefined) {
        const rock = world.props.find((p) => p.id === enemy.towTargetId && !p.dead);
        if (rock) place(enemy, rock, '#ffb060', enemy.laserT > 0 ? 0.42 : 1);
      }
      if (enemy.def.repair) {
        let best: EnemyEntity | undefined;
        let bestDistance = enemy.def.repair.range ** 2;
        for (const other of world.enemies) {
          if (other === enemy || other.dead || other.hp >= other.maxHp) continue;
          const distance = (other.x - enemy.x) ** 2 + (other.z - enemy.z) ** 2;
          if (distance < bestDistance) {
            bestDistance = distance;
            best = other;
          }
        }
        if (best) place(enemy, best, '#3ddc84', 0.8);
      }
    }
    for (let i = used; i < this.tethers.length; i++) this.tethers[i]!.visible = false;
  }

  /** Companion drones: orbiting octahedra, one per drafted tier. */
  private syncDrones(world: World, alpha: number): void {
    let used = 0;
    for (const p of world.players) {
      if (!p.alive) continue;
      const px = interpPos(p.px, p.x, alpha);
      const pz = interpPos(p.pz, p.z, alpha);
      const n = p.stats.companions;
      for (let i = 0; i < n && used < DRONE_CAP; i++) {
        const a = this.t * 2.6 + (i / Math.max(1, n)) * Math.PI * 2;
        const m = this.drones[used++]!;
        m.visible = true;
        m.position.set(px + Math.cos(a) * 1.15, SHIP_Y + 0.1, pz + Math.sin(a) * 1.15);
        m.rotation.y = this.t * 4;
      }
    }
    for (let i = used; i < DRONE_CAP; i++) this.drones[i]!.visible = false;
  }

  /** Sustained beams: glowing corridors from each ship to the top edge. */
  private syncBeams(world: World, alpha: number): void {
    let used = 0;
    const top = world.bounds.minZ - 2;
    for (const p of world.players) {
      if (!p.alive || !p.beam || used >= BEAM_CAP) continue;
      const s = this.beams[used++]!;
      const px = interpPos(p.px, p.x, alpha);
      const pz = interpPos(p.pz, p.z, alpha);
      const length = Math.max(0.5, pz - top);
      s.mat.color.set(p.beam.color);
      s.mat.opacity = 0.16 + 0.05 * Math.sin(this.t * 26);
      s.mesh.visible = true;
      s.mesh.position.set(px, SHIP_Y + 0.05, pz - length / 2);
      s.mesh.scale.set(p.beam.halfWidth * 2, length, 1);
      // Thin bright core: a quarter of the corridor width, near-opaque.
      s.coreMat.color.set(p.beam.color);
      s.coreMat.opacity = 0.9 + 0.1 * Math.sin(this.t * 26);
      s.core.visible = true;
      s.core.position.set(px, SHIP_Y + 0.06, pz - length / 2);
      s.core.scale.set(p.beam.halfWidth * 0.5, length, 1);
    }
    for (let i = used; i < BEAM_CAP; i++) {
      this.beams[i]!.mesh.visible = false;
      this.beams[i]!.core.visible = false;
    }
    // Enemy telegraphed lasers: thin warning line, then a deadly corridor.
    let eUsed = 0;
    const bottom = world.bounds.maxZ + 2;
    for (const e of world.enemies) {
      if (e.dead || e.laserPhase === 0 || eUsed >= ENEMY_BEAM_CAP) continue;
      const weapon = content.weapons.get(e.def.weapon ?? '');
      if (!weapon) continue;
      const ex = interpPos(e.px, e.x, alpha);
      const ez = interpPos(e.pz, e.z, alpha);
      if (e.def.id === 'pincer') {
        if (e.laserPhase !== 1) continue;
        for (let i = 0; i < weapon.count && eUsed < ENEMY_BEAM_CAP; i++) {
          const angle = fanAngle(e.aimAngle, weapon.spread, i, weapon.count);
          const dx = Math.cos(angle);
          const dz = Math.sin(angle);
          const edge = dx < 0 ? world.bounds.minX - 1 : world.bounds.maxX + 1;
          const length = Math.min((edge - ex) / dx, (bottom - ez) / dz);
          const s = this.enemyBeams[eUsed++]!;
          for (const mesh of [s.mesh, s.core]) {
            mesh.visible = true;
            mesh.userData.weaponFamily = 'pincer';
            mesh.position.set(ex + (dx * length) / 2, SHIP_Y + 0.05, ez + (dz * length) / 2);
            mesh.rotation.z = Math.atan2(dx, dz);
          }
          s.mat.color.set('#fa6b36');
          s.mat.opacity = 0.25 + 0.08 * Math.sin(this.t * 14) * this.flashScale;
          s.mesh.scale.set(0.42, length, 1);
          s.coreMat.color.set('#ffbf8a');
          s.coreMat.opacity = 0.78;
          s.core.scale.set(0.07, length, 1);
        }
        continue;
      }
      const s = this.enemyBeams[eUsed++]!;
      const length = Math.max(0.5, bottom - ez);
      const warn = e.laserPhase === 1;
      const railWarning = weapon.family === 'railgun';
      const corridorColor = railWarning ? '#ffb347' : weapon.color;
      s.mat.color.set(corridorColor);
      s.mat.opacity = railWarning
        ? 0.2 + 0.12 * Math.sin(this.t * 16)
        : warn
          ? 0.3 + 0.15 * Math.sin(this.t * 20)
          : 0.85;
      s.mesh.visible = true;
      s.mesh.userData.weaponFamily = weapon.family;
      s.mesh.position.set(ex, SHIP_Y + 0.05, ez + length / 2);
      s.mesh.rotation.z = 0;
      // Rail sentries paint a hairline firing solution, not a wide laser
      // corridor. The physical amber slug appears only after this disappears.
      const halfWidth = weapon.size + (e.bossParentId === undefined ? 0 : 0.3);
      s.mesh.scale.set(halfWidth * (railWarning ? 1.15 : 2), length, 1);
      s.coreMat.color.set(railWarning ? '#fff1c7' : weapon.color);
      s.coreMat.opacity = railWarning ? 0.68 : warn ? 0.4 : 0.95;
      s.core.visible = true;
      s.core.userData.weaponFamily = weapon.family;
      s.core.position.set(ex, SHIP_Y + 0.06, ez + length / 2);
      s.core.rotation.z = 0;
      s.core.scale.set(weapon.size * (railWarning ? 0.22 : 0.5), length, 1);
    }
    for (let i = eUsed; i < ENEMY_BEAM_CAP; i++) {
      this.enemyBeams[i]!.mesh.visible = false;
      this.enemyBeams[i]!.core.visible = false;
    }
  }

  /** Blue shield bubbles and armor telegraphs over protected entities. */
  private syncShields(world: World, alpha: number): void {
    let used = 0;
    const place = (
      x: number,
      z: number,
      radius: number,
      color: string,
      outlined: boolean,
    ): void => {
      if (used >= SHIELD_CAP) return;
      const s = this.shields[used++]!;
      const pulse = 0.5 + 0.5 * Math.sin(this.t * 9);
      s.mat.color.set(color);
      s.mat.opacity = outlined ? 0.042 : 0.14 + 0.16 * pulse;
      s.mesh.visible = true;
      s.mesh.position.set(x, SHIP_Y + 0.12, z);
      s.mesh.scale.setScalar(radius * 1.35);
      s.mesh.rotation.y = this.t * 1.6;
      s.mesh.rotation.x = this.t * 0.7;
      s.rim.visible = outlined;
      if (outlined) {
        s.rim.position.set(x, SHIP_Y + 0.08, z);
        s.rim.scale.setScalar(radius * 1.28);
        s.rim.material.color.set(color);
        s.rim.material.opacity = 0.66 + 0.15 * pulse * this.flashScale;
      }
    };
    for (const e of world.enemies) {
      if (e.dead || (e.armor <= 0 && e.shield <= 0)) continue;
      place(
        interpPos(e.px, e.x, alpha),
        interpPos(e.pz, e.z, alpha),
        e.def.radius,
        e.shield > 0 ? '#48dbfb' : '#9fd8ff',
        e.shieldTenderId !== undefined || e.bossParentId !== undefined,
      );
    }
    const boss = world.boss;
    if (boss && !boss.dead && (boss.armor > 0 || boss.shield > 0)) {
      place(
        interpPos(boss.px, boss.x, alpha),
        interpPos(boss.pz, boss.z, alpha),
        boss.def.radius,
        boss.shield > 0 ? '#48dbfb' : '#9fd8ff',
        boss.def.modules.length > 0,
      );
    }
    for (let i = used; i < SHIELD_CAP; i++) {
      this.shields[i]!.mesh.visible = false;
      this.shields[i]!.rim.visible = false;
    }
  }

  /** Clear all views (mission restart). */
  reset(): void {
    this.pickupMarkers.reset();
    this.statusMarkers.reset();
    for (const slot of this.live.values()) this.release(slot);
    this.live.clear();
    for (const slot of this.playerViews.values()) this.release(slot);
    this.playerViews.clear();
    for (const s of this.shields) {
      s.mesh.visible = false;
      s.rim.visible = false;
    }
    for (const s of this.fields) s.mesh.visible = false;
    for (const s of [...this.beams, ...this.enemyBeams]) {
      s.mesh.visible = false;
      s.core.visible = false;
    }
    for (const d of this.drones) d.visible = false;
    for (const t of this.tethers) t.visible = false;
  }
}
