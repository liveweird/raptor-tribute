/** Shared helpers for the sim test suites (extracted from sim.test.ts). */
import { startMission } from '../src/sim/director';
import { STEP, stepSim } from '../src/sim/sim';
import {
  addPlayer,
  createWorld,
  type Bullet,
  type InputState,
  type PickupEntity,
  type World,
} from '../src/sim/world';

export const NO_INPUT: InputState = {
  up: false,
  down: false,
  left: false,
  right: false,
  fire: false,
  alt: false,
  power: false,
};
export const FIRING: InputState = { ...NO_INPUT, fire: true, right: true };

export function tick(world: World, seconds: number, inputs: Record<string, InputState> = {}): void {
  const n = Math.round(seconds / STEP);
  for (let i = 0; i < n; i++) stepSim(world, STEP, inputs);
}

export function freshWorld(): World {
  const world = createWorld(1234);
  addPlayer(world, 'p1', 'allrounder');
  startMission(world);
  return world;
}

export const hasEvent = (world: World, t: string) => world.events.some((e) => e.t === t);

/** A stationary bullet parked at (x, z). */
export function bulletAt(
  world: World,
  x: number,
  z: number,
  damage: number,
  opts: {
    weaponId?: string;
    life?: number;
    hp?: number;
    owner?: 'player' | 'enemy';
    shooterId?: string;
    pierceLeft?: number;
    shieldPierce?: number;
  } = {},
): void {
  const owner = opts.owner ?? 'player';
  const bullet: Bullet = {
    x,
    z,
    vx: 0,
    vz: 0,
    damage,
    radius: 0.2,
    life: opts.life ?? 1,
    owner,
    shooterId: opts.shooterId,
    weaponId: opts.weaponId ?? 'vulcan',
    pierceLeft: opts.pierceLeft ?? 0,
    shieldPierce: opts.shieldPierce ?? 0,
    hp: opts.hp ?? 1,
    interceptCd: 0,
    homing: 0,
    hit: [],
    color: '#ffffff',
    size: 0.1,
    dead: false,
  };
  (owner === 'player' ? world.bullets : world.eBullets).push(bullet);
}

/** Isolate a mechanics test from autofire: the player holds no guns. */
export function disarm(world: World): void {
  const p = world.players[0]!;
  p.weapons.length = 0;
  p.cooldowns = {};
}

/** A pickup parked at (x, z) — magnetism grabs it on the next tick. */
export function pickupAt(
  world: World,
  kind: PickupEntity['kind'],
  x: number,
  z: number,
  opts: { powerUpId?: string; weaponId?: string; value?: number } = {},
): void {
  world.pickups.push({
    id: world.nextId++,
    kind,
    x,
    z,
    vx: 0,
    vz: 0,
    value: opts.value ?? 0,
    powerUpId: opts.powerUpId,
    weaponId: opts.weaponId,
    t: 0,
    dead: false,
  });
}
