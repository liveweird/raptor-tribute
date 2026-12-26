import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { content } from '../src/content/registry';
import { ActorView } from '../src/render/actors';
import { BulletPool, ROCKET_TRAIL_SEGMENTS } from '../src/render/pools';
import { buildActorVisual } from '../src/render/ships';
import { SpaceBackground } from '../src/render/space';
import { spawnEnemy } from '../src/sim/director';
import { spawnVolley } from '../src/sim/weapons';
import { addPlayer, createWorld } from '../src/sim/world';

describe('render contracts', () => {
  it('uses the selected ship mesh for player views', () => {
    const scene = new THREE.Scene();
    const view = new ActorView(scene);
    const world = createWorld(1);
    addPlayer(world, 'p1', 'bomber');

    view.sync(world, 0);

    const playerGroup = scene.children.find(
      (child): child is THREE.Group => child instanceof THREE.Group,
    );
    const expected = buildActorVisual('bomber', '#aebfd0');
    expect(playerGroup).toBeDefined();
    expect(playerGroup!.children).toHaveLength(expected.group.children.length);
    view.reset();
  });

  it('builds layered models for every hangar and enemy spacecraft', () => {
    const keys = new Set([
      ...content.allShips.map((ship) => ship.mesh),
      'fighter',
      'carrier',
      'drone',
    ]);
    for (const key of keys) {
      const visual = buildActorVisual(key, '#aebfd0');
      expect(visual.group.children.length, key).toBeGreaterThanOrEqual(8);
      expect(visual.flashMats.length, key).toBeGreaterThan(0);
      expect(
        visual.group.children.some(
          (child) => child instanceof THREE.Mesh && child.geometry.type === 'TetrahedronGeometry',
        ),
        key,
      ).toBe(false);
    }
  });

  it('renders a real model (not the fallback prism) for every mesh key in content', () => {
    // Every key reachable from data or pickup kinds must have a case in
    // buildActorVisual; a typo would otherwise render as the fallback.
    const keys = new Set<string>([
      ...content.allShips.map((s) => s.mesh),
      ...content.allEnemies.flatMap((e) => [e.mesh, ...e.segments.map((s) => s.mesh)]),
      ...[...content.bosses.values()].map((b) => b.mesh),
      ...[...content.props.values()].map((p) => p.mesh),
      ...content.allPowerUps.map((p) => p.mesh),
      // PickupEntity.kind values (see src/sim/world.ts).
      'credit',
      'repair',
      'shield',
      'speed',
      'xp',
      'powerup',
      'weapon',
    ]);
    for (const key of keys) {
      const visual = buildActorVisual(key, '#aebfd0');
      expect(visual.group.children.length, key).toBeGreaterThan(0);
      let fallback = false;
      visual.group.traverse((o) => {
        if (o instanceof THREE.Mesh && o.geometry.type === 'TetrahedronGeometry') fallback = true;
      });
      expect(fallback, key).toBe(false);
    }
  });

  it('uses distinct models and labels for every power-up drop', () => {
    const scene = new THREE.Scene();
    const view = new ActorView(scene);
    const world = createWorld(1);
    for (const [index, powerUp] of content.allPowerUps.entries()) {
      world.pickups.push({
        id: index + 1,
        kind: 'powerup',
        x: index,
        z: 0,
        vx: 0,
        vz: 0,
        value: 0,
        powerUpId: powerUp.id,
        t: 0,
        dead: false,
      });
    }

    view.sync(world, 0);

    const groups = scene.children.filter(
      (child): child is THREE.Group => child instanceof THREE.Group,
    );
    expect(groups).toHaveLength(content.allPowerUps.length);
    const silhouettes = groups.map((group) =>
      group.children.map((child) => (child as THREE.Mesh).geometry.type).join(','),
    );
    expect(new Set(silhouettes).size).toBe(content.allPowerUps.length);
    expect(new Set(content.allPowerUps.map((powerUp) => powerUp.abbr)).size).toBe(
      content.allPowerUps.length,
    );
    view.reset();
  });

  it('builds deterministic space backdrops and disposes them cleanly', () => {
    const biome = content.biomes.get('void_sector')!;
    const firstScene = new THREE.Scene();
    const secondScene = new THREE.Scene();
    const first = new SpaceBackground(firstScene, biome);
    const second = new SpaceBackground(secondScene, biome);
    const stars = (scene: THREE.Scene): THREE.Points =>
      scene.children.find((child): child is THREE.Points => child instanceof THREE.Points)!;
    const initial = Array.from(stars(firstScene).geometry.attributes.position!.array);

    expect(initial).toEqual(Array.from(stars(secondScene).geometry.attributes.position!.array));
    expect(firstScene.children.length).toBeGreaterThan(1);
    const sprites: THREE.Sprite[] = [];
    firstScene.traverse((child) => {
      if (child instanceof THREE.Sprite) sprites.push(child);
    });
    expect(sprites.length).toBeGreaterThan(1);
    expect(sprites.every((sprite) => sprite.material.map instanceof THREE.DataTexture)).toBe(true);
    expect(firstScene.children.some((child) => child instanceof THREE.Mesh)).toBe(false);
    first.update(0.5, biome.scrollSpeed);
    second.update(0.5, biome.scrollSpeed);
    expect(Array.from(stars(firstScene).geometry.attributes.position!.array)).toEqual(
      Array.from(stars(secondScene).geometry.attributes.position!.array),
    );
    expect(Array.from(stars(firstScene).geometry.attributes.position!.array)).not.toEqual(initial);

    first.dispose(firstScene);
    second.dispose(secondScene);
    expect(firstScene.children).toHaveLength(0);
    expect(secondScene.children).toHaveLength(0);
  });

  it('renders the Tidal Wave as one continuous collider-matched band per owner', () => {
    const world = createWorld(1);
    const wave = content.weapons.get('wave')!;
    spawnVolley(world, { x: 0, z: 0, angle: 0, weapon: wave, owner: 'player' });
    spawnVolley(world, { x: 0, z: 0, angle: 0, weapon: wave, owner: 'enemy' });
    const pool = new BulletPool(new THREE.Scene());

    pool.sync(world.bullets, world.eBullets);

    expect(pool.waveMesh.geometry.index?.count).toBeGreaterThan(60);
    expect(pool.waveMesh.material).toBeInstanceOf(THREE.MeshBasicMaterial);
    const playerBand = new THREE.Matrix4();
    const enemyBand = new THREE.Matrix4();
    pool.waveMesh.getMatrixAt(0, playerBand);
    pool.waveMesh.getMatrixAt(1, enemyBand);
    expect(enemyBand.equals(playerBand)).toBe(true);
    const bandScale = new THREE.Vector3();
    playerBand.decompose(new THREE.Vector3(), new THREE.Quaternion(), bandScale);
    expect(bandScale.x).toBeCloseTo(world.bullets[0]!.radius);
  });

  it('renders authored, oriented rocket bodies and trails for both owners', () => {
    const world = createWorld(1);
    const rocket = content.weapons.get('rocket')!;
    for (const owner of ['player', 'enemy'] as const) {
      spawnVolley(world, {
        x: 2,
        z: -3,
        angle: 0,
        weapon: rocket,
        owner,
        countMult: 1 / 6,
      });
    }
    const pool = new BulletPool(new THREE.Scene());
    pool.sync(world.bullets, world.eBullets);

    expect(pool.rocketMesh.geometry.type).toBe('LatheGeometry');
    expect(pool.rocketMesh.material).toBeInstanceOf(THREE.MeshStandardMaterial);
    const playerBody = new THREE.Matrix4();
    const enemyBody = new THREE.Matrix4();
    pool.rocketMesh.getMatrixAt(0, playerBody);
    pool.rocketMesh.getMatrixAt(1, enemyBody);
    expect(enemyBody.equals(playerBody)).toBe(true);

    const orientation = new THREE.Quaternion();
    playerBody.decompose(new THREE.Vector3(), orientation, new THREE.Vector3());
    const forward = new THREE.Vector3(0, 1, 0).applyQuaternion(orientation);
    expect(forward.x).toBeCloseTo(1);
    expect(forward.z).toBeCloseTo(0);

    const playerTrail = new THREE.Matrix4();
    const enemyTrail = new THREE.Matrix4();
    pool.trailMesh.getMatrixAt(0, playerTrail);
    pool.trailMesh.getMatrixAt(ROCKET_TRAIL_SEGMENTS, enemyTrail);
    expect(enemyTrail.equals(playerTrail)).toBe(true);
    const bodyPosition = new THREE.Vector3().setFromMatrixPosition(playerBody);
    const trailPosition = new THREE.Vector3().setFromMatrixPosition(playerTrail);
    expect(trailPosition.x).toBeLessThan(bodyPosition.x);
  });

  it('separates guided missiles and timed bombs from unguided rockets', () => {
    const world = createWorld(1);
    spawnVolley(world, {
      x: -2,
      z: -3,
      angle: 0,
      weapon: content.weapons.get('rocket')!,
      owner: 'player',
      countMult: 1 / 6,
    });
    spawnVolley(world, {
      x: 0,
      z: -3,
      angle: 0,
      weapon: content.weapons.get('hunter')!,
      owner: 'player',
    });
    spawnVolley(world, {
      x: 2,
      z: -3,
      angle: 0,
      weapon: content.weapons.get('bomb_missile')!,
      owner: 'player',
    });
    const pool = new BulletPool(new THREE.Scene());
    pool.sync(world.bullets, world.eBullets, 0.1);

    expect(pool.rocketMesh.geometry.type).toBe('LatheGeometry');
    expect(pool.guidedMesh.geometry.type).toBe('BufferGeometry');
    expect(pool.bombMesh.geometry.type).toBe('DodecahedronGeometry');
    const rocketBody = new THREE.Matrix4();
    const guidedBody = new THREE.Matrix4();
    const bombBody = new THREE.Matrix4();
    const bombFuse = new THREE.Matrix4();
    pool.rocketMesh.getMatrixAt(0, rocketBody);
    pool.guidedMesh.getMatrixAt(0, guidedBody);
    pool.bombMesh.getMatrixAt(0, bombBody);
    pool.bombFuseMesh.getMatrixAt(0, bombFuse);
    expect(new THREE.Vector3().setFromMatrixPosition(rocketBody).x).toBeCloseTo(-2);
    expect(new THREE.Vector3().setFromMatrixPosition(guidedBody).x).toBeCloseTo(0);
    expect(new THREE.Vector3().setFromMatrixPosition(bombBody).x).toBeCloseTo(2);
    expect(new THREE.Vector3().setFromMatrixPosition(bombFuse).equals(new THREE.Vector3())).toBe(
      false,
    );
  });

  it('keeps rails, lasers, mines, and torpedoes visually distinct', () => {
    const world = createWorld(1);
    for (const id of ['railgun', 'lance', 'mine', 'torpedo'] as const) {
      spawnVolley(world, {
        x: 0,
        z: 0,
        angle: 0,
        weapon: content.weapons.get(id)!,
        owner: 'player',
        countMult: id === 'mine' ? 0.5 : 1,
      });
    }
    const pool = new BulletPool(new THREE.Scene());
    pool.sync(world.bullets, world.eBullets, 0.4);

    expect(pool.railMesh.geometry.type).toBe('LatheGeometry');
    expect(pool.railMesh.material).toBeInstanceOf(THREE.MeshStandardMaterial);
    expect(pool.laserMesh.geometry.type).toBe('CylinderGeometry');
    expect(pool.laserMesh.material).toBeInstanceOf(THREE.MeshBasicMaterial);
    expect(pool.mineMesh.geometry.type).toBe('OctahedronGeometry');
    expect(pool.torpedoMesh.geometry.type).toBe('CapsuleGeometry');

    const rail = new THREE.Matrix4();
    const laser = new THREE.Matrix4();
    const torpedo = new THREE.Matrix4();
    pool.railMesh.getMatrixAt(0, rail);
    pool.laserMesh.getMatrixAt(0, laser);
    pool.torpedoMesh.getMatrixAt(0, torpedo);
    const railScale = new THREE.Vector3();
    const laserScale = new THREE.Vector3();
    const torpedoScale = new THREE.Vector3();
    rail.decompose(new THREE.Vector3(), new THREE.Quaternion(), railScale);
    laser.decompose(new THREE.Vector3(), new THREE.Quaternion(), laserScale);
    torpedo.decompose(new THREE.Vector3(), new THREE.Quaternion(), torpedoScale);
    const width = (mesh: THREE.InstancedMesh, scale: THREE.Vector3) => {
      mesh.geometry.computeBoundingBox();
      return mesh.geometry.boundingBox!.getSize(new THREE.Vector3()).x * scale.x;
    };
    expect(width(pool.railMesh, railScale)).toBeGreaterThan(width(pool.laserMesh, laserScale));
    expect(torpedoScale.x).toBeGreaterThan(laserScale.x);
  });

  it('uses the rail slug pool and an amber hairline warning for enemy railguns', () => {
    const scene = new THREE.Scene();
    const view = new ActorView(scene);
    const world = createWorld(1);
    const sentry = spawnEnemy(world, content.enemies.get('rail_sentry')!, 0, -8);
    sentry.laserPhase = 1;
    view.sync(world, 0);

    const warning = scene.children.find(
      (child): child is THREE.Mesh =>
        child instanceof THREE.Mesh &&
        child.visible &&
        child.userData.weaponFamily === 'railgun' &&
        child.material instanceof THREE.MeshBasicMaterial &&
        child.material.color.getHexString() === 'ffb347',
    );
    expect(warning).toBeDefined();
    expect(warning!.scale.x).toBeLessThan(content.weapons.get('e_rail')!.size * 2);

    spawnVolley(world, {
      x: 0,
      z: -8,
      angle: Math.PI / 2,
      weapon: content.weapons.get('e_rail')!,
      owner: 'enemy',
    });
    const pool = new BulletPool(scene);
    pool.sync(world.bullets, world.eBullets);
    const rail = new THREE.Matrix4();
    pool.railMesh.getMatrixAt(0, rail);
    expect(new THREE.Vector3().setFromMatrixPosition(rail).z).toBeCloseTo(-8);
  });
});
