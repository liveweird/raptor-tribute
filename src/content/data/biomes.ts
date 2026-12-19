import { BiomeSchema, type Biome } from '../schemas';

/**
 * Environments. A biome owns its palette, background scroll, scenery and
 * the destructible-cover mix that gets scattered across the field.
 */
export const BIOMES: Biome[] = [
  {
    id: 'cinder_reach',
    name: 'Cinder Reach',
    palette: {
      ground: '#241f26',
      fog: '#16101c',
      sky: '#0d0a12',
      accent: '#ff7b39',
      prop: '#3a3340',
    },
    scrollSpeed: 6,
    decorCount: 150,
    decorKind: 'rock',
    props: [
      { prop: 'rock', density: 0.25 },
      { prop: 'crate', density: 0.15 },
    ],
    music: { bpm: 132, root: 45 },
  },
].map((b) => BiomeSchema.parse(b));

export const biomeById = new Map(BIOMES.map((b) => [b.id, b]));
