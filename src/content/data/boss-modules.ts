import { EnemySchema, type Enemy } from '../schemas';

/** Destructible hardpoints attached to the two modular bosses. */
export const BOSS_MODULES: Enemy[] = [
  {
    id: 'grid_emitter',
    name: 'Grid Emitter',
    hull: 360,
    speed: 0.1,
    radius: 0.72,
    score: 1,
    credits: [0, 0],
    pattern: { kind: 'straight' },
    weapon: 'e_laser',
    fireRate: 0.28,
    laser: { warn: 1, beam: 0.7 },
    mesh: 'grid_emitter',
    color: '#67e8f9',
  },
  {
    id: 'cluster_bay',
    name: 'Cluster Bay',
    hull: 460,
    speed: 0.1,
    radius: 0.8,
    score: 1,
    credits: [0, 0],
    pattern: { kind: 'straight' },
    weapon: 'cluster_bomb',
    fireRate: 0.25,
    mesh: 'cluster_bay',
    color: '#ff9f43',
  },
  {
    id: 'firework_bay',
    name: 'Firework Bay',
    hull: 460,
    speed: 0.1,
    radius: 0.8,
    score: 1,
    credits: [0, 0],
    pattern: { kind: 'straight' },
    weapon: 'firework_bomb',
    fireRate: 0.33,
    mesh: 'firework_bay',
    color: '#f185be',
  },
].map((module) => EnemySchema.parse(module));

export const bossModuleById = new Map(BOSS_MODULES.map((module) => [module.id, module]));
