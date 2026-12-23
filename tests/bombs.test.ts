import { describe, expect, it } from 'vitest';
import { content } from '../src/content/registry';
import { collide } from '../src/sim/collision';
import { stepBullets } from '../src/sim/bullets';
import { spawnEnemy, startMission } from '../src/sim/director';
import { ReplayRecorder, replayMission } from '../src/sim/replay';
import { STEP, stepSim } from '../src/sim/sim';
import { spawnVolley } from '../src/sim/weapons';
import {
  addPlayer,
  createWorld,
  DAMAGE_REDUCTION_RULES_VERSION,
  SIM_RULES_VERSION,
  type Bullet,
  type InputState,
  type World,
} from '../src/sim/world';

const NO_INPUT: InputState = {
  up: false,
  down: false,
  left: false,
  right: false,
  fire: false,
  alt: false,
  power: false,
};

function makeWorld(rulesVersion = SIM_RULES_VERSION): World {
  const world = createWorld(4242);
  world.rulesVersion = rulesVersion;
  const player = addPlayer(world, 'p1', 'raptor');
  startMission(world);
  world.props.length = 0;
  world.enemies.length = 0;
  world.bullets.length = 0;
  world.eBullets.length = 0;
  world.boss = null;
  player.invuln = 0;
  return world;
}

function fireBomb(world: World, owner: 'player' | 'enemy' = 'player', rangeMult = 2): Bullet {
  const pool = owner === 'player' ? world.bullets : world.eBullets;
  spawnVolley(world, {
    x: 0,
    z: 0,
    angle: 0,
    weapon: content.weapons.get('bomb_missile')!,
    owner,
    rangeMult,
  });
  return pool[pool.length - 1]!;
}

function park(bullet: Bullet): void {
  bullet.x = 0;
  bullet.z = 0;
  bullet.vx = 0;
  bullet.vz = 0;
}

function makeTarget(world: World, x = 0, z = 0) {
  const target = spawnEnemy(world, content.enemies.get('wasp')!, x, z);
  target.hp = target.maxHp = 1000;
  target.shield = 0;
  target.armor = 0;
  return target;
}

const blasts = (world: World) => world.events.filter((event) => event.t === 'blast');

