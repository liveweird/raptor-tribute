import { BossSchema, type Boss } from '../schemas';

/**
 * Multi-phase bosses. `phases[].at` is the HP fraction where the phase
 * starts (descending); movement + attack cadence change per phase.
 */
export const BOSSES: Boss[] = [
  {
    id: 'iron_talon',
    name: 'IRON TALON — Battle Carrier',
    hull: 2600,
    shield: 240,
    shieldRegen: 12,
    radius: 2,
    mesh: 'carrier',
    color: '#dfe6e9',
    score: 25000,
    credits: [420, 600],
    phases: [
      {
        // Broad strafing runs, aimed pulse bursts.
        at: 1,
        pattern: {
          kind: 'spline',
          points: [
            [-7, 0],
            [7, 0],
            [7, 3],
            [-7, 3],
          ],
          speed: 4.5,
          loop: true,
        },
        weapon: 'pulse',
        fireRate: 1.5,
        burst: 3,
        aimed: true,
      },
      {
        // figure-8 weave, fan sprays + a radial ring each volley.
        at: 0.6,
        pattern: { kind: 'sine', amp: 6.5, freq: 0.9, phase: 0 },
        weapon: 'fan',
        fireRate: 1.1,
        ring: 12,
      },
      {
        // Enraged: aggressive sweeps, homing stingers + dense rings.
        at: 0.25,
        pattern: { kind: 'sine', amp: 8.5, freq: 1.5, phase: 1.2 },
        weapon: 'stinger',
        fireRate: 1.2,
        burst: 2,
        ring: 16,
      },
    ],
  },
  {
    id: 'vesper_crown',
    name: 'VESPER CROWN — Spore Matriarch',
    hull: 2300,
    shield: 180,
    shieldRegen: 10,
    radius: 1.5,
    mesh: 'queen',
    color: '#a8e063',
    score: 23000,
    credits: [400, 580],
    phases: [
      {
        // A wide, slow diamond drift; a fast, light rain of spores.
        at: 1,
        pattern: {
          kind: 'spline',
          points: [
            [-8, 0],
            [0, -2],
            [8, 0],
            [0, 2],
          ],
          speed: 3.2,
          loop: true,
        },
        weapon: 'spit',
        fireRate: 2.4,
        burst: 2,
      },
      {
        // A tighter six-point loop; fan sprays braided with a ring.
        at: 0.55,
        pattern: {
          kind: 'spline',
          points: [
            [-6, 0],
            [-3, -3],
            [3, -3],
            [6, 0],
            [3, 3],
            [-3, 3],
          ],
          speed: 4.4,
          loop: true,
        },
        weapon: 'fan',
        fireRate: 1.5,
        ring: 10,
      },
      {
        // Enraged: an erratic fast loop, stinger bursts + dense rings.
        at: 0.2,
        pattern: {
          kind: 'spline',
          points: [
            [-7, -1],
            [-2, 2],
            [2, -2],
            [7, 1],
            [3, -3],
            [-4, 2],
          ],
          speed: 5.6,
          loop: true,
        },
        weapon: 'stinger',
        fireRate: 1.7,
        burst: 3,
        ring: 14,
      },
    ],
  },
  {
    id: 'obsidian_pinnacle',
    name: 'OBSIDIAN PINNACLE — Siege Monolith',
    hull: 3400,
    shield: 320,
    shieldRegen: 14,
    radius: 1.05,
    mesh: 'obelisk',
    color: '#8f7bff',
    score: 32000,
    credits: [500, 720],
    phases: [
      {
        // A slow arcing sweep; deliberate aimed pulse volleys.
        at: 1,
        pattern: {
          kind: 'spline',
          points: [
            [-9, 2],
            [-5, -1],
            [0, -2],
            [5, -1],
            [9, 2],
          ],
          speed: 2.2,
          loop: true,
        },
        weapon: 'pulse',
        fireRate: 0.9,
        burst: 4,
        aimed: true,
      },
      {
        // A wide elliptical patrol; torpedoes rain with a ring each volley.
        at: 0.5,
        pattern: {
          kind: 'spline',
          points: [
            [-8, 1],
            [0, -2],
            [8, 1],
            [0, 4],
          ],
          speed: 3.0,
          loop: true,
        },
        weapon: 'torpedo',
        fireRate: 0.7,
        ring: 8,
      },
      {
        // Enraged: a crossing zigzag; furious fans + dense rings.
        at: 0.18,
        pattern: {
          kind: 'spline',
          points: [
            [-7, -2],
            [7, 2],
            [7, -2],
            [-7, 2],
          ],
          speed: 5.5,
          loop: true,
        },
        weapon: 'fan',
        fireRate: 1.3,
        burst: 2,
        ring: 18,
      },
    ],
  },
  {
    id: 'orbital_platform',
    name: 'AEGIS ARRAY — Orbital Defense Platform',
    hull: 3000,
    shield: 260,
    shieldRegen: 11,
    radius: 2.25,
    mesh: 'orbital_platform',
    color: '#b9d8e8',
    score: 29000,
    credits: [460, 660],
    modules: [
      { enemy: 'grid_emitter', offset: [-2.55, 0.05] },
      { enemy: 'grid_emitter', offset: [2.55, 0.05] },
    ],
    phases: [
      {
        at: 1,
        pattern: {
          kind: 'spline',
          points: [
            [-1.8, 0],
            [1.8, 0],
            [1.2, 0.7],
            [-1.2, 0.7],
          ],
          speed: 0.65,
          loop: true,
        },
        weapon: 'pulse',
        fireRate: 0.85,
        burst: 2,
        aimed: true,
      },
      {
        at: 0.55,
        pattern: { kind: 'sine', amp: 2.8, freq: 0.42, phase: 0.8 },
        weapon: 'fan',
        fireRate: 0.75,
      },
      {
        at: 0.2,
        pattern: { kind: 'sine', amp: 3.8, freq: 0.58, phase: 1.5 },
        weapon: 'stinger',
        fireRate: 0.75,
        burst: 2,
      },
    ],
  },
  {
    id: 'foundry_ship',
    name: 'CINDER FORGE — Foundry Ship',
    hull: 3200,
    shield: 220,
    shieldRegen: 9,
    radius: 2.35,
    mesh: 'foundry_ship',
    color: '#d46b32',
    score: 31000,
    credits: [480, 700],
    modules: [
      { enemy: 'cluster_bay', offset: [-2.35, 0.15] },
      { enemy: 'firework_bay', offset: [2.35, 0.15] },
    ],
    phases: [
      {
        at: 1,
        pattern: {
          kind: 'spline',
          points: [
            [-3.4, 0],
            [0, 0.8],
            [3.4, 0],
            [0, -0.8],
          ],
          speed: 1.1,
          loop: true,
        },
        weapon: 'pulse',
        fireRate: 0.8,
        burst: 3,
        aimed: true,
      },
      {
        at: 0.58,
        pattern: { kind: 'sine', amp: 5.2, freq: 0.48, phase: 0.7 },
        weapon: 'fan',
        fireRate: 0.85,
      },
      {
        at: 0.22,
        pattern: { kind: 'sine', amp: 6.2, freq: 0.64, phase: 1.4 },
        weapon: 'stinger',
        fireRate: 0.85,
        burst: 2,
      },
    ],
  },
].map((b) => BossSchema.parse(b));

export const bossById = new Map(BOSSES.map((b) => [b.id, b]));
