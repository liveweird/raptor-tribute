/**
 * Simulation entry point. `stepSim` is the entire game rule-set for one
 * 1/60s tick — pure, deterministic, headless. The game loop (game/game.ts)
 * calls it from a fixed-timestep accumulator; tests call it directly.
 */
import { collide, cullWorld, stepBullets, stepPickups } from './combat';
import { directorUpdate, stepProps } from './director';
import { stepBoss, stepEnemies, stepPlayers, stepPropCollisions } from './systems';
import type { InputState, World } from './world';

/** Fixed simulation frequency. */
export const STEP = 1 / 60;

export function stepSim(world: World, dt: number, inputs: Record<string, InputState>): void {
  if (world.over !== 'none') return;

  world.time += dt;
  directorUpdate(world, dt);
  stepProps(world, dt);
  stepPlayers(world, dt, inputs);
  stepPropCollisions(world);
  stepEnemies(world, dt);
  stepBoss(world, dt);
  stepBullets(world, dt);
  collide(world);
  stepPickups(world, dt);
  cullWorld(world);
}