describe('timed projectile bombs', () => {
  it('flies slowly and straight with a destructible body and fixed fuse', () => {
    const world = makeWorld();
    const bomb = fireBomb(world, 'player', 2);

    expect(bomb).toMatchObject({
      weaponId: 'bomb_missile',
      hp: 1,
      homing: 0,
      life: 2.4,
      vx: 9,
      vz: 0,
    });
    const { vx, vz } = bomb;
    stepBullets(world, STEP);
    expect(bomb.vx).toBe(vx);
    expect(bomb.vz).toBe(vz);
    expect(content.powerUps.get('bomb')?.duration).toBe(0);
  });

  it('applies the same full blast for fuse expiry and opposing fire', () => {
    const fuseWorld = makeWorld();
    const fuseTargets = [makeTarget(fuseWorld), makeTarget(fuseWorld, 1, 0)];
    const fuseBomb = fireBomb(fuseWorld);
    park(fuseBomb);
    fuseBomb.life = STEP;
    stepBullets(fuseWorld, STEP);

    const shotWorld = makeWorld();
    const shotTargets = [makeTarget(shotWorld), makeTarget(shotWorld, 1, 0)];
    const shotBomb = fireBomb(shotWorld);
    park(shotBomb);
    spawnVolley(shotWorld, {
      x: 0,
      z: 0,
      angle: 0,
      weapon: content.weapons.get('pulse')!,
      owner: 'enemy',
    });
    park(shotWorld.eBullets[0]!);
    collide(shotWorld);

    expect(fuseBomb.dead).toBe(true);
    expect(shotBomb.dead).toBe(true);
    expect(shotTargets.map((target) => target.hp)).toEqual(fuseTargets.map((target) => target.hp));
    expect(blasts(fuseWorld)).toHaveLength(1);
    expect(blasts(shotWorld)).toHaveLength(1);
    expect(blasts(shotWorld)[0]!.radius).toBe(blasts(fuseWorld)[0]!.radius);
    expect(shotWorld.events.some((event) => event.t === 'bomb')).toBe(false);
    expect(shotWorld.eBullets.some((bullet) => bullet.weaponId === 'pulse')).toBe(true);

    collide(shotWorld);
    expect(blasts(shotWorld)).toHaveLength(1);
  });

  it('damages players with enemy bombs and detonates on target contact', () => {
    const enemyWorld = makeWorld();
    const player = enemyWorld.players[0]!;
    player.x = 0;
    player.z = 0;
    player.shield = 0;
    player.shieldT = 0;
    const enemyBomb = fireBomb(enemyWorld, 'enemy');
    park(enemyBomb);
    enemyBomb.life = STEP;
    const hullBefore = player.hull;
    stepBullets(enemyWorld, STEP);
    expect(hullBefore - player.hull).toBeCloseTo(60 * enemyWorld.difficulty.damage);
    expect(blasts(enemyWorld)).toHaveLength(1);

    const contactWorld = makeWorld();
    const target = makeTarget(contactWorld);
    const contactBomb = fireBomb(contactWorld);
    park(contactBomb);
    collide(contactWorld);
    expect(contactBomb.dead).toBe(true);
    expect(target.hp).toBeLessThan(target.maxHp);
    expect(blasts(contactWorld)).toHaveLength(1);
  });

  it('does not consume enemy bombs on spawn-protected players', () => {
    const world = makeWorld();
    const player = world.players[0]!;
    player.x = 0;
    player.z = 0;
    player.invuln = 1;
    const bomb = fireBomb(world, 'enemy');
    park(bomb);

    collide(world);
    expect(bomb.dead).toBe(false);
    expect(blasts(world)).toHaveLength(0);

    player.invuln = 0;
    collide(world);
    expect(bomb.dead).toBe(true);
    expect(blasts(world)).toHaveLength(1);
  });

  it('keeps player bomb blasts friendly-fire safe in co-op', () => {
    const world = makeWorld();
    const second = addPlayer(world, 'p2', 'raptor');
    for (const player of world.players) {
      player.x = 0;
      player.z = 0;
      player.invuln = 0;
      player.shield = 0;
      player.shieldT = 0;
    }
    const target = makeTarget(world, 1, 0);
    const hull = world.players.map((player) => player.hull);
    const bomb = fireBomb(world);
    park(bomb);
    bomb.life = STEP;

    stepBullets(world, STEP);

    expect(world.players.map((player) => player.hull)).toEqual(hull);
    expect(second.alive).toBe(true);
    expect(target.hp).toBeLessThan(target.maxHp);
    expect(blasts(world)).toHaveLength(1);
  });

  it('detonates enemy bombs to player fire without damaging enemies', () => {
    const world = makeWorld();
    const target = makeTarget(world, 1, 0);
    const enemyBomb = fireBomb(world, 'enemy');
    park(enemyBomb);
    spawnVolley(world, {
      x: 0,
      z: 0,
      angle: 0,
      weapon: content.weapons.get('vulcan')!,
      owner: 'player',
    });
    park(world.bullets[0]!);

    collide(world);

    expect(enemyBomb.dead).toBe(true);
    expect(target.hp).toBe(target.maxHp);
    expect(blasts(world)).toHaveLength(1);
  });

  it('damages the segment nearest a blast instead of missing or hitting the head', () => {
    for (const bombZ of [-4.25, -4]!) {
      const world = makeWorld();
      const enemy = spawnEnemy(world, content.enemies.get('centipede')!, 0, 0);
      enemy.shield = 0;
      enemy.maxShield = 0;
      enemy.shieldRegen = 0;
      enemy.armor = 0;
      for (const segment of enemy.segments) {
        segment.x = 0;
        segment.z = -segment.dist;
      }
      const before = enemy.segments.map((segment) => segment.hp);
      const bomb = fireBomb(world);
      park(bomb);
      bomb.z = bombZ;

      collide(world);

      const last = enemy.segments[enemy.segments.length - 1]!;
      expect(bomb.dead).toBe(true);
      expect(last.hp).toBeLessThan(before[before.length - 1]!);
      expect(enemy.segments[0]!.hp).toBe(before[0]!);
      expect(blasts(world)).toHaveLength(1);
    }
  });

  it('does not consume a bomb on a segmented body without segment contact', () => {
    const world = makeWorld();
    const enemy = spawnEnemy(world, content.enemies.get('centipede')!, 0, 0);
    enemy.shield = 0;
    enemy.maxShield = 0;
    enemy.shieldRegen = 0;
    enemy.armor = 0;
    for (const segment of enemy.segments.slice(0, -1)) {
      segment.dead = true;
      segment.hp = 0;
    }
    const rear = enemy.segments[enemy.segments.length - 1]!;
    rear.x = 0;
    rear.z = -rear.dist;
    enemy.hp = rear.hp;
    const bomb = fireBomb(world);
    park(bomb);
    const rearHp = rear.hp;

    collide(world);

    expect(bomb.dead).toBe(false);
    expect(rear.hp).toBe(rearHp);
    expect(blasts(world)).toHaveLength(0);

    bomb.z = rear.z;
    collide(world);

    expect(bomb.dead).toBe(true);
    expect(rear.hp).toBeLessThan(rearHp);
    expect(blasts(world)).toHaveLength(1);
  });

  it('leaves bomb behavior disabled in older replay rules', () => {
    const world = makeWorld(DAMAGE_REDUCTION_RULES_VERSION);
    const target = makeTarget(world);
    const bomb = fireBomb(world);
    park(bomb);
    bomb.life = STEP;
    stepBullets(world, STEP);

    expect(bomb.dead).toBe(true);
    expect(target.hp).toBe(target.maxHp);
    expect(blasts(world)).toHaveLength(0);
  });

  it('round-trips timed bomb fire through replay', () => {
    const world = createWorld(712);
    const player = addPlayer(world, 'p1', 'raptor');
    player.weapons = ['bomb_missile'];
    player.cooldowns = { bomb_missile: 0 };
    player.maxHull = player.hull = 100000;
    world.run.xpLevel = 1000000;
    const recorder = ReplayRecorder.begin(world, 712, 'pilot');
    startMission(world);
    const inputs = { p1: { ...NO_INPUT, fire: true } };
    let sawBombShot = false;
    let sawBombBlast = false;
    for (let i = 0; i < 180; i++) {
      recorder.capture(inputs);
      stepSim(world, STEP, inputs);
      sawBombShot ||= world.events.some(
        (event) => event.t === 'shot' && event.weaponId === 'bomb_missile',
      );
      sawBombBlast ||= world.events.some((event) => event.t === 'blast');
    }

    expect(sawBombShot).toBe(true);
    expect(sawBombBlast).toBe(true);
    const data = recorder.data();
    const result = replayMission(data);
    expect(data.rulesVersion).toBe(SIM_RULES_VERSION);
    expect(result.ok).toBe(true);
    expect(result.hash).toBe(data.hash);
  });
});
