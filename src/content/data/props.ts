import { PropSchema, type Prop } from '../schemas';

/**
 * Destructible cover. Props block bullets from both sides while alive,
 * shatter into debris, and may drop pickups.
 */
export const PROPS: Prop[] = [
  {
    id: 'rock',
    name: 'Basalt Rock',
    hull: 90,
    radius: 1.15,
    mesh: 'rock',
    color: '#4a4453',
    ramDamage: 25,
    drops: [{ kind: 'credit', chance: 0.45 }],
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
