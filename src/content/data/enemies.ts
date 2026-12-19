import { EnemySchema, type Enemy } from '../schemas';

/**
 * Enemy registry. Movement is one parametric pattern; guns reference the
 * weapon registry. Add a new bug by appending an entry — the registry test
 * will validate it and its cross-references.
 *
 * `armor` (seconds) grants a spawn window where hits ricochet for no
 * damage — see the ricochet branch in sim/combat.ts.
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
    mesh: 'fighter', color: '#c792ea',
    drops: [
      { kind: 'credit', chance: 0.2 },
      { kind: 'speed', chance: 0.1 },
    ],
  },
  {
    // Patrol robot: orbits its anchor while drifting down-field,
    // snaps aimed shots at the player.
    id: 'sentry', name: 'Sentry',
    hull: 80, speed: 5.2, radius: 0.7,
    score: 380, credits: [10, 18],
    pattern: { kind: 'orbit', radius: 2.6, omega: 1.7, phase: 0 },
    weapon: 'spit', fireRate: 1.1, aimed: true,
    mesh: 'robot', color: '#e1b12c',
    drops: [
      { kind: 'credit', chance: 0.25 },
      { kind: 'shield', chance: 0.14 },
    ],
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
      { kind: 'bomb', chance: 0.2 },
    ],
  },
  {
    // Armored war mech: advances steadily behind deploy armor —
    // the first seconds of the fight ricochet off it.
    id: 'warden', name: 'Warden',
    hull: 240, speed: 2.6, radius: 1.0,
    score: 800, credits: [22, 36],
    pattern: { kind: 'straight' },
    weapon: 'fan', fireRate: 0.7,
    armor: 1.8,
    mesh: 'mech', color: '#8395a7',
    drops: [
      { kind: 'credit', chance: 0.5 },
      { kind: 'repair', chance: 0.2 },
      { kind: 'shield', chance: 0.15 },
      { kind: 'speed', chance: 0.1 },
    ],
  },
].map((e) => EnemySchema.parse(e));

export const enemyById = new Map(ENEMIES.map((e) => [e.id, e]));