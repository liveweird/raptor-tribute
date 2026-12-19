import { EnemySchema, type Enemy } from '../schemas';

/**
 * Enemy registry. Movement is one parametric pattern; guns reference the
 * weapon registry. Add a new bug by appending an entry — the registry test
 * will validate it and its cross-references.
 */
export const ENEMIES: Enemy[] = [
  {
    // Fast straight diver, spits occasionally. The "trash mob".
    id: 'wasp', name: 'Wasp',
    hull: 26, speed: 9.5, radius: 0.5,
    score: 100, credits: [4, 8],
    pattern: { kind: 'straight' },
    weapon: 'pulse', fireRate: 0.55,
    mesh: 'drone', color: '#ff8f6b',
    drops: [{ kind: 'credit', chance: 0.1 }],
  },
  {
    // Sine weaver, fires aimed shots. Punishes lazy positioning.
    id: 'sidewinder', name: 'Sidewinder',
    hull: 55, speed: 6, radius: 0.6,
    score: 250, credits: [8, 14],
    pattern: { kind: 'sine', amp: 4.2, freq: 2.1, phase: 0 },
    weapon: 'spit', fireRate: 1.3, aimed: true,
    mesh: 'weaver', color: '#c792ea',
    drops: [{ kind: 'credit', chance: 0.2 }],
  },
  {
    // Slow spline-hovering turret platform. Heavy, shoots fans,
    // often parks near cover. The "mini-bruiser".
    id: 'bulwark', name: 'Bulwark',
    hull: 170, speed: 3, radius: 0.95,
    score: 600, credits: [18, 30],
    pattern: {
      kind: 'spline',
      points: [[0, 0], [-6.5, 5], [0, 9.5], [6.5, 5]],
      speed: 3,
      loop: true,
    },
    weapon: 'fan', fireRate: 0.8,
    mesh: 'turret', color: '#e17055',
    drops: [
      { kind: 'credit', chance: 0.5 },
      { kind: 'repair', chance: 0.25 },
    ],
  },
].map((e) => EnemySchema.parse(e));

export const enemyById = new Map(ENEMIES.map((e) => [e.id, e]));