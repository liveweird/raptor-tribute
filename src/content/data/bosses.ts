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
    radius: 1.7,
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
].map((b) => BossSchema.parse(b));

export const bossById = new Map(BOSSES.map((b) => [b.id, b]));
