import { DraftSchema, type Draft } from '../schemas';

/**
 * Rogue-lite draft pool. Kills feed an XP bar; every level-up freezes the
 * field and offers three random, non-maxed entries from this pool. Tiers
 * stack linearly (per × level) and survive the whole run — missions,
 * retries and sector loops alike.
 */
export const DRAFTS: Draft[] = [
  {
    id: 'overdrive', name: 'Overdrive Emitter', stat: 'fireRate',
    desc: '+15% fire rate per tier.',
    per: 0.15, maxTier: 3,
  },
  {
    id: 'range_finder', name: 'Range Finder', stat: 'range',
    desc: '+30% projectile range per tier.',
    per: 0.3, maxTier: 3,
  },
  {
    id: 'drone_pair', name: 'Missile Drones', stat: 'companions',
    desc: 'An orbiting drone looses homing missiles per tier.',
    per: 1, maxTier: 3,
  },
  {
    id: 'plating', name: 'Reinforced Plating', stat: 'hull',
    desc: '+30 max hull per tier.',
    per: 30, maxTier: 3,
  },
  {
    id: 'aegis', name: 'Aegis Matrix', stat: 'shield',
    desc: '+15 regenerating shield per tier, +2.5/s regen.',
    per: 15, per2: 2.5, maxTier: 3,
  },
].map((d) => DraftSchema.parse(d));

export const draftById = new Map(DRAFTS.map((d) => [d.id, d]));