import { PropSchema, type Prop } from '../schemas';

/**
 * Destructible cover. Props block bullets from both sides while alive,
 * shatter into debris, and may drop pickups.
 */
export const PROPS: Prop[] = [
  {
    id: 'rock',
    name: 'Iron Asteroid',
    hull: 90,
    radius: 1.15,
    mesh: 'rock',
    color: '#4a4453',
    drift: { speed: 1, sway: 0.34 },
    ramDamage: 25,
    drops: [{ kind: 'credit', chance: 0.45 }],
  },
  {
    id: 'rock_shard',
    name: 'Silicate Shard',
    hull: 48,
    radius: 0.78,
    mesh: 'rock_shard',
    color: '#659393',
    drift: { speed: 1.55, sway: 0.72 },
    ramDamage: 14,
    drops: [{ kind: 'credit', chance: 0.35 }],
  },
  {
    id: 'rock_boulder',
    name: 'Fractured Planetesimal',
    hull: 152,
    radius: 1.62,
    mesh: 'rock_boulder',
    color: '#827169',
    drift: { speed: 0.7, sway: 0.18 },
    ramDamage: 34,
    drops: [{ kind: 'credit', chance: 0.65 }],
  },
  {
    id: 'crate',
    name: 'Supply Crate',
    hull: 60,
    radius: 0.7,
    mesh: 'crate',
    color: '#b08d57',
    drops: [
      { kind: 'credit', chance: 0.4 },
      { kind: 'repair', chance: 0.3 },
    ],
  },
].map((p) => PropSchema.parse(p));

export const propById = new Map(PROPS.map((p) => [p.id, p]));
