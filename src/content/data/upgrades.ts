import { UpgradeSchema, type Upgrade } from '../schemas';

/**
 * Shop inventory. Stat upgrades scale by level (cost = baseCost * growth^level,
 * see sim/economy.ts); weapon upgrades are one-time unlocks that add a gun
 * to the player's loadout.
 */
export const UPGRADES: Upgrade[] = [
  {
    id: 'armor', name: 'Ablative Armor', kind: 'stat',
    desc: '+25 hull per level.',
    stat: 'hull', per: 25, baseCost: 150, growth: 1.7, maxLevel: 4,
  },
  {
    id: 'engine', name: 'Vector Nozzles', kind: 'stat',
    desc: '+1.2 speed per level.',
    stat: 'speed', per: 1.2, baseCost: 200, growth: 1.7, maxLevel: 4,
  },
  {
    id: 'coolant', name: 'Cryo Coolant', kind: 'stat',
    desc: '+10% fire rate per level.',
    stat: 'fireRate', per: 0.1, baseCost: 250, growth: 1.8, maxLevel: 5,
  },
  {
    id: 'munitions', name: 'Depleted Slugs', kind: 'stat',
    desc: '+12% damage per level.',
    stat: 'damage', per: 0.12, baseCost: 250, growth: 1.8, maxLevel: 5,
  },
  {
    id: 'w_scatter', name: 'Scatter Shot', kind: 'weapon',
    desc: 'Unlock the 5-pellet scatter gun.',
    weapon: 'scatter', baseCost: 400, growth: 1, maxLevel: 1,
  },
  {
    id: 'w_lance', name: 'Lance Beam', kind: 'weapon',
    desc: 'Unlock the piercing lance.',
    weapon: 'lance', baseCost: 900, growth: 1, maxLevel: 1,
  },
  {
    id: 'w_swarm', name: 'Swarm Missiles', kind: 'weapon',
    desc: 'Unlock homing missile pods.',
    weapon: 'swarm', baseCost: 1400, growth: 1, maxLevel: 1,
  },
].map((u) => UpgradeSchema.parse(u));

export const upgradeById = new Map(UPGRADES.map((u) => [u.id, u]));