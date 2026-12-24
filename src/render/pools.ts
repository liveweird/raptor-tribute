/**
 * Instanced effect pools: bullets, sparks and debris.
 * Fixed capacities, ring-buffer allocation, zero per-frame GC.
 */
import * as THREE from 'three';
import { content } from '../content/registry';
import { interpPos } from '../core/math';
import type { Bullet } from '../sim/world';

const BULLET_CAP = 640;
const ROCKET_CAP = 128;
const LASER_CAP = 128;
const MINE_CAP = 128;
export const ROCKET_TRAIL_SEGMENTS = 4;
const TRAIL_CAP = ROCKET_CAP * ROCKET_TRAIL_SEGMENTS;
const PARTICLE_CAP = 2048;
const DEBRIS_CAP = 320;
const BULLET_Y = 0.55;
const WAVE_SEGMENTS = 7;

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();
const _e = new THREE.Euler();
const _up = new THREE.Vector3(0, 1, 0);
const _direction = new THREE.Vector3();

/** All bullets (player + enemy) in one instanced draw call. */
export class BulletPool {
  readonly mesh: THREE.InstancedMesh;
  readonly rocketMesh: THREE.InstancedMesh;
  readonly trailMesh: THREE.InstancedMesh;
  readonly laserMesh: THREE.InstancedMesh;
  readonly mineMesh: THREE.InstancedMesh;

  constructor(scene: THREE.Scene) {
    const geo = new THREE.SphereGeometry(1, 8, 6);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
    this.mesh = new THREE.InstancedMesh(geo, mat, BULLET_CAP);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);

