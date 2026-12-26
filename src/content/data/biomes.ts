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
      { prop: 'rock', density: 0.06 },
      { prop: 'rock_shard', density: 0.055 },
      { prop: 'rock_boulder', density: 0.025 },
      { prop: 'crate', density: 0.08 },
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
      { prop: 'rock', density: 0.06 },
      { prop: 'rock_shard', density: 0.115 },
      { prop: 'rock_boulder', density: 0.045 },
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
      { prop: 'rock', density: 0.085 },
      { prop: 'rock_shard', density: 0.055 },
      { prop: 'rock_boulder', density: 0.06 },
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
  {
    // Planet surface: verdant lowland, water river, mixed forest.
    id: 'verdant_world',
    name: 'Verdant World',
    palette: {
      ground: '#2e5230',
      fog: '#5d8a5a',
      sky: '#7fc4a8',
      accent: '#7df9ff',
      prop: '#3d6b40',
    },
    scrollSpeed: 5,
    decorCount: 170,
    decorKind: 'tree',
    props: [
      { prop: 'rock', density: 0.065 },
      { prop: 'rock_shard', density: 0.06 },
      { prop: 'rock_boulder', density: 0.055 },
      { prop: 'crate', density: 0.1 },
    ],
    surface: {
      river: '#2f9fd8',
      trees: ['#2f9e4f', '#1f8a8a', '#7a5fd0', '#4fc46a'],
      cloud: '#eaf6ee',
    },
    music: { bpm: 124, root: 45 },
  },
  {
    // Planet surface: ember badlands, lava river, charred and ember trees.
    id: 'ember_world',
    name: 'Ember World',
    palette: {
      ground: '#4a2c22',
      fog: '#7a4a33',
      sky: '#c96a3a',
      accent: '#ffb347',
      prop: '#5d3626',
    },
    scrollSpeed: 6,
    decorCount: 150,
    decorKind: 'tree',
    props: [
      { prop: 'rock', density: 0.085 },
      { prop: 'rock_shard', density: 0.055 },
      { prop: 'rock_boulder', density: 0.08 },
      { prop: 'crate', density: 0.12 },
    ],
    surface: {
      river: '#ff5a1f',
      riverGlow: true,
      trees: ['#3a2a26', '#c96a2e', '#8a3b1e', '#ffb347'],
      cloud: '#ffd9b0',
    },
    music: { bpm: 138, root: 43 },
  },
  {
    // Planet surface: acid moor, plasma river, magenta/cyan forests.
    id: 'acid_moor',
    name: 'Acid Moor',
    palette: {
      ground: '#3a2f4a',
      fog: '#6b4a7a',
      sky: '#9a5fb8',
      accent: '#f06bd8',
      prop: '#4a3a5d',
    },
    scrollSpeed: 5.5,
    decorCount: 160,
    decorKind: 'tree',
    props: [
      { prop: 'rock', density: 0.085 },
      { prop: 'rock_shard', density: 0.055 },
      { prop: 'rock_boulder', density: 0.06 },
      { prop: 'crate', density: 0.14 },
    ],
    surface: {
      river: '#c8f542',
      riverGlow: true,
      trees: ['#d84fa8', '#2fd8c8', '#8a4fd8', '#f06bd8'],
      cloud: '#f0d8ff',
    },
    music: { bpm: 130, root: 47 },
  },
  {
    // Planet surface: frost world, cyan river, white/blue/pink trees.
    id: 'frost_world',
    name: 'Frost World',
    palette: {
      ground: '#5d7488',
      fog: '#8fb0c4',
      sky: '#b8d8ea',
      accent: '#7df9ff',
      prop: '#6e8ba0',
    },
    scrollSpeed: 5.5,
    decorCount: 160,
    decorKind: 'tree',
    props: [
      { prop: 'rock', density: 0.055 },
      { prop: 'rock_shard', density: 0.115 },
      { prop: 'rock_boulder', density: 0.03 },
      { prop: 'crate', density: 0.1 },
    ],
    surface: {
      river: '#48e0ff',
      riverGlow: true,
      trees: ['#eaf6ff', '#7ab8e8', '#f8a8d8', '#ffffff'],
      cloud: '#ffffff',
    },
    music: { bpm: 118, root: 43 },
  },
].map((b) => BiomeSchema.parse(b));

export const biomeById = new Map(BIOMES.map((b) => [b.id, b]));
