/**
 * Simulation entry point. `stepSim` is the entire game rule-set for one
 * 1/60s tick — pure, deterministic, headless. The game loop (game/game.ts)
 * calls it from a fixed-timestep accumulator; tests call it directly.
 */
import { collide } from './collision';
import { syncBossModules } from './boss-modules';
import { cullWorld, stepBullets } from './bullets';
import { stepPickups } from './loot';
import { stepDebrisTugs, updateEscortShields } from './encounter-enemies';
import { directorUpdate, releasePendingLaunches, stepProps } from './director';
import { stepBoss, stepCombo, stepEnemies, stepPlayers, stepPropCollisions } from './systems';
import type { InputState, World } from './world';

/** Fixed simulation frequency. */
export const STEP = 1 / 60;

/** Remember every mover's position before the tick, so the renderer can
 *  interpolate px→x between steps (smooth motion at any refresh rate).
 *  Entities spawned this tick keep px unset and simply snap into place. */
function snapshotPrev(world: World): void {
  for (const b of world.bullets) {
    b.px = b.x;
    b.pz = b.z;
  }
  for (const b of world.eBullets) {
    b.px = b.x;
    b.pz = b.z;
  }
  for (const e of world.enemies) {
    e.px = e.x;
    e.pz = e.z;
    for (const s of e.segments) {
      s.px = s.x;
      s.pz = s.z;
    }
  }
  const boss = world.boss;
  if (boss) {
    boss.px = boss.x;
    boss.pz = boss.z;
  }
  for (const p of world.props) {
    p.px = p.x;
    p.pz = p.z;
  }
  for (const k of world.pickups) {
    k.px = k.x;
    k.pz = k.z;
  }
  for (const p of world.players) {
    p.px = p.x;
    p.pz = p.z;
  }
}

export function stepSim(
  world: World,
  dt: number,
  inputs: Record<string, InputState>,
  options: { consumeHitStop?: boolean } = {},
): void {
  // Hit-stop is fixed-step state for new traces. Legacy replay opts out because
  // old traces recorded only simulation steps, not wall-clock frozen frames.
  if ((options.consumeHitStop ?? true) && world.hitStop > 0) {
    world.hitStop = Math.max(0, world.hitStop - dt);
    return;
  }
  if (world.over !== 'none') return;

  snapshotPrev(world);
  world.time += dt;
  directorUpdate(world, dt);
  // Hardpoints must be in place before player beams and projectiles resolve.
  syncBossModules(world);
  stepProps(world, dt);
  stepDebrisTugs(world, dt);
  updateEscortShields(world);
  stepPlayers(world, dt, inputs);
  stepPropCollisions(world);
  stepEnemies(world, dt);
  stepBoss(world, dt);
  // Boss movement and phase changes apply to this tick's collision pass.
  syncBossModules(world);
  stepBullets(world, dt);
  collide(world);
  // Hangar launches are queued by damage and spawned only after every
  // collision loop has finished iterating the enemy array.
  releasePendingLaunches(world);
  stepPickups(world, dt);
  stepCombo(world, dt);
  cullWorld(world);
}