    // Rockets get their own solid, velocity-aligned body and trail pools so
    // their extra instances never displace ordinary bullets or waves.
    const rocketGeo = new THREE.ConeGeometry(0.22, 1, 8);
    const rocketMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.55,
      metalness: 0.25,
    });
    this.rocketMesh = new THREE.InstancedMesh(rocketGeo, rocketMat, ROCKET_CAP);
    this.rocketMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.rocketMesh.frustumCulled = false;
    scene.add(this.rocketMesh);

    const trailGeo = new THREE.SphereGeometry(1, 6, 4);
    const trailMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.trailMesh = new THREE.InstancedMesh(trailGeo, trailMat, TRAIL_CAP);
    this.trailMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.trailMesh.frustumCulled = false;
    scene.add(this.trailMesh);

    // Lasers: thin, bright streaks along the velocity — never fat blobs.
    const laserGeo = new THREE.CylinderGeometry(1, 1, 1, 8);
    const laserMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.laserMesh = new THREE.InstancedMesh(laserGeo, laserMat, LASER_CAP);
    this.laserMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.laserMesh.frustumCulled = false;
    scene.add(this.laserMesh);

    // Mines: elongated bomb casings, not energy balls.
    const mineGeo = new THREE.CylinderGeometry(1, 1, 1, 10);
    const mineMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.35,
      metalness: 0.65,
    });
    this.mineMesh = new THREE.InstancedMesh(mineGeo, mineMat, MINE_CAP);
    this.mineMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mineMesh.frustumCulled = false;
    scene.add(this.mineMesh);
  }

  /**
   * `t` is world time, used for mine pulsing and torpedo shimmer.
   * `alpha` interpolates each round's px→x between fixed steps.
   * Behavior-specific rules: mines pulse, waves render as a sweeping arc,
   * torpedoes shimmer and dissolve at the end of their flight.
   */
  sync(player: readonly Bullet[], enemy: readonly Bullet[], t = 0, alpha = 1): void {
    let i = 0;
    let rocketIndex = 0;
    let trailIndex = 0;
    let laserIndex = 0;
    let mineIndex = 0;
    const behavior = (b: Bullet): string => content.weapons.get(b.weaponId)?.behavior ?? 'standard';

    const putWave = (b: Bullet, bx: number, bz: number): void => {
      for (let k = 0; k < WAVE_SEGMENTS; k++) {
        if (i >= BULLET_CAP) return;
        const frac = k / (WAVE_SEGMENTS - 1) - 0.5;
        _v.set(bx + frac * 2 * b.radius, BULLET_Y, bz - (1 - Math.abs(frac) * 2) * 0.55);
        _s.setScalar(b.size * 0.24);
        _m.compose(_v, _q.identity(), _s);
        this.mesh.setMatrixAt(i, _m);
        this.mesh.setColorAt(i, _c.set(b.color));
        i++;
      }
    };

    const putRocket = (b: Bullet, bx: number, bz: number): void => {
      if (rocketIndex >= ROCKET_CAP) return;
      const speed = Math.hypot(b.vx, b.vz);
      const dx = speed > 0.0001 ? b.vx / speed : 0;
      const dz = speed > 0.0001 ? b.vz / speed : -1;
      _direction.set(dx, 0, dz);
      _q.setFromUnitVectors(_up, _direction);
      _v.set(bx, BULLET_Y, bz);
      _s.setScalar(Math.max(0.65, b.size * 4));
      _m.compose(_v, _q, _s);
      this.rocketMesh.setMatrixAt(rocketIndex, _m);
      this.rocketMesh.setColorAt(rocketIndex, _c.set(b.color));
      rocketIndex++;

      const trailLength = 0.45 + b.size * 3;
      for (let k = 0; k < ROCKET_TRAIL_SEGMENTS; k++) {
        if (trailIndex >= TRAIL_CAP) return;
        const frac = (k + 1) / ROCKET_TRAIL_SEGMENTS;
        _v.set(bx - dx * trailLength * frac, BULLET_Y, bz - dz * trailLength * frac);
        _s.setScalar(Math.max(0.035, b.size * (1.35 - frac * 0.75)));
        _m.compose(_v, _q.identity(), _s);
        this.trailMesh.setMatrixAt(trailIndex, _m);
        this.trailMesh.setColorAt(trailIndex, _c.set(b.color));
        trailIndex++;
      }
    };

    // Thin glowing streak along the velocity; the hitbox stays in the sim.
    const putLaser = (b: Bullet, bx: number, bz: number): void => {
      if (laserIndex >= LASER_CAP) return;
      const speed = Math.hypot(b.vx, b.vz);
      const dx = speed > 0.0001 ? b.vx / speed : 0;
      const dz = speed > 0.0001 ? b.vz / speed : -1;
      _direction.set(dx, 0, dz);
      _q.setFromUnitVectors(_up, _direction);
      _v.set(bx, BULLET_Y, bz);
      _s.set(b.size * 0.45, 1.6, b.size * 0.45);
      _m.compose(_v, _q, _s);
      this.laserMesh.setMatrixAt(laserIndex, _m);
      this.laserMesh.setColorAt(laserIndex, _c.set(b.color));
      laserIndex++;
    };

    // Bomb casing along the velocity, pulsing as it arms.
    const putMine = (b: Bullet, bx: number, bz: number): void => {
      if (mineIndex >= MINE_CAP) return;
      const speed = Math.hypot(b.vx, b.vz);
      const dx = speed > 0.0001 ? b.vx / speed : 0;
      const dz = speed > 0.0001 ? b.vz / speed : -1;
      _direction.set(dx, 0, dz);
      _q.setFromUnitVectors(_up, _direction);
      _v.set(bx, BULLET_Y, bz);
      const pulse = 0.85 + 0.15 * Math.sin(t * 9 + bx * 2.3);
      _s.set(b.size * 0.75 * pulse, b.size * 2.6, b.size * 0.75 * pulse);
      _m.compose(_v, _q, _s);
      this.mineMesh.setMatrixAt(mineIndex, _m);
      this.mineMesh.setColorAt(mineIndex, _c.set(b.color));
      mineIndex++;
    };

    const put = (b: Bullet): void => {
      const beh = behavior(b);
      const bx = interpPos(b.px, b.x, alpha);
      const bz = interpPos(b.pz, b.z, alpha);
      if (b.weaponId === 'rocket' || b.weaponId === 'incinerator') {
        putRocket(b, bx, bz);
        return;
      }
      if (beh === 'mine') {
        putMine(b, bx, bz);
        return;
      }
      if (beh === 'shockwave') {
        if (i >= BULLET_CAP) return;
        _v.set(bx, 0.15, bz);
        _m.compose(_v, _q.identity(), _s.set(b.size, 0.12, b.size));
        this.mesh.setMatrixAt(i, _m);
        this.mesh.setColorAt(i, _c.set(b.color));
        i++;
        return;
      }
      if (content.weapons.get(b.weaponId)?.kind === 'laser') {
        putLaser(b, bx, bz);
        return;
      }
      if (beh === 'wave') {
        putWave(b, bx, bz);
        return;
      }
      if (i >= BULLET_CAP) return;
      let scale = b.size * 1.6;
      if (beh === 'torpedo') {
        const fade = Math.min(1, b.life * 2.2); // vanish at end of flight
        scale *= (0.82 + 0.22 * Math.sin(t * 15)) * (0.3 + 0.7 * fade);
      } else if (beh === 'bomb') {
        scale *= 1.08 + 0.12 * Math.sin(t * 12 + bx * 2); // armed fuse pulse
      }
      _v.set(bx, BULLET_Y, bz);
      _s.setScalar(scale);
      _m.compose(_v, _q.identity(), _s);
      this.mesh.setMatrixAt(i, _m);
      this.mesh.setColorAt(i, _c.set(b.color));
      i++;
    };
    for (const b of player) put(b);
    for (const b of enemy) put(b);
    // Park unused instances at zero scale.
    _s.setScalar(0);
    for (; i < BULLET_CAP; i++) {
      _m.compose(_v.set(0, -999, 0), _q.identity(), _s);
      this.mesh.setMatrixAt(i, _m);
    }
    for (; rocketIndex < ROCKET_CAP; rocketIndex++) {
      _m.compose(_v.set(0, -999, 0), _q.identity(), _s);
      this.rocketMesh.setMatrixAt(rocketIndex, _m);
    }
    for (; trailIndex < TRAIL_CAP; trailIndex++) {
      _m.compose(_v.set(0, -999, 0), _q.identity(), _s);
      this.trailMesh.setMatrixAt(trailIndex, _m);
    }
    for (; laserIndex < LASER_CAP; laserIndex++) {
      _m.compose(_v.set(0, -999, 0), _q.identity(), _s);
      this.laserMesh.setMatrixAt(laserIndex, _m);
    }
    for (; mineIndex < MINE_CAP; mineIndex++) {
      _m.compose(_v.set(0, -999, 0), _q.identity(), _s);
      this.mineMesh.setMatrixAt(mineIndex, _m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.rocketMesh.instanceMatrix.needsUpdate = true;
    this.trailMesh.instanceMatrix.needsUpdate = true;
    this.laserMesh.instanceMatrix.needsUpdate = true;
    this.mineMesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    if (this.rocketMesh.instanceColor) this.rocketMesh.instanceColor.needsUpdate = true;
    if (this.trailMesh.instanceColor) this.trailMesh.instanceColor.needsUpdate = true;
    if (this.laserMesh.instanceColor) this.laserMesh.instanceColor.needsUpdate = true;
    if (this.mineMesh.instanceColor) this.mineMesh.instanceColor.needsUpdate = true;
  }
}

/** Additive spark/ember particles (CPU-integrated, fade to black). */
export class ParticleSystem {
  readonly points: THREE.Points;
  private pos: Float32Array;
  private col: Float32Array;
  private vel: Float32Array;
  private life: Float32Array;
  private maxLife: Float32Array;
  private base: Float32Array;
  private cursor = 0;

  constructor(scene: THREE.Scene) {
    this.pos = new Float32Array(PARTICLE_CAP * 3);
    this.col = new Float32Array(PARTICLE_CAP * 3);
    this.vel = new Float32Array(PARTICLE_CAP * 3);
    this.life = new Float32Array(PARTICLE_CAP);
    this.maxLife = new Float32Array(PARTICLE_CAP);
    this.base = new Float32Array(PARTICLE_CAP * 3);
    this.pos.fill(-999);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    const mat = new THREE.PointsMaterial({
      size: 0.22,
      vertexColors: true,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    scene.add(this.points);
  }

  burst(
    x: number,
    y: number,
    z: number,
    count: number,
    color: string,
    speed: number,
    life: number,
    upBias = 0.35,
  ): void {
    _c.set(color);
    for (let n = 0; n < count; n++) {
      const i = this.cursor;
      this.cursor = (this.cursor + 1) % PARTICLE_CAP;
      const a = Math.random() * Math.PI * 2;
      const el = (Math.random() - 0.5 + upBias) * Math.PI * 0.5;
      const v = speed * (0.4 + Math.random() * 0.8);
      this.pos[i * 3] = x;
      this.pos[i * 3 + 1] = y;
      this.pos[i * 3 + 2] = z;
      this.vel[i * 3] = Math.cos(a) * Math.cos(el) * v;
      this.vel[i * 3 + 1] = Math.sin(el) * v;
      this.vel[i * 3 + 2] = Math.sin(a) * Math.cos(el) * v;
      this.life[i] = this.maxLife[i] = life * (0.6 + Math.random() * 0.6);
      this.base[i * 3] = _c.r;
      this.base[i * 3 + 1] = _c.g;
      this.base[i * 3 + 2] = _c.b;
    }
  }

  update(dt: number): void {
    const drag = Math.exp(-2.2 * dt);
    for (let i = 0; i < PARTICLE_CAP; i++) {
      if (this.life[i]! <= 0) continue;
      this.life[i]! -= dt;
      const k = i * 3;
      if (this.life[i]! <= 0) {
        this.pos[k + 1] = -999;
        this.col[k] = this.col[k + 1] = this.col[k + 2] = 0;
        continue;
      }
      this.vel[k]! *= drag;
      this.vel[k + 1] = this.vel[k + 1]! * drag - 6 * dt;
      this.vel[k + 2]! *= drag;
      this.pos[k]! += this.vel[k]! * dt;
      this.pos[k + 1]! += this.vel[k + 1]! * dt;
      this.pos[k + 2]! += this.vel[k + 2]! * dt;
      const f = this.life[i]! / this.maxLife[i]!;
      this.col[k] = this.base[k]! * f;
      this.col[k + 1] = this.base[k + 1]! * f;
      this.col[k + 2] = this.base[k + 2]! * f;
    }
    const geo = this.points.geometry;
    geo.attributes.position!.needsUpdate = true;
    geo.attributes.color!.needsUpdate = true;
  }
}

/** Tumbling debris chunks with cheap gravity + ground bounce. */
export class DebrisPool {
  readonly mesh: THREE.InstancedMesh;
  private px = new Float32Array(DEBRIS_CAP);
  private py = new Float32Array(DEBRIS_CAP);
  private pz = new Float32Array(DEBRIS_CAP);
  private vx = new Float32Array(DEBRIS_CAP);
  private vy = new Float32Array(DEBRIS_CAP);
  private vz = new Float32Array(DEBRIS_CAP);
  private rx = new Float32Array(DEBRIS_CAP);
  private ry = new Float32Array(DEBRIS_CAP);
  private rz = new Float32Array(DEBRIS_CAP);
  private ax = new Float32Array(DEBRIS_CAP);
  private ay = new Float32Array(DEBRIS_CAP);
  private az = new Float32Array(DEBRIS_CAP);
  private life = new Float32Array(DEBRIS_CAP);
  private maxLife = new Float32Array(DEBRIS_CAP);
  private scale = new Float32Array(DEBRIS_CAP);
  private cursor = 0;

  constructor(scene: THREE.Scene) {
    const geo = new THREE.TetrahedronGeometry(0.24, 0);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      flatShading: true,
      roughness: 0.9,
      metalness: 0.1,
    });
    this.mesh = new THREE.InstancedMesh(geo, mat, DEBRIS_CAP);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
    _s.setScalar(0);
    _m.compose(_v.set(0, -999, 0), _q.identity(), _s);
    for (let i = 0; i < DEBRIS_CAP; i++) this.mesh.setMatrixAt(i, _m);
  }

  burst(x: number, z: number, color: string, count: number, power: number, size = 1): void {
    for (let n = 0; n < count; n++) {
      const i = this.cursor;
      this.cursor = (this.cursor + 1) % DEBRIS_CAP;
      const a = Math.random() * Math.PI * 2;
      const v = power * (0.5 + Math.random());
      this.px[i] = x;
      this.py[i] = 0.5;
      this.pz[i] = z;
      this.vx[i] = Math.cos(a) * v;
      this.vy[i] = 3 + Math.random() * 5;
      this.vz[i] = Math.sin(a) * v;
      this.rx[i] = Math.random() * 6;
      this.ry[i] = Math.random() * 6;
      this.rz[i] = Math.random() * 6;
      this.ax[i] = (Math.random() - 0.5) * 12;
      this.ay[i] = (Math.random() - 0.5) * 12;
      this.az[i] = (Math.random() - 0.5) * 12;
      this.life[i] = this.maxLife[i] = 1.4 + Math.random() * 1.2;
      this.scale[i] = size * (0.6 + Math.random() * 0.9);
      this.mesh.setColorAt(i, _c.set(color));
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  update(dt: number): void {
    for (let i = 0; i < DEBRIS_CAP; i++) {
      if (this.life[i]! <= 0) continue;
      this.life[i]! -= dt;
      if (this.life[i]! <= 0) {
        _s.setScalar(0);
        _m.compose(_v.set(0, -999, 0), _q.identity(), _s);
        this.mesh.setMatrixAt(i, _m);
        continue;
      }
      this.vy[i]! -= 16 * dt;
      this.px[i]! += this.vx[i]! * dt;
      this.py[i]! += this.vy[i]! * dt;
      this.pz[i]! += this.vz[i]! * dt;
      if (this.py[i]! < 0.14 && this.vy[i]! < 0) {
        this.py[i] = 0.14;
        this.vy[i]! *= -0.42;
        this.vx[i]! *= 0.7;
        this.vz[i]! *= 0.7;
      }
      this.rx[i]! += this.ax[i]! * dt;
      this.ry[i]! += this.ay[i]! * dt;
      this.rz[i]! += this.az[i]! * dt;
      const fade = Math.min(1, this.life[i]! / (this.maxLife[i]! * 0.35));
      _q.setFromEuler(_e.set(this.rx[i]!, this.ry[i]!, this.rz[i]!));
      _s.setScalar(this.scale[i]! * fade);
      _m.compose(_v.set(this.px[i]!, this.py[i]!, this.pz[i]), _q, _s);
      this.mesh.setMatrixAt(i, _m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
