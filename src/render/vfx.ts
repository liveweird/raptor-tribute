/**
 * Vfx: event-driven juice. Drains the sim's event queue into particles,
 * debris, dynamic point lights, shockwave rings, screen shake and the
 * hit-stop request the sim already set on the world.
 */
import * as THREE from 'three';
import { content } from '../content/registry';
import type { GameEvent } from '../sim/world';
import { DebrisPool, ParticleSystem } from './pools';

const LIGHT_POOL = 6;
const RING_POOL = 5;

interface LightSlot {
  light: THREE.PointLight;
  ttl: number;
  max: number;
  power: number;
}
interface RingSlot {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  ttl: number;
  max: number;
  alpha: number;
}

export class Vfx {
  private particles: ParticleSystem;
  private debris: DebrisPool;
  private lights: LightSlot[] = [];
  private rings: RingSlot[] = [];
  private dimColor = new THREE.Color();
  private trauma = 0;
  private t = 0;
  /** Accessibility toggles (title screen, persisted): shake off means no
   *  trauma ever accumulates; reduced flashes dim lights and rings. */
  private shakeEnabled = true;
  private flashReduced = false;

  constructor(scene: THREE.Scene) {
    this.particles = new ParticleSystem(scene);
    this.debris = new DebrisPool(scene);
    for (let i = 0; i < LIGHT_POOL; i++) {
      const light = new THREE.PointLight(0x000000, 0, 22, 1.8);
      light.position.set(0, -99, 0);
      scene.add(light);
      this.lights.push({ light, ttl: 0, max: 1, power: 0 });
    }
    const ringGeo = new THREE.RingGeometry(0.86, 1, 40);
    for (let i = 0; i < RING_POOL; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      });
      const mesh = new THREE.Mesh(ringGeo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.y = 0.3;
      mesh.visible = false;
      scene.add(mesh);
      this.rings.push({ mesh, mat, ttl: 0, max: 1, alpha: 0.95 });
    }
  }

  private flashLight(x: number, z: number, color: string, power: number, ttl: number): void {
    if (this.flashReduced) power *= 0.25;
    // Reuse the dimmest slot so big moments always get a light.
    const first = this.lights[0];
    if (!first) return;
    let slot = first;
    for (const l of this.lights) if (l.light.intensity < slot.light.intensity) slot = l;
    slot.light.color.set(color);
    slot.light.position.set(x, 1.4, z);
    slot.light.intensity = power;
    slot.power = power;
    slot.ttl = slot.max = ttl;
  }

  private shockwave(
    x: number,
    z: number,
    color: string,
    grow: number,
    ttl: number,
    start = 0.6,
    alpha = 0.95,
  ): void {
    if (this.flashReduced) alpha *= 0.35;
    const first = this.rings[0];
    if (!first) return;
    let slot = first;
    for (const r of this.rings) if (r.ttl < slot.ttl) slot = r;
    slot.mesh.visible = true;
    slot.mesh.position.set(x, 0.3, z);
    slot.mesh.scale.setScalar(start);
    slot.mat.color.set(color);
    slot.mat.opacity = alpha;
    slot.alpha = alpha;
    slot.ttl = slot.max = ttl;
    (slot.mesh.userData as { grow?: number }).grow = grow;
  }

  /** Accessibility: turn camera shake off (trauma stops accumulating). */
  setShakeEnabled(on: boolean): void {
    this.shakeEnabled = on;
    if (!on) this.trauma = 0;
  }

  /** Accessibility: dim flash lights and shockwave rings. */
  setFlashReduced(on: boolean): void {
    this.flashReduced = on;
  }

  addTrauma(amount: number): void {
    if (!this.shakeEnabled) return;
    this.trauma = Math.min(1, this.trauma + amount);
  }

  /**
   * Particles communicate direction and event type, so reduced-flash mode
   * preserves their count, motion and hue while lowering additive color
   * energy to roughly the same level as reduced lights and rings.
   */
  private burst(...args: Parameters<ParticleSystem['burst']>): void {
    if (!this.flashReduced) {
      this.particles.burst(...args);
      return;
    }
    const [x, y, z, count, color, speed, life, upBias] = args;
    const reducedColor = `#${this.dimColor.set(color).multiplyScalar(0.28).getHexString()}`;
    this.particles.burst(x, y, z, count, reducedColor, speed, life, upBias);
  }

  private directionalBurst(...args: Parameters<ParticleSystem['directionalBurst']>): void {
    if (!this.flashReduced) {
      this.particles.directionalBurst(...args);
      return;
    }
    const [x, y, z, count, color, speed, life, dx, dz] = args;
    const reducedColor = `#${this.dimColor.set(color).multiplyScalar(0.28).getHexString()}`;
    this.particles.directionalBurst(x, y, z, count, reducedColor, speed, life, dx, dz);
  }

  private shot(ev: Extract<GameEvent, { t: 'shot' }>): void {
    const weapon = content.weapons.get(ev.weaponId);
    const color = weapon?.color ?? (ev.owner === 'player' ? '#9eefff' : '#ff766d');
    const hostileCore = ev.owner === 'enemy' ? '#ffd0ca' : '#f2fcff';
    const boost = ev.alt ? 1 : 0;
    // Each family has a firing signature: hot exhaust for ordnance,
    // needle sparks for a rail slug, and a clean flash for laser pulses.
    if (weapon?.family === 'rocket' || weapon?.family === 'homing') {
      this.burst(ev.x, 0.55, ev.z, 7 + 4 * boost, '#ff9f43', 4.8, 0.22, 0.1);
      this.burst(ev.x, 0.55, ev.z, 3, ev.alt ? color : hostileCore, 3.2, 0.1, 0.05);
    } else if (weapon?.family === 'bomb') {
      this.burst(ev.x, 0.55, ev.z, 5 + 2 * boost, '#ffd27a', 3.4, 0.2, 0.15);
      this.burst(ev.x, 0.55, ev.z, 2, color, 2.2, 0.12, 0.08);
    } else if (weapon?.family === 'railgun') {
      this.burst(ev.x, 0.55, ev.z, 11, color, 8.5, 0.16, 0.05);
      this.burst(ev.x, 0.55, ev.z, 4, hostileCore, 4, 0.08, 0);
      this.flashLight(ev.x, ev.z, color, 13, 0.09);
    } else if (weapon?.family === 'laser') {
      this.burst(ev.x, 0.55, ev.z, 4, color, 5, 0.1, 0.02);
      this.burst(ev.x, 0.55, ev.z, 2, hostileCore, 3, 0.07, 0);
    } else if (weapon?.family === 'plasma') {
      // Plasma launches as a soft colored corona, unlike a powder flash or
      // exhaust plume. Firework children inherit their authored warm color.
      this.burst(ev.x, 0.55, ev.z, 8 + 2 * boost, color, 4.2, 0.2, 0.25);
      this.burst(ev.x, 0.55, ev.z, 3, '#fff0d4', 2.4, 0.1, 0.1);
    } else if (weapon?.behavior === 'mine' || weapon?.behavior === 'flak') {
      this.burst(ev.x, 0.55, ev.z, 6, '#ffd166', 4.5, 0.18, 0.12);
      if (ev.alt) this.shockwave(ev.x, ev.z, color, 3.5, 0.18, 0.25, 0.55);
    } else {
      const muzzle = (ev.owner === 'player' ? 4 : 3) + 3 * boost;
      this.burst(ev.x, 0.55, ev.z, muzzle, color, 3.5 + 1.5 * boost, 0.11, 0.05);
    }
  }

  private flashover(ev: Extract<GameEvent, { t: 'flashover' }>): void {
    // Trace the short jump to the new burning target with sparks.
    for (let i = 0; i <= 5; i++) {
      const f = i / 5;
      const x = THREE.MathUtils.lerp(ev.x, ev.targetX, f);
      const z = THREE.MathUtils.lerp(ev.z, ev.targetZ, f);
      this.burst(x, 0.55, z, 2, ev.color, 1.5, 0.19, 0.25);
    }
    this.burst(ev.targetX, 0.56, ev.targetZ, 5, '#ffcf77', 2.8, 0.32, 0.65);
  }

  private powerUp(ev: Extract<GameEvent, { t: 'powerUp' }>): void {
    // Instant effects and timed buffs use distinct activation rhythms.
    // The actor renderer owns sustained status cues; these announce the
    // exact moment the pickup takes hold.
    const color = content.powerUps.get(ev.powerUpId)?.color ?? '#ffffff';
    switch (ev.powerUpId) {
      case 'field':
      case 'regen_shield':
      case 'scrap_shield':
        this.shockwave(ev.x, ev.z, color, 5, 0.42, 0.8, 0.68);
        this.shockwave(ev.x, ev.z, '#e8fbff', 3, 0.24, 0.55, 0.5);
        this.burst(ev.x, 0.65, ev.z, 12, color, 3.2, 0.42, 0.5);
        break;
      case 'cloak':
      case 'phase':
        this.shockwave(ev.x, ev.z, color, 11, 0.22, 0.35, 0.52);
        this.burst(ev.x, 0.6, ev.z, 16, color, 7.5, 0.22, 0.05);
        break;
      case 'emp':
        this.shockwave(ev.x, ev.z, color, 24, 0.5, 0.8, 0.75);
        this.shockwave(ev.x, ev.z, '#ffffff', 16, 0.28, 0.5, 0.58);
        this.burst(ev.x, 0.6, ev.z, 22, color, 8, 0.35, 0.1);
        break;
      case 'ray':
        this.shockwave(ev.x, ev.z, color, 8, 0.28, 0.45, 0.68);
        this.burst(ev.x, 0.65, ev.z, 18, color, 6, 0.32, 0.45);
        this.flashLight(ev.x, ev.z, color, 18, 0.16);
        break;
      case 'repair':
        this.shockwave(ev.x, ev.z, color, 4, 0.42, 0.7, 0.62);
        this.burst(ev.x, 0.6, ev.z, 18, color, 3.8, 0.55, 0.8);
        break;
      case 'hyper':
      case 'bounty':
        this.shockwave(ev.x, ev.z, color, 10, 0.28, 0.5, 0.72);
        this.burst(ev.x, 0.6, ev.z, 20, color, 7, 0.4, 0.25);
        this.flashLight(ev.x, ev.z, color, 14, 0.14);
        break;
      default:
        this.shockwave(ev.x, ev.z, color, 7, 0.3, 0.5, 0.7);
        this.burst(ev.x, 0.6, ev.z, 10, color, 5, 0.25, 0.35);
    }
  }

  handleEvents(events: readonly GameEvent[]): void {
    for (const ev of events) {
      switch (ev.t) {
        case 'shot': {
          this.shot(ev);
          break;
        }
        case 'flashover': {
          this.flashover(ev);
          break;
        }
        case 'hit': {
          if (ev.dealt === 0) {
            // Ricochet: armor / i-frames ate the round — quick metallic
            // sparks, deliberately not the "damage" language.
            this.burst(ev.x, 0.55, ev.z, 5, '#fff3c4', 6, 0.13, 0.3);
            this.burst(ev.x, 0.55, ev.z, 2, '#bfe9ff', 4, 0.1, 0.3);
            this.addTrauma(0.02);
          } else if (ev.target === 'prop') {
            // Cover impact: scenery absorbs the round — a dust puff in the
            // cover's own color plus a couple of chips-off sparks.
            this.burst(ev.x, 0.45, ev.z, 6, ev.color, 2.6, 0.38, 0.55);
            this.burst(ev.x, 0.55, ev.z, 3, '#ffe9b8', 4.5, 0.14, 0.25);
            this.addTrauma(0.012);
          } else {
            // Damaging hit on an enemy / boss: hot spark burst with a
            // white-hot core and a tight impact ring.
            this.burst(ev.x, 0.55, ev.z, 9, ev.color, 7.5, 0.2, 0.22);
            this.burst(ev.x, 0.55, ev.z, 4, '#fff7e0', 4.5, 0.12, 0.3);
            this.shockwave(ev.x, ev.z, ev.color, 2.6, 0.13, 0.18, 0.7);
            this.addTrauma(0.05);
          }
          break;
        }
        case 'deflect': {
          // Two destructible rounds traded hits mid-air: metallic
          // deflection sparks, the survivor's colour leading.
          this.burst(ev.x, 0.55, ev.z, 6, '#fff3c4', 6, 0.12, 0.3);
          this.burst(ev.x, 0.55, ev.z, 3, ev.color, 4.5, 0.1, 0.3);
          this.addTrauma(0.02);
          break;
        }
        case 'ricochet': {
          // Show the redirect at the impact point, but never draw the whole
          // target path: the continued projectile remains interceptable.
          this.directionalBurst(
            ev.x,
            0.56,
            ev.z,
            8,
            ev.color,
            7,
            0.18,
            ev.targetX - ev.x,
            ev.targetZ - ev.z,
          );
          this.burst(ev.x, 0.55, ev.z, 3, '#fff4cf', 3.5, 0.1, 0.2);
          this.addTrauma(0.025);
          break;
        }
        case 'freeze': {
          // Cryo took hold (or a frozen target is shedding frost):
          // a pale puff of ice crystals.
          this.burst(ev.x, 0.55, ev.z, 8, '#9be8ff', 4, 0.3, 0.45);
          this.burst(ev.x, 0.55, ev.z, 4, '#e8fbff', 3, 0.2, 0.35);
          this.shockwave(ev.x, ev.z, '#9be8ff', 3.2, 0.2, 0.3, 0.5);
          break;
        }
        case 'kill': {
          const s = ev.scale;
          // Shell flash, hot fragments, then long-lived orange embers: the
          // three layers remain legible instead of collapsing into one blob.
          this.burst(ev.x, 0.6, ev.z, Math.round(12 + s * 20), ev.color, 7 + s * 3, 0.5);
          this.burst(ev.x, 0.6, ev.z, 7, '#fff3d6', 4, 0.28, 0.3);
          this.burst(ev.x, 0.45, ev.z, Math.round(5 + s * 5), '#ff7a32', 3.5, 0.85, 0.7);
          this.flashLight(ev.x, ev.z, ev.color, 24 + s * 26, 0.3);
          this.debris.burst(
            ev.x,
            ev.z,
            ev.color,
            ev.kind === 'boss' ? 26 : Math.round(4 + s * 6),
            5 + s * 2,
            0.6 + s * 0.4,
          );
          this.addTrauma(ev.kind === 'boss' ? 0.9 : 0.1 + s * 0.14);
          if (ev.kind === 'boss') this.shockwave(ev.x, ev.z, ev.color, 16, 0.6);
          break;
        }
        case 'propBreak': {
          this.debris.burst(ev.x, ev.z, ev.color, 14, 6, 1);
          this.burst(ev.x, 0.5, ev.z, 10, ev.color, 5, 0.4, 0.25);
          this.flashLight(ev.x, ev.z, ev.color, 16, 0.22);
          this.addTrauma(0.16);
          break;
        }
        case 'playerHurt': {
          this.flashLight(ev.x, ev.z, '#ff3b3b', 30, 0.2);
          this.burst(ev.x, 0.55, ev.z, 9, '#ff6b6b', 6, 0.3);
          this.addTrauma(0.34);
          break;
        }
        case 'playerDown': {
          this.burst(ev.x, 0.6, ev.z, 55, '#ffb36b', 9, 0.7);
          this.burst(ev.x, 0.6, ev.z, 20, '#ffffff', 5, 0.4);
          this.burst(ev.x, 0.45, ev.z, 18, '#ff6b2c', 4, 1.05, 0.75);
          this.debris.burst(ev.x, ev.z, '#aebfd0', 18, 7, 1);
          this.flashLight(ev.x, ev.z, '#ff8f4d', 55, 0.5);
          this.shockwave(ev.x, ev.z, '#ff8f4d', 12, 0.5);
          this.addTrauma(0.7);
          break;
        }
        case 'bossPhase': {
          this.shockwave(ev.x, ev.z, '#ff4d6d', 14, 0.55);
          this.flashLight(ev.x, ev.z, '#ff4d6d', 46, 0.4);
          this.burst(ev.x, 0.8, ev.z, 26, '#ff4d6d', 8, 0.5);
          this.addTrauma(0.5);
          break;
        }
        case 'bossDown': {
          this.burst(ev.x, 0.8, ev.z, 90, '#ffd166', 11, 0.9);
          this.burst(ev.x, 0.8, ev.z, 40, '#ffffff', 6, 0.5);
          this.burst(ev.x, 0.5, ev.z, 34, '#ff6b2c', 4.5, 1.2, 0.8);
          this.debris.burst(ev.x, ev.z, '#dfe6e9', 30, 9, 1.3);
          this.flashLight(ev.x, ev.z, '#ffd166', 80, 0.7);
          this.shockwave(ev.x, ev.z, '#ffd166', 20, 0.8);
          this.addTrauma(1);
          break;
        }
        case 'shieldHit': {
          // Bubble absorbed a hit: glassy blue ripple, no hull shake.
          const color = ev.color ?? '#48dbfb';
          this.shockwave(ev.x, ev.z, color, 5, 0.22, 0.5, 0.8);
          this.burst(ev.x, 0.6, ev.z, 6, color, 5, 0.2, 0.3);
          this.addTrauma(0.06);
          break;
        }
        case 'bomb': {
          // One-time-use bomb: white-out flash, huge ring, heavy shake.
          this.burst(ev.x, 0.7, ev.z, 60, '#ffffff', 13, 0.55);
          this.burst(ev.x, 0.6, ev.z, 30, '#ffd166', 9, 0.45);
          this.flashLight(ev.x, ev.z, '#fff3d6', 95, 0.5);
          this.shockwave(ev.x, ev.z, '#ffffff', 34, 0.6, 1.2, 1);
          this.shockwave(ev.x, ev.z, '#ffd166', 22, 0.75, 0.6, 0.8);
          this.addTrauma(1);
          break;
        }
        case 'blast': {
          // Mine detonation: expanding ring, flash and a kick of debris.
          this.burst(ev.x, 0.6, ev.z, 26, ev.color, 9, 0.4);
          this.burst(ev.x, 0.6, ev.z, 10, '#fff3d6', 5, 0.25);
          this.burst(ev.x, 0.42, ev.z, 9, '#ff672f', 3.4, 0.75, 0.75);
          this.flashLight(ev.x, ev.z, ev.color, 42, 0.3);
          // Show the authored blast perimeter at the end of the expansion.
          const duration = 0.32;
          const start = ev.radius * 0.28;
          this.shockwave(
            ev.x,
            ev.z,
            ev.color,
            (ev.radius - start) / duration,
            duration,
            start,
            0.9,
          );
          this.debris.burst(ev.x, ev.z, ev.color, 8, 6, 0.7);
          this.addTrauma(0.3);
          break;
        }
        case 'pickup': {
          const color =
            ev.kind === 'credit'
              ? '#ffc94d'
              : ev.kind === 'weapon'
                ? '#7df9ff'
                : ev.kind === 'xp'
                  ? '#a29bfe'
                  : ev.kind === 'powerup'
                    ? '#ffd166'
                    : '#6dff8f';
          this.burst(ev.x, 0.6, ev.z, 6, color, 4, 0.28, 0.3);
          break;
        }
        case 'powerUp': {
          this.powerUp(ev);
          break;
        }
        case 'missionComplete':
        case 'gameOver':
          break; // screens own these moments
      }
    }
  }

  update(dt: number): void {
    this.t += dt;
    this.trauma = Math.max(0, this.trauma - 1.7 * dt);

    for (const slot of this.lights) {
      if (slot.ttl <= 0) continue;
      slot.ttl -= dt;
      const k = Math.max(0, slot.ttl / slot.max);
      slot.light.intensity = slot.power * k * k;
      if (slot.ttl <= 0) {
        slot.light.intensity = 0;
        slot.light.position.set(0, -99, 0);
      }
    }

    for (const slot of this.rings) {
      if (slot.ttl <= 0) continue;
      slot.ttl -= dt;
      const grow = (slot.mesh.userData as { grow?: number }).grow ?? 12;
      slot.mesh.scale.setScalar(slot.mesh.scale.x + grow * dt);
      slot.mat.opacity = Math.max(0, slot.alpha * (slot.ttl / slot.max));
      if (slot.ttl <= 0) slot.mesh.visible = false;
    }

    this.particles.update(dt);
    this.debris.update(dt);
  }

  /** Camera offset from trauma-squared shake. */
  shakeOffset(): { x: number; y: number; z: number } {
    if (!this.shakeEnabled) return { x: 0, y: 0, z: 0 };
    const amp = this.trauma * this.trauma * 0.8;
    if (amp <= 0.001) return { x: 0, y: 0, z: 0 };
    return {
      x: (Math.random() - 0.5) * 2 * amp,
      y: (Math.random() - 0.5) * amp,
      z: (Math.random() - 0.5) * 2 * amp,
    };
  }
}
