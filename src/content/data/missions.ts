import { MissionSchema, type Mission } from '../schemas';

/**
 * Missions: a biome + a wave schedule + a boss. After the boss dies the
 * run loops to the next mission (scaling up); see sim/director.ts.
 */
export const MISSIONS: Mission[] = [
  {
    id: 'cinder_run',
    name: 'Cinder Run',
    biome: 'cinder_reach',
    boss: 'iron_talon',
    waves: [
      { at: 2, spawns: [{ enemy: 'wasp', count: 6, formation: 'line' }] },
      { at: 10, spawns: [{ enemy: 'sidewinder', count: 4, formation: 'random' }] },
      {
        at: 18,
        spawns: [
          { enemy: 'wasp', count: 8, formation: 'vee' },
          { enemy: 'sidewinder', count: 2, formation: 'random' },
          { enemy: 'sentry', count: 3, formation: 'random' },
          { enemy: 'hellstorm', count: 1, formation: 'random' },
        ],
      },
      {
        at: 28,
        spawns: [
          { enemy: 'bulwark', count: 2, formation: 'line' },
          { enemy: 'warden', count: 1, formation: 'random' },
          { enemy: 'wasp', count: 5, formation: 'random' },
          { enemy: 'hornet', count: 2, formation: 'random' },
        ],
      },
      {
        at: 40,
        spawns: [
          { enemy: 'sidewinder', count: 5, formation: 'vee' },
          { enemy: 'bulwark', count: 1, formation: 'random' },
          { enemy: 'sentry', count: 3, formation: 'random' },
          { enemy: 'lancer', count: 1, formation: 'random' },
        ],
      },
      {
        at: 52,
        spawns: [
          { enemy: 'wasp', count: 8, formation: 'random' },
          { enemy: 'sidewinder', count: 4, formation: 'random' },
          { enemy: 'bulwark', count: 2, formation: 'random' },
          { enemy: 'warden', count: 1, formation: 'random' },
          { enemy: 'sentry', count: 2, formation: 'random' },
          { enemy: 'hellstorm', count: 2, formation: 'random' },
          { enemy: 'hornet', count: 1, formation: 'random' },
          { enemy: 'centipede', count: 1, formation: 'random' },
        ],
      },
    ],
  },
  {
    // The second sortie: the train families get their own stage. Twinfang
    // pods lead the vanguard; Magmarail batteries arrive by mid-mission and
    // close it out in pairs.
    id: 'ember_fall',
    name: 'Ember Fall',
    biome: 'cinder_reach',
    boss: 'iron_talon',
    waves: [
      { at: 2, spawns: [{ enemy: 'wasp', count: 6, formation: 'line' }] },
      {
        at: 10,
        spawns: [
          { enemy: 'sidewinder', count: 3, formation: 'vee' },
          { enemy: 'twinfang', count: 1, formation: 'random' },
        ],
      },
      {
        at: 18,
        spawns: [
          { enemy: 'twinfang', count: 2, formation: 'line' },
          { enemy: 'hellstorm', count: 2, formation: 'random' },
          { enemy: 'sentry', count: 2, formation: 'random' },
        ],
      },
      {
        at: 28,
        spawns: [
          { enemy: 'magmarail', count: 1, formation: 'random' },
          { enemy: 'bulwark', count: 2, formation: 'line' },
          { enemy: 'wasp', count: 5, formation: 'random' },
          { enemy: 'hornet', count: 2, formation: 'random' },
        ],
      },
      {
        at: 40,
        spawns: [
          { enemy: 'twinfang', count: 2, formation: 'vee' },
          { enemy: 'magmarail', count: 1, formation: 'random' },
          { enemy: 'lancer', count: 1, formation: 'random' },
          { enemy: 'sidewinder', count: 3, formation: 'random' },
        ],
      },
      {
        at: 52,
        spawns: [
          { enemy: 'magmarail', count: 2, formation: 'line' },
          { enemy: 'twinfang', count: 2, formation: 'random' },
          { enemy: 'warden', count: 1, formation: 'random' },
          { enemy: 'centipede', count: 1, formation: 'random' },
          { enemy: 'hellstorm', count: 2, formation: 'random' },
        ],
      },
    ],
  },
].map((m) => MissionSchema.parse(m));

export const missionById = new Map(MISSIONS.map((m) => [m.id, m]));
