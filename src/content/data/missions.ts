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
    bossDurability: 0.52,
    waves: [
      { at: 2, spawns: [{ enemy: 'wasp', count: 6, formation: 'line' }] },
      {
        at: 11,
        spawns: [
          { enemy: 'sidewinder', count: 4, formation: 'random' },
          { enemy: 'orbweaver', count: 2, formation: 'random' },
        ],
      },
      {
        at: 21,
        spawns: [
          { enemy: 'wasp', count: 5, formation: 'vee' },
          { enemy: 'flakship', count: 1, formation: 'line' },
          { enemy: 'sentry', count: 2, formation: 'random' },
        ],
      },
      {
        at: 32,
        spawns: [
          { enemy: 'bulwark', count: 1, formation: 'line' },
          { enemy: 'warden', count: 1, formation: 'random' },
          { enemy: 'hornet', count: 2, formation: 'random' },
        ],
      },
      {
        at: 43,
        spawns: [
          { enemy: 'sidewinder', count: 3, formation: 'vee' },
          { enemy: 'kamikaze', count: 2, formation: 'random' },
          { enemy: 'lancer', count: 1, formation: 'random' },
        ],
      },
      {
        at: 54,
        spawns: [
          { enemy: 'hangar', count: 1, formation: 'line' },
          { enemy: 'wasp', count: 4, formation: 'vee' },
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
          { enemy: 'dreadnought', count: 1, formation: 'random' },
          { enemy: 'carrier', count: 1, formation: 'random' },
          { enemy: 'twinfang', count: 2, formation: 'random' },
          { enemy: 'warden', count: 1, formation: 'random' },
          { enemy: 'centipede', count: 1, formation: 'random' },
          { enemy: 'hellstorm', count: 2, formation: 'random' },
        ],
      },
    ],
  },
  {
    // Outer ring patrol, shielded escorts, then the platform's approach.
    id: 'ring_run',
    name: 'Ring Run',
    biome: 'ice_ring',
    boss: 'orbital_platform',
    waves: [
      { at: 2, spawns: [{ enemy: 'wasp', count: 6, formation: 'vee' }] },
      { at: 8, spawns: [{ enemy: 'strafer', count: 2, formation: 'random' }] },
      {
        at: 16,
        spawns: [
          { enemy: 'pincer', count: 2, formation: 'line' },
          { enemy: 'sidewinder', count: 2, formation: 'random' },
        ],
      },
      {
        at: 26,
        spawns: [
          { enemy: 'shield_tender', count: 1, formation: 'line' },
          { enemy: 'sentry', count: 3, formation: 'vee' },
          { enemy: 'wasp', count: 3, formation: 'line' },
        ],
      },
      {
        at: 37,
        spawns: [
          { enemy: 'debris_tug', count: 1, formation: 'line' },
          { enemy: 'sidewinder', count: 3, formation: 'vee' },
          { enemy: 'hornet', count: 2, formation: 'random' },
        ],
      },
      {
        at: 48,
        spawns: [
          { enemy: 'pincer', count: 2, formation: 'line' },
          { enemy: 'hellstorm', count: 2, formation: 'random' },
        ],
      },
      {
        at: 60,
        spawns: [
          { enemy: 'shield_tender', count: 1, formation: 'line' },
          { enemy: 'warden', count: 1, formation: 'line' },
          { enemy: 'sentry', count: 2, formation: 'vee' },
        ],
      },
      {
        at: 71,
        spawns: [
          { enemy: 'debris_tug', count: 1, formation: 'line' },
          { enemy: 'lancer', count: 1, formation: 'random' },
          { enemy: 'sidewinder', count: 3, formation: 'random' },
        ],
      },
      {
        at: 81,
        spawns: [
          { enemy: 'pincer', count: 2, formation: 'line' },
          { enemy: 'wasp', count: 4, formation: 'vee' },
          { enemy: 'warden', count: 1, formation: 'random' },
        ],
      },
    ],
  },
  {
    // Toxic Hive: overwhelming swarms. Mines, poison and bodies — the field
    // itself is the weapon, so keep moving and don't get cornered.
    id: 'hive_assault',
    name: 'Hive Assault',
    biome: 'toxic_hive',
    boss: 'vesper_crown',
    waves: [
      { at: 2, spawns: [{ enemy: 'wasp', count: 8, formation: 'random' }] },
      {
        at: 9,
        spawns: [
          { enemy: 'hornet', count: 3, formation: 'random' },
          { enemy: 'hauler', count: 1, formation: 'random' },
          { enemy: 'wasp', count: 6, formation: 'vee' },
        ],
      },
      {
        at: 17,
        spawns: [
          { enemy: 'sidewinder', count: 5, formation: 'random' },
          { enemy: 'hornet', count: 3, formation: 'line' },
          { enemy: 'centipede', count: 1, formation: 'random' },
        ],
      },
      {
        at: 27,
        spawns: [
          { enemy: 'wasp', count: 10, formation: 'random' },
          { enemy: 'sentry', count: 3, formation: 'random' },
          { enemy: 'hornet', count: 3, formation: 'random' },
        ],
      },
      {
        at: 39,
        spawns: [
          { enemy: 'hornet', count: 4, formation: 'vee' },
          { enemy: 'bulwark_ring', count: 1, formation: 'random' },
          { enemy: 'bulwark', count: 2, formation: 'random' },
          { enemy: 'centipede', count: 1, formation: 'random' },
          { enemy: 'sidewinder', count: 4, formation: 'random' },
        ],
      },
    ],
  },
  {
    // Void Sector: sparse, elite, unforgiving. Few contacts, each one a
    // heavyweight — every mistake is expensive in the empty.
    id: 'void_vigil',
    name: 'Void Vigil',
    biome: 'void_sector',
    boss: 'obsidian_pinnacle',
    waves: [
      { at: 3, spawns: [{ enemy: 'sentry', count: 3, formation: 'random' }] },
      {
        at: 12,
        spawns: [
          { enemy: 'lancer', count: 2, formation: 'random' },
          { enemy: 'sidewinder', count: 3, formation: 'random' },
        ],
      },
      {
        at: 22,
        spawns: [
          { enemy: 'warden', count: 1, formation: 'random' },
          { enemy: 'bulwark', count: 2, formation: 'line' },
          { enemy: 'sentry', count: 2, formation: 'random' },
        ],
      },
      {
        at: 34,
        spawns: [
          { enemy: 'lancer', count: 1, formation: 'vee' },
          { enemy: 'rail_sentry', count: 1, formation: 'line' },
          { enemy: 'warden', count: 1, formation: 'random' },
          { enemy: 'magmarail', count: 1, formation: 'random' },
        ],
      },
      {
        at: 46,
        spawns: [
          { enemy: 'bulwark', count: 2, formation: 'random' },
          { enemy: 'warden', count: 2, formation: 'line' },
          { enemy: 'barge', count: 1, formation: 'random' },
          { enemy: 'lancer', count: 2, formation: 'random' },
          { enemy: 'sentry', count: 3, formation: 'random' },
        ],
      },
    ],
  },
  {
    id: 'verdant_sweep',
    name: 'Verdant Sweep',
    biome: 'verdant_world',
    boss: 'iron_talon',
    waves: [
      { at: 2, spawns: [{ enemy: 'wasp', count: 6, formation: 'vee' }] },
      {
        at: 10,
        spawns: [
          { enemy: 'sidewinder', count: 3, formation: 'random' },
          { enemy: 'popcorn', count: 2, formation: 'random' },
        ],
      },
      {
        at: 18,
        spawns: [
          { enemy: 'wasp', count: 6, formation: 'line' },
          { enemy: 'sentry', count: 2, formation: 'random' },
        ],
      },
      {
        at: 28,
        spawns: [
          { enemy: 'hornet', count: 2, formation: 'random' },
          { enemy: 'bulwark', count: 2, formation: 'line' },
          { enemy: 'repair_drone', count: 1, formation: 'random' },
        ],
      },
      {
        at: 40,
        spawns: [
          { enemy: 'sidewinder', count: 4, formation: 'vee' },
          { enemy: 'lancer', count: 1, formation: 'random' },
          { enemy: 'kamikaze', count: 2, formation: 'random' },
          { enemy: 'warden', count: 1, formation: 'random' },
        ],
      },
    ],
  },
  {
    id: 'ember_stride',
    name: 'Ember Stride',
    biome: 'ember_world',
    boss: 'foundry_ship',
    waves: [
      { at: 2, spawns: [{ enemy: 'wasp', count: 6, formation: 'line' }] },
      {
        at: 11,
        spawns: [
          { enemy: 'twinfang', count: 1, formation: 'random' },
          { enemy: 'hellstorm', count: 1, formation: 'random' },
        ],
      },
      {
        at: 22,
        spawns: [
          { enemy: 'debris_tug', count: 1, formation: 'line' },
          { enemy: 'wasp', count: 3, formation: 'vee' },
        ],
      },
      {
        at: 34,
        spawns: [
          { enemy: 'pincer', count: 2, formation: 'line' },
          { enemy: 'twinfang', count: 1, formation: 'line' },
        ],
      },
      {
        at: 46,
        spawns: [
          { enemy: 'shield_tender', count: 1, formation: 'line' },
          { enemy: 'hellstorm', count: 2, formation: 'vee' },
          { enemy: 'magmarail', count: 1, formation: 'random' },
          { enemy: 'bulwark', count: 1, formation: 'random' },
        ],
      },
      {
        at: 58,
        spawns: [
          { enemy: 'pincer', count: 2, formation: 'line' },
          { enemy: 'flakship', count: 1, formation: 'line' },
        ],
      },
      {
        at: 70,
        spawns: [
          { enemy: 'debris_tug', count: 1, formation: 'line' },
          { enemy: 'magmarail', count: 1, formation: 'line' },
          { enemy: 'wasp', count: 4, formation: 'vee' },
        ],
      },
      {
        at: 84,
        spawns: [
          { enemy: 'firework_bomber', count: 1, formation: 'random' },
          { enemy: 'magmarail', count: 1, formation: 'line' },
          { enemy: 'hellstorm', count: 2, formation: 'vee' },
        ],
      },
    ],
  },
  {
    id: 'acid_vein',
    name: 'Acid Vein',
    biome: 'acid_moor',
    boss: 'vesper_crown',
    waves: [
      { at: 2, spawns: [{ enemy: 'wasp', count: 8, formation: 'random' }] },
      {
        at: 9,
        spawns: [
          { enemy: 'hornet', count: 3, formation: 'random' },
          { enemy: 'wasp', count: 6, formation: 'vee' },
        ],
      },
      {
        at: 17,
        spawns: [
          { enemy: 'centipede', count: 1, formation: 'random' },
          { enemy: 'sidewinder', count: 5, formation: 'random' },
        ],
      },
      {
        at: 27,
        spawns: [
          { enemy: 'hornet', count: 4, formation: 'vee' },
          { enemy: 'sentry', count: 3, formation: 'random' },
        ],
      },
    ],
  },
  {
    id: 'frost_pass',
    name: 'Frost Pass',
    biome: 'frost_world',
    boss: 'obsidian_pinnacle',
    waves: [
      { at: 3, spawns: [{ enemy: 'sentry', count: 3, formation: 'random' }] },
      {
        at: 12,
        spawns: [
          { enemy: 'lancer', count: 2, formation: 'random' },
          { enemy: 'sidewinder', count: 3, formation: 'random' },
        ],
      },
      {
        at: 22,
        spawns: [
          { enemy: 'warden', count: 1, formation: 'random' },
          { enemy: 'bulwark', count: 2, formation: 'line' },
        ],
      },
      {
        at: 34,
        spawns: [
          { enemy: 'lancer', count: 2, formation: 'vee' },
          { enemy: 'sniper', count: 1, formation: 'random' },
          { enemy: 'warden', count: 1, formation: 'random' },
        ],
      },
    ],
  },
].map((m) => MissionSchema.parse(m));

export const missionById = new Map(MISSIONS.map((m) => [m.id, m]));
