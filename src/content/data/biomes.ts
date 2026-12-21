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
    space: {
      starCount: 180,
      nebula: '#ff7b39',
      nebulaOpacity: 0.08,
      parallax: 0.18,
      planet: '#5b2d3a',
    },
    music: { bpm: 132, root: 45 },
  },
  {
    // Glacial orbital ring: shard-strewn ice fields under a cold blue haze.
    id: 'ice_ring',
    name: 'Ice Ring',
    palette: {
      ground: '#1e2a38',
      fog: '#34495e',
      sky: '#0a0f1a',
      accent: '#48dbfb',
      prop: '#5d7a8c',
    },
    scrollSpeed: 5,
    decorCount: 130,
    decorKind: 'crystal',
    props: [
      { prop: 'rock', density: 0.22 },
      { prop: 'crate', density: 0.12 },
    ],
    space: {
      starCount: 260,
      nebula: '#48dbfb',
      nebulaOpacity: 0.12,
      parallax: 0.28,
      planet: '#8bd8ff',
    },
    music: { bpm: 122, root: 43 },
  },
  {
    // Organic hive world: sickly mounds and spore-light in the murk.
    id: 'toxic_hive',
    name: 'Toxic Hive',
    palette: {
      ground: '#1f2a1a',
      fog: '#2d3a24',
      sky: '#0d1208',
      accent: '#a3e635',
      prop: '#4a5d3a',
    },
    scrollSpeed: 5.5,
    decorCount: 140,
    decorKind: 'dune',
    props: [
      { prop: 'rock', density: 0.2 },
      { prop: 'crate', density: 0.18 },
    ],
    space: {
      starCount: 140,
      nebula: '#a3e635',
      nebulaOpacity: 0.06,
      parallax: 0.16,
      planet: '#4c6b35',
    },
    music: { bpm: 128, root: 44 },
  },
  {
    // The empty between: dead wrecks tumbling through a violet void.
    id: 'void_sector',
    name: 'Void Sector',
    palette: {
      ground: '#16101f',
      fog: '#241a33',
      sky: '#050308',
      accent: '#a78bfa',
      prop: '#3a2d4d',
    },
    scrollSpeed: 7.5,
    decorCount: 160,
    decorKind: 'wreck',
    props: [{ prop: 'crate', density: 0.2 }],
    space: {
      starCount: 420,
      nebula: '#a78bfa',
      nebulaOpacity: 0.16,
      parallax: 0.4,
      planet: '#6d4ba8',
    },
    music: { bpm: 108, root: 40 },
  },
].map((b) => BiomeSchema.parse(b));

export const biomeById = new Map(BIOMES.map((b) => [b.id, b]));
