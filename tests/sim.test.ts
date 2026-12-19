import { describe, expect, it } from 'vitest';
import { hurtPlayer } from '../src/sim/combat';
import { currentMission, startMission } from '../src/sim/director';
import { STEP, stepSim } from '../src/sim/sim';
import { addPlayer, createWorld, type InputState, type World } from '../src/sim/world';

const NO_INPUT: InputState = { up: false, down: false, left: false, right: false, fire: false, alt: false };
const FIRING: InputState = { ...NO_INPUT, fire: true, right: true };

function tick(world: World, seconds: number, inputs: Record<string, InputState> = {}): void {
  const n = Math.round(seconds / STEP);
  for (let i = 0; i < n; i++) stepSim(world, STEP, inputs);
}

function freshWorld(): World {
  const world = createWorld(1234);
  addPlayer(world, 'p1', 'raptor');
  startMission(world);
  return world;
}

const hasEvent = (world: World, t: string) => world.events.some((e) => e.t === t);

describe('simulation smoke', () => {
  it('spawns the first wave on schedule and keeps state finite', () => {
    const world = freshWorld();
    tick(world, 2.5, { p1: FIRING });
    expect(world.enemies.length).toBeGreaterThan(0);
    expect(world.bullets.length).toBeGreaterThan(0); // vulcan is firing
    for (const e of world.enemies) {
      expect(Number.isFinite(e.x)).toBe(true);
      expect(Number.isFinite(e.z)).toBe(true);
    }
    const p = world.players[0];
    expect(Number.isFinite(p.x)).toBe(true);
    expect(p.x).toBeGreaterThan(0); // moved right under input
  });

  it('brings the boss in once the field is clear', () => {
    const world = freshWorld();
    const mission = currentMission(world);
    world.director.waveIndex = mission.waves.length; // skip the schedule
    tick(world, 3.5); // bossCountdown is 2.5s
    expect(world.boss).not.toBeNull();
    expect(world.director.phase).toBe('boss');
    expect(hasEvent(world, 'bossPhase')).toBe(true);
  });

  it('switches boss phases at HP thresholds', () => {
    const world = freshWorld();
    const mission = currentMission(world);
    world.director.waveIndex = mission.waves.length;
    tick(world, 3.5);
    const boss = world.boss!;
    boss.hp = boss.maxHp * 0.55; // below the 0.6 phase-2 threshold
    tick(world, STEP);
    expect(boss.phaseIndex).toBe(1);
    boss.hp = boss.maxHp * 0.2; // below the 0.25 phase-3 threshold
    tick(world, STEP);
    expect(boss.phaseIndex).toBe(2);
  });

  it('completes the mission when the boss dies', () => {
    const world = freshWorld();
    const mission = currentMission(world);
    world.director.waveIndex = mission.waves.length;
    tick(world, 3.5);
    const boss = world.boss!;
    // Land a killing bullet on the boss through the real collision path.
    world.bullets.push({
      x: boss.x, z: boss.z, vx: 0, vz: 0,
      damage: 1e9, radius: 0.2, life: 1,
      owner: 'player', weaponId: 'vulcan', pierce: false, homing: 0,
      hit: [], color: '#ffffff', size: 0.1, dead: false,
    });
    tick(world, STEP);
    expect(world.over).toBe('mission_complete');
    expect(hasEvent(world, 'missionComplete')).toBe(true);
    expect(world.run.score).toBeGreaterThanOrEqual(boss.def.score - 1);
  });

  it('ends the run when the last player dies', () => {
    const world = freshWorld();
    const p = world.players[0];
    p.invuln = 0;
    hurtPlayer(world, p, 1e9);
    expect(p.alive).toBe(false);
    expect(world.over).toBe('gameover');
    expect(hasEvent(world, 'gameOver')).toBe(true);
  });

  it('is deterministic for a fixed seed and inputs', () => {
    const run = () => {
      const world = freshWorld();
      tick(world, 8, { p1: FIRING });
      const p = world.players[0];
      return [p.x, p.z, world.run.credits, world.run.score, world.enemies.length].join(',');
    };
    expect(run()).toBe(run());
  });

  it('sim stops stepping once the run is over', () => {
    const world = freshWorld();
    world.over = 'gameover';
    const t = world.time;
    tick(world, 2);
    expect(world.time).toBe(t);
  });
});