import { content } from '../content/registry';
import type { Prop } from '../content/schemas';

type RockKind = 'rock' | 'rock_shard' | 'rock_boulder';

const ROCK_KINDS = new Set<string>(['rock', 'rock_shard', 'rock_boulder']);

/**
 * Local rock color sets. The three entries remain separated in lightness and
 * hue while sharing the background's mineral family.
 */
export const DEBRIS_PALETTE_BY_BIOME: Readonly<Record<string, Readonly<Record<RockKind, string>>>> =
  {
    cinder_reach: {
      rock: '#8b5a3c',
      rock_shard: '#c08452',
      rock_boulder: '#68433b',
    },
    ice_ring: {
      rock: '#68849d',
      rock_shard: '#a5d6e0',
      rock_boulder: '#4e647d',
    },
    toxic_hive: {
      rock: '#526b47',
      rock_shard: '#91ad64',
      rock_boulder: '#3e5540',
    },
    void_sector: {
      rock: '#655579',
      rock_shard: '#9a82b3',
      rock_boulder: '#443a59',
    },
    verdant_world: {
      rock: '#8e9b64',
      rock_shard: '#c2d6a5',
      rock_boulder: '#8b7954',
    },
    ember_world: {
      rock: '#c38054',
      rock_shard: '#e9af76',
      rock_boulder: '#925a42',
    },
    acid_moor: {
      rock: '#809567',
      rock_shard: '#c0ae64',
      rock_boulder: '#657865',
    },
    frost_world: {
      rock: '#a1c9de',
      rock_shard: '#d6ecf5',
      rock_boulder: '#718eb0',
    },
  };

const MISSION_BIOMES = [...content.missions.values()].map((mission) => mission.biome);

export function currentBiomeId(missionIndex: number): string | undefined {
  return MISSION_BIOMES[missionIndex % MISSION_BIOMES.length];
}

export function debrisColorFor(biomeId: string | undefined, prop: Prop): string {
  if (!biomeId || !ROCK_KINDS.has(prop.mesh)) return prop.color;
  return DEBRIS_PALETTE_BY_BIOME[biomeId]?.[prop.mesh as RockKind] ?? prop.color;
}
