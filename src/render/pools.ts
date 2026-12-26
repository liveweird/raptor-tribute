/**
 * Instanced effect pools: bullets, sparks and debris.
 * Fixed capacities, ring-buffer allocation, zero per-frame GC.
 */
import * as THREE from 'three';
import { content } from '../content/registry';
import { interpPos } from '../core/math';
import { WAVE_HALF_DEPTH, WAVE_SEGMENTS, waveArcOffset } from '../sim/wave';
import { SHOCKWAVE_HALF_WIDTH, type Bullet } from '../sim/world';

const BULLET_CAP = 640;
const ROCKET_CAP = 128;
const GUIDED_CAP = 128;
const BOMB_CAP = 128;
const WAVE_CAP = 64;
const LASER_CAP = 128;
const MINE_CAP = 128;
const RAIL_CAP = 64;
const TORPEDO_CAP = 64;
const SHOCKWAVE_CAP = 64;
const SHOCKWAVE_SEGMENTS = 64;
export const ROCKET_TRAIL_SEGMENTS = 4;
const TRAIL_CAP = (ROCKET_CAP + GUIDED_CAP) * ROCKET_TRAIL_SEGMENTS;
const PARTICLE_CAP = 2048;
const DEBRIS_CAP = 320;
const BULLET_Y = 0.55;

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();
const _e = new THREE.Euler();
const _up = new THREE.Vector3(0, 1, 0);
const _direction = new THREE.Vector3();
const ALT_EXHAUST_CORE = new THREE.Color('#ffe3b1');

function shockwaveGeometry(): THREE.InstancedBufferGeometry {
  const geo = new THREE.InstancedBufferGeometry();
  const positions = new Float32Array((SHOCKWAVE_SEGMENTS + 1) * 2 * 3);
  const sides = new Float32Array((SHOCKWAVE_SEGMENTS + 1) * 2);
  const indices: number[] = [];
  for (let segment = 0; segment <= SHOCKWAVE_SEGMENTS; segment++) {
    const angle = (segment / SHOCKWAVE_SEGMENTS) * Math.PI * 2;
    const x = Math.cos(angle);
    const z = Math.sin(angle);
    for (let side = 0; side < 2; side++) {
      const vertex = segment * 2 + side;
      positions[vertex * 3] = x;
      positions[vertex * 3 + 2] = z;
      sides[vertex] = side === 0 ? -1 : 1;
    }
    if (segment < SHOCKWAVE_SEGMENTS) {
      const first = segment * 2;
      indices.push(first, first + 1, first + 2, first + 1, first + 3, first + 2);
    }
  }
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('bandSide', new THREE.BufferAttribute(sides, 1));
  geo.setAttribute(
    'instanceRadius',
    new THREE.InstancedBufferAttribute(new Float32Array(SHOCKWAVE_CAP), 1),
  );
  geo.setAttribute(
    'instanceBandColor',
    new THREE.InstancedBufferAttribute(new Float32Array(SHOCKWAVE_CAP * 3), 3),
  );
  geo.setIndex(indices);
  return geo;
}

function shockwaveMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { bandHalfWidth: { value: SHOCKWAVE_HALF_WIDTH } },
    vertexShader: `
      attribute float bandSide;
      attribute float instanceRadius;
      attribute vec3 instanceBandColor;
      uniform float bandHalfWidth;
      varying vec3 vColor;
      void main() {
        float radius = max(0.0, instanceRadius + bandSide * bandHalfWidth);
        vec3 transformed = vec3(position.x * radius, 0.15, position.z * radius);
        vColor = instanceBandColor;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(transformed, 1.0);
      }
    `,
    fragmentShader: `
      varying vec3 vColor;
      void main() {
        gl_FragColor = vec4(vColor, 0.82);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
}

/** A tapered seeker with a clearly pointed nose and two broad tail fins. */
function guidedMissileGeometry(): THREE.BufferGeometry {
  const vertices = new Float32Array([
    // Four-sided dart body, nose at +Y.
    0, 0.72, 0, -0.17, -0.42, -0.12, 0.17, -0.42, -0.12, 0, 0.72, 0, 0.17, -0.42, -0.12, 0.17,
    -0.42, 0.12, 0, 0.72, 0, 0.17, -0.42, 0.12, -0.17, -0.42, 0.12, 0, 0.72, 0, -0.17, -0.42, 0.12,
    -0.17, -0.42, -0.12,
    // Tail cap.
    -0.17, -0.42, -0.12, -0.17, -0.42, 0.12, 0.17, -0.42, 0.12, -0.17, -0.42, -0.12, 0.17, -0.42,
    0.12, 0.17, -0.42, -0.12,
    // Cross fins, angled back from the casing.
    -0.15, -0.2, 0, -0.42, -0.68, 0, 0, -0.5, 0, 0.15, -0.2, 0, 0, -0.5, 0, 0.42, -0.68, 0, 0, -0.2,
    -0.15, 0, -0.68, -0.42, 0, -0.5, 0, 0, -0.2, 0.15, 0, -0.5, 0, 0, -0.68, 0.42,
  ]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
  geo.computeVertexNormals();
  return geo;
}

/** Continuous curved strip matching the Tidal Wave collision front. */
function waveGeometry(): THREE.BufferGeometry {
  const positions = new Float32Array((WAVE_SEGMENTS + 1) * 2 * 3);
  const indices: number[] = [];
  for (let segment = 0; segment <= WAVE_SEGMENTS; segment++) {
    const lateral = (segment / WAVE_SEGMENTS) * 2 - 1;
    // Geometry points along local +Y. The instance quaternion maps +Y to
    // the projectile velocity, so the same mesh works in either direction.
    const bow = waveArcOffset(lateral);
    for (let side = 0; side < 2; side++) {
      const vertex = segment * 2 + side;
      positions[vertex * 3] = lateral;
      positions[vertex * 3 + 1] = bow + (side === 0 ? -WAVE_HALF_DEPTH : WAVE_HALF_DEPTH);
    }
    if (segment < WAVE_SEGMENTS) {
      const first = segment * 2;
      indices.push(first, first + 1, first + 2, first + 1, first + 3, first + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setIndex(indices);
  return geo;
}

/** All bullets (player + enemy) in one instanced draw call. */
export class BulletPool {
  readonly mesh: THREE.InstancedMesh;
  readonly rocketMesh: THREE.InstancedMesh;
  readonly guidedMesh: THREE.InstancedMesh;
  readonly trailMesh: THREE.InstancedMesh;
  readonly bombMesh: THREE.InstancedMesh;
  readonly bombFuseMesh: THREE.InstancedMesh;
  readonly waveMesh: THREE.InstancedMesh;
  readonly laserMesh: THREE.InstancedMesh;
  readonly mineMesh: THREE.InstancedMesh;
  readonly railMesh: THREE.InstancedMesh;
  readonly torpedoMesh: THREE.InstancedMesh;
  readonly shockwaveMesh: THREE.InstancedMesh;

  constructor(scene: THREE.Scene) {
    const geo = new THREE.SphereGeometry(1, 8, 6);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
    this.mesh = new THREE.InstancedMesh(geo, mat, BULLET_CAP);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);

    // Rockets get their own solid, velocity-aligned body and trail pools so
    // their extra instances never displace ordinary bullets or waves.
    // A lathed nose / casing / nozzle profile reads as a manufactured missile
    // even at gameplay scale. The old cone silhouette looked like another
    // energy pellet once it was viewed from above.
    const rocketGeo = new THREE.LatheGeometry(
      [
        new THREE.Vector2(0, 0.62),
        new THREE.Vector2(0.16, 0.35),
        new THREE.Vector2(0.18, -0.28),
        new THREE.Vector2(0.24, -0.4),
        new THREE.Vector2(0.12, -0.48),
        new THREE.Vector2(0.1, -0.58),
      ],
      10,
    );
    const rocketMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.55,
      metalness: 0.25,
    });
    this.rocketMesh = new THREE.InstancedMesh(rocketGeo, rocketMat, ROCKET_CAP);
    this.rocketMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.rocketMesh.frustumCulled = false;
    scene.add(this.rocketMesh);

    const guidedMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.32,
      metalness: 0.5,
    });
    this.guidedMesh = new THREE.InstancedMesh(guidedMissileGeometry(), guidedMat, GUIDED_CAP);
    this.guidedMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.guidedMesh.frustumCulled = false;
    scene.add(this.guidedMesh);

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

    // Bombs are squat, solid casings with a separate pulsing fuse. Only the
    // fuse is additive; the body never reads as an energy projectile.
    const bombGeo = new THREE.DodecahedronGeometry(1, 0);
    const bombMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.7,
      metalness: 0.35,
    });
    this.bombMesh = new THREE.InstancedMesh(bombGeo, bombMat, BOMB_CAP);
    this.bombMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.bombMesh.frustumCulled = false;
    scene.add(this.bombMesh);
    const fuseGeo = new THREE.SphereGeometry(1, 6, 4);
    const fuseMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.bombFuseMesh = new THREE.InstancedMesh(fuseGeo, fuseMat, BOMB_CAP);
    this.bombFuseMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.bombFuseMesh.frustumCulled = false;
    scene.add(this.bombFuseMesh);

    const waveMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.54,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    this.waveMesh = new THREE.InstancedMesh(waveGeometry(), waveMat, WAVE_CAP);
    this.waveMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.waveMesh.frustumCulled = false;
    scene.add(this.waveMesh);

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

    // Mines use a faceted, rotating naval-mine silhouette. Their pulse is a
    // scale cue for the fuse, never a misleading forward-motion cue.
    const mineGeo = new THREE.OctahedronGeometry(1, 0);
    const mineMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0x3a250f,
      emissiveIntensity: 0.28,
      roughness: 0.35,
      metalness: 0.35,
    });
    this.mineMesh = new THREE.InstancedMesh(mineGeo, mineMat, MINE_CAP);
    this.mineMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mineMesh.frustumCulled = false;
    scene.add(this.mineMesh);

    // Rail rounds are long, cold metallic slugs, deliberately opaque and
    // unlike the additive glow of a laser pulse.
    const railGeo = new THREE.LatheGeometry(
      [
        new THREE.Vector2(0, -0.5),
        new THREE.Vector2(0.56, -0.5),
        new THREE.Vector2(0.65, -0.39),
        new THREE.Vector2(0.65, 0.16),
        new THREE.Vector2(0.36, 0.46),
        new THREE.Vector2(0, 0.56),
      ],
      6,
    );
    const railMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0x293340,
      emissiveIntensity: 0.52,
      roughness: 0.36,
      metalness: 0.58,
    });
    this.railMesh = new THREE.InstancedMesh(railGeo, railMat, RAIL_CAP);
    this.railMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.railMesh.frustumCulled = false;
    scene.add(this.railMesh);

    // Wisps are slow energy torpedoes: a wide capsule with a breathing core,
    // not the same sphere used for ordinary cannon fire.
    const torpedoGeo = new THREE.CapsuleGeometry(0.28, 0.75, 4, 8);
    const torpedoMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.82,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.torpedoMesh = new THREE.InstancedMesh(torpedoGeo, torpedoMat, TORPEDO_CAP);
    this.torpedoMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.torpedoMesh.frustumCulled = false;
    scene.add(this.torpedoMesh);

    // Shockwaves are hollow danger fronts. Radius is an instanced attribute
    // while band width is a shared world-space uniform, so expansion never
    // turns the safe center into a filled hazard or fattens the front.
    this.shockwaveMesh = new THREE.InstancedMesh(
      shockwaveGeometry(),
      shockwaveMaterial(),
      SHOCKWAVE_CAP,
    );
    this.shockwaveMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.shockwaveMesh.frustumCulled = false;
    this.shockwaveMesh.count = 0;
    scene.add(this.shockwaveMesh);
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
    let guidedIndex = 0;
    let trailIndex = 0;
    let bombIndex = 0;
    let waveIndex = 0;
    let laserIndex = 0;
    let mineIndex = 0;
    let railIndex = 0;
    let torpedoIndex = 0;
    let shockwaveIndex = 0;
    const shockwaveRadii = this.shockwaveMesh.geometry.getAttribute(
      'instanceRadius',
    ) as THREE.InstancedBufferAttribute;
    const shockwaveColors = this.shockwaveMesh.geometry.getAttribute(
      'instanceBandColor',
    ) as THREE.InstancedBufferAttribute;
    const putWave = (b: Bullet, bx: number, bz: number): void => {
      if (waveIndex >= WAVE_CAP) return;
      const speed = Math.hypot(b.vx, b.vz);
      _direction.set(speed > 0.0001 ? b.vx / speed : 0, 0, speed > 0.0001 ? b.vz / speed : -1);
      _q.setFromUnitVectors(_up, _direction);
      _v.set(bx, BULLET_Y, bz);
      _s.set(b.radius, 1, 1);
      _m.compose(_v, _q, _s);
      this.waveMesh.setMatrixAt(waveIndex, _m);
      this.waveMesh.setColorAt(waveIndex, _c.set(b.color));
      waveIndex++;
    };

    const putOrdnance = (b: Bullet, bx: number, bz: number, guided: boolean): void => {
      if (guided ? guidedIndex >= GUIDED_CAP : rocketIndex >= ROCKET_CAP) return;
      const speed = Math.hypot(b.vx, b.vz);
      const dx = speed > 0.0001 ? b.vx / speed : 0;
      const dz = speed > 0.0001 ? b.vz / speed : -1;
      _direction.set(dx, 0, dz);
      _q.setFromUnitVectors(_up, _direction);
      _v.set(bx, BULLET_Y, bz);
      _s.setScalar(Math.max(0.65, b.size * (guided ? 4.4 : 4)));
      _m.compose(_v, _q, _s);
      const body = guided ? this.guidedMesh : this.rocketMesh;
      const bodyIndex = guided ? guidedIndex++ : rocketIndex++;
      body.setMatrixAt(bodyIndex, _m);
      body.setColorAt(bodyIndex, _c.set(b.color));

      const trailLength = (0.45 + b.size * (guided ? 3.8 : 3)) * (b.alt ? 1.32 : 1);
      for (let k = 0; k < ROCKET_TRAIL_SEGMENTS; k++) {
        if (trailIndex >= TRAIL_CAP) return;
        const frac = (k + 1) / ROCKET_TRAIL_SEGMENTS;
        _v.set(bx - dx * trailLength * frac, BULLET_Y, bz - dz * trailLength * frac);
        const trailWidth = guided ? 0.82 : 1;
        _s.setScalar(Math.max(0.035, b.size * trailWidth * (1.35 - frac * 0.75)));
        _m.compose(_v, _q.identity(), _s);
        this.trailMesh.setMatrixAt(trailIndex, _m);
        _c.set(guided ? '#d9ffef' : b.color);
        if (b.alt) _c.lerp(ALT_EXHAUST_CORE, (1 - frac) * 0.42);
        this.trailMesh.setColorAt(trailIndex, _c);
        trailIndex++;
      }
    };

    const putBomb = (b: Bullet, bx: number, bz: number): void => {
      if (bombIndex >= BOMB_CAP) return;
      const speed = Math.hypot(b.vx, b.vz);
      _direction.set(speed > 0.0001 ? b.vx / speed : 0, 0, speed > 0.0001 ? b.vz / speed : -1);
      _q.setFromUnitVectors(_up, _direction);
      const pulse = 0.78 + 0.22 * Math.sin(t * 12 + bx * 2);
      const scale = b.size * (b.alt ? 2.45 : 2.2);
      _v.set(bx, BULLET_Y, bz);
      _s.set(scale * 0.82, scale * 1.15, scale);
      _m.compose(_v, _q, _s);
      this.bombMesh.setMatrixAt(bombIndex, _m);
      this.bombMesh.setColorAt(bombIndex, _c.set(b.color));

      // The fuse sits on the bomb's trailing cap and pulses without changing
      // the physical casing or its collision-readable size.
      _v.set(bx - _direction.x * scale * 0.88, BULLET_Y + 0.04, bz - _direction.z * scale * 0.88);
      _s.setScalar(Math.max(0.055, b.size * 0.42 * pulse));
      _m.compose(_v, _q.identity(), _s);
      this.bombFuseMesh.setMatrixAt(bombIndex, _m);
      this.bombFuseMesh.setColorAt(bombIndex, _c.set('#fff0a8'));
      bombIndex++;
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

    // Faceted mine rotates in place and pulses as it arms.
    const putMine = (b: Bullet, bx: number, bz: number): void => {
      if (mineIndex >= MINE_CAP) return;
      _v.set(bx, BULLET_Y, bz);
      const pulse = 0.85 + 0.15 * Math.sin(t * 9 + bx * 2.3);
      _q.setFromEuler(_e.set(t * 0.9, t * 1.7 + bx, t * 0.6));
      _s.setScalar(b.size * 1.55 * pulse);
      _m.compose(_v, _q, _s);
      this.mineMesh.setMatrixAt(mineIndex, _m);
      this.mineMesh.setColorAt(mineIndex, _c.set(b.alt ? '#ff9c5e' : b.color));
      mineIndex++;
    };

    const putRail = (b: Bullet, bx: number, bz: number): void => {
      if (railIndex >= RAIL_CAP) return;
      const speed = Math.hypot(b.vx, b.vz);
      _direction.set(speed > 0.0001 ? b.vx / speed : 0, 0, speed > 0.0001 ? b.vz / speed : -1);
      _q.setFromUnitVectors(_up, _direction);
      _v.set(bx, BULLET_Y, bz);
      _s.set(b.size * 2.4, 1.55, b.size * 2.4);
      _m.compose(_v, _q, _s);
      this.railMesh.setMatrixAt(railIndex, _m);
      this.railMesh.setColorAt(railIndex, _c.set(b.color));
      railIndex++;
    };

    const putTorpedo = (b: Bullet, bx: number, bz: number): void => {
      if (torpedoIndex >= TORPEDO_CAP) return;
      const speed = Math.hypot(b.vx, b.vz);
      _direction.set(speed > 0.0001 ? b.vx / speed : 0, 0, speed > 0.0001 ? b.vz / speed : -1);
      _q.setFromUnitVectors(_up, _direction);
      const fade = Math.min(1, b.life * 2.2);
      const pulse = (0.82 + 0.16 * Math.sin(t * 15 + bx)) * (0.3 + 0.7 * fade);
      _v.set(bx, BULLET_Y, bz);
      _s.set(b.size * 2.3 * pulse, b.size * 3.8, b.size * 2.3 * pulse);
      _m.compose(_v, _q, _s);
      this.torpedoMesh.setMatrixAt(torpedoIndex, _m);
      this.torpedoMesh.setColorAt(torpedoIndex, _c.set(b.color));
      torpedoIndex++;
    };

    const put = (b: Bullet): void => {
      const bx = interpPos(b.px, b.x, alpha);
      const bz = interpPos(b.pz, b.z, alpha);
      const weapon = content.weapons.get(b.weaponId);
      const beh = weapon?.behavior ?? 'standard';
      if (weapon?.family === 'railgun') {
        putRail(b, bx, bz);
        return;
      }
      if (beh === 'torpedo') {
        putTorpedo(b, bx, bz);
        return;
      }
      if (weapon?.family === 'bomb') {
        putBomb(b, bx, bz);
        return;
      }
      if (weapon?.family === 'homing') {
        putOrdnance(b, bx, bz, true);
        return;
      }
      if (weapon?.family === 'rocket') {
        putOrdnance(b, bx, bz, false);
        return;
      }
      if (beh === 'mine') {
        putMine(b, bx, bz);
        return;
      }
      if (beh === 'shockwave') {
        if (shockwaveIndex >= SHOCKWAVE_CAP) return;
        _m.makeTranslation(bx, 0, bz);
        this.shockwaveMesh.setMatrixAt(shockwaveIndex, _m);
        shockwaveRadii.setX(shockwaveIndex, b.size);
        _c.set(b.color);
        shockwaveColors.setXYZ(shockwaveIndex, _c.r, _c.g, _c.b);
        shockwaveIndex++;
        return;
      }
      if (weapon?.family === 'laser') {
        putLaser(b, bx, bz);
        return;
      }
      if (beh === 'wave') {
        putWave(b, bx, bz);
        return;
      }
      if (i >= BULLET_CAP) return;
      const scale = b.size * 1.6;
      _v.set(bx, BULLET_Y, bz);
      _s.setScalar(scale);
      _q.identity();
      if (weapon?.family === 'cannon' && weapon.hp > 0) {
        // Physical shells are compact slugs; energy cannon rounds remain
        // spherical and luminous, independent of hue.
        _direction.set(b.vx, 0, b.vz).normalize();
        _q.setFromUnitVectors(_up, _direction);
        _s.set(scale * 0.72, scale * 1.35, scale * 0.72);
      } else if (b.alt && b.weaponId === 'vulcan') {
        _direction.set(b.vx, 0, b.vz).normalize();
        _q.setFromUnitVectors(_up, _direction);
        _s.set(scale * 0.8, scale * 1.65, scale * 0.8);
      }
      _m.compose(_v, _q, _s);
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
    for (; guidedIndex < GUIDED_CAP; guidedIndex++) {
      _m.compose(_v.set(0, -999, 0), _q.identity(), _s);
      this.guidedMesh.setMatrixAt(guidedIndex, _m);
    }
    for (; trailIndex < TRAIL_CAP; trailIndex++) {
      _m.compose(_v.set(0, -999, 0), _q.identity(), _s);
      this.trailMesh.setMatrixAt(trailIndex, _m);
    }
    for (; bombIndex < BOMB_CAP; bombIndex++) {
      _m.compose(_v.set(0, -999, 0), _q.identity(), _s);
      this.bombMesh.setMatrixAt(bombIndex, _m);
      this.bombFuseMesh.setMatrixAt(bombIndex, _m);
    }
    for (; waveIndex < WAVE_CAP; waveIndex++) {
      _m.compose(_v.set(0, -999, 0), _q.identity(), _s);
      this.waveMesh.setMatrixAt(waveIndex, _m);
    }
    for (; laserIndex < LASER_CAP; laserIndex++) {
      _m.compose(_v.set(0, -999, 0), _q.identity(), _s);
      this.laserMesh.setMatrixAt(laserIndex, _m);
    }
    for (; mineIndex < MINE_CAP; mineIndex++) {
      _m.compose(_v.set(0, -999, 0), _q.identity(), _s);
      this.mineMesh.setMatrixAt(mineIndex, _m);
    }
    for (; railIndex < RAIL_CAP; railIndex++) {
      _m.compose(_v.set(0, -999, 0), _q.identity(), _s);
      this.railMesh.setMatrixAt(railIndex, _m);
    }
    for (; torpedoIndex < TORPEDO_CAP; torpedoIndex++) {
      _m.compose(_v.set(0, -999, 0), _q.identity(), _s);
      this.torpedoMesh.setMatrixAt(torpedoIndex, _m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.rocketMesh.instanceMatrix.needsUpdate = true;
    this.guidedMesh.instanceMatrix.needsUpdate = true;
    this.trailMesh.instanceMatrix.needsUpdate = true;
    this.bombMesh.instanceMatrix.needsUpdate = true;
    this.bombFuseMesh.instanceMatrix.needsUpdate = true;
    this.waveMesh.instanceMatrix.needsUpdate = true;
    this.laserMesh.instanceMatrix.needsUpdate = true;
    this.mineMesh.instanceMatrix.needsUpdate = true;
    this.railMesh.instanceMatrix.needsUpdate = true;
    this.torpedoMesh.instanceMatrix.needsUpdate = true;
    this.shockwaveMesh.count = shockwaveIndex;
    this.shockwaveMesh.instanceMatrix.needsUpdate = true;
    shockwaveRadii.needsUpdate = true;
    shockwaveColors.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    if (this.rocketMesh.instanceColor) this.rocketMesh.instanceColor.needsUpdate = true;
    if (this.guidedMesh.instanceColor) this.guidedMesh.instanceColor.needsUpdate = true;
    if (this.trailMesh.instanceColor) this.trailMesh.instanceColor.needsUpdate = true;
    if (this.bombMesh.instanceColor) this.bombMesh.instanceColor.needsUpdate = true;
    if (this.bombFuseMesh.instanceColor) this.bombFuseMesh.instanceColor.needsUpdate = true;
    if (this.waveMesh.instanceColor) this.waveMesh.instanceColor.needsUpdate = true;
    if (this.laserMesh.instanceColor) this.laserMesh.instanceColor.needsUpdate = true;
    if (this.mineMesh.instanceColor) this.mineMesh.instanceColor.needsUpdate = true;
    if (this.railMesh.instanceColor) this.railMesh.instanceColor.needsUpdate = true;
    if (this.torpedoMesh.instanceColor) this.torpedoMesh.instanceColor.needsUpdate = true;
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

  /** Tight planar spray for redirects and other direction-bearing events. */
  directionalBurst(
    x: number,
    y: number,
    z: number,
    count: number,
    color: string,
    speed: number,
    life: number,
    dx: number,
    dz: number,
  ): void {
    _c.set(color);
    const length = Math.hypot(dx, dz) || 1;
    const baseAngle = Math.atan2(dz / length, dx / length);
    for (let n = 0; n < count; n++) {
      const i = this.cursor;
      this.cursor = (this.cursor + 1) % PARTICLE_CAP;
      const angle = baseAngle + (Math.random() - 0.5) * 0.55;
      const velocity = speed * (0.65 + Math.random() * 0.5);
      this.pos[i * 3] = x;
      this.pos[i * 3 + 1] = y;
      this.pos[i * 3 + 2] = z;
      this.vel[i * 3] = Math.cos(angle) * velocity;
      this.vel[i * 3 + 1] = speed * (0.08 + Math.random() * 0.12);
      this.vel[i * 3 + 2] = Math.sin(angle) * velocity;
      this.life[i] = this.maxLife[i] = life * (0.75 + Math.random() * 0.4);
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
